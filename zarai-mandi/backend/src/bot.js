// The approval bot: checks every rate a rep sends against the market and approves the report by itself when
// every rate looks right; a report with a doubtful rate goes to ops ("With ops" in the panel) with the reason,
// and the rep is asked to check it. No outside service: plain statistics on the price history, in milliseconds.
//
// Each rate (its middle price) is compared with:
//   1. this mandi's own recent rates for the product and rate type (the last few, up to 3 weeks back),
//      allowing the move the product normally makes in that many days (learnt per product by
//      scripts/calibrate-bot.js: wheat moves ~1% a day, tomatoes much more);
//   2. the other mandis' rates of the same day when at least 5 reported it, else of the last 3 days (the
//      province's, or all Pakistan's when the province has fewer than 5), by a robust z-score (median and MAD,
//      so one wrong quote among them changes nothing).
// When the whole market moved (rain, a support price), the other mandis moved too, so a rate far from this
// mandi's last one but in line with today's market passes; one rep's typo is far from both and is held.
// A rate far off by a usual unit slip (per 100 kg instead of 40 kg ×2.5, per 50 kg ×1.25, per kg ÷40, an extra
// or missing zero ×10) says so. Hard rules first: a price, max ≥ min, not a wildly wide range, mandi not closed.
//
// Settings (admin panel → App settings → Approval bot, key "bot"):
//   enabled        check reports at all
//   auto_approve   approve passing reports by itself (off: it only writes its verdict for the admin)
//   min_confidence the lowest confidence it approves at (0.97 both checks agree, 0.88 one check and the other
//                  quiet, 0.85 one check only); below → ops
//   ask_rep        send the rep a note when a rate is held
import { M, insert } from "./db.js";
import { acceptNewRates, catalogueOf, datasetRateType, notify, priceText, setSubmissionStatus } from "./events.js";
import { settings } from "./settings.js";

export const BOT_DEFAULTS = { enabled: true, auto_approve: true, min_confidence: 0.85, ask_rep: true };
export async function botSettings() {
  return { ...BOT_DEFAULTS, ...((await settings()).bot ?? {}) };
}

const DAY = 86_400_000;
const addDays = (s, n) => new Date(new Date(`${s}T00:00:00Z`).getTime() + n * DAY).toISOString().slice(0, 10);
const daysBetween = (a, b) => Math.round((new Date(`${a}T00:00:00Z`) - new Date(`${b}T00:00:00Z`)) / DAY);
const median = (xs) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const mid = (lo, hi) => (lo + hi) / 2;
const pct = (x) => `${x > 0 ? "+" : ""}${(x * 100).toFixed(Math.abs(x) < 0.1 ? 1 : 0)}%`;
const rs = (n) => `Rs ${Math.round(n).toLocaleString("en-US")}`;

/** Normal moves when a product has not been calibrated yet: 4% / 10% a day, ranges up to 15% wide. */
const DEFAULT_BAND = { p95: 0.04, p99: 0.1, spread_p99: 0.15 };
export function bandFor(byProduct, priceType) {
  const v = byProduct?.volatility;
  const b = v?.types?.[priceType] ?? v?.all;
  if (!b || !(b.n >= 30)) return { ...DEFAULT_BAND, learnt: false };
  return { p95: Math.max(b.p95, 0.01), p99: Math.max(b.p99, 0.02), spread_p99: Math.max(b.spread_p99 ?? 0.15, 0.05), learnt: true };
}

// usual slips of unit or a zero, as the factor the price is off by
const SLIPS = [
  [2.5, "per 100 kg instead of per 40 kg (×2.5)"],
  [0.4, "per 40 kg instead of per 100 kg (÷2.5)"],
  [1.25, "per 50 kg bag instead of per 40 kg (×1.25)"],
  [0.8, "per 40 kg instead of per 50 kg bag (÷1.25)"],
  [2, "for two bags / double (×2)"],
  [0.5, "half the price (÷2)"],
  [10, "an extra zero (×10)"],
  [0.1, "a missing zero (÷10)"],
  [40, "per 40 kg instead of per kg (×40)"],
  [0.025, "per kg instead of per 40 kg (÷40)"],
  [100, "per 100 kg instead of per kg (×100)"],
  [0.01, "per kg instead of per 100 kg (÷100)"],
];
function slipOf(ratio) {
  for (const [k, text] of SLIPS) if (Math.abs(ratio / k - 1) < 0.08) return text;
  return null;
}

/**
 * Check one rate. `rate` is a Rate document (or the same fields for a test), `ctx` may carry the
 * commodity / location / by-product already loaded. Returns the verdict that is stored on the rate.
 */
export async function checkRate(rate, ctx = {}) {
  const flags = [], reasons = [];
  const out = (decision, confidence, stats = {}, extra = {}) => ({
    decision, confidence: Math.round(confidence * 100) / 100, flags, reasons, stats, reviewed_at: new Date(), ...extra,
  });
  const lo = Number(rate.price_min ?? rate.price_max), hi = Number(rate.price_max ?? rate.price_min);
  if (!(lo > 0) || !(hi > 0)) {
    flags.push("no_price");
    reasons.push("No price, or a price of zero.");
    return out("hold", 0);
  }
  if (hi < lo) {
    flags.push("max_below_min");
    reasons.push("Maximum is lower than minimum.");
    return out("hold", 0);
  }
  const c = ctx.commodity ?? (await M.Commodity.findById(rate.commodity_id).lean());
  const l = ctx.location ?? (await M.Location.findById(rate.location_id).lean()) ?? {};
  const b = ctx.byProduct !== undefined ? ctx.byProduct : c && (await catalogueOf(c));
  if (!b || !b.has_data) {
    flags.push(b ? "no_history" : "not_in_catalogue");
    reasons.push(b ? "No price history for this product yet, so nothing to compare with." : "This product is not in the customer catalogue.");
    return out("hold", 0.3);
  }
  const closed = await M.MandiClosedDay.exists({ date: rate.rate_date, location_id: { $in: [rate.location_id, null] } });
  if (closed) {
    flags.push("mandi_closed");
    reasons.push("The mandi is marked closed on this day.");
    return out("hold", 0.2);
  }

  const product = b.product ?? b.division, byProduct = b.matched_by_product ?? b.by_product;
  const priceType = ctx.priceType ?? (await datasetRateType(rate.rate_type, product, byProduct));
  const band = bandFor(b, priceType);
  const station = l.name ?? null;
  let province = l.province ?? null;
  if (!province && station) province = (await M.PriceRecord.findOne({ station, province: { $ne: null } }, { province: 1 }).lean())?.province ?? null;
  const m = mid(lo, hi);
  const date = rate.rate_date;
  const notThis = rate._id != null ? { rate_id: { $ne: rate._id } } : {};
  const stats = { price_type: priceType, mid: m, band_p99: band.p99, band_learnt: band.learnt };

  // the range itself
  const spread = (hi - lo) / lo;
  stats.spread = Math.round(spread * 1000) / 1000;
  const wide = spread > Math.max(0.5, 3 * band.spread_p99);
  if (wide) {
    flags.push("wide_range");
    reasons.push(`The range ${rs(lo)}–${rs(hi)} is unusually wide (${pct(spread)} between min and max).`);
  }

  // 1. this mandi's own recent rates
  let stationState = "none", stationRef = null, stationDelta = null, stationLast = null;
  if (station) {
    const hist = await M.PriceRecord.find(
      { product, by_product: byProduct, price_type: priceType, station, record_date: { $gte: addDays(date, -21), $lt: date }, price_valid: true, ...notThis },
      { minimum: 1, maximum: 1, record_date: 1 },
    ).sort({ record_date: -1, _id: -1 }).limit(3).lean();
    if (hist.length) {
      stationRef = median(hist.map((r) => mid(r.minimum, r.maximum)));
      stationLast = hist[0];
      const gap = Math.max(1, daysBetween(date, hist[0].record_date));
      // on a ratio scale (÷10 is as far off as ×10); one mandi never moves more than ×2 between reports here
      const allowed = Math.min(Math.max(Math.log1p(band.p99) * Math.sqrt(Math.min(gap, 9)), Math.log(1.03)), Math.log(2));
      stationDelta = m / stationRef - 1;
      stationState = Math.abs(Math.log(m / stationRef)) <= allowed ? "ok" : "bad";
      Object.assign(stats, { station_ref: stationRef, station_delta: Math.round(stationDelta * 1000) / 1000, station_allowed: Math.round(Math.expm1(allowed) * 1000) / 1000, station_points: hist.length, station_gap_days: gap });
    }
  }

  // 2. the other mandis, last 3 days: the province's, or all Pakistan's
  let peerState = "none", peerMedian = null, peerDev = null, peerScope = null, peerZ = null;
  const peerFilter = { product, by_product: byProduct, price_type: priceType, record_date: { $gte: addDays(date, -3), $lte: date }, price_valid: true, ...notThis, ...(station && { station: { $ne: station } }) };
  // the market of the day itself when at least 5 other mandis reported it (so a move today is the market's,
  // not diluted by the days before), else the last 3 days together
  const pick = (rows) => {
    const sameDay = rows.filter((r) => r.record_date === date);
    return sameDay.length >= 5 ? [sameDay, "today"] : [rows, "3 days"];
  };
  let peers = [], peerWindow = null;
  if (province) [peers, peerWindow] = pick(await M.PriceRecord.find({ ...peerFilter, province }, { minimum: 1, maximum: 1, record_date: 1 }).sort({ record_date: -1 }).limit(400).lean());
  peerScope = "province";
  if (peers.length < 5) {
    [peers, peerWindow] = pick(await M.PriceRecord.find(peerFilter, { minimum: 1, maximum: 1, record_date: 1 }).sort({ record_date: -1 }).limit(600).lean());
    peerScope = "pakistan";
  }
  if (peers.length >= 5) {
    // robust z-score on a ratio scale: median and MAD of the log prices
    const logs = peers.map((r) => Math.log(mid(r.minimum, r.maximum)));
    const med = median(logs);
    const scale = Math.max(1.4826 * median(logs.map((x) => Math.abs(x - med))), 0.01);
    const dev = Math.log(m) - med;
    peerMedian = Math.exp(med);
    peerDev = Math.expm1(dev);
    peerZ = Math.abs(dev) / scale;
    peerState = (peerZ <= 3.5 || Math.abs(dev) <= Math.log1p(Math.max(band.p95, 0.03))) && Math.abs(dev) < Math.log(2) ? "ok" : "bad";
    Object.assign(stats, { peer_scope: peerScope, peer_window: peerWindow, peer_count: peers.length, peer_median: peerMedian, peer_dev: Math.round(peerDev * 1000) / 1000, peer_z: Math.round(peerZ * 10) / 10 });
  }

  // decision
  let decision, confidence;
  if (stationState === "ok" && peerState === "ok") [decision, confidence] = ["approve", 0.97];
  else if (stationState === "ok" && peerState === "none") [decision, confidence] = ["approve", 0.85];
  else if (stationState === "none" && peerState === "ok") [decision, confidence] = ["approve", 0.85];
  else if (stationState === "ok" && peerState === "bad") {
    // this mandi is always away from the others (its own level): fine while it is close to its own rates
    [decision, confidence] = Math.abs(Math.log1p(stationDelta)) <= Math.log1p(Math.max(band.p95, 0.03)) ? ["approve", 0.88] : ["hold", 0.6];
    if (decision === "hold") reasons.push(`Far from other mandis (${pct(peerDev)} vs the ${peerScope === "province" ? province : "Pakistan"} median ${rs(peerMedian)}).`);
  } else if (stationState === "bad" && peerState === "ok") {
    // the market moved since this mandi's last rate, and this rate moved with it
    [decision, confidence] = ["approve", 0.88];
  } else if (stationState === "none" && peerState === "none") {
    flags.push("cold_start");
    reasons.push("No earlier rate at this mandi and too few rates from other mandis to compare with.");
    [decision, confidence] = ["hold", 0.4];
  } else {
    [decision, confidence] = ["hold", 0.1];
  }
  if (stationState === "bad" && decision === "hold")
    reasons.push(`${pct(stationDelta)} vs this mandi's last rate ${priceText(stationLast.minimum, stationLast.maximum)} on ${stationLast.record_date} (normal move: up to ${pct(stats.station_allowed)}).`);
  if (peerState === "bad" && decision === "hold" && !reasons.some((x) => x.startsWith("Far from")))
    reasons.push(`${pct(peerDev)} vs the ${peerScope === "province" ? province : "Pakistan"} median ${rs(peerMedian)} (${peers.length} rates, ${peerWindow === "today" ? "today" : "last 3 days"}).`);
  if (stationState === "bad") flags.push("station_jump");
  if (peerState === "bad") flags.push("peer_outlier");
  if (wide) [decision, confidence] = ["hold", Math.min(confidence, 0.5)];
  if (decision === "hold") {
    const ref = peerMedian ?? stationRef;
    const slip = ref ? slipOf(m / ref) : null;
    if (slip) {
      flags.push("unit_slip");
      reasons.push(`Looks like a price ${slip}: about ${rs(m)} against ${rs(ref)}.`);
      stats.suggested = { min: Math.round(lo * (ref / m)), max: Math.round(hi * (ref / m)) };
    }
  }
  return out(decision, confidence, stats);
}

/** The message ops sends the rep (English and Urdu) for the held rates of a report. */
function opsMessage(where, held) {
  const en = held.map(({ rate, name, review }) => `${name} ${priceText(rate.price_min, rate.price_max)}: ${review.reasons.join(" ")}`).join("\n");
  const ur = held.map(({ rate, name }) => `${name} ${priceText(rate.price_min, rate.price_max)}`).join("، ");
  return {
    ops_message: `${where}: please check ${held.length === 1 ? "this rate" : "these rates"} and send again if it is wrong.\n${en}`,
    ops_message_ur: `${where}: براہ کرم یہ ریٹ چیک کریں، غلط ہو تو درست کر کے دوبارہ بھیجیں: ${ur}`,
  };
}

/**
 * Check a report's rates that are not on the apps yet and, when the settings allow, approve it or send it to ops.
 * Returns the report's verdict (also stored on it), or null when the bot is off or there was nothing to check.
 * Never throws for a bad rate; a failure inside is logged and the report simply waits for the admin.
 */
export async function botReview(sid, { force = false } = {}) {
  const set = await botSettings();
  if (!set.enabled && !force) return null;
  const s = await M.RateSubmission.findById(sid).lean();
  if (!s || s.status === "draft" || s.status === "rejected") return null;
  const rates = await M.Rate.find({ submission_id: sid, published: false }).sort({ _id: 1 }).lean();
  if (!rates.length) return null;
  const a = await M.RepAssignment.findById(s.assignment_id).lean();
  const l = (a && (await M.Location.findById(a.location_id).lean())) ?? {};

  const checked = [];
  for (const rate of rates) {
    const c = await M.Commodity.findById(rate.commodity_id).lean();
    const review = await checkRate(rate, { commodity: c, location: l });
    await M.Rate.updateOne({ _id: rate._id }, { $set: { ai_review: review } });
    checked.push({ rate, name: c?.name ?? `#${rate.commodity_id}`, review });
  }
  const held = checked.filter((x) => x.review.decision !== "approve" || x.review.confidence < set.min_confidence);
  const confidence = Math.min(...checked.map((x) => x.review.confidence));
  const decision = held.length ? "hold" : "approve";
  const where = `${l.name ?? "Mandi"} · ${s.report_date}`;
  const verdict = {
    decision, confidence, checked: checked.length, held: held.length,
    summary: held.length
      ? `${held.length} of ${checked.length} rate${checked.length > 1 ? "s" : ""} need a check: ${held.map((x) => `${x.name} (${x.review.flags.join(", ") || "low confidence"})`).join("; ")}`
      : `All ${checked.length} rate${checked.length > 1 ? "s" : ""} in line with this mandi and the market.`,
    ...(held.length && opsMessage(where, held)),
    mode: set.auto_approve ? "auto" : "advise",
    reviewed_at: new Date(),
  };
  await M.RateSubmission.updateOne({ _id: sid }, { $set: { ai_review: verdict } });
  if (!set.auto_approve) return verdict;

  if (decision === "approve") {
    if (s.status === "accepted") await acceptNewRates(sid);
    else await setSubmissionStatus(sid, "accepted", "Checked and approved automatically");
    await insert(M.AdminLog, { admin_id: null, action: "bot: report accepted", target: `submission ${sid}`, detail: { rates: checked.length, confidence } });
    verdict.applied = "accepted";
  } else if (["sent", "waiting"].includes(s.status) || (s.status === "ops" && s.ai_review)) {
    // to ops (an accepted report keeps its live rates; its new ones simply wait)
    if (s.status !== "ops") await setSubmissionStatus(sid, "ops", "Checking a rate with you");
    await insert(M.AdminLog, { admin_id: null, action: "bot: report to ops", target: `submission ${sid}`, detail: { held: held.map((x) => ({ rate_id: x.rate._id, flags: x.review.flags })) } });
    if (set.ask_rep && a) await notify(a.rep_id, "review", "Please check your rate", verdict.ops_message.split("\n").slice(1).join(" ").slice(0, 400), "records");
    verdict.applied = "ops";
  }
  await M.RateSubmission.updateOne({ _id: sid }, { $set: { "ai_review.applied": verdict.applied ?? null } });
  return verdict;
}

/** A safe call after a rep sends: the report still stands if the check fails. */
export async function botReviewSafe(sid) {
  try {
    return await botReview(sid);
  } catch (e) {
    console.error(`bot: report ${sid}:`, e.message);
    return null;
  }
}

/** Reports sent in the last days the bot has not checked yet (it was off, or a check failed): one pass. */
export async function botPass({ days = 3, limit = 50 } = {}) {
  const set = await botSettings();
  if (!set.enabled) return 0;
  const since = addDays(new Date(Date.now() + 5 * 3_600_000).toISOString().slice(0, 10), -days);
  const unpublished = await M.Rate.distinct("submission_id", { published: false, ai_review: null, rate_date: { $gte: since } });
  const subs = await M.RateSubmission.find({ _id: { $in: unpublished }, status: { $in: ["sent", "accepted"] } }, { _id: 1 }).limit(limit).lean();
  for (const s of subs) await botReviewSafe(s._id);
  return subs.length;
}
