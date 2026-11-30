// Writes db/seed-data.json (commodities and mandis) from the market database, so a hosted
// backend can fill an empty database on its first start (db.js) without the SQLite file.
// Run again whenever the catalogue in ../api/db/zarai_mandi.sqlite changes: node scripts/export-seed.js
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const m = new DatabaseSync(process.env.MARKET_DB || path.resolve(here, "../../api/db/zarai_mandi.sqlite"), { readOnly: true });
const rows = m.prepare(
  `SELECT b.division category, COALESCE(NULLIF(b.display_name, ''), b.by_product) name, b.icon_key icon, e.normalized_key key
   FROM by_products b LEFT JOIN catalog_entries e ON e.division=b.division AND e.by_product=b.by_product`).all();
const locations = m.prepare(
  "SELECT DISTINCT station name, district, province FROM price_records WHERE station IS NOT NULL AND station!='' ORDER BY province, district, station").all();
m.close();

// names and keys are unique in the commodities table
const names = new Set(), keys = new Set();
const commodities = rows.filter((x) => {
  const n = x.name.toLowerCase();
  if (names.has(n)) return false;
  names.add(n);
  if (x.key && keys.has(x.key)) x.key = null;
  else if (x.key) keys.add(x.key);
  return true;
});
const out = path.resolve(here, "../db/seed-data.json");
fs.writeFileSync(out, JSON.stringify({ commodities, locations }));
console.log(`commodities ${commodities.length}, locations ${locations.length} → ${out}`);
