// A new local database: indexes, settings, and every commodity and mandi from the market file
// (../api/db/zarai_mandi.sqlite). Safe to re-run: what is there already is kept.
import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { M, close, init, insert, tx } from "../src/db.js";

const here = path.dirname(fileURLToPath(import.meta.url));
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
    const name = x.display_name || x.by_product;
    if (await M.Commodity.exists({ $or: [{ name }, ...(x.normalized_key ? [{ key: x.normalized_key }] : [])] })) continue;
    await insert(M.Commodity, { key: x.normalized_key ?? null, name, category: x.division, icon: x.icon_key ?? null });
    commodities++;
  }
  for (const x of places) {
    if (await M.Location.exists({ name: x.station, district: x.district ?? null })) continue;
    await insert(M.Location, { name: x.station, district: x.district ?? null, province: x.province ?? null, kind: "mandi" });
    locations++;
  }
  return { commodities, locations };
});
console.log("added", counts);
await close();
