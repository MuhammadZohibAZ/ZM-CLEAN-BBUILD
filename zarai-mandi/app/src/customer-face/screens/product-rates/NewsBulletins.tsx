// Mandi news on the rates screen (data: mandiNews.ts): Ops' bulletins as news articles. Two placements to test:
//   • NewsBelowTable — a news box at the end of the screen: the newest story large, the rest as headlines;
//   • NewsSlider     — a floating card over the screen that slides through the headlines; tap to read.
// Both open NewsArticleSheet: the whole bulletin in the reader's language, its figures as facts, the outlook
// set apart as an estimate, listen and share, and the next story a swipe away.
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
const minutes = (text: string) => Math.max(1, Math.round(text.split(/\s+/).length / 180));

function Kicker({ b, f }: { b: Bulletin; f: Fmt }) {
  return (
    <div style={{ fontSize: 11.5, fontWeight: 800, letterSpacing: f.ur ? 0 : 0.6, textTransform: f.ur ? "none" : "uppercase", color: C.brand }}>
      {kickerOf(b, f.ur)} <span style={{ color: C.faint }}>·</span> {f.ur ? b.mandi_ur || b.mandi : b.mandi}
    </div>
  );
}

// ─── Option 1: the news box below the table ─────────────────────────────────

export function NewsBelowTable({ f, news, onOpen }: { f: Fmt; news: Bulletin[]; onOpen: (i: number) => void }) {
  const [all, setAll] = useState(false);
  if (!news.length) return null;
  const [lead, ...rest] = news;
  const leadText = readIn(lead, f.ur);
  const more = all ? rest : rest.slice(0, 3);
  return (
    <section aria-label={f.tx("Mandi news", "منڈی خبریں")} style={{ margin: "18px 16px 0", direction: f.dir, fontFamily: f.font }}>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", marginBottom: 10 }}>
        <h2 style={{ margin: 0, fontFamily: f.display, fontSize: 19, fontWeight: 800, color: C.ink, display: "flex", alignItems: "center", gap: 8 }}>
          <Icon name="news" size={20} color={C.brand} />
          {f.tx("Mandi news", "منڈی خبریں")}
        </h2>
        <span style={{ fontSize: 12, color: C.muted }}>{f.tx("From the Zarai Mandi team", "زرعی منڈی ٹیم کی طرف سے")}</span>
      </div>

      {/* The newest story, large */}
      <button
        type="button"
        onClick={() => onOpen(0)}
        style={{ all: "unset", display: "block", width: "100%", boxSizing: "border-box", cursor: "pointer", background: C.surface, border: `1px solid ${C.line}`, borderRadius: 18, overflow: "hidden" }}
      >
        <div style={{ height: 5, background: `linear-gradient(90deg, ${C.brand}, #B9DCCB)` }} />
        <div style={{ padding: "14px 16px 16px" }}>
          <Kicker b={lead} f={f} />
          <div style={{ ...headStyle(leadText.ur), fontSize: 18.5, fontWeight: 800, color: C.ink, margin: "6px 0 8px" }}>{leadText.headline}</div>
          <p
            style={{
              ...textStyle(leadText.ur), margin: 0, fontSize: 14, color: C.ink2,
              display: "-webkit-box", WebkitLineClamp: 3, WebkitBoxOrient: "vertical", overflow: "hidden",
            }}
          >
            {leadText.text}
          </p>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 12, fontSize: 12, color: C.muted }}>
            <span>{f.dayYear(lead.date)} · {f.tx(`${minutes(leadText.text)} min read`, `${f.digits(minutes(leadText.text))} منٹ`)}</span>
            <span style={{ color: C.brand, fontWeight: 750, display: "inline-flex", alignItems: "center", gap: 4 }}>
              {f.tx("Read", "پڑھیں")} <Icon name="arrowRight" size={15} color={C.brand} flip={f.ur} />
            </span>
          </div>
        </div>
      </button>

      {/* Other stories, as headlines */}
      {more.length > 0 && (
        <div style={{ marginTop: 10, background: C.surface, border: `1px solid ${C.line}`, borderRadius: 18 }}>
          {more.map((b, k) => {
            const r = readIn(b, f.ur);
            return (
              <button
                key={b.id}
                type="button"
                onClick={() => onOpen(k + 1)}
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
      )}
      {rest.length > 3 && (
        <button type="button" onClick={() => setAll((x) => !x)} style={{ all: "unset", cursor: "pointer", display: "block", margin: "10px auto 0", fontSize: 13, fontWeight: 700, color: C.brand }}>
          {all ? f.tx("Show fewer", "کم دکھائیں") : f.tx(`All ${news.length} stories`, `تمام ${f.digits(news.length)} خبریں`)}
        </button>
      )}
    </section>
  );
}

// ─── Option 2: the floating news slider ──────────────────────────────────────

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
        aria-label={f.tx(`Mandi news: ${r.headline}. Tap to read.`, `منڈی خبر: ${r.headline}۔ پڑھنے کے لیے ٹیپ کریں۔`)}
        onClick={() => onOpen(i % news.length)}
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && onOpen(i % news.length)}
        style={{
          cursor: "pointer", display: "flex", alignItems: "center", gap: 10, padding: "10px 8px 10px 12px",
          background: "rgba(15,26,23,0.94)", color: "#fff", borderRadius: 18, boxShadow: "0 10px 28px rgba(7,40,33,0.28)",
          backdropFilter: "blur(10px)", WebkitBackdropFilter: "blur(10px)",
        }}
      >
        <span style={{ flexShrink: 0, fontSize: 10.5, fontWeight: 850, letterSpacing: f.ur ? 0 : 0.8, background: "#E0A100", color: "#1B1400", borderRadius: 7, padding: "4px 7px" }}>
          {f.tx("NEWS", "خبر")}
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
          aria-label={f.tx("Hide news", "خبریں چھپائیں")}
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
}: {
  f: Fmt;
  news: Bulletin[];
  startIndex: number;
  onClose: () => void;
  onListen: (text: string) => void;
}) {
  const [i, setI] = useState(Math.min(Math.max(0, startIndex), news.length - 1));
  const b = news[i];
  const r = readIn(b, f.ur);
  const x = b.facts ?? {};
  const o = x.outlook;
  const bag = x.bag_kg ? f.tx(` (${x.bag_kg} kg bags)`, ` (${f.digits(x.bag_kg)} کلو بوریاں)`) : "";

  // swipe to the next story (mirrored in Urdu)
  const touch = useRef<{ x: number; y: number } | null>(null);
  const go = (n: number) => n >= 0 && n < news.length && setI(n);
  const onTouchEnd = (e: React.TouchEvent) => {
    const s = touch.current;
    touch.current = null;
    if (!s) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - s.x, dy = t.clientY - s.y;
    if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.3) return;
    go(i + ((f.ur ? dx > 0 : dx < 0) ? 1 : -1));
  };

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

  const facts: { label: string; value: string; ltr?: boolean }[] = [];
  if (x.rate_min != null && x.rate_max != null)
    facts.push({ label: f.tx(`Rate per ${x.unit_kg ?? 40} kg`, `ریٹ فی ${f.digits(x.unit_kg ?? 40)} کلو`), value: `${f.rs(x.rate_min)} – ${f.num(x.rate_max)}` });
  if (x.moisture) facts.push({ label: f.tx("Moisture", "نمی"), value: `${x.moisture.replace(/\s*-\s*/, "–")}%`, ltr: true });
  if (x.arrivals) facts.push({ label: f.tx("Arrivals that day", "اس دن آمد"), value: f.tx(`${f.num(x.arrivals)} bags`, `${f.num(x.arrivals)} بوریاں`) });
  if (x.week_arrivals) facts.push({ label: f.tx("Last week", "گزشتہ ہفتہ"), value: f.tx(`${f.num(x.week_arrivals)} bags`, `${f.num(x.week_arrivals)} بوریاں`) });

  return (
    <BottomSheet
      onClose={onClose}
      title={f.tx("Mandi news", "منڈی خبریں")}
      subtitle={news.length > 1 ? f.tx(`Story ${i + 1} of ${news.length}`, `خبر ${f.digits(i + 1)} از ${f.digits(news.length)}`) : undefined}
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
        news.length > 1 ? (
          <div style={{ display: "flex", gap: 10, flex: 1, width: "100%" }}>
            <button type="button" disabled={i === 0} onClick={() => go(i - 1)} style={navBtn(i === 0)}>{f.tx("Newer", "نئی خبر")}</button>
            <button type="button" disabled={i === news.length - 1} onClick={() => go(i + 1)} style={navBtn(i === news.length - 1, true)}>{f.tx("Older story", "پرانی خبر")}</button>
          </div>
        ) : undefined
      }
    >
      <article
        key={b.id}
        className="zm-tab-in"
        onTouchStart={(e) => (touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY })}
        onTouchEnd={onTouchEnd}
        style={{ padding: "4px 2px 12px" }}
      >
        <Kicker b={b} f={f} />
        <h1 style={{ ...headStyle(r.ur), margin: "6px 0 8px", fontSize: 22, fontWeight: 850, color: C.ink, letterSpacing: r.ur ? 0 : -0.3 }}>{r.headline}</h1>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6, fontSize: 12.5, color: C.muted, marginBottom: 14 }}>
          <Icon name="pin" size={14} color={C.muted} />
          <span>{placeOf(b, f.ur)}</span>
          <span>·</span>
          <span>{f.dayFullWeekdayYear ? f.dayFullWeekdayYear(b.date) : f.dayYear(b.date)}</span>
        </div>

        {facts.length > 0 && (
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 16 }}>
            {facts.map((x2) => (
              <div key={x2.label} style={{ background: C.surfaceAlt, border: `1px solid ${C.lineSoft}`, borderRadius: 14, padding: "10px 12px" }}>
                <div style={{ fontSize: 11.5, color: C.muted, fontWeight: 600 }}>{x2.label}</div>
                <div style={{ fontSize: 15.5, fontWeight: 800, color: C.ink, marginTop: 2 }}>{x2.ltr ? <bdi dir="ltr">{x2.value}</bdi> : x2.value}</div>
              </div>
            ))}
          </div>
        )}

        {r.otherLanguage && (
          <div style={{ fontSize: 12, color: C.muted, marginBottom: 6 }}>{f.tx("This story is in Urdu.", "یہ خبر انگریزی میں ہے۔")}</div>
        )}
        <p style={{ ...textStyle(r.ur), margin: 0, fontSize: 15.5, color: C.ink, whiteSpace: "pre-wrap" }}>{r.text}</p>

        {(x.top_buyer || x.top_seller) && (
          <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 16, paddingTop: 12, borderTop: `1px solid ${C.lineSoft}` }}>
            {x.top_buyer && <Line icon="store" label={f.tx("Largest buyer last week", "گزشتہ ہفتے سب سے بڑا خریدار")} value={f.ur ? x.top_buyer_ur || x.top_buyer : x.top_buyer} />}
            {x.top_seller && <Line icon="truck" label={f.tx("Major seller", "بڑا فروخت کنندہ")} value={f.ur ? x.top_seller_ur || x.top_seller : x.top_seller} />}
          </div>
        )}

        {o && o.change ? (
          <div style={{ marginTop: 16, background: "#FFF8E6", border: "1px solid #F1DDA6", borderRadius: 16, padding: "12px 14px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5, fontWeight: 800, color: "#8A6100" }}>
              <Icon name="trend" size={17} color="#8A6100" flip={f.ur || o.change < 0} />
              {f.tx("Outlook", "آئندہ کا اندازہ")}
              {o.days_from || o.days_to ? (
                <span style={{ fontWeight: 600 }}>
                  · {f.tx(`next ${[o.days_from, o.days_to].filter(Boolean).join("–")} days`, `آئندہ ${[o.days_from, o.days_to].filter(Boolean).map((d) => f.digits(d!)).join(" سے ")} دن`)}
                </span>
              ) : null}
            </div>
            <div style={{ fontSize: 17, fontWeight: 850, color: C.ink, marginTop: 4 }}>
              {o.change > 0 ? "▲" : "▼"} {f.tx(`about Rs ${f.num(Math.abs(o.change))} ${o.change > 0 ? "up" : "down"}`, `تقریباً ${f.num(Math.abs(o.change))} روپے ${o.change > 0 ? "اضافہ" : "کمی"}`)}
              {o.target ? <span style={{ color: C.ink2, fontWeight: 700 }}>{f.tx(` · to about Rs ${f.num(o.target)}`, ` · تقریباً ${f.num(o.target)} روپے تک`)}</span> : null}
            </div>
            {(f.ur ? o.reason_ur || o.reason : o.reason) && (
              <div style={{ fontSize: 13, color: C.ink2, marginTop: 4 }}>{/^[A-Z]/.test(o.reason ?? "")
                  ? // A whole sentence (the next-week price's reason, or a condition): as written.
                    f.tx(o.reason!, o.reason_ur || o.reason!)
                  : f.tx(`Because of ${o.reason}`, `${o.reason_ur || o.reason} کی وجہ سے`)}</div>
            )}
            <div style={{ fontSize: 11.5, color: C.muted, marginTop: 6 }}>{f.tx("An estimate by the Zarai Mandi team. Not guaranteed.", "زرعی منڈی ٹیم کا اندازہ۔ یقینی نہیں۔")}</div>
          </div>
        ) : null}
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
