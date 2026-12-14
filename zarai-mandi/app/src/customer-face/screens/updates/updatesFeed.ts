// Data for the Updates page: ghalla mandi updates as articles, for any by-product and any period.
//
// Per by-product: the reports from three weeks before the period's first day (GET /api/by-products/:id/records,
// newest first, so a big by-product like Wheat doesn't need its whole year), Ops' outlooks (GET /outlooks), and
// for each report day in the period the same updates the rates screen's Version 1 shows that day
// (composeDayUpdates), written as articles (bulletinsFromUpdates). Ops' own bulletins (GET /bulletins) join them.
// Results are kept for the session, so coming back, or a shorter period, is instant.
import { useEffect, useMemo, useState } from "react";

import { fetchByProducts, fetchRecords } from "../../../lib/api";
import { api as backendApi } from "../../../lib/backend";
import { byproductsForSelection, mainByproductRank } from "../../shared/data/byproductCards";
import { getDivisionForProduct, getVerticalForProduct } from "../../shared/data/catalog";
import { latestDatasetDate } from "../../shared/data/datasetDates";
import { normLoc } from "../product-rates/format";
import { bulletinsFromUpdates, type Bulletin } from "../product-rates/mandiNews";
import { composeDayUpdates, outlookKey, type Outlook } from "../product-rates/mandiUpdates";
import type { MarketRow } from "../product-rates/types";
import { toRow } from "../product-rates/useMarketData";

export type FeedItem = { vertical: string; product: string; byproduct: string };

/** The ghalla products the page offers, each with the by-product "All" shows for it. */
export const GHALLA: { product: string; main: string }[] = [
  { product: "Wheat", main: "Wheat" },
  { product: "Paddy", main: "Paddy 1509" },
  { product: "Rice", main: "1121 Basmati-1" },
  { product: "Maize", main: "Maize - Grade A" },
  { product: "Cotton", main: "Phutti Grade A" },
  { product: "Sesame", main: "Sesame - Grade A" },
  { product: "Mustard", main: "Sarson Seed" },
  { product: "Millet", main: "Millet - Grade A" },
];

export const feedItem = (product: string, byproduct: string): FeedItem => ({ vertical: getVerticalForProduct(product), product, byproduct });

/** One key per by-product, for a feed item ("byproduct") or an article ("by_product"). */
export const feedKey = (x: { byproduct: string } | { by_product: string }) => outlookKey("byproduct" in x ? x.byproduct : x.by_product);

// ─── Periods ──────────────────────────────────────────────────────────────────

export type Period = { kind: "1d" | "1w" | "1m" | "joined" | "custom"; start: string; end: string };

const DAY_MS = 86_400_000;
export const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);

/** A preset, counted back from the newest report day, never before the day the customer joined. */
export function presetPeriod(kind: "1d" | "1w" | "1m" | "joined", floor: string | null): Period {
  const end = latestDatasetDate();
  // Joined after the newest report: nothing would be left, so the period counts back from that report instead
  // (the list showed for a moment, then emptied once the account's join day came in).
  if (floor && floor > end) floor = null;
  const back = kind === "1d" ? 0 : kind === "1w" ? 6 : kind === "1m" ? 29 : Infinity;
  let start = back === Infinity ? floor ?? addDays(end, -29) : addDays(end, -back);
  if (floor && start < floor) start = floor;
  if (start > end) start = end;
  return { kind, start, end };
}

// ─── By-products of a product ────────────────────────────────────────────────

const bpCache = new Map<string, Promise<string[]>>();

/** A product's by-products that have reports, main ones first (as the rates screen's switcher orders them). */
export function productByproducts(product: string): Promise<string[]> {
  let p = bpCache.get(product);
  if (!p) {
    const vertical = getVerticalForProduct(product);
    p = fetchByProducts(getDivisionForProduct(vertical, product)).then((catalog) => {
      const names = byproductsForSelection(catalog, { vertical, product }, false);
      const row = new Map(catalog.map((c) => [c.by_product.toLowerCase(), c]));
      return names
        .filter((n) => row.get(n.toLowerCase())?.has_data)
        .map((n, i) => ({ n, i, rank: mainByproductRank(product, n), count: row.get(n.toLowerCase())?.record_count ?? 0 }))
        .sort((a, b) => a.rank - b.rank || b.count - a.count || a.i - b.i)
        .map((x) => x.n);
    });
    p.catch(() => bpCache.delete(product));
    bpCache.set(product, p);
  }
  return p;
}

// ─── One by-product's updates ────────────────────────────────────────────────

/** The rate type and attributes the updates were worked out for: also what "See rates" opens with. */
export type FeedFilters = { rateType: string; attrs: Partial<Record<AttrKey, string>> };
type AttrKey = "variety" | "newOld" | "color" | "spec" | "quality" | "origin";
const ATTRS: AttrKey[] = ["variety", "newOld", "color", "spec", "quality", "origin"];

export type FeedResult = {
  item: FeedItem;
  /** Every update from `from` on, newest day first. */
  updates: Bulletin[];
  filters: FeedFilters | null;
  /** The newest report day. */
  latest: string;
  /** One report per mandi (the location filter lists these places). */
  places: MarketRow[];
};

const PAGE = 200;
const LOOKBACK = 21; // days: an estimate reads the three weeks before its day
const MAX_PAGES = 60;

/** Newest reports first, until `cutoff`. */
async function rowsSince(id: number, division: string, cutoff: string): Promise<MarketRow[]> {
  const first = await fetchRecords(id, {}, 1, PAGE);
  const rows = first.rows.map((r) => toRow(r, division));
  const pages = Math.min(MAX_PAGES, Math.ceil(first.total / PAGE));
  let page = 2;
  while (rows.length && page <= pages && rows[rows.length - 1].date >= cutoff) {
    const batch = await Promise.all(
      Array.from({ length: Math.min(6, pages - page + 1) }, (_, k) => fetchRecords(id, {}, page + k, PAGE).catch(() => ({ rows: [] }))),
    );
    for (const b of batch) rows.push(...b.rows.map((r) => toRow(r, division)));
    page += batch.length;
  }
  return rows.filter((r) => r.date >= cutoff);
}

/** The rate type most reported lately, and any attribute one value dominates (so a mandi's range isn't mixed). */
function pickFilters(rows: MarketRow[]): FeedFilters | null {
  if (!rows.length) return null;
  const newest = rows.reduce((d, r) => (r.date > d ? r.date : d), "");
  const lately = rows.filter((r) => r.date >= addDays(newest, -3));
  const count = (xs: string[]) => {
    const m = new Map<string, number>();
    for (const x of xs) m.set(x, (m.get(x) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  };
  const rateType = count(lately.map((r) => r.rateType))[0]?.[0];
  if (!rateType) return null;
  const typed = rows.filter((r) => r.rateType === rateType);
  const attrs: FeedFilters["attrs"] = {};
  for (const k of ATTRS) {
    const vals = typed.map((r) => (r[k] || "").toString().trim()).filter(Boolean);
    const top = count(vals);
    if (top.length > 1 && top[0][1] >= vals.length * 0.6) attrs[k] = top[0][0];
  }
  return { rateType, attrs };
}

const keep = (r: MarketRow, f: FeedFilters) =>
  r.rateType === f.rateType && ATTRS.every((k) => !f.attrs[k] || (r[k] || "").toString().trim().toLowerCase() === f.attrs[k]!.toLowerCase());

const cache = new Map<string, { from: string; p: Promise<FeedResult> }>();

/** One by-product's updates from `from` on (a period's first day), Ops' bulletins on it included. */
export function loadFeed(x: FeedItem, ops: Bulletin[], from: string): Promise<FeedResult> {
  const k = feedKey(x);
  const hit = cache.get(k);
  // Already worked out from that day or earlier: the same list, cut to the period.
  if (hit && hit.from <= from) return hit.p.then((r) => ({ ...r, updates: r.updates.filter((b) => b.date >= from) }));
  const p = build(x, ops, from);
  cache.set(k, { from, p });
  p.catch(() => cache.get(k)?.p === p && cache.delete(k)); // try again next time
  return p;
}

async function build(x: FeedItem, ops: Bulletin[], from: string): Promise<FeedResult> {
  const mine = ops.filter((b) => feedKey(b) === feedKey(x) && b.date >= from);
  const division = getDivisionForProduct(x.vertical, x.product);
  const catalog = await fetchByProducts(division);
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
  const entry = catalog.find((c) => norm(c.by_product) === norm(x.byproduct));
  const empty: FeedResult = { item: x, updates: mine, filters: null, latest: "", places: [] };
  if (!entry || !entry.has_data) return empty;

  const [rows, outlooks] = await Promise.all([
    rowsSince(entry.id, division, addDays(from, -LOOKBACK)),
    backendApi<Outlook[]>("GET", `/outlooks?by_product=${encodeURIComponent(x.byproduct)}`).then((o) => (Array.isArray(o) ? o : []), () => []),
  ]);
  const filters = pickFilters(rows);
  if (!filters) return empty;
  const kept = rows.filter((r) => keep(r, filters));
  const latest = kept.reduce((d, r) => (r.date > d ? r.date : d), "");
  const days = [...new Set(kept.map((r) => r.date))].filter((d) => d >= from).sort().reverse();

  // Each report day's updates, newest day first. An estimate rests on the mandi's last report (up to 3 days
  // back), so the same report can come up on two days: it is listed once, on the first.
  const seen = new Set<string>();
  const written: Bulletin[] = [];
  for (const day of days) {
    const list = composeDayUpdates({
      rows, kept, byproduct: x.byproduct, day,
      // Ops' outlook is about the coming week: only with the newest day.
      outlooks: day === latest ? outlooks : [],
      fertilizer: division === "Fertilizer", max: 4,
    }).filter((u) => {
      const k = `${normLoc(u.mandiName)}|${u.date}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    written.push(...bulletinsFromUpdates(list, x.byproduct));
  }
  // Ops' bulletin on a mandi and day stands in for the one the app wrote.
  const covered = new Set(mine.map((b) => `${normLoc(b.mandi)}|${b.date}`));
  const updates = [...mine, ...written.filter((b) => !covered.has(`${normLoc(b.mandi)}|${b.date}`))].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));

  const places = new Map<string, MarketRow>();
  for (const r of rows) if (!places.has(normLoc(r.mandiName))) places.set(normLoc(r.mandiName), r);
  return { item: x, updates, filters, latest, places: [...places.values()] };
}

/** Ops' bulletins on every by-product, newest first. */
export function loadOpsBulletins(): Promise<Bulletin[]> {
  return backendApi<Bulletin[]>("GET", "/bulletins?limit=50").then((x) => (Array.isArray(x) ? x : []), () => []);
}

/** Every list together, newest day first; within a day, in the order of the lists. Each item gets its own id. */
export function mergeFeeds(lists: Bulletin[][]): Bulletin[] {
  const seen = new Set<string>();
  const out: { b: Bulletin; i: number }[] = [];
  lists.forEach((l, i) =>
    l.forEach((b) => {
      const k = `${feedKey(b)}|${normLoc(b.mandi)}|${b.date}`;
      if (seen.has(k)) return;
      seen.add(k);
      out.push({ b, i });
    }),
  );
  // Updates the app wrote are numbered -1, -2, … per by-product: renumber so every item has its own id.
  return out
    .sort((a, b) => (a.b.date === b.b.date ? a.i - b.i : a.b.date < b.b.date ? 1 : -1))
    .map((x, n) => (x.b.auto ? { ...x.b, id: -(n + 1) } : x.b));
}

// ─── Read state, for the rings round the product circles ─────────────────────

const SEEN_KEY = "zm.updates.seenDay";
function readSeen(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(SEEN_KEY) || "{}");
  } catch {
    return {};
  }
}
/** The newest update day the reader has looked at for this product. */
export const seenDay = (product: string) => readSeen()[product] ?? "";
export function markProductSeen(product: string, day: string) {
  if (!day) return;
  const all = readSeen();
  if ((all[product] ?? "") >= day) return;
  all[product] = day;
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify(all));
  } catch {
    /* private mode: rings just stay */
  }
}

// ─── Every product's market updates together (the Updates page and Home's box) ───

/** The by-products the news lists: where the reader came from, each ghalla product's main one, their favourites. */
export function marketFeedItems(favourites: { vertical?: string; product: string; byproduct: string }[] = [], focus?: FeedItem): FeedItem[] {
  const out: FeedItem[] = [];
  const add = (x: FeedItem) => !out.some((y) => feedKey(y) === feedKey(x)) && out.push(x);
  if (focus) add(focus);
  GHALLA.forEach((g) => add(feedItem(g.product, g.main)));
  favourites.filter((x) => getDivisionForProduct(x.vertical, x.product) !== "Fertilizer").forEach((x) => add(feedItem(x.product, x.byproduct)));
  return out;
}

export type MarketUpdates = {
  /** Newest day first. */
  list: Bulletin[];
  /** Some by-products are still loading (the list fills in as each arrives). */
  loading: boolean;
  /** Nothing came, and a load failed. */
  failed: boolean;
  /** The rate type and attributes an update was worked out for ("See rates" opens with them). */
  filtersOf: (b: Bulletin) => { item: FeedItem; filters: FeedFilters | null } | null;
};

/**
 * The last 7 days of market updates on every by-product of `items` (never from before `floor`, the day the
 * customer joined), Ops' bulletins among them. `seed`: what a rates screen showed, first for its by-product.
 */
export function useMarketUpdates(items: FeedItem[], floor: string | null, seed?: { item: FeedItem; list: Bulletin[] }): MarketUpdates {
  const period = presetPeriod("1w", floor);
  const [ops, setOps] = useState<Bulletin[] | null>(null);
  const [got, setGot] = useState<Record<string, FeedResult | "loading" | "error">>({});
  const sig = items.map(feedKey).join(",");
  useEffect(() => {
    let live = true;
    loadOpsBulletins().then((x) => live && setOps(x));
    return () => {
      live = false;
    };
  }, []);
  // The reports don't wait for Ops' bulletins (the backend can take a while to wake): those join the list when
  // they come, and stand in for the update the app wrote on the same mandi and day (mergeFeeds keeps the first).
  useEffect(() => {
    let live = true;
    for (const x of items) {
      const k = `${feedKey(x)}|${period.start}`;
      setGot((s) => (s[k] ? s : { ...s, [k]: "loading" }));
      loadFeed(x, [], period.start).then(
        (r) => live && setGot((s) => ({ ...s, [k]: r })),
        () => live && setGot((s) => ({ ...s, [k]: "error" })),
      );
    }
    return () => {
      live = false;
    };
  }, [sig, period.start]); // eslint-disable-line react-hooks/exhaustive-deps

  return useMemo(() => {
    const slot = (x: FeedItem) => got[`${feedKey(x)}|${period.start}`];
    const result = (x: FeedItem) => {
      const s = slot(x);
      return s && s !== "loading" && s !== "error" ? s : null;
    };
    const lists = items.map((x) => {
      const mine = result(x)?.updates ?? [];
      return seed && feedKey(seed.item) === feedKey(x) ? [...seed.list, ...mine] : mine;
    });
    const list = mergeFeeds([ops ?? [], ...lists]).filter((b) => b.date >= period.start && b.date <= period.end);
    const loading = !ops || items.some((x) => !slot(x) || slot(x) === "loading");
    const failed = !loading && !list.length && items.some((x) => slot(x) === "error");
    const filtersOf = (b: Bulletin) => {
      const x = items.find((y) => feedKey(y) === feedKey(b));
      return x ? { item: x, filters: result(x)?.filters ?? null } : null;
    };
    return { list, loading, failed, filtersOf };
  }, [got, ops, sig, seed, period.start, period.end]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** The `n` newest updates, one per by-product where it can (Home's box). */
export function latestUpdates(list: Bulletin[], n: number): Bulletin[] {
  const out: Bulletin[] = [];
  for (const b of list) if (out.length < n && !out.some((x) => feedKey(x) === feedKey(b))) out.push(b);
  for (const b of list) if (out.length < n && !out.includes(b)) out.push(b);
  return out;
}
