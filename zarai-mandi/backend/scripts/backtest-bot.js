// How well the approval bot (src/bot.js) tells right rates from wrong ones, on the real price history.
// Real quotes from the last days of the imported data are checked as if a rep had just sent them (each one is
// compared only with what came before it and with the other mandis), then the same quotes with the usual
// mistakes made in them. Reads only; writes nothing.
//
//   node scripts/backtest-bot.js                 # 300 quotes from the last 7 imported days
//   node scripts/backtest-bot.js --n 1000 --days 14
//
// Prints: how many right quotes it approves (and why it held the others), and how many wrong ones it catches,
// per kind of mistake.
import { M, close, connect } from "../src/db.js";
import { checkRate } from "../src/bot.js";
import { botSettings } from "../src/bot.js";

const argv = process.argv.slice(2);
const opt = (k, d) => (argv.includes(k) ? Number(argv[argv.indexOf(k) + 1]) : d);
const N = opt("--n", 300), DAYS = opt("--days", 7);
await connect();
const minConf = (await botSettings()).min_confidence;

const last = (await M.PriceRecord.findOne({ source: "import" }, { record_date: 1 }).sort({ record_date: -1 }).lean()).record_date;
const from = new Date(new Date(`${last}T00:00:00Z`).getTime() - DAYS * 86_400_000).toISOString().slice(0, 10);
const quotes = await M.PriceRecord.aggregate([
  { $match: { source: "import", record_date: { $gte: from, $lt: last }, price_valid: true, station: { $ne: null } } },
  { $sample: { size: N } },
]);
const bps = new Map();
for (const b of await M.ByProduct.find({ product: { $ne: null } }).lean()) {
  const k = `${b.product}\u0000${b.matched_by_product}`;
  if (!bps.has(k)) bps.set(k, b);
}
console.log(`${quotes.length} real quotes from ${from} → ${last}, approving at ≥ ${minConf * 100}% confidence\n`);

const MISTAKES = [
  ["per 100 kg (×2.5)", (x) => x * 2.5],
  ["extra zero (×10)", (x) => x * 10],
  ["missing zero (÷10)", (x) => x / 10],
  ["per kg (÷40)", (x) => x / 40],
  ["per 50 kg bag (×1.25)", (x) => x * 1.25],
  ["+30% typo", (x) => x * 1.3],
  ["−25% typo", (x) => x * 0.75],
];
const approved = (v) => v.decision === "approve" && v.confidence >= minConf;
// products whose price normally moves more than 10% a day (vegetables, fruit): a ±25% typo looks like a normal day there
const volatile = (b) => (b.volatility?.all?.p95 ?? 0) > 0.1;
const res = { right: { n: 0, ok: 0, why: {} }, wrong: Object.fromEntries(MISTAKES.map(([k]) => [k, { n: 0, caught: 0, sn: 0, scaught: 0 }])) };

async function one(q) {
  const b = bps.get(`${q.product}\u0000${q.by_product}`);
  if (!b) return;
  const ctx = { byProduct: b, location: { name: q.station, province: q.province }, priceType: q.price_type ?? "" };
  const rate = { rate_date: q.record_date, price_min: q.minimum, price_max: q.maximum, rate_type: q.price_type, commodity_id: null, location_id: null };
  // the quote itself must not count as its own peer or history: same station is left out of both already
  const v = await checkRate(rate, ctx);
  res.right.n++;
  if (approved(v)) res.right.ok++;
  else {
    const why = v.flags.join("+") || `confidence ${v.confidence}`;
    res.right.why[why] = (res.right.why[why] ?? 0) + 1;
  }
  for (const [k, f] of MISTAKES) {
    const w = await checkRate({ ...rate, price_min: Math.round(f(q.minimum)), price_max: Math.round(f(q.maximum)) }, ctx);
    res.wrong[k].n++;
    if (!approved(w)) res.wrong[k].caught++;
    if (!volatile(b)) {
      res.wrong[k].sn++;
      if (!approved(w)) res.wrong[k].scaught++;
    }
  }
}
let i = 0, done = 0;
await Promise.all(Array.from({ length: 6 }, async () => {
  while (i < quotes.length) {
    await one(quotes[i++]);
    if (++done % 25 === 0) process.stdout.write(`\rchecked ${done} / ${quotes.length}`);
  }
}));
console.log("\n");
const p = (a, b) => (b ? `${((a / b) * 100).toFixed(1)}%` : "–");
console.log(`RIGHT quotes approved automatically: ${res.right.ok} / ${res.right.n} (${p(res.right.ok, res.right.n)})`);
for (const [why, n] of Object.entries(res.right.why).sort((a, b) => b[1] - a[1])) console.log(`   held (${why}): ${n}`);
console.log(`\nWRONG quotes caught (held for ops):        all products        steady products (moves under 10%/day)`);
for (const [k, r] of Object.entries(res.wrong)) console.log(`   ${k.padEnd(24)} ${`${r.caught} / ${r.n} (${p(r.caught, r.n)})`.padEnd(22)} ${r.scaught} / ${r.sn} (${p(r.scaught, r.sn)})`);
const all = Object.values(res.wrong).reduce((s, r) => [s[0] + r.caught, s[1] + r.n], [0, 0]);
console.log(`   ${"all mistakes".padEnd(24)} ${all[0]} / ${all[1]} (${p(all[0], all[1])})`);
await close();
