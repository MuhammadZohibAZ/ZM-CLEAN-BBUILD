// Loads the price history (../api/db/zarai_mandi.sqlite, built from the spreadsheets by
// ../api/db/etl_sqlite.py) into MongoDB — the same database as accounts and rep work — so the market
// API reads it and approved rep rates join the same history.
//
//   node scripts/import-market.js            # the catalogue and every price record
//   node scripts/import-market.js --replace  # loads again: imported records are replaced; rep/admin records stay
//   node scripts/import-market.js --limit 20000   # only the first 20000 records (tests)
//
// Safe to re-run: without --replace it stops if the prices are already there.
import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { M, bumpCounter, close, init, nextId } from "../src/db.js";
import { marketRecord } from "../src/models.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const replace = process.argv.includes("--replace");
const li = process.argv.indexOf("--limit");
const limit = li > 0 ? Number(process.argv[li + 1]) : Infinity;
await init(); // indexes, settings, and commodities/mandis on a new database

const m = new DatabaseSync(process.env.MARKET_DB || path.resolve(here, "../../api/db/zarai_mandi.sqlite"), { readOnly: true });
const have = await M.PriceRecord.countDocuments({ source: "import" });
const total = Math.min(limit, Number(m.prepare("SELECT count(*) n FROM price_records").get().n));
if (have && !replace) {
  console.log(`price_records already has ${have} imported records (the file has ${total}); use --replace to load again`);
  await link();
  await close();
  process.exit(0);
}

// The catalogue collections come from the file as a whole.
const bool = (row, keys) => { for (const k of keys) if (k in row) row[k] = !!row[k]; return row; };
async function copy(model, table, cols, map = (r) => r) {
  const rows = m.prepare(`SELECT ${cols.join(",")} FROM ${table}`).all().map((r) => map({ ...r }));
  await model.deleteMany({});
  if (rows.length) await model.insertMany(rows, { lean: true });
  console.log(`${table}: ${rows.length}`);
}
const idToKey = ({ id, ...r }) => ({ _id: id, ...r });
await copy(M.ByProduct, "by_products", ["id", "division", "by_product", "product", "matched_by_product", "display_name", "icon_key", "record_count", "day_count", "small_sample", "has_data", "moisture_rule_band"],
  (r) => bool(idToKey(r), ["small_sample", "has_data"]));
await copy(M.CatalogEntry, "catalog_entries", ["id", "division", "by_product", "normalized_key"], idToKey);
await copy(M.CatalogAlias, "catalog_aliases", ["catalog_id", "raw_product", "raw_by_product"]);
await copy(M.ByProductAttributeStat, "by_product_attribute_stats", ["by_product_id", "attribute_name", "filled_count", "total_count", "fill_rate", "classification"]);
// by-products that only approved rep rates have data for keep their flag
for (const p of await M.PriceRecord.aggregate([{ $match: { source: { $ne: "import" } } }, { $group: { _id: { p: "$product", b: "$by_product" } } }]))
  await M.ByProduct.updateMany({ product: p._id.p, matched_by_product: p._id.b }, { $set: { has_data: true } });

await M.PriceRecord.deleteMany({ source: "import" });
await bumpCounter("price_records", M.PriceRecord);
const cols = ["row_num", "record_date", "price_type", "product", "by_product", "province", "district", "station", "area", "origin", "variety", "color",
  "minimum", "maximum", "arrivals", "arrivals_unit", "moisture_raw", "moisture_min", "moisture_max", "new_old", "specification", "quality"];
const stmt = m.prepare(`SELECT id, ${cols.join(",")} FROM price_records WHERE id > ? ORDER BY id LIMIT 20000`);
let after = 0, done = 0;
for (;;) {
  const rows = stmt.all(after).slice(0, total - done);
  if (!rows.length) break;
  let id = await nextId("price_records", rows.length);
  const docs = rows.map(({ id: _src, ...r }) => marketRecord({ _id: id++, ...r, record_date: String(r.record_date).slice(0, 10), source: "import", created_at: new Date() }));
  await M.PriceRecord.collection.insertMany(docs, { ordered: false });
  done += rows.length;
  after = rows[rows.length - 1].id;
  process.stdout.write(`\rprice_records: ${done} / ${total}`);
}
console.log();
m.close();
await link();
await close();

/** Each backend commodity ↔ its catalogue by-product (same division and name, as scripts/export-seed.js made them). */
async function link() {
  const bps = await M.ByProduct.find({}, { division: 1, display_name: 1, by_product: 1 }).lean();
  const key = (cat, name) => `${cat}\u0000${String(name).toLowerCase()}`;
  const index = new Map(bps.map((b) => [key(b.division, b.display_name || b.by_product), b._id]));
  let linked = 0, left = 0;
  for (const c of await M.Commodity.find({}, { name: 1, category: 1, by_product_id: 1 }).lean()) {
    const b = index.get(key(c.category, c.name));
    if (b == null) { if (c.by_product_id == null) left++; continue; }
    if (c.by_product_id !== b) { await M.Commodity.updateOne({ _id: c._id }, { $set: { by_product_id: b } }); linked++; }
  }
  console.log(`commodities linked: ${linked} (unlinked: ${left})`);
}
