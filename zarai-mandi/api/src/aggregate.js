// Core price/arrival aggregation, implementing
// docs/Zarai_Mandi_Mandatory_Optional_Attributes_and_Card_Policy.pdf, as MongoDB aggregation pipelines
// over the price_records collection.
//
// Known, documented deviations from the policy (the source export doesn't
// carry what the policy asks for — see policy section 2's own note: "no
// stable quote ID, revision timestamp, source ID, independent price unit
// or arrival-event ID"):
//   - "Quote identity / revisions": we cannot prove two same-market-day
//     rows are duplicates vs. distinct reporters, so every valid row is
//     averaged as a distinct observation (policy: "do not guess that same
//     market/day/rate means duplicate").
//   - "Arrival unique identity": same limitation: we sum one arrival
//     weight per (market, day, attribute-tuple), taking the row with the
//     highest row_num as an ingestion-order "latest" proxy, and always
//     label the result as an approximation with its contributing-market
//     count alongside it.
//
// Stored documents leave empty fields out, so "is null" in the policy means "missing or null" here
// (a query on `{ field: null }` matches both). price_valid, arrival_weight_known and
// arrival_weight_kg are worked out when a record is written (backend/src/models.js marketRecord).

import fs from "node:fs";

import { byProducts, priceRecords } from "./db.js";

// Card field qualification (the ">=80% filled -> show it" rule) and the
// dominant price type are computed live from by_product_attribute_stats /
// price_records on every request, not transcribed from a point-in-time PDF
// brief.

const ATTRIBUTE_COLUMNS = {
  color: "color",
  newOld: "new_old",
  origin: "origin",
  variety: "variety",
  specification: "specification",
  quality: "quality",
};

// ── small pipeline helpers ────────────────────────────────────────────────────
const KNOWN_MARKET = { province: { $ne: null }, district: { $ne: null }, station: { $ne: null } };
const MARKET_KEY = { province: "$province", district: "$district", station: "$station" };
const RATE_OR_MANDI = { $ifNull: ["$price_type", "Mandi Rate"] };
const NUMERIC = ["double", "int", "long", "decimal"];
const isNum = (expr) => ({ $in: [{ $type: expr }, NUMERIC] });
const orNull = (expr) => ({ $ifNull: [expr, null] });
/** Postgres' round(x::numeric, 2): half away from zero, on the value as printed (15 digits) */
export function round2(x) {
  if (x === null || x === undefined || Number.isNaN(Number(x))) return null;
  const v = Number(Number(x).toPrecision(15));
  return (Math.sign(v) * Math.round(Math.abs(v) * 100 + 1e-7)) / 100;
}
const and = (...parts) => {
  const list = parts.filter((p) => p && Object.keys(p).length);
  return list.length === 0 ? {} : list.length === 1 ? list[0] : { $and: list };
};
const run = async (pipeline) => (await priceRecords()).aggregate(pipeline, { allowDiskUse: true }).toArray();
const day = (d) => String(d).slice(0, 10);
const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** the special-attribute filters as equality matches (`color = 'Red'`) */
function attributeMatch(filters) {
  const m = {};
  for (const [key, column] of Object.entries(ATTRIBUTE_COLUMNS)) {
    const value = filters[key];
    if (value !== undefined && value !== null && value !== "") m[column] = value;
  }
  return m;
}

/** a place chosen in the app: Pakistan (no filter), a province, a district or one mandi (prefix match, any case) */
function locationMatch(locationKind, locationLabel) {
  if (!locationKind || locationKind === "pakistan" || !locationLabel) return {};
  const label = locationLabel.replace(/\s*(mandi|منڈی)$/i, "").trim();
  if (!label) return {};
  const starts = new RegExp(`^${escapeRegex(label)}`, "i");
  const exact = new RegExp(`^${escapeRegex(label)}$`, "i");
  if (locationKind === "province") return { province: starts };
  if (locationKind === "district") return { $or: [{ district: starts }, { station: exact }] };
  if (locationKind === "mandi") return { station: starts };
  return {};
}

async function resolveByProduct(byProductId) {
  const b = await (await byProducts()).findOne({ _id: Number(byProductId) });
  if (!b) return null;
  return {
    id: b._id, product: b.product ?? null, by_product: b.matched_by_product ?? null, display_name: b.display_name,
    moisture_rule_band: b.moisture_rule_band ?? null, has_data: !!b.has_data,
  };
}
const of = (bp) => ({ product: bp.product, by_product: bp.by_product });

/** market-day averages → market averages → one card average (equal weight per market) */
const MARKET_BALANCED = [
  { $group: { _id: { ...MARKET_KEY, d: "$record_date" }, md_min: { $avg: "$minimum" }, md_max: { $avg: "$maximum" }, n: { $sum: 1 } } },
  { $group: { _id: { province: "$_id.province", district: "$_id.district", station: "$_id.station" }, m_min: { $avg: "$md_min" }, m_max: { $avg: "$md_max" }, n: { $sum: "$n" }, days: { $addToSet: "$_id.d" } } },
  { $group: { _id: null, avg_min: { $avg: "$m_min" }, avg_max: { $avg: "$m_max" }, markets: { $sum: 1 }, records: { $sum: "$n" }, days: { $push: "$days" } } },
  { $project: { avg_min: 1, avg_max: 1, markets: 1, records: 1, coverage_days: { $size: { $reduce: { input: "$days", initialValue: [], in: { $setUnion: ["$$value", "$$this"] } } } } } },
];
/** one average per market (no day level), then across markets — the card's price on one day */
const MARKET_AVERAGE = [
  { $group: { _id: MARKET_KEY, mn: { $avg: "$minimum" }, mx: { $avg: "$maximum" } } },
  { $group: { _id: null, avg_min: { $avg: "$mn" }, avg_max: { $avg: "$mx" }, markets: { $sum: 1 } } },
];
const cardPrice = (row) => ({ avgMin: round2(row?.avg_min ?? 0), avgMax: round2(row?.avg_max ?? 0), markets: row?.markets ?? 0 });

/** the most reported price type (ties: alphabetical) */
async function defaultPriceType(product, byProduct, filters) {
  const [top] = await run([
    { $match: and({ product, by_product: byProduct, price_valid: true, price_type: { $ne: null } }, attributeMatch(filters)) },
    { $group: { _id: "$price_type", n: { $sum: 1 } } },
    { $sort: { n: -1, _id: 1 } },
    { $limit: 1 },
  ]);
  return top?._id ?? null;
}

/**
 * Market-balanced Avg Min / Avg Max per policy section 3:
 * quote -> market-day average -> market average (over its valid days) ->
 * card average (equal weight per market).
 */
export async function getPriceSummary(byProductId, filters = {}) {
  const byProduct = await resolveByProduct(byProductId);
  if (!byProduct) return null;

  let priceType = filters.priceType || null;
  let priceTypeWasDefaulted = false;
  if (!priceType) {
    priceType = await defaultPriceType(byProduct.product, byProduct.by_product, filters);
    priceTypeWasDefaulted = true;
  }

  if (!priceType) {
    return {
      byProductId,
      displayName: byProduct.display_name,
      priceType: null,
      priceTypeWasDefaulted: false,
      avgMin: null,
      avgMax: null,
      priceMarketCount: 0,
      eligibleRecordCount: 0,
      noData: true,
      reason: "no_eligible_prices",
    };
  }

  const [row] = await run([
    { $match: and({ ...of(byProduct), price_valid: true, price_type: priceType }, KNOWN_MARKET, attributeMatch(filters)) },
    ...MARKET_BALANCED,
  ]);
  const priceMarketCount = row?.markets ?? 0;

  if (priceMarketCount === 0) {
    return {
      byProductId,
      displayName: byProduct.display_name,
      priceType,
      priceTypeWasDefaulted,
      avgMin: null,
      avgMax: null,
      priceMarketCount: 0,
      eligibleRecordCount: 0,
      coverageDays: 0,
      noData: true,
      reason: "no_eligible_prices",
    };
  }

  return {
    byProductId,
    displayName: byProduct.display_name,
    priceType,
    priceTypeWasDefaulted,
    avgMin: round2(row.avg_min),
    avgMax: round2(row.avg_max),
    priceMarketCount,
    eligibleRecordCount: row.records,
    coverageDays: row.coverage_days,
    noData: false,
  };
}

/**
 * Arrival summary per policy section 4. Prices and arrivals are
 * different observation pools — this ignores the selected price_type and
 * only applies the selected special-attribute tuple.
 */
export async function getArrivalSummary(byProductId, filters = {}) {
  const byProduct = await resolveByProduct(byProductId);
  if (!byProduct) return null;
  const attrs = attributeMatch(filters);

  // one arrival figure per (market, day) using the highest row_num as an
  // ingestion-order "latest accepted total" proxy (see module docstring).
  const [arr] = await run([
    { $match: and({ ...of(byProduct), arrival_weight_known: true }, KNOWN_MARKET, attrs) },
    { $sort: { row_num: -1 } },
    { $group: { _id: { ...MARKET_KEY, d: "$record_date" }, kg: { $first: "$arrival_weight_kg" } } },
    { $group: { _id: { province: "$_id.province", district: "$_id.district", station: "$_id.station" }, market_kg: { $sum: "$kg" } } },
    { $group: { _id: null, total_kg: { $sum: "$market_kg" }, markets: { $sum: 1 } } },
  ]);
  const [places] = await run([
    { $match: and({ ...of(byProduct), price_valid: true }, KNOWN_MARKET, attrs) },
    { $group: { _id: MARKET_KEY } },
    { $count: "n" },
  ]);

  const arrivalMarketCount = arr?.markets ?? 0;
  const priceLocationCount = places?.n ?? 0;
  const totalKg = arr?.total_kg ?? 0;

  const coverageRatio = priceLocationCount > 0 ? arrivalMarketCount / priceLocationCount : 0;

  if (arrivalMarketCount === 0) {
    return {
      byProductId,
      reportedArrivalTonnes: null,
      arrivalMarketCount: 0,
      priceLocationCount,
      coverageLabel: `Arrival not reported (${priceLocationCount} contributing price markets)`,
      preferLocationCount: true,
    };
  }

  return {
    byProductId,
    reportedArrivalTonnes: Math.round((totalKg / 1000) * 100) / 100,
    arrivalMarketCount,
    priceLocationCount,
    coverageLabel: `Reported arrival (approx.) · ${arrivalMarketCount} contributing markets`,
    preferLocationCount: coverageRatio < 0.8,
  };
}

/** Moisture summary honoring the business-declared (D) band when one exists. */
export async function getMoistureSummary(byProductId, filters = {}) {
  const byProduct = await resolveByProduct(byProductId);
  if (!byProduct) return null;

  const band = byProduct.moisture_rule_band; // e.g. '11-14'
  const filled = isNum("$moisture_min");
  let inBand = filled;
  if (band) {
    const [bandLow, bandHigh] = band.split("-").map(Number);
    inBand = { $and: [filled, isNum("$moisture_max"), { $gte: ["$moisture_min", bandLow] }, { $lte: ["$moisture_max", bandHigh] }] };
  }

  const [row] = await run([
    { $match: and(of(byProduct), attributeMatch(filters)) },
    {
      $group: {
        _id: null,
        filled_count: { $sum: { $cond: [filled, 1, 0] } },
        total_count: { $sum: 1 },
        in_band_count: { $sum: { $cond: [inBand, 1, 0] } },
        observed_low: { $min: { $cond: [inBand, "$moisture_min", null] } },
        observed_high: { $max: { $cond: [inBand, "$moisture_max", null] } },
      },
    },
  ]);

  return {
    byProductId,
    ruleBand: band,
    filledCount: row?.filled_count ?? 0,
    totalCount: row?.total_count ?? 0,
    inBandCount: row?.in_band_count ?? 0,
    observedLow: row?.observed_low ?? null,
    observedHigh: row?.observed_high ?? null,
  };
}

/** Distinct attribute tuples actually observed for this by-product (never a Cartesian product). */
export async function getObservedAttributeTuples(byProductId) {
  const byProduct = await resolveByProduct(byProductId);
  if (!byProduct) return null;

  const rows = await run([
    { $match: of(byProduct) },
    {
      $group: {
        _id: { color: orNull("$color"), newOld: orNull("$new_old"), origin: orNull("$origin"), variety: orNull("$variety"), specification: orNull("$specification"), quality: orNull("$quality") },
        n: { $sum: 1 },
      },
    },
    { $sort: { n: -1, "_id.color": 1, "_id.newOld": 1, "_id.origin": 1, "_id.variety": 1, "_id.specification": 1, "_id.quality": 1 } },
  ]);
  return rows.map((r) => ({ ...r._id, n: r.n }));
}

const RECORD_FIELDS = ["record_date", "price_type", "province", "district", "station", "origin", "variety", "color", "minimum", "maximum", "arrivals", "arrivals_unit", "arrival_weight_kg", "moisture_raw", "new_old", "specification", "quality"];
const RECORD_PROJECTION = { _id: 0, id: "$_id", ...Object.fromEntries(RECORD_FIELDS.map((f) => [f, orNull(`$${f}`)])) };

function recordsMatch(byProduct, filters) {
  return and(
    { ...of(byProduct), price_valid: true, station: { $ne: null } },
    attributeMatch(filters),
    filters.priceType ? { price_type: filters.priceType } : {},
  );
}

/** Paginated raw rows for the "view all records" table screen. */
export async function getRecords(byProductId, filters = {}, page = 1, pageSize = 50) {
  const byProduct = await resolveByProduct(byProductId);
  if (!byProduct) return null;

  const match = recordsMatch(byProduct, filters);
  const offset = (Math.max(1, page) - 1) * pageSize;
  const rows = await run([{ $match: match }, { $sort: { record_date: -1, _id: -1 } }, { $skip: offset }, { $limit: pageSize }, { $project: RECORD_PROJECTION }]);
  const total = await (await priceRecords()).countDocuments(match);

  return { rows, total, page, pageSize };
}

/**
 * Every valid row for a by-product (no pagination), for screens that do
 * their own client-side grouping/filtering (mandi/district/province
 * tables, attribute sheets).
 * Rows with no station are left out, as in the summaries, until the data
 * team supplies the names.
 */
export async function getAllRecords(byProductId, filters = {}) {
  const byProduct = await resolveByProduct(byProductId);
  if (!byProduct) return null;
  if (!byProduct.by_product) return { rows: [], total: 0 };

  const rows = await run([{ $match: recordsMatch(byProduct, filters) }, { $sort: { record_date: -1, _id: -1 } }, { $project: RECORD_PROJECTION }]);
  return { rows, total: rows.length };
}

/**
 * Daily market-balanced avg min/max + raw arrival total, for EVERY price
 * type observed for this by-product in one query (used to drive a
 * rate-type switcher / compare-rates chart without N round trips).
 */
export async function getTrendAllRateTypes(byProductId, filters = {}, location = {}) {
  const byProduct = await resolveByProduct(byProductId);
  if (!byProduct) return null;
  if (!byProduct.by_product) return { byProductId, byRateType: {} };

  const rows = await run([
    { $match: and({ ...of(byProduct), price_valid: true, price_type: { $ne: null } }, KNOWN_MARKET, attributeMatch(filters), locationMatch(location.locationKind, location.locationLabel)) },
    {
      $group: {
        _id: { pt: "$price_type", ...MARKET_KEY, d: "$record_date" },
        md_min: { $avg: "$minimum" }, md_max: { $avg: "$maximum" },
        arr: { $sum: { $cond: [{ $and: [isNum("$arrivals"), { $gt: ["$arrivals", 0] }] }, "$arrivals", 0] } },
      },
    },
    { $group: { _id: { pt: "$_id.pt", d: "$_id.d" }, avg_min: { $avg: "$md_min" }, avg_max: { $avg: "$md_max" }, market_count: { $sum: 1 }, total_arrival: { $sum: "$arr" } } },
    { $sort: { "_id.pt": 1, "_id.d": 1 } },
  ]);

  const byRateType = {};
  for (const r of rows) {
    (byRateType[r._id.pt] ??= []).push({
      date: r._id.d,
      avgMin: round2(r.avg_min),
      avgMax: round2(r.avg_max),
      marketCount: r.market_count,
      totalArrival: r.total_arrival,
    });
  }
  return { byProductId, byRateType };
}

/** Daily market-balanced avg min/max series, for a price-trend chart. */
export async function getTrend(byProductId, filters = {}) {
  const byProduct = await resolveByProduct(byProductId);
  if (!byProduct) return null;

  let priceType = filters.priceType || null;
  if (!priceType) {
    priceType = await defaultPriceType(byProduct.product, byProduct.by_product, filters);
  }
  if (!priceType) return { byProductId, priceType: null, points: [] };

  const rows = await run([
    { $match: and({ ...of(byProduct), price_valid: true, price_type: priceType }, KNOWN_MARKET, attributeMatch(filters)) },
    { $group: { _id: { ...MARKET_KEY, d: "$record_date" }, md_min: { $avg: "$minimum" }, md_max: { $avg: "$maximum" } } },
    { $group: { _id: "$_id.d", avg_min: { $avg: "$md_min" }, avg_max: { $avg: "$md_max" }, market_count: { $sum: 1 } } },
    { $sort: { _id: 1 } },
  ]);
  return {
    byProductId,
    priceType,
    points: rows.map((r) => ({
      date: r._id,
      avgMin: round2(r.avg_min),
      avgMax: round2(r.avg_max),
      marketCount: r.market_count,
    })),
  };
}

// Moisture is handled separately below (computeCardStats): it's a
// continuous measurement, not a category, so "most common raw string"
// was never the right summary for it -- a computed average is.
// User-designated special attribute per product/by-product. Shared with the
// app (byproductStats.ts) so the API and the cards always agree; keys are
// normalized names (lowercase, alphanumeric only).
// The app's copy is the source; db/specialAttributes.json is a synced copy
// (`npm run sync-attrs`) for deployments without the app folder (Vercel).
const APP_SPECIAL_ATTRIBUTES = new URL(
  "../../app/src/customer-face/shared/data/specialAttributes.json",
  import.meta.url
);
const SPECIAL_ATTRIBUTES_PATH = fs.existsSync(APP_SPECIAL_ATTRIBUTES)
  ? APP_SPECIAL_ATTRIBUTES
  : new URL("../db/specialAttributes.json", import.meta.url);
const SPECIAL_PRODUCT_ATTRIBUTES = Object.assign(
  {},
  ...Object.entries(JSON.parse(fs.readFileSync(SPECIAL_ATTRIBUTES_PATH, "utf8")))
    .filter(([section]) => !section.startsWith("_"))
    .map(([, entries]) => entries)
);

export const ATTR_TYPE_TO_COL = {
  newOld: "new_old",
  color: "color",
  variety: "variety",
  spec: "specification",
  quality: "quality",
  origin: "origin",
};

export function getProductSpecialAttrType(byproduct, matchedByproduct) {
  const norm = (s) => (s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const k1 = norm(byproduct);
  const k2 = norm(matchedByproduct);
  if (k1 in SPECIAL_PRODUCT_ATTRIBUTES) return SPECIAL_PRODUCT_ATTRIBUTES[k1];
  if (k2 in SPECIAL_PRODUCT_ATTRIBUTES) return SPECIAL_PRODUCT_ATTRIBUTES[k2];
  return null;
}

// Paddy moisture is filtered in four bands (business rule; the app's
// PADDY_MOISTURE_BANDS): a reading goes by the middle of its range ("12-20" → 16 → 15-22).
const PADDY_MID = { $divide: [{ $add: ["$moisture_min", { $ifNull: ["$moisture_max", "$moisture_min"] }] }, 2] };
const PADDY_MOISTURE_BAND = {
  $switch: {
    branches: [
      { case: { $not: [isNum("$moisture_min")] }, then: null },
      { case: { $lt: [PADDY_MID, 10] }, then: "Under 10" },
      { case: { $lt: [PADDY_MID, 15] }, then: "10-15" },
      { case: { $lte: [PADDY_MID, 22] }, then: "15-22" },
    ],
    default: "Above 22",
  },
};
/** What a by-product's moisture is filtered on: Paddy's band, or the reading as written. */
const moistureColumn = (row) => (String(row.division || "").trim().toLowerCase() === "paddy" ? PADDY_MOISTURE_BAND : "$moisture_raw");

/** The value a by-product's special attribute is read from (null = nothing to filter on), as an expression. */
function attributeColumn(row) {
  const attrType = getProductSpecialAttrType(row.by_product, row.matched_by_product);
  if (!attrType) return null;
  // Maize grades have one declared moisture band; nothing to filter on.
  if (attrType === "moisture" && row.moisture_rule_band) return null;
  const col = attrType === "moisture" ? moistureColumn(row) : ATTR_TYPE_TO_COL[attrType] && `$${ATTR_TYPE_TO_COL[attrType]}`;
  return col ? { attrType, col } : null;
}

const trimmed = (expr) => ({ $trim: { input: expr } });
/** a real attribute value: text, not blank, not the word "null" */
const hasValue = (expr) => ({
  $expr: { $and: [{ $eq: [{ $type: expr }, "string"] }, { $ne: [trimmed(expr), ""] }, { $ne: [{ $toLower: trimmed(expr) }, "null"] }] },
});

// Extra filter for one split card (tester screens): one special-attribute value
// (`attrCol`/`attrValue`) or one forced rate type (`rateType`).
function splitMatch(split) {
  if (!split?.attrCol) return {};
  // One value (split cards) or several (the by-product screen's attribute filter).
  const values = split.attrValues?.length ? split.attrValues : [split.attrValue];
  return { $expr: { $in: [trimmed({ $ifNull: [split.attrCol, ""] }), values] } };
}

/** value → count for an expression, most first (ties alphabetical) */
const countBy = (match, expr, extra = []) => run([{ $match: match }, { $group: { _id: expr, n: { $sum: 1 } } }, { $sort: { n: -1, _id: 1 } }, ...extra]);

/**
 * One card's worth of stats for a single by-product, matching the
 * frontend's `ByproductNationalStats` shape (see
 * app/src/CustomerFaceApp.tsx `calculateByproductSummary`). `specialAttr`
 * is returned as {type, value} only -- the frontend already owns the
 * bilingual label/dot-color mapping for each type and should keep using
 * it, rather than duplicating that table here.
 */
async function computeCardStats(row, targetDate, locationKind, locationLabel, split = null) {
  const base = {
    catalogId: row.id,
    hasData: false,
    product: row.division,
    byproduct: row.by_product,
    mostOccurringRateType: "Mandi Rate",
    otherRateTypesCount: 0,
    allRateTypes: ["Mandi Rate"],
    avgMin: 0,
    avgMax: 0,
    totalArrival: 0,
    markets: 0,
    arrivalCoverage: 0,
    specialAttr: null,
    specialAttrs: [],
  };
  if (!row.has_data || !row.matched_by_product) return base;
  if (targetDate) targetDate = day(targetDate);

  const who = { product: row.product, by_product: row.matched_by_product };
  const loc = locationMatch(locationKind, locationLabel);
  const splitM = splitMatch(split);

  const rtRows = await countBy(and(who, loc, splitM), RATE_OR_MANDI);
  if (rtRows.length === 0) return base;

  const allRateTypes = rtRows.map((r) => r._id);
  // rtRows is already ordered by record count desc, so its head is the
  // live-computed dominant (most-occurring) price type for this by-product.
  let defaultRateType = rtRows[0]._id;
  // A card for one attribute value (e.g. Wheat · New) takes the rate type most
  // reported for that value in the 30 days up to the day, so it shows a current
  // rate rather than one that was common months ago.
  if (split?.attrCol && targetDate) {
    const from = new Date(`${targetDate}T00:00:00Z`);
    from.setUTCDate(from.getUTCDate() - 30);
    const [recent] = await countBy(and(who, loc, splitM, { record_date: { $gte: from.toISOString().slice(0, 10), $lte: targetDate } }), RATE_OR_MANDI, [{ $limit: 1 }]);
    if (recent?._id) defaultRateType = recent._id;
  }
  const mostOccurringRateType = split?.rateType && allRateTypes.includes(split.rateType) ? split.rateType : defaultRateType;
  const otherRateTypesCount = Math.max(0, allRateTypes.length - 1);
  const priced = { ...who, price_valid: true, price_type: mostOccurringRateType };

  const [priceRow] = await run([{ $match: and(priced, KNOWN_MARKET, targetDate ? { record_date: targetDate } : {}, loc, splitM) }, ...MARKET_AVERAGE]);
  let { avgMin, avgMax } = cardPrice(priceRow);
  // Day the card describes: the selected day, or the latest report day before
  // it when the by-product wasn't reported that day (see fallback below).
  let statsDate = targetDate;

  if (targetDate && avgMin === 0 && avgMax === 0) {
    const [latest] = await run([
      { $match: and(priced, loc, splitM, { record_date: { $lte: targetDate } }) },
      { $group: { _id: null, md: { $max: "$record_date" } } },
    ]);
    if (latest?.md) {
      const [fb] = await run([{ $match: and(priced, KNOWN_MARKET, { record_date: latest.md }, loc, splitM) }, ...MARKET_AVERAGE]);
      const p = cardPrice(fb);
      if (p.avgMin > 0) {
        avgMin = p.avgMin;
        avgMax = p.avgMax;
        statsDate = latest.md || targetDate;
      }
    }
  }

  // Arrivals and mandis for the card's own rate type, as the rates screen
  // counts them for the rate (+ attribute) the card opens it with.
  const [arrRow] = await run([
    { $match: and({ ...who, price_valid: true }, statsDate ? { record_date: statsDate } : {}, loc, splitM, { $expr: { $eq: [RATE_OR_MANDI, mostOccurringRateType] } }) },
    {
      $group: {
        _id: null,
        total_arrival: { $sum: { $cond: [{ $and: [isNum("$arrivals"), { $gt: ["$arrivals", 0] }] }, "$arrivals", 0] } },
        stations: { $addToSet: "$station" },
        total_rows: { $sum: 1 },
        valid_arrival_rows: { $sum: { $cond: [{ $and: [{ $eq: ["$arrival_weight_known", true] }, { $gt: ["$arrivals", 0] }] }, 1, 0] } },
      },
    },
  ]);
  let totalArrival = arrRow?.total_arrival ?? 0;
  let markets = (arrRow?.stations ?? []).filter((s) => s != null).length;
  if (markets === 0 && avgMin > 0) {
    const [m] = await run([
      { $match: and({ ...who, price_type: mostOccurringRateType }, loc, splitM) },
      { $group: { _id: null, stations: { $addToSet: "$station" } } },
    ]);
    markets = (m?.stations ?? []).filter((s) => s != null).length || 1;
  }
  const totalRows = arrRow?.total_rows ?? 0;
  const validArrivalRows = arrRow?.valid_arrival_rows ?? 0;
  const arrivalCoverage = totalRows > 0 ? validArrivalRows / totalRows : 0;

  let specialAttr = null;
  const specialAttrs = [];
  const targetAttrType = getProductSpecialAttrType(row.by_product, row.matched_by_product);

  if (split?.attrCol) {
    // A split / filtered card is defined by its attribute value(s), so they are the card's chip.
    const values = split.attrValues?.length ? split.attrValues : [split.attrValue];
    const show = (v) => (split.attrType === "moisture" ? `${v}%` : v);
    for (const v of values) specialAttrs.push({ type: split.attrType, value: show(v) });
    specialAttr = { type: split.attrType, value: values.map(show).join(" / ") };
  } else if (targetAttrType === "moisture") {
    if (row.moisture_rule_band) {
      specialAttr = { type: "moisture", value: `${row.moisture_rule_band}%`, isDeclaredRule: true };
      specialAttrs.push(specialAttr);
    } else {
      const both = { $and: [isNum("$moisture_min"), isNum("$moisture_max")] };
      const [moist] = await run([
        { $match: who },
        { $group: { _id: null, avg_mid: { $avg: { $cond: [both, { $divide: [{ $add: ["$moisture_min", "$moisture_max"] }, 2] }, null] } } } },
      ]);
      const mAvg = moist?.avg_mid ?? null;
      if (mAvg !== null) {
        specialAttr = { type: "moisture", value: `${Math.round(mAvg * 10) / 10}%`, isDeclaredRule: false };
        specialAttrs.push(specialAttr);
      }
    }
  } else if (targetAttrType) {
    const col = ATTR_TYPE_TO_COL[targetAttrType];
    if (col) {
      const field = `$${col}`;
      // Most common value among the card's rate type, on the day the card shows
      // first, so the rate + attribute the card opens the rates screen with
      // actually have reports together (e.g. Wheat Stock Rate is all "Old").
      const modeFor = (onDate, withRate = true) =>
        countBy(and(who, withRate ? { price_type: mostOccurringRateType } : {}, loc, onDate ? { record_date: onDate } : {}, hasValue(field)), field, [{ $limit: 1 }]);
      let modeRows = statsDate ? await modeFor(statsDate) : [];
      if (!modeRows[0]?._id) modeRows = await modeFor(null);
      if (!modeRows[0]?._id) modeRows = await modeFor(null, false);
      const val = modeRows[0]?._id;
      if (val && val !== "null" && String(val).trim() !== "") {
        specialAttr = { type: targetAttrType, value: String(val).trim() };
        specialAttrs.push(specialAttr);
        // The card opens the rates screen filtered to this rate + attribute, so
        // its price and mandi count are for that pair too (same numbers there).
        if (statsDate && avgMin > 0) {
          const pairValue = { $expr: { $eq: [trimmed({ $ifNull: [field, ""] }), specialAttr.value] } };
          const [pair] = await run([{ $match: and(priced, { record_date: statsDate }, pairValue, KNOWN_MARKET, loc) }, ...MARKET_AVERAGE]);
          const p = cardPrice(pair);
          if (p.avgMin > 0) {
            avgMin = p.avgMin;
            avgMax = p.avgMax;
            markets = p.markets;
            // ... and its arrivals (the rates screen's "Arrival" for the pair).
            const [pairArr] = await run([
              { $match: and({ ...who, price_valid: true, record_date: statsDate }, pairValue, loc, { $expr: { $eq: [RATE_OR_MANDI, mostOccurringRateType] } }) },
              { $group: { _id: null, total_arrival: { $sum: { $cond: [{ $and: [isNum("$arrivals"), { $gt: ["$arrivals", 0] }] }, "$arrivals", 0] } } } },
            ]);
            totalArrival = pairArr?.total_arrival ?? 0;
          }
        }
      }
    }
  }

  return {
    catalogId: row.id,
    hasData: avgMin > 0 || avgMax > 0 || totalArrival > 0,
    product: row.division,
    byproduct: row.by_product,
    mostOccurringRateType,
    otherRateTypesCount,
    allRateTypes,
    avgMin,
    avgMax,
    totalArrival,
    markets,
    arrivalCoverage,
    specialAttr,
    specialAttrs,
    split: split ? { by: split.by, value: split.value } : null,
    // A rate type was asked for but this by-product has none of it here, so
    // the card shows its most-reported rate instead.
    rateFallback: Boolean(split?.rateType && split.rateType !== mostOccurringRateType),
    // The report day the numbers are from (the latest day before the asked one
    // when the by-product wasn't reported that day).
    statsDate: statsDate || null,
  };
}

/** a division's catalogue rows, in catalogue order */
async function divisionRows(division, extra = {}) {
  const rows = await (await byProducts()).find({ division, ...extra }).sort({ _id: 1 }).toArray();
  return rows.map((b) => ({
    id: b._id, division: b.division, by_product: b.by_product, product: b.product ?? null, matched_by_product: b.matched_by_product ?? null,
    has_data: !!b.has_data, moisture_rule_band: b.moisture_rule_band ?? null,
  }));
}

/**
 * One card per by-product. Options for the by-product screen:
 * - `attrs`: selected special-attribute values as "type|value". A by-product
 *   whose attribute type has selected values gets stats for those values only;
 *   one whose type has none is returned as `{ filteredOut: true }`.
 * - `rates`: { key: rateType } — a card's chosen rate type, keyed by catalog id
 *   ("12") or, for a by-product's card of one attribute value, "12~Old".
 * With several values selected, a by-product gets one card per value (each its
 * own average), tagged `split: { by: "attribute", value }`.
 */
export async function getVerticalCardStats(division, options = {}) {
  // `rate`: one rate type for every card (a card's own choice in `rates` wins).
  const { date, locationKind, locationLabel, attrs = [], rates = {}, rate = null } = options;
  const catalogRows = await divisionRows(division);

  const wanted = new Map(); // attrType -> values
  for (const a of attrs) {
    const i = a.indexOf("|");
    if (i <= 0) continue;
    const type = a.slice(0, i);
    wanted.set(type, [...(wanted.get(type) || []), a.slice(i + 1)]);
  }

  const perRow = await Promise.all(
    catalogRows.map(async (row) => {
      if (!wanted.size) {
        const rateType = rates[row.id] || rate || null;
        const split = rateType ? { by: "rateType", value: rateType, rateType } : null;
        return [{ ...(await computeCardStats(row, date || null, locationKind, locationLabel, split)), split: null }];
      }
      const attr = attributeColumn(row);
      const values = attr ? wanted.get(attr.attrType) : null;
      if (!values?.length) {
        return [{ catalogId: row.id, product: row.division, byproduct: row.by_product, hasData: false, filteredOut: true }];
      }
      const cards = await Promise.all(
        values.map(async (value) => {
          const rateType = rates[`${row.id}~${value}`] || rate || null;
          const split = { by: "attribute", value, attrType: attr.attrType, attrCol: attr.col, attrValue: value, ...(rateType ? { rateType } : {}) };
          return { ...(await computeCardStats(row, date || null, locationKind, locationLabel, split)), split: { by: "attribute", value } };
        })
      );
      // A value this by-product never reported (up to that day) isn't a card.
      const reported = cards.filter((c) => c.hasData);
      return reported.length ? reported : [{ catalogId: row.id, product: row.division, byproduct: row.by_product, hasData: false, filteredOut: true }];
    })
  );
  return perRow.flat();
}

/** a by-product's reported values of one attribute expression, most first */
const attributeCounts = (row, col, loc) =>
  countBy(and({ product: row.product, by_product: row.matched_by_product }, loc, hasValue(col)), trimmed(col));

/**
 * Special-attribute values reported for each by-product of a division (for
 * the by-product screen's filter chips): [{ catalogId, byproduct, type, value, count }].
 */
export async function getVerticalAttributeValues(division, options = {}) {
  const { locationKind, locationLabel } = options;
  const catalogRows = await divisionRows(division);
  const loc = locationMatch(locationKind, locationLabel);
  const perRow = await Promise.all(
    catalogRows.map(async (row) => {
      if (!row.has_data || !row.matched_by_product) return [];
      const attr = attributeColumn(row);
      if (!attr) return [];
      const rows = await attributeCounts(row, attr.col, loc);
      return rows.map((r) => ({ catalogId: row.id, byproduct: row.by_product, type: attr.attrType, value: r._id, count: r.n }));
    })
  );
  return perRow.flat();
}

/**
 * Card stats split into one card per by-product and special-attribute value
 * (`by: "attribute"`, e.g. Wheat Crop New / Old) or per by-product and rate
 * type (`by: "rateType"`). Split values are those reported for the location
 * over the whole dataset, so the set of cards doesn't change with the date.
 * By-products with nothing to split on return their normal single card.
 */
export async function getVerticalSplitCardStats(division, options = {}) {
  const { date, locationKind, locationLabel, by } = options;
  const catalogRows = await divisionRows(division);
  const loc = locationMatch(locationKind, locationLabel);

  const cardsPerRow = await Promise.all(
    catalogRows.map(async (row) => {
      const single = async () => [await computeCardStats(row, date || null, locationKind, locationLabel)];
      if (!row.has_data || !row.matched_by_product) return single();

      if (by === "rateType") {
        const rows = await countBy(and({ product: row.product, by_product: row.matched_by_product }, loc), RATE_OR_MANDI);
        if (rows.length === 0) return single();
        return Promise.all(rows.map((r) => computeCardStats(row, date || null, locationKind, locationLabel, { by, value: r._id, rateType: r._id })));
      }

      const attrType = getProductSpecialAttrType(row.by_product, row.matched_by_product);
      // Maize grades have one declared moisture band; nothing to split on.
      if (attrType === "moisture" && row.moisture_rule_band) return single();
      const col = attrType === "moisture" ? moistureColumn(row) : ATTR_TYPE_TO_COL[attrType] && `$${ATTR_TYPE_TO_COL[attrType]}`;
      if (!col) return single();
      const rows = await attributeCounts(row, col, loc);
      if (rows.length === 0) return single();
      return Promise.all(
        rows.map((r) => computeCardStats(row, date || null, locationKind, locationLabel, { by, value: r._id, attrType, attrCol: col, attrValue: r._id }))
      );
    })
  );
  return cardsPerRow.flat();
}

/**
 * Reports per rate type for a division's by-products on the day (or the latest
 * day before it with reports): { date, counts: [{ rateType, count }] }, most
 * first. The by-product screen's filter bar opens on the top one.
 */
export async function getVerticalRateCounts(division, options = {}) {
  const { date, locationKind, locationLabel } = options;
  const catalogRows = await divisionRows(division, { has_data: true, matched_by_product: { $ne: null } });
  if (catalogRows.length === 0) return { date: null, counts: [] };
  const where = and({ $or: catalogRows.map((r) => ({ product: r.product, by_product: r.matched_by_product })) }, locationMatch(locationKind, locationLabel));
  const [top] = await run([{ $match: and(where, date ? { record_date: { $lte: day(date) } } : {}) }, { $group: { _id: null, d: { $max: "$record_date" } } }]);
  const d = top?.d;
  if (!d) return { date: null, counts: [] };
  const rows = await countBy(and(where, { record_date: d }), RATE_OR_MANDI);
  return { date: day(d), counts: rows.map((r) => ({ rateType: r._id, count: r.n })) };
}
