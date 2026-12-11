// Entry points for mandi updates used by the demo Versions 2–4 (updatesVariant.ts):
// a floating pill (2), the Updates tab (3) and a chip inside the mandi update
// sheet (4). All of them render the same MandiUpdate records that drive the
// title line (Version 1), with the same read/unread state.

import { useLayoutEffect, useRef, useState } from "react";

import { stripMandi, type Fmt } from "./format";
import type { MandiUpdate } from "./mandiUpdates";
import { C } from "./theme";
import { Icon, type IconName } from "./ui";

const DAY_MS = 86_400_000;
const isDayBefore = (a: string, b: string) => Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`) === DAY_MS;

type Kind = "rate" | "moisture" | "arrival";
const KIND_STYLE: Record<Kind, { icon: IconName; color: string; tint: string }> = {
  rate: { icon: "trend", color: C.up, tint: C.upTint },
  moisture: { icon: "drop", color: "#1D5FA8", tint: "#E7F0FA" },
  arrival: { icon: "truck", color: "#B4470B", tint: "#FCEEE4" },
};

/**
 * One update as a card line: what changed most at that mandi (the rate if it
 * moved, else arrivals, else moisture), with the day's rate range.
 */
export function describeUpdate(f: Fmt, tm: (s: string) => string, u: MandiUpdate) {
  const place = stripMandi(u.mandiName);
  const mandi = f.tx(`${place} Mandi`, `${tm(place)} منڈی`);
  const range = f.tx(`Rs ${f.num(u.min)} – ${f.num(u.max)}`, `${f.rs(u.min)} – ${f.num(u.max)}`);
  const moved = u.change !== null && Math.abs(u.change) >= 1;
  const kind: Kind = moved || u.change === null ? "rate" : u.arrival > 0 ? "arrival" : u.moisture ? "moisture" : "rate";
  const vs = u.prevDate ? (isDayBefore(u.prevDate, u.date) ? f.tx("yesterday", "کل") : f.day(u.prevDate)) : "";
  let what: string;
  let detail: string;
  if (kind === "rate" && moved) {
    const up = (u.change as number) > 0;
    what = f.tx(up ? "rate up" : "rate down", up ? "ریٹ میں اضافہ" : "ریٹ میں کمی");
    detail = `${range} · ${up ? "▲" : "▼"} ${f.tx(`Rs ${f.num(Math.abs(u.change as number))} vs ${vs}`, `${f.rs(Math.abs(u.change as number))} ${vs} کے مقابلے`)}`;
  } else if (kind === "rate") {
    what = f.tx("new rate", "نیا ریٹ");
    detail = `${range} · ${f.tx("first report this week", "اس ہفتے کی پہلی رپورٹ")}`;
  } else if (kind === "arrival") {
    what = f.tx("arrivals", "آمد");
    detail = `${range} · ${f.tx(`${f.num(u.arrival)} bags arrived`, `${f.num(u.arrival)} بوریاں آئیں`)}`;
  } else {
    what = f.tx("moisture", "نمی");
    detail = `${range} · ${f.tx(`moisture ${u.moisture}`, `نمی ${f.digits(u.moisture)}`)}`;
  }
  return { kind, title: `${mandi} · ${what}`, detail };
}

/** Compact update card: icon tile, title, value line, unread dot. */
export function UpdateCard({
  f,
  tm,
  u,
  unread,
  onClick,
}: {
  f: Fmt;
  tm: (s: string) => string;
  u: MandiUpdate;
  unread: boolean;
  onClick?: () => void;
}) {
  const d = describeUpdate(f, tm, u);
  const k = KIND_STYLE[d.kind];
  const body = (
    <>
      <span style={{ width: 38, height: 38, borderRadius: 12, background: k.tint, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
        <Icon name={k.icon} size={18} color={k.color} width={2.3} flip={f.ur && d.kind === "rate"} />
      </span>
      <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 1 }}>
        <span style={{ fontSize: 13.5, fontWeight: 700, color: C.ink, lineHeight: f.lh, overflowWrap: "break-word" }}>{d.title}</span>
        <span style={{ fontSize: 12.5, fontWeight: 500, color: C.muted, lineHeight: f.lh, fontVariantNumeric: "tabular-nums", overflowWrap: "break-word" }}>{d.detail}</span>
      </span>
      <span
        role="img"
        aria-label={unread ? f.tx("Unread", "نہیں پڑھی") : f.tx("Read", "پڑھ لی")}
        style={{ width: 9, height: 9, borderRadius: 5, flexShrink: 0, background: unread ? "#C62F21" : "transparent" }}
      />
    </>
  );
  const style = { display: "flex", alignItems: "center", gap: 12, width: "100%", padding: "11px 12px", borderRadius: 16, background: C.surface, border: `1px solid ${C.lineSoft}`, textAlign: "start" as const, fontFamily: f.font, color: C.ink };
  return onClick ? (
    <button type="button" onClick={onClick} className="transition active:scale-[0.99]" style={{ ...style, cursor: "pointer", minHeight: 60 }}>
      {body}
    </button>
  ) : (
    <div style={style}>{body}</div>
  );
}

/** "Today's mandi update" banner (the mandi detail sheet's, also the Updates tab's for today). */
export function UpdateBanner({ f, title, subtitle, onClick }: { f: Fmt; title: string; subtitle: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="transition active:scale-[0.99]"
      style={{ width: "100%", display: "flex", alignItems: "center", gap: 12, padding: "12px 14px", borderRadius: 18, border: `1px solid ${C.brandBorder}`, background: C.brandTint, textAlign: "start", fontFamily: f.font, color: C.ink }}
    >
      <span style={{ width: 40, height: 40, borderRadius: 13, background: C.brand, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
        <Icon name="news" size={20} width={2.1} color="#fff" />
      </span>
      <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 1 }}>
        <span style={{ fontSize: 15, fontWeight: 700, color: C.brandDeep, lineHeight: f.lh }}>{title}</span>
        <span style={{ fontSize: 12.5, fontWeight: 500, color: C.ink2, lineHeight: f.lh }}>{subtitle}</span>
      </span>
      <Icon name="chevRight" size={16} width={2.5} color={C.brandDeep} flip={f.ur} />
    </button>
  );
}

// ─── Version 2: floating pill ────────────────────────────────

/**
 * Dark pill near the bottom of the screen while unread updates exist. View opens
 * the update sheet; dragging it down hides it for now without marking anything read.
 */
export function FloatingUpdatesPill({
  f,
  unread,
  total,
  dateText,
  onView,
  onDismiss,
}: {
  f: Fmt;
  unread: number;
  /** All the day's updates: named when none is unread (today's pill stays up). */
  total: number;
  dateText: string;
  onView: () => void;
  onDismiss: () => void;
}) {
  const [drag, setDrag] = useState(0);
  const dragRef = useRef(0);
  const [leaving, setLeaving] = useState(false);
  const start = useRef<number | null>(null);
  const moved = useRef(false);

  const end = () => {
    if (start.current === null) return;
    start.current = null;
    if (dragRef.current > 36) {
      setLeaving(true);
      window.setTimeout(onDismiss, 200);
    } else {
      dragRef.current = 0;
      setDrag(0);
    }
  };

  // Sit just above the app's floating bottom nav (it covers the screen's bottom
  // edge and already includes the safe-area inset); without it, above the inset.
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

  return (
    <div
      ref={box}
      className="zm-upd-pill-in"
      style={{
        position: "absolute",
        left: 16,
        right: 16,
        bottom: navGap ? navGap + 12 : "calc(env(safe-area-inset-bottom, 0px) + 16px)",
        zIndex: 30,
        display: "flex",
        justifyContent: "center",
        pointerEvents: "none",
      }}
    >
      <div
        role="region"
        aria-label={f.tx("New market updates. Swipe down to hide.", "نئی غلہ منڈی اپڈیٹس۔ چھپانے کے لیے نیچے سوائپ کریں۔")}
        onPointerDown={(e) => {
          start.current = e.clientY;
          moved.current = false;
        }}
        onPointerMove={(e) => {
          if (start.current === null) return;
          const dy = Math.max(0, e.clientY - start.current);
          if (dy > 6) moved.current = true;
          dragRef.current = dy;
          setDrag(dy);
        }}
        onPointerUp={end}
        onPointerCancel={end}
        onPointerLeave={end}
        style={{
          pointerEvents: "auto",
          touchAction: "none",
          width: "100%",
          maxWidth: 420,
          display: "flex",
          alignItems: "center",
          gap: 12,
          paddingBlock: 8,
          paddingInlineStart: 16,
          paddingInlineEnd: 8,
          borderRadius: 999,
          background: "#15201A",
          boxShadow: "0 12px 28px rgba(8, 24, 18, 0.3), 0 2px 6px rgba(8, 24, 18, 0.2)",
          color: "#FFFFFF",
          fontFamily: f.font,
          transform: leaving ? "translateY(140%)" : `translateY(${drag}px)`,
          opacity: leaving ? 0 : 1 - Math.min(drag, 80) / 160,
          transition: start.current === null ? "transform 220ms ease, opacity 220ms ease" : "none",
        }}
      >
        <span aria-hidden="true" style={{ width: 10, height: 10, borderRadius: 5, background: "radial-gradient(circle at 35% 30%, #E4FFF0 0%, #8CF5C1 40%, #3DDC97 100%)", boxShadow: "0 0 0 3px rgba(110, 240, 175, 0.28), 0 0 14px rgba(110, 240, 175, 0.95)", flexShrink: 0 }} />
        <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
          <span style={{ fontSize: 14, fontWeight: 700, lineHeight: f.lh, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
            {unread > 0
              ? f.tx(`${unread} new market update${unread === 1 ? "" : "s"}`, `${f.digits(unread)} نئی غلہ منڈی اپڈیٹ${unread === 1 ? "" : "س"}`)
              : f.tx(`${total} market update${total === 1 ? "" : "s"} today`, `آج کی ${f.digits(total)} غلہ منڈی اپڈیٹ${total === 1 ? "" : "س"}`)}
          </span>
          <span style={{ fontSize: 12, fontWeight: 500, lineHeight: f.lh, color: "rgba(255, 255, 255, 0.9)" }}>{f.tx(`Posted ${dateText}`, `${dateText} کو شائع`)}</span>
        </span>
        <button
          type="button"
          onClick={() => {
            if (!moved.current) onView();
          }}
          aria-label={unread > 0 ? f.tx(`View ${unread} new market updates`, `${f.digits(unread)} نئی غلہ منڈی اپڈیٹس دیکھیں`) : f.tx("View today's market updates", "آج کی غلہ منڈی اپڈیٹس دیکھیں")}
          className="transition active:scale-95"
          style={{
            position: "relative",
            overflow: "hidden",
            minHeight: 44,
            padding: "0 20px",
            borderRadius: 999,
            border: "none",
            background: C.brand,
            color: "#FFFFFF",
            fontSize: 14,
            fontWeight: 800,
            fontFamily: f.font,
            flexShrink: 0,
            cursor: "pointer",
          }}
        >
          {f.tx("View", "دیکھیں")}
        </button>
      </div>
    </div>
  );
}

// ─── Version 3: Updates tab ──────────────────────────────────

export function UpdatesTabPanel({
  f,
  tm,
  updates,
  dateText,
  isLatest,
  isUnread,
  onOpen,
  onMarkAllRead,
}: {
  f: Fmt;
  tm: (s: string) => string;
  updates: MandiUpdate[];
  dateText: string;
  /** The day shown is the newest one (today). */
  isLatest: boolean;
  isUnread: (u: MandiUpdate) => boolean;
  onOpen: (index: number) => void;
  onMarkAllRead: () => void;
}) {
  const unread = updates.filter(isUnread).length;
  return (
    <section style={{ padding: "6px 16px 0", display: "flex", flexDirection: "column", gap: 10 }} aria-label={f.tx("Market Updates", "غلہ منڈی اپڈیٹس")}>
      <div style={{ display: "flex", alignItems: "center", gap: 12, minHeight: 40 }}>
        <span style={{ flex: 1, minWidth: 0, fontSize: 15, fontWeight: 700, color: C.ink, lineHeight: f.lh }}>{dateText}</span>
        <button
          type="button"
          onClick={onMarkAllRead}
          disabled={unread === 0}
          className="transition active:scale-95"
          style={{
            minHeight: 36,
            padding: "0 14px",
            borderRadius: 999,
            border: `1px solid ${unread === 0 ? C.line : C.brandBorder}`,
            background: C.surface,
            color: unread === 0 ? C.faint : C.brandDeep,
            fontSize: 13,
            fontWeight: 600,
            fontFamily: f.font,
            cursor: unread === 0 ? "default" : "pointer",
            flexShrink: 0,
          }}
        >
          {f.tx("Mark all read", "سب پڑھ لیں")}
        </button>
      </div>

      {/* Earlier days say when nothing is new; today always lists its updates. */}
      {unread === 0 && !(isLatest && updates.length > 0) && (
        <div role="status" style={{ padding: "18px 16px", borderRadius: 16, background: C.surface, textAlign: "center", display: "flex", flexDirection: "column", gap: 2 }}>
          <span style={{ fontSize: 15, fontWeight: 700, color: C.ink, lineHeight: f.lh }}>{f.tx("No new updates", "کوئی نئی اپڈیٹ نہیں")}</span>
          {updates.length > 0 && (
            <span style={{ fontSize: 12.5, fontWeight: 500, color: C.muted, lineHeight: f.lh }}>
              {f.tx("You have read every update below.", "آپ نیچے دی گئی تمام اپڈیٹس پڑھ چکے ہیں۔")}
            </span>
          )}
        </div>
      )}

      {updates.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {updates.map((u, i) => (
            <UpdateCard key={u.key} f={f} tm={tm} u={u} unread={isUnread(u)} onClick={() => onOpen(i)} />
          ))}
        </div>
      )}
    </section>
  );
}

// ─── Version 4: chip in the mandi update sheet ───────────────

/** "● 2 updates today ›": this mandi's own updates; tapping shows them under it. */
export function SheetUpdatesChip({
  f,
  count,
  isLatest,
  dateText,
  expanded,
  onToggle,
}: {
  f: Fmt;
  count: number;
  isLatest: boolean;
  dateText: string;
  /** Given: tapping folds a list open/shut. Left out: tapping opens the update (beside a mandi name). */
  expanded?: boolean;
  onToggle: () => void;
}) {
  const when = isLatest ? f.tx("today", "آج") : f.tx(`on ${dateText}`, dateText);
  const inline = expanded === undefined;
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={inline ? undefined : expanded}
      className="transition active:scale-[0.98]"
      style={{
        alignSelf: inline ? "center" : "flex-start",
        flexShrink: 0,
        whiteSpace: "nowrap",
        display: "inline-flex",
        alignItems: "center",
        gap: 7,
        minHeight: 32,
        marginTop: inline ? 0 : 6,
        padding: "0 12px 0 11px",
        borderRadius: 999,
        border: "1px solid #B6DCC6",
        background: "#EAF4EE",
        color: "#0F6B4A",
        fontSize: 14,
        fontWeight: 800,
        fontFamily: f.font,
        lineHeight: f.lh,
        cursor: "pointer",
        boxShadow: "0 1px 3px rgba(15, 107, 74, 0.14)",
      }}
    >
      <span aria-hidden="true" style={{ width: 9, height: 9, borderRadius: 5, background: "#1E9E63", boxShadow: "0 0 0 3px rgba(30, 158, 99, 0.2)", flexShrink: 0 }} />
      {f.tx(`${count} update${count === 1 ? "" : "s"} ${when}`, `${when} ${f.digits(count)} اپڈیٹ${count === 1 ? "" : "س"}`)}
      <span aria-hidden="true" style={{ display: "inline-flex", transform: expanded ? "rotate(90deg)" : undefined, transition: "transform 200ms ease" }}>
        <Icon name="chevRight" size={15} width={3} color="#0F6B4A" flip={f.ur && !expanded} />
      </span>
    </button>
  );
}
