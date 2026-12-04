import { Router } from "express";
import { M, byId, outAll } from "../db.js";
import { auth, contains, h, id, today } from "../http.js";
import { access } from "./customer.js";
import { trialHistoryDays } from "../settings.js";

const r = Router();
const optId = (v, name) => (v === undefined || v === "" ? null : id(v, name));
const round2 = (x) => (x == null ? null : Math.round(x * 100) / 100);
const addDays = (iso, n) => new Date(Date.parse(iso) + n * 86_400_000).toISOString().slice(0, 10);

r.get("/locations", h(async (req, res) => {
  const { q, kind } = req.query;
  const filter = {};
  if (kind) filter.kind = String(kind);
  if (q) filter.$or = [{ name: contains(q) }, { name_ur: contains(q) }, { district: contains(q) }];
  res.json(outAll(await M.Location.find(filter).sort({ name: 1 }).limit(500).lean()));
}));

r.get("/commodities", h(async (req, res) => {
  const { q, category } = req.query;
  const filter = { active: true };
  if (category) filter.category = String(category);
  if (q) filter.$or = [{ name: contains(q) }, { name_ur: contains(q) }];
  res.json(outAll(await M.Commodity.find(filter).sort({ category: 1, name: 1 }).lean()));
}));

r.get("/categories", h(async (_req, res) =>
  res.json(await M.Commodity.aggregate([
    { $match: { active: true } },
    { $group: { _id: "$category", commodities: { $sum: 1 } } },
    { $sort: { _id: 1 } },
    { $project: { _id: 0, category: "$_id", commodities: 1 } },
  ]))));

r.get("/search", h(async (req, res) => {
  const q = contains(req.query.q);
  res.json({
    commodities: outAll(await M.Commodity.find({ active: true, $or: [{ name: q }, { name_ur: q }] }, { name: 1, name_ur: 1, category: 1, icon: 1 }).sort({ name: 1 }).limit(20).lean()),
    locations: outAll(await M.Location.find({ $or: [{ name: q }, { name_ur: q }, { district: q }] }, { name: 1, name_ur: 1, district: 1, kind: 1 }).sort({ name: 1 }).limit(20).lean()),
  });
}));

/** rates as the apps show them: with their commodity and location names */
async function rateRows(rates) {
  const cs = await byId(M.Commodity, rates.map((x) => x.commodity_id));
  const ls = await byId(M.Location, rates.map((x) => x.location_id));
  return rates.map((x) => {
    const c = cs.get(x.commodity_id) ?? {}, l = ls.get(x.location_id) ?? {};
    return {
      id: x._id, commodity_id: x.commodity_id, commodity: c.name ?? null, commodity_ur: c.name_ur ?? null, category: c.category ?? null, unit: c.unit ?? null,
      location_id: x.location_id, location: l.name ?? null, location_ur: l.name_ur ?? null, district: l.district ?? null, province: l.province ?? null,
      rate_date: x.rate_date, rate_type: x.rate_type ?? null, price_min: x.price_min, price_max: x.price_max, price_avg: x.price_avg, attributes: x.attributes,
      submission_id: x.submission_id,
    };
  });
}
const PICK = ["id", "commodity_id", "commodity", "commodity_ur", "unit", "location_id", "location", "location_ur", "rate_date", "price_min", "price_max", "price_avg", "attributes"];
const pick = (o, keys) => Object.fromEntries(keys.map((k) => [k, o[k]]));

r.get("/rates/latest", h(async (req, res) => {
  const match = { published: true };
  const cid = optId(req.query.commodity_id, "commodity_id"), lid = optId(req.query.location_id, "location_id");
  if (cid) match.commodity_id = cid;
  if (lid) match.location_id = lid;
  if (req.query.category) match.commodity_id = { $in: await M.Commodity.distinct("_id", { category: String(req.query.category), ...(cid && { _id: cid }) }) };
  // each commodity × mandi: its rates from the latest day
  const latest = await M.Rate.aggregate([
    { $match: match },
    { $group: { _id: { c: "$commodity_id", l: "$location_id" }, d: { $max: "$rate_date" }, rates: { $push: "$$ROOT" } } },
    { $unwind: "$rates" },
    { $match: { $expr: { $eq: ["$rates.rate_date", "$d"] } } },
    { $replaceRoot: { newRoot: "$rates" } },
  ]);
  const rows = await rateRows(latest);
  rows.sort((a, b) => String(a.commodity).localeCompare(String(b.commodity)) || (b.price_avg ?? -Infinity) - (a.price_avg ?? -Infinity));
  res.json(rows.slice(0, 1000).map((x) => pick(x, PICK)));
}));

r.get("/rates/history", auth(), h(async (req, res) => {
  const cid = id(req.query.commodity_id, "commodity_id");
  const a = await access(req.user.id);
  const p = a.products.filter((x) => x.id === cid);
  if (!a.all && !p.length) return res.status(402).json({ error: "subscribe to see this product's rates" });
  const onlyTrial = !a.all && p.every((x) => x.via === "trial");
  const days = Math.min(Number(req.query.days) || 30, onlyTrial ? await trialHistoryDays() : 730);
  const match = { published: true, commodity_id: cid, rate_date: { $gte: addDays(today(), -days) } };
  const lid = optId(req.query.location_id, "location_id");
  if (lid) match.location_id = lid;
  const rows = await M.Rate.aggregate([
    { $match: match },
    { $group: { _id: "$rate_date", price_min: { $min: "$price_min" }, price_max: { $max: "$price_max" }, price_avg: { $avg: "$price_avg" }, reports: { $sum: 1 } } },
    { $sort: { _id: 1 } },
  ]);
  res.json(rows.map((x) => ({ rate_date: x._id, price_min: x.price_min, price_max: x.price_max, price_avg: round2(x.price_avg), reports: x.reports })));
}));

const idList = (v, name) => (v ? String(v).split(",").filter(Boolean).map((x) => id(x, name)) : null);
const textList = (v) => (v ? String(v).split(",").map((x) => x.trim()).filter(Boolean) : null);
const both = (a, b) => (a && b ? a.filter((x) => b.includes(x)) : a ?? b);

/** Approved rates from mandi representatives, newest first (the customer app's "Live from mandi representatives"). */
r.get("/rates/feed", h(async (req, res) => {
  const before = Number(req.query.before) || Number.MAX_SAFE_INTEGER;
  const categories = textList(req.query.category), places = textList(req.query.province), types = textList(req.query.rate_type);
  let commodities = idList(req.query.commodity_id, "commodity_id");
  let locations = idList(req.query.location_id, "location_id");
  if (categories) commodities = both(commodities, await M.Commodity.distinct("_id", { category: { $in: categories } }));
  if (places) locations = both(locations, await M.Location.distinct("_id", { $or: [{ province: { $in: places } }, { district: { $in: places } }] }));
  const match = { published: true, _id: { $lt: before } };
  if (commodities) match.commodity_id = { $in: commodities };
  if (locations) match.location_id = { $in: locations };
  if (types) match.rate_type = { $in: types };
  const rows = await rateRows(await M.Rate.find(match).sort({ _id: -1 }).limit(50).lean());
  const subs = await byId(M.RateSubmission, rows.map((x) => x.submission_id), { submitted_at: 1 });
  res.json(rows.map(({ submission_id, ...x }) => ({ ...x, submitted_at: subs.get(submission_id)?.submitted_at ?? null })));
}));

r.get("/rate-types", h(async (_req, res) =>
  res.json(await M.Rate.aggregate([
    { $match: { published: true, rate_type: { $ne: null } } },
    { $group: { _id: "$rate_type", rates: { $sum: 1 } } },
    { $sort: { rates: -1, _id: 1 } },
    { $project: { _id: 0, rate_type: "$_id", rates: 1 } },
  ]))));

r.get("/rates/:id", h(async (req, res) => {
  const x = await M.Rate.findOne({ _id: id(req.params.id), published: true }).lean();
  if (!x) return res.status(404).json({ error: "not found" });
  res.json(pick((await rateRows([x]))[0], PICK));
}));

export default r;
