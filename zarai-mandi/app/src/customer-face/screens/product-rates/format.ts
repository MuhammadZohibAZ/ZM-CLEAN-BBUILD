import { toUrduDigits, URDU_FONT } from "../../shared/i18n/LangProvider";
import { CROP_PRICE_UNIT, type PriceUnit } from "../../shared/data/fertilizer";
import { BODY_FONT, DISPLAY_FONT } from "./theme";
import { displayUnit, type PriceUnitChoice } from "../../shared/priceUnit";

export type Lang = "en" | "ur";

const MONTHS_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_EN_FULL = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const MONTHS_UR = ["جنوری", "فروری", "مارچ", "اپریل", "مئی", "جون", "جولائی", "اگست", "ستمبر", "اکتوبر", "نومبر", "دسمبر"];
const DAYS_EN = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const DAYS_EN_FULL = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const DAYS_UR = ["اتوار", "پیر", "منگل", "بدھ", "جمعرات", "جمعہ", "ہفتہ"];

/** Language-aware formatting helpers, created once per render. `base`: the
 * price unit the product's rates are stored in (per 40 kg; fertilizer per 50 kg
 * bag). `choice`: the unit the customer wants them shown in; `rs`, `price`,
 * `per` and the "rupees" chart axis convert to it. `num` never converts (it also
 * counts bags). `usd`: rupees per US dollar, to show prices in dollars instead. */
export function makeFmt(lang: Lang, base: PriceUnit = CROP_PRICE_UNIT, choice: PriceUnitChoice = "std", usd: number | null = null) {
  const ur = lang === "ur";
  const unit = displayUnit(base, choice);
  const dollars = !!usd && usd > 0;
  const factor = unit.kg / base.kg / (dollars ? (usd as number) : 1);
  /** Decimals: dollars under $100 keep cents ($18.15, $0.45); rupees per kg keep paise. */
  const cents = (v: number) => (dollars ? Math.abs(v) < 100 : unit.kg < 10 && Math.abs(v) < 1000);
  const digits = (v: string | number) => (ur ? toUrduDigits(v) : String(v));
  const num = (n: number) => digits(Math.round(n).toLocaleString("en-US"));
  /** A price converted to the shown unit. Only per-kg prices keep paise
   * (101.25); every bigger unit shows whole rupees, as before. */
  const priceVal = (n: number) => {
    const v = n * factor;
    if (!cents(v)) return Math.round(v);
    return Math.round(v * 100) / 100;
  };
  const price = (n: number) => {
    const v = priceVal(n);
    const frac = cents(v);
    return digits(v.toLocaleString("en-US", { minimumFractionDigits: frac ? 2 : 0, maximumFractionDigits: 2 }));
  };
  // Urdu reads the number first ("4,584 روپے", "22 ستمبر"). Each value is one
  // right-to-left unit (RLI … PDI) with the number kept intact (LRI … PDI), so it
  // shows the same inside left-to-right boxes, charts and tooltips.
  const rtlUnit = (s: string) => (ur ? `\u2067${s}\u2069` : s);
  const ltrNum = (s: string) => `\u2066${s}\u2069`;
  const curWord = dollars ? (ur ? "ڈالر" : "$") : ur ? "روپے" : "Rs";
  const rs = (n: number) => (ur ? rtlUnit(`${ltrNum(price(n))} ${curWord}`) : dollars ? `$${price(n)}` : `Rs ${price(n)}`);
  const pct = (n: number) => `${digits(Math.abs(n).toFixed(1))}%`;
  const parse = (iso: string) => {
    const [y, m, d] = iso.split("-").map(Number);
    return new Date(y, m - 1, d);
  };
  const day = (iso: string, withWeekday = false) => {
    const d = parse(iso);
    const wd = withWeekday ? (ur ? `${DAYS_UR[d.getDay()]}، ` : `${DAYS_EN[d.getDay()]}, `) : "";
    return ur ? rtlUnit(`${wd}${ltrNum(digits(d.getDate()))} ${MONTHS_UR[d.getMonth()]}`) : `${wd}${d.getDate()} ${MONTHS_EN[d.getMonth()]}`;
  };
  const dayYear = (iso: string) => rtlUnit(`${day(iso, true)} ${ur ? ltrNum(digits(parse(iso).getFullYear())) : parse(iso).getFullYear()}`);
  const dayFullYear = (iso: string) => {
    const d = parse(iso);
    return ur
      ? rtlUnit(`${ltrNum(digits(d.getDate()))} ${MONTHS_UR[d.getMonth()]} ${ltrNum(digits(d.getFullYear()))}`)
      : `${d.getDate()} ${MONTHS_EN_FULL[d.getMonth()]} ${d.getFullYear()}`;
  };
  const dayFullWeekdayYear = (iso: string) => {
    const d = parse(iso);
    const wd = ur ? `${DAYS_UR[d.getDay()]}، ` : `${DAYS_EN_FULL[d.getDay()]}, `;
    return ur
      ? rtlUnit(`${wd}${ltrNum(digits(d.getDate()))} ${MONTHS_UR[d.getMonth()]} ${ltrNum(digits(d.getFullYear()))}`)
      : `${wd}${d.getDate()} ${MONTHS_EN_FULL[d.getMonth()]} ${d.getFullYear()}`;
  };
  return {
    ur,
    digits,
    num,
    /** A price in the shown unit, without "Rs". */
    price,
    /** A price in the shown unit as a plain number, for read-aloud text. */
    priceVal,
    rs,
    /** True when prices are shown in another unit than the product's own. */
    converted: factor !== 1,
    /** Prices are in US dollars. */
    dollars,
    /** "Rs" / "$" (Urdu: روپے / ڈالر), for a heading beside a bare number. */
    cur: curWord,
    /** "PKR" / "USD" (Urdu: روپے / ڈالر), for table subtitles. */
    curCode: ur ? curWord : dollars ? "USD" : "PKR",
    /** The currency read aloud: "rupees" / "dollars". */
    curSpoken: dollars ? (ur ? "ڈالر" : "dollars") : ur ? "روپے" : "rupees",
    pct,
    day,
    dayYear,
    dayFullYear,
    dayFullWeekdayYear,
    /** "per 40 kg" / "per 50 kg bag" in the current language. */
    per: ur ? unit.ur : unit.en,
    /** The unit as read aloud ("per 40 kilo"). */
    perSpoken: ur ? unit.spokenUr : unit.spokenEn,
    /** Pick the English or Urdu string. */
    tx: (en: string, urText: string) => (ur ? urText : en),
    /** Arrival unit from the data ("50 kg") in the current language. */
    unit: (u: string) => (ur ? (u || "").replace(/\bkg\s*(\d+)\b/gi, "$1 کلو").replace(/(\d+)\s*kgs?\b/gi, "$1 کلو").replace(/\bkgs?\b/gi, "کلو").trim() : u),
    font: ur ? URDU_FONT : BODY_FONT,
    display: ur ? URDU_FONT : DISPLAY_FONT,
    /** Nastaliq needs far more line height than Latin text. */
    lh: ur ? 1.9 : 1.3,
    dir: (ur ? "rtl" : "ltr") as "rtl" | "ltr",
  };
}

export type Fmt = ReturnType<typeof makeFmt>;

export const stripMandi = (s?: string) => (s || "").replace(/\s*(mandi|منڈی)$/i, "").trim();
export const normLoc = (s?: string) => stripMandi(s).toLowerCase();
/** Arrivals are counted in bags whose weight varies (40, 50, 100 kg...): "50 kg bags". */
export const bagSize = (f: { unit: (u: string) => string; tx: (en: string, ur: string) => string }, unit: string) =>
  unit && unit.trim() ? `${f.unit(unit.trim())} ${f.tx("bags", "بوریاں")}` : "";

export const shortRate = (label: string) => (label || "").replace(/\s*(rates?|ریٹس?)$/i, "").trim();

export const signed = (n: number) => (n > 0.05 ? 1 : n < -0.05 ? -1 : 0);
export const arrow = (n: number) => (signed(n) > 0 ? "▲" : signed(n) < 0 ? "▼" : "●");

/**
 * Y-axis convention shared by every chart in the app: prices on a "Rupees"
 * axis; arrivals on a "Bags" axis, counted in thousands only once the scale
 * reaches above 99,999 (e.g. 120,000 bags reads "120" on a "Bags (k)" axis).
 * Otherwise the whole number is represented on the y-axis and "(k)" is omitted.
 */
export type AxisUnit = "rupees" | "bags";
export function axisSpec(f: Fmt, unit: AxisUnit, top: number): { title: string; format: (v: number) => string } {
  if (unit === "rupees") return { title: f.cur, format: (v) => f.price(v) };
  const k = top > 99999;
  return {
    title: k ? f.tx("Bags (k)", "بوریاں (ہزار)") : f.tx("Bags", "بوریاں"),
    format: (v) => (k ? f.digits(Number((v / 1000).toFixed(0))) : f.num(v)),
  };
}

/** Round tick values (1, 2, 5 × 10ⁿ steps) from 0 up to `top`, at most `count` of them. */
export function niceTicks(top: number, count = 3): number[] {
  if (!(top > 0)) return [];
  const raw = top / (count + 1);
  const p = 10 ** Math.floor(Math.log10(raw));
  const m = raw / p;
  const step = (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p;
  const out: number[] = [];
  for (let v = step; v < top && out.length < count + 1; v += step) out.push(v);
  return out;
}
