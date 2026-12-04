// Learns, per by-product and rate type, how far its price normally moves at one mandi from one report to the
// next, and how wide its min–max ranges normally are; the approval bot (src/bot.js) allows that much.
//
//   node scripts/calibrate-bot.js             # from the imported history (the last 180 days of it)
//   node scripts/calibrate-bot.js --days 365
//
// Only imported (real) records are used, not sample or rep ones. Moves are per day: a move over a gap of
// g days counts as move / √g (prices wander), gaps over a week are skipped. Stored on by_products.volatility:
//   { all: {p95, p99, spread_p99, n}, types: { "Mandi Rate": {…}, … }, updated_at }
// Safe to re-run (e.g. monthly).
import { M, close, connect } from "../src/db.js";

const argv = process.argv.slice(2);
const days = Number(argv[argv.indexOf("--days") + 1]) || 180;
await connect();
const last = (await M.PriceRecord.findOne({ source: "import" }, { record_date: 1 }).sort({ record_date: -1 }).lean())?.record_date;
if (!last) {
  console.error("no imported price records");
  process.exit(1);
}
const from = new Date(new Date(`${last}T00:00:00Z`).getTime() - days * 86_400_000).toISOString().slice(0, 10);
console.log(`learning from ${from} → ${last}`);

const quantile = (xs, q) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * (s.length - 1)))];
};
const DAY = 86_400_000;
const series = new Map(); // product|by_product|type|station → [[date, mid]]
const spreads = new Map(); // product|by_product|type → [spread]
// one by-product at a time (its index), so no single long read over the whole history
const pairs = await M.PriceRecord.aggregate([{ $match: { source: "import", record_date: { $gte: from } } }, { $group: { _id: { p: "$product", b: "$by_product" } } }]);
let n = 0, done = 0;
await Promise.all(Array.from({ length: 6 }, async () => {
  while (pairs.length) {
    const { _id: { p, b } } = pairs.pop();
    const rows = await M.PriceRecord.find(
      { product: p, by_product: b, record_date: { $gte: from }, source: "import", price_valid: true },
      { price_type: 1, station: 1, record_date: 1, minimum: 1, maximum: 1, _id: 0 },
    ).lean();
    for (const r of rows) {
      const pt = r.price_type ?? "";
      const k = `${p}\u0000${b}\u0000${pt}`;
      const sk = `${k}\u0000${r.station ?? ""}`;
      if (!series.has(sk)) series.set(sk, []);
      series.get(sk).push([r.record_date, (r.minimum + r.maximum) / 2]);
      if (!spreads.has(k)) spreads.set(k, []);
      spreads.get(k).push((r.maximum - r.minimum) / r.minimum);
    }
    n += rows.length;
    if (++done % 20 === 0) process.stdout.write(`\rby-products read: ${done}, records ${n}`);
  }
}));
console.log(`\rread ${n} records`);

const moves = new Map(); // product|by_product|type → [daily move]
for (const [sk, pts] of series) {
  const k = sk.split("\u0000").slice(0, 3).join("\u0000");
  pts.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  // one price per day (several quotes on a day: their median)
  const byDay = [];
  for (const [d, m] of pts) {
    if (byDay.length && byDay[byDay.length - 1][0] === d) byDay[byDay.length - 1][1].push(m);
    else byDay.push([d, [m]]);
  }
  const daily = byDay.map(([d, ms]) => [d, quantile(ms, 0.5)]);
  for (let i = 1; i < daily.length; i++) {
    const gap = Math.round((new Date(`${daily[i][0]}T00:00:00Z`) - new Date(`${daily[i - 1][0]}T00:00:00Z`)) / DAY);
    if (gap < 1 || gap > 7) continue;
    const mv = Math.abs(Math.log(daily[i][1] / daily[i - 1][1])) / Math.sqrt(gap);
    if (!Number.isFinite(mv)) continue;
    if (!moves.has(k)) moves.set(k, []);
    moves.get(k).push(mv);
  }
}

const band = (mv, sp) => ({
  p95: mv.length ? Math.round(Math.expm1(quantile(mv, 0.95)) * 10000) / 10000 : null,
  p99: mv.length ? Math.round(Math.expm1(quantile(mv, 0.99)) * 10000) / 10000 : null,
  spread_p99: sp.length ? Math.round(quantile(sp, 0.99) * 10000) / 10000 : null,
  n: mv.length,
});
const byPair = new Map(); // product|by_product → { types, allMoves, allSpreads }
for (const k of new Set([...moves.keys(), ...spreads.keys()])) {
  const [p, b, t] = k.split("\u0000");
  const pk = `${p}\u0000${b}`;
  if (!byPair.has(pk)) byPair.set(pk, { types: {}, mv: [], sp: [] });
  const e = byPair.get(pk);
  const mv = moves.get(k) ?? [], sp = spreads.get(k) ?? [];
  e.types[t] = band(mv, sp);
  e.mv.push(...mv);
  e.sp.push(...sp);
}
let updated = 0;
const show = [];
for (const [pk, e] of byPair) {
  const [product, byProduct] = pk.split("\u0000");
  const volatility = { all: band(e.mv, e.sp), types: e.types, updated_at: new Date() };
  const r = await M.ByProduct.updateMany({ product, matched_by_product: byProduct }, { $set: { volatility } });
  updated += r.modifiedCount;
  show.push([`${product} / ${byProduct}`, volatility.all]);
}
show.sort((a, b) => (b[1].n ?? 0) - (a[1].n ?? 0));
console.table(Object.fromEntries(show.slice(0, 15).map(([name, v]) => [name, { "normal daily move (95%)": `${(v.p95 * 100).toFixed(1)}%`, "largest (99%)": `${(v.p99 * 100).toFixed(1)}%`, "range width (99%)": `${(v.spread_p99 * 100).toFixed(0)}%`, moves: v.n }])));
console.log(`${updated} by-products calibrated`);
await close();
