import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

import { stripMandi, shortRate, type Fmt } from "./format";
import { markUpdateSeen, type MandiUpdate } from "./mandiUpdates";
import { C } from "./theme";
import { BottomSheet, ChangePill, Icon, IconButton, type IconName } from "./ui";

const DAY_MS = 86_400_000;
const isDayBefore = (a: string, b: string) => Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`) === DAY_MS;

/**
 * Zarai Mandi's daily note for one by-product at one mandi, as cards instead of
 * the WhatsApp paragraph: the rate first and largest, then arrivals and
 * moisture, last week, and the analyst outlook kept apart from the verified
 * numbers. Several mandis = several cards (dots, swipe or Next).
 */
export function MandiUpdateSheet({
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
  /** The updates are for the newest day ("Today"); otherwise the card names the day. */
  isLatest?: boolean;
  f: Fmt;
  tm: (s: string) => string;
  tr: (s: string) => string;
  /** Catalogue name, used to remember which updates were read. */
  byproduct: string;
  /** Name in the current language. */
  byproductLabel: string;
  updates: MandiUpdate[];
  startIndex?: number;
  onClose: () => void;
  onListen: (text: string) => void;
}) {
  const [index, setIndex] = useState(() => Math.min(Math.max(0, startIndex), updates.length - 1));
  const [from, setFrom] = useState(0); // -1 / 1: which side the card slides in from
  const u = updates[index];
  const last = index === updates.length - 1;

  useEffect(() => {
    if (u) markUpdateSeen(byproduct, u);
  }, [byproduct, u]);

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

  // Swipe between mandis (mirrored in Urdu, where the next card is on the left).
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
    const forward = f.ur ? dx > 0 : dx < 0;
    go(index + (forward ? 1 : -1));
  };

  if (!u) return null;

  const place = stripMandi(u.mandiName);
  const placeLabel = tm(place);
  const rateLabel = shortRate(tr(u.rateType));
  const unit = u.arrivalUnit;
  const bags = (n: number) => `${f.num(n)} ${f.tx("bags", "بوریاں")}`;

  // Change against the mandi's previous report.
  const vsEn = u.prevDate ? (isDayBefore(u.prevDate, u.date) ? "yesterday" : f.day(u.prevDate)) : "";
  const vsUr = u.prevDate ? (isDayBefore(u.prevDate, u.date) ? "کل" : f.day(u.prevDate)) : "";
  const flat = u.change !== null && Math.abs(u.change) < 1;
  const changeText =
    u.change === null
      ? f.tx("First report this week", "اس ہفتے کی پہلی رپورٹ")
      : flat
        ? f.tx(`Same as ${vsEn}`, `${vsUr} کے مقابلے میں کوئی تبدیلی نہیں`)
        : f.tx(`${u.change > 0 ? "▲" : "▼"} Rs ${f.num(Math.abs(u.change))} vs ${vsEn}`, `${u.change > 0 ? "▲" : "▼"} ${f.rs(Math.abs(u.change))} ${vsUr} کے مقابلے`);
  const changeSpoken =
    u.change === null
      ? f.tx("This is the first report this week.", "یہ اس ہفتے کی پہلی رپورٹ ہے۔")
      : flat
        ? f.tx(`The rate is the same as ${vsEn}.`, `${vsUr} کے مقابلے میں ریٹ میں کوئی تبدیلی نہیں ہوئی۔`)
        : f.tx(
            `The rate is ${Math.abs(u.change)} rupees ${u.change > 0 ? "higher" : "lower"} than ${vsEn}.`,
            `${vsUr} کے مقابلے میں ریٹ ${Math.abs(u.change)} روپے ${u.change > 0 ? "زیادہ" : "کم"} ہے۔`,
          );

  // Ops' next-week price (Admin Panel) replaces the sample analyst outlook when present.
  const fc = u.forecast;
  const o = fc ? undefined : u.outlook;
  const oUp = o ? o.change > 0 : false;
  const fcFlat = fc ? Math.abs(fc.change) < 1 : false;
  const fcChangeText = fc
    ? fcFlat
      ? f.tx("About the same as now", "تقریباً موجودہ ریٹ جتنا")
      : f.tx(
          `About Rs ${f.num(Math.abs(fc.change))} ${fc.change > 0 ? "higher" : "lower"} than now`,
          `موجودہ ریٹ سے تقریباً ${f.rs(Math.abs(fc.change))} ${fc.change > 0 ? "زیادہ" : "کم"}`,
        )
    : "";
  // The rate card's day: "Today" only when the report is from the day shown.
  const rateDayLabel =
    fc && !fc.reportOnDay ? f.tx(`Latest rate · ${f.day(u.date)}`, `تازہ ترین ریٹ · ${f.day(u.date)}`) : isLatest ? f.tx("Today", "آج") : f.day(u.date);

  // Read aloud and shared as text: the same facts as the card, in order.
  const spoken = [
    fc
      ? f.tx(
          `Next week at ${place} Mandi, ${byproductLabel} is expected at ${fc.min} to ${fc.max} rupees ${f.perSpoken}, ${fcFlat ? "about the same as now" : `about ${Math.abs(fc.change)} rupees ${fc.change > 0 ? "higher" : "lower"} than now`}.${fc.reason ? ` Reason: ${fc.reason.en}.` : ""} This is an expected price, not a guaranteed one.`,
          `اگلے ہفتے ${placeLabel} منڈی میں ${byproductLabel} کا متوقع ریٹ ${fc.min} سے ${fc.max} روپے ${f.perSpoken} ہے، ${fcFlat ? "تقریباً موجودہ ریٹ جتنا" : `موجودہ ریٹ سے تقریباً ${Math.abs(fc.change)} روپے ${fc.change > 0 ? "زیادہ" : "کم"}`}۔${fc.reason ? ` وجہ: ${fc.reason.ur}۔` : ""} یہ متوقع ریٹ ہے، یقینی نہیں۔`,
        )
      : "",
    f.tx(
      `${place} Mandi, ${byproductLabel}, ${rateLabel} rate, ${u.min} to ${u.max} rupees ${f.perSpoken}.`,
      `${placeLabel} منڈی میں ${byproductLabel} کا ${rateLabel} ریٹ ${u.min} سے ${u.max} روپے ${f.perSpoken} رہا۔`,
    ),
    changeSpoken,
    u.arrival > 0 ? f.tx(`Arrival ${u.arrival} bags of ${unit}.`, `آج تقریباً ${u.arrival} بوریاں آئیں۔`) : "",
    u.moisture ? f.tx(`Moisture ${u.moisture.replace("–", " to ")}.`, `نمی ${u.moisture.replace("–", " سے ")} رہی۔`) : "",
    u.week ? f.tx(`Last week arrivals were about ${u.week.arrival} bags.`, `گزشتہ ہفتے تقریباً ${u.week.arrival} بوریاں آئیں۔`) : "",
    u.topBuyer ? f.tx(`The major buyer was ${u.topBuyer.en}.`, `بڑے خریدار ${u.topBuyer.ur} رہے۔`) : "",
    o
      ? f.tx(
          `Outlook: ${o.condition.en.toLowerCase()} over the next ${o.daysFrom} to ${o.daysTo} days, the rate may ${oUp ? "rise" : "fall"} by about ${Math.abs(o.change)} rupees, to around ${o.target} rupees. This is an estimate, not a guaranteed price.`,
          `اندازہ: ${o.condition.ur} تو اگلے ${o.daysFrom} سے ${o.daysTo} دنوں میں ریٹ تقریباً ${Math.abs(o.change)} روپے ${oUp ? "بڑھ" : "کم ہو"} کر ${o.target} روپے تک جا سکتا ہے۔ یہ اندازہ ہے، یقینی ریٹ نہیں۔`,
        )
      : "",
  ]
    .filter(Boolean)
    .join(" ");

  const shareText = [
    f.tx(`Zarai Mandi update: ${byproductLabel}`, `زرعی منڈی اپڈیٹ: ${byproductLabel}`),
    `${f.tx(`${place}, ${u.province}`, `${placeLabel}، ${tm(u.province)}`)} · ${f.dayFullWeekdayYear(u.date)}`,
    fc
      ? `${f.tx("Next week (expected)", "اگلا ہفتہ (متوقع)")}: ${f.rs(fc.min)} – ${f.num(fc.max)} ${f.per} (${fcChangeText})${fc.reason ? ` · ${f.tx(fc.reason.en, fc.reason.ur)}` : ""}`
      : "",
    `${f.tx(`${rateLabel} rate`, `${rateLabel} ریٹ`)}: ${f.rs(u.min)} – ${f.num(u.max)} ${f.per} (${changeText.replace(/[▲▼]\s*/, "")})`,
    [u.arrival > 0 ? `${f.tx("Arrival", "آمد")}: ${bags(u.arrival)}${unit ? ` (${f.unit(unit)})` : ""}` : "", u.moisture ? `${f.tx("Moisture", "نمی")}: ${f.digits(u.moisture)}` : ""].filter(Boolean).join(" · "),
    u.week || u.topBuyer
      ? `${f.tx("Last 7 days", "گزشتہ 7 دن")}: ${[u.week ? bags(u.week.arrival) : "", u.topBuyer ? `${f.tx("top buyer", "بڑے خریدار")} ${f.tx(u.topBuyer.en, u.topBuyer.ur)}` : ""].filter(Boolean).join(" · ")}`
      : "",
    o
      ? f.tx(
          `Outlook (analyst view): ${o.condition.en.toLowerCase()} over the next ${o.daysFrom}–${o.daysTo} days, about ${oUp ? "+" : "−"}Rs ${f.num(Math.abs(o.change))}, to about Rs ${f.num(o.target)} ${f.per}. Not a guaranteed price.`,
          `اندازہ (تجزیہ کار کی رائے): ${o.condition.ur} تو اگلے ${f.digits(o.daysFrom)} سے ${f.digits(o.daysTo)} دنوں میں تقریباً ${f.rs(o.target)} ${f.per}۔ یقینی ریٹ نہیں۔`,
        )
      : "",
  ]
    .filter(Boolean)
    .join("\n");

  const share = async () => {
    try {
      if (navigator.share) {
        await navigator.share({ title: f.tx("Zarai Mandi update", "زرعی منڈی اپڈیٹ"), text: shareText });
        return;
      }
    } catch {
      return; // cancelled
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(shareText)}`, "_blank", "noopener");
  };

  const label: CSSProperties = { fontSize: 11.5, fontWeight: 700, letterSpacing: f.ur ? 0 : "0.06em", textTransform: f.ur ? "none" : "uppercase", color: C.muted, lineHeight: f.lh };

  return (
    <BottomSheet
      onClose={onClose}
      revealHeader
      title={f.tx(`${place} Mandi`, `${placeLabel} منڈی`)}
      subtitle={`${byproductLabel} · ${tm(u.province)} · ${f.dayYear(u.date)}`}
      dir={f.dir}
      font={f.font}
      display={f.display}
      action={
        <div style={{ display: "flex", gap: 8 }}>
          <IconButton label={f.tx("Hear this update", "یہ اپڈیٹ سنیں")} onClick={() => onListen(spoken)}>
            <Icon name="speaker" size={19} color={C.brand} />
          </IconButton>
          <IconButton label={f.tx("Share this update", "یہ اپڈیٹ شیئر کریں")} onClick={share}>
            <Icon name="share" size={18} color={C.ink2} />
          </IconButton>
        </div>
      }
      footer={
        <div style={{ flex: 1, display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
          {updates.length > 1 && (
            <div role="tablist" aria-label={f.tx("Market Updates", "غلہ منڈی اپڈیٹس")} style={{ display: "flex", alignItems: "center", gap: 2 }}>
              {updates.map((x, i) => (
                <button
                  key={x.key}
                  type="button"
                  role="tab"
                  aria-selected={i === index}
                  aria-label={f.tx(`${stripMandi(x.mandiName)}, update ${i + 1} of ${updates.length}`, `${tm(stripMandi(x.mandiName))}، ${f.digits(updates.length)} میں سے ${f.digits(i + 1)}`)}
                  onClick={() => go(i)}
                  style={{ width: 22, height: 32, padding: 0, border: "none", background: "transparent", display: "flex", alignItems: "center", justifyContent: "center" }}
                >
                  <span style={{ width: i === index ? 18 : 7, height: 7, borderRadius: 4, background: i === index ? C.brand : C.arrivalSoft, transition: "width 220ms ease, background 220ms ease" }} />
                </button>
              ))}
            </div>
          )}
          <span style={{ flex: 1 }} />
          {index > 0 && (
            <button
              type="button"
              onClick={() => go(index - 1)}
              style={{ height: 48, padding: "0 18px", borderRadius: 16, border: `1px solid ${C.line}`, background: C.surface, color: C.ink, fontSize: 14.5, fontWeight: 600, fontFamily: f.font, flexShrink: 0 }}
            >
              {f.tx("Previous", "پچھلی")}
            </button>
          )}
          <button
            type="button"
            onClick={() => (last ? onClose() : go(index + 1))}
            style={{ height: 48, padding: "0 20px", borderRadius: 16, border: "none", background: C.brand, color: "#fff", fontSize: 14.5, fontWeight: 600, fontFamily: f.font, display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}
          >
            {last ? f.tx("Done", "ٹھیک ہے") : f.tx("Next mandi", "اگلی منڈی")}
            {!last && <Icon name="arrowRight" size={17} width={2.4} color="#fff" flip={f.ur} />}
          </button>
        </div>
      }
    >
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
        // A steady height, so the sheet doesn't jump between mandis with more or less to say.
        style={{ display: "flex", flexDirection: "column", gap: 12, minHeight: updates.length > 1 ? "min(60dvh, 600px)" : undefined, outline: "none", ["--zm-upd-from" as string]: `${(f.ur ? -1 : 1) * from * 28}px` }}
      >
        {/* Next week: what customers plan on, from Ops (Admin Panel → Mandi outlook). */}
        {fc && (
          <section style={{ borderRadius: 20, background: C.brandTint, border: `1px solid ${C.brandBorder}`, padding: "16px 16px 14px", display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <Icon name="trend" size={16} color={C.brandDeep} width={2.3} flip={f.ur} />
              <span style={{ ...label, color: C.brandDeep }}>{f.tx("Next week", "اگلا ہفتہ")}</span>
              <span style={{ marginInlineStart: "auto", padding: "2px 8px", borderRadius: 999, fontSize: 11, fontWeight: 700, color: C.brandDeep, background: C.surface, border: `1px solid ${C.brandBorder}`, lineHeight: f.lh }}>
                {f.tx("Expected price", "متوقع ریٹ")}
              </span>
            </div>
            <div style={{ display: "flex", alignItems: "baseline", gap: 6, flexWrap: "wrap" }}>
              <span style={{ fontSize: 15, fontWeight: 600, color: C.brandDeep }}>{f.tx("Rs", "روپے")}</span>
              <bdi dir="ltr" style={{ fontSize: 30, fontWeight: 800, letterSpacing: "-0.02em", color: C.ink, fontVariantNumeric: "tabular-nums", lineHeight: 1.1, fontFamily: f.ur ? undefined : f.display }}>
                {f.num(fc.min)} – {f.num(fc.max)}
              </bdi>
              <span style={{ fontSize: 13, fontWeight: 500, color: C.muted }}>{f.per}</span>
            </div>
            <div>
              <ChangePill value={fcFlat ? 0 : fc.change} text={`${fcFlat ? "" : fc.change > 0 ? "▲ " : "▼ "}${fcChangeText}`} />
            </div>
            {fc.reason && (
              <span style={{ fontSize: 14, fontWeight: 600, color: C.ink2, lineHeight: f.lh }}>
                {f.tx("Why: ", "وجہ: ")}
                <span style={{ fontWeight: 500 }}>{f.tx(fc.reason.en, fc.reason.ur)}</span>
              </span>
            )}
            <span style={{ fontSize: 12, fontWeight: 500, color: C.muted, lineHeight: f.lh }}>
              {f.tx(
                `Zarai Mandi team · ${f.day(fc.published)}. Expected price, not guaranteed.`,
                `زرعی منڈی ٹیم · ${f.day(fc.published)}۔ متوقع ریٹ، یقینی نہیں۔`,
              )}
            </span>
            {fc.old && (
              <span style={{ fontSize: 12, fontWeight: 600, color: C.down, lineHeight: f.lh }}>
                {f.tx(`Published on ${f.day(fc.published)}, it may be out of date.`, `یہ ${f.day(fc.published)} کو شائع ہوا، شاید پرانا ہو۔`)}
              </span>
            )}
          </section>
        )}

        {/* Today: the rate first and largest. */}
        <section style={{ borderRadius: 20, background: C.surface, padding: "16px 16px 14px", display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <span style={label}>{rateDayLabel}</span>
            <span style={{ padding: "2px 8px", borderRadius: 6, fontSize: 11.5, fontWeight: 600, color: C.ink2, background: C.chip, lineHeight: f.lh }}>{f.tx(`${rateLabel} rate`, `${rateLabel} ریٹ`)}</span>
          </div>
          <div style={{ display: "flex", alignItems: "baseline", gap: 6, flexWrap: "wrap" }}>
            <span style={{ fontSize: 15, fontWeight: 600, color: C.muted }}>{f.tx("Rs", "روپے")}</span>
            <bdi dir="ltr" style={{ fontSize: 30, fontWeight: 800, letterSpacing: "-0.02em", color: C.ink, fontVariantNumeric: "tabular-nums", lineHeight: 1.1, fontFamily: f.ur ? undefined : f.display }}>
              {f.num(u.min)} – {f.num(u.max)}
            </bdi>
            <span style={{ fontSize: 13, fontWeight: 500, color: C.muted }}>{f.per}</span>
          </div>
          <div>
            <ChangePill value={flat || u.change === null ? 0 : u.change} text={changeText} />
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 2 }}>
            <Stat
              f={f}
              icon="box"
              title={f.tx("Arrival", "آمد")}
              value={u.arrival > 0 ? bags(u.arrival) : f.tx("Not reported", "رپورٹ نہیں")}
              note={u.arrival > 0 && unit ? f.tx(`${unit} bags`, `${f.unit(unit)} والی بوریاں`) : undefined}
              muted={!(u.arrival > 0)}
            />
            <Stat f={f} icon="drop" title={f.tx("Moisture", "نمی")} value={u.moisture ? f.digits(u.moisture) : f.tx("Not reported", "رپورٹ نہیں")} muted={!u.moisture} ltr={!!u.moisture} />
          </div>
        </section>

        {/* Last week. */}
        {(u.week || u.topBuyer) && (
          <section style={{ borderRadius: 20, background: C.surface, padding: "14px 16px", display: "flex", flexDirection: "column", gap: 10 }}>
            <span style={label}>{f.tx("Last 7 days", "گزشتہ 7 دن")}</span>
            {u.week && (
              <Line f={f} icon="box" title={f.tx("Total arrival", "کل آمد")}>
                {bags(u.week.arrival)}
                {unit && <span style={{ fontWeight: 500, color: C.muted }}>{` (${f.unit(unit)})`}</span>}
              </Line>
            )}
            {u.topBuyer && (
              <Line f={f} icon="store" title={f.tx("Major buyer", "بڑے خریدار")}>
                {f.tx(u.topBuyer.en, u.topBuyer.ur)}
              </Line>
            )}
          </section>
        )}

        {/* Outlook: an analyst's estimate, kept visibly apart from the verified numbers. */}
        {o && (
          <section style={{ borderRadius: 20, background: C.surfaceAlt, border: `1.5px dashed ${C.brandBorder}`, padding: "14px 16px", display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <Icon name="trend" size={16} color={C.brandDeep} width={2.3} flip={f.ur} />
              <span style={{ ...label, color: C.brandDeep }}>{f.tx("Zarai Mandi outlook", "زرعی منڈی کا اندازہ")}</span>
              <span style={{ marginInlineStart: "auto", padding: "2px 8px", borderRadius: 999, fontSize: 11, fontWeight: 700, color: C.ink2, background: C.surface, border: `1px solid ${C.line}`, lineHeight: f.lh }}>
                {f.tx("Analyst view", "تجزیہ کار کی رائے")}
              </span>
            </div>
            <span style={{ fontSize: 13.5, fontWeight: 500, color: C.ink2, lineHeight: f.lh }}>
              {f.tx(
                `${o.condition.en} over the next ${o.daysFrom}–${o.daysTo} days:`,
                `${o.condition.ur} تو اگلے ${f.digits(o.daysFrom)} سے ${f.digits(o.daysTo)} دنوں میں:`,
              )}
            </span>
            <div style={{ display: "flex", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}>
              <bdi dir="ltr" style={{ fontSize: 20, fontWeight: 800, color: oUp ? C.up : C.down, fontVariantNumeric: "tabular-nums" }}>
                {oUp ? "+" : "−"}
                {f.ur ? f.num(Math.abs(o.change)) : `Rs ${f.num(Math.abs(o.change))}`}
              </bdi>
              <span style={{ fontSize: 14, fontWeight: 600, color: C.ink, lineHeight: f.lh }}>
                {f.tx(`to about Rs ${f.num(o.target)} ${f.per}`, `تقریباً ${f.rs(o.target)} ${f.per} تک`)}
              </span>
            </div>
            <span style={{ fontSize: 12, fontWeight: 500, color: C.muted, lineHeight: f.lh }}>
              {f.tx("An estimate by our market team, not a guaranteed price.", "یہ ہماری مارکیٹ ٹیم کا اندازہ ہے، یقینی ریٹ نہیں۔")}
            </span>
          </section>
        )}

        <span style={{ fontSize: 11.5, fontWeight: 500, color: C.faint, textAlign: "center", lineHeight: f.lh }}>
          {f.tx("Rate, arrival and moisture are from approved reports.", "ریٹ، آمد اور نمی منظور شدہ رپورٹس سے ہیں۔")}
          {fc ? f.tx(" Next week's expected price is our team's estimate.", " اگلے ہفتے کا متوقع ریٹ ہماری ٹیم کا اندازہ ہے۔") : ""}
          {updates.length > 1 ? f.tx(" Swipe for other mandis.", " دوسری منڈیوں کے لیے سوائپ کریں۔") : ""}
        </span>
      </div>
    </BottomSheet>
  );
}

function Stat({ f, icon, title, value, note, muted, ltr }: { f: Fmt; icon: IconName; title: string; value: string; note?: string; muted?: boolean; ltr?: boolean }) {
  return (
    <div style={{ borderRadius: 14, background: C.surfaceAlt, padding: "10px 12px", display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
      <span style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 600, color: C.muted, lineHeight: f.lh }}>
        <Icon name={icon} size={14} color={C.muted} width={2.2} />
        {title}
      </span>
      <span style={{ fontSize: 16, fontWeight: 700, color: muted ? C.faint : C.ink, fontVariantNumeric: "tabular-nums", lineHeight: f.lh, overflowWrap: "break-word" }}>{ltr ? <bdi dir="ltr">{value}</bdi> : value}</span>
      {note && <span style={{ fontSize: 11.5, fontWeight: 500, color: C.muted, lineHeight: f.lh }}>{note}</span>}
    </div>
  );
}

function Line({ f, icon, title, children }: { f: Fmt; icon: IconName; title: string; children: ReactNode }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
      <span style={{ width: 36, height: 36, borderRadius: 12, background: C.brandTint, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
        <Icon name={icon} size={17} color={C.brandDeep} width={2.2} />
      </span>
      <div style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
        <span style={{ fontSize: 12, fontWeight: 600, color: C.muted, lineHeight: f.lh }}>{title}</span>
        <span style={{ fontSize: 15, fontWeight: 700, color: C.ink, lineHeight: f.lh, overflowWrap: "break-word" }}>{children}</span>
      </div>
    </div>
  );
}
