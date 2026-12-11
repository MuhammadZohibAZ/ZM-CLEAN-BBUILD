// Ghalla mandi updates as articles (data: mandiNews.ts): Ops' bulletins and each mandi update. Customers see
// "updates", never "news". Two placements on the rates screen:
//   • NewsBelowTable — an updates box at the end of the screen, every update the same size, then
//                      "View all ghalla mandi updates" (the Updates page);
//   • NewsSlider     — a floating card over the screen that slides through the headlines; tap to read.
// Both open NewsArticleSheet: the whole update in the reader's language, listen and share, and a way on to
// every update (the Updates page) or to the by-product's rates.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";

import { URDU_FONT } from "../../shared/i18n/LangProvider";
import { BODY_FONT, C, DISPLAY_FONT } from "./theme";
import type { Fmt } from "./format";
import { readIn, type Bulletin } from "./mandiNews";
import { BottomSheet, Icon, IconButton } from "./ui";

/** Place line: "Chishtian, Punjab" / "چشتیاں، پنجاب". */
const placeOf = (b: Bulletin, ur: boolean) =>
  ur
    ? [b.mandi_ur || b.mandi, b.province_ur || b.province].filter(Boolean).join("، ")
    : [b.mandi, b.province].filter(Boolean).join(", ");
const kickerOf = (b: Bulletin, ur: boolean) => (ur ? b.by_product_ur || b.by_product : b.by_product);
/** Text in its own language's font and direction (a story may be written only in the other language). */
const textStyle = (ur: boolean): CSSProperties => ({ direction: ur ? "rtl" : "ltr", fontFamily: ur ? URDU_FONT : BODY_FONT, lineHeight: ur ? 2.05 : 1.6, textAlign: ur ? "right" : "left" });
const headStyle = (ur: boolean): CSSProperties => ({ direction: ur ? "rtl" : "ltr", fontFamily: ur ? URDU_FONT : DISPLAY_FONT, lineHeight: ur ? 1.8 : 1.25, textAlign: ur ? "right" : "left" });

function Kicker({ b, f, nameOf }: { b: Bulletin; f: Fmt; nameOf?: (s: string) => string }) {
  return (
    <div style={{ fontSize: 11.5, fontWeight: 800, letterSpacing: f.ur ? 0 : 0.6, textTransform: f.ur ? "none" : "uppercase", color: C.brand }}>
      {nameOf ? nameOf(b.by_product) : kickerOf(b, f.ur)} <span style={{ color: C.faint }}>·</span> {f.ur ? b.mandi_ur || b.mandi : b.mandi}
    </div>
  );
}

// ─── Option 1: the updates box below the table ─────────────────────────────────

export function NewsBelowTable({ f, news, onOpen, onViewAll }: { f: Fmt; news: Bulletin[]; onOpen: (i: number) => void; onViewAll?: () => void }) {
  const [all, setAll] = useState(false);
  if (!news.length) return onViewAll ? <section style={{ margin: "18px 16px 0" }}><ViewAllButton f={f} onClick={onViewAll} /></section> : null;
  // With "View all" (the Updates page) the box keeps to a few; otherwise it opens out here.
  const cap = onViewAll ? 4 : 3;
  const shown = all ? news : news.slice(0, cap);
  return (
    <section data-zm-updates-box aria-label={f.tx("Ghalla mandi updates", "غلہ منڈی اپڈیٹس")} style={{ margin: "18px 16px 0", direction: f.dir, fontFamily: f.font }}>
      <h2
        style={{
          margin: "0 0 10px", fontFamily: f.display, fontSize: 18, fontWeight: 800, color: C.ink, lineHeight: f.ur ? 1.7 : 1.25,
          display: "flex", alignItems: "center", gap: 8, whiteSpace: "nowrap", overflow: "hidden", minWidth: 0,
        }}
      >
        <Icon name="news" size={20} color={C.brand} />
        <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{f.tx("Ghalla mandi updates", "غلہ منڈی اپڈیٹس")}</span>
      </h2>

      {/* Every update the same: by-product and mandi, headline, date */}
      <div style={{ background: C.surface, border: `1px solid ${C.line}`, borderRadius: 18, overflow: "hidden" }}>
        {shown.map((b, k) => {
          const r = readIn(b, f.ur);
          return (
            <button
              key={b.id}
              type="button"
              onClick={() => onOpen(k)}
              style={{ all: "unset", boxSizing: "border-box", cursor: "pointer", display: "flex", gap: 12, alignItems: "center", width: "100%", padding: "12px 16px", borderTop: k ? `1px solid ${C.lineSoft}` : "none" }}
            >
              <div style={{ flex: 1, minWidth: 0 }}>
                <Kicker b={b} f={f} />
                <div style={{ ...headStyle(r.ur), fontSize: 14.5, fontWeight: 700, color: C.ink, marginTop: 3 }}>{r.headline}</div>
                <div style={{ fontSize: 12, color: C.muted, marginTop: 3 }}>{f.dayYear(b.date)}</div>
              </div>
              <Icon name="chevRight" size={17} color={C.faint} flip={f.ur} />
            </button>
          );
        })}
      </div>
      {news.length > cap && !onViewAll && (
        <button type="button" onClick={() => setAll((x) => !x)} style={{ all: "unset", cursor: "pointer", display: "block", margin: "10px auto 0", fontSize: 13, fontWeight: 700, color: C.brand }}>
          {all ? f.tx("Show fewer", "کم دکھائیں") : f.tx(`All ${news.length} updates`, `تمام ${f.digits(news.length)} اپڈیٹس`)}
        </button>
      )}
      {onViewAll && <ViewAllButton f={f} onClick={onViewAll} />}
    </section>
  );
}

/** Opens the Updates page: every by-product's ghalla mandi updates. */
function ViewAllButton({ f, onClick }: { f: Fmt; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        all: "unset", boxSizing: "border-box", cursor: "pointer", width: "100%", marginTop: 10, minHeight: 50, padding: "10px 16px",
        display: "flex", alignItems: "center", justifyContent: "center", gap: 8, borderRadius: 16,
        background: C.brandTint, border: `1px solid ${C.line}`, color: C.brandDeep, fontSize: 14.5, fontWeight: 800, fontFamily: f.font,
      }}
    >
      {f.tx("View all ghalla mandi updates", "غلہ منڈی کی تمام اپڈیٹس دیکھیں")}
      <Icon name="arrowRight" size={16} color={C.brandDeep} flip={f.ur} />
    </button>
  );
}

// ─── Option 2: the floating updates slider ──────────────────────────────────────

/** A floating card above the bottom nav sliding through the headlines; tap to read, × to hide. */
export function NewsSlider({ f, news, onOpen, onHide }: { f: Fmt; news: Bulletin[]; onOpen: (i: number) => void; onHide: () => void }) {
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (news.length < 2 || paused) return;
    const t = setInterval(() => setI((x) => (x + 1) % news.length), 4500);
    return () => clearInterval(t);
  }, [news.length, paused]);

  // just above the app's floating bottom nav, as the other floating pills
  const box = useRef<HTMLDivElement>(null);
  const [navGap, setNavGap] = useState<number | null>(null);
  useLayoutEffect(() => {
    const measure = () => {
      const shell = document.querySelector(".zm-bottom-nav-shell");
      const parent = box.current?.offsetParent;
      if (!shell || !parent) return setNavGap(null);
      const bars = [...shell.querySelectorAll("*")].map((e) => e.getBoundingClientRect()).filter((r) => r.height > 30 && r.width > 0);
      if (!bars.length) return setNavGap(null);
      setNavGap(Math.max(0, parent.getBoundingClientRect().bottom - Math.min(...bars.map((r) => r.top))));
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  if (!news.length) return null;
  const b = news[i % news.length];
  const r = readIn(b, f.ur);
  return (
    <div
      ref={box}
      className="zm-upd-pill-in"
      style={{ position: "absolute", left: 12, right: 12, bottom: navGap ? navGap + 10 : "calc(env(safe-area-inset-bottom, 0px) + 14px)", zIndex: 30, direction: f.dir, fontFamily: f.font }}
      onPointerEnter={() => setPaused(true)}
      onPointerLeave={() => setPaused(false)}
    >
      <div
        role="button"
        tabIndex={0}
        aria-label={f.tx(`Mandi update: ${r.headline}. Tap to read.`, `منڈی اپڈیٹ: ${r.headline}۔ پڑھنے کے لیے ٹیپ کریں۔`)}
        onClick={() => onOpen(i % news.length)}
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && onOpen(i % news.length)}
        style={{
          cursor: "pointer", display: "flex", alignItems: "center", gap: 10, padding: "10px 8px 10px 12px",
          background: "rgba(15,26,23,0.94)", color: "#fff", borderRadius: 18, boxShadow: "0 10px 28px rgba(7,40,33,0.28)",
          backdropFilter: "blur(10px)", WebkitBackdropFilter: "blur(10px)",
        }}
      >
        <span style={{ flexShrink: 0, fontSize: 10.5, fontWeight: 850, letterSpacing: f.ur ? 0 : 0.8, background: "#E0A100", color: "#1B1400", borderRadius: 7, padding: "4px 7px" }}>
          {f.tx("UPDATE", "اپڈیٹ")}
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div key={b.id} className="zm-news-slide" style={{ ...headStyle(r.ur), fontSize: 13.5, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", lineHeight: r.ur ? 1.9 : 1.3 }}>
            {r.headline}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 2, fontSize: 11, color: "rgba(255,255,255,0.66)" }}>
            <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{placeOf(b, f.ur)} · {f.day(b.date)}</span>
            {news.length > 1 && (
              <span style={{ display: "inline-flex", gap: 3, marginInlineStart: "auto" }} aria-hidden>
                {news.slice(0, 6).map((x, k) => (
                  <span key={x.id} style={{ width: k === i % news.length ? 12 : 5, height: 5, borderRadius: 3, background: k === i % news.length ? "#fff" : "rgba(255,255,255,0.35)", transition: "width .25s" }} />
                ))}
              </span>
            )}
          </div>
        </div>
        <button
          type="button"
          aria-label={f.tx("Hide updates", "اپڈیٹس چھپائیں")}
          onClick={(e) => {
            e.stopPropagation();
            onHide();
          }}
          style={{ all: "unset", cursor: "pointer", flexShrink: 0, width: 30, height: 30, display: "grid", placeItems: "center", borderRadius: 10 }}
        >
          <Icon name="close" size={16} color="rgba(255,255,255,0.75)" />
        </button>
      </div>
    </div>
  );
}

// ─── The article ─────────────────────────────────────────────────────────────

export function NewsArticleSheet({
  f,
  news,
  startIndex,
  onClose,
  onListen,
  onOpenRates,
  onViewAll,
  nameOf,
}: {
  f: Fmt;
  news: Bulletin[];
  startIndex: number;
  onClose: () => void;
  onListen: (text: string) => void;
  /** The Updates page: a link to this update's by-product rates (null when it has none). */
  onOpenRates?: (b: Bulletin) => (() => void) | null;
  /** The rates screen: "View all updates" opens the Updates page. */
  onViewAll?: () => void;
  /** The by-product's name as the app shows it ("Phutti Grade A" → "Seed Cotton Grade A"). */
  nameOf?: (s: string) => string;
}) {
  // One update per sheet: the reader goes back to the list, or to every update ("View all updates").
  const b = news[Math.min(Math.max(0, startIndex), news.length - 1)];
  const r = readIn(b, f.ur);
  const x = b.facts ?? {};
  const ahead = !!x.outlook?.change;
  const openRates = onOpenRates?.(b) ?? null;

  const share = async () => {
    const text = `${r.headline}\n${placeOf(b, r.ur)} · ${b.date}\n\n${r.text}\n\n${f.tx("Zarai Mandi", "زرعی منڈی")}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: r.headline, text });
        return;
      }
    } catch {
      return;
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener");
  };

  return (
    <BottomSheet
      onClose={onClose}
      title={f.tx("Ghalla mandi update", "غلہ منڈی اپڈیٹ")}
      dir={f.dir}
      font={f.font}
      display={f.display}
      action={
        <div style={{ display: "flex", gap: 6 }}>
          <IconButton label={f.tx("Listen", "سنیں")} onClick={() => onListen(`${r.headline}. ${r.text}`)}>
            <Icon name="speaker" size={19} color={C.brand} />
          </IconButton>
          <IconButton label={f.tx("Share", "شیئر کریں")} onClick={share}>
            <Icon name="share" size={18} color={C.ink2} />
          </IconButton>
        </div>
      }
      footer={
        onViewAll || openRates ? (
          <div style={{ display: "flex", gap: 10, flex: 1, width: "100%" }}>
            {openRates && (
              <button type="button" onClick={openRates} style={navBtn(false, !onViewAll)}>
                {f.tx(`See ${nameOf ? nameOf(b.by_product) : kickerOf(b, false)} rates`, `${nameOf ? nameOf(b.by_product) : kickerOf(b, true)} کے ریٹ دیکھیں`)}
              </button>
            )}
            {onViewAll && (
              <button type="button" onClick={onViewAll} style={navBtn(false, true)}>
                {f.tx("View all updates", "تمام اپڈیٹس دیکھیں")}
              </button>
            )}
          </div>
        ) : undefined
      }
    >
      <article key={b.id} className="zm-tab-in" style={{ padding: "4px 2px 12px" }}>
        <h1 style={{ ...headStyle(r.ur), margin: "2px 0 8px", fontSize: 22, fontWeight: 850, color: C.ink, letterSpacing: r.ur ? 0 : -0.3 }}>{r.headline}</h1>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6, fontSize: 12.5, color: C.muted, marginBottom: 14 }}>
          <Icon name="pin" size={14} color={C.muted} />
          <span>{placeOf(b, f.ur)}</span>
          <span>·</span>
          <span>{f.dayFullWeekdayYear ? f.dayFullWeekdayYear(b.date) : f.dayYear(b.date)}</span>
        </div>

        {r.otherLanguage && (
          <div style={{ fontSize: 12, color: C.muted, marginBottom: 6 }}>{f.tx("This update is in Urdu.", "یہ اپڈیٹ انگریزی میں ہے۔")}</div>
        )}
        <p style={{ ...textStyle(r.ur), margin: 0, fontSize: 15.5, color: C.ink, whiteSpace: "pre-wrap" }}>{r.text}</p>

        {(x.top_buyer || x.top_seller) && (
          <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 16, paddingTop: 12, borderTop: `1px solid ${C.lineSoft}` }}>
            {x.top_buyer && <Line icon="store" label={f.tx("Largest buyer last week", "گزشتہ ہفتے سب سے بڑا خریدار")} value={f.ur ? x.top_buyer_ur || x.top_buyer : x.top_buyer} />}
            {x.top_seller && <Line icon="truck" label={f.tx("Major seller", "بڑا فروخت کنندہ")} value={f.ur ? x.top_seller_ur || x.top_seller : x.top_seller} />}
          </div>
        )}

        {/* The next-week price in the text is an estimate: say so, briefly. */}
        {ahead && (
          <div style={{ fontSize: 12, color: C.muted, marginTop: 14 }}>{f.tx("Next week's expected price is an estimate, not guaranteed.", "اگلے ہفتے کا متوقع ریٹ اندازہ ہے، یقینی نہیں۔")}</div>
        )}
      </article>
    </BottomSheet>
  );
}

function Line({ icon, label, value }: { icon: "store" | "truck"; label: string; value: string }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13.5 }}>
      <Icon name={icon} size={16} color={C.muted} />
      <span style={{ color: C.muted }}>{label}:</span>
      <b style={{ color: C.ink }}>{value}</b>
    </div>
  );
}

const navBtn = (off: boolean, primary = false): CSSProperties => ({
  flex: 1, height: 44, borderRadius: 14, border: primary ? "none" : `1px solid ${C.line}`, cursor: off ? "default" : "pointer",
  background: primary ? (off ? C.track : C.brand) : C.surface, color: primary ? (off ? C.faint : "#fff") : off ? C.faint : C.ink,
  fontWeight: 750, fontSize: 14, fontFamily: "inherit", whiteSpace: "nowrap", padding: "0 14px",
});
