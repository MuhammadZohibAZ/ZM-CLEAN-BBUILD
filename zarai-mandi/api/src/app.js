// The API's routes (an Express app). server.js runs it locally; api/index.js
// runs it as a Vercel function.
import cors from "cors";
import express from "express";
import { attributeStats, byProducts, priceRecords } from "./db.js";
import {
  getAllRecords,
  getArrivalSummary,
  getMoistureSummary,
  getObservedAttributeTuples,
  getPriceSummary,
  getRecords,
  getTrend,
  getTrendAllRateTypes,
  getVerticalCardStats,
  getVerticalSplitCardStats,
  getVerticalAttributeValues,
  getVerticalRateCounts,
} from "./aggregate.js";

const app = express();
app.use(cors());
app.use(express.json());

// A failed query answers 500 instead of stopping the server (Express 4 doesn't catch async errors).
const get = app.get.bind(app);
app.get = (path, ...handlers) =>
  handlers.length
    ? get(path, ...handlers.map((fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next)))
    : get(path);

function attrFiltersFromQuery(q) {
  return {
    priceType: q.priceType,
    color: q.color,
    newOld: q.newOld,
    origin: q.origin,
    variety: q.variety,
    specification: q.specification,
    quality: q.quality,
  };
}

app.get("/api/health", async (_req, res) => {
  res.json({ ok: true, priceRecords: await (await priceRecords()).estimatedDocumentCount() });
});

// First and last report day in the database (the app's date range). Approved rep rates count too,
// so the app opens on the newest day anyone reported.
app.get("/api/dataset", async (_req, res) => {
  const pr = await priceRecords();
  const [first] = await pr.find({}, { projection: { record_date: 1 } }).sort({ record_date: 1 }).limit(1).toArray();
  const [last] = await pr.find({}, { projection: { record_date: 1 } }).sort({ record_date: -1 }).limit(1).toArray();
  res.json({ first: first?.record_date ?? null, last: last?.record_date ?? null });
});

// Top-level customer-facing divisions (the 468-entry catalog's grouping,
// e.g. Wheat/Rice/Paddy/Fertilizer/Livestock/Kiryana) for the home screen.
app.get("/api/verticals", async (_req, res) => {
  const rows = await (await byProducts()).aggregate([
    { $group: { _id: "$division", by_product_count: { $sum: 1 }, by_product_with_data_count: { $sum: { $cond: ["$has_data", 1, 0] } }, record_count: { $sum: "$record_count" } } },
    { $sort: { _id: 1 } },
    { $project: { _id: 0, name: "$_id", by_product_count: 1, by_product_with_data_count: 1, record_count: 1 } },
  ]).toArray();
  res.json(rows);
});

const CATALOG_FIELDS = ["division", "by_product", "product", "matched_by_product", "display_name", "icon_key", "record_count", "day_count", "small_sample", "has_data", "moisture_rule_band"];
const catalogRow = (b) => ({ id: b._id, ...Object.fromEntries(CATALOG_FIELDS.map((f) => [f, b[f] ?? null])) });

// By-products within a division, with data-availability flags. Includes
// catalog entries with zero records this month (has_data: false) so the
// frontend can render its existing "No Data Available" card state.
app.get("/api/by-products", async (req, res) => {
  const { division } = req.query;
  const rows = await (await byProducts()).find(division ? { division: String(division) } : {}).sort({ _id: 1 }).toArray();
  res.json(rows.map(catalogRow));
});

// One batch call returning every by-product card's stats for a division
// (avg min/max, arrival, markets, special attribute), in the exact shape
// app/src/CustomerFaceApp.tsx's ByproductNationalStats expects.
// attrs = "type|value,..." (special-attribute filter); rates = "catalogId[~value]:Rate Type,..." (a card's chosen rate).
app.get("/api/verticals/:division/card-stats", async (req, res) => {
  const { division } = req.params;
  const { date, locationKind, locationLabel } = req.query;
  const list = (v) => (typeof v === "string" && v ? v.split(",").map((x) => x.trim()).filter(Boolean) : []);
  const attrs = list(req.query.attrs);
  const rates = {};
  for (const pair of list(req.query.rates)) {
    const i = pair.lastIndexOf(":");
    if (i > 0) rates[pair.slice(0, i)] = pair.slice(i + 1);
  }
  const rate = typeof req.query.rate === "string" && req.query.rate ? req.query.rate : null;
  const results = await getVerticalCardStats(division, { date, locationKind, locationLabel, attrs, rates, rate });
  res.json(results);
});

// Reports per rate type on the day (the by-product screen's filter bar default).
app.get("/api/verticals/:division/rate-counts", async (req, res) => {
  const { division } = req.params;
  const { date, locationKind, locationLabel } = req.query;
  res.json(await getVerticalRateCounts(division, { date, locationKind, locationLabel }));
});

// Special-attribute values per by-product (the by-product screen's filter chips).
app.get("/api/verticals/:division/attribute-values", async (req, res) => {
  const { division } = req.params;
  const { locationKind, locationLabel } = req.query;
  res.json(await getVerticalAttributeValues(division, { locationKind, locationLabel }));
});

// Tester screens: one card per by-product x special-attribute value (by=attribute)
// or per by-product x rate type (by=rateType).
app.get("/api/verticals/:division/card-stats-split", async (req, res) => {
  const { division } = req.params;
  const { date, locationKind, locationLabel, by } = req.query;
  if (by !== "attribute" && by !== "rateType") {
    return res.status(400).json({ error: "by must be 'attribute' or 'rateType'" });
  }
  const results = await getVerticalSplitCardStats(division, { date, locationKind, locationLabel, by });
  res.json(results);
});

app.get("/api/by-products/:id", async (req, res) => {
  const id = Number(req.params.id);
  const b = await (await byProducts()).findOne({ _id: id });
  if (!b) return res.status(404).json({ error: "not_found" });

  const stats = await (await attributeStats()).find({ by_product_id: id }, { projection: { _id: 0, attribute_name: 1, filled_count: 1, total_count: 1, fill_rate: 1, classification: 1 } }).sort({ _id: 1 }).toArray();
  const tuples = await getObservedAttributeTuples(id);

  res.json({ ...catalogRow(b), attributeStats: stats, observedAttributeTuples: tuples });
});

app.get("/api/by-products/:id/summary", async (req, res) => {
  const id = Number(req.params.id);
  const filters = attrFiltersFromQuery(req.query);
  const [price, arrival, moisture] = await Promise.all([
    getPriceSummary(id, filters),
    getArrivalSummary(id, filters),
    getMoistureSummary(id, filters),
  ]);
  if (!price) return res.status(404).json({ error: "not_found" });
  res.json({ price, arrival, moisture });
});

app.get("/api/by-products/:id/all-records", async (req, res) => {
  const id = Number(req.params.id);
  const filters = attrFiltersFromQuery(req.query);
  const result = await getAllRecords(id, filters);
  if (!result) return res.status(404).json({ error: "not_found" });
  res.json(result);
});

app.get("/api/by-products/:id/records", async (req, res) => {
  const id = Number(req.params.id);
  const filters = attrFiltersFromQuery(req.query);
  const page = Number(req.query.page) || 1;
  // Up to 1000: Market Updates reads weeks of reports, and many small requests at once made the database refuse some.
  const pageSize = Math.min(Number(req.query.pageSize) || 50, 1000);
  const result = await getRecords(id, filters, page, pageSize);
  if (!result) return res.status(404).json({ error: "not_found" });
  res.json(result);
});

app.get("/api/by-products/:id/trend", async (req, res) => {
  const id = Number(req.params.id);
  const filters = attrFiltersFromQuery(req.query);
  const result = await getTrend(id, filters);
  if (!result) return res.status(404).json({ error: "not_found" });
  res.json(result);
});

app.get("/api/by-products/:id/trend-all", async (req, res) => {
  const id = Number(req.params.id);
  const filters = attrFiltersFromQuery(req.query);
  const { locationKind, locationLabel } = req.query;
  const result = await getTrendAllRateTypes(id, filters, { locationKind, locationLabel });
  if (!result) return res.status(404).json({ error: "not_found" });
  res.json(result);
});

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: "server_error" });
});

export default app;
