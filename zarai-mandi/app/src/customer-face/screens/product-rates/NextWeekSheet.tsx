import { useEffect, useRef, useState } from "react";

import { shortRate, stripMandi, type Fmt } from "./format";
import { isUpdateSeen, markUpdateSeen, type MandiUpdate } from "./mandiUpdates";
import { C } from "./theme";
import { BottomSheet, Icon, IconButton } from "./ui";

// Version 1 ("current design") of the mandi updates: what customers plan on is
// next week's price, so the sheet answers that first (price, up or down, why)
// and keeps today's mandi figures to one short row underneath.

const DAY_MS = 86_400_000;
const isDayBefore = (a: string, b: string) => Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`) === DAY_MS;

/** What a mandi's update leads with, in the strip and at the top of the sheet. */
export type Headline = {
  kind: "forecast" | "outlook" | "today";
  /** "Next week", "Next 10–15 days" or "Today". */
  label: string;
  /** The range (forecast, today) or a single "about" figure (outlook). */
  min: number;
  max: number;
  about: boolean;
  /** Rupees against now (forecast, outlook) or against the previous report (today); null = nothing to compare. */
  change: number | null;
  /** Short change text for a chip: "▲ Rs 200", "Same". */
  chip: string;
};

export function headlineOf(u: MandiUpdate, f: Fmt, isLatest: boolean): Headline {
  const chip = (c: number | null) =>
    c === null ? f.tx("New", "نیا") : Math.abs(c) < 1 ? f.tx("Same", "برابر") : `${c > 0 ? "▲" : "▼"} ${f.rs(Math.abs(c))}`;
  if (u.forecast) {
    const c = u.forecast.change;
    // On an earlier day the "next week" is the week after the report.
    const label = isLatest ? f.tx("Next week", "اگلا ہفتہ") : f.tx(`Week after ${f.day(u.date)}`, `${f.day(u.date)} کے بعد کا ہفتہ`);
    return { kind: "forecast", label, min: u.forecast.min, max: u.forecast.max, about: false, change: c, chip: chip(c) };
  }
  if (u.outlook) {
    const o = u.outlook;
    return {
      kind: "outlook",
      label: f.tx(`Next ${o.daysFrom}–${o.daysTo} days`, `اگلے ${f.digits(o.daysFrom)}–${f.digits(o.daysTo)} دن`),
      min: o.target,
      max: o.target,
      about: true,
      change: o.change,
      chip: chip(o.change),
    };
  }
  return {
    kind: "today",
    label: isLatest ? f.tx("Today", "آج") : f.day(u.date),
    min: u.min,
    max: u.max,
    about: false,
    change: u.change,
    chip: chip(u.change),
  };
}

const tone = (c: number | null) => (c === null || Math.abs(c) < 1 ? "flat" : c > 0 ? "up" : "down");

export function NextWeekSheet({
  f,
  tm,
  tr,
  byproduct,
  byproductLabel,
  updates,
  startIndex = 0,
  onClose,
  onListen,
  isLatest = true,
}: {
  f: Fmt;
  tm: (s: string) => string;
  tr: (s: string) => string;
  byproduct: string;
  byproductLabel: string;
  updates: MandiUpdate[];
  startIndex?: number;
  onClose: () => void;
  onListen: (text: string) => void;
  isLatest?: boolean;
}) {
  const [index, setIndex] = useState(() => Math.min(Math.max(0, startIndex), updates.length - 1));
  const [from, setFrom] = useState(0);
  const u = updates[index];
  const last = index === updates.length - 1;
  const chipsRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (u) markUpdateSeen(byproduct, u);
    // Keep the picked mandi's chip in view.
    chipsRef.current?.querySelector<HTMLElement>(`[data-i="${index}"]`)?.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
  }, [byproduct, u, index]);

  const go = (next: number) => {
    if (next < 0 || next >= updates.length || next === index) return;
    setFrom(next > index ? 1 : -1);
    setIndex(next);
    try {
      navigator.vibrate?.(5);
    } catch {
      /* no haptics */
    }
  };

  const touch = useRef<{ x: number; y: number } | null>(null);
  const onTouchStart = (e: React.TouchEvent) => {
    const t = e.touches[0];
    touch.current = { x: t.clientX, y: t.clientY };
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    const start = touch.current;
    touch.current = null;
    if (!start) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.3) return;
    go(index + ((f.ur ? dx > 0 : dx < 0) ? 1 : -1));
  };

  if (!u) return null;

  const place = stripMandi(u.mandiName);
  const placeLabel = tm(place);
  const rateLabel = shortRate(tr(u.rateType));
  const unit = u.arrivalUnit;
  const bags = (n: number) => `${f.num(n)} ${f.tx("bags", "بوریاں")}`;
  const h = headlineOf(u, f, isLatest);
  const fc = u.forecast;
  const ahead = h.kind !== "today";
  const t = tone(h.change);

  // Today's rate: its day, and the change against the previous report.
  const reportDay = fc && !fc.reportOnDay ? f.tx(`Latest rate · ${f.day(u.date)}`, `تازہ ترین ریٹ · ${f.day(u.date)}`) : isLatest ? f.tx("Rate today", "آج کا ریٹ") : f.tx(`Rate on ${f.day(u.date)}`, `${f.day(u.date)} کا ریٹ`);
  const vs = u.prevDate ? (isDayBefore(u.prevDate, u.date) ? f.tx("yesterday", "کل") : f.day(u.prevDate)) : "";
  const prevText =
    u.change === null
      ? f.tx("First report this week", "اس ہفتے کی پہلی رپورٹ")
      : Math.abs(u.change) < 1
        ? f.tx(`Same as ${vs}`, `${vs} جتنا`)
        : f.tx(`${u.change > 0 ? "▲" : "▼"} ${f.rs(Math.abs(u.change))} vs ${vs}`, `${vs} سے ${u.change > 0 ? "▲" : "▼"} ${f.rs(Math.abs(u.change))}`);

  const changeWords =
    h.change === null
      ? ""
      : Math.abs(h.change) < 1
        ? f.tx("About the same as now", "تقریباً موجودہ ریٹ جتنا")
        : f.tx(
            `About ${f.rs(Math.abs(h.change))} ${h.change > 0 ? "higher" : "lower"} than ${isLatest ? "now" : `on ${f.day(u.date)}`}`,
            `${isLatest ? "موجودہ ریٹ" : `${f.day(u.date)} کے ریٹ`} سے تقریباً ${f.rs(Math.abs(h.change))} ${h.change > 0 ? "زیادہ" : "کم"}`,
          );
  const reason = fc?.reason ? f.tx(fc.reason.en, fc.reason.ur) : u.outlook ? f.tx(u.outlook.condition.en, u.outlook.condition.ur) : "";
  const trend = fc?.source === "trend";
  const source = fc
    ? trend
      ? f.tx("From this mandi's recent prices", "اس منڈی کے حالیہ ریٹس سے")
      : f.tx(`Zarai Mandi team · ${f.day(fc.published)}`, `زرعی منڈی ٹیم · ${f.day(fc.published)}`)
    : u.outlook
      ? f.tx("Zarai Mandi market team", "زرعی منڈی مارکیٹ ٹیم")
      : "";

  const spoken = [
    ahead
      ? f.tx(
          `${place} Mandi, ${byproductLabel}. ${h.label}, expected ${h.about ? `about ${f.priceVal(h.min)}` : `${f.priceVal(h.min)} to ${f.priceVal(h.max)}`} ${f.curSpoken} ${f.perSpoken}. ${changeWords}.${reason ? ` ${reason}.` : ""} Price may change.`,
          `${placeLabel} منڈی، ${byproductLabel}۔ ${h.label} متوقع ریٹ ${h.about ? `تقریباً ${f.priceVal(h.min)}` : `${f.priceVal(h.min)} سے ${f.priceVal(h.max)}`} ${f.curSpoken} ${f.perSpoken}۔ ${changeWords}۔${reason ? ` ${reason}۔` : ""} ریٹ بدل سکتا ہے۔`,
        )
      : "",
    f.tx(
      `${ahead ? "Now" : `${place} Mandi, ${byproductLabel}`}: ${rateLabel} rate ${f.priceVal(u.min)} to ${f.priceVal(u.max)} ${f.curSpoken} ${f.perSpoken}.`,
      `${ahead ? "ابھی" : `${placeLabel} منڈی، ${byproductLabel}`}: ${rateLabel} ریٹ ${f.priceVal(u.min)} سے ${f.priceVal(u.max)} ${f.curSpoken} ${f.perSpoken}۔`,
    ),
    u.arrival > 0 ? f.tx(`Arrival ${u.arrival} bags.`, `آمد ${u.arrival} بوریاں۔`) : "",
    u.moisture ? f.tx(`Moisture ${u.moisture.replace("–", " to ")}.`, `نمی ${u.moisture.replace("–", " سے ")}۔`) : "",
    u.topBuyer ? f.tx(`Major buyer ${u.topBuyer.en}.`, `بڑے خریدار ${u.topBuyer.ur}۔`) : "",
  ]
    .filter(Boolean)
    .join(" ");

  const shareText = [
    f.tx(`Zarai Mandi: ${byproductLabel}, ${place}`, `زرعی منڈی: ${byproductLabel}، ${placeLabel}`),
    ahead
      ? `${h.label} (${f.tx("expected", "متوقع")}): ${h.about ? f.tx("about ", "تقریباً ") : ""}${f.rs(h.min)}${h.about ? "" : ` – ${f.price(h.max)}`} ${f.per}${changeWords ? ` · ${changeWords}` : ""}`
      : "",
    reason ? `${f.tx("Why", "وجہ")}: ${reason}` : "",
    `${reportDay}: ${f.rs(u.min)} – ${f.price(u.max)} ${f.per} (${rateLabel})`,
    [u.arrival > 0 ? `${f.tx("Arrival", "آمد")}: ${bags(u.arrival)}` : "", u.moisture ? `${f.tx("Moisture", "نمی")}: ${f.digits(u.moisture)}` : ""].filter(Boolean).join(" · "),
    ahead ? f.tx("Estimate. Price may change.", "اندازہ۔ ریٹ بدل سکتا ہے۔") : "",
  ]
    .filter(Boolean)
    .join("\n");

  const share = async () => {
    try {
      if (navigator.share) {
        await navigator.share({ title: f.tx("Zarai Mandi", "زرعی منڈی"), text: shareText });
        return;
      }
    } catch {
      return;
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(shareText)}`, "_blank", "noopener");
  };

  const pillBg = t === "up" ? C.upTint : t === "down" ? C.downTint : C.chip;
  const pillFg = t === "up" ? C.up : t === "down" ? C.down : C.ink2;
  const pillText = ahead
    ? changeWords
    : u.change === null
      ? f.tx("First report this week", "اس ہفتے کی پہلی رپورٹ")
      : prevText;

  // Today at the mandi: three short figures side by side.
  const facts: { label: string; value: string; ltr?: boolean; muted?: boolean }[] = [
    ...(ahead ? [{ label: (fc && !fc.reportOnDay) || !isLatest ? f.tx(`Rate on ${f.day(u.date)}`, `${f.day(u.date)} کا ریٹ`) : f.tx("Rate now", "ابھی کا ریٹ"), value: `${f.price(u.min)}–${f.price(u.max)}`, ltr: true }] : []),
    { label: f.tx("Arrival", "آمد"), value: u.arrival > 0 ? bags(u.arrival) : "—", muted: !(u.arrival > 0) },
    { label: f.tx("Moisture", "نمی"), value: u.moisture ? f.digits(u.moisture) : "—", ltr: !!u.moisture, muted: !u.moisture },
    ...(!ahead && u.week ? [{ label: f.tx("Last 7 days", "گزشتہ 7 دن"), value: bags(u.week.arrival) }] : []),
  ];

  return (
    <BottomSheet
      onClose={onClose}
      revealHeader
      title={ahead ? f.tx("Next week's expected price", "اگلے ہفتے کا متوقع ریٹ") : f.tx("Market update", "غلہ منڈی اپڈیٹ")}
      subtitle={updates.length > 1 ? `${byproductLabel} · ${f.tx(`${updates.length} mandis`, `${f.digits(updates.length)} منڈیاں`)}` : `${byproductLabel} · ${f.tx(`${place} Mandi`, `${placeLabel} منڈی`)}`}
      dir={f.dir}
      font={f.font}
      display={f.display}
      action={
        <div style={{ display: "flex", gap: 8 }}>
          <IconButton label={f.tx("Hear this", "سنیں")} onClick={() => onListen(spoken)}>
            <Icon name="speaker" size={19} color={C.brand} />
          </IconButton>
          <IconButton label={f.tx("Share", "شیئر کریں")} onClick={share}>
            <Icon name="share" size={18} color={C.ink2} />
          </IconButton>
        </div>
      }
      footer={
        <button
          type="button"
          onClick={() => (last ? onClose() : go(index + 1))}
          style={{ flex: 1, height: 50, borderRadius: 16, border: "none", background: last ? C.surface : C.brand, color: last ? C.ink : "#fff", boxShadow: last ? `inset 0 0 0 1px ${C.line}` : "none", fontSize: 15, fontWeight: 650, fontFamily: f.font, display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}
        >
          {last ? f.tx("Done", "ٹھیک ہے") : f.tx(`Next: ${stripMandi(updates[index + 1].mandiName)}`, `اگلی: ${tm(stripMandi(updates[index + 1].mandiName))}`)}
          {!last && <Icon name="arrowRight" size={17} width={2.4} color="#fff" flip={f.ur} />}
        </button>
      }
    >
      {updates.length > 1 && (
        <div ref={chipsRef} role="tablist" aria-label={f.tx("Mandis", "منڈیاں")} className="zm-hide-scrollbar" style={{ display: "flex", gap: 8, overflowX: "auto", margin: "0 -16px 12px", padding: "2px 16px" }}>
          {updates.map((x, i) => {
            const on = i === index;
            const fresh = !on && !isUpdateSeen(byproduct, x);
            return (
              <button
                key={x.key}
                data-i={i}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => go(i)}
                style={{ flexShrink: 0, display: "inline-flex", alignItems: "center", gap: 6, height: 36, padding: "0 14px", borderRadius: 999, border: on ? "none" : `1px solid ${C.line}`, background: on ? C.ink : C.surface, color: on ? "#fff" : C.ink2, fontSize: 13.5, fontWeight: 650, fontFamily: f.font }}
              >
                {tm(stripMandi(x.mandiName))}
                {fresh && <span aria-label={f.tx("new", "نیا")} style={{ width: 7, height: 7, borderRadius: 4, background: C.fav }} />}
              </button>
            );
          })}
        </div>
      )}

      <div
        key={u.key}
        className="zm-upd-in"
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") go(index + (f.ur ? -1 : 1));
          if (e.key === "ArrowLeft") go(index + (f.ur ? 1 : -1));
        }}
        tabIndex={-1}
        style={{ display: "flex", flexDirection: "column", gap: 12, minHeight: updates.length > 1 ? "min(48dvh, 460px)" : undefined, outline: "none", ["--zm-upd-from" as string]: `${(f.ur ? -1 : 1) * from * 28}px` }}
      >
        {/* The answer first: next week's price, and where it sits against now. */}
        <section style={{ borderRadius: 24, background: C.surface, padding: "18px 18px 16px", display: "flex", flexDirection: "column", gap: 12 }}>
          <span style={{ fontSize: 13.5, fontWeight: 600, color: C.muted, lineHeight: f.lh }}>
            {ahead
              ? f.tx(
                  `Expected at ${place} Mandi, ${h.kind === "forecast" ? (isLatest ? "next week" : `the week after ${f.day(u.date)}`) : h.label.toLowerCase()}`,
                  `${placeLabel} منڈی میں ${h.label} متوقع`,
                )
              : f.tx(`${place} Mandi, ${rateLabel.toLowerCase()} rate ${isLatest ? "today" : `on ${f.day(u.date)}`}`, `${placeLabel} منڈی، ${rateLabel} ریٹ ${isLatest ? "آج" : f.day(u.date)}`)}
          </span>
          <div style={{ display: "flex", alignItems: "baseline", gap: 6, flexWrap: "wrap", marginTop: -6 }}>
            <span style={{ fontSize: 15, fontWeight: 600, color: C.muted }}>{h.about ? f.tx(`about ${f.cur}`, `تقریباً ${f.cur}`) : f.cur}</span>
            <bdi dir="ltr" style={{ fontSize: 36, fontWeight: 800, letterSpacing: "-0.025em", color: C.ink, fontVariantNumeric: "tabular-nums", lineHeight: 1.1, fontFamily: f.ur ? undefined : f.display }}>
              {h.about ? f.price(h.min) : `${f.price(h.min)} – ${f.price(h.max)}`}
            </bdi>
            <span style={{ fontSize: 13, fontWeight: 500, color: C.muted }}>{f.per}</span>
          </div>

          {ahead ? (
            <PriceRuler
              f={f}
              now={{ min: u.min, max: u.max }}
              nowLabel={isLatest ? f.tx("Now", "ابھی") : f.day(u.date)}
              next={{ min: h.min, max: h.max }}
              nextLabel={isLatest ? h.label : f.tx("Estimate", "اندازہ")}
              actual={fc?.actual ?? null}
              tone={t}
            />
          ) : null}

          {pillText && (
            <span style={{ alignSelf: "flex-start", display: "inline-flex", alignItems: "center", gap: 6, padding: "5px 11px", borderRadius: 10, background: pillBg, color: pillFg, fontSize: 14, fontWeight: 700, lineHeight: f.lh }}>
              {ahead && t !== "flat" && <span aria-hidden="true">{t === "up" ? "▲" : "▼"}</span>}
              {pillText}
            </span>
          )}

          {fc?.actual && <Verdict f={f} estimate={h.change ?? 0} now={(u.min + u.max) / 2} actual={fc.actual} />}

          {reason && (
            <div style={{ display: "flex", gap: 10, alignItems: "flex-start", padding: "10px 12px", borderRadius: 14, background: C.favTint }}>
              <Icon name="info" size={17} width={2.2} color="#9A6B00" />
              <span style={{ fontSize: 14, fontWeight: 600, color: C.ink, lineHeight: f.lh }}>{reason}</span>
            </div>
          )}

          {ahead && (
            <span style={{ fontSize: 12, fontWeight: 500, color: C.muted, lineHeight: f.lh }}>
              {trend
                ? f.tx("Based on the last 2 weeks. Price may change.", "پچھلے 2 ہفتوں کی بنیاد پر۔ ریٹ بدل سکتا ہے۔")
                : fc
                ? f.tx(`Estimated by Zarai Mandi team, ${f.day(fc.published)}. Not guaranteed.`, `زرعی منڈی ٹیم کا اندازہ، ${f.day(fc.published)}۔ یقینی نہیں۔`)
                : f.tx("Estimated by Zarai Mandi team. Not guaranteed.", "زرعی منڈی ٹیم کا اندازہ۔ یقینی نہیں۔")}
              {fc?.old && <span style={{ color: C.down, fontWeight: 650 }}>{f.tx(" It may be out of date.", " شاید پرانا ہو۔")}</span>}
            </span>
          )}
        </section>

        {/* Today at the mandi: the figures behind it, side by side. */}
        <span style={{ fontSize: 13, fontWeight: 650, color: C.ink2, padding: "4px 6px 0", lineHeight: f.lh }}>{f.tx("At the mandi", "منڈی میں")}</span>
        <section style={{ borderRadius: 20, background: C.surface, padding: "14px 4px", display: "flex", marginTop: -6 }}>
          {facts.map((x, i) => (
            <div key={x.label} style={{ flex: x.ltr && x.value.includes("–") && ahead && i === 0 ? 1.35 : 1, minWidth: 0, padding: "0 12px", borderInlineStart: i ? `1px solid ${C.lineSoft}` : "none", display: "flex", flexDirection: "column", gap: 2 }}>
              <span style={{ fontSize: 12, fontWeight: 500, color: C.muted, lineHeight: f.lh, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{x.label}</span>
              <span style={{ fontSize: 15, fontWeight: 700, color: x.muted ? C.faint : C.ink, fontVariantNumeric: "tabular-nums", lineHeight: f.lh, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                {x.ltr ? <bdi dir="ltr">{x.value}</bdi> : x.value}
              </span>
            </div>
          ))}
        </section>

        {u.topBuyer && (
          <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "0 6px", fontSize: 13.5, color: C.ink2, lineHeight: f.lh }}>
            <Icon name="store" size={17} color={C.muted} width={2.1} />
            <span>
              {f.tx("Major buyer: ", "بڑے خریدار: ")}
              <b style={{ color: C.ink }}>{f.tx(u.topBuyer.en, u.topBuyer.ur)}</b>
            </span>
          </div>
        )}
      </div>
    </BottomSheet>
  );
}

/**
 * Now and next week as two bars on one scale. On opening, the next-week bar starts
 * where today's is and slides to its place, so the move reads before any number.
 */
function PriceRuler({
  f,
  now,
  nowLabel,
  next,
  nextLabel,
  actual,
  tone,
}: {
  f: Fmt;
  now: { min: number; max: number };
  nowLabel: string;
  next: { min: number; max: number };
  nextLabel: string;
  /** Earlier day: the rate a week later, drawn as a third bar. */
  actual: { min: number; max: number; date: string } | null;
  tone: "up" | "down" | "flat";
}) {
  const still = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const [moved, setMoved] = useState(!!still);
  useEffect(() => {
    if (still) return;
    const id = requestAnimationFrame(() => requestAnimationFrame(() => setMoved(true)));
    return () => cancelAnimationFrame(id);
  }, [still]);
  const lo = Math.min(now.min, next.min, actual?.min ?? Infinity);
  const hi = Math.max(now.max, next.max, actual?.max ?? -Infinity);
  const pad = Math.max((hi - lo) * 0.18, 40);
  const a = lo - pad;
  const span = hi + pad - a;
  const pos = (v: number) => ((v - a) / span) * 100;
  const bar = (r: { min: number; max: number }) => ({ start: pos(r.min), width: Math.max(pos(r.max) - pos(r.min), 2.5) });
  const n = bar(now);
  const x = moved ? bar(next) : n;
  const color = tone === "up" ? C.up : tone === "down" ? C.down : C.ink2;
  const row = (label: string, value: string, b: { start: number; width: number }, fill: string, strong: boolean, animate: boolean, valueColor?: string) => (
    <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 8 }}>
        <span style={{ fontSize: 12.5, fontWeight: 600, color: strong ? C.ink : C.muted, lineHeight: f.lh }}>{label}</span>
        <bdi dir="ltr" style={{ fontSize: 13, fontWeight: strong ? 750 : 600, color: valueColor ?? (strong ? color : C.ink2), fontVariantNumeric: "tabular-nums" }}>{value}</bdi>
      </div>
      <div style={{ position: "relative", height: 10, borderRadius: 5, background: C.track }} dir="ltr">
        <span
          style={{
            position: "absolute",
            top: 0,
            bottom: 0,
            left: `${b.start}%`,
            width: `${b.width}%`,
            borderRadius: 5,
            background: fill,
            transition: animate ? "left 700ms cubic-bezier(0.2, 0.8, 0.2, 1) 150ms, width 700ms cubic-bezier(0.2, 0.8, 0.2, 1) 150ms" : undefined,
          }}
        />
      </div>
    </div>
  );
  return (
    <div role="img" aria-label={f.tx(`Now ${now.min} to ${now.max}; ${nextLabel} ${next.min} to ${next.max}`, `ابھی ${now.min} سے ${now.max}؛ ${nextLabel} ${next.min} سے ${next.max}`)} style={{ display: "flex", flexDirection: "column", gap: 10, padding: "4px 0" }}>
      {row(nowLabel, `${f.price(now.min)}–${f.price(now.max)}`, n, "#B9C4C0", false, false)}
      {row(nextLabel, next.min === next.max ? `~${f.price(next.min)}` : `${f.price(next.min)}–${f.price(next.max)}`, x, color, true, true)}
      {actual && row(f.tx(`Actual, ${f.day(actual.date)}`, `اصل، ${f.day(actual.date)}`), `${f.price(actual.min)}–${f.price(actual.max)}`, moved ? bar(actual) : n, C.ink, true, true, C.ink)}
    </div>
  );
}

/**
 * Earlier day: did the price move the way the estimate said? One line, so the
 * customer can judge how far to trust next week's figure.
 */
function Verdict({ f, estimate, now, actual }: { f: Fmt; estimate: number; now: number; actual: { min: number; max: number; date: string } }) {
  const moved = Math.round((actual.min + actual.max) / 2 - now);
  const small = now * 0.004;
  const dirOf = (v: number) => (Math.abs(v) < small ? 0 : v > 0 ? 1 : -1);
  const right = dirOf(estimate) === dirOf(moved);
  const what =
    dirOf(moved) === 0
      ? f.tx("stayed about the same", "تقریباً برابر رہا")
      : f.tx(`went ${moved > 0 ? "up" : "down"} ${f.rs(Math.abs(moved))}`, `${f.rs(Math.abs(moved))} ${moved > 0 ? "بڑھا" : "کم ہوا"}`);
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 12px", borderRadius: 14, border: `1px solid ${right ? C.brandBorder : C.line}`, background: right ? C.brandTint : C.surfaceAlt }}>
      <span aria-hidden="true" style={{ width: 22, height: 22, borderRadius: 11, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", background: right ? C.brand : C.faint, color: "#fff", fontSize: 13, fontWeight: 800 }}>
        {right ? "✓" : "×"}
      </span>
      <span style={{ fontSize: 13.5, fontWeight: 600, color: C.ink, lineHeight: f.lh }}>
        {right
          ? f.tx(`Right direction: the price ${what} by ${f.day(actual.date)}.`, `اندازہ درست رہا: ${f.day(actual.date)} تک ریٹ ${what}۔`)
          : f.tx(`Off this time: the price ${what} by ${f.day(actual.date)}.`, `اس بار اندازہ نہیں ملا: ${f.day(actual.date)} تک ریٹ ${what}۔`)}
      </span>
    </div>
  );
}
