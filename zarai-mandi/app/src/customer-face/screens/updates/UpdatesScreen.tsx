// Updates page: every ghalla mandi update in one place (bottom nav → Updates, or "View all" on a rates screen).
//
//   • Product circles across the top, like WhatsApp's statuses: a green ring while a product has updates the
//     reader hasn't looked at. Tapping one moves it to the front and shows its by-products as ovals below.
//     As the list scrolls, the circles fold up into a small overlapping cluster in the title bar (as WhatsApp does).
//   • Filters as on the rates screen: Location (province, district or mandi) and Period (latest day, 7 days,
//     30 days, since the customer joined, or any dates). A customer gets updates from the day they joined.
//   • The updates, newest day first, each the same size; one opens as the same article the rates screen shows,
//     with a link to that by-product's rates.
// Data: updatesFeed.ts.
import { motion } from "framer-motion";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";

import { me } from "../../../lib/backend";
import { ProductIcon } from "../../components/ProductIcon";
import { PRODUCT_DIVISIONS, getDivisionForProduct } from "../../shared/data/catalog";
import { DATASET_DATES } from "../../shared/data/datasetDates";
import { getProductPngIcon } from "../../shared/data/productPngIcons";
import { useLang } from "../../shared/i18n/LangProvider";
import type { LocationScope, RateItem, Screen } from "../../shared/types";
import { speakText } from "../../shared/voice";
import { FilterLocationSheet } from "../product-rates/FilterLocationSheet";
import { makeFmt, normLoc, stripMandi, type Fmt } from "../product-rates/format";
import { readIn, type Bulletin } from "../product-rates/mandiNews";
import { pkDay } from "../product-rates/mandiUpdates";
import { NewsArticleSheet } from "../product-rates/NewsBulletins";
import { RangeSheet } from "../product-rates/RangeSheet";
import { inScope } from "../product-rates/selectors";
import { C } from "../product-rates/theme";
import type { MarketRow } from "../product-rates/types";
import { BottomSheet, Icon, IconButton } from "../product-rates/ui";
import "../product-rates/productRates.css";
import {
  GHALLA,
  feedItem,
  feedKey,
  loadFeed,
  loadOpsBulletins,
  markProductSeen,
  mergeFeeds,
  presetPeriod,
  productByproducts,
  seenDay,
  type FeedItem,
  type FeedResult,
  type Period,
} from "./updatesFeed";

type Slot = FeedResult | "loading" | "error";
const PAKISTAN: LocationScope = { kind: "pakistan", label: "All Pakistan" };
const PAGE_SIZE = 40;
/** "All" for a product reads its first few by-products (a product like Rice has dozens). */
const PER_PRODUCT = 6;
/** Height of the product circles row; also how far the list scrolls to fold it fully. */
const CIRCLES_H = 104;
/** The fold's length and easing (fast start, soft landing). */
const FOLD_MS = 380;
const FOLD_EASE = "cubic-bezier(0.22, 1, 0.36, 1)";

export function UpdatesScreen({
  focus,
  seed,
  favourites = [],
  onBack,
  push,
}: {
  /** Opened from this by-product's rates screen: its product and by-product start selected. */
  focus?: FeedItem;
  /** What the rates screen showed for `focus`: first in its list, before the updates worked out here. */
  seed?: Bulletin[];
  favourites?: RateItem[];
  /** Pushed over another screen (not the bottom nav tab): a back button. */
  onBack?: () => void;
  push: (s: Screen) => void;
}) {
  const { lang, tc, tm } = useLang();
  const f = makeFmt(lang);

  // ─── The customer's first day: updates start from the day they joined ───────
  const [floor, setFloor] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    me().then(
      (p) => {
        const at = p && typeof p.created_at === "string" ? p.created_at : null;
        if (live && at) setFloor(pkDay(at));
      },
      () => {},
    );
    return () => {
      live = false;
    };
  }, []);

  // The circles: where we came from, the reader's favourites, the ghalla products, then every other product
  // the app sells (Fertilizer has no mandi updates).
  const products = useMemo(() => {
    const out: string[] = [];
    const add = (p?: string) => p && !out.includes(p) && getDivisionForProduct(undefined, p) !== "Fertilizer" && out.push(p);
    add(focus?.product);
    favourites.forEach((x) => add(x.product));
    GHALLA.forEach((g) => add(g.product));
    PRODUCT_DIVISIONS.forEach((d) => d.division !== "Fertilizer" && add(d.name));
    return out;
  }, [focus, favourites]);
  const mainOf = (p: string) => GHALLA.find((g) => g.product === p)?.main ?? favourites.find((x) => x.product === p)?.byproduct ?? bpLists[p]?.[0] ?? p;

  // ─── Choices ─────────────────────────────────────────────────────────────────
  // There is no "All" circle: a product is always picked (the one we came from, else the first).
  const [product, setProduct] = useState<string | null>(() => focus?.product ?? products[0] ?? null);
  const [bp, setBp] = useState<string | null>(focus?.byproduct ?? null);
  const [scope, setScope] = useState<LocationScope>(PAKISTAN);
  const [period, setPeriod] = useState<Period>(() => presetPeriod("1w", null));
  useEffect(() => {
    // The joined day can come in after the period was set: keep the period inside it.
    if (floor && period.start < floor) setPeriod(period.kind === "custom" ? { ...period, start: floor > period.end ? period.end : floor } : presetPeriod(period.kind, floor));
  }, [floor]); // eslint-disable-line react-hooks/exhaustive-deps
  const [sheet, setSheet] = useState<null | "loc" | "period" | "range">(null);
  const [open, setOpen] = useState<number | null>(null);
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [collapsed, setCollapsed] = useState(false);
  const [, setSeenTick] = useState(0);
  const listRef = useRef<HTMLDivElement | null>(null);
  const headerRef = useRef<HTMLElement | null>(null);
  const fold = useRef(0);

  // WhatsApp's fold: once the list scrolls a little, the circles shrink up into a small overlapping cluster in
  // the title bar and the title fades; back near the top they open again. Each change is an eased transition
  // (FOLD_EASE) driven by a CSS variable (--fold, 0 or 1), so scrolling doesn't re-render the list.
  const onListScroll = (el: HTMLDivElement) => {
    // Room to scroll with the circles open; a short list doesn't fold (it would bounce open and shut).
    const room = el.scrollHeight - el.clientHeight + fold.current * CIRCLES_H;
    // Two thresholds, so it doesn't flicker open and shut around one point.
    const p = room < CIRCLES_H + 120 || el.scrollTop < 16 ? 0 : el.scrollTop > 64 ? 1 : fold.current;
    if (p === fold.current) return;
    fold.current = p;
    headerRef.current?.style.setProperty("--fold", String(p));
    setCollapsed(p === 1);
  };

  // The picked product's by-products (the ovals).
  const [bpLists, setBpLists] = useState<Record<string, string[]>>({});
  useEffect(() => {
    if (!product || bpLists[product]) return;
    let live = true;
    productByproducts(product).then(
      (l) => live && setBpLists((m) => ({ ...m, [product]: l })),
      () => live && setBpLists((m) => ({ ...m, [product]: [mainOf(product)] })),
    );
    return () => {
      live = false;
    };
  }, [product]); // eslint-disable-line react-hooks/exhaustive-deps
  const ovals = product ? bpLists[product] ?? [] : [];

  // ─── What to load ───────────────────────────────────────────────────────────
  const wanted: FeedItem[] = useMemo(() => {
    if (!product) return [...products.map((p) => feedItem(p, mainOf(p))), ...favourites.filter((x) => getDivisionForProduct(x.vertical, x.product) !== "Fertilizer").map((x) => feedItem(x.product, x.byproduct))];
    if (bp) return [feedItem(product, bp)];
    return (ovals.length ? ovals.slice(0, PER_PRODUCT) : [mainOf(product)]).map((b) => feedItem(product, b));
  }, [product, bp, ovals, products, favourites]); // eslint-disable-line react-hooks/exhaustive-deps

  const [ops, setOps] = useState<Bulletin[] | null>(null);
  useEffect(() => {
    let live = true;
    loadOpsBulletins().then((x) => live && setOps(x));
    return () => {
      live = false;
    };
  }, []);

  const [slots, setSlots] = useState<Record<string, Slot>>({});
  const slotKey = (x: FeedItem) => `${feedKey(x)}|${period.start}`;
  useEffect(() => {
    if (!ops) return;
    // Each result is kept under its own key, so it is stored whenever it arrives, even after the choices
    // changed (a re-run skips keys already loading, so dropping late results would leave them loading).
    for (const x of wanted) {
      const k = slotKey(x);
      if (slots[k]) continue;
      setSlots((s) => ({ ...s, [k]: "loading" }));
      loadFeed(x, ops, period.start).then(
        (r) => setSlots((s) => ({ ...s, [k]: r })),
        () => setSlots((s) => ({ ...s, [k]: "error" })),
      );
    }
  }, [ops, wanted, period.start]); // eslint-disable-line react-hooks/exhaustive-deps
  const result = (x: FeedItem) => {
    const s = slots[slotKey(x)];
    return s && s !== "loading" && s !== "error" ? s : null;
  };

  // Places the location filter offers, and each mandi's district (Ops' bulletins don't carry one).
  const places = useMemo(() => {
    const m = new Map<string, MarketRow>();
    for (const s of Object.values(slots)) if (s && s !== "loading" && s !== "error") for (const r of s.places) if (!m.has(normLoc(r.mandiName))) m.set(normLoc(r.mandiName), r);
    return m;
  }, [slots]);
  const inPlace = (b: Bulletin) => {
    if (scope.kind === "pakistan") return true;
    const row = places.get(normLoc(b.mandi)) ?? places.get(normLoc(`${b.mandi} Mandi`));
    return inScope({ mandiName: `${stripMandi(b.mandi)} Mandi`, district: b.district || row?.district || "", province: b.province || row?.province || "" } as MarketRow, scope);
  };

  // ─── The list ───────────────────────────────────────────────────────────────
  const list = useMemo(() => {
    const lists = wanted.map((x) => {
      const got = result(x)?.updates ?? [];
      // Opened from a rates screen: what it showed comes first, then the rest of that by-product's updates.
      if (focus && seed?.length && feedKey(x) === feedKey(focus)) return [...seed, ...got];
      return got;
    });
    // "All": Ops' bulletins on any by-product too; a product: those on its by-products.
    const opsHere = (ops ?? []).filter((b) => !product || (bp ? feedKey(b) === feedKey({ byproduct: bp }) : ovals.some((o) => feedKey({ byproduct: o }) === feedKey(b))));
    return mergeFeeds([...lists, opsHere]).filter((b) => b.date >= period.start && b.date <= period.end && inPlace(b));
  }, [wanted, slots, ops, seed, focus, product, bp, ovals, period, scope, places]); // eslint-disable-line react-hooks/exhaustive-deps
  const loading = !ops || wanted.some((x) => !slots[slotKey(x)] || slots[slotKey(x)] === "loading");
  const failed = !loading && !list.length && wanted.some((x) => slots[slotKey(x)] === "error");
  useEffect(() => setLimit(PAGE_SIZE), [product, bp, scope, period]);

  // Rings: a product has updates newer than the reader has looked at.
  const latestOf = (p: string) => {
    const r = result(feedItem(p, mainOf(p)));
    return r?.updates[0]?.date ?? "";
  };
  const unseen = (p: string) => {
    const d = latestOf(p);
    return !!d && d > seenDay(p);
  };

  const pickProduct = (p: string | null) => {
    if (p === product) return;
    setProduct(p);
    setBp(null);
    setOpen(null);
    if (p) markProductSeen(p, latestOf(p));
    setSeenTick((n) => n + 1);
    listRef.current?.scrollTo({ top: 0 });
  };

  // "See rates": the by-product's screen, on the rate type and attributes the update was worked out for.
  const openRates = (b: Bulletin) => {
    const x = wanted.find((y) => feedKey(y) === feedKey(b)) ?? (product ? feedItem(product, b.by_product) : null);
    if (!x) return null;
    const flt = result(x)?.filters;
    return () => {
      setOpen(null);
      push({
        id: "product-rates", vertical: x.vertical, product: x.product, byproduct: x.byproduct,
        initialRateType: flt?.rateType, initialMandi: b.mandi,
        initialVariety: flt?.attrs.variety, initialNewOld: flt?.attrs.newOld, initialColor: flt?.attrs.color,
        initialSpec: flt?.attrs.spec, initialCondition: flt?.attrs.quality, initialOrigin: flt?.attrs.origin,
      });
    };
  };

  // Circles: the picked product moves to the front, then the rest.
  const circles: string[] = product ? [product, ...products.filter((p) => p !== product)] : products;
  const locLabel = scope.kind === "pakistan" ? f.tx("All Pakistan", "پورا پاکستان") : tm(stripMandi(scope.label));
  const periodLabel = labelOf(period, f, floor);
  const shown = list.slice(0, limit);

  return (
    <div
      className="zm-product-rates flex flex-col h-full min-h-0 overflow-hidden screen-enter"
      dir={f.dir}
      style={{ position: "relative", background: C.ground, color: C.ink, fontFamily: f.font, width: "100%" }}
    >
      <header ref={headerRef} style={{ flexShrink: 0, background: C.surface, borderBottom: `1px solid ${C.lineSoft}` }}>
        <div style={{ position: "relative", display: "flex", alignItems: "center", gap: 12, minHeight: 44, padding: "8px 16px 2px", paddingTop: "max(10px, env(safe-area-inset-top, 10px))" }}>
          {onBack && (
            <IconButton label={f.tx("Back", "واپس")} onClick={onBack}>
              <Icon name="back" size={20} width={2.4} flip={f.ur} />
            </IconButton>
          )}
          <h1 style={{ flex: 1, minWidth: 0, margin: 0, paddingBlock: onBack ? 0 : 8, fontFamily: f.display, fontSize: 20, fontWeight: 800, lineHeight: f.ur ? 1.6 : 1.2, color: C.ink, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", opacity: "calc(1 - var(--fold, 0))" as unknown as number, transition: `opacity 220ms ease ${collapsed ? "0ms" : "160ms"}` }}>
            {f.tx("Ghalla mandi updates", "غلہ منڈی اپڈیٹس")}
          </h1>
          {/* Folded: the first circles, small and overlapping, in the middle of the title bar. Tap to open them again. */}
          <button
            type="button"
            tabIndex={collapsed ? 0 : -1}
            aria-hidden={!collapsed}
            aria-label={f.tx("Show products", "اجناس دکھائیں")}
            onClick={() => listRef.current?.scrollTo({ top: 0, behavior: "smooth" })}
            style={{
              all: "unset", cursor: "pointer", position: "absolute", left: "50%", bottom: 2, display: "flex", direction: "ltr",
              pointerEvents: collapsed ? "auto" : "none",
              opacity: "var(--fold, 0)" as unknown as number,
              transform: "translateX(-50%) translateY(calc((1 - var(--fold, 0)) * 26px)) scale(calc(0.55 + var(--fold, 0) * 0.45))",
              // Folding: the cluster comes in as the big circles shrink away; opening: it goes first.
              transition: `opacity 240ms ease ${collapsed ? "140ms" : "0ms"}, transform ${FOLD_MS}ms ${FOLD_EASE}`,
            }}
          >
            {circles.slice(0, 3).map((p, i) => (
              <span
                key={p}
                style={{
                  width: 46, height: 46, boxSizing: "border-box", borderRadius: "50%", marginLeft: i ? -14 : 0, zIndex: 3 - i, display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden",
                  background: p === product ? C.brandTint : C.surfaceAlt, border: `2px solid ${p === product ? C.brandDeep : unseen(p) ? C.brand : C.line}`, boxShadow: `0 0 0 2px ${C.surface}`,
                }}
              >
                <ProductIcon name={p} src={getProductPngIcon(p)} size={30} />
              </span>
            ))}
          </button>
        </div>

        {/* Product circles: fold up into the title bar while the list scrolls */}
        <div style={{ overflow: "hidden", height: `calc(${CIRCLES_H}px * (1 - var(--fold, 0)))`, transition: `height ${FOLD_MS}ms ${FOLD_EASE}` }}>
          <div
            className="zm-hide-scrollbar"
            role="tablist"
            aria-label={f.tx("Products", "اجناس")}
            style={{
              display: "flex", gap: 14, overflowX: "auto", padding: "10px 16px 6px",
              transformOrigin: "50% 0", transform: "translateY(calc(var(--fold, 0) * -36px)) scale(calc(1 - var(--fold, 0) * 0.45))",
              opacity: "calc(1 - var(--fold, 0))" as unknown as number,
              transition: `transform ${FOLD_MS}ms ${FOLD_EASE}, opacity 220ms ease ${collapsed ? "0ms" : "120ms"}`,
            }}
          >
            {circles.map((p) => (
              <Circle key={p} f={f} label={tc(p)} product={p} selected={p === product} ring={unseen(p)} onClick={() => pickProduct(p)} />
            ))}
          </div>
        </div>

        {/* The picked product's by-products */}
        {product && ovals.length > 1 && (
          <div className="zm-hide-scrollbar zm-fadein" role="tablist" aria-label={f.tx("By-products", "ضمنی مصنوعات")} style={{ display: "flex", gap: 8, overflowX: "auto", padding: "8px 16px 2px" }}>
            {[null, ...ovals].map((b) => (
              <Oval key={b ?? "all"} f={f} on={b === bp} label={b ? tc(b) : f.tx(`All ${tc(product)}`, `تمام ${tc(product)}`)} onClick={() => setBp(b)} />
            ))}
          </div>
        )}

        {/* Location and period, as on the rates screen */}
        <FilterBar
          f={f}
          parts={[
            { key: "loc", caption: f.tx("Location", "مقام"), value: locLabel, active: scope.kind !== "pakistan", onClick: () => setSheet("loc"), onClear: () => setScope(PAKISTAN) },
            { key: "period", caption: f.tx("Period", "مدت"), value: periodLabel, active: period.kind !== "1w", onClick: () => setSheet("period"), onClear: () => setPeriod(presetPeriod("1w", floor)) },
          ]}
        />
      </header>

      <div
        ref={listRef}
        className="zm-hide-scrollbar"
        onScroll={(e) => onListScroll(e.currentTarget)}
        style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: "4px 16px", paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 110px)" }}
      >
        {shown.map((b, i) => {
          const newDay = i === 0 || shown[i - 1].date !== b.date;
          return (
            <div key={`${b.id}|${feedKey(b)}|${b.mandi}|${b.date}`}>
              {newDay && <DayHeader f={f} day={b.date} />}
              <UpdateCard f={f} b={b} name={tc(b.by_product)} onOpen={() => setOpen(i)} />
            </div>
          );
        })}
        {list.length > shown.length && (
          <button type="button" onClick={() => setLimit((n) => n + PAGE_SIZE)} style={{ all: "unset", cursor: "pointer", display: "block", margin: "6px auto 0", padding: "10px 16px", fontSize: 13.5, fontWeight: 750, color: C.brand }}>
            {f.tx(`Show more (${list.length - shown.length})`, `مزید دکھائیں (${f.digits(list.length - shown.length)})`)}
          </button>
        )}
        {loading && [0, 1, 2].slice(0, list.length ? 1 : 3).map((n) => <SkeletonCard key={n} />)}
        {!loading && !list.length && (
          <div style={{ textAlign: "center", padding: "48px 24px", color: C.muted, fontSize: 14 }}>
            <Icon name="news" size={30} color={C.faint} />
            <div style={{ marginTop: 10, fontWeight: 700, color: C.ink2 }}>
              {failed ? f.tx("Could not load updates", "اپڈیٹس لوڈ نہیں ہو سکیں") : f.tx("No updates in this period", "اس مدت میں کوئی اپڈیٹ نہیں")}
            </div>
            <div style={{ marginTop: 4, lineHeight: f.lh }}>
              {failed
                ? f.tx("Check your connection and try again.", "انٹرنیٹ چیک کریں اور دوبارہ کوشش کریں۔")
                : floor && period.start <= floor
                  ? f.tx(`Your updates start from the day you joined, ${f.day(floor)}.`, `آپ کی اپڈیٹس آپ کے شامل ہونے کے دن، ${f.day(floor)} سے شروع ہوتی ہیں۔`)
                  : f.tx("Try a longer period or another place.", "لمبی مدت یا کوئی اور جگہ منتخب کریں۔")}
            </div>
          </div>
        )}
      </div>

      {open !== null && shown[open] && (
        <NewsArticleSheet f={f} news={shown} startIndex={open} onClose={() => setOpen(null)} onListen={(t) => speakText(t)} onOpenRates={openRates} nameOf={tc} />
      )}

      {sheet === "loc" && (
        <FilterLocationSheet
          f={f}
          tm={tm}
          rows={[...places.values()]}
          value={scope}
          onPick={(s) => {
            setScope(s);
            setSheet(null);
          }}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet === "period" && (
        <PeriodSheet
          f={f}
          value={period}
          floor={floor}
          onPick={(p) => {
            setPeriod(p);
            setSheet(null);
          }}
          onCustom={() => setSheet("range")}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet === "range" && (
        <RangeSheet
          f={f}
          dates={DATASET_DATES.filter((d) => !floor || d >= floor)}
          allowRange
          initialMode="range"
          value={{ start: period.start, end: period.end }}
          onApply={(r) => {
            setPeriod({ kind: "custom", start: floor && r.start < floor ? floor : r.start, end: r.end });
            setSheet(null);
          }}
          onClose={() => setSheet(null)}
        />
      )}
    </div>
  );
}

function labelOf(p: Period, f: Fmt, floor: string | null): string {
  if (p.kind === "1d") return f.tx(`Latest · ${f.day(p.end)}`, `تازہ · ${f.day(p.end)}`);
  if (p.kind === "1w") return f.tx("Last 7 days", "پچھلے 7 دن");
  if (p.kind === "1m") return f.tx("Last 30 days", "پچھلے 30 دن");
  if (p.kind === "joined") return f.tx(`Since ${f.day(floor ?? p.start)}`, `${f.day(floor ?? p.start)} سے`);
  return `${f.day(p.start)} – ${f.day(p.end)}`;
}

// ─── Pieces ─────────────────────────────────────────────────────────────────────

/** A product as a round picture with its name, like a WhatsApp status. */
function Circle({ f, label, product, selected, ring, onClick }: { f: Fmt; label: string; product: string | null; selected: boolean; ring: boolean; onClick: () => void }) {
  return (
    <motion.button
      layout
      transition={{ type: "spring", stiffness: 420, damping: 34 }}
      type="button"
      role="tab"
      aria-selected={selected}
      aria-label={ring ? f.tx(`${label}, new updates`, `${label}، نئی اپڈیٹس`) : label}
      onClick={onClick}
      style={{ all: "unset", cursor: "pointer", flexShrink: 0, width: 66, display: "flex", flexDirection: "column", alignItems: "center", gap: 5 }}
    >
      <span
        style={{
          width: 62, height: 62, borderRadius: "50%", boxSizing: "border-box", padding: 3, display: "flex",
          border: `2.5px solid ${selected ? C.brandDeep : ring ? C.brand : C.line}`,
          boxShadow: selected ? `0 0 0 3px ${C.brandTint}` : "none",
          transition: "border-color 200ms, box-shadow 200ms",
        }}
      >
        <span style={{ flex: 1, borderRadius: "50%", background: selected ? C.brandTint : C.surfaceAlt, display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
          {product ? (
            <ProductIcon name={product} src={getProductPngIcon(product)} size={36} />
          ) : (
            <Icon name="layers" size={24} color={selected ? C.brandDeep : C.ink2} />
          )}
        </span>
      </span>
      <span style={{ maxWidth: 66, fontSize: 12, fontWeight: selected ? 800 : 600, color: selected ? C.brandDeep : C.ink2, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", lineHeight: f.ur ? 1.6 : 1.2 }}>
        {label}
      </span>
    </motion.button>
  );
}

/** A by-product as an oval, like WhatsApp's filter chips. */
function Oval({ f, on, label, onClick }: { f: Fmt; on: boolean; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={on}
      onClick={onClick}
      style={{
        all: "unset", cursor: "pointer", flexShrink: 0, whiteSpace: "nowrap", padding: "7px 14px", borderRadius: 999,
        fontSize: 13, fontWeight: 700, fontFamily: f.font, lineHeight: f.ur ? 1.6 : 1.25,
        background: on ? C.brandTint : C.surface, color: on ? C.brandDeep : C.ink2, border: `1px solid ${on ? C.brandBorder : C.line}`,
      }}
    >
      {label}
    </button>
  );
}

/** Location and period in one rounded bar, drawn as the rates screen's filter rail. */
function FilterBar({ f, parts }: { f: Fmt; parts: { key: string; caption: string; value: string; active: boolean; onClick: () => void; onClear: () => void }[] }) {
  return (
    <div style={{ padding: "10px 16px 12px" }}>
      <div role="group" aria-label={f.tx("Filters", "فلٹر")} style={{ display: "flex", alignItems: "stretch", borderRadius: 16, background: C.surfaceAlt, border: `1px solid ${C.line}`, overflow: "hidden" }}>
        {parts.map((p, i) => (
          <div key={p.key} style={{ position: "relative", flex: "1 1 0", minWidth: 0, borderInlineStart: i ? `1px solid ${C.line}` : "none", background: p.active ? C.brandTint : "transparent", transition: "background 200ms" }}>
            <button
              type="button"
              onClick={p.onClick}
              aria-label={`${p.caption}: ${p.value}`}
              style={{ width: "100%", minHeight: 54, display: "flex", flexDirection: "column", alignItems: "flex-start", justifyContent: "center", gap: 1, padding: "4px 10px", paddingInlineEnd: p.active ? 28 : 10, border: "none", background: "transparent", fontFamily: f.font, textAlign: "start" }}
            >
              <span style={{ fontSize: 11, fontWeight: 500, color: p.active ? C.brandDeep : C.muted, lineHeight: 1.2 }}>{p.caption}</span>
              <span style={{ display: "flex", alignItems: "center", gap: 3, maxWidth: "100%" }}>
                <span style={{ fontSize: 13, fontWeight: 600, color: p.active ? C.brandDeep : C.ink, lineHeight: 1.25, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", minWidth: 0 }}>{p.value}</span>
                {!p.active && <Icon name="chevDown" size={10} width={2.6} color={C.faint} />}
              </span>
            </button>
            {p.active && (
              <button
                type="button"
                onClick={p.onClear}
                aria-label={f.tx(`Clear ${p.caption}`, `${p.caption} صاف کریں`)}
                style={{ position: "absolute", top: 0, bottom: 0, margin: "auto 0", insetInlineEnd: 4, width: 24, height: 24, padding: 0, border: "none", background: "transparent", display: "flex", alignItems: "center", justifyContent: "center" }}
              >
                <span style={{ width: 17, height: 17, borderRadius: 9, background: "rgba(8,127,99,0.16)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                  <Icon name="close" size={9} width={2.8} color={C.brandDeep} />
                </span>
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Period: the latest day, 7 or 30 days, since joining, or any dates. */
function PeriodSheet({ f, value, floor, onPick, onCustom, onClose }: { f: Fmt; value: Period; floor: string | null; onPick: (p: Period) => void; onCustom: () => void; onClose: () => void }) {
  const quick: { kind: "1d" | "1w" | "1m"; label: string; sub: string }[] = [
    { kind: "1d", label: f.tx("1D", "1 دن"), sub: f.tx("Latest day", "تازہ دن") },
    { kind: "1w", label: f.tx("1W", "1 ہفتہ"), sub: f.tx("7 days", "7 دن") },
    { kind: "1m", label: f.tx("1M", "1 مہینہ"), sub: f.tx("30 days", "30 دن") },
  ];
  const row: CSSProperties = { all: "unset", boxSizing: "border-box", cursor: "pointer", width: "100%", display: "flex", alignItems: "center", gap: 12, padding: "14px 4px", borderTop: `1px solid ${C.lineSoft}`, fontFamily: f.font };
  return (
    <BottomSheet onClose={onClose} title={f.tx("Period", "مدت")} dir={f.dir} font={f.font} display={f.display}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8, marginBottom: 12 }}>
        {quick.map((q) => {
          const on = value.kind === q.kind;
          return (
            <button
              key={q.kind}
              type="button"
              aria-pressed={on}
              onClick={() => onPick(presetPeriod(q.kind, floor))}
              style={{ all: "unset", boxSizing: "border-box", cursor: "pointer", textAlign: "center", padding: "12px 6px", borderRadius: 14, background: on ? C.brandTint : C.surfaceAlt, border: `1px solid ${on ? C.brandBorder : C.line}` }}
            >
              <div style={{ fontSize: 17, fontWeight: 800, color: on ? C.brandDeep : C.ink }}>{q.label}</div>
              <div style={{ fontSize: 12, color: on ? C.brandDeep : C.muted, marginTop: 2, lineHeight: f.lh }}>{q.sub}</div>
            </button>
          );
        })}
      </div>
      {floor && (
        <button type="button" onClick={() => onPick(presetPeriod("joined", floor))} style={row}>
          <Icon name="calendar" size={18} color={C.brand} />
          <span style={{ flex: 1, fontSize: 14.5, fontWeight: value.kind === "joined" ? 800 : 600, color: C.ink, lineHeight: f.lh }}>
            {f.tx(`Since you joined (${f.day(floor)})`, `شامل ہونے سے (${f.day(floor)})`)}
          </span>
        </button>
      )}
      <button type="button" onClick={onCustom} style={row}>
        <Icon name="calendar" size={18} color={C.brand} />
        <span style={{ flex: 1, fontSize: 14.5, fontWeight: value.kind === "custom" ? 800 : 600, color: C.ink, lineHeight: f.lh }}>
          {value.kind === "custom" ? `${f.day(value.start)} – ${f.day(value.end)}` : f.tx("Pick dates", "تاریخیں منتخب کریں")}
        </span>
        <Icon name="chevRight" size={16} color={C.faint} flip={f.ur} />
      </button>
      {floor && (
        <div style={{ fontSize: 12, color: C.muted, padding: "10px 4px 0", lineHeight: f.lh }}>
          {f.tx(`Your updates start from the day you joined, ${f.day(floor)}.`, `آپ کی اپڈیٹس آپ کے شامل ہونے کے دن، ${f.day(floor)} سے شروع ہوتی ہیں۔`)}
        </div>
      )}
    </BottomSheet>
  );
}

function DayHeader({ f, day }: { f: Fmt; day: string }) {
  return (
    <div style={{ fontSize: 12.5, fontWeight: 750, color: C.muted, padding: "14px 2px 8px", lineHeight: f.lh }}>
      {f.dayFullWeekdayYear ? f.dayFullWeekdayYear(day) : f.dayYear(day)}
    </div>
  );
}

/** One update, every one the same size: by-product and mandi, then the headline (no up or down arrows). */
function UpdateCard({ f, b, name, onOpen }: { f: Fmt; b: Bulletin; name: string; onOpen: () => void }) {
  const r = readIn(b, f.ur);
  return (
    <button
      type="button"
      onClick={onOpen}
      style={{ all: "unset", boxSizing: "border-box", display: "flex", alignItems: "center", gap: 10, width: "100%", cursor: "pointer", marginBottom: 8, padding: "12px 14px", background: C.surface, border: `1px solid ${C.line}`, borderRadius: 16 }}
    >
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 11.5, fontWeight: 800, letterSpacing: f.ur ? 0 : 0.5, textTransform: f.ur ? "none" : "uppercase", color: C.brand, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
          {name} <span style={{ color: C.faint }}>·</span> {f.ur ? b.mandi_ur || b.mandi : b.mandi}
        </div>
        <div
          style={{
            direction: r.ur ? "rtl" : "ltr", textAlign: r.ur ? "right" : "left", fontFamily: r.ur ? f.font : f.display,
            fontSize: 14.5, fontWeight: 750, lineHeight: r.ur ? 1.8 : 1.3, color: C.ink, marginTop: 3,
            display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden",
          }}
        >
          {r.headline}
        </div>
      </div>
      <Icon name="chevRight" size={17} color={C.faint} flip={f.ur} />
    </button>
  );
}

function SkeletonCard() {
  const bar = (w: string, h = 12) => <div style={{ width: w, height: h, borderRadius: 6, background: C.track, marginTop: 8 }} />;
  return (
    <div aria-hidden style={{ marginTop: 8, background: C.surface, border: `1px solid ${C.line}`, borderRadius: 16, padding: "10px 14px 14px" }}>
      {bar("35%", 10)}
      {bar("85%", 15)}
      {bar("40%", 10)}
    </div>
  );
}
