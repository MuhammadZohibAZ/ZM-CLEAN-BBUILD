import { Router } from "express";
import { M, byId, insert, out, outAll, tx } from "../db.js";
import { auth, escapeRegex, fail, h, id, need, now, today } from "../http.js";
import { placeId } from "../places.js";
import { videoPay } from "../settings.js";
import { unpublishRates } from "../events.js";
import { botReviewSafe } from "../bot.js";

const r = Router();
r.use(auth("rep"));
r.use((req, res, next) => refreshPay(req, res, next).catch(next));

const COUNTED = ["sent", "waiting", "ops", "accepted"];
// video pay is set in the admin panel (App settings → Rep app); VIDEO_PAY is the starting value
let VIDEO_PAY = Number(process.env.VIDEO_PAY || 50);
const refreshPay = async (_req, _res, next) => { VIDEO_PAY = await videoPay(); next(); };
const PERIOD_START = 12;

const dateOf = (v) => {
  if (!v) return today();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v))) fail(400, "date must be YYYY-MM-DD");
  return v;
};
const addDays = (iso, n) => new Date(Date.parse(iso) + n * 86_400_000).toISOString().slice(0, 10);
const isFriday = (iso) => new Date(iso).getUTCDay() === 5;

export function periodOf(q) {
  if (/^\d{4}-\d{2}$/.test(q ?? "")) return q;
  const t = today(), [y, m, d] = t.split("-").map(Number);
  return d >= PERIOD_START ? t.slice(0, 7) : new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7);
}
export function rangeOf(period) {
  const [y, m] = period.split("-").map(Number);
  return { from: `${period}-${PERIOD_START}`, to: new Date(Date.UTC(y, m, PERIOD_START - 1)).toISOString().slice(0, 10) };
}
const previousPeriod = (period) => {
  const [y, m] = period.split("-").map(Number);
  return new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7);
};

/** a rep's reports in a date range, with the station's pay (counted reports only) */
async function countedReports(repId, from, to) {
  const as = await M.RepAssignment.find({ rep_id: repId }).lean();
  const byAssignment = new Map(as.map((a) => [a._id, a]));
  const subs = await M.RateSubmission.find({ assignment_id: { $in: as.map((a) => a._id) }, report_date: { $gte: from, $lte: to }, status: { $in: COUNTED } }).lean();
  return subs.map((s) => ({ ...s, a: byAssignment.get(s.assignment_id) }));
}

async function payDays(repId, from, to) {
  const last = to < today() ? to : today();
  if (from > last) return [];
  const active = await M.RepAssignment.find({ rep_id: repId, active: true }, { location_id: 1 }).lean();
  const stations = active.length;
  const closed = new Map((await M.MandiClosedDay.find({
    date: { $gte: from, $lte: last },
    $or: [{ location_id: null }, { location_id: { $in: active.map((a) => a.location_id) } }],
  }).lean()).map((x) => [x.date, x.reason]));
  const rows = (await countedReports(repId, from, last)).map((s) => ({ d: s.report_date, c: s.completeness, pay_full: s.a.pay_full, pay_partial: s.a.pay_partial, loc: s.a.location_id }));
  const videos = await M.RepVideo.find({ rep_id: repId, status: { $ne: "rejected" }, video_date: { $gte: from, $lte: last } }, { video_date: 1, location_id: 1 }).lean();
  const notes = await M.RepDayNote.find({ rep_id: repId, date: { $gte: from, $lte: last } }).lean();
  const days = [];
  for (let date = from; date <= last; date = addDays(date, 1)) {
    const sent = rows.filter((x) => x.d === date);
    const full = sent.filter((x) => x.c === "full").length;
    const off = closed.has(date) || isFriday(date);
    const kind = !sent.length ? (off ? "c" : "a") : stations && full >= stations ? "f" : "h";
    const sentAt = new Set(sent.map((x) => x.loc));
    const vids = videos.filter((v) => v.video_date === date);
    const withVideo = [...sentAt].filter((loc) => vids.some((v) => v.location_id === loc)).length || (sentAt.size && vids.some((v) => v.location_id == null) ? 1 : 0);
    const why = notes.filter((n) => n.date === date).map((n) => n.reason).join("; ") || (off && !sent.length ? closed.get(date) || "Friday" : null);
    days.push({
      date, kind, reports: sent.length, videos: withVideo,
      amount: sent.reduce((t, x) => t + (x.c === "full" ? x.pay_full : x.pay_partial), 0) + withVideo * VIDEO_PAY,
      why,
    });
  }
  return days;
}
const periodDays = (repId, period) => { const { from, to } = rangeOf(period); return payDays(repId, from, to); };
const earnedOf = (days) => days.reduce((t, d) => t + d.amount, 0);
const countOf = (days, k) => days.filter((d) => d.kind === k).length;

/** the rep's active stations with their mandi names */
async function stationsOf(repId) {
  const as = await M.RepAssignment.find({ rep_id: repId, active: true }).lean();
  const ls = await byId(M.Location, as.map((a) => a.location_id), { name: 1, name_ur: 1, district: 1 });
  return as.map((a) => ({ a, l: ls.get(a.location_id) ?? {} })).sort((x, y) => String(x.l.name).localeCompare(String(y.l.name)) || x.a.category.localeCompare(y.a.category));
}

async function repCommodities(repId) {
  const ids = await M.RepCommodity.distinct("commodity_id", { rep_id: repId });
  return outAll(await M.Commodity.find({ _id: { $in: ids } }).sort({ category: 1, name: 1 }).lean());
}

r.get("/today", h(async (req, res) => {
  const date = dateOf(req.query.date);
  const [day] = await payDays(req.user.id, date, date);
  const st = await stationsOf(req.user.id);
  const subs = new Map((await M.RateSubmission.find({ assignment_id: { $in: st.map((x) => x.a._id) }, report_date: date }).lean()).map((s) => [s.assignment_id, s]));
  const video = await M.RepVideo.findOne({ rep_id: req.user.id, video_date: date }).sort({ _id: -1 }).lean();
  const account = await M.RepProfile.findOne({ user_id: req.user.id }, { _id: 0, status: 1, cnic_status: 1, cnic_note: 1, terms_accepted_at: 1 }).lean();
  res.json({
    date,
    period: { key: periodOf(), ...rangeOf(periodOf()) },
    earned_today: day?.amount ?? 0,
    video_pay: VIDEO_PAY,
    closed: !!day && day.kind === "c",
    stations: st.map(({ a, l }) => {
      const s = subs.get(a._id);
      return {
        assignment_id: a._id, category: a.category, location_id: a.location_id, pay_full: a.pay_full, pay_partial: a.pay_partial,
        location: l.name ?? null, location_ur: l.name_ur ?? null,
        submission_id: s?._id ?? null, status: s?.status ?? "todo", completeness: s?.completeness ?? null, submitted_at: s?.submitted_at ?? null, sent_by: s?.sent_by ?? null,
      };
    }),
    commodities: await repCommodities(req.user.id),
    video: video ? out(video) : null,
    account: account ?? null,
  });
}));

r.get("/stations", h(async (req, res) => res.json({
  stations: (await stationsOf(req.user.id)).map(({ a, l }) => ({ ...out(a), location: l.name ?? null, location_ur: l.name_ur ?? null, district: l.district ?? null })),
  requests: outAll(await M.StationRequest.find({ rep_id: req.user.id }).sort({ _id: -1 }).lean()),
})));

r.post("/station-requests", h(async (req, res) => {
  const name = String(need(req.body.name, "name")).trim();
  const cats = need(req.body.categories, "categories");
  if (!Array.isArray(cats) || !cats.length) fail(400, "pick at least one category");
  if (await M.StationRequest.exists({ rep_id: req.user.id, name, status: "pending" })) fail(409, "already requested");
  res.status(201).json(out(await insert(M.StationRequest, { rep_id: req.user.id, name, categories: cats.map(String) })));
}));

r.get("/commodities", h(async (req, res) => res.json(await repCommodities(req.user.id))));

r.put("/commodities", h(async (req, res) => {
  const ids = need(req.body.commodity_ids, "commodity_ids");
  if (!Array.isArray(ids)) fail(400, "commodity_ids must be a list");
  const list = [...new Set(ids.map((x) => id(x, "commodity_ids")))];
  if ((await M.Commodity.countDocuments({ _id: { $in: list } })) !== list.length) fail(400, "invalid value");
  await tx(async () => {
    await M.RepCommodity.deleteMany({ rep_id: req.user.id });
    if (list.length) await M.RepCommodity.insertMany(list.map((commodity_id) => ({ rep_id: req.user.id, commodity_id })));
  });
  res.json({ ok: true, count: list.length });
}));

r.put("/submissions", h(async (req, res) => {
  const b = req.body;
  const a = b.assignment_id
    ? await M.RepAssignment.findOne({ _id: id(b.assignment_id, "assignment_id"), rep_id: req.user.id, active: true }).lean()
    : await stationFor(req.user, b.station, b.category);
  if (!a) fail(404, "no such station");
  const date = dateOf(b.report_date);
  if (date > today()) fail(400, "date is in the future");
  const status = b.status === "draft" ? "draft" : "sent";
  const items = Array.isArray(b.items) ? b.items : [];
  if (status === "sent") {
    // a rep still under review can send too: every report waits for the admin's approval before customers see it
    if (!items.length) fail(400, "add at least one rate");
    for (const it of items) {
      if (!it.commodity_id && !String(it.name ?? "").trim()) fail(400, "commodity_id is required");
      if (it.price_min == null && it.price_max == null) fail(400, "each rate needs a price");
      if (it.price_min != null && it.price_max != null && Number(it.price_min) > Number(it.price_max)) fail(400, "Maximum is lower than Minimum");
      if (!it.rate_type && !b.rate_type) fail(400, "pick a rate type for each item");
    }
  }
  const given = [...new Set(items.filter((it) => it.commodity_id).map((it) => id(it.commodity_id, "commodity_id")))];
  if ((await M.Commodity.countDocuments({ _id: { $in: given } })) !== given.length) fail(400, "invalid value");
  const old = await M.RateSubmission.findOne({ assignment_id: a._id, report_date: date }).lean();
  const reviewed = old && ["ops", "accepted"].includes(old.status);
  if (reviewed && status === "draft") fail(409, "this report is already checked and can't be changed");
  // One report per station per day (pay counts station-days). Each send is one product form: its products replace
  // their earlier rates in the report and the other products stay, so a rep can send several forms in a day.
  const resolved = [];
  for (const it of items)
    resolved.push({ ...it, commodity_id: it.commodity_id ? id(it.commodity_id, "commodity_id") : await commodityFor(it.name, b.product, a.category) });
  const ids = [...new Set(resolved.map((it) => it.commodity_id))];
  if (old && old.status !== "draft" && date !== today() && (await M.Rate.exists({ submission_id: old._id, commodity_id: { $in: ids } })))
    fail(409, "sent reports can only be corrected on the same day");

  const sid = await tx(async () => {
    const vals = { status, completeness: b.completeness === "partial" ? "partial" : "full", rate_type: b.rate_type ?? null, note: b.note ?? null, submitted_at: status === "sent" ? now() : null };
    // an accepted report keeps its status (its rates stay live); the new rates wait in the admin panel on their own
    let s;
    if (!old) s = (await insert(M.RateSubmission, { ...vals, assignment_id: a._id, report_date: date }))._id;
    else if (reviewed) (await M.RateSubmission.updateOne({ _id: old._id }, { $set: { updated_at: now() } }), (s = old._id));
    else (await M.RateSubmission.updateOne({ _id: old._id }, { $set: { ...vals, updated_at: now(), review_note: null } }), (s = old._id));
    // this form's products replace their earlier rates (out of the customer views first, if they were live)
    await unpublishRates(await M.Rate.distinct("_id", { submission_id: s, commodity_id: { $in: ids }, published: true }));
    await M.Rate.deleteMany({ submission_id: s, commodity_id: { $in: ids } });
    for (const it of resolved) {
      const min = it.price_min ?? null, max = it.price_max ?? null;
      const avg = min != null && max != null ? (Number(min) + Number(max)) / 2 : min ?? max;
      await insert(M.Rate, {
        submission_id: s, commodity_id: it.commodity_id, location_id: a.location_id, rate_date: date,
        price_min: min == null ? null : Number(min), price_max: max == null ? null : Number(max), price_avg: avg == null ? null : Number(avg),
        rate_type: it.rate_type ?? b.rate_type ?? null, attributes: it.attributes ?? {},
        published: false, // published when the admin accepts (events.js)
      });
    }
    return s;
  });
  // the approval bot checks the new rates at once: a report in line with the market goes live by itself
  if (status === "sent") await botReviewSafe(sid);
  res.status(old ? 200 : 201).json(await submission(sid, req.user.id));
}));

/** A rep's station for this report: the mandi by name and the kind of product (Grain, Fertilizer…), as pay is
 * counted per station and kind. A rep without one yet gets it here, at that mandi or their own city. */
async function stationFor(user, station, category) {
  const cat = String(category || "Grain");
  const mine = await M.RepAssignment.find({ rep_id: user.id, active: true }).sort({ _id: 1 }).lean();
  const ls = await byId(M.Location, mine.map((x) => x.location_id), { name: 1 });
  const name = String(station ?? "").trim().toLowerCase();
  const sameCat = (x) => x.category.toLowerCase() === cat.toLowerCase();
  // the named station for this kind of product; with no name, this rep's station for it (else their first)
  const found = name
    ? mine.find((x) => String(ls.get(x.location_id)?.name ?? "").toLowerCase() === name && sameCat(x))
    : mine.find(sameCat) ?? mine[0];
  if (found) return found;
  // a station for this kind of product is added (the admin sets its pay or removes it in Reps & stations)
  const loc = (station && (await placeId(station))) || user.location_id;
  if (!loc) fail(400, "pick your station first");
  const key = { rep_id: user.id, location_id: loc, category: cat };
  const had = await M.RepAssignment.findOneAndUpdate(key, { $set: { active: true } }, { returnDocument: "after" }).lean();
  if (had) return had;
  try {
    return await insert(M.RepAssignment, key);
  } catch (e) {
    if (e?.code === 11000) return M.RepAssignment.findOne(key).lean(); // sent twice at once
    throw e;
  }
}

/** The catalogue by-products (price data), by a forgiving form of their names: case, spaces, hyphens, word order
 * and "grade"/"quality" don't matter ("Maize Grade A" = "Maize A"). Reloaded every 10 minutes. */
const norm = (v) => String(v ?? "").toLowerCase().replace(/(grade|quality)/g, " ").replace(/[^a-z0-9]+/g, " ")
  .trim().split(" ").filter(Boolean).sort().join(" ");
let catalogueCache = null, catalogueAt = 0;
async function catalogue() {
  if (catalogueCache && Date.now() - catalogueAt < 10 * 60_000) return catalogueCache;
  const map = new Map();
  for (const b of await M.ByProduct.find({}, { division: 1, by_product: 1, display_name: 1 }).sort({ _id: 1 }).lean())
    for (const n of [b.display_name, b.by_product]) { const k = norm(n); if (k && !map.has(k)) map.set(k, b); }
  catalogueCache = map; catalogueAt = Date.now();
  return map;
}

/** The commodity for an item the rep app sends by name (with its form's product name for context). It is linked to
 * its catalogue by-product, so an approved rate reaches the customer screens; a name the catalogue doesn't have is
 * still saved (the admin sees "not in the customer catalogue" with the report). */
async function commodityFor(name, product, category) {
  const n = String(name ?? "").trim();
  const map = await catalogue();
  const b = [norm(n), norm(`${product ?? ""} ${n}`)].map((k) => map.get(k)).find(Boolean) ?? null;
  if (b) {
    const linked = await M.Commodity.findOne({ by_product_id: b._id }, { _id: 1 }).sort({ _id: 1 }).lean();
    if (linked) return linked._id;
  }
  const same = await M.Commodity.findOne({ name: new RegExp(`^${escapeRegex(n)}$`, "i") }, { _id: 1 }).lean();
  if (same) {
    if (b) await M.Commodity.updateOne({ _id: same._id, by_product_id: null }, { $set: { by_product_id: b._id } });
    return same._id;
  }
  const doc = { name: b ? b.display_name || b.by_product : n, category: b?.division ?? category ?? "Other", by_product_id: b?._id ?? null };
  const existing = await M.Commodity.findOne({ name: doc.name }).lean();
  if (existing) {
    if (existing.by_product_id == null && doc.by_product_id != null) await M.Commodity.updateOne({ _id: existing._id }, { $set: { by_product_id: doc.by_product_id } });
    return existing._id;
  }
  try {
    return (await insert(M.Commodity, doc))._id;
  } catch (e) {
    if (e?.code === 11000) return (await M.Commodity.findOne({ name: doc.name }, { _id: 1 }).lean())._id;
    throw e;
  }
}

async function submission(sid, repId) {
  const s = await M.RateSubmission.findById(sid).lean();
  if (!s) return null;
  const a = await M.RepAssignment.findOne({ _id: s.assignment_id, rep_id: repId }).lean();
  if (!a) return null;
  const l = await M.Location.findById(a.location_id, { name: 1 }).lean();
  const rates = await M.Rate.find({ submission_id: sid }).sort({ _id: 1 }).lean();
  const cs = await byId(M.Commodity, rates.map((x) => x.commodity_id), { name: 1 });
  return { ...out(s), category: a.category, location_id: a.location_id, location: l?.name ?? null, items: rates.map((x) => ({ ...out(x), commodity: cs.get(x.commodity_id)?.name ?? null })) };
}

r.get("/submissions", h(async (req, res) => {
  const { from, to } = rangeOf(periodOf(req.query.month));
  const as = await M.RepAssignment.find({ rep_id: req.user.id }).lean();
  const byAssignment = new Map(as.map((a) => [a._id, a]));
  const ls = await byId(M.Location, as.map((a) => a.location_id), { name: 1 });
  const subs = await M.RateSubmission.find({ assignment_id: { $in: as.map((a) => a._id) }, report_date: { $gte: from, $lte: to } }).lean();
  const counts = new Map((await M.Rate.aggregate([{ $match: { submission_id: { $in: subs.map((s) => s._id) } } }, { $group: { _id: "$submission_id", n: { $sum: 1 } } }])).map((x) => [x._id, x.n]));
  const rows = subs.map((s) => {
    const a = byAssignment.get(s.assignment_id);
    return {
      id: s._id, report_date: s.report_date, status: s.status, completeness: s.completeness, submitted_at: s.submitted_at, sent_by: s.sent_by,
      review_note: s.review_note, category: a.category, location: ls.get(a.location_id)?.name ?? null, items: counts.get(s._id) ?? 0,
    };
  });
  rows.sort((x, y) => y.report_date.localeCompare(x.report_date) || String(x.location).localeCompare(String(y.location)));
  res.json(rows);
}));

r.get("/submissions/:id", h(async (req, res) => {
  const s = await submission(id(req.params.id), req.user.id);
  s ? res.json(s) : res.status(404).json({ error: "not found" });
}));

r.delete("/submissions/:id", h(async (req, res) => {
  const s = await submission(id(req.params.id), req.user.id);
  if (!s) fail(404, "not found");
  if (s.status !== "draft") fail(409, "only drafts can be discarded");
  await tx(async () => {
    await M.Rate.deleteMany({ submission_id: s.id });
    await M.RateSubmission.deleteOne({ _id: s.id });
  });
  res.json({ ok: true });
}));

r.get("/attendance", h(async (req, res) => {
  const period = periodOf(req.query.month);
  const days = await periodDays(req.user.id, period);
  res.json({
    month: period, ...rangeOf(period),
    full: countOf(days, "f"), half: countOf(days, "h"), missed: countOf(days, "a"), closed: countOf(days, "c"),
    videos: days.reduce((t, d) => t + d.videos, 0), earned: earnedOf(days), days,
  });
}));

r.get("/payslips/:month", h(async (req, res) => {
  const period = periodOf(req.params.month);
  const { from, to } = rangeOf(period);
  const days = await periodDays(req.user.id, period);
  const payout = await M.RepPayout.findOne({ rep_id: req.user.id, month: period }).lean();
  const wallet = await M.RepProfile.findOne({ user_id: req.user.id }, { _id: 0, code: 1, wallet: 1, wallet_number: 1, account_title: 1 }).lean();
  const earned = earnedOf(days);
  const prev = previousPeriod(period);
  const prevEarned = earnedOf(await periodDays(req.user.id, prev));
  // per station: full and partial days and what they paid
  const per = new Map();
  for (const s of await countedReports(req.user.id, from, to)) {
    const x = per.get(s.a._id) ?? { a: s.a, full_days: 0, partial_days: 0, amount: 0 };
    if (s.completeness === "full") x.full_days++; else x.partial_days++;
    x.amount += s.completeness === "full" ? s.a.pay_full : s.a.pay_partial;
    per.set(s.a._id, x);
  }
  const ls = await byId(M.Location, [...per.values()].map((x) => x.a.location_id), { name: 1 });
  const stations = [...per.values()]
    .map((x) => ({ station: ls.get(x.a.location_id)?.name ?? null, category: x.a.category, full_days: x.full_days, partial_days: x.partial_days, amount: x.amount }))
    .sort((x, y) => String(x.station).localeCompare(String(y.station)));
  const videos = days.reduce((t, d) => t + d.videos, 0);
  res.json({
    month: period, from, to, slip_no: `${period.replace("-", "")}-${req.user.id}`,
    rep_code: wallet?.code ?? null, wallet: wallet?.wallet ?? null, wallet_number: wallet?.wallet_number ?? null, account_title: wallet?.account_title ?? null,
    full_days: countOf(days, "f"),
    half_days: countOf(days, "h"),
    missed_days: countOf(days, "a"),
    closed_days: countOf(days, "c"),
    videos: { days: videos, pay: VIDEO_PAY, amount: videos * VIDEO_PAY },
    earned,
    previous: { month: prev, earned: prevEarned, difference: earned - prevEarned },
    stations,
    less: days.filter((d) => d.kind === "a" || d.kind === "h").map((d) => ({ date: d.date, kind: d.kind, why: d.why ?? "No rates sent" })),
    payout: payout ? out(payout) : { status: "pending" },
    days,
  });
}));

r.get("/payouts", h(async (req, res) => res.json(outAll(await M.RepPayout.find({ rep_id: req.user.id }).sort({ month: -1 }).lean()))));

r.post("/videos", h(async (req, res) => {
  const f = await M.File.findOne({ _id: id(need(req.body.file_id, "file_id"), "file_id"), owner_id: req.user.id, kind: "video" }).lean();
  if (!f) fail(400, "upload the video first");
  const tags = Array.isArray(req.body.tags) ? req.body.tags.map(String).slice(0, 10) : [];
  const v = await insert(M.RepVideo, {
    rep_id: req.user.id, location_id: req.body.location_id == null ? null : id(req.body.location_id, "location_id"),
    commodity_id: req.body.commodity_id == null ? null : id(req.body.commodity_id, "commodity_id"), file_id: f._id, video_date: dateOf(req.body.video_date),
    category: req.body.category ?? "products", title: req.body.title ?? null, caption: req.body.caption ?? null, tags,
  });
  res.status(201).json(out(v));
}));

r.get("/videos", h(async (req, res) =>
  res.json((await M.RepVideo.find({ rep_id: req.user.id }).sort({ _id: -1 }).limit(100).lean()).map((v) => ({ ...out(v), url: `/files/${v.file_id}` })))));

r.put("/cnic", h(async (req, res) => {
  const front = id(need(req.body.front_id, "front_id"), "front_id"), back = id(need(req.body.back_id, "back_id"), "back_id");
  const mine = await M.File.countDocuments({ _id: { $in: [front, back] }, owner_id: req.user.id, kind: "cnic" });
  if (mine < (front === back ? 1 : 2)) fail(400, "upload both CNIC photos first");
  await M.RepProfile.updateOne({ user_id: req.user.id }, { $set: { cnic_front_id: front, cnic_back_id: back, cnic_status: "review", cnic_note: null } });
  res.json({ ok: true, cnic_status: "review" });
}));

r.post("/terms", h(async (req, res) => {
  await M.RepProfile.updateOne({ user_id: req.user.id, terms_accepted_at: null }, { $set: { terms_accepted_at: new Date() } });
  res.json({ ok: true });
}));

export default r;
