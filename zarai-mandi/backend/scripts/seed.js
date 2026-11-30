import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ensureDatabase, init, pool, run, tx } from "../src/db.js";

const here = path.dirname(fileURLToPath(import.meta.url));
await ensureDatabase().catch((e) => console.warn("database not created (hosted Postgres already has one):", e.message));
await init();

const market = new DatabaseSync(process.env.MARKET_DB || path.resolve(here, "../../api/db/zarai_mandi.sqlite"), { readOnly: true });
const products = market.prepare(
  `SELECT b.division, b.display_name, b.by_product, b.icon_key, e.normalized_key
   FROM by_products b LEFT JOIN catalog_entries e ON e.division=b.division AND e.by_product=b.by_product`).all();
const places = market.prepare("SELECT DISTINCT station, district, province FROM price_records WHERE station IS NOT NULL AND station!=''").all();
market.close();

const counts = await tx(async () => {
  let commodities = 0, locations = 0;
  for (const x of products) {
    const added = await run(
      "INSERT INTO commodities (key,name,category,icon) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING",
      x.normalized_key ?? null, x.display_name || x.by_product, x.division, x.icon_key ?? null);
    commodities += added.changes;
  }
  for (const x of places) {
    const added = await run(
      `INSERT INTO locations (name,district,province,kind) SELECT $1::text,$2::text,$3::text,'mandi'
       WHERE NOT EXISTS (SELECT 1 FROM locations WHERE name=$1 AND COALESCE(district,'')=COALESCE($2,''))`,
      x.station, x.district ?? null, x.province ?? null);
    locations += added.changes;
  }
  return { commodities, locations };
});
console.log("added", counts);
await pool.end();
