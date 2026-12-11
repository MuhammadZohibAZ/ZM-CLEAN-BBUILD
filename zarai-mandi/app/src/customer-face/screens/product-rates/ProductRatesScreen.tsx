import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import ExpandableMandiMapCard from "../../../components/ExpandableMandiMapCard";
import type { MapByProductRecord } from "../../../components/ZaraiMandiMap";
import { getDeclaredMoistureBand, getProductSpecialAttrType } from "../../shared/data/byproductStats";
import { getDivisionForProduct, isProductTodayOnly } from "../../shared/data/catalog";
import { byproductsForSelection, mainByproductRank } from "../../shared/data/byproductCards";
import { fetchByProducts } from "../../../lib/api";
import { getProvinceFromLoc } from "../../shared/data/mandis";
import { ALL_RATE_TYPES, canonicalRateType } from "../../shared/data/rates";
import { URDU_FONT, useLang } from "../../shared/i18n/LangProvider";
import type { LocationScope } from "../../shared/types";
import { speakText } from "../../shared/voice";
import { AppBar, type Tab } from "./AppBar";
import { BestPlaces } from "./BestPlaces";
import { FilterDock, type FilterUiProps } from "./FilterDock";
import { FilterDrawer } from "./FilterDrawer";
import { FilterRail } from "./FilterRail";
import { makeFmt, normLoc, shortRate, stripMandi } from "./format";
import { MandiDetailSheet } from "./MandiDetailSheet";
import {
  isUpdateSeen,
  markUpdatesSeen,
  resolveMandiUpdates,
  resolveOutlookUpdates,
  resolveTrendUpdates,
  useSeenVersion,
  type MandiUpdate,
  type Outlook,
} from "./mandiUpdates";
import { api as backendApi } from "../../../lib/backend";
import { MandiUpdateSheet } from "./MandiUpdateSheet";
import { headlineOf, NextWeekSheet } from "./NextWeekSheet";
import { NextWeekNotice } from "./NextWeekNotice";
import { FloatingUpdatesPill, UpdatesTabPanel } from "./MandiUpdatesEntry";
import { newsPlacementOf, updatesVariantsEnabled, useUpdatesVariant } from "./updatesVariant";
import { bulletinsFromUpdates, useMandiNews, useNewsPlacement, withUpdateNews } from "./mandiNews";
import { NewsArticleSheet, NewsBelowTable, NewsSlider } from "./NewsBulletins";
import { MandiSection } from "./MandiSection";
import { priceUnitFor } from "../../shared/data/fertilizer";
import { PriceHero } from "./PriceHero";
import { FilterLocationSheet } from "./FilterLocationSheet";
import { PickerSheet } from "./PickerSheet";
import {
  ALL_RATES,
  dateBefore,
  filterOptions,
  inScope,
  mandiEntries,
  passesFilters,
  rangeEntries,
  primaryAttr,
  sortEntries,
  statsFor,
} from "./selectors";
import { C } from "./theme";
import { attrLabel, attrValue } from "./Filters";
import { TrendsTab } from "./TrendsTab";
import type { AttrFilters, AttrKey, ChangeInterval, MarketRow, ProductRatesProps, SortKey } from "./types";
import { TIMELINE, useMarketData } from "./useMarketData";
import "./productRates.css";
import { Swiper3D } from "./Swiper3D";

const SPARK_DAYS = 30;

// Which filter UI the Overview uses. All three are complete:
//   "rail"   – always-visible bar under the tabs (current)
//   "drawer" – pull-down drawer with a summary grip
//   "dock"   – floating island at the bottom
const FILTER_UI = "rail" as "rail" | "drawer" | "dock";

const PAKISTAN: LocationScope = { kind: "pakistan", label: "All Pakistan" };

function normaliseRate(raw?: string) {
  const r = canonicalRateType(raw).toLowerCase();
  if (!r) return ALL_RATES;
  return ALL_RATE_TYPES.find((t) => t.toLowerCase() === r || t.toLowerCase().startsWith(r)) || ALL_RATES;
}

/**
 * Product Rates: one by-product's prices across Pakistan.
 * Overview answers "what is the rate today, here" first, then lists every
 * mandi; Trends shows how rates and arrivals moved over the reported month.
 */
export function ProductRatesScreen({
  vertical,
  product,
  byproduct,
  onBack,
  push,
  replace,
  isPickedBP = () => false,
  togglePickBP = () => { },
  initialRateType,
  initialMandi,
  initialScope,
  initialVariety,
  initialNewOld,
  initialColor,
  initialSpec,
  initialCondition,
  initialOrigin,
  initialMoisture,
  initialStatDate,
}: ProductRatesProps) {
  const { lang, t, tc, tm, tr, voiceEnabled } = useLang();
  const f = makeFmt(lang, priceUnitFor(getDivisionForProduct(vertical, product)));

  const name = byproduct || product;
  const [tab, setTab] = useState<Tab>("overview");
  const [scope, setScope] = useState<LocationScope>(
    initialScope && initialScope.kind !== "pakistan" ? initialScope : initialMandi ? { kind: "mandi", label: initialMandi } : PAKISTAN,
  );
  const [rate, setRate] = useState(() => normaliseRate(initialRateType));
  const [filters, setFilters] = useState<AttrFilters>(() => ({
    variety: initialVariety || undefined,
    newOld: initialNewOld || undefined,
    color: initialColor || undefined,
    spec: initialSpec || undefined,
    quality: initialCondition || undefined,
    origin: initialOrigin || undefined,
    moisture: initialMoisture || undefined,
  }));
  // The rate and attributes the tapped card opened with. While they're unchanged
  // the filter rail shows a dropdown arrow, not a clear ✕.
  const arrival = useRef({ rate, filters }).current;
  const sameFilters = (a: AttrFilters, b: AttrFilters) =>
    [...new Set([...Object.keys(a), ...Object.keys(b)])].every((k) => (a[k as keyof AttrFilters] || undefined) === (b[k as keyof AttrFilters] || undefined));
  const [date, setDate] = useState<string>("");
  // Mandi table: nothing selected by default (reports in their own order).
  const [sort, setSort] = useState<SortKey>("none");
  const [interval, setChangeInterval] = useState<ChangeInterval>(1);
  const [locSheet, setLocSheet] = useState(false);
  // Custom period picked in the expanded table or the map (null = the single day).
  const [dayRange, setDayRange] = useState<{ start: string; end: string } | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [ovPage, setOvPage] = useState(0);
  const [headerCompact, setHeaderCompact] = useState(false);
  const [detail, setDetail] = useState<{ mandi: string; rate: string } | null>(null);

  const say = (en: string, ur: string) => voiceEnabled && speakText(f.tx(en, ur));

  const division = getDivisionForProduct(vertical, product);
  const { rows, dates, timelines, loading, error } = useMarketData(division, name, scope);

  // The product's other by-products, for the header's switcher (main ones first).
  const [siblings, setSiblings] = useState<{ name: string; hasData: boolean }[]>([]);
  const [bpPicker, setBpPicker] = useState(false);
  useEffect(() => {
    let cancelled = false;
    fetchByProducts(getDivisionForProduct(vertical, product))
      .then((catalog) => {
        if (cancelled) return;
        const names = byproductsForSelection(catalog, { vertical, product }, false);
        const hasData = new Map(catalog.map((c) => [c.by_product.toLowerCase(), c.has_data]));
        setSiblings(
          names
            .map((n, i) => ({ name: n, hasData: hasData.get(n.toLowerCase()) ?? false, i, rank: mainByproductRank(product, n) }))
            .sort((a, b) => a.rank - b.rank || Number(b.hasData) - Number(a.hasData) || a.i - b.i)
            .map(({ name: n, hasData: h }) => ({ name: n, hasData: h })),
        );
      })
      .catch(() => !cancelled && setSiblings([]));
    return () => {
      cancelled = true;
    };
  }, [vertical, product]);
  const latest = dates[dates.length - 1] || TIMELINE[TIMELINE.length - 1];
  const lockHistory = isProductTodayOnly(product);

  // Pick the starting day once reports arrive: the requested day if it has
  // reports (and history is not locked), otherwise the latest day with reports
  // for the card's rate and attribute (the newest day can be a partial export).
  // The day the card opened on: the rail shows it like a default (no ✕).
  const arrivalDay = useRef<string | null>(null);
  useEffect(() => {
    if (!dates.length) return;
    const wanted = initialStatDate ? initialStatDate.slice(0, 10) : "";
    if (!date || !dates.includes(date) || (lockHistory && date !== latest)) {
      const matching = new Set(rows.filter((r) => passesFilters(r, arrival.filters, arrival.rate)).map((r) => r.date));
      const upTo = dates.includes(wanted) ? wanted : latest;
      const start = lockHistory ? latest : [...dates].reverse().find((d) => d <= upTo && matching.has(d)) || upTo;
      if (arrivalDay.current === null) arrivalDay.current = start;
      setDate(start);
    }
  }, [dates, latest, lockHistory]); // eslint-disable-line react-hooks/exhaustive-deps
  const day = date || latest;
  // Until that starting day is set, keep showing the loading state: otherwise the
  // first frame with data drew the latest day and flashed "No reports ... Show
  // 22 Sep" before the effect above moved to the reported day.
  const choosingDay = dates.length > 0 && (!date || !dates.includes(date) || (lockHistory && date !== latest));
  const busy = loading || choosingDay;


  // ─── Derived data ─────────────────────────────────────────────
  const keep = (r: MarketRow) => passesFilters(r, filters, rate);
  // Mandi + district names that have reports, so the location sheet lists them first.
  const dataMandiNames = useMemo(
    () => new Set(rows.flatMap((r) => [r.mandiName, r.district].filter(Boolean).map((x) => x.toLowerCase().trim()))),
    [rows],
  );
  const scopeFilter = useCallback((r: MarketRow) => inScope(r, scope), [scope]);
  const scopeRows = useMemo(() => rows.filter((r) => inScope(r, scope)), [rows, scope]);
  // A picked province or district narrows the whole screen to its mandis: the
  // headline average, best mandis, map and mandi list. A picked mandi keeps its
  // province around it, to compare with its neighbours.
  const areaScope = scope.kind === "province" || scope.kind === "district";
  const listProvince = scope.kind === "mandi" ? getProvinceFromLoc(scope) || scopeRows[0]?.province || null : null;
  const inList = useCallback(
    (r: MarketRow) => (areaScope ? inScope(r, scope) : !listProvince || r.province === listProvince),
    [areaScope, scope, listProvince],
  );
  const dayRows = scopeRows.filter((r) => r.date === day && keep(r));
  const stats = statsFor(dayRows);
  const prevDay = dateBefore(dates, day, 1);
  const prevStats = prevDay ? statsFor(scopeRows.filter((r) => r.date === prevDay && keep(r))) : null;
  const nationalDayRows = useMemo(
    () => (areaScope ? scopeRows : rows).filter((r) => r.date === day && passesFilters(r, filters, ALL_RATES)),
    [areaScope, scopeRows, rows, day, filters],
  );
  const nationalMid = statsFor(rows.filter((r) => r.date === day && keep(r))).mid;

  const scopeDayAnyRate = scopeRows.filter((r) => r.date === day && passesFilters(r, filters, ALL_RATES));
  const availableRates = new Set(scopeDayAnyRate.map((r) => r.rateType));
  const filterGroups = filterOptions(scopeRows.filter((r) => r.date === day && passesFilters(r, {}, rate)));

  // The full-screen table's calendar picks a day or period for the table only
  // (null = follow the filter rail). Any day change from the rail clears it.
  const [tableDate, setTableDate] = useState<{ day: string; range: { start: string; end: string } | null } | null>(null);
  useEffect(() => setTableDate(null), [day, dayRange]);
  const tableDay = tableDate ? tableDate.day : day;
  const tableRange = tableDate ? tableDate.range : dayRange;

  // Not narrowed by rate or attributes: MandiSection applies the rail's filters
  // itself, so its column headers can offer every value.
  const entries = useMemo(() => {
    return sortEntries(
      tableRange ? rangeEntries(rows, tableRange, inList) : mandiEntries(rows, dates, tableDay, interval, inList),
      sort,
      scope.kind === "mandi" ? scope.label : undefined,
    );
  }, [rows, dates, tableDay, interval, inList, sort, scope, tableRange]);
  const periodLabel = tableRange ? `${f.day(tableRange.start)} – ${f.day(tableRange.end)}` : undefined;

  // ─── Mandi updates ────────────────────────────────────────────
  // Zarai Mandi's daily note per mandi (the WhatsApp "Update" message) for the
  // day shown, limited to the mandis this screen lists. Its numbers come from
  // the same approved reports as the table.
  // Demo (every by-product, behind a flag): where the updates entry point sits.
  // 1 = the line under the title (current); 2 = floating pill; 3 = Updates tab;
  // 4 = pill beside the mandi name in the mandi detail sheet.
  // 5 = the updates as news bulletins below the table; 6 = in a floating news slider. Both build the
  // updates as Version 1 does, without its pop-up.
  const variantPicked = useUpdatesVariant(updatesVariantsEnabled(name));
  const newsVersion = newsPlacementOf(variantPicked);
  const variant = newsVersion ? 1 : variantPicked;
  const updatesFor = useCallback(
    (d: string) =>
      resolveMandiUpdates(rows, name, d).filter((u) =>
        inList({ mandiName: u.mandiName, district: u.district, province: u.province } as MarketRow),
      ),
    [rows, name, inList],
  );
  // The rows the mandi table shows (rate, attributes, place): the
  // estimates come from these, and "latest" is their newest day.
  const keptRows = useMemo(() => rows.filter((r) => passesFilters(r, filters, rate) && inList(r)), [rows, filters, rate, inList]);
  const keptLatest = useMemo(() => keptRows.reduce((d, r) => (r.date > d ? r.date : d), ""), [keptRows]);
  // The most recent day that has updates: the newest day in the data can have
  // no report from the update mandis yet, which would leave versions 2–4 empty.
  const updatesLatest = useMemo(() => {
    if (busy || !updatesVariantsEnabled(name)) return latest;
    for (let i = dates.length - 1; i >= 0; i--) if (updatesFor(dates[i]).length) return dates[i];
    // No sample notes (every by-product but Paddy 1509): the newest day the table has.
    return keptLatest || latest;
  }, [busy, name, dates, latest, updatesFor, keptLatest]);
  // Version 1 shows the updates of the day picked; 2–4 always the most recent
  // day's, whatever day the filter is on.
  const updatesDay = variant === 1 ? day : updatesLatest;
  // Version 1 also carries Ops' next-week outlook (Admin Panel → Mandi outlook) for
  // every by-product: the newest one per mandi, on that mandi's latest report.
  // Versions 2–4 keep the sample notes only.
  const [outlooks, setOutlooks] = useState<Outlook[]>([]);
  useEffect(() => {
    let live = true;
    setOutlooks([]);
    backendApi<Outlook[]>("GET", `/outlooks?by_product=${encodeURIComponent(name)}`).then(
      (x) => live && setOutlooks(Array.isArray(x) ? x : []),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [name]);
  // Version 1: the day shown is the newest the table has ("next week", "now").
  const v1Latest = !keptLatest || day >= keptLatest;
  const mandiUpdates = useMemo(() => {
    if (busy) return [];
    const notes = updatesFor(updatesDay);
    // Versions 2–4 keep the sample notes where there are any (Paddy 1509); other
    // by-products get the same estimates as Version 1, for the most recent day.
    if (variant !== 1 && notes.length) return notes;
    const shown = (u: MandiUpdate) => inList({ mandiName: u.mandiName, district: u.district, province: u.province } as MarketRow);
    const same = (a: MandiUpdate, b: MandiUpdate) => normLoc(a.mandiName) === normLoc(b.mandiName);
    // 1) Ops' outlooks, joined with the day's note for the same mandi.
    const fc = resolveOutlookUpdates(rows, outlooks, updatesDay).filter(shown);
    let list: MandiUpdate[] = fc.length
      ? [
          ...fc.map((x) => {
            const note = notes.find((n) => same(n, x) && n.date === x.date);
            return note ? { ...note, key: x.key, topBuyer: x.topBuyer ?? note.topBuyer, forecast: x.forecast } : x;
          }),
          ...notes.filter((n) => !fc.some((x) => same(x, n))),
        ]
      : notes;
    // 2) Ghalla mandis (not fertilizer, priced by dealers): an estimate from each
    //    mandi's recent prices fills notes without a next-week price, then adds
    //    the mandis expected to move most, up to 4 in all.
    if (division !== "Fertilizer") {
      const trend = resolveTrendUpdates(keptRows, updatesDay);
      list = list.map((u) => {
        if (u.forecast || u.outlook) return u;
        const t = trend.find((x) => same(x, u));
        return t ? { ...u, forecast: t.forecast } : u;
      });
      // Mandis the table shows first come first (so the highlight is in view),
      // then the biggest expected moves.
      const order = new Map(entries.map((e, i) => [normLoc(e.row.mandiName), i]));
      const at = (u: MandiUpdate) => order.get(normLoc(u.mandiName)) ?? 999;
      const moving = trend.filter((t) => t.forecast!.change !== 0);
      const picks = [...moving.filter((t) => at(t) < 6).sort((a, b) => at(a) - at(b)), ...moving.filter((t) => at(t) >= 6)];
      for (const t of picks) {
        if (list.length >= 4) break;
        if (!list.some((u) => same(u, t))) list.push(t);
      }
    }
    return list;
  }, [busy, updatesFor, updatesDay, variant, rows, keptRows, entries, outlooks, inList, division]);
  const [updateSheet, setUpdateSheet] = useState<number | null>(null);
  // ─── Mandi news (Admin Panel → Mandi news): Ops' bulletins as articles, below the table or in a floating slider
  // Versions 5–6 add each mandi update, written as a bulletin in the same house style; on other by-products
  // the mockup's own "News bulletin" picker places Ops' bulletins.
  const opsNews = useMandiNews(name);
  const variantsOn = updatesVariantsEnabled(name);
  const pickedPlacement = useNewsPlacement(opsNews.length > 0 && !variantsOn);
  const news = useMemo(
    () => (newsVersion ? withUpdateNews(opsNews, busy ? [] : bulletinsFromUpdates(mandiUpdates, name)) : opsNews),
    [newsVersion, opsNews, busy, mandiUpdates, name],
  );
  const newsPlacement = variantsOn ? newsVersion : pickedPlacement;
  const [newsOpen, setNewsOpen] = useState<number | null>(null);
  const [sliderHidden, setSliderHidden] = useState(false);
  useEffect(() => {
    setNewsOpen(null);
    setSliderHidden(false);
  }, [name]);
  const openNews = (i: number) => {
    setNewsOpen(i);
    say("Mandi news", "منڈی خبریں");
  };
  const [, setSeenTick] = useState(0);
  const openUpdate = (mandi?: string) => {
    // Versions 5–6: a mandi's update opens as its news article.
    if (newsVersion && news.length) {
      const k = mandi ? news.findIndex((b) => normLoc(b.mandi) === normLoc(mandi)) : 0;
      openNews(Math.max(0, k));
      return;
    }
    const i = mandi ? mandiUpdates.findIndex((u) => normLoc(u.mandiName) === normLoc(mandi)) : 0;
    setUpdateSheet(Math.max(0, i));
    say("Mandi update", "منڈی اپڈیٹ");
  };
  const hasUpdate = (mandi: string) => mandiUpdates.some((u) => normLoc(u.mandiName) === normLoc(mandi));
  // Every version reads the updates and read state above.
  useSeenVersion(); // re-render when any version marks an update read
  const isUnread = (u: MandiUpdate) => !isUpdateSeen(name, u);
  const unreadUpdates = mandiUpdates.filter(isUnread).length;
  const [pillDismissed, setPillDismissed] = useState(false);
  useEffect(() => {
    if (variant !== 3 && tab === "updates") setTab("overview");
  }, [variant, tab]);

  // The table tags mandis only while it shows the same day as the updates.
  const updateMandis = useMemo(
    () => (tableRange || tableDay !== updatesDay ? undefined : new Set(mandiUpdates.map((u) => normLoc(u.mandiName)))),
    [mandiUpdates, tableRange, tableDay, updatesDay],
  );

  // Same maths as the headline number, so tapping a day shows matching values.
  const sparkSource = useMemo(() => {
    const byDay = new Map<string, MarketRow[]>();
    for (const r of scopeRows) {
      if (!passesFilters(r, filters, rate)) continue;
      byDay.set(r.date, [...(byDay.get(r.date) || []), r]);
    }
    return TIMELINE.map((d) => statsFor(byDay.get(d) || []).mid);
  }, [scopeRows, filters, rate]);

  // The hero sparkline shows a month (the year lives in the Trends tab). It ends
  // on the latest day and only moves back when an older day is picked.
  const [sparkEnd, setSparkEnd] = useState(() => TIMELINE.length);
  useEffect(() => {
    const i = TIMELINE.indexOf(day);
    if (i < 0) return;
    setSparkEnd((end) => (i >= end - SPARK_DAYS && i < end ? end : Math.min(TIMELINE.length, i + 1 + Math.floor(SPARK_DAYS / 2))));
  }, [day]);
  const sparkStart = Math.max(0, sparkEnd - SPARK_DAYS);
  const sparkDates = TIMELINE.slice(sparkStart, sparkEnd);

  // ─── Labels ───────────────────────────────────────────────────
  const scopeRow = scopeRows[0];
  const province =
    scope.kind === "pakistan" ? "Pakistan" : scope.kind === "province" ? scope.label : scopeRow?.province || getProvinceFromLoc(scope) || "Pakistan";
  const locationLabel =
    scope.kind === "pakistan"
      ? f.tx("All Pakistan", "پورا پاکستان")
      : scope.kind === "province"
        ? f.tx(`${scope.label} province`, `صوبہ ${tm(scope.label)}`)
        : scope.kind === "district"
          ? f.tx(`${scope.label} district`, `ضلع ${tm(scope.label)}`)
          : f.tx(`${stripMandi(scope.label)} Mandi`, `${tm(stripMandi(scope.label))} منڈی`);
  // The price overview card names the picked district or mandi itself
  // ("Attock district", "Multan Mandi"), not the province it sits in.
  const bandLabel = locationLabel;
  // The pill only needs the place name ("Multan"), not "Multan Mandi".
  const pillLabel = scope.kind === "mandi" ? tm(stripMandi(scope.label)) : locationLabel;

  // Nothing reported for the day with these choices: say why, and offer the
  // nearest day that has reports, all of Pakistan, or clearing the filters.
  const emptyState = useMemo(() => {
    if (loading || dayRows.length > 0) return null;
    const keepRow = (r: MarketRow) => passesFilters(r, filters, rate);
    const filtersOn = rate !== ALL_RATES || Object.values(filters).some(Boolean);
    const allowed = (d: string) => !lockHistory || d === latest;
    // Closest day (earlier first, then later) with reports for these choices here.
    const scopedDays = new Set(scopeRows.filter(keepRow).map((r) => r.date));
    const before = [...dates].reverse().find((d) => d < day && scopedDays.has(d) && allowed(d));
    const after = dates.find((d) => d > day && scopedDays.has(d) && allowed(d));
    const near = before || after;
    const elsewhere = scope.kind !== "pakistan" && rows.some((r) => r.date === day && keepRow(r));
    const place = scope.kind === "pakistan" ? "" : f.tx(` in ${pillLabel}`, ` ${pillLabel} میں`);
    const what = filtersOn ? f.tx(" for these filters", " ان فلٹرز کے لیے") : "";
    const actions: { label: string; onClick: () => void }[] = [];
    if (near) actions.push({ label: f.tx(`Show ${f.day(near)}`, `${f.day(near)} دکھائیں`), onClick: () => setDate(near) });
    if (elsewhere) actions.push({ label: f.tx("Show all Pakistan", "پورا پاکستان دکھائیں"), onClick: () => setScope(PAKISTAN) });
    if (filtersOn) actions.push({ label: f.tx("Clear filters", "فلٹر صاف کریں"), onClick: () => { setRate(ALL_RATES); setFilters({}); } });
    const message =
      near || elsewhere
        ? f.tx(
            `No reports${place}${what} on ${f.day(day)}.`,
            `${f.day(day)} کو${place}${what} کوئی رپورٹ نہیں۔`,
          )
        : f.tx(`No reports${place}${what} yet.`, `${place}${what} ابھی کوئی رپورٹ نہیں۔`);
    return { message, actions };
  }, [loading, dayRows.length, filters, rate, lockHistory, latest, scopeRows, dates, day, scope.kind, rows, pillLabel, f]); // eslint-disable-line react-hooks/exhaustive-deps
  const rateLabel = rate === ALL_RATES ? f.tx("All rate types", "تمام ریٹ") : f.tx(`${shortRate(rate)} rate`, tr(rate));

  const heroChange = prevStats && prevStats.mid > 0 && stats.mid > 0 ? ((stats.mid - prevStats.mid) / prevStats.mid) * 100 : null;
  const heroDir = heroChange === null ? 0 : heroChange > 0.05 ? 1 : heroChange < -0.05 ? -1 : 0;
  const heroChangeText =
    heroChange === null
      ? ""
      : heroDir === 0
        ? f.tx("No change", `● ${f.pct(0)}`)
        : `${heroDir > 0 ? "▲" : "▼"} ${f.pct(heroChange)}`;

  const speakHero = () => {
    if (!stats.count) return;
    speakText(
      f.tx(
        `${name} in ${locationLabel}, ${rateLabel}, ${Math.round(stats.min)} to ${Math.round(stats.max)} rupees ${f.perSpoken}`,
        `${tc(name)}، ${locationLabel}، ${rateLabel}، ${Math.round(stats.min)} سے ${Math.round(stats.max)} روپے ${f.perSpoken}`,
      ),
    );
  };

  // Map pins follow the screen's filters (rate type + attributes), like the
  // table and charts. "All" = the same by-product and rate type with every
  // value of its special attribute (e.g. New and Old), a colour per value.
  const toMapRecord = (r: MarketRow): MapByProductRecord => ({
    mandiName: r.mandiName,
    district: r.district,
    province: r.province,
    rateType: r.rateType,
    min: r.min,
    max: r.max,
    arrival: r.arrival,
    date: r.date,
    newOld: r.newOld,
    variety: r.variety,
    color: r.color,
  });
  const mapRecords: MapByProductRecord[] = useMemo(() => (areaScope ? scopeRows : rows).filter(keep).map(toMapRecord), [areaScope, scopeRows, rows, filters, rate]); // eslint-disable-line react-hooks/exhaustive-deps
  const mapColorKey = (primaryAttr(getProductSpecialAttrType(byproduct, product)) ?? "newOld") as keyof MapByProductRecord;

  const pickItem = {
    vertical,
    product,
    byproduct: name,
    mandiName: scope.kind === "mandi" ? scope.label : undefined,
    rateType: rate === ALL_RATES ? undefined : rate,
    // The favourite remembers the location chosen here (Punjab stays Punjab).
    location: scope,
  };
  const picked = isPickedBP(pickItem);

  // Filters: shared props for whichever filter surface is active.
  const filterUi: FilterUiProps = {
    f,
    t,
    locationLabel: pillLabel,
    onOpenLocation: () => {
      setLocSheet(true);
      say("Select location", "مقام کا انتخاب");
    },
    dates,
    date: day,
    latest,
    onDate: setDate,
    dayRange,
    onDayRange: setDayRange,
    lockHistory,
    rate,
    rates: [
      { id: ALL_RATES, label: f.tx("All rates", "تمام ریٹ"), count: new Set(scopeDayAnyRate.map((r) => r.mandiName)).size },
      ...[...ALL_RATE_TYPES]
        .map((rt) => ({ id: rt, label: shortRate(tr(rt)), count: new Set(scopeDayAnyRate.filter((r) => r.rateType === rt).map((r) => r.mandiName)).size }))
        .sort((a, b) => Number(b.count > 0) - Number(a.count > 0)),
    ],
    onRate: setRate,
    groups: filterGroups,
    filters,
    onFilters: setFilters,
    rateFromCard: rate !== ALL_RATES && rate === arrival.rate,
    filtersFromCard: Object.values(filters).some(Boolean) && sameFilters(filters, arrival.filters),
    dateFromCard: !dayRange && day === arrivalDay.current,
    resultCount: stats.mandis,
    isDefault: scope.kind === "pakistan" && day === latest && rate === ALL_RATES && !Object.values(filters).some(Boolean),
    locationActive: scope.kind !== "pakistan",
    onClearLocation: () => setScope(PAKISTAN),
    onReset: () => {
      setScope(PAKISTAN);
      setDayRange(null);
      setDate(latest);
      setRate(ALL_RATES);
      setFilters({});
    },
  };

  // Active attributes for PriceHero card (both initial from by-product card and any filter attributes chosen)
  const activeAttrs = useMemo(() => {
    const list: Array<{ key: string; label: string; value: string; display: string }> = [];
    const targetType = getProductSpecialAttrType(byproduct, product);
    const primaryKey = primaryAttr(targetType);

    // 1. Any filters explicitly set by user (or initialized from card)
    const filterKeys = (Object.keys(filters) as AttrKey[]).filter((k) => Boolean(filters[k]));
    for (const key of filterKeys) {
      const val = filters[key]!;
      const label = attrLabel(f, key);
      const translatedVal = attrValue(f, t, key, val);
      let display = translatedVal;
      if (key === "newOld") {
        display = val.toLowerCase() === "new" ? f.tx("New", "نیا") : val.toLowerCase() === "old" ? f.tx("Old", "پرانا") : translatedVal;
      }
      list.push({ key, label, value: val, display });
    }

    // 2. A maize grade's declared moisture band (A 11-14%, B 14-16%, ...) describes the grade.
    const band = primaryKey === "moisture" ? getDeclaredMoistureBand(byproduct) : null;
    if (band && !filters.moisture) {
      list.push({ key: "moisture", label: attrLabel(f, "moisture"), value: band, display: attrValue(f, t, "moisture", band) });
    }

    // 3. If no filter is set for the byproduct's primary special attribute, check if all day rows share a single unique attribute.
    // Only while the filters are still the ones the card opened with: once the user clears or
    // changes them, the badge must go too (it would otherwise look impossible to clear).
    if (primaryKey && !filters[primaryKey] && !band && sameFilters(filters, arrival.filters)) {
      const uniqueValues = Array.from(
        new Set(dayRows.map((r) => r[primaryKey] as string).filter(Boolean))
      );
      if (uniqueValues.length === 1) {
        const val = uniqueValues[0];
        const label = attrLabel(f, primaryKey);
        const translatedVal = attrValue(f, t, primaryKey, val);
        let display = translatedVal;
        if (primaryKey === "newOld") {
          display = val.toLowerCase() === "new" ? f.tx("New", "نیا") : val.toLowerCase() === "old" ? f.tx("Old", "پرانا") : translatedVal;
        }
        if (!list.some((item) => item.key === primaryKey)) {
          list.push({ key: primaryKey, label, value: val, display });
        }
      }
    }

    return list;
  }, [byproduct, product, dayRows, filters, f, t]);

  return (
    <div
      className="zm-product-rates flex flex-col h-full min-h-0 overflow-hidden screen-enter"
      dir={f.dir}
      style={{ position: "relative", background: C.ground, color: C.ink, fontFamily: f.font, width: "100%", minWidth: 0, maxWidth: "100%" }}
    >
      <AppBar
        f={f}
        title={tc(name)}
        onTitleClick={replace && siblings.length > 1 ? () => setBpPicker(true) : undefined}
        picked={picked}
        onBack={onBack}
        onToggleFav={() => {
          togglePickBP(pickItem);
          say(picked ? "Removed from favourites" : "Added to favourites", picked ? "پسندیدہ سے ہٹا دیا گیا" : "پسندیدہ میں شامل کر دیا گیا");
        }}
        tab={tab}
        onTab={(next) => {
          setTab(next);
          setHeaderCompact(false);
          if (next === "updates") say("Updates", "اپڈیٹس");
          else say(next === "overview" ? "Overview" : "Trends", next === "overview" ? "جائزہ" : "رجحانات");
        }}
        compact={headerCompact && tab === "overview" && stats.count > 0 ? { price: f.rs(stats.mid), change: heroChangeText, dir: heroDir } : null}
        updates={null}
        updatesTab={variant === 3 ? { count: mandiUpdates.length } : null}
      />

      <div
        ref={scrollRef}
        className="zm-hide-scrollbar"
        onScroll={(e) => {
          const on = e.currentTarget.scrollTop > 330;
          if (on !== headerCompact) setHeaderCompact(on);
        }}
        style={{
          flex: 1,
          minHeight: 0,
          minWidth: 0,
          overflowY: "auto",
          overflowX: "hidden",
          WebkitOverflowScrolling: "touch",
          paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 96px)",
        }}
      >
        {FILTER_UI === "rail" && <FilterRail {...filterUi} showDate={tab !== "trends"} />}
        {tab === "overview" && FILTER_UI === "drawer" && <FilterDrawer {...filterUi} scrollRef={scrollRef} />}

        {error && (
          <div role="alert" style={{ margin: "0 16px 12px", padding: "12px 14px", borderRadius: 14, background: C.downTint, color: C.down, fontSize: 13, fontWeight: 600 }}>
            {f.tx("Could not load rates. Check your connection and try again.", "ریٹس لوڈ نہیں ہو سکے۔ انٹرنیٹ چیک کریں۔")}
          </div>
        )}

        {tab === "overview" ? (
          <div key="overview" className="zm-tab-in" style={{ display: "flex", flexDirection: "column" }}>
            <div data-tour="rates-hero">
            <Swiper3D
              f={f}
              label={f.tx("Overview cards", "جائزہ کارڈز")}
              index={ovPage}
              onIndex={setOvPage}
              pages={[
                {
                  key: "price-hero",
                  label: f.tx("Price overview", "قیمت کا جائزہ"),
                  node: (
                    <PriceHero
                      f={f}
                      bandLabel={scope.kind === "mandi" || scope.kind === "district" ? bandLabel : ""}
                      rateLabel={rate === ALL_RATES ? "" : rateLabel}
                      date={day}
                      isLatest={day === latest}
                      prevDate={prevDay}
                      onPickDay={(i) => {
                        const d = sparkDates[i];
                        if (dates.includes(d) && !(lockHistory && d !== latest)) setDate(d);
                      }}
                      stats={stats}
                      prev={prevStats}
                      nationalMid={nationalMid}
                      isMandi={scope.kind === "mandi"}
                      spark={{ dates: sparkDates, series: [{ color: C.brand, values: sparkSource.slice(sparkStart, sparkEnd) }], idx: Math.max(0, sparkDates.indexOf(day)) }}
                      onListen={speakHero}
                      lockHistory={lockHistory}
                      onSubscribe={() => push?.({ id: "billing", product, vertical })}
                      loading={busy}
                      emptyMessage={emptyState?.message ?? null}
                      emptyActions={emptyState?.actions}
                      activeAttrs={activeAttrs}
                    />
                  ),
                },
                {
                  key: "best-map",
                  label: f.tx("best mandis & map", "بہترین منڈیاں اور نقشہ"),
                  node: (
                    <div style={{ padding: "16px 6px 0 16px", display: "flex", flexDirection: "column", gap: 6 }}>
                      {!busy && (
                        <BestPlaces
                          f={f}
                          tm={tm}
                          tr={tr}
                          dayRows={nationalDayRows}
                          rate={rate}
                          onOpen={(mandi, rt) => setDetail({ mandi, rate: rt })}
                          compact
                        />
                      )}

                      <ExpandableMandiMapCard
                        mandiName={scope.kind === "pakistan" ? f.tx("All Pakistan", "پورا پاکستان") : scope.label}
                        provinceName={province === "Pakistan" ? undefined : province}
                        commodityName={tc(name)}
                        records={mapRecords}
                        day={day}
                        dayRange={dayRange}
                        colorKey={mapColorKey}
                        filterBar={<FilterRail {...filterUi} showDate allowRange variant="map" />}
                        focusMandiName={scope.kind === "mandi" || scope.kind === "district" ? scope.label : undefined}
                        focusProvinceName={scope.kind === "province" ? scope.label : undefined}
                        lang={lang}
                        urduFont={URDU_FONT}
                        onSelectMandi={(name) => setDetail({ mandi: name, rate })}
                        compact
                      />
                    </div>
                  ),
                },
              ]}
            />
            </div>

            <MandiSection
              f={f}
              t={t}
              tm={tm}
              tr={tr}
              entries={entries}
              date={tableDay}
              periodLabel={periodLabel}
              datePicker={{
                dates,
                latest,
                onDate: (d) => setTableDate({ day: d, range: null }),
                dayRange: tableRange,
                onDayRange: (r) => setTableDate({ day: tableDay, range: r }),
                lockHistory,
              }}
              regionLabel={areaScope ? tm(scope.label) : listProvince ? tm(listProvince) : undefined}
              rate={rate}
              railFilters={filters}
              sort={sort}
              onSort={setSort}
              interval={interval}
              onInterval={setChangeInterval}
              selectedMandi={scope.kind === "mandi" ? scope.label : undefined}
              primary={primaryAttr(getProductSpecialAttrType(byproduct, product))}
              loading={busy}
              emptyNote={tableRange || tableDate ? null : emptyState}
              updateMandis={updateMandis}
              updateLook={variant === 1 ? "highlight" : "tag"}
              onOpenUpdate={openUpdate}
              onOpen={(e) => {
                setDetail({ mandi: e.row.mandiName, rate: e.row.rateType });
                const m = stripMandi(e.row.mandiName);
                say(
                  `${m} Mandi, ${e.row.rateType}, ${Math.round(e.row.min)} to ${Math.round(e.row.max)} rupees`,
                  `${tm(m)} منڈی، ${shortRate(tr(e.row.rateType))}، ریٹ ${Math.round(e.row.min)} سے ${Math.round(e.row.max)} روپے`,
                );
              }}
            />
            {newsPlacement === "below" && !busy && <NewsBelowTable f={f} news={news} onOpen={openNews} />}
            <div style={{ height: FILTER_UI === "dock" ? 116 : "calc(env(safe-area-inset-bottom, 0px) + 96px)" }} />
          </div>
        ) : tab === "updates" ? (
          <div key="updates" className="zm-tab-in">
            <UpdatesTabPanel
              f={f}
              tm={tm}
              updates={busy ? [] : mandiUpdates}
              dateText={updatesDay === updatesLatest ? f.tx(`Today · ${f.day(updatesDay)}`, `آج · ${f.day(updatesDay)}`) : f.day(updatesDay)}
              isLatest={updatesDay === updatesLatest}
              isUnread={isUnread}
              onOpen={(i) => {
                setUpdateSheet(i);
                say("Mandi update", "منڈی اپڈیٹ");
              }}
              onMarkAllRead={() => markUpdatesSeen(name, mandiUpdates)}
            />
          </div>
        ) : (
          <div key="trends" className="zm-tab-in" style={{ paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 96px)" }}>
            <TrendsTab
              f={f}
              tr={tr}
              tm={tm}
              lang={lang}
              timelines={timelines}
              allRows={rows}
              initialRate={rate}
              filters={filters}
              scopeProvinceFilter={scopeFilter}
              onOpenMandi={(mandi, rt) => setDetail({ mandi, rate: rt })}
              locationLabel={pillLabel}
              onOpenLocation={() => setLocSheet(true)}
              activeAttrs={activeAttrs}
            />
          </div>
        )}
      </div>

      {tab === "overview" && FILTER_UI === "dock" && <FilterDock {...filterUi} />}

      {/* Version 1: a pop-up slides down when the screen opens with unread updates, then docks as a gold tab. */}
      {variant === 1 && !newsVersion && (
        <NextWeekNotice
          key={name}
          f={f}
          tm={tm}
          updates={mandiUpdates}
          unread={mandiUpdates.filter(isUnread)}
          isLatest={v1Latest}
          hidden={!!detail || updateSheet !== null || !!locSheet || bpPicker}
          onOpen={(mandi) => openUpdate(mandi)}
          onDismiss={() => markUpdatesSeen(name, mandiUpdates)}
        />
      )}

      {/* Mandi news, floating slider placement: slides through the headlines; tap to read. */}
      {tab === "overview" && newsPlacement === "slider" && news.length > 0 && !sliderHidden && variant !== 2 && !busy && !detail && updateSheet === null && newsOpen === null && !locSheet && !bpPicker && (
        <NewsSlider f={f} news={news} onOpen={openNews} onHide={() => setSliderHidden(true)} />
      )}
      {newsOpen !== null && news.length > 0 && (
        <NewsArticleSheet f={f} news={news} startIndex={newsOpen} onClose={() => setNewsOpen(null)} onListen={(text) => speakText(text)} />
      )}

      {/* Today: up while there are updates; earlier days: only while some are unread. */}
      {variant === 2 && mandiUpdates.length > 0 && (unreadUpdates > 0 || updatesDay === updatesLatest) && !pillDismissed && !busy && !detail && updateSheet === null && !locSheet && !bpPicker && (
        <FloatingUpdatesPill
          f={f}
          unread={unreadUpdates}
          total={mandiUpdates.length}
          dateText={f.day(updatesDay)}
          onView={() => {
            markUpdatesSeen(name, mandiUpdates);
            openUpdate();
          }}
          onDismiss={() => setPillDismissed(true)}
        />
      )}

      {locSheet && (
        <FilterLocationSheet f={f} tm={tm} rows={rows} value={scope} onPick={setScope} onClose={() => setLocSheet(false)} />
      )}

      {bpPicker && replace && (
        <PickerSheet
          f={f}
          title={f.tx("By-product", "ضمنی مصنوع")}
          subtitle={tc(product)}
          value={[name]}
          onChange={(v) => {
            if (v[0] === name) return;
            // Same place, the new by-product's own rates (its rate types and attributes differ).
            replace({ id: "product-rates", vertical, product, byproduct: v[0], initialScope: scope });
          }}
          onClose={() => setBpPicker(false)}
          options={siblings.map((s) => ({ id: s.name, label: tc(s.name), meta: s.hasData ? undefined : f.tx("No data", "ڈیٹا نہیں") }))}
        />
      )}

      {detail && (
        <MandiDetailSheet
          f={f}
          t={t}
          tm={tm}
          tr={tr}
          byproductName={tc(name)}
          byproductIcon={name}
          vertical={vertical}
          mandiName={detail.mandi}
          initialRate={detail.rate}
          allRows={rows}
          dates={dates}
          date={day}
          onClose={() => setDetail(null)}
          onListen={(text) => speakText(text)}
          onSetLocation={() => {
            setScope({ kind: "mandi", label: detail.mandi });
            setDetail(null);
          }}
          hideUpdateBanner={updatesVariantsEnabled(name)}
          goldBanner={(() => {
            if (variant !== 1) return null;
            const u = mandiUpdates.find((x) => normLoc(x.mandiName) === normLoc(detail.mandi));
            if (!u) return null;
            const h = headlineOf(u, f, v1Latest);
            const ahead = h.kind !== "today";
            const price = h.about ? `~${f.rs(h.min)}` : `${f.rs(h.min)}–${f.num(h.max)}`;
            const move =
              h.change === null || Math.abs(h.change) < 1
                ? ""
                : f.tx(`, ${h.change > 0 ? "up" : "down"} ${f.rs(Math.abs(h.change))}`, `، ${f.rs(Math.abs(h.change))} ${h.change > 0 ? "زیادہ" : "کم"}`);
            return {
              title: ahead ? f.tx("Next week's price here", "یہاں اگلے ہفتے کا ریٹ") : f.tx("Ghalla mandi update", "غلہ منڈی اپڈیٹ"),
              subtitle: `${price}${move}`,
              change: h.change,
            };
          })()}
          onOpenUpdate={
            !hasUpdate(detail.mandi)
              ? undefined
              : variant === 4
                ? () => {
                    markUpdatesSeen(name, mandiUpdates.filter((u) => normLoc(u.mandiName) === normLoc(detail.mandi)));
                    openUpdate(detail.mandi);
                  }
                : () => openUpdate(detail.mandi)
          }
          updatePill={
            variant === 4 && hasUpdate(detail.mandi)
              ? {
                  count: mandiUpdates.filter((u) => normLoc(u.mandiName) === normLoc(detail.mandi)).length,
                  isLatest: updatesDay === updatesLatest,
                  dateText: f.day(updatesDay),
                }
              : undefined
          }
        />
      )}

      {updateSheet !== null && mandiUpdates.length > 0 && variant === 1 && (
        <NextWeekSheet
          f={f}
          tm={tm}
          tr={tr}
          byproduct={name}
          byproductLabel={tc(name)}
          updates={mandiUpdates}
          startIndex={updateSheet}
          isLatest={v1Latest}
          onClose={() => {
            setUpdateSheet(null);
            setSeenTick((n) => n + 1);
          }}
          onListen={(text) => speakText(text)}
        />
      )}
      {updateSheet !== null && mandiUpdates.length > 0 && variant !== 1 && (
        <MandiUpdateSheet
          f={f}
          tm={tm}
          tr={tr}
          byproduct={name}
          byproductLabel={tc(name)}
          updates={mandiUpdates}
          startIndex={updateSheet}
          isLatest={updatesDay === updatesLatest}
          onClose={() => {
            setUpdateSheet(null);
            setSeenTick((n) => n + 1);
          }}
          onListen={(text) => speakText(text)}
        />
      )}
    </div>
  );
}

// Kept for anything that still relies on the old exports.
export const fmt = (n: number) => (n >= 100000 ? `Rs.${(n / 100000).toFixed(1)}L` : `Rs.${n.toLocaleString("en-PK")}`);
