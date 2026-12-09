import type { Fmt } from "./format";
import { C } from "./theme";
import { Icon, IconButton, Tabs } from "./ui";

export type Tab = "overview" | "trends" | "updates";

export function AppBar({
  f,
  title,
  subtitle,
  onTitleClick,
  picked,
  onBack,
  onToggleFav,
  tab,
  onTab,
  compact,
  updates,
  updatesTab,
}: {
  /** A third "Updates" tab with a red badge: today's number of updates (left out when not given). */
  updatesTab?: { count: number } | null;
  /** Mandi updates published for this by-product on the day shown: a line under the title opens them. */
  updates?: { text: string; label: string; unread: boolean; onOpen: () => void } | null;
  f: Fmt;
  title: string;
  subtitle?: string;
  /** Switch to another by-product of the same product (title shows a dropdown arrow). */
  onTitleClick?: () => void;
  picked: boolean;
  onBack: () => void;
  onToggleFav: () => void;
  tab: Tab;
  onTab: (t: Tab) => void;
  /** Shown in place of the subtitle once the price card scrolls away. */
  compact?: { price: string; change: string; dir: number } | null;
}) {
  return (
    <header style={{ flexShrink: 0, background: C.surface }}>
      {/* Stays visible above sheets that open with revealHeader (BottomSheet). */}
      <div
        data-zm-sheet-reveal=""
        style={{
          display: "flex",
          alignItems: "center",
          gap: 12,
          padding: "8px 16px 6px",
          paddingTop: "max(10px, env(safe-area-inset-top, 10px))",
        }}
      >
        <IconButton tour="rates-back" label={f.tx("Back", "واپس")} onClick={onBack}>
          <Icon name="back" size={20} width={2.4} flip={f.ur} />
        </IconButton>
        <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", justifyContent: "center" }}>
          <h1 style={{ margin: 0, minWidth: 0, display: "flex" }}>
            {(() => {
              const text = (
                <span
                  style={{
                    overflowWrap: "break-word", fontSize: 18,
                    fontWeight: 700,
                    lineHeight: f.ur ? 1.5 : 1.2,
                    letterSpacing: "-0.01em",
                    color: C.ink,
                    whiteSpace: "normal",
                                                            minWidth: 0,
                  }}
                >
                  {title}
                </span>
              );
              return onTitleClick ? (
                <button
                  type="button"
                  onClick={onTitleClick}
                  data-tour="rates-title"
                  aria-haspopup="listbox"
                  aria-label={f.tx(`${title}: change by-product`, `${title}: ضمنی مصنوع تبدیل کریں`)}
                  style={{ display: "inline-flex", alignItems: "center", gap: 6, minWidth: 0, maxWidth: "100%", padding: 0, border: "none", background: "transparent", fontFamily: f.font, textAlign: "start" }}
                >
                  {text}
                  <span style={{ width: 22, height: 22, borderRadius: 11, background: C.chip, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                    <Icon name="chevDown" size={12} width={2.6} color={C.ink2} />
                  </span>
                </button>
              ) : (
                text
              );
            })()}
          </h1>
          {(subtitle || updates || compact) && (
            // Both lines share one grid cell (cross-fade) and can wrap, so nothing is cut off.
            <div style={{ display: "grid" }}>
              {updates ? (
                <button
                  type="button"
                  data-tour="rates-updates"
                  onClick={updates.onOpen}
                  aria-label={updates.label}
                  aria-hidden={!!compact}
                  tabIndex={compact ? -1 : 0}
                  className="transition active:scale-[0.98]"
                  style={{
                    gridArea: "1 / 1",
                    justifySelf: "start",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    maxWidth: "100%",
                    marginTop: 3,
                    padding: "3px 10px 3px 8px",
                    borderRadius: 999,
                    border: `1px solid ${C.brandBorder}`,
                    background: C.brandTint,
                    color: C.brandDeep,
                    fontFamily: f.font,
                    fontSize: 12.5,
                    fontWeight: 600,
                    lineHeight: f.lh,
                    textAlign: "start",
                    transition: "opacity 200ms ease, transform 200ms ease",
                    opacity: compact ? 0 : 1,
                    transform: compact ? "translateY(-6px)" : "none",
                    pointerEvents: compact ? "none" : "auto",
                  }}
                >
                  <span style={{ position: "relative", display: "inline-flex", flexShrink: 0 }}>
                    <Icon name="news" size={15} width={2.1} color={C.brandDeep} />
                    {updates.unread && (
                      <span aria-hidden="true" style={{ position: "absolute", top: -3, insetInlineEnd: -3, width: 7, height: 7, borderRadius: 4, background: C.fav, boxShadow: `0 0 0 1.5px ${C.brandTint}` }} />
                    )}
                  </span>
                  <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{updates.text}</span>
                  <Icon name="chevRight" size={13} width={2.6} color={C.brandDeep} flip={f.ur} />
                </button>
              ) : subtitle && (
                <p
                  aria-hidden={!!compact}
                  style={{ overflowWrap: "break-word", gridArea: "1 / 1", margin: 0, fontSize: 12, fontWeight: 500, color: C.muted, whiteSpace: "normal", lineHeight: f.lh, transition: "opacity 200ms ease, transform 200ms ease", opacity: compact ? 0 : 1, transform: compact ? "translateY(-6px)" : "none" }}
                >
                  {subtitle}
                </p>
              )}
              {compact && (
                <p
                  aria-hidden={!compact}
                  style={{ overflowWrap: "break-word", gridArea: "1 / 1", margin: 0, fontSize: 12.5, fontWeight: 600, color: C.ink, whiteSpace: "normal", lineHeight: f.lh, transition: "opacity 200ms ease, transform 200ms ease", opacity: compact ? 1 : 0, transform: compact ? "none" : "translateY(6px)", fontVariantNumeric: "tabular-nums" }}
                >
                  {compact?.price}{" "}
                  <span style={{ color: compact && compact.dir > 0 ? C.up : compact && compact.dir < 0 ? C.down : C.muted, direction: "ltr", unicodeBidi: "isolate" }}>{compact?.change}</span>
                </p>
              )}
            </div>
          )}
        </div>
        <span data-tour="rates-star" style={{ display: "inline-flex", borderRadius: 999 }}>
        <IconButton
          label={picked ? f.tx("Remove from favourites", "پسندیدہ سے ہٹائیں") : f.tx("Add to favourites", "پسندیدہ میں شامل کریں")}
          onClick={onToggleFav}
          active={picked}
          activeBg={C.favTint}
          activeBorder={C.favTint}
        >
          <Icon name="star" size={20} width={2} color={picked ? C.fav : C.ink2} fill={picked ? C.fav : "none"} />
        </IconButton>
        </span>
      </div>
      <div data-tour="rates-tabs">
      <Tabs<Tab>
        value={tab}
        onChange={onTab}
        font={f.font}
        options={[
          { id: "overview", label: f.tx("Overview", "جائزہ") },
          { id: "trends", label: f.tx("Trends", "رجحانات") },
          ...(updatesTab
            ? [
                {
                  id: "updates" as Tab,
                  label: f.tx("Updates", "اپڈیٹس"),
                  badge: updatesTab.count,
                  badgeLabel: f.tx(`${updatesTab.count} updates`, `${f.digits(updatesTab.count)} اپڈیٹس`),
                },
              ]
            : []),
        ]}
      />
      </div>
    </header>
  );
}
