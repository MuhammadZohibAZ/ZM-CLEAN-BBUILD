import { useEffect, useRef, useState } from "react";

import { stripMandi, type Fmt } from "./format";
import type { MandiUpdate } from "./mandiUpdates";
import { headlineOf } from "./NextWeekSheet";
import { C } from "./theme";
import { Icon } from "./ui";

// Version 1 entry to the ghalla mandi updates. Gold marks "there is an update"
// everywhere in this version (this pop-up, its tab, highlighted mandis, the
// banner in the mandi sheet), so it never reads as more rate data (green).

const SHOW_MS = 9000;

/**
 * With an unread update, a pop-up slides down from the top when the screen opens;
 * a gold line runs out while it shows. Then it slides into a small gold tab on the
 * screen's edge, which opens the updates any time. Swipe the pop-up up to tuck it
 * away now; close it to also count the updates as read.
 */
export function NextWeekNotice({
  f,
  tm,
  updates,
  unread,
  isLatest,
  hidden,
  onOpen,
  onDismiss,
}: {
  f: Fmt;
  tm: (s: string) => string;
  /** All of today's updates; the pop-up names the first unread one. */
  updates: MandiUpdate[];
  unread: MandiUpdate[];
  isLatest: boolean;
  /** A sheet is open: stay out of the way. */
  hidden: boolean;
  onOpen: (mandiName?: string) => void;
  onDismiss: () => void;
}) {
  // Starts once per visit, the first time there are updates (the list can empty
  // for a moment while the screen loads or the day changes).
  const [mode, setMode] = useState<"idle" | "wait" | "card" | "tab">("idle");
  useEffect(() => {
    if (mode === "idle" && updates.length) setMode(unread.length ? "wait" : "tab");
  }, [mode, updates.length, unread.length]);
  const [drag, setDrag] = useState(0);
  const start = useRef<number | null>(null);
  const moved = useRef(false);

  useEffect(() => {
    if (mode === "wait") {
      const t = window.setTimeout(() => setMode("card"), 600);
      return () => window.clearTimeout(t);
    }
    if (mode === "card" && !hidden) {
      const t = window.setTimeout(() => setMode("tab"), SHOW_MS);
      return () => window.clearTimeout(t);
    }
  }, [mode, hidden]);

  const lead = unread[0] ?? updates[0];
  if (!lead || mode === "idle") return null;
  const h = headlineOf(lead, f, isLatest);
  const ahead = h.kind !== "today";
  const place = tm(stripMandi(lead.mandiName));
  const dir = h.change === null || Math.abs(h.change) < 1 ? 0 : h.change > 0 ? 1 : -1;
  const more = Math.max(unread.length, 1) - 1;
  const price = h.about ? `~${f.rs(h.min)}` : `${f.rs(h.min)}–${f.num(h.max)}`;

  const card = mode === "card" && !hidden;
  const tab = mode === "tab" && !hidden;

  const end = () => {
    if (start.current === null) return;
    start.current = null;
    if (drag < -40) setMode("tab");
    setDrag(0);
  };

  return (
    <>
      {/* The pop-up */}
      <div style={{ position: "absolute", top: 8, left: 10, right: 10, zIndex: 40, pointerEvents: "none", display: "flex", justifyContent: "center" }}>
        <div
          role="status"
          aria-live="polite"
          aria-hidden={!card}
          onPointerDown={(e) => {
            start.current = e.clientY;
            moved.current = false;
          }}
          onPointerMove={(e) => {
            if (start.current === null) return;
            const dy = Math.min(0, e.clientY - start.current);
            if (dy < -6) moved.current = true;
            setDrag(dy);
          }}
          onPointerUp={end}
          onPointerCancel={end}
          onPointerLeave={end}
          style={{
            position: "relative",
            overflow: "hidden",
            pointerEvents: card ? "auto" : "none",
            touchAction: "none",
            width: "100%",
            maxWidth: 440,
            display: "flex",
            alignItems: "center",
            gap: 12,
            padding: "12px 6px 14px 12px",
            borderRadius: 20,
            background: C.surface,
            boxShadow: "0 18px 40px rgba(8, 24, 18, 0.20), 0 0 0 1px rgba(8, 24, 18, 0.06)",
            fontFamily: f.font,
            transform: card ? `translateY(${drag}px)` : "translateY(-140%)",
            opacity: card ? 1 - Math.min(-drag, 80) / 160 : 0,
            transition: start.current === null ? "transform 360ms cubic-bezier(0.2, 0.9, 0.25, 1.05), opacity 240ms ease" : "none",
          }}
        >
          <button
            type="button"
            tabIndex={card ? 0 : -1}
            onClick={() => {
              if (moved.current) return;
              setMode("tab");
              onOpen(lead.mandiName);
            }}
            style={{ flex: 1, minWidth: 0, display: "flex", alignItems: "center", gap: 12, padding: 0, border: "none", background: "transparent", fontFamily: f.font, textAlign: "start", color: C.ink }}
          >
            <span style={{ width: 42, height: 42, borderRadius: 14, background: C.favTint, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
              <Icon name={ahead ? "trend" : "news"} size={20} width={2.3} color="#9A6B00" flip={ahead && f.ur} />
            </span>
            <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 1 }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: "#9A6B00", lineHeight: f.lh }}>
                {ahead ? f.tx("Next week's price", "اگلے ہفتے کا ریٹ") : f.tx("Ghalla mandi update", "غلہ منڈی اپڈیٹ")}
              </span>
              <span style={{ display: "flex", alignItems: "baseline", gap: 6, minWidth: 0, whiteSpace: "nowrap", overflow: "hidden" }}>
                <span style={{ fontSize: 15, fontWeight: 750, lineHeight: f.lh, overflow: "hidden", textOverflow: "ellipsis" }}>{place}</span>
                <bdi dir="ltr" style={{ fontSize: 14, fontWeight: 600, color: C.ink2, fontVariantNumeric: "tabular-nums" }}>{price}</bdi>
                {dir !== 0 && (
                  <bdi dir="ltr" style={{ fontSize: 13.5, color: dir > 0 ? C.up : C.down, fontWeight: 750, fontVariantNumeric: "tabular-nums" }}>
                    {dir > 0 ? "▲" : "▼"}
                    {f.num(Math.abs(h.change!))}
                  </bdi>
                )}
              </span>
              {more > 0 && <span style={{ fontSize: 12, fontWeight: 500, color: C.muted, lineHeight: f.lh }}>{f.tx(`and ${more} more ${more === 1 ? "mandi" : "mandis"}`, `اور ${f.digits(more)} مزید منڈیاں`)}</span>}
            </span>
          </button>
          <button
            type="button"
            tabIndex={card ? 0 : -1}
            aria-label={f.tx("Close", "بند کریں")}
            onClick={() => {
              setMode("tab");
              onDismiss();
            }}
            style={{ width: 40, height: 40, borderRadius: 20, border: "none", background: "transparent", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}
          >
            <Icon name="close" size={16} width={2.4} color={C.muted} />
          </button>
          {/* Runs out while the pop-up shows; then it tucks into the tab. */}
          {card && (
            <span aria-hidden="true" style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 3, background: C.favTint }}>
              <span className="zm-upd-timer" style={{ display: "block", height: "100%", background: C.fav, ["--zm-upd-timer" as string]: `${SHOW_MS}ms` }} />
            </span>
          )}
        </div>
      </div>

      {/* The tab on the screen's edge */}
      <button
        type="button"
        onClick={() => onOpen()}
        aria-hidden={!tab}
        tabIndex={tab ? 0 : -1}
        aria-label={f.tx(`Ghalla mandi updates: ${updates.length} ${updates.length === 1 ? "mandi" : "mandis"}`, `غلہ منڈی اپڈیٹس: ${f.digits(updates.length)} منڈیاں`)}
        className={tab ? "zm-upd-nudge" : undefined}
        style={{
          position: "absolute",
          top: "44%",
          insetInlineEnd: 0,
          zIndex: 30,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 4,
          padding: "10px 8px 10px 10px",
          border: "none",
          borderStartStartRadius: 16,
          borderEndStartRadius: 16,
          background: C.fav,
          color: C.ink,
          boxShadow: "0 10px 24px rgba(120, 86, 0, 0.28)",
          fontFamily: f.font,
          transform: tab ? "translateX(0)" : `translateX(${f.ur ? "-" : ""}110%)`,
          opacity: tab ? 1 : 0,
          pointerEvents: tab ? "auto" : "none",
          transition: "transform 380ms cubic-bezier(0.2, 0.9, 0.25, 1.05), opacity 200ms ease",
        }}
      >
        <Icon name="trend" size={18} width={2.5} color={C.ink} flip={f.ur} />
        <span style={{ fontSize: 12, fontWeight: 800, fontVariantNumeric: "tabular-nums", lineHeight: 1 }}>{f.digits(updates.length)}</span>
        {unread.length > 0 && <span aria-hidden="true" style={{ position: "absolute", top: 6, insetInlineStart: 6, width: 7, height: 7, borderRadius: 4, background: C.down, boxShadow: `0 0 0 2px ${C.fav}` }} />}
      </button>
    </>
  );
}

/** Version 1, in the mandi detail sheet: this mandi has a ghalla mandi update. */
export function GoldUpdateBanner({ f, title, subtitle, change, onClick }: { f: Fmt; title: string; subtitle: string; change: number | null; onClick: () => void }) {
  const dir = change === null || Math.abs(change) < 1 ? 0 : change > 0 ? 1 : -1;
  return (
    <button
      type="button"
      onClick={onClick}
      className="transition active:scale-[0.99]"
      style={{ width: "100%", display: "flex", alignItems: "center", gap: 12, padding: "12px 14px", borderRadius: 18, border: "none", background: C.favTint, boxShadow: `inset ${f.ur ? -4 : 4}px 0 0 ${C.fav}`, textAlign: "start", fontFamily: f.font, color: C.ink }}
    >
      <Icon name="trend" size={20} width={2.3} color="#9A6B00" flip={f.ur} />
      <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 1 }}>
        <span style={{ fontSize: 15, fontWeight: 700, lineHeight: f.lh }}>{title}</span>
        <span style={{ fontSize: 13, fontWeight: 600, color: dir > 0 ? C.up : dir < 0 ? C.down : C.ink2, lineHeight: f.lh }}>{subtitle}</span>
      </span>
      <Icon name="chevRight" size={16} width={2.5} color={C.ink2} flip={f.ur} />
    </button>
  );
}
