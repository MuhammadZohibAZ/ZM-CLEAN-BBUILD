import { REAL_DATES_TIMELINE } from "../../../data/realCommodityData";
import { fetchDatasetRange } from "../../../lib/api";

// The days the market data covers: every calendar day from the first to the
// last report in the API's database (a year of prices). Loaded once before the
// app renders (main.tsx); until then, or if the API can't be reached, it is the
// bundled one-month window. Charts, the date pill and "latest" all use it.

export const DATASET_DATES: string[] = [...REAL_DATES_TIMELINE];

export const firstDatasetDate = () => DATASET_DATES[0];
export const latestDatasetDate = () => DATASET_DATES[DATASET_DATES.length - 1];

/** The latest report day as a local Date (the app's "today"). */
export function latestDatasetDay(): Date {
  const [y, m, d] = latestDatasetDate().split("-").map(Number);
  return new Date(y, m - 1, d);
}

function calendarDays(first: string, last: string): string[] {
  const days: string[] = [];
  const cur = new Date(`${first}T00:00:00Z`);
  const end = new Date(`${last}T00:00:00Z`);
  while (cur <= end) {
    days.push(cur.toISOString().slice(0, 10));
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return days;
}

type DateRange = { first: string; last: string };
const RANGE_KEY = "zm.datasetRange";
const isDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v);

function readRange(): DateRange | null {
  try {
    const r = JSON.parse(localStorage.getItem(RANGE_KEY) || "null");
    return r && isDay(r.first) && isDay(r.last) ? r : null;
  } catch {
    return null;
  }
}
function applyRange(r: DateRange) {
  const days = calendarDays(r.first.slice(0, 10), r.last.slice(0, 10));
  if (days.length) DATASET_DATES.splice(0, DATASET_DATES.length, ...days);
}

/**
 * Fills DATASET_DATES from the API. When the server is slow to wake, the dates of the last visit are used; on a
 * first visit there are none, so it waits longer (the bundled window is months old: the whole app would open on it).
 */
export async function loadDatasetDates(): Promise<void> {
  const kept = readRange();
  if (kept) applyRange(kept);
  const asked = fetchDatasetRange().then((r) => {
    if (!isDay(r?.first) || !isDay(r?.last)) return null;
    const range = { first: r.first, last: r.last };
    try {
      localStorage.setItem(RANGE_KEY, JSON.stringify(range)); // also when it comes late: right on the next visit
    } catch {
      /* private mode */
    }
    return range;
  });
  asked.catch(() => {});
  try {
    const range = await Promise.race([asked, new Promise<null>((ok) => setTimeout(() => ok(null), kept ? 4000 : 20000))]);
    if (range) applyRange(range);
  } catch {
    // API unreachable: the last visit's dates, or the bundled window.
  }
}
