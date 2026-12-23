// US dollar to Pakistani rupee, one rate per day, so the customer app can show rates in dollars.
// Mandis trade in rupees: dollar prices are for reference only.
// Source: the free, keyless currency-api (daily files, history from March 2024), with open.er-api.com
// as a fallback for today's rate. Rows are kept in fx_rates, so each day is fetched once.
import { M } from "./db.js";
import { today } from "./http.js";

const DAY_MS = 86_400_000;
const MAX_DAYS = 400;
const offline = () => process.env.NODE_ENV === "test"; // npm test touches nothing outside
const ok = (r) => Number.isFinite(r) && r > 50 && r < 2000; // a sane PKR per USD

async function getJson(url, ms = 6000) {
  const res = await fetch(url, { signal: AbortSignal.timeout(ms), headers: { accept: "application/json" } });
  if (!res.ok) throw new Error(`${res.status}`);
  return res.json();
}

/** One day's file ("latest" or "YYYY-MM-DD") from currency-api, trying its two hosts. */
async function currencyApi(tag) {
  const urls = [
    `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@${tag}/v1/currencies/usd.min.json`,
    `https://${tag}.currency-api.pages.dev/v1/currencies/usd.min.json`,
  ];
  for (const url of urls) {
    try {
      const j = await getJson(url);
      const rate = Number(j?.usd?.pkr);
      if (ok(rate) && typeof j.date === "string") return { date: j.date, rate, source: "currency-api" };
    } catch { /* try the next host */ }
  }
  return null;
}

async function erApi() {
  try {
    const j = await getJson("https://open.er-api.com/v6/latest/USD");
    const rate = Number(j?.rates?.PKR);
    if (!ok(rate) || !j.time_last_update_unix) return null;
    const date = new Date(j.time_last_update_unix * 1000 + 5 * 3_600_000).toISOString().slice(0, 10);
    return { date, rate, source: "open.er-api" };
  } catch {
    return null;
  }
}

const save = (r) =>
  M.FxRate.updateOne({ _id: r.date }, { $set: { usd_pkr: r.rate, source: r.source, fetched_at: new Date() } }, { upsert: true });

let lastTry = 0;
/** Fetches today's rate unless it is stored already (at most once an hour per server). */
export async function refreshFx({ force = false } = {}) {
  if (offline()) return;
  const t = today();
  if (!force && (await M.FxRate.exists({ _id: t }))) return;
  if (!force && Date.now() - lastTry < 3_600_000) return;
  lastTry = Date.now();
  const r = (await currencyApi("latest")) || (await erApi());
  if (r) await save(r);
}

/** Fills missing days of the last `days`, a few at a time, until `budgetMs` runs out. */
export async function backfillFx(days, budgetMs) {
  if (offline()) return;
  const end = Date.now() + budgetMs;
  const t = today();
  const from = new Date(Date.parse(t) - (days - 1) * DAY_MS).toISOString().slice(0, 10);
  const have = new Set((await M.FxRate.find({ _id: { $gte: from, $lte: t } }, { _id: 1 }).lean()).map((d) => d._id));
  const missing = [];
  for (let k = 1; k < days; k++) {
    const d = new Date(Date.parse(t) - k * DAY_MS).toISOString().slice(0, 10);
    if (!have.has(d) && d >= "2024-03-02") missing.push(d);
  }
  while (missing.length && Date.now() < end) {
    const batch = missing.splice(0, 10);
    const got = await Promise.all(batch.map((d) => currencyApi(d)));
    for (const r of got) if (r) await save(r);
  }
}

/** The stored rates of the last `days` days, oldest first, and the newest one. */
export const FX_MAX_DAYS = MAX_DAYS;
export async function fxRates(days) {
  const n = Math.min(Math.max(Number(days) || 30, 1), MAX_DAYS);
  await refreshFx().catch(() => {});
  // The daily job fills the year; a request only tops up a few missing days.
  await backfillFx(n, 1200).catch(() => {});
  const from = new Date(Date.parse(today()) - (n - 1) * DAY_MS).toISOString().slice(0, 10);
  const rows = await M.FxRate.find({ _id: { $gte: from } }).sort({ _id: 1 }).lean();
  const latest = rows.at(-1) ?? (await M.FxRate.findOne({}).sort({ _id: -1 }).lean());
  return {
    base: "USD",
    quote: "PKR",
    latest: latest ? { date: latest._id, rate: latest.usd_pkr, source: latest.source } : null,
    rates: rows.map((r) => ({ date: r._id, rate: r.usd_pkr })),
  };
}
