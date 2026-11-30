// Loads the price history (../api/db/zarai_mandi.sqlite) into the Postgres database in DATABASE_URL —
// the same database as accounts and rep work, e.g. Supabase — so the market API can run on it and
// approved rep rates join the same history.
//
//   node scripts/import-market.js            # creates tables, loads the catalogue and every price record
//   node scripts/import-market.js --replace  # loads again: imported rows are replaced; rep/admin rows stay
//
// Safe to re-run: without --replace it stops if the prices are already there.
import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ensureDatabase, init, pool } from "../src/db.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const replace = process.argv.includes("--replace");
await ensureDatabase().catch((e) => console.warn("database not created (hosted Postgres already has one):", e.message));
await init(); // schema.sql + market.sql, and commodities/mandis on a new database

const m = new DatabaseSync(process.env.MARKET_DB || path.resolve(here, "../../api/db/zarai_mandi.sqlite"), { readOnly: true });
const have = Number((await pool.query("SELECT count(*) n FROM price_records WHERE source='import'")).rows[0].n);
const total = Number(m.prepare("SELECT count(*) n FROM price_records").get().n);
if (have && !replace) {
  console.log(`price_records already has ${have} imported rows (the file has ${total}); use --replace to load again`);
  await link();
  await pool.end();
  process.exit(0);
}

/** INSERT many rows at once (Postgres takes up to 65535 parameters per statement). */
async function insertRows(client, table, cols, rows, conv = (v) => v) {
  const per = Math.floor(60000 / cols.length);
  for (let i = 0; i < rows.length; i += per) {
    const chunk = rows.slice(i, i + per);
    const params = [];
    const values = chunk.map((r) => `(${cols.map((c) => { params.push(conv(r[c], c)); return `$${params.length}`; }).join(",")})`);
    await client.query(`INSERT INTO ${table} (${cols.join(",")}) VALUES ${values.join(",")}`, params);
  }
}

const client = await pool.connect();
try {
  await client.query("BEGIN");
  // The catalogue tables come from the file as a whole.
  await client.query("TRUNCATE by_products, catalog_entries, catalog_aliases, by_product_attribute_stats");
  const bool = (v, c) => (["small_sample", "has_data"].includes(c) ? !!v : v);
  const copy = async (table, cols) => {
    const rows = m.prepare(`SELECT ${cols.join(",")} FROM ${table}`).all();
    await insertRows(client, table, cols, rows, bool);
    console.log(`${table}: ${rows.length}`);
  };
  await copy("by_products", ["id", "division", "by_product", "product", "matched_by_product", "display_name", "icon_key", "record_count", "day_count", "small_sample", "has_data", "moisture_rule_band"]);
  await copy("catalog_entries", ["id", "division", "by_product", "normalized_key"]);
  await copy("catalog_aliases", ["catalog_id", "raw_product", "raw_by_product"]);
  await copy("by_product_attribute_stats", ["by_product_id", "attribute_name", "filled_count", "total_count", "fill_rate", "classification"]);

  await client.query("DELETE FROM price_records WHERE source='import'");
  const cols = ["row_num", "record_date", "price_type", "product", "by_product", "province", "district", "station", "area", "origin", "variety", "color",
    "minimum", "maximum", "arrivals", "arrivals_unit", "moisture_raw", "moisture_min", "moisture_max", "new_old", "specification", "quality"];
  const stmt = m.prepare(`SELECT id, ${cols.join(",")} FROM price_records WHERE id > ? ORDER BY id LIMIT 20000`);
  let after = 0, done = 0;
  for (;;) {
    const rows = stmt.all(after);
    if (!rows.length) break;
    // record_date is "YYYY-MM-DD" (sometimes with a time); Postgres keeps the day
    await insertRows(client, "price_records", cols, rows, (v, c) => (c === "record_date" ? String(v).slice(0, 10) : v));
    done += rows.length;
    after = rows[rows.length - 1].id;
    process.stdout.write(`\rprice_records: ${done} / ${total}`);
  }
  console.log();
  await client.query("COMMIT");
} catch (e) {
  await client.query("ROLLBACK").catch(() => {});
  throw e;
} finally {
  client.release();
}
await link();
await pool.query("ANALYZE price_records");
await pool.end();

/** Each backend commodity ↔ its catalogue by-product (same division and name, as scripts/export-seed.js made them). */
async function link() {
  const r = await pool.query(
    `UPDATE commodities c SET by_product_id = b.id FROM by_products b
     WHERE c.by_product_id IS DISTINCT FROM b.id AND c.category = b.division
       AND lower(c.name) = lower(COALESCE(NULLIF(b.display_name, ''), b.by_product))`);
  const left = (await pool.query("SELECT count(*) n FROM commodities WHERE by_product_id IS NULL")).rows[0].n;
  console.log(`commodities linked: ${r.rowCount} (unlinked: ${left})`);
}
