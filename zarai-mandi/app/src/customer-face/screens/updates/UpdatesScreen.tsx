// Updates page (bottom nav → Updates, or "View all" on a rates screen): Market Updates as a news page. Every
// product's updates in one list, newest day first, each opening as the same article the rates screen shows,
// with a link to that by-product's rates. No filters: it reads like a news site. A customer gets updates from
// the day they joined. Data: updatesFeed.ts (useMarketUpdates).
import { useEffect, useMemo, useState } from "react";

import { me } from "../../../lib/backend";
import { useLang } from "../../shared/i18n/LangProvider";
import type { RateItem, Screen } from "../../shared/types";
import { speakText } from "../../shared/voice";
import { makeFmt, type Fmt } from "../product-rates/format";
import { readIn, type Bulletin } from "../product-rates/mandiNews";
import { pkDay } from "../product-rates/mandiUpdates";
import { NewsArticleSheet } from "../product-rates/NewsBulletins";
import { C } from "../product-rates/theme";
import { Icon, IconButton } from "../product-rates/ui";
import "../product-rates/productRates.css";
import { feedKey, marketFeedItems, useMarketUpdates, type FeedItem } from "./updatesFeed";

/** Updates shown per day before its "See more". */
const PER_DAY = 3;
/** Days shown before "Show older updates". */
const DAYS_PAGE = 7;

/** The day the customer joined (Pakistan time), once known: their updates start there. */
export function useJoinedDay(): string | null {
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
  return floor;
}

/** "See rates": the by-product's rates screen, on the rate type and attributes the update was worked out for. */
export function ratesOpener(market: ReturnType<typeof useMarketUpdates>, push: (s: Screen) => void, close: () => void) {
  return (b: Bulletin) => {
    const hit = market.filtersOf(b);
    if (!hit) return null;
    const { item: x, filters: flt } = hit;
    return () => {
      close();
      push({
        id: "product-rates", vertical: x.vertical, product: x.product, byproduct: x.byproduct,
        initialRateType: flt?.rateType, initialMandi: b.mandi,
        initialVariety: flt?.attrs.variety, initialNewOld: flt?.attrs.newOld, initialColor: flt?.attrs.color,
        initialSpec: flt?.attrs.spec, initialCondition: flt?.attrs.quality, initialOrigin: flt?.attrs.origin,
      });
    };
  };
}

export function UpdatesScreen({
  focus,
  seed,
  favourites = [],
  onBack,
  push,
}: {
  /** Opened from this by-product's rates screen: its updates come first within each day. */
  focus?: FeedItem;
  /** What the rates screen showed for `focus`, before the updates worked out here. */
  seed?: Bulletin[];
  favourites?: RateItem[];
  /** Pushed over another screen (not the bottom nav tab): a back button. */
  onBack?: () => void;
  push: (s: Screen) => void;
}) {
  const { lang, tc } = useLang();
  const f = makeFmt(lang);
  const floor = useJoinedDay();
  const items = useMemo(() => marketFeedItems(favourites, focus), [favourites, focus]);
  const seeded = useMemo(() => (focus && seed?.length ? { item: focus, list: seed } : undefined), [focus, seed]);
  const market = useMarketUpdates(items, floor, seeded);
  const { list, loading, failed } = market;
  const [open, setOpen] = useState<number | null>(null);
  // Grouped by day (the list is newest day first): three per day until that day's "See more" is tapped.
  const days = useMemo(() => {
    const out: { day: string; items: Bulletin[] }[] = [];
    for (const b of list) {
      const last = out[out.length - 1];
      if (last && last.day === b.date) last.items.push(b);
      else out.push({ day: b.date, items: [b] });
    }
    return out;
  }, [list]);
  const [openDays, setOpenDays] = useState<Set<string>>(() => new Set());
  const [dayLimit, setDayLimit] = useState(DAYS_PAGE);
  const shownDays = days.slice(0, dayLimit).map((d) => ({ ...d, visible: openDays.has(d.day) ? d.items : d.items.slice(0, PER_DAY) }));
  // What the article sheet pages through: the updates on screen, in order.
  const shown = shownDays.flatMap((d) => d.visible);

  return (
    <div
      className="zm-product-rates flex flex-col h-full min-h-0 overflow-hidden screen-enter"
      dir={f.dir}
      style={{ position: "relative", background: C.ground, color: C.ink, fontFamily: f.font, width: "100%" }}
    >
      <header style={{ flexShrink: 0, background: C.surface, borderBottom: `1px solid ${C.lineSoft}` }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, minHeight: 44, padding: "8px 16px 10px", paddingTop: "max(10px, env(safe-area-inset-top, 10px))" }}>
          {onBack && (
            <IconButton label={f.tx("Back", "واپس")} onClick={onBack}>
              <Icon name="back" size={20} width={2.4} flip={f.ur} />
            </IconButton>
          )}
          <div style={{ flex: 1, minWidth: 0 }}>
            <h1 style={{ margin: 0, fontFamily: f.display, fontSize: 22, fontWeight: 800, lineHeight: f.ur ? 1.6 : 1.2, color: C.ink }}>
              {f.tx("Market Updates", "غلہ منڈی اپڈیٹس")}
            </h1>
          </div>
        </div>
      </header>

      <div
        className="zm-hide-scrollbar"
        data-tour="updates-list"
        style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: "4px 16px", paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 110px)" }}
      >
        {shownDays.map((d) => {
          const rest = d.items.length - d.visible.length;
          const expanded = openDays.has(d.day) && d.items.length > PER_DAY;
          return (
            <section key={d.day} aria-label={f.dayYear(d.day)}>
              <DayHeader f={f} day={d.day} />
              {d.visible.map((b) => (
                <UpdateCard key={`${b.id}|${feedKey(b)}|${b.mandi}|${b.date}`} f={f} b={b} name={tc(b.by_product)} onOpen={() => setOpen(shown.indexOf(b))} />
              ))}
              {(rest > 0 || expanded) && (
                <button
                  type="button"
                  aria-expanded={expanded}
                  onClick={(e) => {
                    if (!expanded) {
                      setOpenDays((s) => new Set(s).add(d.day));
                      return;
                    }
                    // See less: back to three, and bring the day's heading into view if it went off the top.
                    const section = e.currentTarget.closest("section");
                    setOpenDays((s) => {
                      const next = new Set(s);
                      next.delete(d.day);
                      return next;
                    });
                    requestAnimationFrame(() => {
                      if (section && section.getBoundingClientRect().top < 0) section.scrollIntoView({ behavior: "smooth", block: "start" });
                    });
                  }}
                  style={{ all: "unset", boxSizing: "border-box", cursor: "pointer", width: "100%", display: "flex", alignItems: "center", justifyContent: "center", gap: 6, padding: "10px 16px", marginBottom: 4, borderRadius: 14, background: C.brandTint, border: `1px solid ${C.brandBorder}`, fontSize: 13.5, fontWeight: 750, color: C.brandDeep, fontFamily: f.font, lineHeight: f.lh }}
                >
                  {expanded ? f.tx("See less", "کم دیکھیں") : f.tx(`See more (${rest})`, `مزید دیکھیں (${f.digits(rest)})`)}
                  <span style={{ display: "inline-flex", transform: expanded ? "rotate(180deg)" : undefined }}>
                    <Icon name="chevDown" size={13} width={2.6} color={C.brandDeep} />
                  </span>
                </button>
              )}
            </section>
          );
        })}
        {days.length > shownDays.length && (
          <button type="button" onClick={() => setDayLimit((n) => n + DAYS_PAGE)} style={{ all: "unset", cursor: "pointer", display: "block", margin: "10px auto 0", padding: "10px 16px", fontSize: 13.5, fontWeight: 750, color: C.brand }}>
            {f.tx("Show older updates", "پرانی اپڈیٹس دکھائیں")}
          </button>
        )}
        {loading && [0, 1, 2].slice(0, list.length ? 1 : 3).map((n) => <SkeletonCard key={n} />)}
        {!loading && !list.length && (
          <div style={{ textAlign: "center", padding: "48px 24px", color: C.muted, fontSize: 14 }}>
            <Icon name="news" size={30} color={C.faint} />
            <div style={{ marginTop: 10, fontWeight: 700, color: C.ink2 }}>
              {failed ? f.tx("Could not load updates", "اپڈیٹس لوڈ نہیں ہو سکیں") : f.tx("No market updates yet", "ابھی کوئی غلہ منڈی اپڈیٹ نہیں")}
            </div>
            <div style={{ marginTop: 4, lineHeight: f.lh }}>
              {failed
                ? f.tx("Check your connection and try again.", "انٹرنیٹ چیک کریں اور دوبارہ کوشش کریں۔")
                : f.tx("New updates will show here.", "نئی اپڈیٹس یہاں نظر آئیں گی۔")}
            </div>
          </div>
        )}
      </div>

      {open !== null && shown[open] && (
        <NewsArticleSheet f={f} news={shown} startIndex={open} onClose={() => setOpen(null)} onListen={(t) => speakText(t)} onOpenRates={ratesOpener(market, push, () => setOpen(null))} nameOf={tc} />
      )}
    </div>
  );
}

// ─── Pieces ─────────────────────────────────────────────────────────────────────

function DayHeader({ f, day }: { f: Fmt; day: string }) {
  return (
    <div style={{ fontSize: 12.5, fontWeight: 750, color: C.muted, padding: "14px 2px 8px", lineHeight: f.lh }}>
      {f.dayFullWeekdayYear ? f.dayFullWeekdayYear(day) : f.dayYear(day)}
    </div>
  );
}

/** One update, every one the same size: by-product and mandi, then the headline (no up or down arrows). */
export function UpdateCard({ f, b, name, onOpen }: { f: Fmt; b: Bulletin; name: string; onOpen: () => void }) {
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

export function SkeletonCard() {
  const bar = (w: string, h = 12) => <div style={{ width: w, height: h, borderRadius: 6, background: C.track, marginTop: 8 }} />;
  return (
    <div aria-hidden style={{ marginTop: 8, background: C.surface, border: `1px solid ${C.line}`, borderRadius: 16, padding: "10px 14px 14px" }}>
      {bar("35%", 10)}
      {bar("85%", 15)}
      {bar("40%", 10)}
    </div>
  );
}
