import { useSyncExternalStore } from "react";

import { MANDI_UPDATES, type MandiUpdateEntry } from "../../shared/data/mandiUpdates";
import { normLoc } from "./format";
import type { MarketRow } from "./types";

/** One mandi update ready to show: the editorial note joined with that day's approved reports. */
export type MandiUpdate = {
  key: string;
  /** Mandi name as in the reports ("Narowal Mandi" or "Narowal"). */
  mandiName: string;
  province: string;
  district: string;
  date: string;
  rateType: string;
  min: number;
  max: number;
  /** Bags that arrived that day (0 = not reported). */
  arrival: number;
  /** Bag size the arrivals are counted in ("60 kg"). */
  arrivalUnit: string;
  moisture: string;
  /** Rupee change of the middle rate against the mandi's previous report (null = no earlier report within a week). */
  change: number | null;
  prevDate: string | null;
  /** Arrivals over the 7 days before this one. */
  week: { arrival: number; days: number } | null;
  topBuyer?: MandiUpdateEntry["topBuyer"];
  outlook?: MandiUpdateEntry["outlook"] & { target: number };
  /** Ops' expected price for next week (Admin Panel). Only the line under the title (version 1) shows these. */
  forecast?: {
    id: number;
    min: number;
    max: number;
    /** Middle of next week's range against the middle of this report. */
    change: number;
    reason: { en: string; ur: string } | null;
    /** Day it was published, Pakistan time. */
    published: string;
    /** Published long ago: may be out of date. */
    old: boolean;
    /** The report it compares with is from the day shown (else an earlier day). */
    reportOnDay: boolean;
  };
};

const DAY_MS = 86_400_000;
const toTime = (iso: string) => Date.parse(`${iso}T00:00:00Z`);

/** The day's figures for one mandi and rate type (several rows = several varieties or crops). */
function sum(rows: MarketRow[]) {
  const priced = rows.filter((r) => r.min > 0 && r.max > 0);
  if (!priced.length) return null;
  return {
    min: Math.min(...priced.map((r) => r.min)),
    max: Math.max(...priced.map((r) => r.max)),
    arrival: rows.reduce((s, r) => s + (r.arrival > 0 ? r.arrival : 0), 0),
  };
}

/** Moisture as one range ("16–23%") when the reports give numbers, else their own words. */
function moistureText(rows: MarketRow[]) {
  const vals = [...new Set(rows.map((r) => (r.moisture || "").trim()).filter(Boolean))];
  const nums = vals.flatMap((v) => (v.match(/\d+(\.\d+)?/g) || []).map(Number));
  if (nums.length) {
    const lo = Math.min(...nums);
    const hi = Math.max(...nums);
    return lo === hi ? `${lo}%` : `${lo}–${hi}%`;
  }
  return vals.join(", ");
}

/**
 * One mandi's figures on one day for one rate type, with the change against its
 * previous report and the week before. null = nothing priced that day.
 */
function buildUpdate(mine: MarketRow[], rateType: string, day: string, key: string): MandiUpdate | null {
  const sameRate = mine.filter((r) => r.rateType === rateType);
  const dayRows = sameRate.filter((r) => r.date === day);
  const now = sum(dayRows);
  if (!now) return null;

  // Previous report from this mandi (same rate type) within a week.
  const t0 = toTime(day);
  const prevDate = [...new Set(sameRate.map((r) => r.date))]
    .filter((d) => d < day && t0 - toTime(d) <= 7 * DAY_MS)
    .sort()
    .pop() ?? null;
  const prev = prevDate ? sum(sameRate.filter((r) => r.date === prevDate)) : null;
  const change = prev ? Math.round((now.min + now.max) / 2 - (prev.min + prev.max) / 2) : null;

  // Last week: the 7 days before this one.
  const weekRows = sameRate.filter((r) => r.date < day && t0 - toTime(r.date) <= 7 * DAY_MS);
  const weekArrival = weekRows.reduce((s, r) => s + (r.arrival > 0 ? r.arrival : 0), 0);
  const week = weekArrival > 0 ? { arrival: weekArrival, days: new Set(weekRows.map((r) => r.date)).size } : null;

  const first = dayRows[0];
  return {
    key,
    mandiName: first.mandiName,
    province: first.province,
    district: first.district,
    date: day,
    rateType,
    min: now.min,
    max: now.max,
    arrival: now.arrival,
    arrivalUnit: (first.arrivalUnit || "").trim(),
    moisture: moistureText(dayRows),
    change,
    prevDate,
    week,
  };
}

/**
 * Updates for this by-product on this day: one per mandi that has a published
 * note and an approved report that day. Mandis without a report are left out
 * rather than shown with empty numbers.
 */
export function resolveMandiUpdates(rows: MarketRow[], byproduct: string, day: string): MandiUpdate[] {
  const entries = MANDI_UPDATES.filter((u) => u.byproduct.toLowerCase() === byproduct.toLowerCase());
  if (!entries.length || !day) return [];
  const out: MandiUpdate[] = [];
  for (const u of entries) {
    const key = normLoc(u.mandi);
    const mine = rows.filter((r) => normLoc(r.mandiName) === key);
    const today = mine.filter((r) => r.date === day);
    if (!today.length) continue;
    if (u.onlyRateType && !today.some((r) => r.rateType === u.rateType)) continue;
    const rateType = u.rateType && today.some((r) => r.rateType === u.rateType) ? u.rateType : today[0].rateType;
    const base = buildUpdate(mine, rateType, day, `${key}|${day}`);
    if (!base) continue;
    out.push({
      ...base,
      topBuyer: u.topBuyer,
      outlook: u.outlook ? { ...u.outlook, target: base.max + u.outlook.change } : undefined,
    });
  }
  return out;
}

// ─── Ops' next-week outlook (Admin Panel → Mandi outlook, GET /outlooks) ─────

/** What GET /outlooks returns: the newest outlook per mandi for one by-product. */
export type Outlook = {
  id: number;
  by_product: string;
  mandi: string;
  price_min: number;
  price_max: number;
  rate_type: string | null;
  reason: string | null;
  reason_ur: string | null;
  top_buyer: string | null;
  top_buyer_ur: string | null;
  created_at: string;
};

/** Same key the backend matches names with: "Narowal Mandi" → "narowal". */
export const outlookKey = (s?: string | null) =>
  String(s ?? "")
    .toLowerCase()
    .replace(/\bmandi\b/g, "")
    .replace(/[^a-z0-9]/g, "");

/** A calendar day in Pakistan time ("2026-12-10"). */
export const pkDay = (iso: string | number | Date) => new Date(new Date(iso).getTime() + 5 * 3_600_000).toISOString().slice(0, 10);

/** Older than this, the sheet says the outlook may be out of date. */
const OUTLOOK_OLD_DAYS = 10;

/**
 * One update per mandi Ops published an outlook for, on that mandi's most recent
 * report (an outlook is about the coming week, so it is compared with the rate
 * now, whatever day the screen shows). A mandi without a report on the day shown
 * still gets its card, with the report's own date.
 */
export function resolveOutlookUpdates(rows: MarketRow[], outlooks: Outlook[], day: string): MandiUpdate[] {
  if (!outlooks.length) return [];
  const now = Date.now();
  const out: MandiUpdate[] = [];
  for (const o of outlooks) {
    const published = pkDay(o.created_at);
    const key = outlookKey(o.mandi);
    const mine = rows.filter((r) => outlookKey(r.mandiName) === key && r.min > 0 && r.max > 0);
    if (!mine.length) continue;
    const typed = o.rate_type ? mine.filter((r) => r.rateType === o.rate_type) : [];
    const pool = typed.length ? typed : mine;
    const reportDay = pool.reduce((d, r) => (r.date > d ? r.date : d), "");
    const rateType = pool.find((r) => r.date === reportDay)!.rateType;
    const base = buildUpdate(mine, rateType, reportDay, `${normLoc(pool[0].mandiName)}|${reportDay}|o${o.id}`);
    if (!base) continue;
    const mid = (o.price_min + o.price_max) / 2;
    out.push({
      ...base,
      topBuyer: o.top_buyer ? { en: o.top_buyer, ur: o.top_buyer_ur || o.top_buyer } : undefined,
      forecast: {
        id: o.id,
        min: o.price_min,
        max: o.price_max,
        change: Math.round(mid - (base.min + base.max) / 2),
        reason: o.reason ? { en: o.reason, ur: o.reason_ur || o.reason } : null,
        published,
        old: now - Date.parse(o.created_at) > OUTLOOK_OLD_DAYS * DAY_MS,
        reportOnDay: reportDay === day,
      },
    });
  }
  // Newest outlook first.
  return out.sort((a, b) => b.forecast!.id - a.forecast!.id);
}

// Which updates this phone has opened, so the header can mark new ones.
const SEEN_KEY = "zm.mandiUpdates.seen";
const seenKey = (byproduct: string, u: MandiUpdate) => `${byproduct.toLowerCase()}|${u.key}`;

function readSeen(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(SEEN_KEY) || "[]") as string[]);
  } catch {
    return new Set();
  }
}

export function isUpdateSeen(byproduct: string, u: MandiUpdate) {
  return readSeen().has(seenKey(byproduct, u));
}

export function markUpdateSeen(byproduct: string, u: MandiUpdate) {
  markUpdatesSeen(byproduct, [u]);
}

/** Marks several updates read at once; everything showing read state re-renders. */
export function markUpdatesSeen(byproduct: string, list: MandiUpdate[]) {
  try {
    const seen = readSeen();
    const before = seen.size;
    for (const u of list) seen.add(seenKey(byproduct, u));
    if (seen.size === before) return;
    localStorage.setItem(SEEN_KEY, JSON.stringify([...seen].slice(-300)));
  } catch {
    /* private mode: nothing to remember */
  }
  seenVersion++;
  seenListeners.forEach((l) => l());
}

// One read/unread state for every place that shows updates (title line, floating
// pill, Updates tab, mandi sheet): marking an update read anywhere updates them all.
let seenVersion = 0;
const seenListeners = new Set<() => void>();
const subscribeSeen = (l: () => void) => {
  seenListeners.add(l);
  return () => {
    seenListeners.delete(l);
  };
};

/** Re-renders the caller whenever an update is marked read. */
export function useSeenVersion() {
  return useSyncExternalStore(subscribeSeen, () => seenVersion);
}
