import { useSyncExternalStore } from "react";
import type { PriceUnit } from "./data/fertilizer";

/**
 * The weight the customer wants prices shown in. Rates are stored per the
 * product's own unit (crops per 40 kg, fertilizer per 50 kg bag); the screens
 * convert for display only: price per kg x the chosen kg.
 * "std" keeps the product's own unit.
 */
export type PriceUnitChoice = "std" | "kg" | "40kg" | "100kg" | "tonne";

const KEY = "zm_price_unit";
const CHOICES: PriceUnitChoice[] = ["std", "kg", "40kg", "100kg", "tonne"];

const UNITS: Record<Exclude<PriceUnitChoice, "std">, PriceUnit> = {
  kg: { kg: 1, en: "per kg", ur: "فی کلو", spokenEn: "per kilo", spokenUr: "فی کلو" },
  "40kg": { kg: 40, en: "per 40 kg", ur: "فی 40 کلو", spokenEn: "per 40 kilo", spokenUr: "فی چالیس کلو" },
  "100kg": { kg: 100, en: "per 100 kg", ur: "فی 100 کلو", spokenEn: "per 100 kilo", spokenUr: "فی سو کلو" },
  tonne: { kg: 1000, en: "per tonne", ur: "فی ٹن", spokenEn: "per tonne", spokenUr: "فی ٹن" },
};

const listeners = new Set<() => void>();

function read(): PriceUnitChoice {
  try {
    const v = localStorage.getItem(KEY) as PriceUnitChoice | null;
    return v && CHOICES.includes(v) ? v : "std";
  } catch {
    return "std";
  }
}

export function setPriceUnitChoice(c: PriceUnitChoice) {
  try {
    if (c === "std") localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, c);
  } catch { /* private mode: keep it for this session only */ }
  cached = c;
  listeners.forEach((l) => l());
}

let cached: PriceUnitChoice | null = null;
const snapshot = () => (cached ??= read());

/** The customer's chosen price unit; re-renders when it changes anywhere. */
export function usePriceUnitChoice(): PriceUnitChoice {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    snapshot,
    () => "std" as PriceUnitChoice,
  );
}

/** The unit prices are shown in, for a product whose own unit is `base`. */
export function displayUnit(base: PriceUnit, choice: PriceUnitChoice): PriceUnit {
  if (choice === "std") return base;
  return UNITS[choice];
}

/** Options to offer for a product: its own unit first, then the others that differ from it. */
export function unitOptions(base: PriceUnit): { choice: PriceUnitChoice; unit: PriceUnit }[] {
  const out: { choice: PriceUnitChoice; unit: PriceUnit }[] = [{ choice: "std", unit: base }];
  for (const c of ["kg", "40kg", "100kg", "tonne"] as const) {
    if (UNITS[c].kg !== base.kg) out.push({ choice: c, unit: UNITS[c] });
  }
  return out;
}

/** Rupees, or US dollars for reference (mandis trade in rupees). */
export type PriceCurrency = "PKR" | "USD";
const CUR_KEY = "zm_price_currency";
const curListeners = new Set<() => void>();
let curCached: PriceCurrency | null = null;
const readCur = (): PriceCurrency => {
  try {
    return localStorage.getItem(CUR_KEY) === "USD" ? "USD" : "PKR";
  } catch {
    return "PKR";
  }
};

export function setPriceCurrency(c: PriceCurrency) {
  try {
    if (c === "PKR") localStorage.removeItem(CUR_KEY);
    else localStorage.setItem(CUR_KEY, c);
  } catch { /* private mode: this session only */ }
  curCached = c;
  curListeners.forEach((l) => l());
}

export function usePriceCurrency(): PriceCurrency {
  return useSyncExternalStore(
    (l) => {
      curListeners.add(l);
      return () => curListeners.delete(l);
    },
    () => (curCached ??= readCur()),
    () => "PKR" as PriceCurrency,
  );
}
