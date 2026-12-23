import { arrow, signed, type Fmt } from "./format";
import type { Stats } from "./selectors";
import { C } from "./theme";
import { TrendChart, type Series } from "./TrendChart";
import { Icon, useCountUp } from "./ui";

/** Chart-card palette (shared with the Trends chart card): a light card
 * with a faint mint wash, the way light-mode trading apps do it. */
export const DK = {
  bg: "linear-gradient(180deg, #ECF7F1 0%, #FFFFFF 46%)",
  border: "1px solid #E1ECE6",
  shadow: "0 1px 2px rgba(15,26,23,0.04), 0 10px 26px -16px rgba(8,127,99,0.35)",
  text: C.ink,
  sub: C.ink2,
  faint: C.muted,
  line: C.lineSoft,
  up: C.up,
  down: C.down,
  mint: C.brand,
  chip: "rgba(15,26,23,0.05)",
};

export type ActiveAttrBadge = {
  key: string;
  label: string;
  value: string;
  display: string;
};

/** The answer first: the average rate for the chosen place and day, its
 * change, the month's shape and three key numbers. */
export function PriceHero({
  f,
  bandLabel,
  rateLabel,
  date,
  prevDate,
  isLatest,
  stats,
  prev,
  nationalMid,
  isMandi,
  spark,
  onPickDay,
  onListen,
  onPickUnit,
  fxNote,
  lockHistory,
  onSubscribe,
  loading,
  emptyMessage,
  emptyActions = [],
  specialAttr,
  activeAttrs,
}: {
  f: Fmt;
  province?: string;
  bandLabel: string;
  rateLabel: string;
  date: string;
  prevDate: string | null;
  isLatest: boolean;
  stats: Stats;
  prev: Stats | null;
  nationalMid: number;
  isMandi: boolean;
  spark: { dates: string[]; series: Series[]; idx: number };
  onPickDay: (i: number) => void;
  onListen: () => void;
  /** Opens the "show prices per kg / 40 kg / tonne" picker. */
  onPickUnit?: () => void;
  /** Under the price when it is in dollars: the rate used ("$1 = Rs 276.97 · 22 Dec"). */
  fxNote?: { text: string; old: boolean } | null;
  lockHistory: boolean;
  onSubscribe: () => void;
  loading: boolean;
  emptyMessage: string | null;
  /** Ways out of an empty day (another day, all of Pakistan, clear filters). */
  emptyActions?: EmptyAction[];
  specialAttr?: { label: string; value: string } | null;
  activeAttrs?: ActiveAttrBadge[];
}) {
  const change = prev && prev.mid > 0 && stats.mid > 0 ? ((stats.mid - prev.mid) / prev.mid) * 100 : null;
  const changeAbs = prev && prev.mid > 0 ? stats.mid - prev.mid : 0;
  const has = stats.count > 0;
  const dir = change === null ? 0 : signed(change);
  const vsNat = stats.mid - nationalMid;
  const hasSpark = spark.series.length > 0 && spark.series[0].values.some((v) => v > 0);
  const shownMid = useCountUp(stats.mid);
  const coverage = isMandi
    ? nationalMid > 0
      ? f.tx(`${vsNat >= 0 ? "+" : "−"}${f.price(Math.abs(vsNat))} vs Pakistan`, `پاکستان سے ${vsNat >= 0 ? "+" : "−"}${f.price(Math.abs(vsNat))}`)
      : ""
    : f.tx(`${stats.mandis} location${stats.mandis === 1 ? "" : "s"}`, `${f.digits(stats.mandis)} مقامات`);

  const stat = (label: string, value: React.ReactNode) => (
    <div style={{ display: "flex", flexDirection: "column", gap: 1, minWidth: 0, flex: 1 }}>
      <span style={{ fontSize: 11, fontWeight: 500, color: DK.faint, lineHeight: f.lh }}>{label}</span>
      <span style={{ overflowWrap: "break-word", fontSize: 13.5, fontWeight: 700, color: DK.text, fontVariantNumeric: "tabular-nums", whiteSpace: "normal", lineHeight: f.lh }}>
        {value}
      </span>
    </div>
  );

  return (
    // 16px from both screen edges: the carousel pane is 10px narrower on the right (next page's peek).
    <div style={{ padding: "4px 6px 0 16px" }}>
      <div style={{ position: "relative", overflow: "hidden", borderRadius: 18, color: DK.text, background: DK.bg, border: DK.border, boxShadow: DK.shadow }}>
        <div
          aria-hidden="true"
          style={{ position: "absolute", top: -120, insetInlineEnd: -90, width: 260, height: 260, borderRadius: "50%", background: "radial-gradient(circle, rgba(47,181,138,0.12), rgba(47,181,138,0) 70%)", pointerEvents: "none" }}
        />

        <div data-hero="head" style={{ position: "relative", padding: "8px 12px 2px", display: "flex", flexDirection: "column", gap: 2 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
            <span style={{ overflowWrap: "break-word", minWidth: 0, fontSize: 12, fontWeight: 500, color: DK.sub, whiteSpace: "normal", lineHeight: f.lh }}>
              {[bandLabel, rateLabel, has ? coverage : ""].filter(Boolean).join(" · ") || f.tx("Mandi rates", "منڈی ریٹس")}
            </span>
            <button
              type="button"
              aria-label={f.tx("Hear this rate", "یہ ریٹ سنیں")}
              data-tour="hero-listen"
              title={f.tx("Hear this rate", "یہ ریٹ سنیں")}
              onClick={onListen}
              style={{ width: 28, height: 28, borderRadius: 14, border: "none", background: DK.chip, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}
            >
              <Icon name="speaker" size={15} color={C.brand} />
            </button>
          </div>

          {loading ? (
            <>
              <div aria-busy="true" className="zm-shimmer" style={{ height: 34, width: "58%", borderRadius: 10 }} />
              <div className="zm-shimmer" style={{ height: 12, width: "38%", borderRadius: 6 }} />
              <div className="zm-shimmer" style={{ height: 22, width: 64, borderRadius: 8, marginTop: f.ur ? 21 : 7 }} />
            </>
          ) : has ? (
            <>
              <div style={{ display: "flex", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}>
                <span style={{ fontSize: f.ur ? 26 : 30, fontWeight: 700, letterSpacing: "-0.03em", lineHeight: f.ur ? 1.6 : 1.1, fontVariantNumeric: "tabular-nums" }}>
                  {f.ur ? (
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontFamily: f.display }}>
                      <bdi dir="ltr">{f.price(shownMid)}</bdi>
                      <span>{f.cur}</span>
                    </span>
                  ) : (
                    f.rs(shownMid)
                  )}
                </span>
                {change !== null && (
                  <span style={{ fontSize: 13, fontWeight: 700, fontVariantNumeric: "tabular-nums", direction: "ltr", unicodeBidi: "isolate", color: dir > 0 ? DK.up : dir < 0 ? DK.down : DK.sub }}>
                    {dir === 0 ? (
                      f.tx("No change", `● ${f.pct(0)}`)
                    ) : (
                      <>
                        {arrow(change)} {changeAbs >= 0 ? "+" : "−"}
                        {f.price(Math.abs(changeAbs))} ({f.pct(change)})
                      </>
                    )}
                  </span>
                )}
              </div>
              <span style={{ fontSize: 11.5, fontWeight: 500, color: DK.faint, lineHeight: f.lh }}>
                {f.tx("Average ", "اوسط ")}
                {onPickUnit ? (
                  <button
                    type="button"
                    data-tour="price-unit"
                    onClick={onPickUnit}
                    aria-label={f.tx(`Prices ${f.per}. Change unit`, `ریٹ ${f.per}۔ وزن بدلیں`)}
                    style={{ display: "inline-flex", alignItems: "center", gap: 3, padding: "1px 7px", margin: "0 1px", border: `1px solid ${C.line}`, borderRadius: 999, background: C.surface, color: C.brand, fontFamily: f.font, fontSize: 11.5, fontWeight: 700, lineHeight: f.lh, cursor: "pointer", verticalAlign: "baseline" }}
                  >
                    {f.per}
                    <svg width="9" height="9" viewBox="0 0 10 10" aria-hidden="true"><path d="M2 3.5 5 6.5 8 3.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
                  </button>
                ) : (
                  f.per
                )}
                {change !== null && prevDate ? f.tx(` · vs ${f.day(prevDate)}`, ` · ${f.day(prevDate)} سے`) : ""}
                {!isLatest ? ` · ${f.day(date, true)}` : ""}
              </span>
              {fxNote && (
                <span style={{ fontSize: 11, fontWeight: 500, color: fxNote.old ? C.down : DK.faint, lineHeight: f.lh }}>{fxNote.text}</span>
              )}
              {activeAttrs && activeAttrs.length > 0 ? (
                <div style={{ display: "inline-flex", alignItems: "center", gap: 5, flexWrap: "wrap", marginTop: 4 }}>
                  {activeAttrs.map((attr) => (
                    <span
                      key={`${attr.key}-${attr.value}`}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 4,
                        padding: "2px 7.5px",
                        borderRadius: 7,
                        fontSize: 11,
                        fontWeight: 700,
                        background: "rgba(245, 158, 11, 0.12)",
                        color: "#D97706",
                        border: "1px solid rgba(245, 158, 11, 0.28)",
                        whiteSpace: "nowrap",
                      }}
                    >
                      <span>{attr.display}</span>
                    </span>
                  ))}
                </div>
              ) : specialAttr ? (
                <div style={{ marginTop: 4 }}>
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                      padding: "2px 7.5px",
                      borderRadius: 7,
                      fontSize: 11,
                      fontWeight: 700,
                      background: "rgba(245, 158, 11, 0.12)",
                      color: "#D97706",
                      border: "1px solid rgba(245, 158, 11, 0.28)",
                      whiteSpace: "nowrap",
                    }}
                  >
                    <span>{specialAttr.value || specialAttr.label}</span>
                  </span>
                </div>
              ) : null}
            </>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 8, padding: "4px 0 8px" }}>
              <span style={{ fontSize: 14, fontWeight: 600, lineHeight: f.lh }}>{emptyMessage}</span>
              <EmptyActions f={f} actions={emptyActions} />
            </div>
          )}
        </div>

        {/* While loading, the chart and the Min / Max / Arrival row hold their
            final size, so nothing below jumps down when the prices arrive. */}
        {loading && (
          <>
            <div data-hero="spark" style={{ padding: "0 12px" }}>
              <div className="zm-shimmer" style={{ height: 54, borderRadius: 10, opacity: 0.6 }} />
              <div style={{ height: 20 }} />
            </div>
            <div data-hero="stats" style={{ display: "flex", gap: 8, padding: f.ur ? "5px 12px 22px" : "5px 12px 7px", borderTop: `1px solid ${DK.line}` }}>
              {[0, 1, 2].map((i) => (
                <div key={i} style={{ flex: 1, display: "flex", flexDirection: "column", gap: 6 }}>
                  <div className="zm-shimmer" style={{ height: 10, width: "50%", borderRadius: 5 }} />
                  <div className="zm-shimmer" style={{ height: 16, width: "80%", borderRadius: 6 }} />
                </div>
              ))}
            </div>
          </>
        )}

        {!loading && hasSpark && (
          <div data-hero="spark" data-zm-hscroll style={{ position: "relative", padding: "0 6px 0" }}>
            <TrendChart
              f={f}
              compact
              connectGaps
              height={54}
              dates={spark.dates}
              series={spark.series.map((x) => ({ ...x, color: DK.mint }))}
              idx={spark.idx}
              onIdx={onPickDay}
              tooltip={(k) => (spark.series[0]?.values[k] > 0 ? { title: f.day(spark.dates[k], true), value: f.rs(spark.series[0].values[k]) } : null)}
              ariaLabel={f.tx("Rate over the month. Tap a day to see it.", "مہینے بھر کا ریٹ۔ دن دیکھنے کے لیے دبائیں۔")}
            />
            <div style={{ display: "flex", justifyContent: "space-between", padding: "0 6px 4px", fontSize: 10.5, fontWeight: 500, color: DK.faint }}>
              <span>{f.day(spark.dates[0])}</span>
              <span>{f.day(spark.dates[spark.dates.length - 1])}</span>
            </div>
          </div>
        )}

        {has && (
          <div data-hero="stats" style={{ position: "relative", display: "flex", gap: 8, padding: "5px 12px 6px", borderTop: `1px solid ${DK.line}` }}>
            {stat(
              f.tx("Min", "کم"),
              f.ur ? (
                <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                  <bdi dir="ltr">{f.price(stats.min)}</bdi>
                  <span>{f.cur}</span>
                </span>
              ) : (
                f.rs(stats.min)
              )
            )}
            {stat(
              f.tx("Max", "زیادہ"),
              f.ur ? (
                <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                  <bdi dir="ltr">{f.price(stats.max)}</bdi>
                  <span>{f.cur}</span>
                </span>
              ) : (
                f.rs(stats.max)
              )
            )}
            {stat(
              f.tx("Arrival", "آمد"),
              stats.arrival > 0 ? (
                f.ur ? (
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                    <bdi dir="ltr">{f.num(stats.arrival)}</bdi>
                    <span>بوریاں</span>
                  </span>
                ) : (
                  `${f.num(stats.arrival)} ${f.tx("bags", "بوریاں")}`
                )
              ) : (
                "—"
              )
            )}
          </div>
        )}

        {lockHistory && (
          <div style={{ position: "relative", display: "flex", alignItems: "center", gap: 8, padding: "8px 14px", background: C.surfaceAlt, borderTop: `1px solid ${DK.line}` }}>
            <Icon name="lock" size={15} color={C.ink2} />
            <span style={{ flex: 1, fontSize: 12, fontWeight: 600, color: DK.sub, lineHeight: f.ur ? 1.8 : 1.3 }}>
              {f.tx("Earlier days are locked on the free plan.", "پچھلے دنوں کا ڈیٹا مفت پلان میں بند ہے۔")}
            </span>
            <button
              type="button"
              onClick={onSubscribe}
              style={{ height: 28, padding: "0 10px", borderRadius: 14, border: "none", background: C.brand, color: "#FFFFFF", fontWeight: 700, fontSize: 12, flexShrink: 0, fontFamily: f.font }}
            >
              {f.tx("Subscribe", "سبسکرائب")}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export type EmptyAction = { label: string; onClick: () => void };

/** Buttons under a "no reports" message: the first is the main way out. */
export function EmptyActions({ f, actions, center = false }: { f: Fmt; actions: EmptyAction[]; center?: boolean }) {
  if (actions.length === 0) return null;
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 8, justifyContent: center ? "center" : "flex-start" }}>
      {actions.map((a, i) => (
        <button
          key={a.label}
          type="button"
          onClick={a.onClick}
          style={{
            height: 32,
            padding: "0 14px",
            borderRadius: 16,
            border: i === 0 ? "none" : `1px solid ${C.line}`,
            background: i === 0 ? C.brand : C.surface,
            color: i === 0 ? "#FFFFFF" : C.brandDeep,
            fontWeight: 700,
            fontSize: 12.5,
            fontFamily: f.font,
          }}
        >
          {a.label}
        </button>
      ))}
    </div>
  );
}
