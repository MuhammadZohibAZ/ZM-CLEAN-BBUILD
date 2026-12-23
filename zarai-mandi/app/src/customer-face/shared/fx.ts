import { useEffect, useSyncExternalStore } from "react";
import { api } from "../../lib/backend";

/**
 * The US dollar rate (rupees per dollar) for showing market rates in dollars.
 * From the backend's GET /fx (one stored rate per day); when the backend doesn't
 * answer, today's rate straight from the same free source. Kept on the phone so
 * dollars show at once on the next open, and offline.
 */
export type FxDay = { date: string; rate: number };
export type FxState = { latest: (FxDay & { source: string }) | null; rates: FxDay[]; fetchedAt: number };

const KEY = "zm_fx_v1";
const FRESH_MS = 6 * 3_600_000;
const ok = (r: unknown): r is number => typeof r === "number" && Number.isFinite(r) && r > 50 && r < 2000;

let state: FxState = read();
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

function read(): FxState {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || "null");
    if (s && Array.isArray(s.rates)) return s;
  } catch { /* nothing saved yet */ }
  return { latest: null, rates: [], fetchedAt: 0 };
}

function put(next: FxState) {
  state = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch { /* storage full or private window */ }
  listeners.forEach((l) => l());
}

async function fromBackend(): Promise<FxState | null> {
  try {
    const r = await api<{ latest: (FxDay & { source: string }) | null; rates: FxDay[] }>("GET", "/fx?days=400");
    if (!r || !r.latest || !ok(r.latest.rate)) return null;
    return { latest: r.latest, rates: r.rates.filter((d) => ok(d.rate)), fetchedAt: Date.now() };
  } catch {
    return null;
  }
}

async function fromSource(): Promise<FxState | null> {
  for (const url of [
    "https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.min.json",
    "https://latest.currency-api.pages.dev/v1/currencies/usd.min.json",
  ]) {
    try {
      const j = await (await fetch(url)).json();
      const rate = j?.usd?.pkr;
      if (ok(rate) && typeof j.date === "string") {
        const day = { date: j.date as string, rate };
        // keep the days already saved; add or replace today's
        const rates = [...state.rates.filter((d) => d.date !== day.date), day].sort((a, b) => a.date.localeCompare(b.date));
        return { latest: { ...day, source: "currency-api" }, rates, fetchedAt: Date.now() };
      }
    } catch { /* try the next host */ }
  }
  return null;
}

/** Loads the rate unless the saved one is fresh. Safe to call often. */
export function loadFx(force = false) {
  if (!force && state.latest && Date.now() - state.fetchedAt < FRESH_MS) return Promise.resolve();
  loading ??= (async () => {
    const next = (await fromBackend()) ?? (await fromSource());
    if (next) put(next);
  })().finally(() => {
    loading = null;
  });
  return loading;
}

/** The dollar rate, loading it when `need` is true (only when dollars are chosen). */
export function useFx(need: boolean): FxState {
  useEffect(() => {
    if (need) loadFx();
  }, [need]);
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
    () => state,
  );
}

/** The rate for a day: that day's, else the closest earlier one, else the newest. */
export function fxOn(fx: FxState, iso?: string | null): FxDay | null {
  if (!fx.latest) return null;
  if (!iso || iso >= fx.latest.date) return fx.latest;
  let pick: FxDay | null = null;
  for (const d of fx.rates) {
    if (d.date <= iso) pick = d;
    else break;
  }
  return pick ?? fx.rates[0] ?? fx.latest;
}

/** Days between the rate used and today: over 3 means the rate may be old. */
export function fxAgeDays(day: FxDay) {
  const t = new Date(Date.now() + 5 * 3_600_000).toISOString().slice(0, 10);
  return Math.round((Date.parse(t) - Date.parse(day.date)) / 86_400_000);
}
