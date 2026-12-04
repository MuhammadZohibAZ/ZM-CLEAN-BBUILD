// What happens when something changes state: the rules that were Postgres triggers before the move to
// MongoDB, now called explicitly by the routes and jobs (and covered by test/smoke.mjs).
//
// Rep rate → admin → customers:
//   1. a rep sends a report (PUT /rep/submissions): its rates are saved unpublished;
//   2. the admin accepts it (setSubmissionStatus(..., "accepted")): each rate becomes a price_records row
//      (source "rep") — so the customer app's cards, mandi tables and trend charts include it, for every
//      customer who can open that product (free trial or paid) — a "New rate" update goes to both apps,
//      customers who follow / subscribe to / trial the product are notified, and the rep hears "Report accepted";
//   3. sending it back or taking it down removes those rows and hides their "New rate" updates again.
import { M, insert, byId } from "./db.js";
import { marketRecord } from "./models.js";
import { escapeRegex } from "./http.js";

export const notify = (user_id, kind, title, body = null, link = null) =>
  insert(M.Notification, { user_id, kind, title, body: body ?? null, link: link ?? null });

/** "Ex-mill rate" / "mandi" / null → "Ex-Mill Rate" / "Mandi Rate" / "Mandi Rate" (the names in price_records). */
export function canonicalRateType(t) {
  return rateTypeChoices(t)[0];
}

// The rep app's price-type options are named differently from the market data's rate types; a rate must
// land on the data's name, or the customer app shows it as a rate type of its own beside the history.
const REP_RATE_TYPES = {
  "retail (parchun)": ["Retail Rate"], parchun: ["Retail Rate"], retail: ["Retail Rate"],
  "broker/dealer": ["Broker Rate", "Dealer Rate"], "dealer/broker": ["Dealer Rate", "Broker Rate"],
  farmgate: ["Farm Rate"], "farm gate": ["Farm Rate"], farm: ["Farm Rate"],
  stock: ["Stock Rate"], mandi: ["Mandi Rate"], wholesale: ["Wholesale Rate"], export: ["Export Rate"],
  "ex-mill": ["Ex-Mill Rate"], "ex mill": ["Ex-Mill Rate"], mill: ["Ex-Mill Rate"], "mill gate": ["Ex-Mill Rate"], millgate: ["Ex-Mill Rate"],
  broker: ["Broker Rate"], dealer: ["Dealer Rate"],
};
/** The market data's names a rate type may stand for, most likely first. */
function rateTypeChoices(t) {
  const s = String(t ?? "").trim();
  if (!s) return ["Mandi Rate"];
  const key = s.toLowerCase().replace(/\s+rate$/, "").replace(/\s+/g, " ");
  if (REP_RATE_TYPES[key]) return REP_RATE_TYPES[key];
  const cap = s.toLowerCase().replace(/(^|[^a-z0-9])([a-z])/g, (_, a, b) => a + b.toUpperCase());
  return [/ rate$/i.test(s) ? cap : `${cap} Rate`];
}
/** The rate type a rate is stored under for this product: of the names it may stand for ("Broker/Dealer"),
 * the one the product's history uses most. */
export async function datasetRateType(t, product, byProduct) {
  const choices = rateTypeChoices(t);
  if (choices.length === 1) return choices[0];
  const counts = await Promise.all(choices.map((price_type) => M.PriceRecord.countDocuments({ product, by_product: byProduct, price_type })));
  return choices[counts.indexOf(Math.max(...counts))];
}

const rs = (n) => Math.round(Number(n)).toLocaleString("en-US");
/** "Rs 2,500–4,550" (or one price when there is only one) */
export function priceText(min, max) {
  const lo = min ?? max, hi = max ?? min;
  if (lo == null) return "Rs –";
  return `Rs ${rs(lo)}${hi != null && hi !== lo ? `–${rs(hi)}` : ""}`;
}

const numOrNull = (v) => (v === "" || v == null || !Number.isFinite(Number(v)) ? null : Number(v));
/** "12%", "12-14", "12 – 14 %" → [12, 14] */
function moistureRange(v) {
  const m = String(v ?? "").match(/(\d+(?:\.\d+)?)(?:\s*[-–]\s*(\d+(?:\.\d+)?))?/);
  return m ? [Number(m[1]), Number(m[2] ?? m[1])] : [null, null];
}

/** A commodity's catalogue entry, linking it by name the first time if it was never linked. */
export async function catalogueOf(commodity) {
  if (commodity.by_product_id != null) return M.ByProduct.findById(commodity.by_product_id).lean();
  const name = new RegExp(`^${escapeRegex(commodity.name)}$`, "i");
  const b = await M.ByProduct.findOne({ division: commodity.category, $or: [{ display_name: name }, { display_name: { $in: [null, ""] }, by_product: name }] }).lean();
  if (b) await M.Commodity.updateOne({ _id: commodity._id }, { $set: { by_product_id: b._id } });
  return b;
}

/**
 * One rate → its price_records row (or the row updated, if it is there already).
 * Returns false when the commodity has no catalogue entry (then no customer view can show it).
 */
export async function publishRateRecord(rateId, source = "rep") {
  const r = await M.Rate.findById(rateId).lean();
  if (!r) return false;
  const c = await M.Commodity.findById(r.commodity_id).lean();
  const b = c && (await catalogueOf(c));
  if (!b) return false;
  const l = (await M.Location.findById(r.location_id).lean()) ?? {};
  const product = b.product ?? b.division;
  const byProduct = b.matched_by_product ?? b.by_product;
  // a by-product with no data until now: the market API finds it by these names from now on
  if (b.product == null || b.matched_by_product == null || !b.has_data)
    await M.ByProduct.updateOne({ _id: b._id }, { $set: { product, matched_by_product: byProduct, has_data: true } });
  // The cards only count quotes from a known market (province + district + station): fill what the
  // location lacks, so an approved rate is never left out of them.
  let province = l.province;
  if (!province && l.name) province = (await M.PriceRecord.findOne({ station: l.name, province: { $ne: null } }, { province: 1 }).lean())?.province;
  const a = r.attributes ?? {};
  const [mMin, mMax] = a.moisture ? moistureRange(a.moisture) : [null, null];
  const record = {
    record_date: r.rate_date, price_type: await datasetRateType(r.rate_type, product, byProduct), product, by_product: byProduct,
    province: province || "Pakistan", district: l.district || l.name || "Unknown", station: l.name || "Unknown",
    minimum: r.price_min ?? r.price_max ?? r.price_avg, maximum: r.price_max ?? r.price_min ?? r.price_avg,
    arrivals: numOrNull(a.arrivals), arrivals_unit: numOrNull(a.arrivals_unit),
    origin: a.origin, variety: a.variety, color: a.color, new_old: a.new_old, quality: a.quality, specification: a.specification,
    moisture_raw: a.moisture == null ? null : String(a.moisture), moisture_min: mMin, moisture_max: mMax,
    source, rate_id: r._id,
  };
  const doc = marketRecord(record);
  const existing = await M.PriceRecord.findOne({ rate_id: r._id }, { _id: 1, created_at: 1 }).lean();
  if (existing) {
    await M.PriceRecord.replaceOne({ _id: existing._id }, { ...doc, _id: existing._id, created_at: existing.created_at });
  } else {
    await insert(M.PriceRecord, doc);
    await M.ByProduct.updateOne({ _id: b._id }, { $inc: { record_count: 1 } });
  }
  return true;
}

/** Customers who should hear about a new rate for this commodity: favourites, active subscriptions and trials. */
export async function notifyFollowers(commodityId, title, body, link) {
  const at = new Date();
  const ids = new Set([
    ...(await M.Favorite.distinct("user_id", { commodity_id: commodityId })),
    ...(await M.Subscription.distinct("user_id", { commodity_id: commodityId, status: "active", ends_at: { $gt: at } })),
    ...(await M.ProductTrial.distinct("user_id", { commodity_id: commodityId, ends_at: { $gt: at } })),
  ]);
  if (!ids.size) return 0;
  const users = await M.User.find({ _id: { $in: [...ids] }, status: "active", role: "customer" }, { _id: 1 }).lean();
  for (const u of users) await notify(u._id, "rate", title, body, link);
  return users.length;
}

const REVIEW_TITLE = { rejected: "Report needs fixing", waiting: "Report is being checked", accepted: "Report accepted" };

/**
 * Change a report's status (admin review, take-down) and do what follows from it. Returns the rates of an
 * accepted report that could not reach the customer views (commodity not in the catalogue), if any.
 */
export async function setSubmissionStatus(sid, status, reviewNote = null) {
  const s = await M.RateSubmission.findById(sid).lean();
  if (!s) return [];
  await M.RateSubmission.updateOne({ _id: sid }, { $set: { status, review_note: reviewNote ?? null, updated_at: new Date() } });
  if (s.status === status) return [];

  const rates = await M.Rate.find({ submission_id: sid }).sort({ _id: 1 }).lean();
  const rateIds = rates.map((r) => r._id);
  await M.Rate.updateMany({ submission_id: sid }, { $set: { published: status === "accepted" } });
  const missing = [];
  if (status === "accepted") {
    for (const r of rates) missing.push(...(await announceRate(r._id)));
  } else if (s.status === "accepted") {
    // taken back: out of the customer views again, and its "New rate" updates with it
    await unpublishRates(rateIds);
  }
  if (REVIEW_TITLE[status]) {
    const a = await M.RepAssignment.findById(s.assignment_id, { rep_id: 1 }).lean();
    if (a) await notify(a.rep_id, "review", REVIEW_TITLE[status], reviewNote ?? s.report_date, "records");
  }
  return missing;
}

/** One accepted rate → the customer views (price_records), the public "New rate" update and its followers.
 * Returns [{rate_id, commodity}] when its product has no catalogue entry, so it can't reach the cards. */
export async function announceRate(rateId) {
  const r = await M.Rate.findById(rateId).lean();
  if (!r) return [];
  const c = (await M.Commodity.findById(r.commodity_id).lean()) ?? { name: `#${r.commodity_id}` };
  const loc = (await M.Location.findById(r.location_id, { name: 1 }).lean())?.name ?? "";
  const missing = (await publishRateRecord(r._id, "rep")) ? [] : [{ rate_id: r._id, commodity: c.name }];
  const rateType = canonicalRateType(r.rate_type);
  const body = `${loc} · ${priceText(r.price_min, r.price_max)}`;
  await insert(M.Update, {
    audience: "all", kind: "rate",
    title: `New rate: ${c.name}`, title_ur: `نیا ریٹ: ${c.name_ur || c.name}`,
    body: `${body} · ${rateType}`,
    commodity_id: r.commodity_id, location_id: r.location_id, link: "rates",
    data: { rate_id: r._id, rate_date: r.rate_date, price_min: r.price_min, price_max: r.price_max, rate_type: rateType, commodity: c.name, location: loc },
  });
  await notifyFollowers(r.commodity_id, `New rate: ${c.name}`, body, "rates");
  return missing;
}

/** Rates a rep added to a report after it was accepted (a later form the same day): accepting the report again
 * publishes just these; the rates already accepted stay live. Returns { count, missing }. */
export async function acceptNewRates(sid) {
  const fresh = await M.Rate.find({ submission_id: sid, published: false }).sort({ _id: 1 }).lean();
  const missing = [];
  for (const r of fresh) {
    await M.Rate.updateOne({ _id: r._id }, { $set: { published: true } });
    missing.push(...(await announceRate(r._id)));
  }
  if (fresh.length) {
    const s = await M.RateSubmission.findById(sid, { assignment_id: 1, report_date: 1 }).lean();
    const a = s && (await M.RepAssignment.findById(s.assignment_id, { rep_id: 1 }).lean());
    if (a) await notify(a.rep_id, "review", "Report accepted", s.report_date, "records");
  }
  return { count: fresh.length, missing };
}

/** Rates leave the customer views: their price_records rows go and their "New rate" updates are hidden. */
export async function unpublishRates(rateIds) {
  if (!rateIds.length) return;
  const gone = await M.PriceRecord.find({ rate_id: { $in: rateIds } }, { product: 1, by_product: 1 }).lean();
  await M.PriceRecord.deleteMany({ rate_id: { $in: rateIds } });
  for (const p of gone) await M.ByProduct.updateOne({ product: p.product, matched_by_product: p.by_product, record_count: { $gt: 0 } }, { $inc: { record_count: -1 } });
  await M.Update.updateMany({ kind: "rate", "data.rate_id": { $in: rateIds } }, { $set: { hidden: true } });
}

export const onRepApproved = (userId) => notify(userId, "info", "Account approved", "You can send rates now.", "home");

export const onStationReply = (q) =>
  notify(q.rep_id, "info", `${q.status === "approved" ? "Station added: " : "Station not added: "}${q.name}`, q.reply ?? null, "stations");

export const onPayoutStatus = (p) =>
  notify(p.rep_id, "payment", p.status === "paid" ? "Payment sent" : "Payment on hold",
    p.status === "paid" ? `Rs ${p.amount} for ${p.month}` : p.hold_reason ?? p.month, "payslip");

/** A paid payment: a subscription per product (after any current one), linked to the payment, and a notification. */
export async function activatePayment(paymentId, reference = null) {
  const p = await M.Payment.findById(paymentId).lean();
  if (!p) return;
  const at = new Date();
  const items = p.items.map((it) => ({ ...it }));
  let sid = null;
  for (const it of items) {
    if (it.subscription_id != null) continue;
    const current = await M.Subscription.findOne({ user_id: p.user_id, commodity_id: it.commodity_id, status: "active", ends_at: { $gt: at } }, { ends_at: 1 }).sort({ ends_at: -1 }).lean();
    const start = current && current.ends_at > at ? current.ends_at : at;
    const s = await insert(M.Subscription, {
      user_id: p.user_id, commodity_id: it.commodity_id, months: p.months,
      starts_at: start, ends_at: new Date(start.getTime() + p.months * 30 * 86_400_000),
    });
    it.subscription_id = sid = s._id;
  }
  await M.Payment.updateOne({ _id: p._id }, { $set: { status: "paid", reference: reference ?? p.reference, items } });
  if (p.renewal_of != null)
    await M.Subscription.updateOne({ _id: p.renewal_of }, { $set: { renewed_by: sid, renew_attempts: 0, next_renew_at: null } });
  const names = [...(await byId(M.Commodity, items.map((i) => i.commodity_id), { name: 1 })).values()].map((c) => c.name).sort().join(", ");
  await notify(p.user_id, "payment", p.renewal_of == null ? "Payment received" : "Subscription renewed",
    `Rs ${p.amount} for ${names}, ${p.months} month(s)`, "billing");
}

/** The team checked a bank/wallet transfer receipt. */
export async function onDirectPaymentChecked(p) {
  if (p.status === "paid") return activatePayment(p._id ?? p.id, null);
  return notify(p.user_id, "payment", "Payment not received", `Rs ${p.amount} for ${p.months} month(s)`, "billing");
}
