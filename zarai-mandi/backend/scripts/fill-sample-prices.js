// Sample prices for the days between the end of the imported year and today, so every by-product's charts,
// cards and mandi tables run on without a gap until the reps' approved rates take over.
//
//   node scripts/fill-sample-prices.js                  # from the day after the last imported day to today (Pakistan time)
//   node scripts/fill-sample-prices.js --to 2026-12-04  # … to this day
//   node scripts/fill-sample-prices.js --dry-run        # count and show, write nothing
//   node scripts/fill-sample-prices.js --remove         # take every sample record out again
//
// Each record is marked source "sample" (and never touches imported, rep or admin records); running it again
// first removes its earlier sample records, so it can be re-run safely.
//
// How a day is made, per by-product:
//   • which mandis report, how often, with which rate types, attributes and arrivals: copied from the
//     by-product's own recent weeks, week by week backwards from its last imported week (Monday stays Monday,
//     so the thin Fridays stay thin). After four weeks it turns and walks forward again.
//   • the price level: starts exactly where the imported data ends and then follows the same season of the
//     year before (late Sep → Dec of the imported year, per rate type), scaled to today's level. A rate type
//     with too little of last year's season drifts gently instead. Each mandi keeps its own spread around the
//     national level, as in the weeks it is copied from, and prices keep their rounding (to 10, 50, 100 …).
import { M, close, connect, nextId } from "../src/db.js";
import { marketRecord } from "../src/models.js";

const argv = process.argv.slice(2);
const arg = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null; };
const dryRun = argv.includes("--dry-run");
const remove = argv.includes("--remove");

const DAY = 86_400_000;
const toDate = (s) => new Date(`${s}T00:00:00Z`);
const iso = (d) => d.toISOString().slice(0, 10);
const addDays = (s, n) => iso(new Date(toDate(s).getTime() + n * DAY));
const diffDays = (a, b) => Math.round((toDate(a) - toDate(b)) / DAY);
const todayPk = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" }).format(new Date());

const WEEKS = 4; // weeks of each by-product's history the sample days are copied from: the latest ones, so the mandis reporting stay as they are now
const SEASON_DAYS = 364; // a year back, same weekday

await connect();

/** record_count / day_count / has_data of the catalogue, counted again for these products */
async function recount(pairs) {
  for (const b of await M.ByProduct.find({ product: { $ne: null }, matched_by_product: { $ne: null } }).lean()) {
    if (pairs && !pairs.has(`${b.product}\u0000${b.matched_by_product}`)) continue;
    const f = { product: b.product, by_product: b.matched_by_product };
    const n = await M.PriceRecord.countDocuments(f);
    const days = n ? (await M.PriceRecord.distinct("record_date", f)).length : 0;
    await M.ByProduct.updateOne({ _id: b._id }, { $set: { record_count: n, day_count: days, small_sample: n > 0 && n < 30, has_data: n > 0 } });
  }
}

async function removeSamples() {
  const pairs = new Set((await M.PriceRecord.aggregate([{ $match: { source: "sample" } }, { $group: { _id: { p: "$product", b: "$by_product" } } }])).map((x) => `${x._id.p}\u0000${x._id.b}`));
  const { deletedCount } = await M.PriceRecord.deleteMany({ source: "sample" });
  if (deletedCount) await recount(pairs);
  return deletedCount;
}

if (remove) {
  if (dryRun) console.log(`would remove ${await M.PriceRecord.countDocuments({ source: "sample" })} sample records`);
  else console.log(`removed ${await removeSamples()} sample records`);
  await close();
  process.exit(0);
}

// ---------------------------------------------------------------------------------------------------------
const lastImported = (await M.PriceRecord.findOne({ source: "import" }, { record_date: 1 }).sort({ record_date: -1 }).lean())?.record_date;
const firstImported = (await M.PriceRecord.findOne({ source: "import" }, { record_date: 1 }).sort({ record_date: 1 }).lean())?.record_date;
if (!lastImported) {
  console.error("no imported price records: load them first (scripts/import-market.js)");
  process.exit(1);
}
const T0 = lastImported;
const from = addDays(T0, 1);
const to = arg("--to") ?? todayPk();
if (!/^\d{4}-\d{2}-\d{2}$/.test(to) || to < from) {
  console.error(`nothing to fill: the imported data ends ${T0} and --to is ${to}`);
  process.exit(1);
}
const days = diffDays(to, T0);
console.log(`imported data ${firstImported} → ${T0}; sample days ${from} → ${to} (${days} days)`);

// a small seeded random source, so the same run gives the same numbers
function rng(seedText) {
  let h = 2166136261;
  for (const ch of seedText) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  let s = h >>> 0;
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { next, normal: () => Math.sqrt(-2 * Math.log(next() || 1e-9)) * Math.cos(2 * Math.PI * next()) };
}

const median = (xs) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const mid = (r) => (r.minimum + r.maximum) / 2;

/** price level near a day: the median of every quote within a few days of it (wider when quotes are few) */
function levelAt(byDay, day) {
  for (const r of [3, 7, 14, 28]) {
    const xs = [];
    for (let k = -r; k <= r; k++) {
      const v = byDay.get(addDays(day, k));
      if (v) xs.push(...v);
    }
    if (xs.length >= 3 || (r === 28 && xs.length)) return median(xs);
  }
  return null;
}

/** round like the quote it came from: a price quoted in 100s stays in 100s, never coarser than 1/40 of it */
function roundLike(value, a, b) {
  const ints = Number.isInteger(a) && Number.isInteger(b);
  if (!ints) return Math.round(value * 100) / 100;
  for (const g of [1000, 500, 100, 50, 10, 5]) if (a % g === 0 && b % g === 0 && g <= value / 40) return Math.max(g, Math.round(value / g) * g);
  return Math.max(1, Math.round(value));
}

const STRIP = new Set(["_id", "created_at", "row_num", "source", "rate_id", "price_valid", "arrival_reported", "arrival_weight_known", "arrival_weight_kg"]);

// Days that were only partly loaded (the last day of the sheets) or were a market holiday: far fewer quotes
// than the same weekday usually has. A sample day never copies one; it takes the same weekday a week earlier.
const thin = new Set();
{
  const counts = await M.PriceRecord.aggregate([{ $match: { source: "import", record_date: { $gte: addDays(T0, -7 * 30) } } }, { $group: { _id: "$record_date", n: { $sum: 1 } } }]);
  const byWeekday = new Map();
  for (const c of counts) { const wd = toDate(c._id).getUTCDay(); byWeekday.set(wd, [...(byWeekday.get(wd) ?? []), c.n]); }
  for (const c of counts) if (c.n < 0.5 * median(byWeekday.get(toDate(c._id).getUTCDay()))) thin.add(c._id);
}
console.log(`days not copied (partly loaded or holidays): ${[...thin].sort().join(", ") || "none"}`);

const pairs = await M.PriceRecord.aggregate([
  { $match: { source: "import" } },
  { $group: { _id: { p: "$product", b: "$by_product" }, last: { $max: "$record_date" } } },
  { $sort: { "_id.p": 1, "_id.b": 1 } },
]);
console.log(`${pairs.length} by-products`);

const out = [];
const summary = [];
for (const { _id: { p: product, b: byProduct }, last } of pairs) {
  // the week the copying starts from ends on the by-product's last imported week, on T0's weekday
  const anchor = addDays(T0, -7 * Math.floor(diffDays(T0, last) / 7));
  const histFrom = addDays(anchor, -(7 * WEEKS - 1));
  const hist = await M.PriceRecord.find({ source: "import", product, by_product: byProduct, record_date: { $gte: histFrom, $lte: anchor }, price_valid: true }).lean();
  if (!hist.length) continue;
  const histByDay = new Map();
  for (const r of hist) histByDay.set(r.record_date, [...(histByDay.get(r.record_date) ?? []), r]);

  // last year's season, per rate type: [T0+1-364 … to-364]
  const sFrom = addDays(from, -SEASON_DAYS - 14), sTo = addDays(to, -SEASON_DAYS + 14);
  const season = await M.PriceRecord.find({ source: "import", product, by_product: byProduct, record_date: { $gte: sFrom, $lte: sTo }, price_valid: true }, { record_date: 1, price_type: 1, minimum: 1, maximum: 1 }).lean();

  const types = [...new Set(hist.map((r) => r.price_type ?? ""))];
  const index = new Map(); // price_type → (day → target level / today's level)
  const histMids = new Map(); // price_type → (day → mids), for the level of the copied-from day
  for (const t of types) {
    const hm = new Map();
    for (const r of hist) if ((r.price_type ?? "") === t) hm.set(r.record_date, [...(hm.get(r.record_date) ?? []), mid(r)]);
    histMids.set(t, hm);
    const endLevel = levelAt(hm, anchor);

    const sm = new Map();
    for (const r of season) if ((r.price_type ?? "") === t) sm.set(r.record_date, [...(sm.get(r.record_date) ?? []), mid(r)]);
    const seasonDays = [...sm.keys()].filter((d) => d >= addDays(from, -SEASON_DAYS) && d <= addDays(to, -SEASON_DAYS)).length;
    const base = levelAt(sm, addDays(from, -SEASON_DAYS));
    const idx = new Map();
    if (endLevel && base && seasonDays >= Math.min(15, days / 3)) {
      for (let k = 1; k <= days; k++) {
        const d = addDays(T0, k);
        const l = levelAt(sm, addDays(d, -SEASON_DAYS));
        idx.set(d, l ? Math.min(1.7, Math.max(0.6, l / base)) : idx.get(addDays(d, -1)) ?? 1);
      }
      index.set(t, { kind: "season", idx });
    } else {
      // too little of last year's season: a gentle, mean-reverting drift around today's level
      const g = rng(`${product}|${byProduct}|${t}`);
      const meds = [...hm.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([, v]) => median(v));
      const rets = meds.slice(1).map((v, i) => Math.log(v / meds[i])).filter(Number.isFinite);
      const sd = rets.length > 3 ? Math.sqrt(rets.reduce((s, x) => s + x * x, 0) / rets.length) : 0.01;
      const sigma = Math.min(0.012, Math.max(0.002, sd * 0.4));
      let x = 0;
      for (let k = 1; k <= days; k++) {
        x = 0.96 * x + sigma * g.normal();
        idx.set(addDays(T0, k), Math.exp(x));
      }
      index.set(t, { kind: "drift", idx });
    }
    index.get(t).end = endLevel;
  }

  let n = 0;
  for (let k = 1; k <= days; k++) {
    const day = addDays(T0, k);
    const w = Math.ceil(k / 7); // week after the end, 1-based
    const j = k - (7 * w - 6); // day in that week, 0…6
    const pos = (w - 1) % (2 * WEEKS);
    const back = pos < WEEKS ? pos : 2 * WEEKS - 1 - pos; // which week before the end it copies (0 = the last one)
    let src = addDays(anchor, -6 - 7 * back + j);
    for (let tries = 0; thin.has(src) && tries < WEEKS; tries++) src = addDays(src, -7);
    for (const r of histByDay.get(src) ?? []) {
      const t = r.price_type ?? "";
      const ix = index.get(t);
      const srcLevel = levelAt(histMids.get(t), src);
      let f = ix?.end && srcLevel ? (ix.end * ix.idx.get(day)) / srcLevel : 1;
      f = Math.min(2, Math.max(0.5, f));
      const doc = {};
      for (const [key, v] of Object.entries(r)) if (!STRIP.has(key)) doc[key] = v;
      const lo = roundLike(r.minimum * f, r.minimum, r.maximum);
      let hi = r.maximum === r.minimum ? lo : roundLike(r.maximum * f, r.minimum, r.maximum);
      if (hi < lo) hi = lo;
      Object.assign(doc, { record_date: day, minimum: lo, maximum: hi, row_num: 0, source: "sample", created_at: new Date() });
      out.push(marketRecord(doc));
      n++;
    }
  }
  const kinds = [...index.values()].map((x) => x.kind);
  summary.push({ product, byProduct, last, records: n, season: kinds.filter((x) => x === "season").length, drift: kinds.filter((x) => x === "drift").length });
}

const perDay = new Map();
for (const d of out) perDay.set(d.record_date, (perDay.get(d.record_date) ?? 0) + 1);
console.log(`${out.length} sample records for ${summary.filter((s) => s.records).length} by-products`);
console.log([...perDay].sort(([a], [b]) => (a < b ? -1 : 1)).map(([d, c]) => `${d.slice(5)}:${c}`).join(" "));
const drifting = summary.filter((s) => s.drift && !s.season).length;
console.log(`price path: last year's season for ${summary.filter((s) => s.season).length} by-products, gentle drift only for ${drifting}`);

if (dryRun) {
  console.log("dry run: nothing written");
} else {
  const removed = await removeSamples();
  if (removed) console.log(`removed ${removed} earlier sample records`);
  const start = await nextId("price_records", out.length);
  out.forEach((d, i) => (d._id = start + i));
  for (let i = 0; i < out.length; i += 5000) {
    await M.PriceRecord.collection.insertMany(out.slice(i, i + 5000), { ordered: false });
    process.stdout.write(`\rwritten ${Math.min(i + 5000, out.length)} / ${out.length}`);
  }
  console.log();
  await recount(new Set(summary.map((s) => `${s.product}\u0000${s.byProduct}`)));
  console.log(`done: ${await M.PriceRecord.countDocuments({ source: "sample" })} sample records ${from} → ${to}`);
}
await close();
