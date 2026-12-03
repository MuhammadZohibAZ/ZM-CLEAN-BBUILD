// Prototype 4 · "Simple & transparent" — built from the ops brief:
// data forms, video upload, monthly payment maths, half/full-day attendance, Ops submitting on the rep's behalf,
// Snapchat-style offline sending (outbox with status ticks), CNIC documents, payments shown, records for transparency.
// Same light theme and fonts as the other prototypes; the layout is plainer, bigger and record-first.
import type React from "react";
import type { CSSProperties, ReactNode } from "react";
import { useEffect, useState } from "react";
import { REP, REPS, logInAs, repByPhone, type RepLine } from "./p4-reps";
import { liveNotes, sendLiveRates } from "../lib/repLive";
import SUBS_JSON from "./p4-submissions.json";
import { DATA as KIT, GROUPS, Ic, Img, PHOTO, Screen, TILES, d, fmt, tile } from "./kit";
import { BrandSheet, TYPE } from "./brand";
import formsJson from "./p4-forms.json";
import { ProductIcon as BaseProductIcon } from "../customer-face/components/ProductIcon";
import { getProductPngIcon } from "../customer-face/shared/data/productPngIcons";
// a few products have their own picture that the shared lookup misses (Peach even got the Peas icon)
const ICON_FIX: Record<string, string> = { mango: "fruits/mango.jpg", banana: "fruits/banana.jpg", grapes: "fruits/grapes.jpg", potato: "vegetables/Potato-White.png", "bottle gourd": "vegetables/Bottle-Gourd.png", "ridge gourd": "vegetables/Ridge-Gourd.png", peach: "" };
// group names as the customer app shows them
const GROUP_LABEL: Record<string, string> = { "Agri Inputs": "Agri-Inputs", Kiryana: "Grocery", Fertilizer: "Agri-Inputs" };
/** a product or group name as the customer app shows it (Kiryana → Grocery, Fertilizer → Agri-Inputs); the data keeps its own names */
const shown = (name: string) => GROUP_LABEL[name] ?? name;
// a Today row's picture: its tile, or (a product without a tile, e.g. Sugar) the shared picture by its name
const RowIcon = ({ x, size }: { x: { slug: string | null; name: string }; size: number }) => (x.slug ? <Img slug={x.slug} size={size} /> : <ProductIcon name={x.name} size={size} />);
function ProductIcon({ name, vertical, size = 44 }: { name: string; vertical?: string; size?: number }) {
  const k = name.toLowerCase().replace(/_/g, " ").trim();
  // the customer app's own picture for this product (src/icons/<name>.png) comes first, so both apps match
  const png = getProductPngIcon(name);
  if (png) return <BaseProductIcon name={name} vertical={vertical} size={size} src={png} />;
  if (!(k in ICON_FIX)) return <BaseProductIcon name={name} vertical={vertical} size={size} />;
  if (!ICON_FIX[k]) return <BaseProductIcon name="" vertical={vertical} size={size} />; // no own picture: the group one
  return <img src={`/src/icons/by-products/${ICON_FIX[k]}`} alt={name} style={{ width: size, height: size, objectFit: "contain", borderRadius: 8, display: "block", flex: "none" }} />;
}

const C = { bg: "#F3F8F7", card: "#FFFFFF", ink: "#12302C", muted: "#566C68", faint: "#5F7470", hint: "#92A5A1", green: "#0E645C", deep: "#08443E", gold: "#FECD85", tint: "#E2F0EE", line: "#DDE8E6", amber: "#B7791F", amberTint: "#FFF4DD", red: "#C2410C", redTint: "#FDECE6", blue: "#2563A8", blueTint: "#E6EFFA" };
const H = "'Montserrat', sans-serif";
const B = "'Inter', sans-serif"; // body text on boards
const card: CSSProperties = { background: C.card, borderRadius: 18, border: `1px solid ${C.line}` };
const btn = (kind: "primary" | "soft" | "ghost" = "primary"): CSSProperties => ({ height: 52, borderRadius: 14, border: kind === "ghost" ? `1.5px solid ${C.line}` : 0, background: kind === "primary" ? C.green : kind === "soft" ? C.tint : "#FFFFFF", color: kind === "primary" ? "#FFFFFF" : kind === "soft" ? C.green : C.ink, font: `700 15px ${H}`, display: "flex", alignItems: "center", justifyContent: "center", gap: 8, width: "100%" });
const title: CSSProperties = { font: `800 24px/1.2 ${H}`, color: C.ink, margin: 0 };
const h2: CSSProperties = { font: `700 16px ${H}`, color: C.ink, margin: 0 };
const sub: CSSProperties = { fontSize: 13.5, color: C.muted, margin: 0, lineHeight: 1.45 };

// ── rules & data for this prototype ─────────────────────────────────────────
// Pay follows Zarai Mandi's monthly reps payment sheet: a rep is paid per LINE (one station × one category). A line
// pays its monthly amount spread over the period's working days, and earns a day's share on each day its rates reach
// us; a day without its rates earns nothing for that line. The mandi is closed on Fridays; every other day counts.
// The pay period runs from the 12th to the 11th of the next month. Days come from the reps' submissions sheet
// (p4-submissions.json, 11–21 Oct 2026); 12 Sep – 11 Oct is known only as totals (the payment sheet).
// The rep is whoever logged in (p4-reps.ts: the six reps in the submissions sheet).
type Sub = { rep: string; date: string; time?: string; criteria?: string; priceType?: string; product?: string; item?: string; province?: string; station?: string; origin?: string; variety?: string; min?: number; max?: number; arrivals?: number; unit?: number; moisture?: number; color?: string; newOld?: string; specs?: string; quality?: string };
const DATA = { ...KIT, name: REP.name, first: REP.first, phone: REP.phone.replace(/\D/g, ""), mandi: `${REP.lines[0].station} Mandi`, city: REP.lines[0].station, province: REP.province };
// the stations Zarai Mandi assigned to this rep (from the admin dashboard)
const MY_MANDIS = [...new Set(REP.lines.map((l) => l.station))];
const MULTI = MY_MANDIS.length > 1;
// the rep's wallet, as the sheet has it
const WALLET = REP.wallet, WNUM = REP.phone, WLAST = REP.phone.slice(-4), WA = REP.phone.replace(/^0/, "");
// today is Wednesday 21 October 2026: day 10 of the 12 Oct – 11 Nov pay period (the sheet's last day)
const TODAY_LABEL = "Wednesday 21 October";
const TODAY_N = 10;
const REP_CODE = REP.code; // payroll code (the sheet numbers reps 500, 501…)
const DAY_NAME = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
// the calendar's day letters in the Urdu app (one letter would be ambiguous: T, S)
const UR_DAYS = ["پیر", "منگل", "بدھ", "جمعرات", "جمعہ", "ہفتہ", "اتوار"];
type DayS = "f" | "a" | "o" | "u"; // rates received (paid) · not received · mandi closed (Friday) · not known day by day (totals only)
type PayDay = { n: number; date: Date; s: Record<string, DayS>; v: boolean; vid?: Record<string, boolean>; why?: Record<string, string>; today?: boolean; future?: boolean };
const dowOf = (d: Date) => (d.getDay() + 6) % 7; // Mon = 0
const isClosed = (d: Date) => dowOf(d) === 4; // Friday
const dayLabelOf = (d: Date) => `${DAY_NAME[dowOf(d)]} ${d.getDate()} ${MON[d.getMonth()]}`;
const short = (d: Date) => `${d.getDate()} ${MON[d.getMonth()]}`;
const isoOf = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
// the days of one pay period: the 12th of a month to the 11th of the next
const daysOf = (y: number, m0: number) => { const out: Date[] = []; for (let d = new Date(y, m0, 12); d <= new Date(y, m0 + 1, 11); d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) out.push(d); return out; };
const WORK_DAYS = { sep: daysOf(2026, 8).filter((d) => !isClosed(d)).length, oct: daysOf(2026, 9).filter((d) => !isClosed(d)).length }; // 26 · 27

// what a product's rates count for, and the app's tile (icon) and form for it
const catOf = (product = ""): RepLine["cat"] => (/pulse|kiryana|spice|ghee/i.test(product) ? "Kiryana" : /fertili/i.test(product) ? "Fertilizer" : "Grain");
const PRODUCTS: Record<string, [string | null, string]> = {
  Wheat: ["wheat", "form-wheat"], Rice: ["rice", "form-rice"], Maize: ["maize", "form-maize"], Cotton: ["cotton", "form-cotton"], Bajra: ["bajra", "form-millet"],
  Sesame: ["till", "form-sesame"], "Edible Oil": ["edible-oil", "group-edible-oil"], Chillies: ["chillies", "form-vegetable-chilli"], Sugar: [null, "form-sugar"],
  Vegetable: ["vegetables", "group-vegetable"], Pulses: ["pulses", "form-pulses"], Fertilizer: ["input-rates", "form-fertilizer"],
};
// a line with nothing in the sheet still shows what its category is sent on
const CAT_DEFAULT: Record<RepLine["cat"], string> = { Grain: "Wheat", Fertilizer: "Fertilizer", Kiryana: "Pulses" };
const norm = (s = "") => s.toLowerCase().replace(/\bmandi\b/g, "").replace(/[^a-z]/g, "");
// pay per station per day: at least one rate received = Rs 50 (no minimum number of rates); a video that day as well = +Rs 50
const RATE_PAY = 50, VIDEO_PAY = 50;
const LINES = MY_MANDIS.map((station) => {
  const ls = REP.lines.filter((l) => l.station === station);
  const full = ls.reduce((t, l) => t + l.full, 0), sep = ls.reduce((t, l) => t + l.sep, 0);
  return { station, key: station, cats: ls.map((l) => l.cat), alias: ls.flatMap((l) => l.alias ?? []), full, sep, rate: RATE_PAY, paid: Math.round(sep / (full / WORK_DAYS.sep)) };
});
type Line = (typeof LINES)[number];
const lineOfSub = (x: Sub) => LINES.find((l) => [l.station, ...l.alias].some((a) => norm(a) === norm(x.station)));
// this rep's rates from the sheet, each on its pay line
const SUBS = (SUBS_JSON as Sub[]).filter((x) => x.rep === REP.sheet).map((x) => ({ ...x, line: lineOfSub(x)?.key ?? "" })).filter((x) => x.line);
const GOT = new Set(SUBS.map((x) => `${x.date}|${x.line}`)); // rates received: day + station
const VIDS = new Set<string>(); // videos received: day + station (the sheet has none yet)
const RATE: Record<string, number> = Object.fromEntries(LINES.map((l) => [l.key, l.rate]));
const DAY_MAX = LINES.reduce((t, l) => t + l.rate, 0);

// today's commodities: per line, what the rep sends there (from the sheet), sent ones with their real time and rates
type TodayState = "sent" | "ops" | "waiting" | "todo";
type TodayRow = { name: string; slug: string | null; form: string; line: string; station: string; state: TodayState; by: string; time: string; range: string; why?: string; last?: string; subs?: (Sub & { line: string })[] };
const TODAY_ISO = isoOf(new Date(2026, 9, 21));
const money = (n?: number) => (n == null ? "" : n.toLocaleString("en-US"));
const rangeOf = (x?: Sub) => (!x ? "" : x.min != null && x.max != null && x.min !== x.max ? `${money(x.min)} – ${money(x.max)}` : money(x.min ?? x.max));
const TODAY_LIST: TodayRow[] = LINES.flatMap((l) => {
  const mine = SUBS.filter((x) => x.line === l.key);
  const names = [...new Map(mine.map((x) => [x.product!, 1])).keys()].filter((p) => PRODUCTS[p]);
  const missing = l.cats.filter((c) => !names.some((p) => catOf(p) === c)).map((c) => CAT_DEFAULT[c]);
  return [...names, ...missing].map((name) => {
    const today = mine.filter((x) => x.product === name && x.date === TODAY_ISO);
    const before = mine.filter((x) => x.product === name && x.date < TODAY_ISO);
    const lastDay = before.length ? before[before.length - 1].date : "";
    const [slug, form] = PRODUCTS[name];
    return { name, slug, form, line: l.key, station: l.station, state: (today.length ? "sent" : "todo") as TodayState, by: today.length ? "You" : "", time: today.map((x) => x.time ?? "").sort().pop() ?? "", range: rangeOf(today[0]), last: rangeOf(before.filter((x) => x.date === lastDay)[0]), subs: today };
  });
});
// the name a commodity shows on Today: "Wheat", or "Wheat · Gojra" when the rep has more than one station
const nameOfSlug = (slug: string) => (slug === "input-rates" ? "Fertilizer" : tile(slug)?.en ?? slug);
const rowName = (x: { name: string; station: string }) => (MULTI ? `${x.name} · ${x.station}` : x.name);
// a line as people say it: "Grain", or "Grain · Gojra" when the rep has more than one station
const lineName = (l: { station: string }) => l.station;

// one pay period, day by day: closed on Fridays; past days from the sheet; days after today still to come
function period(y: number, m0: number, plan: (d: Date, line: string) => DayS, todayAt?: number) {
  return daysOf(y, m0).map((date, i): PayDay => {
    const n = i + 1, future = todayAt !== undefined && n > todayAt;
    const vid = Object.fromEntries(LINES.map((l) => [l.key, VIDS.has(`${isoOf(date)}|${l.key}`)]));
    return { n, date, today: n === todayAt, future, v: Object.values(vid).some(Boolean), vid, s: Object.fromEntries(LINES.map((l) => [l.key, isClosed(date) ? "o" : future ? "a" : plan(date, l.key)])), why: Object.fromEntries(LINES.map((l) => [l.key, "No rates received"])) };
  });
}
// 12 Sep – 11 Oct (paid): totals only. A line paid in full was paid on every working day; one paid less has no dates
// for its missed days, so its days are "u" (the payslip shows the amounts)
const SEP_DAYS = period(2026, 8, (_, key) => (LINES.find((l) => l.key === key)!.sep >= LINES.find((l) => l.key === key)!.full ? "f" : "u"));
const SEP_KNOWN = LINES.every((l) => l.sep >= l.full);
// 12 Oct – 11 Nov (counting): each day from the sheet; today (day 10) counts what has come in so far
const OCT_DAYS = period(2026, 9, (d, key) => (GOT.has(`${isoOf(d)}|${key}`) ? "f" : "a"), TODAY_N);
const VIDEO_DAYS = OCT_DAYS.filter((d) => d.v).map((d) => d.n);
const dayLabel = (n: number) => dayLabelOf(OCT_DAYS[n - 1].date);
// a station's day: Rs 50 when its rates came in, +Rs 50 when its video came in too
const videoOf = (d: PayDay, l: Line) => d.s[l.key] === "f" && !!d.vid?.[l.key];
const stationPay = (d: PayDay, l: Line) => (d.s[l.key] === "f" ? l.rate + (videoOf(d, l) ? VIDEO_PAY : 0) : 0);
const payOf = (d: PayDay) => LINES.reduce((t, l) => t + stationPay(d, l), 0);
// closed (Friday); not known day by day; every line received = full; none = missed; anything else = partly
const statusOf = (d: PayDay): "f" | "h" | "a" | "o" | "u" => (LINES.every((l) => d.s[l.key] === "o") ? "o" : LINES.some((l) => d.s[l.key] === "u") ? "u" : LINES.every((l) => d.s[l.key] === "f") ? "f" : LINES.every((l) => d.s[l.key] === "a") ? "a" : "h");
const MONTHS = {
  sep: { name: "12 Sep – 11 Oct 2026", short: "Sep", days: SEP_DAYS, paid: true, last: REP.last, lastWhy: REP.lastWhy },
  oct: { name: "12 Oct – 11 Nov 2026", short: "Oct", days: OCT_DAYS, paid: false, last: 0, lastWhy: "" },
};
const WORK = WORK_DAYS.sep;
const counted = (m: keyof typeof MONTHS) => MONTHS[m].days.filter((d) => !d.future);
// days a line was paid / missed in a period (the paid period: from its amount on the payment sheet)
const paidOf = (m: keyof typeof MONTHS, l: Line) => (m === "sep" ? l.paid : counted(m).filter((d) => d.s[l.key] === "f").length);
const missedOf = (m: keyof typeof MONTHS, l: Line) => (m === "sep" ? WORK - l.paid : counted(m).filter((d) => !d.today && d.s[l.key] === "a").length);
// what a station earned: the paid period exactly as the payment sheet paid it; this one, rate days × 50 + video days × 50
const videosOf = (m: keyof typeof MONTHS, l: Line) => (m === "sep" ? 0 : counted(m).filter((d) => videoOf(d, l)).length);
const amountOf = (m: keyof typeof MONTHS, l: Line) => (m === "sep" ? l.sep : paidOf(m, l) * l.rate + videosOf(m, l) * VIDEO_PAY);
const totalOf = (m: keyof typeof MONTHS) => LINES.reduce((t, l) => t + amountOf(m, l), 0);
const monthTotal = totalOf("oct");
const SEP_TOTAL = totalOf("sep");
MONTHS.oct.last = SEP_TOTAL;
// working days that earned less than the full day (today is still open)
const lessDays = (m: keyof typeof MONTHS) => counted(m).filter((d) => !d.today && statusOf(d) !== "o" && statusOf(d) !== "u" && payOf(d) < DAY_MAX);
const PAST = counted("oct").filter((d) => !d.today);
const MONTH = { full: PAST.filter((d) => statusOf(d) === "f").length, half: PAST.filter((d) => statusOf(d) === "h").length, none: PAST.filter((d) => statusOf(d) === "a").length, closed: PAST.filter((d) => statusOf(d) === "o").length, videos: PAST.filter((d) => d.v).length };
const PAYMENTS = [
  { month: "12 Sep – 11 Oct 2026", amount: SEP_TOTAL, status: "Paid", date: `Paid · ${WALLET}` },
  { month: "12 Aug – 11 Sep 2026", amount: REP.last, status: "Paid", date: `Paid · ${WALLET}` },
];

// money that counts up from 0 when the screen opens (live app; Figma shows the final amount)
function CountUp({ to, ms = 900 }: { to: number; ms?: number }) {
  const [n, setN] = useState(LIVE ? 0 : to);
  useEffect(() => {
    if (!LIVE) return;
    let raf = 0;
    const t0 = performance.now();
    const step = (t: number) => { const k = Math.max(0, Math.min(1, (t - t0) / ms)); setN(Math.round(to * (1 - Math.pow(1 - k, 3)))); if (k < 1) raf = requestAnimationFrame(step); };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [to, ms]);
  // big amounts: a smaller currency label on the same baseline ("Rs 25"; in Urdu "25 روپے", the label after the number)
  return <span style={{ display: "inline-flex", alignItems: "baseline", gap: "0.2em" }}><span data-cur style={{ fontSize: "0.58em", fontWeight: 700 }}>Rs</span><span>{n.toLocaleString("en-US")}</span></span>;
}

// the green banners' backdrop: a soft-focus wheat photo (Unsplash, free licence) as a brand-green duotone
function BannerArt() {
  const fill: CSSProperties = { position: "absolute", inset: 0, pointerEvents: "none" };
  return (
    <span aria-hidden="true" style={fill}>
      {/* a real wheat photo as a green duotone: grayscale, blended into the green, ears on the right */}
      <span style={{ ...fill, background: "url(/assets/backgrounds/wheat-banner.jpg) center 42% / cover no-repeat", mixBlendMode: "overlay", opacity: 0.7 }} />
      {/* text side stays deep and calm */}
      <span style={{ ...fill, background: "linear-gradient(90deg, rgba(8,68,62,0.75) 0%, rgba(8,68,62,0.35) 55%, rgba(8,68,62,0) 100%)" }} />
    </span>
  );
}

// ── pieces ──────────────────────────────────────────────────────────────────
// records and payments are one tab ("Records" = days, rates and pay)
type Tab = "Today" | "Forms" | "Records" | "Profile";
function Nav({ active }: { active: Tab }) {
  const items: [Tab, (p: { size?: number; color?: string; sw?: number }) => ReactNode][] = [["Today", Ic.home], ["Forms", Ic.grid], ["Records", Ic.calendar], ["Profile", Ic.user]];
  return (
    <div style={{ display: "flex", background: "#FFFFFF", borderRadius: "20px 20px 0 0", boxShadow: "0 -10px 24px -18px rgba(8,68,62,0.45)", padding: "2px 6px 10px" }}>
      {items.map(([name, Icon]) => {
        const on = name === active;
        return (
          <button key={name} type="button" aria-label={name} style={{ position: "relative", flex: 1, height: 58, border: 0, background: "transparent", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 3, color: on ? C.green : "#7D918D", font: `${on ? 700 : 500} 12px ${B}` }}>
            {/* the tab you are on: a short green line on top, a bolder icon */}
            <span style={{ position: "absolute", top: 0, width: 26, height: 3, borderRadius: "0 0 3px 3px", background: on ? C.green : "transparent" }} />
            <Icon size={23} color={on ? C.green : "#7D918D"} sw={on ? 2.3 : 1.7} />
            <span>{name}</span>
          </button>
        );
      })}
    </div>
  );
}

/** every sub-page opens with the same compact emerald header (matches the main-screen heroes) */
function Back({ t, s, right }: { t: string; s?: string; right?: ReactNode }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "14px 16px", background: "#FFFFFF", borderBottom: `1px solid ${C.line}` }}>
      <button type="button" aria-label="Back" style={{ width: 40, height: 40, borderRadius: 12, border: `1.5px solid ${C.line}`, background: "#FFFFFF", color: C.ink, display: "flex", alignItems: "center", justifyContent: "center" }}><Ic.back size={20} /></button>
      <span style={{ flex: 1, minWidth: 0 }}><span style={{ display: "block", font: `800 18px ${H}`, color: C.ink }}>{t}</span>{s && <span style={{ display: "block", fontSize: 12.5, color: C.muted }}>{s}</span>}</span>
      {right}
    </div>
  );
}

/** tab-screen header: big title, one quiet line, nothing decorative */
const PageHead = ({ t, s, right, children }: { t: string; s?: string; right?: ReactNode; children?: ReactNode }) => (
  <div style={{ padding: "18px 16px 14px", background: "#FFFFFF", borderBottom: `1px solid ${C.line}` }}>
    <div style={{ display: "flex", alignItems: "flex-end", gap: 10 }}>
      <span style={{ flex: 1 }}><span style={{ display: "block", font: `800 26px/1.15 ${H}`, color: C.ink }}>{t}</span>{s && <span style={{ display: "block", fontSize: 13.5, color: C.muted, marginTop: 2 }}>{s}</span>}</span>
      {right}
    </div>
    {children}
  </div>
);

/** a fixed bottom bar holding a sub-page's one main action */
const ActionBar = ({ children, note }: { children: ReactNode; note?: string }) => (
  <div style={{ padding: "12px 16px 14px", background: "#FFFFFF", borderTop: `1px solid ${C.line}` }}>
    {note && <p style={{ ...sub, fontSize: 12.5, margin: children ? "0 0 8px" : 0 }}>{note}</p>}
    {children}
  </div>
);

/** right side of a tappable row: what happens + chevron */
const Go = ({ label }: { label?: string }) => (
  <span style={{ display: "flex", alignItems: "center", gap: 2, color: C.green, fontSize: 13, fontWeight: 700 }}>{label}<Ic.chev size={17} color={C.green} /></span>
);

const Sec = ({ t, right, children, style }: { t: string; right?: ReactNode; children: ReactNode; style?: CSSProperties }) => (
  <div style={{ padding: "0 16px", marginTop: 24, ...style }}>
    <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", marginBottom: 10 }}><p style={h2}>{t}</p>{right}</div>
    {children}
  </div>
);

const Row = ({ icon, t, s, right, tone = "green", link = true, to }: { icon: ReactNode; t: string; s?: string; right?: ReactNode; tone?: "green" | "amber" | "red" | "blue"; link?: boolean; to?: string }) => {
  const tones = { green: [C.tint, C.green], amber: [C.amberTint, C.amber], red: [C.redTint, C.red], blue: [C.blueTint, C.blue] }[tone];
  const body = (
    <>
      <span style={{ width: 42, height: 42, borderRadius: 12, background: tones[0], color: tones[1], display: "flex", alignItems: "center", justifyContent: "center", flex: "none" }}>{icon}</span>
      <span style={{ flex: 1, textAlign: "start", minWidth: 0 }}><span style={{ display: "block", fontSize: 15.5, fontWeight: 700, color: C.ink }}>{t}</span>{s && <span style={{ display: "block", fontSize: 13, color: C.muted }}>{s}</span>}</span>
      {right ?? <Ic.chev size={18} color={C.hint} />}
    </>
  );
  const st: CSSProperties = { display: "flex", alignItems: "center", gap: 12, padding: "12px 14px", width: "100%", background: "transparent", border: 0, borderBottom: `1px solid ${C.line}`, font: "inherit" };
  return link ? <button type="button" data-to={to} style={st}>{body}</button> : <div style={st}>{body}</div>;
};

/** Snapchat-style send status: filled arrow = sent, hollow = waiting, check = done by Ops */
function Status({ state }: { state: "sent" | "ops" | "waiting" | "todo" }) {
  const m = {
    sent: { label: "Sent", fg: C.green, bg: C.tint, icon: <svg width="14" height="14" viewBox="0 0 24 24"><path d="M4 4l17 8-17 8 3-8z" fill={C.green} /></svg> },
    ops: { label: "By Ops", fg: C.blue, bg: C.blueTint, icon: <svg width="14" height="14" viewBox="0 0 24 24"><path d="M4 4l17 8-17 8 3-8z" fill={C.blue} /></svg> },
    waiting: { label: "Waiting", fg: C.amber, bg: C.amberTint, icon: <svg width="14" height="14" viewBox="0 0 24 24"><path d="M4 4l17 8-17 8 3-8z" fill="none" stroke={C.amber} strokeWidth="2.4" strokeLinejoin="round" /></svg> },
    todo: { label: "Not sent", fg: C.muted, bg: "#EEF2F0", icon: <svg width="14" height="14" viewBox="0 0 24 24"><rect x="5" y="5" width="14" height="14" rx="3" fill="none" stroke={C.faint} strokeWidth="2.4" /></svg> },
  }[state];
  return <span style={{ display: "inline-flex", alignItems: "center", gap: 5, height: 28, padding: "0 10px", borderRadius: 999, background: m.bg, color: m.fg, fontSize: 12.5, fontWeight: 800, whiteSpace: "nowrap" }}>{m.icon}{m.label}</span>;
}

// ── shared refined pieces ───────────────────────────────────────────────────
const EMERALD = "linear-gradient(150deg, #08443E 0%, #0B5850 55%, #0E645C 100%)";
const MINT = "#FECD85";

/** a real on/off switch */
function Switch({ on: initial }: { on: boolean }) {
  const [on, set] = useState(initial);
  return (
    <button type="button" data-local data-unit="switch" aria-pressed={on} onClick={() => set(!on)} style={{ width: 52, height: 44, borderRadius: 999, border: 0, padding: 0, background: "none", position: "relative", flex: "none" }}>
      <span style={{ position: "absolute", left: 0, top: 6, width: 52, height: 32, borderRadius: 999, background: on ? C.green : "#D4E2DF", transition: "background .18s" }} />
      <span style={{ position: "absolute", top: 9, left: on ? 23 : 3, width: 26, height: 26, borderRadius: 999, background: "#fff", boxShadow: "0 1px 3px rgba(0,0,0,0.2)", transition: "left .18s" }} />
    </button>
  );
}
/** a real segmented control */
/** none: starts with nothing chosen (a form answer must be the rep's own choice) */
function Seg({ items, compact, none, on, onPick }: { items: string[]; compact?: boolean; none?: boolean; on?: number; onPick?: (i: number) => void }) {
  const [v, set] = useState(on ?? (none ? -1 : 0));
  return (
    <span data-unit="tabs" style={{ display: "flex", padding: compact ? 3 : 4, borderRadius: compact ? 10 : 14, background: C.bg, border: compact ? 0 : `1px solid ${C.line}`, flex: compact ? "none" : 1 }}>
      {items.map((x, i) => (
        <button key={x} type="button" data-local onClick={() => { set(i); onPick?.(i); }} style={{ flex: compact ? "none" : 1, height: compact ? 34 : "auto", minHeight: compact ? undefined : 36, padding: compact ? "0 14px" : 0, borderRadius: compact ? 8 : 10, border: 0, font: "inherit", fontSize: compact ? 12.5 : 13.5, fontWeight: 800, background: i === v ? (compact ? C.green : "#FFFFFF") : "transparent", color: i === v ? (compact ? "#FFFFFF" : C.green) : C.muted, boxShadow: i === v && !compact ? "0 2px 6px rgba(8,68,62,0.12)" : "none" }}>{x}</button>
      ))}
    </span>
  );
}

/** Snapchat-style send mark: filled arrow = sent, hollow = waiting to send */
function SendMark({ state, size = 16 }: { state: "sent" | "ops" | "waiting" | "todo"; size?: number }) {
  const col = state === "sent" ? C.green : state === "ops" ? C.blue : state === "waiting" ? C.amber : C.faint;
  if (state === "todo") return <svg width={size} height={size} viewBox="0 0 24 24"><rect x="4.5" y="4.5" width="15" height="15" rx="3.5" fill="none" stroke={col} strokeWidth="2.4" /></svg>;
  return <svg width={size} height={size} viewBox="0 0 24 24"><path d="M3.5 3.5 21 12 3.5 20.5 7 12z" fill={state === "waiting" ? "none" : col} stroke={col} strokeWidth="2.2" strokeLinejoin="round" /></svg>;
}

/** the emerald hero every main screen opens with (brand banner, skyline, mint glow) */
function Hero({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return (
    <div className="p-rise" style={{ borderRadius: 22, background: "linear-gradient(160deg, #0E645C 0%, #08443E 100%)", color: "#FFFFFF", boxShadow: "0 18px 34px -22px rgba(8,68,62,0.85), inset 0 1px 0 rgba(255,255,255,0.08)", ...style }}>
      {children}
    </div>
  );
}

function NetChip({ offline, waiting }: { offline?: boolean; waiting: number }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6, height: 28, padding: "0 10px", borderRadius: 999, background: offline ? "rgba(255,196,94,0.18)" : "rgba(254,205,133,0.16)", border: `1px solid ${offline ? "rgba(255,196,94,0.45)" : "rgba(254,205,133,0.4)"}`, color: offline ? "#FFD27A" : MINT, fontSize: 13, fontWeight: 800 }}>
      <span style={{ width: 7, height: 7, borderRadius: 999, background: offline ? "#FFD27A" : MINT, boxShadow: `0 0 8px ${offline ? "#FFD27A" : MINT}` }} />
      {offline ? `Offline · ${waiting} waiting` : "Online"}
    </span>
  );
}

function OfflineBar({ count }: { count: number }) {
  return (
    <div className="p-rise" style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 16px", background: C.amberTint, borderBottom: "1px solid #F2DDAE" }}>
      <SendMark state="waiting" />
      <span style={{ flex: 1, fontSize: 13.5, fontWeight: 700, color: "#7A5212" }}>No internet · {count} waiting to send</span>
      <span style={{ fontSize: 12.5, fontWeight: 700, color: "#7A5212" }}>Sends by itself</span>
    </div>
  );
}

/** stuck? one tap to Zarai Mandi Ops on WhatsApp — they can send the rates for the rep */
const OPS_WHATSAPP = "https://wa.me/923000000000"; // placeholder until Ops gives the real number
/** floating help: a round WhatsApp button above the tabs; now and then a small chat bubble rises above it, then fades */
function HelpFab({ bottom = 84, tip = true }: { bottom?: number; tip?: boolean }) {
  return (
    <>
      <style>{"@keyframes zm-tip{0%,4%{opacity:0;transform:translateY(8px) scale(.94)}9%,40%{opacity:1;transform:none}47%,100%{opacity:0;transform:translateY(4px) scale(.98)}}@keyframes zm-nudge{0%,6%,14%,100%{transform:none}8%{transform:rotate(-12deg) scale(1.06)}10%{transform:rotate(10deg) scale(1.06)}12%{transform:rotate(-4deg)}}.zm-tip{animation:zm-tip 14s ease-out 1.2s infinite both}.zm-nudge{animation:zm-nudge 14s ease-in-out 1.2s infinite}@media (prefers-reduced-motion: reduce){.zm-tip{animation:none;opacity:1}.zm-nudge{animation:none}}"}</style>
      <div style={{ position: "absolute", bottom, insetInlineEnd: 16, zIndex: 5, display: "flex", flexDirection: "column", alignItems: "flex-end" }}>
        {/* the bubble: a short line, with a little tail pointing at the button (not while the unfinished-form card is up: one prompt at a time) */}
        {tip && <span className={LIVE ? "zm-tip" : undefined} aria-hidden="true" style={{ position: "relative", marginBottom: 10, padding: "8px 12px", borderRadius: 14, background: "#FFFFFF", boxShadow: "0 10px 24px -12px rgba(8,68,62,0.45), 0 0 0 1px rgba(14,100,92,0.08)", whiteSpace: "nowrap", pointerEvents: "none" }}>
          <span style={{ display: "block", fontSize: 13.5, fontWeight: 700, color: C.ink, lineHeight: 1.25 }}>Need help?</span>
          <span style={{ display: "block", fontSize: 12, color: C.muted, lineHeight: 1.25 }}>Chat with us on WhatsApp</span>
          <span style={{ position: "absolute", bottom: -5, insetInlineEnd: 20, width: 10, height: 10, background: "#FFFFFF", transform: "rotate(45deg)", boxShadow: "2px 2px 3px -1px rgba(8,68,62,0.12)" }} />
        </span>}
        <a href={OPS_WHATSAPP} target="_blank" rel="noreferrer" aria-label="Get help on WhatsApp" className={LIVE ? "zm-nudge" : undefined} style={{ width: 54, height: 54, borderRadius: 999, background: "#25A55F", color: "#FFFFFF", display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 12px 24px -10px rgba(16,90,50,0.6)" }}>
          <Ic.whatsapp size={26} />
        </a>
      </div>
    </>
  );
}

// ── Today: one glance, everything findable on the first screen ───────────────
const plain = { sent: "Sent", ops: "Sent by team", waiting: "Waiting", todo: "Not sent" } as const;
function Today({ offline, after }: { offline?: boolean; after?: "online" | "sent" | "saved" }) {
  // after a toast: waiting rates went through (and, after sending, Maize too)
  const LIST0 = TODAY_LIST.map((x) => {
    const key = slotOf(x.form, x.station);
    if (!LIVE || x.state !== "todo" || !CUR.sent[key]) return x;
    const first = (CUR.vals[key] ?? []).find(([lo, hi]) => lo || hi);
    return { ...x, state: "waiting" as const, time: CUR.sent[key], range: first ? (first[0] && first[1] && first[0] !== first[1] ? `${first[0]} – ${first[1]}` : first[0] || first[1]) : "2850 – 2950" };
  });
  // the sample screens show every row moving on after a toast; the live app already has each row's own state (LIST0)
  const LIST = LIVE ? LIST0 : LIST0.map((x) => after === "saved" ? (x.state === "todo" ? { ...x, state: "waiting" as const, time: "16:40", range: "2850 – 2950" } : x) : (after && x.state === "waiting") || (after === "sent" && x.state === "todo") ? { ...x, state: "sent" as const, time: x.time || "16:40", range: x.range || "2850 – 2950", by: "You" } : x);
  // only rates that reached us count; ones in the outbox count once they send
  const sentCount = LIST.filter((x) => x.state === "sent" || x.state === "ops").length;
  const waiting = LIST.filter((x) => x.state === "waiting").length;
  // a pay line is paid today once any of its commodities reached us
  const unpaid = LINES.filter((l) => !LIST.some((x) => x.line === l.key && (x.state === "sent" || x.state === "ops")));
  const allPaid = !unpaid.length;
  const earnedToday = LINES.filter((l) => !unpaid.includes(l)).reduce((t, l) => t + l.rate, 0);
  // what's still to send today, by name (waiting ones are on their way, so they don't count as left)
  const LEFT = LIST.filter((x) => x.state === "todo").map(rowName);
  // most recent first; the one still to send stays on top
  const ORDER = (x: (typeof LIST)[number]) => (x.state === "todo" ? "99:99" : x.time);
  const ROWS = [...LIST].sort((a, b) => ORDER(b).localeCompare(ORDER(a)));

  // the banner stays at the top while the list scrolls: today's attendance, pay and what's left, over a soft Punjab skyline
  const banner = (
    <div style={{ position: "relative", overflow: "hidden", background: "linear-gradient(160deg, #0E645C 0%, #08443E 100%)", color: "#FFFFFF", padding: "14px 18px 16px", borderRadius: "0 0 24px 24px", boxShadow: "0 14px 28px -20px rgba(8,68,62,0.9)" }}>
      <BannerArt />
      <div style={{ position: "relative" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ flex: 1 }}>
              <span style={{ display: "block", fontSize: 12.5, fontWeight: 700, color: "#A9D3CC" }}>{TODAY_LABEL}</span>
              <span style={{ display: "block", font: `800 22px ${H}` }}>Salam, {DATA.first}</span>
            </span>
            <button type="button" aria-label="Notifications" style={{ position: "relative", width: 34, height: 34, borderRadius: 10, border: "1px solid rgba(255,255,255,0.22)", background: "rgba(255,255,255,0.1)", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center" }}><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M6 9a6 6 0 0 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9z" /><path d="M10 20a2 2 0 0 0 4 0" /></svg><span style={{ position: "absolute", top: 5, right: 6, width: 8, height: 8, borderRadius: 999, background: "#FFD27A", border: "1.5px solid #0B5850" }} /></button>
            <button type="button" style={{ height: 34, padding: "0 10px", borderRadius: 10, border: "1px solid rgba(255,255,255,0.22)", background: "rgba(255,255,255,0.1)", color: "#fff", fontWeight: 700, fontSize: 13 }}>اردو</button>
            <button type="button" aria-label="Profile" style={{ width: 38, height: 38, borderRadius: 999, border: `2px solid ${MINT}`, background: "rgba(255,255,255,0.12)", color: MINT, font: `800 12.5px ${H}` }}>{REP.initials}</button>
          </div>
          {/* only shown when it matters: no internet */}
          {offline && <div style={{ marginTop: 14 }}><NetChip offline waiting={waiting} /></div>}
          <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", marginTop: 14 }}>
            <span><span style={{ display: "block", fontSize: 13, fontWeight: 800, letterSpacing: 1.3, color: "#A9D3CC" }}>RATES SENT TODAY</span><span style={{ display: "block", font: `800 30px/1.1 ${H}` }} data-ur={`${sentCount} / ${LIST.length}`}>{sentCount} of {LIST.length}</span></span>
            <button type="button" data-to="records" style={{ border: 0, background: "none", padding: 0, textAlign: "end", color: "#fff" }}><span style={{ display: "block", fontSize: 13, fontWeight: 800, letterSpacing: 1.3, color: "#A9D3CC" }}>EARNED TODAY</span><span style={{ display: "block", font: `800 30px/1.1 ${H}`, color: MINT, textShadow: "0 0 24px rgba(254,205,133,0.45)" }}><CountUp to={earnedToday} /></span></button>
          </div>
          {/* one slot per pay line (station × category): it fills with the commodity that paid it today */}
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 14 }}>
            {LINES.map((l) => {
              const done = LIST.find((x) => x.line === l.key && (x.state === "sent" || x.state === "ops"));
              return (
                <span key={l.key} style={{ position: "relative", width: 40, height: 40, borderRadius: 999, flex: "none", display: "flex", alignItems: "center", justifyContent: "center", background: done ? "#FFFFFF" : "transparent", border: done ? 0 : "2px dashed rgba(255,255,255,0.45)", boxSizing: "border-box" }}>
                  {done ? <RowIcon x={done} size={28} /> : <Ic.plus size={16} color="rgba(255,255,255,0.75)" />}
                  {done && <span style={{ position: "absolute", right: -3, bottom: -3, width: 17, height: 17, borderRadius: 999, background: MINT, color: "#08443E", display: "flex", alignItems: "center", justifyContent: "center", border: "2px solid #0B5850" }}><Ic.check size={10} sw={3.2} /></span>}
                </span>
              );
            })}
            <span style={{ flex: 1 }} />
            <span style={{ flex: "none", padding: "6px 10px", borderRadius: 999, background: allPaid ? MINT : "rgba(255,255,255,0.12)", color: allPaid ? "#08443E" : "#FFFFFF", fontSize: 13, fontWeight: 700, whiteSpace: "nowrap" }}>{allPaid ? "All stations paid ✓" : `${unpaid[0].station} = +${fmt(unpaid[0].rate)}`}</span>
          </div>
          <p style={{ fontSize: 13.5, fontWeight: 600, color: "#DCEFEC", margin: "10px 0 0" }}>{!allPaid ? `${unpaid.map(lineName).join(", ")} not sent yet today` : LEFT.length ? `${LEFT.join(", ")} still to send · buyers check these every day` : waiting ? `${waiting} waiting for internet · they send by themselves` : "Every line paid today · thank you"}</p>
              </div>
    </div>
  );
  const draftKey = liveDraft();
  const draft = draftKey ? FORM_BY_KEY[formOf(draftKey)] : undefined;
  const [, redraw] = useState(0);
  const [asking, setAsking] = useState(false);
  const draftCard = offline || !!draft;
  // throw the unfinished form away: what was typed and the rate types picked
  const discard = () => { if (draftKey && draft) { CUR.vals[draftKey] = draft.items.map(() => ["", ""] as [string, string]); for (const it of draft.items) delete CUR.rt[draftKey + "/" + it.name]; } setAsking(false); redraw((n) => n + 1); };
  return (
    <Screen bg={C.bg} head={banner} bodyStyle={{ paddingBottom: draftCard ? 170 : 84 }} foot={
      <div style={{ position: "relative" }}>
        {draftCard && (
          <div className="p-rise" style={{ position: "absolute", left: 14, right: 14, bottom: 84, ...card, borderRadius: 18, padding: 10, display: "flex", alignItems: "center", gap: 10, boxShadow: "0 16px 32px -14px rgba(8,68,62,0.5)" }}>
            <span style={{ width: 44, height: 44, borderRadius: 13, background: C.tint, display: "flex", alignItems: "center", justifyContent: "center" }}>{draft ? <ProductIcon name={draft.name} vertical={draft.family} size={32} /> : <Img slug="maize" size={32} />}</span>
            {asking ? (
              <span style={{ flex: 1, minWidth: 0 }}><span style={{ display: "block", font: `700 14.5px ${H}`, color: C.ink }}>Discard {draft?.name ?? "Maize"} rates?</span><span style={{ display: "block", fontSize: 12.5, color: C.muted }}>What you typed will be deleted.</span></span>
            ) : (
              <>
              {/* the commodity, then how far it got: two short lines that fit whole, even in the narrow card and in Urdu */}
              <span style={{ flex: 1, minWidth: 0 }}><span style={{ display: "block", font: `700 15px ${H}`, color: C.ink }}>{draft ? (MULTI ? `${draft.name} · ${stationOf(draftKey!)}` : draft.name) : "Maize"}</span><span style={{ display: "block", fontSize: 12.5, fontWeight: 700, color: C.amber, marginTop: 2 }}>{`${draft ? CUR.vals[draftKey!].filter(([lo, hi]) => lo || hi).length : DRAFT_FILLED} of ${draft ? draft.items.length : MAIZE_ITEMS} filled`}</span></span>
              <span style={{ display: "flex", alignItems: "center", gap: 4, flex: "none" }}>
                <button type="button" data-to={draftKey ? formOf(draftKey) : "form"} onClick={draftKey ? () => { CUR.station = stationOf(draftKey); } : undefined} style={{ height: 40, padding: "0 12px 0 16px", borderRadius: 999, border: 0, background: C.green, color: "#FFFFFF", font: "inherit", fontSize: 14, fontWeight: 700, display: "flex", alignItems: "center", gap: 4, whiteSpace: "nowrap" }}>Continue<Ic.chev size={16} color="#FFFFFF" sw={2.4} /></button>
                <button type="button" data-local aria-label="Discard this draft" onClick={() => setAsking(true)} style={{ width: 40, height: 40, borderRadius: 999, border: 0, background: "transparent", color: C.muted, display: "flex", alignItems: "center", justifyContent: "center" }}><Ic.x size={18} /></button>
              </span>
              </>
            )}
            {asking && (
              <span style={{ display: "flex", gap: 6, flex: "none" }}>
                <button type="button" data-local onClick={() => setAsking(false)} style={{ height: 40, padding: "0 14px", borderRadius: 999, border: `1.5px solid ${C.line}`, background: "#FFFFFF", font: "inherit", fontSize: 14, fontWeight: 700, color: C.ink }}>Keep</button>
                <button type="button" data-local onClick={discard} style={{ height: 40, padding: "0 14px", borderRadius: 999, border: 0, background: C.red, color: "#FFFFFF", font: "inherit", fontSize: 14, fontWeight: 700 }}>Discard</button>
              </span>
            )}
          </div>
        )}
        <HelpFab bottom={draftCard ? 160 : 84} tip={!draftCard} />
        <Nav active="Today" />
      </div>
    }>
      {/* the one daily task besides forms, up front: today's mandi video */}
      <div style={{ padding: "12px 16px 0" }}>
        <button type="button" aria-label="Upload video" data-to="videos" className="p-rise" style={{ ...card, width: "100%", minHeight: 64, padding: "10px 12px", display: "flex", alignItems: "center", gap: 12, font: "inherit", textAlign: "start" }}>
          <span style={{ width: 44, height: 44, borderRadius: 13, background: "linear-gradient(145deg, #E6F2F0, #CFE6E2)", color: C.green, display: "flex", alignItems: "center", justifyContent: "center", flex: "none" }}><Ic.video size={22} /></span>
          <span style={{ flex: 1, minWidth: 0 }}><span style={{ display: "block", fontSize: 15.5, fontWeight: 700, color: C.ink }}>Mandi video</span><span style={{ display: "block", fontSize: 13, color: C.muted }}>+Rs 50 a day · on days you send rates</span></span>
          <span style={{ ...btn("soft"), width: 92, height: 42, borderRadius: 999, fontSize: 14, flex: "none" }}>Record</span>
        </button>
      </div>

      {/* today's forms, newest first: status, time and the last rates — one tap to open */}
      <Sec t="Send today's rates" style={{ marginTop: 20 }} right={<span style={{ fontSize: 13, fontWeight: 700, color: C.green }}>{sentCount} sent{waiting ? <span style={{ color: C.amber }}> · {waiting} waiting</span> : null}</span>}>
        <div style={{ ...card, overflow: "hidden" }}>
          {ROWS.map((x) => {
            const t = { en: rowName(x) };
            const color = x.state === "sent" ? C.green : x.state === "ops" ? C.blue : x.state === "waiting" ? C.amber : C.muted;
            const last = x.state === "todo" ? (x.last ?? "") : x.range.replace(/(\d)(\d{3})/g, "$1,$2");
            // how far the form is: sent ones are done; one still to send shows the items filled so far (kept on the phone)
            const key = slotOf(x.form, x.station);
            const total = FORM_BY_KEY[x.form]?.items.length ?? 0;
            const filled = x.state !== "todo" ? total : (LIVE && CUR.vals[key] ? CUR.vals[key].filter(([lo, hi]) => lo || hi).length : 0);
            const started = x.state === "todo" && filled > 0;
            const status = x.state === "todo" ? (started ? "Filling · not sent yet" : "Not sent yet") : plain[x.state];
            return (
              <button key={x.slug + x.line} type="button" onClick={LIVE ? () => { CUR.station = x.station; CUR.view = x.state === "sent" && x.subs?.length ? `sheet|${x.name}|${x.station}` : key; } : undefined} aria-label={x.state === "todo" ? `Fill ${t.en} rates` : `View ${t.en}`} data-to={x.state === "todo" ? (LIVE ? x.form : "form") : x.state === "ops" ? "sentViewOps" : x.state === "waiting" ? "sentViewWaiting" : "sentView"} style={{ display: "flex", alignItems: "center", gap: 12, width: "100%", minHeight: 68, padding: "10px 14px", border: 0, borderBottom: `1px solid ${C.line}`, background: x.state === "todo" ? "#FBFDFC" : "#FFFFFF", font: "inherit", textAlign: "start" }}>
                <span style={{ width: 42, height: 42, borderRadius: 13, background: C.bg, display: "flex", alignItems: "center", justifyContent: "center", flex: "none" }}><RowIcon x={x} size={32} /></span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: "block", fontSize: 15.5, fontWeight: 700, color: C.ink }}>{shown(t.en)}</span>
                  <span style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, fontWeight: 600, color: started ? C.amber : color, whiteSpace: "nowrap", overflow: "hidden" }}>{x.state !== "todo" && <SendMark state={x.state} size={12} />}{status}</span>
                  {/* how far these rates got: filled → saved → sent (a sent form is complete however many items it has) */}
                  <span style={{ display: "flex", alignItems: "center", gap: 4, marginTop: 6 }}>
                    {(["Filled", "Saved", "Sent"] as const).map((st, k) => {
                      const stage = x.state === "sent" || x.state === "ops" ? 3 : x.state === "waiting" ? 2 : started ? 1 : 0;
                      const on = k < stage, tone = stage === 3 ? color : C.amber;
                      return <span key={st} style={{ display: "flex", alignItems: "center", gap: 4 }}>{k > 0 && <span style={{ width: 14, height: 2, borderRadius: 2, background: on ? tone : C.line }} />}<span style={{ display: "flex", alignItems: "center", gap: 3, fontSize: 11.5, fontWeight: 600, color: on ? tone : C.hint, whiteSpace: "nowrap" }}><span style={{ width: 8, height: 8, borderRadius: 999, background: on ? tone : "transparent", border: `1.5px solid ${on ? tone : C.line}`, boxSizing: "border-box" }} />{st}</span></span>;
                    })}
                  </span>
                </span>
                {x.state === "todo" ? <span style={{ height: 40, padding: "0 12px 0 16px", borderRadius: 999, background: C.green, color: "#FFFFFF", display: "flex", alignItems: "center", gap: 4, fontSize: 14, fontWeight: 700, whiteSpace: "nowrap", flex: "none", boxShadow: "0 6px 14px -8px rgba(8,68,62,0.7)" }}>{started ? "Continue" : "Fill rates"}<Ic.chev size={16} color="#FFFFFF" sw={2.4} /></span> : <span style={{ display: "flex", alignItems: "center", gap: 2, flex: "none" }}><span style={{ textAlign: "end" }}><span style={{ display: "block", font: `700 13.5px ${H}`, color: C.ink, whiteSpace: "nowrap" }}>Rs {last}</span>{x.time && <span style={{ display: "block", fontSize: 12, color: C.muted, marginTop: 2 }}>{x.time}</span>}</span><Ic.chev size={17} color={C.hint} /></span>}
              </button>
            );
          })}
          {/* past days live in Records (tab + shortcut), so this card only adds a form */}
          <button type="button" data-to="forms" style={{ ...btn("ghost"), border: 0, borderRadius: 0, height: 48, fontSize: 14, color: C.green }}><Ic.plus size={16} /> Add another commodity</button>
        </div>
      </Sec>
    </Screen>
  );
}

// ── Forms: the customer app's tiles, in its order (product tile → its form · group tile → its products) ──
// when: shown only once another field of the item has that choice (Desi → Nasal (Breed))
type SpecField = { label: string; kind: string; options?: string[]; value?: string; note?: string; when?: { field: string; value: string } };
type SpecItem = { name: string; match: string; single?: boolean; unit?: string | null; variety: { field: string; value: string } | null; formFields: SpecField[]; fields: SpecField[] };
type SpecForm = { key?: string; name: string; family: string; dropdowns: Record<string, string[]>; items: SpecItem[] };
type SpecTile = { name: string; type: "product" | "group"; key: string; form?: SpecForm; forms?: SpecForm[] };
const tidy = (x: unknown): unknown => (typeof x === "string" ? x.replace(/_/g, " ") : Array.isArray(x) ? x.map(tidy) : x && typeof x === "object" ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, k === "key" ? v : tidy(v)])) : x);
const TILES_F = (tidy(formsJson) as { tiles: SpecTile[] }).tiles;
const FORM_BY_KEY: Record<string, SpecForm> = {};
for (const t of TILES_F) { if (t.form) FORM_BY_KEY[t.key] = t.form; for (const f of t.forms ?? []) FORM_BY_KEY[f.key!] = f; }
const formCount = Object.keys(FORM_BY_KEY).length;
// the sample draft: Maize, 3 items filled
const MAIZE_ITEMS = FORM_BY_KEY["form-maize"]?.items.length ?? 5;
// live app (?app=p4): the form you opened last is "the form" for its sheets, dialogs and toasts, and what you typed
// is kept while you move between them (Figma exports always show the Maize sample)
const LIVE = new URLSearchParams(location.search).has("app");
export const CUR: { day: number; form: string; station: string; view: string; vals: Record<string, [string, string][]>; rt: Record<string, string | null>; sent: Record<string, string> } = { day: 0, form: "form-maize", station: "", view: "", vals: {}, rt: {}, sent: {} };
// where a form's rates are kept: one place per form, and per station when the rep has more than one ("form-wheat@Sukkur")
const slotOf = (form: string, station = CUR.station || DATA.city) => (MULTI ? `${form}@${station}` : form);
const formOf = (slot: string) => slot.split("@")[0];
const stationOf = (slot: string) => slot.split("@")[1] ?? DATA.city;
const nowHM = () => new Date().toTimeString().slice(0, 5);
// a form opened and left with some rates typed, not sent yet
const liveDraft = () => (LIVE ? Object.keys(CUR.vals).find((k) => !CUR.sent[k] && CUR.vals[k].some(([lo, hi]) => lo || hi)) : undefined); // a slot
// the app asks "Leave this form?" only when something was typed
if (LIVE) (window as unknown as { __p4Dirty?: () => boolean }).__p4Dirty = () => (CUR.vals[slotOf(CUR.form)] ?? []).some(([lo, hi]) => lo || hi);
const curForm = () => FORM_BY_KEY[CUR.form] ?? FORM_BY_KEY["form-maize"];
const curFilled = () => (CUR.vals[slotOf(CUR.form)] ?? []).filter(([lo, hi]) => lo || hi).length || (!LIVE && CUR.form === "form-maize" ? DRAFT_FILLED : 0);
const DRAFT_FILLED = 3;
const SAMPLE_RATES: [string, string][] = [["4,050", "4,100"], ["3,900", "4,000"], ["3,700", "3,800"]];
// yesterday's rates for the sample draft (shown as a hint on items not filled yet)
// more than 20% away from yesterday's middle rate looks like a typo
const far = (v: [string, string], y: [string, string]) => { const num = (x: string) => Number(x.replace(/,/g, "")); const mid = (num(y[0]) + num(y[1])) / 2; return [v[0], v[1]].some((x) => x && Math.abs(num(x) - mid) / mid > 0.2); };
const YESTERDAY: [string, string][] = [["4,000", "4,050"], ["3,850", "3,950"], ["3,650", "3,750"], ["2,800", "2,900"], ["3,100", "3,250"]];

// the rep's own commodities (Profile › My commodities) and the form each opens
// the rep's commodities: what they send (from the sheet), as tile, form and name
const MINE: [string, string, string][] = [...new Map(TODAY_LIST.map((x) => [x.name, [x.slug ?? "", x.form, x.name] as [string, string, string]])).values()];
function Forms() {
  const [q, setQ] = useState("");
  const m = (x: string) => x.toLowerCase().includes(q.toLowerCase());
  const due = TODAY_LIST.find((x) => x.state === "todo");
  const results = q ? Object.entries(FORM_BY_KEY).filter(([, f]) => m(f.name) || f.items.some((it) => m(it.name))) : [];
  return (
    <Screen bg={C.bg} foot={<Nav active="Forms" />} head={
      <PageHead t="Forms" s={`${formCount} forms · tap a product to send its rates`}>
        <label style={{ height: 46, borderRadius: 14, border: `1.5px solid ${C.line}`, background: C.bg, display: "flex", alignItems: "center", gap: 10, padding: "0 14px", marginTop: 14 }}><Ic.search size={19} color={C.muted} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search a product" style={{ flex: 1, border: 0, outline: "none", background: "transparent", fontSize: 14.5, color: C.ink }} /></label>
      </PageHead>
    }>
      {q ? (
        <Sec t={`Results for “${q}”`} right={<span style={{ fontSize: 13, color: C.muted }}>{results.length}</span>}>
          <div style={{ ...card, overflow: "hidden" }}>
            {results.map(([k, f]) => <FormRow key={k} to={k} f={f} />)}
            {!results.length && <p style={{ ...sub, padding: 16, textAlign: "center" }}>No product called “{q}”.</p>}
          </div>
        </Sec>
      ) : (
        <>
          {/* what's still due today is on Today; this tab is just the product list */}
          <Sec t="Your commodities" style={{ marginTop: 16 }} right={<span style={{ fontSize: 13, fontWeight: 700, color: C.muted }}>Recently sent</span>}>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 8 }}>
              {MINE.map(([slug, to, name]) => (
                <button key={slug} type="button" aria-label={`${name} form`} data-to={to} style={{ ...card, minHeight: 92, padding: "10px 4px 8px", display: "flex", flexDirection: "column", alignItems: "center", gap: 6, font: "inherit", border: "1.5px solid rgba(14,100,92,0.3)" }}>
                  <span style={{ width: 48, height: 48, borderRadius: 14, background: C.tint, display: "flex", alignItems: "center", justifyContent: "center" }}><RowIcon x={{ slug: slug || null, name }} size={36} /></span>
                  <span style={{ fontSize: 13.5, fontWeight: 700, color: C.ink }}>{shown(name)}</span>
                </button>
              ))}
            </div>
          </Sec>
          <Sec t="All products" right={due && <span style={{ fontSize: 12.5, fontWeight: 700, color: C.amber }}>Still to send: {shown(due.name)}</span>}>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 10 }}>
              {TILES_F.map((t, i) => (
                <button key={t.key} type="button" aria-label={t.name} data-to={t.key} className="p-rise" style={{ ...card, ...d(Math.min(i, 8)), padding: "12px 6px 10px", display: "flex", flexDirection: "column", alignItems: "center", gap: 6, font: "inherit", position: "relative" }}>
                  {t.type === "group" && <span style={{ position: "absolute", top: 6, right: 8, fontSize: 12.5, fontWeight: 800, color: C.green }}>{t.forms!.length} ›</span>}
                  <span style={{ width: 56, height: 56, borderRadius: 16, background: C.tint, display: "flex", alignItems: "center", justifyContent: "center" }}><ProductIcon name={t.name} vertical={t.form?.family ?? t.forms?.[0]?.family} size={44} /></span>
                  <span style={{ fontSize: 13.5, fontWeight: 700, color: C.ink, textAlign: "center", lineHeight: 1.2 }}>{shown(t.name)}</span>
                </button>
              ))}
            </div>
          </Sec>
        </>
      )}
      <div style={{ height: 18 }} />
    </Screen>
  );
}
function FormRow({ to, f }: { to: string; f: SpecForm }) {
  return (
    <button type="button" data-to={to} style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 14px", width: "100%", border: 0, borderBottom: `1px solid ${C.line}`, background: "none", font: "inherit", textAlign: "start" }}>
      <span style={{ width: 44, height: 44, borderRadius: 13, background: C.tint, display: "flex", alignItems: "center", justifyContent: "center", flex: "none" }}><ProductIcon name={f.name} vertical={f.family} size={34} /></span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: "block", fontSize: 15.5, fontWeight: 700, color: C.ink }}>{f.name}</span>
        <span style={{ display: "block", fontSize: 12.5, lineHeight: 1.35, color: C.muted }}>{f.items.length === 1 && f.items[0].name === f.name ? "1 item" : <>{f.items.length} item{f.items.length === 1 ? "" : "s"} · {f.items.slice(0, 2).map((it) => it.name).join(", ")}{f.items.length > 2 ? ` +${f.items.length - 2} more` : ""}</>}</span>
      </span>
      <Ic.chev size={18} color={C.hint} />
    </button>
  );
}
/** a group tile (Fruits, Livestock…): its products, each opening its form */
function GroupForms({ groupKey }: { groupKey: string }) {
  const t = TILES_F.find((x) => x.key === groupKey)!;
  return (
    <Screen bg={C.bg} head={<Back t={shown(t.name)} s={`${t.forms!.length} products · pick one to send its rates`} />} foot={<Nav active="Forms" />}>
      <div style={{ padding: "16px 16px 18px" }}>
        <div style={{ ...card, overflow: "hidden" }}>{t.forms!.map((f) => <FormRow key={f.key} to={f.key!} f={f} />)}</div>
      </div>
    </Screen>
  );
}

// ── Rate form (saves on the phone first, sends when online) ──────────────────
const SKIP = /^(station|city select|urdu name|notes|price type( options?)?|unit)$/i;
const isMin = (l: string) => /^min(\b|\s|\()/i.test(l) && !/moisture/i.test(l);
const isMax = (l: string) => /^max(\b|\s|\()/i.test(l) && !/moisture/i.test(l);

// a field: its label above, then the box (46 high), as on the rep form
const FIELD_CAP: CSSProperties = { display: "block", fontSize: 12.5, lineHeight: 1.3, fontWeight: 700, color: C.muted, paddingInlineStart: 2 };
const fieldBox = (on?: boolean): CSSProperties => ({ display: "flex", alignItems: "center", gap: 4, minHeight: 46, borderRadius: 12, border: `1.5px solid ${on ? "rgba(14,100,92,0.35)" : C.line}`, background: "#FFFFFF", padding: "0 10px" });
const fieldCol = (wide?: boolean): CSSProperties => ({ flex: wide ? "1 1 100%" : "1 1 46%", minWidth: 0, display: "flex", flexDirection: "column", gap: 5 });
// shorter names for a few long sheet labels (display only: the field keeps its sheet label)
const NICE: [RegExp, string][] = [[/^arrival \(bags\/bori count\)$/i, "Number of bags"], [/^arrival unit \(bag weight\)$/i, "Weight of bag"]];
const nice = (l: string) => { const x = l.replace(/\s*Options?$/i, ""); return NICE.find(([r]) => r.test(x))?.[1] ?? x; };
function Select({ label, options, init, wide, onPick }: { label: string; options: string[]; init?: string; wide?: boolean; onPick?: (v: string) => void }) {
  const [v, set] = useState(init && options.includes(init) ? init : "");
  return (
    <label data-field="choice" data-field-label={label.replace(/\s*Options?$/i, "")} data-options={JSON.stringify(options)} style={fieldCol(wide)}>
      <span style={FIELD_CAP}>{nice(label)}</span>
      <span style={fieldBox(!!v)}><select value={v} onChange={(e) => { set(e.target.value); onPick?.(e.target.value); }} style={{ width: "100%", border: 0, outline: "none", background: "transparent", padding: 0, fontSize: 14.5, fontWeight: 700, color: v ? C.ink : C.faint, fontFamily: "inherit" }}>
        <option value="" disabled>Choose</option>
        {options.map((o) => <option key={o} value={o}>{o}</option>)}
      </select></span>
    </label>
  );
}
function Small({ label, unit, text, wide }: { label: string; unit?: string; text?: boolean; wide?: boolean }) {
  const [v, set] = useState("");
  return (
    <label data-field={text ? "text" : "number"} data-field-label={label} data-options={text ? JSON.stringify(suggestionsFor(label)) : undefined} style={fieldCol(wide)}>
      <span style={FIELD_CAP}>{nice(label)}</span>
      <span style={fieldBox(!!v)}><input inputMode={text ? "text" : "numeric"} value={v} placeholder={text ? "Type here" : "—"} onChange={(e) => set(text ? e.target.value : e.target.value.replace(/[^0-9.,-]/g, ""))} style={{ flex: 1, minWidth: 0, width: 0, border: 0, outline: "none", background: "transparent", padding: 0, fontSize: 14.5, fontWeight: 700, color: C.ink }} />{unit && <span style={{ fontSize: 13, color: C.faint }}>{unit}</span>}</span>
    </label>
  );
}
// suggestions shown for typed fields in the Figma prototype (a phone keyboard can't be prototyped)
const suggestionsFor = (label: string) =>
  /breed|nasal/i.test(label) ? ["Sahiwal", "Cholistani", "Red Sindhi", "Nili-Ravi", "Kundi", "Beetal", "Teddy", "Desi"]
  : /masala|spices/i.test(label) ? ["With masala", "Without masala", "Light masala"]
  : /bayan|describe|quality/i.test(label) ? ["Very good", "Good", "Average", "Poor"]
  : /name/i.test(label) ? ["Tazish", "Abdin", "Sheera Wala", "Asia"]
  : ["Good", "Average", "Poor"];

/** a number with − / + buttons (the current rep forms use them for bag weight and moisture) */
function Stepper({ label, unit, min, max, step }: { label: string; unit: string; min: number; max: number; step: number }) {
  const [v, set] = useState<number | null>(null);
  const go = (d: number) => set((x) => (x === null ? min : Math.min(max, Math.max(min, x + d))));
  const b: CSSProperties = { width: 40, height: 40, margin: "-4px 0", borderRadius: 10, border: `1.5px solid ${C.line}`, background: "#FFFFFF", color: C.green, display: "flex", alignItems: "center", justifyContent: "center", flex: "none", font: `800 18px ${H}`, lineHeight: 1, padding: 0 };
  return (
    <div data-field="stepper" data-field-label={label} data-min={min} data-max={max} data-step={step} data-unit-text={unit} style={fieldCol()}>
      <span style={FIELD_CAP}>{nice(label)}</span>
      <span style={{ ...fieldBox(v !== null), gap: 6, padding: "0 6px" }}>
        <button type="button" data-local aria-label={`Less ${label}`} onClick={() => go(-step)} style={b}>−</button>
        <span style={{ flex: 1, minWidth: 0, display: "flex", justifyContent: "center", alignItems: "baseline", gap: 4 }}><span data-field-value style={{ fontSize: 15, fontWeight: 800, color: v !== null ? C.ink : C.faint }}>{v !== null ? v : "—"}</span><span style={{ fontSize: 13, fontWeight: 700, color: C.faint }}>{unit}</span></span>
        <button type="button" data-local aria-label={`More ${label}`} onClick={() => go(step)} style={b}>+</button>
      </span>
    </div>
  );
}
const SWATCH: Record<string, string> = { white: "#FFFFFF", yellow: "#F2C94C", golden: "#D4A23A", gold: "#D4A23A", brown: "#8B5A2B", "light brown": "#B08050", "dark brown": "#5C3A1E", red: "#C0392B", maroon: "#7B1E28", black: "#1F1F1F", green: "#3A7D44", orange: "#E67E22", pink: "#E89AB0", purple: "#7D4E9E", grey: "#9AA5A2", gray: "#9AA5A2", cream: "#F3E5C0", silver: "#C9CED0" };
/** colours: every option visible as a swatch, one can be picked */
function ColorPick({ label, options }: { label: string; options: string[] }) {
  const [v, set] = useState(-1);
  return (
    <div style={{ flex: "1 1 100%", minWidth: 0 }}>
      <span style={{ display: "block", fontSize: 12.5, fontWeight: 700, color: C.muted, marginBottom: 6 }}>{label.replace(/\s*Options?$/i, "")}</span>
      <div data-unit="choice" style={{ display: "flex", flexWrap: "wrap", gap: 8, overflow: "hidden" }}>
        {options.map((o, i) => {
          const on = v === i;
          return (
            <button key={o} type="button" data-local onClick={() => set(i)} style={{ height: 44, padding: "0 14px 0 8px", borderRadius: 999, border: `1.5px solid ${on ? C.green : C.line}`, background: on ? "#F2F9F8" : "#FFFFFF", display: "flex", alignItems: "center", gap: 7, font: "inherit", fontSize: 13.5, fontWeight: on ? 800 : 600, color: C.ink }}>
              <span style={{ width: 22, height: 22, borderRadius: 999, background: SWATCH[o.toLowerCase().trim()] ?? "#DCE3E1", border: "1px solid rgba(0,0,0,0.15)", display: "flex", alignItems: "center", justifyContent: "center", flex: "none" }}>{on && <Ic.check size={13} sw={3} color={/white|cream|yellow|silver/i.test(o) ? C.green : "#FFFFFF"} />}</span>
              {o}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** two-option switch for fields like New/Old or Local/Makami */
// only short two-word choices (New/Old, Local/Makami) become a switch — not "Arrival (Bags/Bori Count)"
const pair = (label: string) => { const l = label.replace(/\s*option$/i, "").trim(); return /^[A-Za-z]+\s*\/\s*[A-Za-z]+$/.test(l) ? l.split("/").map((x) => x.trim()) : null; };

/** sheet fields as the rep fills them: moisture is two boxes (min, max); arrival always comes with its unit */
const ARRIVAL = "Arrival (Bags/Bori Count)", ARRIVAL_UNIT = "Arrival Unit (Bag Weight)";
function expand(fields: SpecField[]): SpecField[] {
  const out: SpecField[] = [];
  const hasUnit = fields.some((f) => /arrival unit|bag weight/i.test(f.label));
  for (const f of fields) {
    if (/^moisture(?!\s*(min|max)$)/i.test(f.label) && f.kind === "yes") { out.push({ ...f, label: "Moisture min" }, { ...f, label: "Moisture max" }); continue; }
    // one wording everywhere: the sheet says Arrival / Bag Count / Bag Weight / Arrival Unit in different products
    if (/arrival unit|bag weight/i.test(f.label)) { out.push({ ...f, label: ARRIVAL_UNIT }); continue; }
    if (/^(arrival|bag count)/i.test(f.label)) { out.push({ ...f, label: ARRIVAL }); if (!hasUnit) out.push({ label: ARRIVAL_UNIT, kind: "yes" } as SpecField); continue; }
    out.push(f);
  }
  return out;
}

// cities a product can arrive from: nearby first; the full list (690, same as stations) is searchable in the app
const ORIGINS = ["Lahore", "Multan", "Faisalabad", "Okara", "Sahiwal", "Arifwala", "Karachi", "Quetta", "Peshawar", "Swat"];
const UR: CSSProperties = { fontFamily: "'Noto Sans Arabic', sans-serif" };
/** Local (مقامی) tick: on = it's from this station; off = choose the city it arrived from */
/** ticked = local (no city); unticked = the rep must pick the city it arrived from */
function LocalOrigin({ chosen }: { chosen?: boolean }) {
  const [local, set] = useState(!!chosen);
  return (
    <div data-unit="switch" style={{ flex: "1 1 100%", minWidth: 0, overflow: "hidden", height: 56, display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1.2fr)", gap: 8 }}>
      <button type="button" data-local aria-pressed={local} onClick={() => set(!local)} style={{ minWidth: 0, borderRadius: 12, border: `1.5px solid ${local ? "rgba(14,100,92,0.35)" : C.line}`, background: local ? "#F2F9F8" : "#FFFFFF", padding: "6px 10px", display: "flex", alignItems: "center", gap: 10, font: "inherit", textAlign: "start" }}>
        <span style={{ width: 22, height: 22, borderRadius: 7, flex: "none", background: local ? C.green : "#FFFFFF", border: local ? 0 : "2px solid #C3D3D0", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center" }}>{local && <Ic.check size={14} sw={3} />}</span>
        <span style={{ minWidth: 0 }}>
          <span style={{ display: "block", fontSize: 14.5, fontWeight: 800, color: C.ink }}>Local <span style={{ ...UR, fontWeight: 700 }}>(مقامی)</span></span>
          <span style={{ display: "block", fontSize: 12.5, fontWeight: 700, color: C.muted }}>{local ? "From this station" : "Tick if local"}</span>
        </span>
      </button>
      <label style={{ minWidth: 0, borderRadius: 12, border: `1.5px solid ${local ? C.line : "rgba(14,100,92,0.35)"}`, background: local ? C.bg : "#FFFFFF", padding: "6px 10px", display: "block" }}>
        <span style={{ display: "block", fontSize: 12.5, fontWeight: 700, color: C.muted }}>Arrived from</span>
        {local ? (
          <span style={{ display: "block", fontSize: 14.5, fontWeight: 700, color: C.faint }}>{DATA.city} · local</span>
        ) : (
          <select defaultValue="" style={{ width: "100%", border: 0, outline: "none", background: "transparent", padding: 0, fontSize: 14.5, fontWeight: 700, color: C.ink, fontFamily: "inherit" }}>
            <option value="" disabled>Choose city</option>
            {ORIGINS.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        )}
      </label>
    </div>
  );
}

function FieldGrid({ fields, variety, chosen }: { fields: SpecField[]; variety?: SpecItem["variety"]; chosen?: boolean }) {
  // what the rep has picked so far, for the fields that wait for a choice
  const [picked, setPicked] = useState<Record<string, string>>({});
  const pick = (label: string) => (v: string) => setPicked((p) => ({ ...p, [label]: v }));
  const shown = expand(fields).filter((f) => !SKIP.test(f.label) && f.kind !== "note" && !isMin(f.label) && !isMax(f.label) && (!f.when || picked[f.when.field] === f.when.value));
  // a field takes the whole row when its label or its choices would not fit in half (no cut-off text)
  const wide = (f: SpecField) => f.label.length > 22 || (f.options ?? []).some((o) => o.length > 15) || (f.value ?? "").length > 18;
  const one = (f: SpecField) => {
        if (f.kind === "options" && f.options?.length && f.options.length <= 3 && /radio|select one/i.test(f.note ?? "")) return <span key={f.label} style={{ flex: "1 1 100%", display: "flex" }}><Seg none={!chosen} items={f.options} /></span>;
        if (f.kind === "options" && f.options?.length) return <Select key={f.label} label={f.label} options={f.options} init={variety && variety.field === f.label ? variety.value : undefined} wide={wide(f)} onPick={pick(f.label)} />;
        if (f.kind === "fixed" && /free.?text|text field/i.test(f.value ?? "")) return <Small key={f.label} label={f.label} text wide />;
        if (f.kind === "fixed" && /value field|number field|\bfield$/i.test(f.value ?? "")) return <Small key={f.label} label={f.label} unit={/rate/i.test(f.label) ? "Rs" : undefined} wide={wide(f)} />;
        if (f.kind === "fixed" && /fill|enter|rep\b/i.test(f.value ?? "")) return <Small key={f.label} label={f.label} wide={wide(f)} />; // "Field to be filled by rep" is an entry, not a value
        if (f.kind === "fixed") return <span key={f.label} style={{ flex: wide(f) ? "1 1 100%" : "1 1 46%", borderRadius: 12, background: C.bg, padding: "6px 10px" }}><span style={{ display: "block", fontSize: 12.5, fontWeight: 700, color: C.muted }}>{f.label}</span><span style={{ fontSize: 14, fontWeight: 700, color: C.ink }}>{f.value}</span></span>;
        if (/^local\s*\/\s*ma[qk]ami/i.test(f.label)) return <LocalOrigin key={f.label} chosen={chosen} />;
        if (/^moisture (min|max)$/i.test(f.label)) return <Stepper key={f.label} label={f.label} unit="%" min={10} max={30} step={1} />;
        if (f.label === ARRIVAL_UNIT) return <Stepper key={f.label} label={f.label} unit="kg" min={20} max={100} step={5} />;
        const two = pair(f.label);
        // a two-way choice gets its label too ("New/Old" is the quality, as the rep form calls it)
        if (two) return <span key={f.label} style={fieldCol()}><span style={FIELD_CAP}>{/^new\s*\/\s*old$/i.test(f.label.replace(/\s*option$/i, "")) ? "Quality" : f.label.replace(/\s*option$/i, "")}</span><Seg none={!chosen} items={two} onPick={(i) => pick(f.label)(two[i])} /></span>;
        return <Small key={f.label} label={f.label} text={/breed|nasal|name|type|remarks|seasoning|masala|variety|bayan|describe|origin/i.test(f.label)} unit={/moisture/i.test(f.label) ? "%" : /weight/i.test(f.label) ? "kg" : undefined} wide={wide(f)} />;
  };
  // moisture min + max, and arrival + its unit, always sit side by side on their own row
  const partner = (f: SpecField) => /^moisture min/i.test(f.label) ? /^moisture max/i : /^(arrival|bag count)/i.test(f.label) && !/unit/i.test(f.label) ? /arrival unit|bag weight/i : null;
  const rows: ReactNode[] = [];
  const used = new Set<SpecField>();
  for (const f of shown) {
    if (used.has(f)) continue;
    const re = partner(f), mate = re && shown.find((x) => !used.has(x) && x !== f && re.test(x.label));
    if (mate) { used.add(mate); rows.push(<div key={f.label} style={{ flex: "1 1 100%", minWidth: 0, display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: 8, alignItems: "end" }}>{one(f)}{one(mate)}</div>); }
    else rows.push(one(f));
  }
  return <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "flex-end" }}>{rows}</div>;
}

// rate types used by the current rep forms (agriinfo.co/reps/v2) when the sheet gives none for an item
const RATE_TYPES = ["Mandi rate", "Wholesale rate", "Broker rate", "Retail rate", "Ex-mill rate", "Stock rate", "Dealer rate"];
const titleCase = (x: string) => x.replace(/(^|[\s/-])([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase());
// what each rate type means, in plain words (the sheet's names vary: "Ex-Mill", "XMill", "Mill-Gate" are one thing)
const RT_HINTS: [RegExp, string][] = [
  [/fob/i, "Export price, loaded on the ship"], [/ex-works/i, "Export price at the factory"], [/cnf|cif/i, "Export price delivered abroad"],
  [/mandi|fruit market|vegetable market/i, "The rate in the mandi today"], [/broker/i, "Through a broker or dealer"], [/dealer/i, "The dealer's selling price"],
  [/retail/i, "Shop price for small buyers"], [/farm/i, "Paid to the farmer at the farm"], [/stock/i, "Price for stored stock"],
  [/mill/i, "Price at the mill gate"], [/wholesale/i, "Bulk sale between traders"],
];
const rtHint = (o: string) => RT_HINTS.find(([r]) => r.test(o))?.[1] ?? "";
const rateTypesOf = (it?: SpecItem) => (it?.fields.find((f) => /price type/i.test(f.label))?.options ?? RATE_TYPES).map(titleCase);

function RateForm({ formKey = CUR.form, errors, sample = true, open, check }: { formKey?: string; errors?: boolean; sample?: boolean; open?: boolean; check?: boolean }) {
  const prod = FORM_BY_KEY[formKey] ?? Object.values(FORM_BY_KEY)[0];
  if (LIVE && sample) CUR.form = formKey;
  // the sample (3 items filled, yesterday's rates as hints) is for the exported screens only: in the live app a form
  // shows just what this rep typed, and no "yesterday" (nothing has been sent since the payment sheet's period ended)
  const demo = sample && !LIVE;
  const vName = prod.family;
  const items = prod.items;
  const slot = slotOf(formKey);
  const [vals, setVals] = useState<[string, string][]>(() => (LIVE && sample && !errors && CUR.vals[slot]) || items.map((_, i) => (errors ? (i === 0 ? ["4,100", "4,050"] : i === 1 ? ["2,950", ""] : ["", ""]) : demo && i < DRAFT_FILLED ? SAMPLE_RATES[i] ?? ["", ""] : check && i === DRAFT_FILLED ? ["28,000", "29,000"] : ["", ""])));
  useEffect(() => { if (LIVE && sample && !errors) CUR.vals[slot] = vals; }, [vals, slot, sample, errors]);
  // what is wrong with an item, in plain words (shown under its rates)
  // which items already have their rate type (the sample's filled items; in the mistakes view only the first)
  const picked = items.map((_, i) => (errors ? i === 0 : demo && i < DRAFT_FILLED));
  const problem = (i: number) => { const [lo, hi] = vals[i]; const n = (x: string) => Number(x.replace(/,/g, "")); if (lo && hi && n(hi) < n(lo)) return "Maximum is lower than Minimum. Check the two rates."; if (errors && (lo ? !hi : !!hi)) return (lo ? "Add the Maximum rate" : "Add the Minimum rate") + (picked[i] ? " too." : " and pick a rate type."); if (errors && (lo || hi) && !picked[i]) return "Pick a rate type for this item."; return ""; };
  const problems = items.map((_, i) => problem(i)).filter(Boolean).length;
  // one price is enough: an item counts once its lowest or its highest rate is typed
  const filledOk = vals.filter(([lo, hi], i) => (lo || hi) && !problem(i)).length;
  const total = items.length;
  const set = (i: number, k: 0 | 1, v: string) => setVals((all) => all.map((x, j) => (j === i ? ((k === 0 ? [v, x[1]] : [x[0], v]) as [string, string]) : x)));
  // form-level fields: the group's own (e.g. gender for animals) + the vertical's company lists (e.g. fertilizer companies)
  const companies = Object.entries(prod.dropdowns ?? {}).map(([t, o]) => ({ label: t, kind: "options", options: o }) as SpecField);
  const formFields = [...companies, ...(items[0]?.formFields.filter((f) => !SKIP.test(f.label) && f.kind !== "note" && !/^(fertilizer|price type)/i.test(f.label)) ?? [])];
  return (
    <Screen bg={C.bg} head={
      <>
        <Back t={`${prod.name} rates`} s={TODAY_LABEL} right={<span style={{ width: 44, height: 44, borderRadius: 13, background: C.tint, display: "flex", alignItems: "center", justifyContent: "center" }}><ProductIcon name={prod.name} vertical={vName} size={34} /></span>} />
        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 16px 12px", background: "#FFFFFF", borderBottom: `1px solid ${C.line}` }}>
          <span style={{ flex: 1, height: 8, borderRadius: 8, background: C.tint, overflow: "hidden" }}><span style={{ display: "block", width: `${(filledOk / Math.max(total, 1)) * 100}%`, height: 8, background: C.green, transition: "width .3s" }} /></span>
          <span style={{ fontSize: 13, fontWeight: 800, color: C.green }}>{filledOk} of {total} filled</span>
        </div>
        {errors && problems > 0 ? (
          <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 16px", background: C.redTint, borderBottom: "1px solid #F3C8B5" }}>
            <span style={{ width: 26, height: 26, borderRadius: 999, background: C.red, color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", font: `800 13px ${H}`, flex: "none" }}>!</span>
            <span style={{ flex: 1, fontSize: 13.5, fontWeight: 700, color: "#7A2E12" }}>{problems} {problems === 1 ? "thing" : "things"} to fix before sending</span>
          </div>
        ) : LIVE ? !navigator.onLine && <OfflineBar count={Object.keys(CUR.sent).length} /> : <OfflineBar count={1} />}
      </>
    }
      foot={
        <div style={{ padding: "12px 16px 14px", background: "#FFFFFF", borderTop: `1px solid ${C.line}` }}>
          <p style={{ ...sub, fontSize: 12.5, marginBottom: 8, display: "flex", alignItems: "center", gap: 6 }}><Ic.check size={14} color={C.green} sw={2.6} /> Saved on this phone · nothing is lost</p>
          <button type="button" aria-label="Send rates" data-to={filledOk ? "modalSubmit" : undefined} disabled={!filledOk} style={{ ...btn(), height: 54, background: filledOk ? C.green : "#C9D6D3", boxShadow: filledOk ? "0 12px 24px -12px rgba(14,100,92,0.7)" : "none" }}>{filledOk ? `Send ${filledOk} rate${filledOk === 1 ? "" : "s"}` : "Fill a rate to send"}</button>
        </div>
      }>
      <div style={{ padding: "14px 16px 18px", display: "flex", flexDirection: "column", gap: 10 }}>
        {/* how to fill it, in one line */}
        <p style={{ ...sub, fontSize: 13.5, margin: "0 2px" }}>Type today's rates. One price is enough. Skip what you didn't see.</p>
        {/* the station for the whole form: a rep with one assigned station just sees it; with several, Change picks among them */}
        <button type="button" data-local={STATIONS.length > 1 ? undefined : ""} style={{ ...card, minHeight: 50, padding: "8px 14px", display: "flex", alignItems: "center", gap: 10, font: "inherit", textAlign: "start" }}>
          <Ic.pin size={18} color={C.green} />
          <span style={{ flex: 1, minWidth: 0, display: "flex", alignItems: "baseline", flexWrap: "wrap", columnGap: 8 }}><span style={{ fontSize: 15.5, fontWeight: 800, color: C.ink }}>{(LIVE && CUR.station) || DATA.city}</span><span style={{ fontSize: 12.5, fontWeight: 600, color: C.muted }}>Station · for all items below</span></span>
          {STATIONS.length > 1 && <><span style={{ fontSize: 13, fontWeight: 700, color: C.green }}>Change</span><Ic.chev size={16} color={C.green} /></>}
        </button>
        {formFields.length > 0 && (
          <div style={{ ...card, padding: 14 }}>
            <p style={{ ...h2, fontSize: 15, marginBottom: 10 }}>Form details</p>
            <FieldGrid fields={formFields} />
          </div>
        )}
        {items.map((it, i) => <ItemCard key={it.name} it={it} i={i} val={vals[i]} onSet={(k, v) => set(i, k, v)} error={problem(i)} folded={demo && !errors && !open} yesterday={demo && !errors ? YESTERDAY[i] : undefined} chosen={picked[i]} />)}
      </div>
    </Screen>
  );
}

/** one item of a form: its own rate type, lowest/highest rate, then its fields */
/** an item's fields in the order reps fill them */
function groupItemFields(fields: SpecField[]) {
  const all = expand(fields).filter((f) => !SKIP.test(f.label) && f.kind !== "note" && !isMin(f.label) && !isMax(f.label));
  const isLocal = (f: SpecField) => /^local\s*\/\s*ma[qk]ami/i.test(f.label);
  const isMoisture = (f: SpecField) => /^moisture/i.test(f.label);
  const isArrival = (f: SpecField) => /^arrival/i.test(f.label);
  const isColor = (f: SpecField) => /^colou?r/i.test(f.label) && (f.options?.length ?? 0) > 0;
  const isTradeRate = (f: SpecField) => /^(buying|selling) rate/i.test(f.label);
  const isRatePer = (f: SpecField) => /^rate per$/i.test(f.label) && (f.options?.length ?? 0) > 0;
  const sheetMinMax = fields.some((f) => isMin(f.label) || isMax(f.label));
  return {
    // Min/Max unless the sheet prices this product by buying/selling rate instead
    minMax: sheetMinMax || !all.some(isTradeRate),
    tradeRates: all.filter(isTradeRate),
    local: all.some(isLocal),
    moisture: all.filter(isMoisture),
    // "Rate per" (1 / 40 / 100 KG) sits with the prices it measures, not in the details
    ratePer: all.find(isRatePer)?.options ?? null,
    details: all.filter((f) => !isLocal(f) && !isMoisture(f) && !isArrival(f) && !isColor(f) && !isTradeRate(f) && !isRatePer(f)),
    arrival: all.filter(isArrival),
    colors: all.filter(isColor),
  };
}
function ItemCard({ it, i, val = ["", ""], onSet, error, chosen, folded, yesterday }: { it: SpecItem; i: number; val?: [string, string]; onSet?: (k: 0 | 1, v: string) => void; error?: string; chosen?: boolean; folded?: boolean; yesterday?: [string, string] }) {
  const done = !!(val[0] || val[1]) && !error;
  const g = groupItemFields(it.fields);
  const [open, setOpen] = useState(!folded);
  const [okFar, setOkFar] = useState(false);
  const rtKey = slotOf(CUR.form) + "/" + it.name;
  const [rt, setRtState] = useState<string | null>(() => (LIVE && rtKey in CUR.rt ? CUR.rt[rtKey] : chosen ? rateTypesOf(it)[0] : null));
  const setRt = (v: string) => { setRtState(v); if (LIVE) CUR.rt[rtKey] = v; };
  const [rtOpen, setRtOpen] = useState(false);
  // each item's rate type starts on its usual one (the first in its list): no tap needed unless it differs today
  const eff = rt ?? rateTypesOf(it)[0];
  // the weight the rates are for: starts on the item's usual unit; "Other" takes a typed weight in kg
  const perOpts = g.ratePer;
  const [per, setPer] = useState(() => perOpts?.find((o) => o.toLowerCase() === unitOf(it).toLowerCase()) ?? perOpts?.find((o) => /^40\s*kg$/i.test(o)) ?? perOpts?.[0] ?? "");
  const [perKg, setPerKg] = useState("");
  const perText = !perOpts ? unitOf(it).toLowerCase() : per === "Other" ? (perKg ? `${perKg} kg` : "") : per.toLowerCase();
  const price = val[0] && val[1] && val[0] !== val[1] ? `${val[0]} – ${val[1]}` : val[0] || val[1];
  // a finished item is one line: name, its rates, Edit
  if (!open && done) return (
    <div className="p-rise" style={{ ...card, ...d(Math.min(i, 6)), minHeight: 60, padding: "8px 8px 8px 14px", display: "flex", alignItems: "center", gap: 10, border: "1.5px solid rgba(14,100,92,0.35)", background: "#F7FBFA" }}>
      <span style={{ width: 26, height: 26, borderRadius: 999, background: C.green, color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", flex: "none" }}><Ic.check size={14} sw={3} /></span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: "block", fontSize: 15, fontWeight: 700, color: C.ink, lineHeight: 1.3 }}>{it.name}</span>
        <span style={{ display: "block", fontSize: 13, color: C.muted }}>Rs {price}{perOpts && perText ? ` per ${perText}` : ""} · {eff ?? rateTypesOf(it)[0]}</span>
      </span>
      <button type="button" data-to="formOpen" onClick={() => setOpen(true)} style={{ height: 44, padding: "0 14px", borderRadius: 12, border: `1.5px solid ${C.line}`, background: "#FFFFFF", font: "inherit", fontSize: 14, fontWeight: 700, color: C.green, flex: "none" }}>Edit</button>
    </div>
  );
  // the pieces both layouts share: the number (a tick once filled), the line under the name, the rate type menu, the prices
  const badge = (
    <span style={{ width: 26, height: 26, borderRadius: 999, background: done ? C.green : C.bg, color: done ? "#fff" : C.muted, display: "flex", alignItems: "center", justifyContent: "center", font: `800 12px ${H}`, flex: "none" }}>{done ? <Ic.check size={14} sw={3} /> : i + 1}</span>
  );
  // under the name: this item's price type, a field like the rate boxes (label above, full-width box, arrow), already
  // on its usual one; the box says what the chosen type means so a rep need not know the trade term
  const meta = (
    <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
      <span style={{ fontSize: 12.5, fontWeight: 700, color: C.muted, lineHeight: 1.3, paddingInlineStart: 2 }}>Price type</span>
      <button type="button" aria-label="Rate type" aria-expanded={rtOpen} data-local onClick={() => setRtOpen(!rtOpen)} data-field="choice" data-field-label="Rate type" data-options={JSON.stringify(rateTypesOf(it))} style={{ width: "100%", minHeight: 52, padding: "7px 12px 7px 14px", borderRadius: 12, border: `1.5px solid ${rtOpen ? C.green : C.line}`, background: rtOpen ? C.tint : "#FFFFFF", font: "inherit", textAlign: "start", display: "flex", alignItems: "center", gap: 10 }}>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span data-field-value style={{ display: "block", fontSize: 15, fontWeight: 800, color: C.ink, lineHeight: 1.3 }}>{eff}</span>
          {rtHint(eff) && <span style={{ display: "block", fontSize: 12.5, color: C.muted, lineHeight: 1.3 }}>{rtHint(eff)}</span>}
        </span>
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" style={{ flex: "none", color: C.green, transform: rtOpen ? "rotate(180deg)" : undefined }}><path d="m6 9 6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>
    </div>
  );
  // the choices, each with what it means in plain words (a rep need not know trade terms)
  // the top line of every card: number (a tick once filled) and name
  const head = (
    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
      {badge}
      <span style={{ flex: 1, minWidth: 0, fontSize: 16, fontWeight: 800, color: C.ink, lineHeight: 1.3 }}>{it.name}</span>
    </div>
  );
  const menu = rtOpen && (
    <div style={{ marginTop: 8, borderRadius: 14, border: `1.5px solid ${C.line}`, background: "#FFFFFF", boxShadow: "0 10px 24px -14px rgba(8,68,62,0.35)", overflow: "hidden" }}>
      <p style={{ margin: 0, padding: "10px 14px 8px", fontSize: 13, fontWeight: 800, color: C.muted }}>Which rate is this?</p>
      {rateTypesOf(it).map((o) => (
        <button key={o} type="button" data-local onClick={() => { setRt(o); setRtOpen(false); }} style={{ width: "100%", minHeight: 52, padding: "8px 14px", border: 0, borderTop: `1px solid ${C.line}`, background: eff === o ? C.tint : "#FFFFFF", display: "flex", alignItems: "center", gap: 10, font: "inherit", textAlign: "start" }}>
          <span style={{ width: 20, height: 20, borderRadius: 999, border: `2px solid ${eff === o ? C.green : "#C3D2CF"}`, display: "flex", alignItems: "center", justifyContent: "center", flex: "none" }}>{eff === o && <span style={{ width: 10, height: 10, borderRadius: 999, background: C.green }} />}</span>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: "block", fontSize: 14.5, fontWeight: eff === o ? 800 : 700, color: C.ink }}>{o}</span>
            {rtHint(o) && <span style={{ display: "block", fontSize: 12.5, color: C.muted, marginTop: 1 }}>{rtHint(o)}</span>}
          </span>
        </button>
      ))}
    </div>
  );
  // the price boxes look the same on every item: Low · High (or one Rate), "Rs" once a number is typed
  const lowBad = !!error && (/Minimum rate/.test(error) || /lower/.test(error)), highBad = !!error && !/Minimum rate/.test(error);
  // "Minimum rate (40 kg)", "Minimum rate (per dozen)": the unit in brackets keeps the label on one line
  // the bracket follows "Rate per" when the item has it (40 KG today, 100 KG tomorrow), else the sheet's unit
  const u = perText, unitCap = u ? ` (${/^[0-9]/.test(u) ? u : "per " + u})` : "";
  // labels above, boxes below, in a grid: the two boxes line up even when one label takes two lines
  const cells = it.single ? [{ f: "Rate", cap: `Rate${unitCap}`, k: 0 as const, bad: !!error }] : [{ f: "Minimum", cap: `Minimum rate${unitCap}`, k: 0 as const, bad: lowBad }, { f: "Maximum", cap: `Maximum rate${unitCap}`, k: 1 as const, bad: highBad }];
  const chip = (o: string, label = o) => (
    <button key={o} type="button" data-local aria-pressed={per === o} onClick={() => setPer(o)} style={{ flex: "1 1 0", minWidth: 0, height: 40, borderRadius: 10, border: `1.5px solid ${per === o ? C.green : C.line}`, background: per === o ? C.tint : "#FFFFFF", font: "inherit", fontSize: 13.5, fontWeight: 800, color: per === o ? C.green : C.muted, whiteSpace: "nowrap" }}>{label}</button>
  );
  const ratePer = perOpts && (
    <div data-field="choice" data-field-label="Rate per" data-options={JSON.stringify([...perOpts, "Other"])} style={{ display: "flex", flexDirection: "column", gap: 5, marginBottom: 10 }}>
      <span style={{ fontSize: 12.5, fontWeight: 700, color: C.muted, lineHeight: 1.3, paddingInlineStart: 2 }}>Rate per</span>
      <div style={{ display: "flex", gap: 6 }}>{perOpts.map((o) => chip(o))}{chip("Other")}</div>
      {per === "Other" && (
        <label data-field="number" data-field-label="Weight" style={{ ...fieldBox(!!perKg), marginTop: 3, padding: "0 12px" }}>
          <input inputMode="decimal" autoFocus value={perKg} onChange={(e) => setPerKg(e.target.value.replace(/[^0-9.]/g, ""))} placeholder="Type the weight" aria-label="Weight in kg" style={{ flex: 1, minWidth: 0, border: 0, outline: "none", background: "transparent", font: "inherit", fontSize: 15, fontWeight: 800, color: C.ink }} />
          <span style={{ fontSize: 13, fontWeight: 700, color: C.faint, flex: "none" }}>kg</span>
        </label>
      )}
    </div>
  );
  const prices = (
    <>
      {ratePer}
      <div style={{ display: "grid", gridTemplateColumns: `repeat(${cells.length}, minmax(0, 1fr))`, columnGap: 8, rowGap: 5, alignItems: "end" }}>
        {cells.map((c) => <span key={"l" + c.f} style={{ fontSize: 12.5, fontWeight: 700, color: C.muted, lineHeight: 1.3, paddingInlineStart: 2 }}>{c.cap}</span>)}
        {cells.map((c) => <RateBox key={c.f} compact label={c.f} value={val[c.k]} onChange={(x) => onSet?.(c.k, x)} bad={c.bad} />)}
      </div>
    </>
  );
  const errLine = error && <p style={{ display: "flex", alignItems: "center", gap: 6, margin: "8px 0 0", fontSize: 13, fontWeight: 700, color: C.red }}><span style={{ width: 18, height: 18, borderRadius: 999, background: C.red, color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12.5, fontWeight: 800, flex: "none" }}>!</span>{error}</p>;
  const frame: CSSProperties = { ...card, ...d(Math.min(i, 6)), border: error ? `1.5px solid ${C.red}` : done ? "1.5px solid rgba(14,100,92,0.35)" : card.border, background: done && !error ? "#F7FBFA" : card.background };

  // an item that is only a price: a slim card, name and price type, then the two prices
  const compact = (g.minMax || it.single) && !g.local && !yesterday && ![g.tradeRates, g.moisture, g.details, g.arrival, g.colors].some((l) => l.length);
  if (compact) return (
    <div className="p-rise" style={{ ...frame, padding: 14 }}>
      {head}
      <div style={{ marginTop: 10 }}>{meta}</div>
      {menu}
      <div style={{ marginTop: 10 }}>{prices}</div>
      {errLine}
    </div>
  );
  // an item with choices: name and its line, the prices, then its details (quieter, below a thin line)
  const extra = [g.moisture, g.details, g.arrival].some((l) => l.length) || g.colors.length > 0;
  return (
    <div className="p-rise" style={{ ...frame, padding: 14 }}>
      {head}
      <div style={{ marginTop: 10 }}>{meta}</div>
      {menu}
      {g.local && <div style={{ display: "flex", marginTop: 8 }}><LocalOrigin chosen={chosen} /></div>}
      {(it.single || g.minMax) && <div style={{ marginTop: 10 }}>{prices}</div>}
      {/* a rate far from yesterday's (e.g. an extra zero) gets a gentle check */}
      {yesterday && far(val, yesterday) && !okFar && (
        <div style={{ marginTop: 8, borderRadius: 14, background: C.amberTint, border: "1.5px solid #E9C98F", padding: 12 }}>
          <p style={{ margin: 0, fontSize: 15, fontWeight: 800, color: "#7A5212" }}>Is this right?</p>
          <p style={{ margin: "2px 0 0", fontSize: 13.5, color: "#7A5212" }}>Yesterday was <b style={{ whiteSpace: "nowrap" }}>Rs {yesterday[0]} – {yesterday[1]}</b>. Check for an extra zero.</p>
          <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
            <button type="button" data-fill={JSON.stringify([["Minimum", ""], ["Maximum", ""]])} onClick={() => { onSet?.(0, ""); onSet?.(1, ""); }} style={{ ...btn(), flex: 1, height: 44, fontSize: 14 }}>Fix it</button>
            <button type="button" data-local onClick={() => setOkFar(true)} style={{ ...btn("ghost"), flex: 1, height: 44, fontSize: 14 }}>Yes, it's right</button>
          </div>
        </div>
      )}
      {/* yesterday's rates as a hint, and one tap to use them again */}
      {yesterday && !val[0] && !val[1] && (
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8 }}>
          <span style={{ flex: 1, fontSize: 13, color: C.muted }}>Yesterday <b style={{ color: C.ink, whiteSpace: "nowrap" }}>Rs {yesterday[0]} – {yesterday[1]}</b></span>
          <button type="button" data-fill={JSON.stringify([["Minimum", yesterday[0]], ["Maximum", yesterday[1]]])} onClick={() => { onSet?.(0, yesterday[0]); onSet?.(1, yesterday[1]); }} style={{ height: 44, padding: "0 14px", borderRadius: 12, border: 0, background: C.tint, font: "inherit", fontSize: 14, fontWeight: 800, color: C.green }}>Same as yesterday</button>
        </div>
      )}
      {g.tradeRates.length > 0 && <div style={{ marginTop: 8 }}><FieldGrid fields={g.tradeRates} variety={it.variety} chosen={chosen} /></div>}
      {errLine}
      {extra && (
        <div style={{ marginTop: 12, paddingTop: 10, borderTop: `1px dashed ${C.line}` }}>
          <span style={{ display: "block", fontSize: 11.5, fontWeight: 800, letterSpacing: 0.6, textTransform: "uppercase", color: C.hint, marginBottom: 8 }}>Details</span>
          {[g.moisture, g.details, g.arrival].filter((l) => l.length).map((list, k) => <div key={k} style={{ marginTop: k ? 8 : 0 }}><FieldGrid fields={list} variety={it.variety} chosen={chosen} /></div>)}
          {g.colors.map((f) => <div key={f.label} style={{ display: "flex", marginTop: 10 }}><ColorPick label={f.label} options={f.options!} /></div>)}
        </div>
      )}
    </div>
  );
}
// the unit the rate is asked in, only when the sheet or the current rep form says it (no guessed default)
const unitOf = (it: SpecItem) => String(it.unit || it.fields.find((f) => /^unit$/i.test(f.label))?.value || it.fields.find((f) => /^unit$/i.test(f.label))?.options?.[0] || "").replace(/([0-9])\s*kg\b/i, "$1 KG");

/** Figma reference beside each product form: every dropdown of every item with all its values (not part of the app) */
function DropdownValues({ formKey }: { formKey: string }) {
  const prod = FORM_BY_KEY[formKey];
  const clean = (l: string) => l.replace(/\s*Options?$/i, "");
  const listOf = (fields: SpecField[]) => fields.filter((f) => f.kind === "options" && (f.options?.length ?? 0) > 0 && !/^(station|city select|unit|price type( options?)?)$/i.test(f.label));
  const top = [...Object.entries(prod.dropdowns ?? {}).map(([t, o]) => ({ label: t, kind: "options", options: o }) as SpecField), ...listOf(prod.items[0]?.formFields ?? [])];
  const Row = ({ l, o }: { l: string; o: string[] }) => (
    <div style={{ display: "grid", gridTemplateColumns: "112px minmax(0, 1fr)", gap: 10, padding: "8px 0", borderTop: `1px solid ${C.line}` }}>
      <span style={{ fontSize: 13, fontWeight: 800, color: C.muted }}>{l}<span style={{ display: "block", fontSize: 11.5, fontWeight: 600, color: C.faint }}>{o.length} values</span></span>
      <span style={{ fontSize: 13.5, lineHeight: 1.5, fontWeight: 600, color: C.ink }}>{o.join("  ·  ")}</span>
    </div>
  );
  return (
    <div data-screen style={{ background: "#FFFFFF", fontFamily: "'Inter', sans-serif", padding: "22px 18px 26px", minHeight: "100%" }}>
      <p style={{ margin: 0, fontSize: 12, fontWeight: 800, letterSpacing: 0.8, textTransform: "uppercase", color: C.green }}>Dropdown values</p>
      <p style={{ margin: "4px 0 0", font: `800 22px ${H}`, color: C.ink }}>{prod.name}</p>
      <p style={{ ...sub, fontSize: 13, margin: "2px 0 14px" }}>From the Excel sheet · {prod.items.length} items · every choice each dropdown offers</p>
      {top.length > 0 && (
        <div style={{ ...card, padding: "10px 14px", marginBottom: 10 }}>
          <p style={{ margin: "0 0 4px", fontSize: 15, fontWeight: 800, color: C.ink }}>Form details</p>
          {top.map((f) => <Row key={f.label} l={clean(f.label)} o={f.options!} />)}
        </div>
      )}
      {prod.items.map((it) => {
        const list = listOf(it.fields);
        return (
          <div key={it.name} style={{ ...card, padding: "10px 14px", marginBottom: 10 }}>
            <p style={{ margin: "0 0 4px", fontSize: 15, fontWeight: 800, color: C.ink }}>{it.name}</p>
            <Row l="Rate type" o={rateTypesOf(it)} />
            {list.map((f) => <Row key={f.label} l={clean(f.label)} o={f.options!} />)}
          </div>
        );
      })}
    </div>
  );
}

/** Figma "fields check": one product's item cards exactly as the rate form shows them */
function FieldCards({ formKey }: { formKey: string }) {
  const prod = FORM_BY_KEY[formKey];
  const group = TILES_F.find((t) => t.forms?.some((f) => f.key === formKey));
  return (
    <Screen bg={C.bg} bodyStyle={{ padding: "18px 16px 20px", display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 4 }}>
        <span style={{ width: 48, height: 48, borderRadius: 14, background: C.tint, display: "flex", alignItems: "center", justifyContent: "center" }}><ProductIcon name={prod.name} vertical={prod.family} size={38} /></span>
        <span style={{ flex: 1 }}>
          <span style={{ display: "block", fontSize: 13, fontWeight: 800, letterSpacing: 0.8, color: C.green }}>{(group ? group.name + " › " : "").toUpperCase()}{prod.items.length} ITEM{prod.items.length === 1 ? "" : "S"}</span>
          <span style={{ display: "block", font: `800 19px ${H}`, color: C.ink }}>{prod.name}</span>
        </span>
      </div>
      {prod.items.map((it, i) => <ItemCard key={it.name} it={it} i={i} />)}
    </Screen>
  );
}

// the keyboard's Next / Enter jumps to the next rate box on the form (a whole list typed without touching the screen)
const nextBox = (e: React.KeyboardEvent<HTMLInputElement>) => { if (e.key !== "Enter") return; e.preventDefault(); const all = Array.from(document.querySelectorAll<HTMLInputElement>("input[data-rate]")); all[all.indexOf(e.currentTarget) + 1]?.focus(); };
function RateBox({ label, short, value, onChange, bad, compact }: { label: string; short?: string; value: string; onChange: (v: string) => void; bad?: boolean; compact?: boolean }) {
  // a price box (its label sits above it, in the item card): "Rs" and a large number
  if (compact) return (
    <label data-field="number" data-field-label={label} style={{ minWidth: 0, height: 50, borderRadius: 12, border: `1.5px solid ${bad ? C.red : value ? "rgba(14,100,92,0.35)" : "#CFDDDA"}`, background: bad ? "#FFF7F4" : value ? "#F2F9F8" : "#FFFFFF", display: "flex", alignItems: "center", gap: 6, padding: "0 12px" }}>
      <span style={{ fontSize: 13, fontWeight: 700, color: C.faint, flex: "none" }}>Rs</span>
      <input data-rate inputMode="numeric" enterKeyHint="next" onKeyDown={nextBox} aria-label={short ?? label} value={value} onChange={(e) => onChange(e.target.value.replace(/[^0-9,]/g, ""))} style={{ flex: 1, width: 0, minWidth: 0, border: 0, outline: "none", background: "transparent", padding: 0, font: `800 18px ${H}`, color: C.ink }} />
    </label>
  );
  return (
    <label data-field="number" data-field-label={label} style={{ flex: 1, minWidth: 0, height: 50, borderRadius: 13, border: `1.5px solid ${bad ? C.red : value ? "rgba(14,100,92,0.35)" : C.line}`, background: bad ? "#FFF7F4" : value ? "#F2F9F8" : "#FFFFFF", display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 12px", gap: 8 }}>
      <span style={{ fontSize: 12.5, fontWeight: 700, color: C.muted }}>{label}</span>
      <input data-rate inputMode="numeric" enterKeyHint="next" onKeyDown={nextBox} value={value} placeholder="—" onChange={(e) => onChange(e.target.value.replace(/[^0-9,]/g, ""))} style={{ flex: 1, minWidth: 0, width: 0, border: 0, outline: "none", background: "transparent", textAlign: "end", font: `800 17px ${H}`, color: C.ink }} />
    </label>
  );
}

// ── Saved: Snapchat-style — it flies off when the internet is back ───────────
function Submitted() {
  return (
    <Screen bg={C.bg} head={<Back t="Rates saved" s="Sends by itself when online" />}>
      <div style={{ padding: "16px 16px 0" }}>
        <div className="p-rise" style={{ ...card, padding: "28px 20px 24px", textAlign: "center" }}>
          <div style={{ position: "relative", width: 96, height: 96, margin: "0 auto" }}>
            <span className="p-ring" style={{ position: "absolute", inset: 0, borderRadius: 999, border: `2px solid ${C.amber}` }} />
            <div className="p-pop" style={{ position: "absolute", inset: 0, borderRadius: 999, background: C.amberTint, display: "flex", alignItems: "center", justifyContent: "center" }}>
              <svg className="p-slide" width="44" height="44" viewBox="0 0 24 24"><path d="M3.5 3.5 21 12 3.5 20.5 7 12z" fill="none" stroke={C.amber} strokeWidth="1.9" strokeLinejoin="round" /></svg>
            </div>
          </div>
          <p style={{ font: `800 23px/1.25 ${H}`, color: C.ink, margin: "18px 0 0" }}>Saved. It sends by itself.</p>
          <p style={{ ...sub, marginTop: 8 }}>Maize rates are safe on this phone. The moment you're online they go — no need to open the app.</p>
        </div>
      </div>
      <Sec t="Outbox" right={<span style={{ fontSize: 13, fontWeight: 700, color: C.amber }}>1 waiting</span>}>
        <div style={{ ...card, overflow: "hidden" }}>
          {([["maize", "Maize", `${DRAFT_FILLED} rates`, "waiting"]] as [string, string, string, TodayState][]).map(([slug, t, n, st]) => (
            <div key={slug} style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 14px", borderBottom: `1px solid ${C.line}` }}>
              <span style={{ width: 40, height: 40, borderRadius: 12, background: C.bg, display: "flex", alignItems: "center", justifyContent: "center" }}><Img slug={slug} size={30} /></span>
              <span style={{ flex: 1 }}><span style={{ display: "block", fontSize: 15.5, fontWeight: 700, color: C.ink }}>{t}</span><span style={{ fontSize: 12.5, color: C.muted }}>{n}</span></span>
              <span style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, fontWeight: 700, color: st === "sent" ? C.green : st === "ops" ? C.blue : C.amber }}><SendMark state={st} size={15} />{plain[st]}</span>
            </div>
          ))}
        </div>
      </Sec>
      <div style={{ padding: "18px 16px 0" }}><button type="button" style={{ ...btn(), height: 54 }}>Back to Today</button></div>
    </Screen>
  );
}

// ── Records & pay: the month on a calendar, what it earned, and every payment (one tab) ──
function Records({ start = "oct" }: { start?: keyof typeof MONTHS }) {
  // the arrows step between pay periods: this one, and the one before it (the payment sheet's 12 Sep – 11 Oct)
  const [m, setM] = useState<keyof typeof MONTHS>(start);
  const M = MONTHS[m];
  const now = m === "oct";
  const days = M.days;
  const lead = dowOf(days[0].date);
  const look = (d: PayDay): [string, string, string] => {
    if (d.today) return ["#FFFFFF", C.amber, `2px solid ${C.amber}`];
    if (d.future) return ["transparent", C.hint, "none"];
    const s = statusOf(d);
    return s === "f" ? [C.tint, C.green, "none"] : s === "h" ? [C.amberTint, C.amber, "none"] : s === "o" ? ["transparent", C.hint, `1.5px dashed ${C.line}`] : s === "u" ? ["#FFFFFF", C.muted, `1px solid ${C.line}`] : ["#EEF2F0", C.faint, "none"];
  };
  const less = lessDays(m).length;
  // the period in four numbers, in the calendar's colours (today is still open, so it isn't counted)
  const past = counted(m).filter((d) => !d.today);
  const known = m === "oct" || SEP_KNOWN;
  const counts: [string, string | number][] = !known ? LINES.map((l) => [`${lineName(l)} days`, `${paidOf(m, l)}/${WORK}`]) : [["All paid", past.filter((d) => statusOf(d) === "f").length], ["Partly", past.filter((d) => statusOf(d) === "h").length], ["Missed", past.filter((d) => statusOf(d) === "a").length], ...(now ? [["Videos", past.filter((d) => d.v).length] as [string, number]] : [])];
  const arrow = (on: boolean): CSSProperties => ({ width: 44, height: 44, border: 0, background: "transparent", color: "#CDE7E2", opacity: on ? 1 : 0.35, display: "flex", alignItems: "center", justifyContent: "center" });

  // this period at the top, always in view: the dates, what's earned, when it's paid, and the days in four numbers
  const head = (
    <div style={{ position: "relative", overflow: "hidden", background: "linear-gradient(160deg, #0E645C 0%, #08443E 100%)", color: "#FFFFFF", padding: "8px 10px 16px", borderRadius: "0 0 24px 24px", boxShadow: "0 14px 28px -20px rgba(8,68,62,0.9)" }}>
      <BannerArt />
      <div style={{ position: "relative" }}>
        <div style={{ display: "flex", alignItems: "center" }}>
          {/* day-by-day records go back to 12 Sep (the payment sheet); older periods are under Past payslips */}
          <button type="button" data-local aria-label="Previous period" aria-disabled={!now} disabled={!now} onClick={() => setM("sep")} style={arrow(now)}><Ic.back size={18} /></button>
          <span style={{ flex: 1, textAlign: "center", font: `700 15px ${H}`, color: "#FFFFFF" }}>{M.name}</span>
          <button type="button" data-local aria-label="Next period" aria-disabled={now} disabled={now} onClick={() => setM("oct")} style={arrow(!now)}><Ic.chev size={18} /></button>
        </div>
        <div style={{ textAlign: "center" }}>
          <span style={{ display: "block", fontSize: 13, color: "#CDE7E2" }}>{now ? "Earned so far this period" : "Earned this period"}</span>
          <span key={m} style={{ display: "block", font: `800 34px/1.15 ${H}`, color: MINT }}><CountUp to={totalOf(m)} /></span>
          {now
            ? <button type="button" data-to="sheetPaymentPending" aria-label="Paid after 11 Nov · when and how" style={{ minHeight: 36, marginTop: 2, border: 0, background: "none", color: "#FFFFFF", font: "inherit", fontSize: 13.5, fontWeight: 600, display: "inline-flex", alignItems: "center", gap: 6 }}><Ic.clock size={15} color={MINT} />Paid to {WALLET} after 11 Nov<Ic.chev size={14} color="#CDE7E2" /></button>
            : <button type="button" data-to="sheetPayment" aria-label={`Paid · ${WALLET} · see the receipt`} style={{ minHeight: 36, marginTop: 2, border: 0, background: "none", color: "#FFFFFF", font: "inherit", fontSize: 13.5, fontWeight: 600, display: "inline-flex", alignItems: "center", gap: 6 }}><Ic.check size={15} color={MINT} sw={2.6} />Paid to {WALLET}<Ic.chev size={14} color="#CDE7E2" /></button>}
        </div>
        <div style={{ display: "flex", margin: "10px 8px 0", paddingTop: 12, borderTop: "1px solid rgba(255,255,255,0.14)" }}>
          {counts.map(([l, n], i) => (
            <span key={l} style={{ flex: 1, textAlign: "center", borderInlineStart: i ? "1px solid rgba(255,255,255,0.14)" : 0 }}>
              <span style={{ display: "block", font: `700 19px/1.2 ${H}`, color: "#FFFFFF" }}>{n}</span>
              <span style={{ display: "block", fontSize: 12.5, color: "#CDE7E2" }}>{l}</span>
            </span>
          ))}
        </div>
      </div>
    </div>
  );
  return (
    <Screen bg={C.bg} foot={<Nav active="Records" />} head={head}>
      {/* every day of the pay period: soft colours, tap a day for what was sent and earned */}
      <Sec t={now ? "Every day this period" : "Every day of this period"} style={{ marginTop: 16 }}>
        <p style={{ ...sub, fontSize: 13, margin: "-4px 0 10px" }}>{known ? "Tap a day to see what you sent and what you earned." : "Working days and the Fridays the mandi was closed."}</p>
        <div style={{ ...card, padding: "12px 8px 10px" }}>
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: "4px 14px", padding: "0 6px 10px", fontSize: 12.5, color: C.muted }}>
            {([["All paid", C.tint, C.green, "solid"], ["Partly", C.amberTint, C.amber, "solid"], ["Missed", "#EEF2F0", C.faint, "solid"], ["Closed", "transparent", C.hint, "dashed"]] as const).filter(([l]) => known || l === "Closed").map(([l, bg, fg, st]) => <span key={l} style={{ display: "flex", alignItems: "center", gap: 5 }}><span style={{ width: 12, height: 12, borderRadius: 999, background: bg, border: `1.5px ${st} ${fg}`, boxSizing: "border-box" }} />{l}</span>)}
            {now && <span style={{ display: "flex", alignItems: "center", gap: 5 }}><span style={{ width: 6, height: 6, borderRadius: 999, background: C.green }} />Video</span>}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(7, minmax(0, 1fr))", rowGap: 2 }}>
            {["M", "T", "W", "T", "F", "S", "S"].map((x, i) => <span key={i} data-ur={UR_DAYS[i]} style={{ textAlign: "center", fontSize: 12, fontWeight: 600, color: C.hint, paddingBottom: 4 }}>{x}</span>)}
            {Array.from({ length: lead }, (_, i) => <span key={"b" + i} />)}
            {days.map((d) => {
              const [bg, fg, border] = look(d);
              const body = (
                <>
                  <span style={{ width: 36, height: 36, borderRadius: 999, background: bg, color: fg, border, boxSizing: "border-box", display: "flex", alignItems: "center", justifyContent: "center", font: `600 13.5px ${H}` }}>{d.date.getDate()}</span>
                  <span style={{ width: 5, height: 5, borderRadius: 999, background: d.v ? C.green : "transparent" }} />
                </>
              );
              const cell: CSSProperties = { display: "flex", flexDirection: "column", alignItems: "center", gap: 2, padding: 0, minHeight: 44, border: 0, background: "none", font: "inherit" };
              // past working days open what that day earned and why; today is on the Today tab; later and closed days aren't tappable
              if (d.future || statusOf(d) === "o" || statusOf(d) === "u") return <span key={d.n} style={cell} aria-label={statusOf(d) === "o" ? `${dayLabelOf(d.date)} · mandi closed` : undefined}>{body}</span>;
              if (d.today) return <button key={d.n} type="button" data-local aria-label={`Today · ${dayLabelOf(d.date)}`} style={cell}>{body}</button>;
              const s = statusOf(d);
              return <button key={d.n} type="button" onClick={LIVE ? () => { CUR.day = d.n; } : undefined} data-to={s === "f" ? "sheetDay" : s === "h" ? "sheetDayHalf" : "sheetDayMissed"} aria-label={dayLabelOf(d.date)} style={cell}>{body}</button>;
            })}
          </div>
          {/* each pay line on its own row: days paid × daily rate */}
          <div style={{ margin: "8px 8px 0", paddingTop: 10, borderTop: `1px solid ${C.line}`, display: "flex", flexDirection: "column", gap: 4 }}>
            {!known && <span style={{ fontSize: 12.5, color: C.muted, lineHeight: 1.45 }}>The payslip lists how many days each station was paid, not which days.</span>}
            {LINES.map((l) => { const paid = paidOf(m, l); return <span key={l.key} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, color: C.muted }}><Ic.pin size={14} color={C.green} /><b style={{ fontWeight: 600, color: C.ink }}>{l.key}</b><span>{m === "sep" ? `${paid} days · ${fmt(amountOf(m, l))}` : `${paid} days × ${fmt(l.rate)}`}</span></span>; })}
          </div>
        </div>
        {/* the payslip: every day, every rupee, and why some days earned less */}
        <button type="button" data-to={now ? "payslipOct" : "payslip"} aria-label="View this period's payslip" style={{ width: "100%", minHeight: 56, marginTop: 10, display: "flex", alignItems: "center", gap: 12, padding: "8px 14px", border: `1.5px solid rgba(14,100,92,0.25)`, borderRadius: 14, background: C.tint, font: "inherit", textAlign: "start" }}>
          <Ic.doc size={20} color={C.green} />
          <span style={{ flex: 1, minWidth: 0 }}><span style={{ display: "block", fontSize: 15, fontWeight: 700, color: C.green }}>View this period's payslip</span><span style={{ display: "block", fontSize: 12.5, color: C.muted }}>{(known ? less : LINES.reduce((t, l) => t + missedOf(m, l), 0)) ? `${known ? less : LINES.reduce((t, l) => t + missedOf(m, l), 0)} days earned less · see why` : "Every working day paid ✓"}</span></span>
          <Ic.chev size={18} color={C.green} />
        </button>
      </Sec>

      {/* past payslips: on hold first (the only one that needs the rep) */}
      <Sec t="Past payslips">
        <p style={{ ...sub, fontSize: 13, margin: "-4px 0 10px" }}>Paid to your {WALLET} {WNUM}.</p>
        <div style={{ ...card, overflow: "hidden" }}>
          {PAYMENTS.map((p) => <Row key={p.month} to="payslip" icon={<Ic.doc size={19} />} t={p.month} s={p.date} right={<span style={{ display: "flex", alignItems: "center", gap: 4, font: `700 15.5px ${H}`, color: C.ink }}>{fmt(p.amount)}<Ic.chev size={17} color={C.hint} /></span>} />)}
        </div>
      </Sec>
      <div style={{ height: 18 }} />
    </Screen>
  );
}

// ── Upload video ─────────────────────────────────────────────────────────────
function Videos() {
  // the live app has no video yet today (nothing recorded since the payment sheet): the empty state, not the upload sample
  if (LIVE) return <EmptyVideos />;
  return (
    <Screen bg={C.bg} head={<Back t="Upload video" s="+Rs 50 a station · on days you send rates" />} foot={
      <ActionBar note="Keep it 20–60 seconds: the mandi, the crowd and today's stock.">
        <div style={{ display: "flex", gap: 10 }}>
          <button type="button" style={{ ...btn(), flex: 1.3, height: 52 }}><Ic.video size={18} /> Record new</button>
          <button type="button" style={{ ...btn("ghost"), flex: 1, height: 52 }}>From gallery</button>
        </div>
      </ActionBar>
    }>
      <Sec t="Today's video" style={{ marginTop: 16 }}>
        <div style={{ ...card, overflow: "hidden" }}>
          <div style={{ height: 180, position: "relative", background: "#0B3A31" }}>
            <div style={{ position: "absolute", inset: 0, background: `url(${PHOTO}) center/cover`, opacity: 0.55 }} />
            <span style={{ position: "absolute", left: 12, top: 12, padding: "4px 10px", borderRadius: 999, background: "rgba(0,0,0,0.45)", color: "#fff", fontSize: 12.5, fontWeight: 700 }}>0:42 · 03:13 PM</span>
            <span style={{ position: "absolute", left: "50%", top: "50%", transform: "translate(-50%,-50%)", width: 54, height: 54, borderRadius: 999, background: "rgba(255,255,255,0.92)", color: C.green, display: "flex", alignItems: "center", justifyContent: "center" }}><Ic.play size={24} fill={C.green} /></span>
          </div>
          <div style={{ padding: 14 }}>
            <div style={{ display: "flex", justifyContent: "space-between" }}><span style={{ fontSize: 15, fontWeight: 700, color: C.ink }}>Uploading…</span><span style={{ fontSize: 14, fontWeight: 800, color: C.green }}>64%</span></div>
            <div style={{ height: 8, borderRadius: 8, background: C.tint, marginTop: 10, overflow: "hidden" }}><span className="p-fill" style={{ display: "block", width: "64%", height: 8, background: C.green }} /></div>
            <p style={{ ...sub, fontSize: 12.5, marginTop: 8 }}>No internet? It waits and carries on by itself.</p>
          </div>
        </div>
      </Sec>
      <Sec t="This week">
        <div style={{ ...card, overflow: "hidden" }}>
          <p style={{ ...sub, fontSize: 13.5, margin: 0, padding: "14px" }}>No videos uploaded this week yet.</p>
        </div>
      </Sec>
      <div style={{ height: 16 }} />
    </Screen>
  );
}

// ── CNIC documents ───────────────────────────────────────────────────────────
function CnicFrame({ side, done }: { side: string; done: boolean }) {
  const Tag = done ? "div" : "button";
  return (
    <Tag type={done ? undefined : "button"} aria-label={done ? undefined : `Take photo of CNIC ${side.toLowerCase()}`} style={{ font: "inherit", flex: 1, height: 120, borderRadius: 16, border: done ? `1.5px solid rgba(14,100,92,0.4)` : `2px dashed ${C.line}`, background: done ? "#FAFDFB" : "#FFFFFF", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 6, position: "relative" }}>
      {done ? (
        <>
          <div style={{ width: 96, height: 60, borderRadius: 8, background: "linear-gradient(135deg, #D8ECE8, #BCDDD7)", display: "flex", alignItems: "flex-start", padding: 8, gap: 6, boxSizing: "border-box" }}><span style={{ width: 20, height: 26, borderRadius: 4, background: "#9CC7BF" }} /><span style={{ flex: 1 }}><span style={{ display: "block", height: 5, borderRadius: 3, background: "#9CC7BF" }} /><span style={{ display: "block", height: 5, width: "70%", borderRadius: 3, background: "#9CC7BF", marginTop: 5 }} /></span></div>
          <span style={{ fontSize: 12.5, fontWeight: 800, color: C.green }}>✓ {side}</span>
        </>
      ) : (
        <>
          <span style={{ width: 40, height: 40, borderRadius: 12, background: C.tint, color: C.green, display: "flex", alignItems: "center", justifyContent: "center" }}><Ic.camera size={20} /></span>
          <span style={{ fontSize: 13, fontWeight: 700, color: C.ink }}>{side}</span>
          <span style={{ fontSize: 12.5, color: C.muted }}>Tap to take photo</span>
        </>
      )}
    </Tag>
  );
}

function Cnic() {
  return (
    <Screen bg={C.bg} head={<Back t="My documents" s="Needed for payments" />}>
      <div style={{ padding: "16px 18px 0" }}>
        <div style={{ ...card, padding: 14, display: "flex", alignItems: "center", gap: 12, background: C.tint, border: "1px solid #C9E2DE" }}>
          <Ic.shield size={22} color={C.green} />
          <span style={{ flex: 1, fontSize: 14, fontWeight: 700, color: C.deep }}>CNIC verified · payments are on</span>
        </div>
        <p style={{ ...h2, marginTop: 20 }}>CNIC</p>
        <div style={{ display: "flex", gap: 10, marginTop: 10 }}><CnicFrame side="Front" done /><CnicFrame side="Back" done /></div>
        <div style={{ ...card, overflow: "hidden", marginTop: 12 }}>
          <Row link={false} icon={<Ic.user size={19} />} t="35202-1234567-1" s={DATA.name} right={<span style={{ fontSize: 12.5, fontWeight: 800, color: C.green }}>Verified</span>} />
        </div>
      </div>
      <p style={{ ...sub, fontSize: 13, padding: "12px 18px 0" }}>Used only to pay you — your {WALLET} name must match your CNIC. Only the Zarai Mandi team sees it.</p>
      <Sec t="Other documents">
        <div style={{ ...card, overflow: "hidden" }}>
          <Row icon={<Ic.camera size={19} />} t="Profile photo" s="Clear face photo" right={<span style={{ fontSize: 12.5, fontWeight: 800, color: C.green }}>Verified</span>} />
        </div>
      </Sec>
    </Screen>
  );
}

// ── My stations · request a new one ──────────────────────────────────────────
// a request waits for the team (live: the one sent this session; exported screens: an example)
const STATION_REQ: { station: string; province: string; cats: string[]; note: string } | { station: "" } = { station: "" };
const REQ_CATS = ["Grain", "Fertilizer", "Kiryana", "Vegetable", "Fruit"];
const PROVINCES = ["Punjab", "Sindh", "KPK", "Balochistan"];
function MyStations({ pending }: { pending?: boolean }) {
  const req = LIVE ? STATION_REQ : pending ? { station: "Lodhran", province: REP.province, cats: ["Grain"], note: "" } : { station: "" };
  return (
    <Screen bg={C.bg} head={<Back t="My stations" s="Where you send rates from" />} foot={<ActionBar><button type="button" data-to="stationRequest" style={{ ...btn(), height: 52 }}><Ic.plus size={18} /> Request a new station</button></ActionBar>}>
      <Sec t="Assigned to you" style={{ marginTop: 16 }}>
        <div style={{ ...card, overflow: "hidden" }}>
          {MY_MANDIS.map((st) => (
            <div key={st} style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 14px", borderBottom: `1px solid ${C.line}` }}>
              <span style={{ width: 42, height: 42, borderRadius: 12, background: C.tint, color: C.green, display: "flex", alignItems: "center", justifyContent: "center", flex: "none" }}><Ic.pin size={19} /></span>
              <span style={{ flex: 1, minWidth: 0 }}><span style={{ display: "block", fontSize: 15.5, fontWeight: 700, color: C.ink }}>{st}</span><span style={{ display: "block", fontSize: 13, color: C.muted }}>{REP.lines.filter((l) => l.station === st).map((l) => l.cat).join(", ")}</span></span>
              <span style={{ fontSize: 12.5, fontWeight: 800, color: C.green }}>Active</span>
            </div>
          ))}
          {req.station && (
            <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 14px", borderBottom: `1px solid ${C.line}` }}>
              <span style={{ width: 42, height: 42, borderRadius: 12, background: C.amberTint, color: C.amber, display: "flex", alignItems: "center", justifyContent: "center", flex: "none" }}><Ic.clock size={19} /></span>
              <span style={{ flex: 1, minWidth: 0 }}><span style={{ display: "block", fontSize: 15.5, fontWeight: 700, color: C.ink }}>{req.station}</span><span style={{ display: "block", fontSize: 13, color: C.muted }}>{"cats" in req ? req.cats.join(", ") : ""}</span></span>
              <span style={{ fontSize: 12.5, fontWeight: 800, color: C.amber }}>Requested</span>
            </div>
          )}
        </div>
      </Sec>
      <p style={{ ...sub, fontSize: 13, padding: "10px 18px 0" }}>Want to send rates from another mandi too? Request it here. The team checks it and replies on WhatsApp, usually within 2 days. Once it's approved, it shows on Today and pays like your other stations.</p>
    </Screen>
  );
}
function StationRequest() {
  const [station, setStation] = useState(LIVE ? "" : "Lodhran");
  const [province, setProvince] = useState(REP.province || "Punjab");
  const [cats, setCats] = useState<string[]>(LIVE ? [] : ["Grain"]);
  const [note, setNote] = useState("");
  const ready = station.trim().length > 1 && cats.length > 0;
  const taken = MY_MANDIS.some((m) => norm(m) === norm(station));
  const chip = (t: string, on: boolean, flip: () => void) => <button key={t} type="button" data-local onClick={flip} style={{ minHeight: 44, padding: "0 14px", borderRadius: 999, border: `1.5px solid ${on ? C.green : C.line}`, background: on ? C.tint : "#FFFFFF", color: on ? C.green : C.ink, font: "inherit", fontSize: 14.5, fontWeight: 700, display: "flex", alignItems: "center", gap: 6 }}>{on && <Ic.check size={15} sw={2.6} />}{t}</button>;
  const send = () => { if (LIVE) Object.assign(STATION_REQ, { station: station.trim(), province, cats, note: note.trim() }); };
  return (
    <Screen bg={C.bg} head={<Back t="Request a new station" s="The team checks it and replies on WhatsApp" />} foot={<ActionBar note={!ready ? "Write the mandi name and pick what you'll send." : undefined}><button type="button" data-to={ready && !taken ? "stationRequested" : undefined} disabled={!ready || taken} onClick={send} style={{ ...btn(), height: 52, opacity: ready && !taken ? 1 : 0.45 }}>Send request</button></ActionBar>}>
      <div style={{ padding: "16px 16px 0", display: "flex", flexDirection: "column", gap: 18 }}>
        <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <span style={FIELD_CAP}>Mandi name</span>
          <span style={fieldBox(!!station)}><input value={station} onChange={(e) => setStation(e.target.value)} placeholder="e.g. Lodhran" style={{ flex: 1, minWidth: 0, border: 0, outline: "none", background: "transparent", fontSize: 15.5, fontWeight: 600, color: C.ink, fontFamily: "inherit" }} /></span>
          {taken && <span style={{ fontSize: 13, fontWeight: 600, color: C.red }}>You already send rates from {station.trim()}.</span>}
        </label>
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <span style={FIELD_CAP}>Province</span>
          <div data-unit="choice" style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>{PROVINCES.map((p) => chip(p, province === p, () => setProvince(p)))}</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <span style={FIELD_CAP}>What will you send from there?</span>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>{REQ_CATS.map((c) => chip(c, cats.includes(c), () => setCats((x) => (x.includes(c) ? x.filter((y) => y !== c) : [...x, c]))))}</div>
        </div>
        <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <span style={FIELD_CAP}>Anything the team should know? (optional)</span>
          <span style={{ ...fieldBox(!!note), alignItems: "stretch", padding: "10px" }}><textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} placeholder="e.g. I go there every morning" style={{ flex: 1, minWidth: 0, border: 0, outline: "none", resize: "none", background: "transparent", fontSize: 15, color: C.ink, fontFamily: "inherit" }} /></span>
        </label>
      </div>
    </Screen>
  );
}
function StationRequested() {
  const st = LIVE && STATION_REQ.station ? STATION_REQ.station : "Lodhran";
  return (
    <Screen bg={C.bg} head={<Back t="Request sent" s="New station" />} foot={<ActionBar><button type="button" data-to="stationsPending" style={{ ...btn(), height: 52 }}>Back to my stations</button></ActionBar>}>
      <div style={{ padding: "16px 16px 0" }}>
        <div className="p-rise" style={{ ...card, padding: "28px 20px 24px", textAlign: "center" }}>
          <div className="p-pop" style={{ width: 84, height: 84, margin: "0 auto", borderRadius: 999, background: C.tint, color: C.green, display: "flex", alignItems: "center", justifyContent: "center" }}><Ic.check size={40} sw={2.6} /></div>
          <p style={{ font: `800 22px/1.25 ${H}`, color: C.ink, margin: "18px 0 0" }}>Request sent</p><p style={{ display: "inline-flex", alignItems: "center", gap: 6, margin: "8px 0 0", padding: "6px 12px", borderRadius: 999, background: C.tint, fontSize: 15, fontWeight: 700, color: C.green }}><Ic.pin size={16} /><span>{st}</span></p>
          <p style={{ ...sub, marginTop: 8 }}>The team will reply on WhatsApp, usually within 2 days. Keep sending your current stations' rates as usual.</p>
        </div>
      </div>
    </Screen>
  );
}

// ── Profile ──────────────────────────────────────────────────────────────────
function Profile() {
  const ok = <span style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 12.5, fontWeight: 700, color: C.green }}><Ic.check size={14} sw={2.6} /><Ic.chev size={18} color={C.hint} /></span>;
  // who you are stays at the top while the settings scroll (same banner as Today)
  const head = (
    <div style={{ position: "relative", overflow: "hidden", background: "linear-gradient(160deg, #0E645C 0%, #08443E 100%)", color: "#FFFFFF", padding: "18px 18px 18px", borderRadius: "0 0 24px 24px", boxShadow: "0 14px 28px -20px rgba(8,68,62,0.9)" }}>
      <BannerArt />
      <div style={{ position: "relative", display: "flex", alignItems: "center", gap: 14 }}>
        <span style={{ width: 62, height: 62, borderRadius: 999, background: "#FFFFFF", color: C.green, display: "flex", alignItems: "center", justifyContent: "center", font: `800 21px ${H}`, flex: "none" }}>{REP.initials}</span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: "block", font: `700 19px ${H}` }}>{DATA.name}</span>
          <span style={{ display: "block", fontSize: 13, color: "#CDE7E2" }}>{DATA.mandi}, {DATA.province}</span>
          <span style={{ display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: 5, marginTop: 4, fontSize: 12.5, color: "#CDE7E2" }}><span style={{ display: "flex", alignItems: "center", gap: 4, color: MINT, fontWeight: 600, whiteSpace: "nowrap" }}><Ic.check size={13} color={MINT} sw={2.6} />Verified rep</span><span style={{ whiteSpace: "nowrap" }}>· Rep code {REP_CODE}</span></span>
        </span>
        <button type="button" aria-label="Edit" data-to="edit" style={{ width: 44, height: 44, borderRadius: 999, border: 0, background: "rgba(255,255,255,0.12)", color: "#FFFFFF", display: "flex", alignItems: "center", justifyContent: "center", flex: "none" }}><Ic.edit size={18} /></button>
      </div>
    </div>
  );
  return (
    <Screen bg={C.bg} head={head} foot={<Nav active="Profile" />}>
      <Sec t="Account" style={{ marginTop: 16 }}>
        <div style={{ ...card, overflow: "hidden" }}>
          <Row icon={<Ic.shield size={19} />} t="My documents (CNIC)" s="Verified · payments are on" right={ok} />
          <Row icon={<Ic.phone size={19} />} t="Payment method" s={`${WALLET} · ${WNUM}`} right={ok} />
          <Row icon={<Ic.pin size={19} />} t="My stations" s={MY_MANDIS.join(", ")} to="stations" />
          <Row icon={<Ic.plus size={19} />} t="My commodities" s={`${MINE.length} selected · they show on Today`} />
        </div>
      </Sec>
      <Sec t="Notifications">
        <div style={{ ...card, overflow: "hidden" }}>
          {[["Daily reminder", "6:00 PM if a commodity is left", true], ["Payment alerts", "When money is sent to you", true], ["Team updates", "When the team sends a rate for you", false]].map(([t, x, on]) => <Row key={String(t)} link={false} icon={<Ic.clock size={19} />} t={String(t)} s={String(x)} right={<Switch on={Boolean(on)} />} />)}
        </div>
      </Sec>
      <Sec t="App">
        <div style={{ ...card, overflow: "hidden" }}>
          <Row link={false} icon={<Ic.globe size={19} />} t="Language" s="English or Urdu" right={<span style={{ width: 132, display: "flex" }}><Seg compact items={["English", "اردو"]} on={LIVE && document.querySelector("[data-lang=ur]") ? 1 : 0} /></span>} />
          <Row link={false} icon={<Ic.speaker size={19} />} t="Voice guidance" s="Reads each screen out loud" right={<Switch on={false} />} />
        </div>
      </Sec>
      <Sec t="Help">
        <div style={{ ...card, overflow: "hidden" }}>
          <a href={OPS_WHATSAPP} target="_blank" rel="noreferrer" aria-label="Help from the team (WhatsApp)" style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 14px", borderBottom: `1px solid ${C.line}`, textDecoration: "none", font: "inherit" }}>
            <span style={{ width: 42, height: 42, borderRadius: 12, background: "#E7F6EC", color: "#1E8E4E", display: "flex", alignItems: "center", justifyContent: "center", flex: "none" }}><Ic.whatsapp size={19} /></span>
            <span style={{ flex: 1, minWidth: 0 }}><span style={{ display: "block", fontSize: 15.5, fontWeight: 700, color: C.ink }}>Help from the team</span><span style={{ display: "block", fontSize: 13, color: C.muted }}>WhatsApp · they can send rates for you</span></span>
            <Ic.chev size={18} color={C.hint} />
          </a>
          <Row icon={<Ic.doc size={19} />} t="Terms & Conditions" s="5 short rules for sending rates" />
        </div>
      </Sec>
      {/* leaving: log out here; deactivating or deleting is done on the website */}
      <div style={{ padding: "18px 16px 0" }}>
        <button type="button" style={{ ...btn("ghost"), height: 50, color: C.red, borderColor: "#F3C8B5" }}>Log out</button>
        <p style={{ ...sub, fontSize: 12.5, textAlign: "center", margin: "8px 0 0" }}>Your records stay with Zarai Mandi.</p>
        <a href="https://zaraimandi.com" target="_blank" rel="noreferrer" aria-label="Deactivate or delete account (website)" style={{ display: "block", textAlign: "center", marginTop: 10, fontSize: 13, fontWeight: 600, color: C.muted, textDecoration: "underline", minHeight: 44, lineHeight: "44px" }}>Deactivate or delete account on zaraimandi.com</a>
      </div>
      <div style={{ height: 12 }} />
    </Screen>
  );
}

// ── Sub-pages ────────────────────────────────────────────────────────────────
function EditProfile() {
  const field = (l: string, v: string, ro = false) => (
    <div key={l} style={{ padding: "10px 14px", borderBottom: `1px solid ${C.line}` }}>
      <span style={{ display: "block", fontSize: 12.5, fontWeight: 700, color: C.muted }}>{l}</span>
      <span style={{ display: "block", fontSize: 16, fontWeight: 600, color: ro ? C.muted : C.ink }}>{v}</span>
    </div>
  );
  return (
    <Screen bg={C.bg} head={<Back t="Edit profile" s="Your details and photo" />} foot={<ActionBar><button type="button" style={{ ...btn(), height: 52 }}>Save changes</button></ActionBar>}>
      <Sec t="Photo" style={{ marginTop: 16 }}>
        <div style={{ ...card, padding: 14, display: "flex", alignItems: "center", gap: 14 }}>
          <span style={{ width: 64, height: 64, borderRadius: 999, background: C.tint, color: C.green, display: "flex", alignItems: "center", justifyContent: "center", font: `800 22px ${H}` }}>{REP.initials}</span>
          <span style={{ flex: 1 }}><span style={{ display: "block", fontSize: 15, fontWeight: 700, color: C.ink }}>Profile photo</span><span style={{ fontSize: 13, color: C.muted }}>Clear face photo</span></span>
          <button type="button" style={{ ...btn("soft"), width: 96, height: 38, fontSize: 13.5 }}><Ic.camera size={15} /> Change</button>
        </div>
      </Sec>
      <Sec t="Your details">
        <div style={{ ...card, overflow: "hidden" }}>{field("Full name", DATA.name)}{field("Phone number", WNUM)}{field("Wallet", WALLET)}{field("Wallet number", WNUM)}{field("Account title", REP.title)}</div>
      </Sec>
      <Sec t="Set by Zarai Mandi">
        <div style={{ ...card, overflow: "hidden", background: "#F8FBFA" }}>{field("Mandi", `${DATA.mandi}, ${DATA.province}`, true)}{field("Rep ID", REP_CODE, true)}</div>
        <p style={{ ...sub, fontSize: 12.5, marginTop: 8 }}>To change these, contact Zarai Mandi.</p>
      </Sec>
    </Screen>
  );
}
function Terms() {
  return (
    <Screen bg={C.bg} head={<Back t="Terms & Conditions" s="5 things to know" />}>
      <div style={{ padding: "16px 16px 18px", display: "flex", flexDirection: "column", gap: 10 }}>
        {DATA.terms.map((t) => (/deactivate|delete/i.test(t) ? "You can deactivate or delete your account any time on zaraimandi.com." : t)).map((t, i) => (
          <div key={i} className="p-rise" style={{ ...card, ...d(i), padding: 16, display: "flex", gap: 14 }}>
            <span style={{ width: 30, height: 30, flex: "none", borderRadius: 999, background: C.tint, color: C.green, display: "flex", alignItems: "center", justifyContent: "center", font: `800 13px ${H}` }}>{i + 1}</span>
            <p style={{ margin: 0, fontSize: 15, lineHeight: 1.55, color: C.ink }}>{t}</p>
          </div>
        ))}
      </div>
    </Screen>
  );
}
function AddCommodity() {
  const [mine, setMine] = useState<string[]>(MINE.map(([slug]) => slug).filter(Boolean));
  const [q, setQ] = useState("");
  const flip = (slug: string) => setMine((m) => (m.includes(slug) ? m.filter((x) => x !== slug) : [...m, slug]));
  const all = TILES.filter((t) => t.en.toLowerCase().includes(q.toLowerCase()));
  // the first 18; search reaches the rest (and says so)
  const list = all.slice(0, 18);
  const more = all.length - list.length;
  // the old tile list files oils, mills, cotton, sugarcane and sesame under Grains
  const family = (t: (typeof TILES)[number]) => (/^(cotton|sugarcane)$/.test(t.slug) ? "Crops" : t.slug === "till" ? "Oilseeds" : /oil/i.test(t.en) ? "Edible oils" : /\bmill\b/i.test(t.en) ? "Mills" : /^other/i.test(t.en) ? "Others" : GROUP_LABEL[t.group] ?? t.group);
  return (
    <Screen bg={C.bg} foot={<ActionBar><button type="button" style={{ ...btn(), height: 52 }}>Done · {mine.length} selected</button></ActionBar>} head={<>
      <Back t="My commodities" s="Pick what your mandi trades · they show on Today" />
      <div style={{ padding: "12px 16px", background: "#FFFFFF", borderBottom: `1px solid ${C.line}` }}>
        <label style={{ height: 44, borderRadius: 12, border: `1.5px solid ${C.line}`, background: C.bg, display: "flex", alignItems: "center", gap: 10, padding: "0 14px" }}><Ic.search size={18} color={C.muted} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search commodities" style={{ flex: 1, border: 0, outline: "none", background: "transparent", fontSize: 14.5, color: C.ink }} /></label>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 10 }}>
          {mine.map((x) => <span key={x} style={{ height: 32, padding: "0 10px 0 4px", borderRadius: 999, border: 0, background: C.tint, display: "flex", alignItems: "center", gap: 5, fontSize: 13, fontWeight: 700, color: C.green }}><Img slug={x} size={22} />{tile(x).en}</span>)}
        </div>
      </div>
    </>}>
      <div style={{ padding: "14px 16px 18px" }}>
        <div style={{ ...card, overflow: "hidden" }}>
          {list.map((t) => {
            const on = mine.includes(t.slug);
            return (
              <button key={t.slug} type="button" data-local data-unit="tick" onClick={() => flip(t.slug)} style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 14px", width: "100%", border: 0, borderBottom: `1px solid ${C.line}`, background: "#FFFFFF", font: "inherit", textAlign: "start" }}>
                <span style={{ width: 42, height: 42, borderRadius: 12, background: C.tint, display: "flex", alignItems: "center", justifyContent: "center" }}><Img slug={t.slug} size={28} /></span>
                <span style={{ flex: 1 }}><span style={{ display: "block", fontSize: 15.5, fontWeight: 700, color: C.ink }}>{t.en}</span><span style={{ fontSize: 13, color: C.muted }}>{family(t)}</span></span>
                <span style={{ width: 26, height: 26, borderRadius: 8, background: on ? C.green : "#FFFFFF", border: on ? 0 : "2px solid #C3D3D0", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center" }}>{on && <Ic.check size={15} sw={3} />}</span>
              </button>
            );
          })}
          {!list.length && <p style={{ ...sub, padding: 16, textAlign: "center" }}>No commodity called “{q}”.</p>}
          {more > 0 && <p style={{ ...sub, fontSize: 13, padding: "12px 14px", textAlign: "center" }}>{more} more · search to find them</p>}
        </div>
      </div>
    </Screen>
  );
}

// ── Onboarding (adds the CNIC step) ──────────────────────────────────────────
// ── Onboarding (adds the CNIC step) ──────────────────────────────────────────
function Ob({ step, children }: { step?: number; children: ReactNode }) {
  return (
    <Screen bg={C.bg}>
      <div style={{ padding: "22px 24px 18px", background: "#FFFFFF", borderBottom: `1px solid ${C.line}` }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <img src="/assets/brand/logo-horizontal.png" alt="Zarai Mandi" data-hires style={{ height: 38, width: "auto", display: "block" }} />
          <span style={{ flex: 1 }} />
          {step && <span style={{ fontSize: 13, fontWeight: 700, color: C.muted }}>Step {step} of 4</span>}
        </div>
        {step && <div style={{ display: "flex", gap: 6, marginTop: 16 }}>{[1, 2, 3, 4].map((i) => <span key={i} style={{ flex: 1, height: 5, borderRadius: 5, background: i <= step ? C.green : C.tint }} />)}</div>}
      </div>
      <div className="p-rise" style={{ margin: "18px 16px 0", ...card, borderRadius: 22, padding: "22px 20px" }}>{children}</div>
    </Screen>
  );
}

const Field = ({ l, v, ph, pre }: { l: string; v?: string; ph?: string; pre?: string }) => (
  <div style={{ marginTop: 14 }}>
    <p style={{ fontSize: 13, fontWeight: 700, color: C.muted, margin: "0 0 6px" }}>{l}</p>
    <div style={{ height: 52, borderRadius: 12, border: `1.5px solid ${C.line}`, display: "flex", alignItems: "center", gap: 10, padding: "0 14px", fontSize: 15.5 }}>
      {pre && <span style={{ fontWeight: 700, color: C.ink, paddingRight: 10, borderRight: `1px solid ${C.line}` }}>{pre}</span>}
      <span style={{ color: v ? C.ink : "#A9BAB4", fontWeight: v ? 600 : 400 }}>{v ?? ph}</span>
    </div>
  </div>
);
const Pick = ({ t, s, on, onPick }: { t: string; s: string; on?: boolean; onPick?: () => void }) => (
  <button type="button" data-local={onPick ? "" : undefined} onClick={onPick} style={{ ...card, width: "100%", padding: 16, marginTop: 12, display: "flex", alignItems: "center", gap: 12, textAlign: "start", font: "inherit", border: on ? `2px solid ${C.green}` : `1.5px solid ${C.line}` }}>
    <span style={{ flex: 1 }}><span style={{ display: "block", font: `700 17px ${H}`, color: C.ink }}>{t}</span><span style={{ fontSize: 13.5, color: C.muted }}>{s}</span></span>
    <span style={{ width: 22, height: 22, borderRadius: 999, border: `2px solid ${on ? C.green : "#C3D3D0"}`, display: "flex", alignItems: "center", justifyContent: "center" }}>{on && <span style={{ width: 10, height: 10, borderRadius: 999, background: C.green }} />}</span>
  </button>
);
// both cards keep their own language's name (data-unit: the app switches language on the tap and stays here)
function ObLang() {
  const [ur, setUr] = useState(() => LIVE && !!document.querySelector("[data-lang=ur]"));
  return <Ob><p style={title}>Choose language</p><p style={sub}>زبان منتخب کریں</p><div data-unit="lang"><Pick t="English" s="Use the app in English" on={!ur} onPick={() => setUr(false)} /><Pick t="اردو" s="ایپ اردو میں استعمال کریں" on={ur} onPick={() => setUr(true)} /></div><div style={{ marginTop: 20 }}><button type="button" data-to="obRole" style={btn()}>Continue</button></div></Ob>;
}
function ObRole() { const [role, setRole] = useState(1); return <Ob step={1}><div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 18 }}><span style={{ flex: 1, fontSize: 13.5, fontWeight: 700, color: C.muted }}>Language · زبان</span><Seg compact items={["English", "اردو"]} on={LIVE && document.querySelector("[data-lang=ur]") ? 1 : 0} /></div><p style={title}>Who are you?</p><p style={sub}>Pick Representative if you will send your mandi's daily rates.</p><div data-unit="choice"><Pick t="Customer" s="I want to see mandi rates" on={role === 0} onPick={() => setRole(0)} /><Pick t="Representative" s="I send my mandi's rates and get paid" on={role === 1} onPick={() => setRole(1)} /></div><div style={{ marginTop: 20 }}><button type="button" style={btn()}>Continue</button></div></Ob>; }
const ObReg = () => <Ob step={2}><p style={title}>Your WhatsApp number</p><p style={sub}>Use the WhatsApp number on this phone. We'll send a 6-digit code to it.</p><Field l="WhatsApp number" pre="+92" ph="3XX XXXXXXX" /><div style={{ marginTop: 18 }}><button type="button" style={btn()}><Ic.whatsapp size={18} /> Send code on WhatsApp</button></div><LoginLink q="Already a rep?" a="Log in" to="obLogin" /></Ob>;
const ObOtp = () => <Ob step={2}><p style={title}>Enter the code</p><p style={sub}>Sent on WhatsApp to +92 {WA} · <button type="button" data-to="obReg" style={{ border: 0, background: "none", padding: "0 4px", minHeight: 44, font: "inherit", fontWeight: 800, color: C.green }}>Change number</button></p><OtpBoxes digits="" /><div style={{ marginTop: 20 }}><button type="button" style={btn()}>Verify code</button></div><Resend /></Ob>;
const ObProfile = () => <Ob step={3}><p style={title}>About you</p><Field l="Full name" v={DATA.name} /><Field l="Mandi" ph="Select your mandi" /><p style={{ font: `800 15px ${H}`, color: C.ink, margin: "22px 0 2px" }}>Where should we pay you?</p><p style={{ ...sub, fontSize: 13, margin: 0 }}>The account name must match your CNIC.</p><div style={{ marginTop: 12 }}><p style={{ fontSize: 13, fontWeight: 700, color: C.muted, margin: "0 0 6px" }}>Wallet</p><div style={{ display: "flex" }}><Seg none items={["JazzCash", "Easypaisa", "NayaPay"]} /></div></div><Field l="Wallet number" pre="+92" ph="3XX XXXXXXX" /><Field l="Account title (name on the wallet)" ph={`e.g. ${DATA.name}`} /><div style={{ marginTop: 18 }}><button type="button" style={btn()}>Next: CNIC</button></div></Ob>;
const ObCnic = () => (
  <Ob step={4}>
    <p style={title}>Photo of your CNIC</p>
    <p style={sub}>Needed so we can pay you. Only the Zarai Mandi team can see it.</p>
    <div style={{ display: "flex", gap: 10, marginTop: 18 }}><CnicFrame side="Front" done /><CnicFrame side="Back" done={false} /></div>
    <p style={{ ...sub, fontSize: 12.5, marginTop: 10 }}>Good light · all four corners showing · no glare</p>
    <p style={{ margin: "10px 0 0", fontSize: 13, fontWeight: 700, color: C.amber }}>1 of 2 photos · take the back photo to finish</p>
    <div style={{ marginTop: 14 }}><button type="button" style={btn()}>Submit documents</button></div>
  </Ob>
);
const ObPending = () => (
  <Ob>
    <p style={title}>We're checking your details</p>
    <p style={sub}>Usually within 24–48 hours. We'll message you on WhatsApp.</p>
    <div style={{ ...card, padding: 16, marginTop: 18 }}>
      {[["Details received", "Today", C.green], ["CNIC check", "In progress", C.amber], ["Ready to send rates", "After approval", C.faint]].map(([t, s, c], i) => (
        <div key={t} style={{ display: "flex", gap: 12, alignItems: "center", paddingBottom: i < 2 ? 14 : 0 }}>
          <span style={{ width: 12, height: 12, borderRadius: 999, background: c }} />
          <span style={{ flex: 1 }}><span style={{ display: "block", fontSize: 15, fontWeight: 700, color: C.ink }}>{t}</span><span style={{ fontSize: 13, color: C.muted }}>{s}</span></span>
        </div>
      ))}
    </div>
    <p style={{ ...sub, fontSize: 13, marginTop: 14 }}>You can look around the app now. Sending rates opens once you're approved.</p>
    <div style={{ marginTop: 14 }}><button type="button" style={btn()}>Open the app</button></div>
  </Ob>
);

// ── Feedback layer: sheets, dialogs, toasts, notifications, empty & error states ──
const Scrim = () => <button type="button" aria-label="Close" style={{ position: "absolute", inset: 0, width: "100%", border: 0, padding: 0, background: "rgba(8,24,20,0.48)" }} />;
/** a screen with something on top; sheets and dialogs block the screen behind (no taps), toasts and push banners don't */
const Over = ({ base, children, live }: { base: ReactNode; children: ReactNode; live?: boolean }) => (
  <div style={{ position: "relative", width: 400, height: "100%", minHeight: LIVE ? 0 : 817, overflow: "hidden" }}><div data-nolinks={live ? undefined : ""} style={{ position: "absolute", inset: 0 }}>{base}</div>{children}</div>
);

/** first-time guide: one step at a time, big words, Next / Skip */
function Guide({ step }: { step: 1 | 2 | 3 }) {
  const steps: [string, string, ReactNode][] = [
    ["Tap a commodity", "Your commodities are on Today. Tap the one you want — the green button opens its form.", <Img key="m" slug="maize" size={30} />],
    ["Type today's rates", "For each item, type the Minimum and Maximum rate you saw in the mandi, and pick its rate type.", <span key="r" style={{ font: `800 15px ${H}`, color: C.green }}>Rs</span>],
    ["Press Submit rates", "That's it. No internet? Your rates are saved on the phone and send by themselves.", <SendMark key="s" state="sent" size={22} />],
  ];
  const [t, x, icon] = steps[step - 1];
  const top = step === 3; // the Submit button is at the bottom, so the card sits at the top
  return (
    <Over base={step === 1 ? <Today /> : <RateForm />}>
      <div style={{ position: "absolute", inset: 0, background: "rgba(8,24,20,0.45)" }} />
      <div className="p-rise" style={{ position: "absolute", left: 14, right: 14, [top ? "top" : "bottom"]: top ? 70 : 90, background: "#FFFFFF", borderRadius: 22, padding: 18, boxShadow: "0 24px 48px -20px rgba(0,0,0,0.6)" } as CSSProperties}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <span style={{ width: 52, height: 52, borderRadius: 16, background: C.tint, display: "flex", alignItems: "center", justifyContent: "center", flex: "none" }}>{icon}</span>
          <span style={{ flex: 1 }}>
            <span style={{ display: "block", fontSize: 13, fontWeight: 800, letterSpacing: 1, color: C.amber }}>STEP {step} OF 3</span>
            <span style={{ display: "block", font: `800 20px/1.2 ${H}`, color: C.ink }}>{t}</span>
          </span>
        </div>
        <p style={{ fontSize: 15.5, lineHeight: 1.5, color: C.ink, margin: "12px 0 0" }}>{x}</p>
        <div style={{ display: "flex", gap: 6, margin: "14px 0" }}>{[1, 2, 3].map((k) => <span key={k} style={{ flex: 1, height: 6, borderRadius: 6, background: k <= step ? C.green : C.line }} />)}</div>
        <div style={{ display: "flex", gap: 10 }}>
          {step < 3 && <button type="button" data-to="home" style={{ ...btn("ghost"), flex: 1, height: 52 }}>Skip</button>}
          <button type="button" data-to={step < 3 ? `guide${step + 1}` : "home"} style={{ ...btn(), flex: 2, height: 52 }}>{step < 3 ? "Next" : "Start sending rates"}</button>
        </div>
      </div>
    </Over>
  );
}

/** bottom sheet: handle, title, content, one clear action */
function Sheet({ t, s, children, action }: { t: string; s?: string; children: ReactNode; action: ReactNode }) {
  return (
    <>
      <Scrim />
      <div className="p-rise" style={{ position: "absolute", left: 0, right: 0, bottom: 0, background: "#FFFFFF", borderRadius: "26px 26px 0 0", padding: "10px 18px 18px", boxShadow: "0 -20px 40px -20px rgba(8,68,62,0.5)" }}>
        <span style={{ display: "block", width: 44, height: 5, borderRadius: 5, background: C.line, margin: "0 auto 14px" }} />
        <p style={{ font: `800 19px ${H}`, color: C.ink, margin: 0 }}>{t}</p>
        {s && <p style={{ ...sub, marginTop: 2 }}>{s}</p>}
        <div style={{ marginTop: 14 }}>{children}</div>
        <div style={{ marginTop: 16 }}>{action}</div>
      </div>
    </>
  );
}

/** centred dialog for decisions that need a pause */
function Dialog({ icon, tone = "green", t, s, yes, no }: { icon: ReactNode; tone?: "green" | "amber" | "red"; t: string; s: string; yes: string; no: string }) {
  const [bg, fg] = { green: [C.tint, C.green], amber: [C.amberTint, C.amber], red: [C.redTint, C.red] }[tone];
  return (
    <>
      <Scrim />
      <div className="p-pop" style={{ position: "absolute", left: 24, right: 24, top: "50%", transform: "translateY(-50%)", background: "#FFFFFF", borderRadius: 24, padding: "24px 20px 18px", textAlign: "center", boxShadow: "0 30px 60px -30px rgba(0,0,0,0.5)" }}>
        <span style={{ width: 60, height: 60, margin: "0 auto", borderRadius: 999, background: bg, color: fg, display: "flex", alignItems: "center", justifyContent: "center" }}>{icon}</span>
        <p style={{ font: `800 20px/1.25 ${H}`, color: C.ink, margin: "14px 0 0" }}>{t}</p>
        <p style={{ ...sub, marginTop: 8 }}>{s}</p>
        <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 18 }}>
          <button type="button" style={{ ...btn(), height: 50, background: tone === "red" ? C.red : C.green }}>{yes}</button>
          <button type="button" style={{ ...btn("ghost"), height: 48 }}>{no}</button>
        </div>
      </div>
    </>
  );
}

/** toast: short confirmation above the nav, disappears by itself */
function Toast({ t, s, tone = "green", icon }: { t: string; s?: string; tone?: "green" | "amber"; icon?: ReactNode }) {
  return (
    <div className="p-rise" style={{ position: "absolute", left: 16, right: 16, bottom: 92, borderRadius: 16, background: "#0F2A23", color: "#FFFFFF", padding: "12px 14px", display: "flex", alignItems: "center", gap: 12, boxShadow: "0 18px 34px -16px rgba(0,0,0,0.55)" }}>
      <span style={{ width: 32, height: 32, borderRadius: 999, background: tone === "green" ? C.green : C.amber, display: "flex", alignItems: "center", justifyContent: "center", flex: "none" }}>{icon ?? (tone === "green" ? <Ic.check size={17} sw={3} /> : <Ic.globe size={17} color="#FFFFFF" />)}</span>
      <span style={{ flex: 1 }}><span style={{ display: "block", fontSize: 14.5, fontWeight: 700 }}>{t}</span>{s && <span style={{ display: "block", fontSize: 12.5, color: "#BFE0DB" }}>{s}</span>}</span>
    </div>
  );
}

/** phone push notification, as it appears over the app */
function Push({ t, s, time }: { t: string; s: string; time: string }) {
  return (
    <button type="button" aria-label="Open reminder" className="p-rise" style={{ position: "absolute", left: 10, right: 10, top: 10, borderRadius: 20, background: "rgba(255,255,255,0.97)", border: `1px solid ${C.line}`, padding: 12, display: "flex", gap: 12, alignItems: "flex-start", textAlign: "start", font: "inherit", boxShadow: "0 20px 40px -18px rgba(0,0,0,0.45)" }}>
      <img src="/assets/brand/logo-circle.png" alt="" data-hires style={{ width: 38, height: 38, borderRadius: 10, objectFit: "cover", objectPosition: "top", flex: "none" }} />
      <span style={{ flex: 1 }}>
        <span style={{ display: "flex", justifyContent: "space-between", fontSize: 13, color: C.muted, fontWeight: 600 }}><span>ZARAI MANDI</span><span>{time}</span></span>
        <span style={{ display: "block", fontSize: 15, fontWeight: 800, color: C.ink, marginTop: 2 }}>{t}</span>
        <span style={{ display: "block", fontSize: 13.5, color: C.muted }}>{s}</span>
      </span>
    </button>
  );
}

const radio = (on: boolean) => <span style={{ width: 22, height: 22, borderRadius: 999, border: `2px solid ${on ? C.green : "#C3D3D0"}`, display: "flex", alignItems: "center", justifyContent: "center" }}>{on && <span style={{ width: 10, height: 10, borderRadius: 999, background: C.green }} />}</span>;

function RateTypes({ options = RATE_TYPES.slice(0, 5) }: { options?: string[] }) {
  const [v, set] = useState(0);
  return (
    <div data-unit="choice" style={{ ...card, overflow: "hidden" }}>
      {options.map((x, i) => (
        <button key={x} type="button" data-local onClick={() => set(i)} style={{ display: "flex", alignItems: "center", gap: 12, padding: "13px 14px", width: "100%", border: 0, borderBottom: `1px solid ${C.line}`, background: i === v ? "#F2F9F8" : "#FFFFFF", font: "inherit", textAlign: "start" }}>
          <span style={{ flex: 1, fontSize: 15.5, fontWeight: i === v ? 800 : 600, color: C.ink }}>{x}</span>
          {radio(i === v)}
        </button>
      ))}
    </div>
  );
}
const SheetRateType = () => {
  const first = (LIVE ? curForm() : FORM_BY_KEY["form-maize"])?.items[0];
  return (
    <Over base={<RateForm />}>
      <Sheet t="Rate type" s={`Which rate is this for ${first?.name ?? "this item"}? Each item has its own.`} action={<button type="button" style={{ ...btn(), height: 52 }}>Done</button>}>
        <RateTypes options={rateTypesOf(first)} />
      </Sheet>
    </Over>
  );
};

// only the stations Zarai Mandi assigned to this rep (from the admin dashboard); no searching through every station
const STATIONS: string[] = MY_MANDIS;
function SheetStation() {
  const [v, setV] = useState(() => Math.max(0, STATIONS.indexOf(CUR.station || DATA.city)));
  const set = (i: number) => { setV(i); if (LIVE) CUR.station = STATIONS[i]; };
  return (
    <Over base={<RateForm />}>
      <Sheet t="Station" s="Which of your stations are these rates from? Picked once for the whole form." action={<button type="button" style={{ ...btn(), height: 52 }}>Done</button>}>
        <div data-unit="choice" style={{ ...card, overflow: "hidden" }}>
          {STATIONS.map((st, i) => (
            <button key={st} type="button" data-local onClick={() => set(i)} style={{ display: "flex", alignItems: "center", gap: 12, padding: "12px 14px", minHeight: 56, width: "100%", border: 0, borderBottom: `1px solid ${C.line}`, background: i === v ? "#F2F9F8" : "#FFFFFF", font: "inherit", textAlign: "start" }}>
              <Ic.pin size={18} color={C.green} />
              <span style={{ flex: 1, fontSize: 15.5, fontWeight: i === v ? 700 : 600, color: C.ink }}>{st}</span>
              {radio(i === v)}
            </button>
          ))}
        </div>
        <p style={{ ...sub, fontSize: 13, margin: "10px 2px 0" }}>Stations are assigned by Zarai Mandi. Need another one? Request it from Profile › My stations.</p>
      </Sheet>
    </Over>
  );
}

const ModalSubmit = () => (
  <Over base={<RateForm />}>
    <Dialog icon={<SendMark state="sent" size={26} />} t={`Send ${LIVE ? curForm().name : "Maize"} rates?`} s={`${LIVE ? curFilled() : DRAFT_FILLED} of ${LIVE ? curForm().items.length : MAIZE_ITEMS} items filled. Empty items are skipped. Every rate needs its rate type.`} yes={`Send ${LIVE ? curFilled() : DRAFT_FILLED} ${(LIVE ? curFilled() : DRAFT_FILLED) === 1 ? "rate" : "rates"}`} no="Keep filling" />
  </Over>
);

const ModalDiscard = () => (
  <Over base={<RateForm />}>
    <Dialog icon={<Ic.doc size={26} />} tone="amber" t="Leave this form?" s={`Your ${LIVE ? curFilled() : DRAFT_FILLED} filled rates stay saved on this phone. Finish them later from Today.`} yes="Leave for now" no="Keep filling" />
  </Over>
);

const SheetDay = () => (
  <Over base={<Records start="sep" />}>
    <Sheet t="Sat 10 Oct" s="Every station paid · everything earned" action={<button type="button" style={{ ...btn("ghost"), height: 50 }}>Close</button>}>
      <div style={{ ...card, padding: "4px 14px" }}>
        {[...LINES.map((l) => [l.key, fmt(l.rate)]), ["Earned this day", fmt(DAY_MAX)]].map(([l, v], i) => (
          <div key={l} style={{ display: "flex", padding: "8px 0", borderBottom: i < LINES.length ? `1px dashed ${C.line}` : 0 }}>
            <span style={{ flex: 1, fontSize: 14.5, fontWeight: i === LINES.length ? 800 : 600, color: C.ink }}>{l}</span>
            <span style={{ font: `800 15px ${H}`, color: i === LINES.length ? C.green : C.ink }}>{v}</span>
          </div>
        ))}
      </div>
    </Sheet>
  </Over>
);

const SheetPayment = () => (
  <Over base={<Records start="sep" />}>
    <Sheet t="12 Sep – 11 Oct 2026" s={`Paid · ${WALLET} ${WNUM}`} action={<div style={{ display: "flex", flexDirection: "column", gap: 8 }}><button type="button" data-to="payslip" style={{ ...btn(), height: 52 }}><Ic.doc size={18} color="#FFFFFF" /> View full payslip</button><button type="button" style={{ ...btn("ghost"), height: 48 }}>Close</button></div>}>
      <div style={{ textAlign: "center", padding: "6px 0 14px" }}>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "4px 12px", borderRadius: 999, background: C.tint, color: C.green, fontSize: 12.5, fontWeight: 800 }}><Ic.check size={14} sw={3} /> PAID</span>
        <p style={{ font: `800 36px ${H}`, color: C.ink, margin: "6px 0 0" }}>{fmt(SEP_TOTAL)}</p>
      </div>
      <div style={{ ...card, padding: "4px 14px" }}>
        {LINES.map((l) => [l.key, `${paidOf("sep", l)} of ${WORK} days`, amountOf("sep", l)]).map(([l, x, v]) => (
          <div key={String(l)} style={{ display: "flex", alignItems: "center", padding: "9px 0", borderBottom: `1px dashed ${C.line}` }}>
            <span style={{ flex: 1, fontSize: 14.5, fontWeight: 600, color: C.ink }}>{l}</span>
            <span style={{ fontSize: 13.5, color: C.muted, width: 96, textAlign: "end" }}>{x}</span>
            <span style={{ font: `700 15px ${H}`, color: C.ink, width: 76, textAlign: "end" }}>{fmt(Number(v))}</span>
          </div>
        ))}
        <div style={{ display: "flex", padding: "10px 0" }}><span style={{ flex: 1, font: `800 15px ${H}`, color: C.ink }}>Total paid</span><span style={{ font: `800 16px ${H}`, color: C.green }}>{fmt(SEP_TOTAL)}</span></div>
      </div>
    </Sheet>
  </Over>
);

// a backend rep: the typed rates also go to the backend as today's report (lib/repLive.ts; sample reps stay local)
function sendToBackend() {
  const slot = slotOf(CUR.form), form = curForm(), vals = CUR.vals[slot] ?? [];
  sendLiveRates({
    station: CUR.station || STATIONS[0] || DATA.city,
    fertilizer: /fertili|input-rates/i.test(CUR.form + " " + form.name),
    product: form.name,
    // the rate type shown on each item: the one the rep picked, else the item's usual one (shown as chosen)
    items: form.items.map((it, i) => ({ name: it.name, min: vals[i]?.[0] ?? "", max: vals[i]?.[1] ?? "", rateType: CUR.rt[slot + "/" + it.name] ?? rateTypesOf(it)[0] })),
  }).catch((e) => console.warn("send rates:", e));
}
const ToastSaved = () => { if (LIVE && !CUR.sent[slotOf(CUR.form)]) { CUR.sent[slotOf(CUR.form)] = nowHM(); sendToBackend(); } return <Over live base={<Today after="saved" />}><Toast t={`${LIVE ? curForm().name : "Maize"} rates saved`} s={LIVE ? "Sent to Zarai Mandi · buyers see them once approved" : "They send by themselves when you're online"} tone="amber" icon={<svg width="16" height="16" viewBox="0 0 24 24"><path d="M3.5 3.5 21 12 3.5 20.5 7 12z" fill="none" stroke="#FFFFFF" strokeWidth="2.4" strokeLinejoin="round" /></svg>} /></Over>; };
const ToastSent = () => <Over live base={<Today after="sent" />}><Toast t={`${LIVE ? curForm().name : "Maize"} rates sent`} s={LIVE ? "Waiting for approval · counts for today's pay" : "Counts for today's pay"} /></Over>;
const ToastUrdu = () => <Over live base={<Today />}><Toast t="اردو ورژن جلد آ رہا ہے" s="The Urdu version is coming soon" tone="amber" /></Over>;
const ToastOnline = () => <Over live base={<Today after="online" />}><Toast t="Back online · Rice sent" s="Waiting rates go through by themselves" /></Over>;
const ToastVideo = () => <Over live base={<Videos />}><div style={{ position: "absolute", left: 0, right: 0, bottom: 0, top: 0, pointerEvents: "none" }}><div style={{ position: "absolute", left: 0, right: 0, bottom: 20 }}><div style={{ position: "relative", height: 120 }}><Toast t="Video uploaded" s="Thanks · today's mandi video is in" /></div></div></div></Over>;
const PushReminder = () => <Over live base={<Today />}><Push t={`${(TODAY_LIST.find((x) => x.state === "todo") ?? TODAY_LIST[0]).name} not sent yet`} s={`Buyers check today's ${(TODAY_LIST.find((x) => x.state === "todo") ?? TODAY_LIST[0]).name} rates · send before 8 PM.`} time="6:00 PM" /></Over>;

function Notifications() {
  const items: [string, string, string, ReactNode, string][] = [
    ["Payment sent", `${fmt(SEP_TOTAL)} for 12 Sep – 11 Oct · tap for your payslip`, "Oct", <Ic.wallet key="w" size={19} />, "green"],
    ...(TODAY_LIST.some((x) => x.state === "todo") ? [["Today's rates not sent yet", TODAY_LIST.some((x) => x.state === "sent") ? `${TODAY_LIST.filter((x) => x.state === "todo").length} still to send · send before 8 PM` : "None sent yet · send before 8 PM", "Today", <Ic.clock key="c" size={19} />, "amber"] as [string, string, string, ReactNode, string]] : []),
  ];
  // a backend rep: their real notifications first (approvals, sent-back reports, announcements from the admin)
  const ago = (iso: string) => { const m = Math.round((Date.now() - Date.parse(iso)) / 60000); return m < 60 ? `${Math.max(1, m)} min` : m < 1440 ? `${Math.round(m / 60)} h` : new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" }); };
  const live: [string, string, string, ReactNode, string][] = liveNotes().slice(0, 20).map((n) => [
    n.title, n.body ?? "", ago(n.created_at),
    n.kind === "payment" ? <Ic.wallet key={n.id} size={19} /> : n.kind === "review" ? (/fix|not /i.test(n.title) ? <Ic.x key={n.id} size={19} /> : <Ic.check key={n.id} size={19} />) : <Ic.doc key={n.id} size={19} />,
    /fix|not |hold/i.test(n.title) ? "amber" : n.kind === "info" ? "blue" : "green",
  ]);
  if (live.length) items.splice(0, items.length, ...live, ...items.filter((x) => x[0] !== "Payment sent")); // no sample payslip for a real rep
  const fresh = live.length ? liveNotes().filter((n) => !n.read_at).length : 2;
  return (
    <Screen bg={C.bg} head={<Back t="Notifications" s={fresh ? `${fresh} new` : "All read"} />}>
      <div style={{ padding: "16px 16px 18px" }}>
        <div style={{ ...card, overflow: "hidden" }}>
          {items.map(([t, s, when, icon, tone], i) => (
            <button key={`${t}-${i}`} type="button" data-to={t === "Payment sent" ? "payslip" : undefined} style={{ display: "flex", alignItems: "flex-start", gap: 12, padding: "13px 14px", width: "100%", border: 0, borderBottom: `1px solid ${C.line}`, background: i < fresh ? "#F2F9F8" : "#FFFFFF", font: "inherit", textAlign: "start" }}>
              <span style={{ width: 40, height: 40, borderRadius: 12, flex: "none", background: tone === "blue" ? C.blueTint : tone === "amber" ? C.amberTint : C.tint, color: tone === "blue" ? C.blue : tone === "amber" ? C.amber : C.green, display: "flex", alignItems: "center", justifyContent: "center" }}>{icon}</span>
              <span style={{ flex: 1 }}><span style={{ display: "block", fontSize: 15, fontWeight: 800, color: C.ink }}>{t}</span><span style={{ display: "block", fontSize: 13, color: C.muted }}>{s}</span></span>
              <span style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 6 }}><span style={{ fontSize: 13, color: C.faint }}>{when}</span>{i < fresh && <span style={{ width: 8, height: 8, borderRadius: 999, background: C.green }} />}</span>
            </button>
          ))}
        </div>
      </div>
    </Screen>
  );
}

function VideosFailed() {
  return (
    <Screen bg={C.bg} head={<Back t="Upload video" s="+Rs 50 a station · on days you send rates" />} foot={<ActionBar><button type="button" style={{ ...btn(), height: 52 }}>Try again</button></ActionBar>}>
      <div style={{ padding: "16px 16px 0" }}>
        <div style={{ ...card, padding: 22, textAlign: "center", border: "1.5px solid #F3C8B5" }}>
          <span style={{ width: 60, height: 60, margin: "0 auto", borderRadius: 999, background: C.redTint, color: C.red, display: "flex", alignItems: "center", justifyContent: "center" }}><Ic.video size={26} /></span>
          <p style={{ font: `800 20px ${H}`, color: C.ink, margin: "14px 0 0" }}>Upload stopped at 64%</p>
          <p style={{ ...sub, marginTop: 6 }}>The internet dropped for too long. Your video is still on this phone — nothing is lost.</p>
        </div>
        <div style={{ ...card, padding: 14, marginTop: 12, display: "flex", gap: 10, alignItems: "center" }}>
          <Ic.clock size={18} color={C.amber} />
          <span style={{ fontSize: 13.5, color: C.ink, fontWeight: 600 }}>Upload before midnight so it counts for today.</span>
        </div>
        <p style={{ ...h2, marginTop: 24, marginBottom: 10 }}>Saved on this phone</p>
        <div style={{ ...card, padding: 10, display: "flex", gap: 12, alignItems: "center" }}>
          <span style={{ width: 96, height: 64, borderRadius: 12, position: "relative", overflow: "hidden", background: "#0B3A31", flex: "none" }}><span style={{ position: "absolute", inset: 0, background: `url(${PHOTO}) center/cover`, opacity: 0.55 }} /><span style={{ position: "absolute", left: "50%", top: "50%", transform: "translate(-50%,-50%)", width: 28, height: 28, borderRadius: 999, background: "rgba(255,255,255,0.92)", color: C.green, display: "flex", alignItems: "center", justifyContent: "center" }}><Ic.play size={13} fill={C.green} /></span></span>
          <span style={{ flex: 1 }}><span style={{ display: "block", fontSize: 15, fontWeight: 700, color: C.ink }}>Today · 0:42</span><span style={{ fontSize: 13, color: C.muted }}>Recorded 03:13 PM · 18 MB</span></span>
        </div>
      </div>
    </Screen>
  );
}

function EmptyRecords() {
  return (
    <Screen bg={C.bg} foot={<Nav active="Records" />} head={<PageHead t="Records & pay" s="What you've earned, the days you worked, and money paid to you" />}>
      <div style={{ padding: "60px 28px 0", textAlign: "center" }}>
        <span style={{ width: 84, height: 84, margin: "0 auto", borderRadius: 26, background: C.tint, color: C.green, display: "flex", alignItems: "center", justifyContent: "center" }}><Ic.doc size={38} /></span>
        <p style={{ font: `800 21px ${H}`, color: C.ink, margin: "18px 0 0" }}>No records yet</p>
        <p style={{ ...sub, marginTop: 8 }}>When you send your first rates, every day shows on a calendar here — what you sent, when, and what you earned.</p>
        <div style={{ marginTop: 22 }}><button type="button" data-to="forms" style={{ ...btn(), height: 52 }}>Send today's rates</button></div>
      </div>
    </Screen>
  );
}

function CnicRetake() {
  return (
    <Screen bg={C.bg} head={<Back t="My documents" s="One photo needs retaking" />} foot={<ActionBar><button type="button" style={{ ...btn(), height: 52 }}><Ic.camera size={18} /> Retake back photo</button></ActionBar>}>
      <div style={{ padding: "16px 16px 0" }}>
        <div style={{ ...card, padding: 14, display: "flex", gap: 10, alignItems: "flex-start", background: C.redTint, border: "1px solid #F3C8B5" }}>
          <Ic.camera size={20} color={C.red} />
          <span><span style={{ display: "block", fontSize: 15, fontWeight: 800, color: C.red }}>Back photo is blurry</span><span style={{ fontSize: 13.5, color: "#7A2E12" }}>We couldn't read the address. Take it again in good light.</span></span>
        </div>
        <div style={{ display: "flex", gap: 10, marginTop: 14 }}><CnicFrame side="Front" done /><CnicFrame side="Back" done={false} /></div>
        <div style={{ ...card, padding: "4px 14px", marginTop: 14 }}>
          {["Lay the card flat on a dark surface", "All four corners inside the frame", "No glare or shadow on the text"].map((t, i) => (
            <div key={t} style={{ display: "flex", gap: 10, alignItems: "center", padding: "10px 0", borderBottom: i < 2 ? `1px solid ${C.line}` : 0 }}><Ic.check size={16} color={C.green} sw={2.6} /><span style={{ fontSize: 14, color: C.ink, fontWeight: 600 }}>{t}</span></div>
          ))}
        </div>
      </div>
    </Screen>
  );
}

// ── Camera & gallery (what "Record new", "From gallery" and "Take photo" open) ──
function Camera() {
  return (
    <div style={{ width: 400, height: 817, position: "relative", overflow: "hidden", background: "#050C0A" }}>
      <div style={{ position: "absolute", inset: 0, background: `url(${PHOTO}) 55% 60% / cover`, opacity: 0.85 }} />
      <div style={{ position: "absolute", left: 0, right: 0, top: 0, padding: "18px 16px", display: "flex", alignItems: "center", justifyContent: "space-between", background: "linear-gradient(180deg, rgba(0,0,0,0.55), transparent)" }}>
        <button type="button" aria-label="Close camera" style={{ width: 40, height: 40, borderRadius: 999, border: 0, background: "rgba(0,0,0,0.4)", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center" }}><Ic.x size={20} /></button>
        <span style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 12px", borderRadius: 999, background: "rgba(194,65,12,0.9)", color: "#fff", fontSize: 14, fontWeight: 800 }}><span className="p-ring" style={{ width: 9, height: 9, borderRadius: 999, background: "#fff" }} />REC 0:12</span>
        <span style={{ width: 40 }} />
      </div>
      <div style={{ position: "absolute", left: 16, right: 16, bottom: 150, padding: "10px 14px", borderRadius: 14, background: "rgba(0,0,0,0.45)", color: "#fff", fontSize: 13.5, fontWeight: 600, textAlign: "center" }}><span style={{ display: "block" }}>Show the mandi, the crowd and today's stock</span><span style={{ display: "block", fontSize: 12.5, color: "#DCEFEC", marginTop: 2 }}>Keep it 20–60 seconds</span></div>
      <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, padding: "24px 0 40px", display: "flex", justifyContent: "center", background: "linear-gradient(0deg, rgba(0,0,0,0.6), transparent)" }}>
        <button type="button" aria-label="Stop recording" style={{ width: 78, height: 78, borderRadius: 999, border: "5px solid #fff", background: "transparent", display: "flex", alignItems: "center", justifyContent: "center" }}><span style={{ width: 30, height: 30, borderRadius: 8, background: "#E5484D" }} /></button>
      </div>
    </div>
  );
}
function CameraDoc() {
  return (
    <div style={{ width: 400, height: 817, position: "relative", overflow: "hidden", background: "#0B1412" }}>
      <div style={{ position: "absolute", left: 0, right: 0, top: 0, padding: "18px 16px", display: "flex", alignItems: "center", gap: 12, color: "#fff" }}>
        <button type="button" aria-label="Close camera" style={{ width: 40, height: 40, borderRadius: 999, border: 0, background: "rgba(255,255,255,0.12)", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center" }}><Ic.x size={20} /></button>
        <span style={{ font: `800 17px ${H}` }}>CNIC · back side</span>
      </div>
      <div style={{ position: "absolute", left: 28, right: 28, top: 230, height: 220, borderRadius: 18, border: "3px solid #FECD85", boxShadow: "0 0 0 2000px rgba(0,0,0,0.55)" }}>
        <div style={{ position: "absolute", inset: 14, borderRadius: 10, background: "linear-gradient(135deg, #D8ECE8, #BCDDD7)", opacity: 0.55 }} />
      </div>
      <p style={{ position: "absolute", left: 24, right: 24, top: 470, color: "#fff", textAlign: "center", fontSize: 14.5, fontWeight: 600, margin: 0 }}>Fit the card inside the frame · good light · no glare</p>
      <div style={{ position: "absolute", left: 0, right: 0, bottom: 44, display: "flex", justifyContent: "center" }}>
        <button type="button" aria-label="Take photo" style={{ width: 78, height: 78, borderRadius: 999, border: "5px solid #fff", background: "rgba(255,255,255,0.2)", display: "flex", alignItems: "center", justifyContent: "center" }}><span style={{ width: 58, height: 58, borderRadius: 999, background: "#fff" }} /></button>
      </div>
    </div>
  );
}
const SheetGallery = () => (
  <Over base={<Videos />}>
    <Sheet t="Choose a video" s="From this phone · last 7 days" action={<button type="button" style={{ ...btn(), height: 52 }}>Use this video</button>}>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
        {["0:42 · Today", "1:05 · Today", "0:31 · Yesterday", "0:48 · 20 Oct", "0:22 · 19 Oct", "0:55 · 17 Oct"].map((x, i) => (
          <span key={x} style={{ height: 96, borderRadius: 12, position: "relative", overflow: "hidden", background: "#0B3A31", outline: i === 0 ? `3px solid ${C.green}` : "none", outlineOffset: -3 }}>
            <span style={{ position: "absolute", inset: 0, background: `url(${PHOTO}) ${20 + i * 12}% 60% / cover`, opacity: 0.6 }} />
            <span style={{ position: "absolute", left: 6, bottom: 6, fontSize: 12.5, fontWeight: 700, color: "#fff" }}>{x}</span>
            {i === 0 && <span style={{ position: "absolute", right: 6, top: 6, width: 22, height: 22, borderRadius: 999, background: C.green, color: "#fff", display: "flex", alignItems: "center", justifyContent: "center" }}><Ic.check size={13} sw={3} /></span>}
          </span>
        ))}
      </div>
    </Sheet>
  </Over>
);

// ── What was sent: read-only, with who sent it and why (Ops) ─────────────────
const SENT = [["4,050", "4,100"], ["2,900", "3,000"], ["2,750", "2,850"]];
// rates the rep sent today, item by item, exactly as they reached us (from the submissions sheet)
function SheetSent({ row }: { row: TodayRow }) {
  const subs = row.subs ?? [];
  const chips = (x: Sub) => [
    x.arrivals != null && `Arrivals: ${money(x.arrivals)} bags`, x.color, x.newOld, x.specs, x.quality, x.variety,
    x.moisture != null && `Moisture: ${x.moisture}%`, x.origin && norm(x.origin) !== norm(x.station) && `From ${x.origin}`,
  ].filter(Boolean) as string[];
  return (
    <Screen bg={C.bg} head={<Back t={`${row.name} rates`} s={`Sent by you · Today ${row.time}`} right={<span style={{ width: 44, height: 44, borderRadius: 13, background: C.tint, display: "flex", alignItems: "center", justifyContent: "center" }}><RowIcon x={row} size={34} /></span>} />}
      foot={<ActionBar note="You can correct these until midnight. Zarai Mandi sees every change."><button type="button" data-to={row.form} onClick={LIVE ? () => { CUR.station = row.station; } : undefined} style={{ ...btn("ghost"), height: 52 }}><Ic.edit size={17} /> Correct rates</button></ActionBar>}>
      <div style={{ padding: "14px 16px 18px", display: "flex", flexDirection: "column", gap: 10 }}>
        <div className="p-rise" style={{ ...card, padding: 14, display: "flex", gap: 12, alignItems: "center", background: C.tint, border: 0 }}>
          <span style={{ width: 42, height: 42, borderRadius: 999, background: "#FFFFFF", display: "flex", alignItems: "center", justifyContent: "center", flex: "none" }}><SendMark state="sent" size={20} /></span>
          <span style={{ flex: 1 }}>
            <span style={{ display: "block", font: `800 15.5px ${H}`, color: C.green }}>Sent</span>
            <span style={{ display: "block", fontSize: 13, color: C.ink }}>{`Today at ${row.time} · counts for today`}</span>
          </span>
        </div>
        <div style={{ ...card, padding: "10px 14px", display: "flex", alignItems: "center", gap: 12 }}>
          <Ic.pin size={18} color={C.green} />
          <span style={{ flex: 1, fontSize: 13, color: C.muted, fontWeight: 600 }}>Station</span>
          <span style={{ fontSize: 15, fontWeight: 800, color: C.ink }}>{row.station}</span>
        </div>
        {subs.map((x, i) => (
          <div key={i} className="p-rise" style={{ ...card, ...d(Math.min(i + 1, 6)), padding: 14 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <span style={{ width: 26, height: 26, borderRadius: 999, background: C.green, color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", flex: "none" }}><Ic.check size={14} sw={3} /></span>
              <span style={{ flex: 1, minWidth: 0, fontSize: 15.5, fontWeight: 700, color: C.ink }}>{x.item ?? x.product}</span>
              {x.priceType && <span style={{ fontSize: 12.5, color: C.faint }}>{x.priceType}</span>}
            </div>
            <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginTop: 10 }}>
              <span style={{ font: `800 22px ${H}`, color: C.ink }}>Rs {rangeOf(x)}</span>
              {x.unit != null && <span style={{ fontSize: 12.5, color: C.faint }}>{`per ${x.unit} kg`}</span>}
              <span style={{ flex: 1 }} />
              {x.time && <span style={{ fontSize: 12.5, color: C.faint }}>{x.time}</span>}
            </div>
            {chips(x).length > 0 && <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 10 }}>{chips(x).map((c) => <span key={c} style={{ padding: "4px 10px", borderRadius: 999, background: C.bg, fontSize: 12.5, fontWeight: 700, color: C.muted }}>{c}</span>)}</div>}
          </div>
        ))}
      </div>
    </Screen>
  );
}
function SentView({ ops, waiting }: { ops?: boolean; waiting?: boolean }) {
  // what the rep really sent today (the submissions sheet): the row they tapped, or (exported screen) the first sent one
  const sheetRow = (LIVE && CUR.view ? TODAY_LIST.find((r) => `sheet|${r.name}|${r.station}` === CUR.view) : undefined) ?? (!ops && !waiting ? TODAY_LIST.find((r) => r.state === "sent") : undefined);
  if (sheetRow?.subs?.length) return <SheetSent row={sheetRow} />;
  // live: the rates this rep saved for the row they tapped (the sample otherwise)
  const mine = LIVE && CUR.view && CUR.vals[CUR.view] ? CUR.view : "";
  const prod = FORM_BY_KEY[mine ? formOf(mine) : ops ? "form-fertilizer" : waiting ? "form-rice" : "form-wheat"] ?? FORM_BY_KEY["form-wheat"];
  const typed = mine ? prod.items.map((it, i) => ({ it, v: CUR.vals[mine][i] })).filter(({ v }) => v && (v[0] || v[1])).map(({ it, v }) => ({ it, v: [v[0] || v[1], v[1] || v[0]] as [string, string] })) : [];
  const items = mine ? typed.map(({ it }) => it) : prod.items.slice(0, 3);
  const comma = (x: string) => x.replace(/,/g, "").replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const rangeOf = (i: number) => (mine ? typed[i].v.map(comma) : SENT[i]);
  const typeOf = (it: SpecItem) => (mine ? CUR.rt[mine + "/" + it.name] ?? rateTypesOf(it)[0] : rateTypesOf(it)[0]);
  const time = mine ? CUR.sent[mine] ?? nowHM() : "";
  const chips = (it: SpecItem) => expand(it.fields).filter((f) => !SKIP.test(f.label) && f.kind !== "note" && !isMin(f.label) && !isMax(f.label)).slice(0, 4).map((f) => { const o = f.options?.find((x) => !/^(blank|none|-)$/i.test(x)); return o ? `${f.label.replace(/\s*Options?$/i, "")}: ${o}` : pair(f.label) ? pair(f.label)![0] : null; }).filter(Boolean) as string[];
  return (
    <Screen bg={C.bg} head={<Back t={`${prod.name} rates`} s={mine ? `Saved on this phone · Today ${time}` : ops ? "Sent by the team for you · Today 11:20" : waiting ? "Saved on this phone · Today 12:05" : "Sent by you · Today 09:12"} right={<span style={{ width: 44, height: 44, borderRadius: 13, background: C.tint, display: "flex", alignItems: "center", justifyContent: "center" }}><ProductIcon name={prod.name} vertical={prod.family} size={34} /></span>} />}
      foot={<ActionBar note="You can correct these until midnight. Zarai Mandi sees every change."><button type="button" data-to={mine ? formOf(mine) : ops ? "form-fertilizer" : waiting ? "form-rice" : "form-wheat"} onClick={mine ? () => { CUR.station = stationOf(mine); } : undefined} style={{ ...btn("ghost"), height: 52 }}><Ic.edit size={17} /> Correct rates</button></ActionBar>}>
      <div style={{ padding: "14px 16px 18px", display: "flex", flexDirection: "column", gap: 10 }}>
        <div className="p-rise" style={{ ...card, padding: 14, display: "flex", gap: 12, alignItems: "center", background: ops ? C.blueTint : waiting ? C.amberTint : C.tint, border: 0 }}>
          <span style={{ width: 42, height: 42, borderRadius: 999, background: "#FFFFFF", display: "flex", alignItems: "center", justifyContent: "center", flex: "none" }}><SendMark state={ops ? "ops" : waiting ? "waiting" : "sent"} size={20} /></span>
          <span style={{ flex: 1 }}>
            <span style={{ display: "block", font: `800 15.5px ${H}`, color: ops ? C.blue : waiting ? C.amber : C.green }}>{ops ? "Sent by the team · Bilal" : waiting ? "Waiting" : "Sent"}</span>
            <span style={{ display: "block", fontSize: 13, color: C.ink }}>{mine ? (navigator.onLine ? "Sends by itself, no need to open the app" : "No internet now · sends by itself, no need to open the app") : ops ? "You called at 11:15 · No internet at the mandi" : waiting ? "No internet now · sends by itself, no need to open the app" : "Today at 09:12 · counts for today"}</span>
          </span>
        </div>
        <div style={{ ...card, padding: "10px 14px", display: "flex", alignItems: "center", gap: 12 }}>
          <Ic.pin size={18} color={C.green} />
          <span style={{ flex: 1, fontSize: 13, color: C.muted, fontWeight: 600 }}>Station</span>
          <span style={{ fontSize: 15, fontWeight: 800, color: C.ink }}>{mine ? stationOf(mine) : DATA.city}</span>
        </div>
        {items.map((it, i) => (
          <div key={it.name} className="p-rise" style={{ ...card, ...d(i + 1), padding: 14 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <span style={{ width: 26, height: 26, borderRadius: 999, background: C.green, color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", flex: "none" }}><Ic.check size={14} sw={3} /></span>
              <span style={{ flex: 1, fontSize: 15.5, fontWeight: 700, color: C.ink }}>{it.name}</span>
              <span style={{ fontSize: 12.5, color: C.faint }}>{typeOf(it)}</span>
            </div>
            <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginTop: 10 }}>
              <span style={{ font: `800 22px ${H}`, color: C.ink }}>Rs {rangeOf(i)[0]} – {rangeOf(i)[1]}</span>
              {unitOf(it) && <span style={{ fontSize: 12.5, color: C.faint }}>per {unitOf(it).toLowerCase()}</span>}
            </div>
            {!mine && chips(it).length > 0 && <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 10 }}>{chips(it).map((c) => <span key={c} style={{ padding: "4px 10px", borderRadius: 999, background: C.bg, fontSize: 12.5, fontWeight: 700, color: C.muted }}>{c}</span>)}</div>}
          </div>
        ))}
        {prod.items.length > items.length && <p style={{ ...sub, fontSize: 13, textAlign: "center" }}>{prod.items.length - items.length} more items were left empty</p>}
      </div>
    </Screen>
  );
}

// ── Returning rep: log in with the WhatsApp number, code, wrong code ──────────
const LoginLink = ({ q, a, to }: { q: string; a: string; to: string }) => (
  <p style={{ ...sub, textAlign: "center", marginTop: 16 }}>{q} <button type="button" data-to={to} style={{ border: 0, background: "none", padding: "0 4px", minHeight: 44, font: "inherit", fontWeight: 800, color: C.green }}>{a}</button></p>
);
const Resend = ({ ready }: { ready?: boolean }) => (
  <p style={{ ...sub, textAlign: "center", marginTop: 14 }}>Didn't get it? {ready ? <button type="button" data-local style={{ border: 0, background: "none", padding: "0 4px", minHeight: 44, font: "inherit", fontWeight: 800, color: C.green }}>Resend code</button> : <b style={{ color: C.ink }}>Resend in 0:42</b>}</p>
);
const OtpBoxes = ({ digits, bad }: { digits: string; bad?: boolean }) => (
  <div style={{ display: "flex", gap: 8, marginTop: 20 }}>{[0, 1, 2, 3, 4, 5].map((i) => <span key={i} style={{ flex: 1, height: 56, borderRadius: 12, border: `2px solid ${bad ? C.red : i === digits.length ? C.green : C.line}`, background: bad ? "#FFF7F4" : "#FFFFFF", display: "flex", alignItems: "center", justifyContent: "center", font: `800 22px ${H}`, color: bad ? C.red : C.ink }}>{digits[i] ?? ""}</span>)}</div>
);
function ObLogin() {
  const [num, setNum] = useState(WA);
  const who = repByPhone(num);
  const go = (code: string) => { try { sessionStorage.setItem("zm-login", code); } catch { /* the code screen falls back to the typed number */ } };
  return (
    <Ob>
      <p style={title}>Welcome back</p>
      <p style={sub}>Log in with the WhatsApp number you registered with.</p>
      <label style={{ display: "block", marginTop: 18 }}>
        <span style={{ display: "block", fontSize: 13, fontWeight: 700, color: C.ink, marginBottom: 6 }}>WhatsApp number</span>
        <span style={{ height: 54, borderRadius: 14, border: `1.5px solid ${who ? C.green : C.line}`, background: "#FFFFFF", display: "flex", alignItems: "center", gap: 10, padding: "0 14px" }}>
          <span style={{ font: `700 15px ${H}`, color: C.muted }}>+92</span>
          <input dir="ltr" inputMode="tel" value={num} onChange={(e) => setNum(e.target.value)} placeholder="3XX XXXXXXX" style={{ flex: 1, minWidth: 0, border: 0, outline: 0, background: "none", font: `600 16px ${H}`, color: C.ink }} />
        </span>
      </label>
      <p style={{ ...sub, fontSize: 13, marginTop: 6, color: who ? C.green : C.muted }}>{who ? `${who.name} · Rep code ${who.code}` : "Use the number Zarai Mandi has for you."}</p>
      <div style={{ marginTop: 14 }}><button type="button" data-to="obLoginOtp" disabled={!who} onClick={() => who && go(who.code)} style={{ ...btn(), opacity: who ? 1 : 0.5 }}><Ic.whatsapp size={18} /> Send code on WhatsApp</button></div>
      {LIVE && (
        <div style={{ marginTop: 22 }}>
          <p style={{ fontSize: 13, fontWeight: 800, color: C.muted, margin: "0 0 8px" }}>Test accounts · from the payment sheet</p>
          <div style={{ ...card, overflow: "hidden" }}>
            {REPS.map((r) => (
              <button key={r.code} type="button" data-local onClick={() => setNum(r.phone.replace(/^0/, ""))} style={{ display: "flex", alignItems: "center", gap: 12, width: "100%", padding: "10px 14px", border: 0, borderBottom: `1px solid ${C.line}`, background: r.code === who?.code ? C.tint : "#FFFFFF", font: "inherit", textAlign: "start" }}>
                <span style={{ width: 36, height: 36, borderRadius: 999, background: C.tint, color: C.green, display: "flex", alignItems: "center", justifyContent: "center", font: `800 12.5px ${H}`, flex: "none" }}>{r.initials}</span>
                <span style={{ flex: 1, minWidth: 0 }}><span style={{ display: "block", fontSize: 14.5, fontWeight: 700, color: C.ink }}>{r.name}</span><span style={{ display: "block", fontSize: 12.5, color: C.muted }}>{`${[...new Set(r.lines.map((l) => l.station))].join(", ")} · ${[...new Set(r.lines.map((l) => l.cat))].join(", ")}`}</span></span>
                <span style={{ font: `700 13px ${H}`, color: C.faint }}>{r.code}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      <LoginLink q="New rep?" a="Register" to="obRole" />
    </Ob>
  );
}
// the rep whose number was entered on the login screen
const loginRep = () => { let c: string | null = null; try { c = sessionStorage.getItem("zm-login"); } catch { /* none */ } return REPS.find((r) => r.code === c) ?? REP; };
const ObLoginOtp = () => <Ob><p style={title}>Enter the code</p><p style={sub}>Sent on WhatsApp to +92 {loginRep().phone.replace(/^0/, "")} · <button type="button" data-to="obLogin" style={{ border: 0, background: "none", padding: "0 4px", minHeight: 44, font: "inherit", fontWeight: 800, color: C.green }}>Change number</button></p><OtpBoxes digits="4821" /><div style={{ marginTop: 20 }}><button type="button" data-to="home" onClick={() => LIVE && logInAs(loginRep().code)} style={btn()}>Verify and log in</button></div><Resend /></Ob>;
const ObOtpWrong = () => <Ob><p style={title}>Enter the code</p><p style={sub}>Sent on WhatsApp to +92 {WA}</p><OtpBoxes digits="482107" bad /><p style={{ display: "flex", alignItems: "center", gap: 6, margin: "10px 0 0", fontSize: 13.5, fontWeight: 700, color: C.red }}>That code doesn't match · 2 tries left</p><div style={{ marginTop: 18 }}><button type="button" data-to="home" style={btn()}>Verify and log in</button></div><Resend ready /></Ob>;

// ── Log out ──────────────────────────────────────────────────────────────────
const ModalLogout = () => (
  <Over base={<Profile />}>
    <Dialog icon={<Ic.back size={24} />} tone="amber" t="Log out?" s="1 rate is still waiting to send. Log out only when you're online, so it goes through first." yes="Log out" no="Stay logged in" />
  </Over>
);

// ── Payments: this month (processing) and a month on hold ────────────────────
const SheetPaymentPending = () => (
  <Over base={<Records />}>
    <Sheet t="12 Oct – 11 Nov 2026" s="Counting · paid after 11 Nov" action={<button type="button" style={{ ...btn("ghost"), height: 50 }}>Close</button>}>
      <div style={{ textAlign: "center", padding: "6px 0 14px" }}>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "4px 12px", borderRadius: 999, background: C.amberTint, color: C.amber, fontSize: 12.5, fontWeight: 800 }}><Ic.clock size={14} /> PROCESSING</span>
        <p style={{ font: `800 36px ${H}`, color: C.ink, margin: "6px 0 0" }}>{fmt(monthTotal)}</p>
        <p style={{ fontSize: 12.5, color: C.muted, margin: 0 }}>So far · it grows with every day you send</p>
      </div>
      <div style={{ ...card, padding: "4px 14px" }}>
        {[["Counting days", "12 Oct – 11 Nov", true], ["Checked by Zarai Mandi", "After 11 Nov", false], [`Sent to ${WALLET} ••${WLAST}`, "After the check", false]].map(([t, w, on], i) => (
          <div key={String(t)} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 0", borderBottom: i < 2 ? `1px dashed ${C.line}` : 0 }}>
            <span style={{ width: 12, height: 12, borderRadius: 999, background: on ? C.amber : C.line, flex: "none" }} />
            <span style={{ flex: 1, fontSize: 14.5, fontWeight: on ? 800 : 600, color: C.ink }}>{t}</span>
            <span style={{ fontSize: 13, color: C.muted }}>{w}</span>
          </div>
        ))}
      </div>
    </Sheet>
  </Over>
);
const SheetPaymentHeld = () => (
  <Over base={<Records />}>
    <Sheet t="12 Jun – 11 Jul 2026" s="On hold · nothing is lost" action={<div style={{ display: "flex", flexDirection: "column", gap: 8 }}><button type="button" data-to="edit" style={{ ...btn(), height: 52 }}>Update payment number</button><button type="button" style={{ ...btn("ghost"), height: 48 }}>Close</button></div>}>
      <div style={{ textAlign: "center", padding: "6px 0 14px" }}>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, padding: "4px 12px", borderRadius: 999, background: C.redTint, color: C.red, fontSize: 12.5, fontWeight: 800 }}>ON HOLD</span>
        <p style={{ font: `800 36px ${H}`, color: C.ink, margin: "6px 0 0" }}>{fmt(3750)}</p>
      </div>
      <div style={{ ...card, padding: 14, background: C.redTint, border: "1px solid #F3C8B5" }}>
        <p style={{ margin: 0, fontSize: 15, fontWeight: 800, color: C.red }}>Name doesn't match</p>
        <p style={{ margin: "4px 0 0", fontSize: 13.5, color: "#7A2E12", lineHeight: 1.45 }}>{WALLET} {WNUM} is registered to a different name than your CNIC. Add a number in your own name and we'll send it with the next payment.</p>
      </div>
    </Sheet>
  </Over>
);

// ── Payslip ──────────────────────────────────────────────────────────────────
// One slip model drives both the screen and the PDF, so they always match.
// Paid period (12 Sep – 11 Oct): from the sheet's Grand Total formula, =SUM(H:CC)×rate — every rate and video mark of
// 12 Sep – 10 Oct × the line's rate (11 Oct is in no formula); the amount is what the payment sheet paid.
// Counting period (12 Oct – 11 Nov): rate days × Rs 50 + video days × Rs 50, so far.
type SlipRow = { t: string; c: string; a: number; adj?: boolean };
type SlipItem = { cat: string; rows: SlipRow[]; sub: number };
type SlipGroup = { station: string; items: SlipItem[]; sub: number };
type SlipMiss = { station: string; cat: string; day: string; date: Date; why: string; a: number };
type Slip = {
  no: string; period: string; paidDays: string; paid: boolean; name: string; code: string; stations: string; wallet: string; wnum: string; title: string;
  groups: SlipGroup[]; total: number; work: number; withRates: number; missed: SlipMiss[]; undated: { station: string; cat: string; n: number; a: number }[];
  last?: number; lastWhy?: string;
};
const ONES = ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
const below100 = (n: number) => (n < 20 ? ONES[n] : TENS[Math.floor(n / 10)] + (n % 10 ? "-" + ONES[n % 10] : ""));
const below1000 = (n: number) => [n >= 100 ? ONES[Math.floor(n / 100)] + " hundred" : "", below100(n % 100)].filter(Boolean).join(" ");
/** "Rupees three thousand seven hundred fifty only" (lakh-free, as payslips here are under a lakh) */
const inWords = (n: number) => { const th = Math.floor(n / 1000), r = n % 1000; const w = [th ? below1000(th) + " thousand" : "", below1000(r)].filter(Boolean).join(" ") || "zero"; return `Rupees ${w} only`; };
const dayOfIso = (iso: string) => dayLabelOf(new Date(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10))));

function slipOf(month: keyof typeof MONTHS): Slip {
  const M = MONTHS[month];
  const base = { no: `ZM-${REP_CODE}-${month === "sep" ? "2610" : "2611"}`, period: M.name, paid: M.paid, name: DATA.name, code: String(REP_CODE), stations: MY_MANDIS.join(", "), wallet: WALLET, wnum: WNUM, title: REP.title, last: M.paid ? M.last : undefined, lastWhy: M.lastWhy };
  if (month === "sep") {
    // working days paid: 12 Sep – 10 Oct, Fridays closed
    const work = SEP_DAYS.filter((d) => !isClosed(d.date) && isoOf(d.date) !== "2026-10-11").length;
    const groups: SlipGroup[] = MY_MANDIS.map((station) => {
      const items = REP.lines.filter((l) => l.station === station).map((l): SlipItem => {
        const m = l.sepMarks;
        if (!m || m.rate == null) return { cat: l.cat, rows: [{ t: "Amount from the payment sheet", c: "", a: l.sep }], sub: l.sep };
        const rows: SlipRow[] = [{ t: "Rates sent", c: `${m.rates} × Rs ${m.rate}`, a: m.rates * m.rate }];
        if (m.videos) rows.push({ t: "Videos", c: `${m.videos} × Rs ${m.rate}`, a: m.videos * m.rate });
        const made = (m.rates + m.videos) * m.rate;
        if (made !== l.sep) rows.push({ t: "Adjusted in the payment sheet", c: "", a: l.sep - made, adj: true });
        return { cat: l.cat, rows, sub: l.sep };
      });
      return { station, items, sub: items.reduce((t, x) => t + x.sub, 0) };
    });
    const missed: SlipMiss[] = REP.lines.flatMap((l) => Object.entries(l.sepMarks?.missed ?? {}).map(([iso, why]) => ({ station: l.station, cat: l.cat, day: dayOfIso(iso), date: dateOfIso(iso), why: why || "No rate sent", a: l.sepMarks?.rate ?? RATE_PAY })));
    // a day earned less when any line missed it; "all rates in" = every line sent that day
    const lessDays = new Set(REP.lines.flatMap((l) => Object.keys(l.sepMarks?.missed ?? {}))).size;
    return { ...base, paidDays: `12 Sep – 10 Oct · ${work} working days`, groups, total: groups.reduce((t, g) => t + g.sub, 0), work, withRates: work - lessDays, missed, undated: [] };
  }
  // counting period: per station, from each day's rates and videos so far
  const days = counted(month);
  const groups: SlipGroup[] = LINES.map((l) => {
    const paid = paidOf(month, l), vids = videosOf(month, l);
    const rows: SlipRow[] = [{ t: "Rates sent", c: `${paid} × Rs ${l.rate}`, a: paid * l.rate }];
    if (vids) rows.push({ t: "Videos", c: `${vids} × Rs ${VIDEO_PAY}`, a: vids * VIDEO_PAY });
    const sub = amountOf(month, l);
    return { station: l.station, items: [{ cat: l.cats.join(" + "), rows, sub }], sub };
  });
  const work = days.filter((d) => !isClosed(d.date) && !d.today).length;
  const missed: SlipMiss[] = LINES.flatMap((l) => days.filter((d) => !d.today && d.s[l.key] === "a").map((d) => ({ station: l.station, cat: l.cats.join(" + "), day: dayLabelOf(d.date), date: d.date, why: d.why?.[l.key] ?? "No rates sent", a: l.rate })));
  const withRates = days.filter((d) => !d.today && !isClosed(d.date) && LINES.every((l) => d.s[l.key] === "f")).length;
  return { ...base, paidDays: `12 – ${days[days.length - 1].date.getDate()} Oct so far`, groups, total: groups.reduce((t, g) => t + g.sub, 0), work, withRates, missed, undated: [] };
}

// Urdu for the slip's own words: amounts in words, and dates (the app's translator covers the labels)
const UR_N = ["", "ایک", "دو", "تین", "چار", "پانچ", "چھ", "سات", "آٹھ", "نو", "دس", "گیارہ", "بارہ", "تیرہ", "چودہ", "پندرہ", "سولہ", "سترہ", "اٹھارہ", "انیس", "بیس",
  "اکیس", "بائیس", "تئیس", "چوبیس", "پچیس", "چھبیس", "ستائیس", "اٹھائیس", "انتیس", "تیس", "اکتیس", "بتیس", "تینتیس", "چونتیس", "پینتیس", "چھتیس", "سینتیس", "اڑتیس", "انتالیس", "چالیس",
  "اکتالیس", "بیالیس", "تینتالیس", "چوالیس", "پینتالیس", "چھیالیس", "سینتالیس", "اڑتالیس", "انچاس", "پچاس", "اکاون", "باون", "ترپن", "چون", "پچپن", "چھپن", "ستاون", "اٹھاون", "انسٹھ", "ساٹھ",
  "اکسٹھ", "باسٹھ", "ترسٹھ", "چونسٹھ", "پینسٹھ", "چھیاسٹھ", "سڑسٹھ", "اڑسٹھ", "انہتر", "ستر", "اکہتر", "بہتر", "تہتر", "چوہتر", "پچہتر", "چھہتر", "ستتر", "اٹھتر", "اناسی", "اسی",
  "اکیاسی", "بیاسی", "تراسی", "چوراسی", "پچاسی", "چھیاسی", "ستاسی", "اٹھاسی", "نواسی", "نوے", "اکانوے", "بانوے", "ترانوے", "چورانوے", "پچانوے", "چھیانوے", "ستانوے", "اٹھانوے", "ننانوے"];
/** "صرف تین ہزار سات سو پچاس روپے" (lakh and thousand as Urdu counts them) */
const inWordsUr = (n: number) => {
  const lakh = Math.floor(n / 100000), th = Math.floor((n % 100000) / 1000), h = Math.floor((n % 1000) / 100), r = n % 100;
  const w = [lakh ? `${UR_N[lakh]} لاکھ` : "", th ? `${UR_N[th]} ہزار` : "", h ? `${UR_N[h]} سو` : "", UR_N[r]].filter(Boolean).join(" ") || "صفر";
  return `صرف ${w} روپے`;
};
const UR_MON = ["جنوری", "فروری", "مارچ", "اپریل", "مئی", "جون", "جولائی", "اگست", "ستمبر", "اکتوبر", "نومبر", "دسمبر"];
const dayLabelUr = (d: Date) => `${UR_DAYS[dowOf(d)]} ${d.getDate()} ${UR_MON[d.getMonth()]}`;
const dateOfIso = (iso: string) => new Date(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)));
// the language the app is showing right now (the live app marks its frame; the preview takes ?lang=ur)
const appLang = (): "en" | "ur" => {
  const el = document.querySelector("[data-app]");
  if (el) return el.getAttribute("data-lang") === "ur" ? "ur" : "en";
  return new URLSearchParams(location.search).get("lang") === "ur" ? "ur" : "en";
};

// the slip as an A4 PDF in the language the app is in, block for block the same as the screen (jsPDF loads only
// when Save PDF is tapped). In Urdu the page reads right to left, and each Urdu text is drawn by the browser in the
// app's Urdu font (so letters join correctly) and placed as a crisp image; English uses the built-in Helvetica.
async function savePayslipPdf(s: Slip) {
  const ur = appLang() === "ur";
  const [{ jsPDF }, { toUrdu }] = await Promise.all([import("jspdf"), import("./urdu")]);
  if (ur) await Promise.all([document.fonts.load(`400 24px "Noto Sans Arabic"`), document.fonts.load(`700 24px "Noto Sans Arabic"`)]).catch(() => undefined);
  const doc = new jsPDF({ unit: "mm", format: "a4", compress: true });
  const W = doc.internal.pageSize.getWidth(), PH = doc.internal.pageSize.getHeight(), L = 16, R = W - 16, CW = R - L;
  type RGB = [number, number, number];
  type Align = "left" | "right" | "center";
  const GREEN: RGB = [14, 100, 92], INK: RGB = [24, 59, 52], MUTE: RGB = [112, 128, 124], LINE: RGB = [213, 226, 221], TINT: RGB = [231, 244, 240], BAND: RGB = [244, 248, 247], RED: RGB = [180, 72, 30], WHITE: RGB = [255, 255, 255];
  const URDU = /[؀-ۿ]/;
  const tr = (en: string) => (ur ? toUrdu(en) : en);
  const money = (n: number) => tr(`${n < 0 ? "-" : ""}Rs ${Math.abs(n).toLocaleString("en-US")}`);
  const signed = (sign: "+" | "-", n: number) => tr(`${sign}Rs ${Math.abs(n).toLocaleString("en-US")}`);
  // the page is laid out left to right; in Urdu every x and every alignment is mirrored
  const X = (x: number) => (ur ? W - x : x);
  const A = (a: Align): Align => (ur && a !== "center" ? (a === "left" ? "right" : "left") : a);
  const box = (x: number, y: number, w: number, h: number, r: number, mode: "F" | "S" | "FD") => doc.roundedRect(ur ? W - x - w : x, y, w, h, r, r, mode);
  const css = (c: RGB) => `rgb(${c.join(",")})`;
  // one text: Helvetica for English and numbers, the browser's Urdu shaping for Urdu
  const put = (t: string, x: number, y: number, o: { size?: number; bold?: boolean; italic?: boolean; color?: RGB; align?: Align; max?: number } = {}) => {
    const size = o.size ?? 9.5, color = o.color ?? INK, align = A(o.align ?? "left"), xx = X(x);
    if (!(ur && URDU.test(t))) {
      doc.setFont("helvetica", o.bold ? "bold" : o.italic ? "italic" : "normal"); doc.setFontSize(size); doc.setTextColor(...color);
      if (o.max && doc.getTextWidth(t) > o.max) doc.setFontSize(size * o.max / doc.getTextWidth(t));
      doc.text(t, xx, y, { align });
      return;
    }
    // canvas drawing gets mixed lines wrong ("25 × 50" comes out "50 × 25", "0300 9313029" as "9313029 0300"), so the line
    // is laid out here: split into Urdu runs and left-to-right runs (the translator's isolates, numbers, codes, Latin),
    // then each run is placed right to left in reading order and drawn in its own direction
    const ISO_A = String.fromCharCode(0x2066), ISO_B = String.fromCharCode(0x2069);
    const LTR_RUN = /[A-Za-z0-9+][A-Za-z0-9,.:%+×–/-]*(?: +[A-Za-z0-9+][A-Za-z0-9,.:%+×–/-]*)*/g;
    const runs: { s: string; ltr: boolean }[] = [];
    for (const part of t.split(new RegExp(`(${ISO_A}[^${ISO_B}]*${ISO_B})`))) {
      if (!part) continue;
      if (part.startsWith(ISO_A)) { runs.push({ s: part.slice(1, -1), ltr: true }); continue; }
      let at = 0;
      for (const m of part.matchAll(LTR_RUN)) { if (m.index! > at) runs.push({ s: part.slice(at, m.index), ltr: false }); runs.push({ s: m[0], ltr: true }); at = m.index! + m[0].length; }
      if (at < part.length) runs.push({ s: part.slice(at), ltr: false });
    }
    const k = 10; // canvas pixels per mm (about 250 dpi: sharp in print, small file)
    let px = size * 0.3528 * k * 1.12; // Naskh letters read smaller than Latin at the same size
    const c = document.createElement("canvas"), g = c.getContext("2d")!;
    const fontOf = (p: number) => `${o.bold ? 700 : 400} ${p}px "Noto Sans Arabic", "Noto Sans", sans-serif`;
    const widthAll = () => runs.reduce((w, r) => { g.direction = r.ltr ? "ltr" : "rtl"; return w + g.measureText(r.s).width; }, 0);
    g.font = fontOf(px);
    if (o.max && widthAll() / k > o.max) { px *= o.max / (widthAll() / k); g.font = fontOf(px); }
    const tw = Math.ceil(widthAll()) + 4, base = Math.round(px * 1.25);
    c.width = tw; c.height = Math.round(px * 1.85);
    g.font = fontOf(px); g.fillStyle = css(color); g.textAlign = "left";
    let cx = tw - 2; // reading starts at the right edge
    for (const r of runs) { g.direction = r.ltr ? "ltr" : "rtl"; const w = g.measureText(r.s).width; cx -= w; g.fillText(r.s, cx, base); }
    const wm = c.width / k, hm = c.height / k, left = align === "left" ? xx : align === "right" ? xx - wm : xx - wm / 2;
    doc.addImage(c.toDataURL("image/png"), "PNG", left, y - base / k, wm, hm);
  };
  const cap = (t: string, x: number, y: number, align: Align = "left") => put(ur ? tr(t) : t.toUpperCase(), x, y, { size: ur ? 7.8 : 7.2, bold: true, color: MUTE, align });
  const rule = (y: number, color: RGB = LINE) => { doc.setDrawColor(...color); doc.setLineWidth(0.25); doc.line(L, y, R, y); };
  const section = (t: string, y: number) => { cap(t, L, y); rule(y + 2); return y + 3; };
  const room = (y: number, need: number) => { if (y + need <= PH - 22) return y; doc.addPage(); return 18; };

  // letterhead: the horizontal logo (scaled down once, so the file stays small), the document name and its number, a brand rule
  const logo = await new Promise<string | null>((ok) => { const img = new Image(); img.onload = () => { const c = document.createElement("canvas"); c.width = 540; c.height = Math.round(540 * img.height / img.width); const g = c.getContext("2d")!; g.fillStyle = "#FFFFFF"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height); ok(c.toDataURL("image/jpeg", 0.92)); }; img.onerror = () => ok(null); img.src = "/assets/brand/logo-horizontal.png"; });
  const LH = 12.5, LW = LH * 900 / 336;
  if (logo) doc.addImage(logo, "JPEG", ur ? R - LW : L, 9, LW, LH);
  else put(tr("Zarai Mandi"), L, 18, { size: 18, bold: true, color: GREEN });
  put(tr("PAYSLIP"), R, 15.5, { size: 18, bold: true, color: GREEN, align: "right" });
  put(`${tr("Slip no.")} ${s.no}`, R, 21.5, { size: 8.5, color: MUTE, align: "right" });
  doc.setFillColor(...GREEN); doc.rect(L, 25, CW, 0.9, "F");
  // status strip: the period, and PAID / COUNTING, 4 mm inside the band
  doc.setFillColor(...BAND); doc.rect(L, 25.9, CW, 9, "F");
  put(tr(s.period), L + 4, 31.6, { size: 10, bold: true });
  const tag = tr(s.paid ? "PAID" : "COUNTING");
  doc.setFont("helvetica", "bold"); doc.setFontSize(7.8); const tw = ur ? 22 : doc.getTextWidth(tag) + 8;
  doc.setFillColor(...(s.paid ? GREEN : ([250, 236, 210] as RGB))); box(R - 4 - tw, 27.8, tw, 5.4, 2.7, "F");
  put(tag, R - 4 - tw / 2, 31.4, { size: 7.8, bold: true, color: s.paid ? WHITE : ([156, 96, 16] as RGB), align: "center" });

  // who, and where the money goes: three equal columns, two rows
  const col = CW / 3;
  const field = (t: string, v: string, i: number, y: number, sub?: string) => { const x = L + i * col; cap(t, x, y); put(v, x, y + 5, { size: 10.2, bold: true, max: col - 5 }); if (sub) put(sub, x, y + 9.6, { size: 8.5, color: MUTE }); };
  let y = 43;
  field("Name", tr(s.name), 0, y); field("Rep code", s.code, 1, y); field(MULTI ? "Stations" : "Station", s.stations.split(", ").map(tr).join(ur ? "، " : ", "), 2, y);
  y += 13;
  const [when, howMany] = s.paidDays.split(" · ");
  field(`${ur ? tr("Paid to") : "Paid to"} · ${ur ? tr(s.wallet) : s.wallet}`, s.wnum, 0, y); field("Account title", tr(s.title), 1, y); field("Days paid for", tr(when), 2, y, howMany ? tr(howMany) : undefined);
  y += 18;

  // earnings: the Count and Amount headings sit over their columns; every amount ends on the same edge
  const AMT = 30;
  cap("Earnings", L, y); cap("Count", R - AMT, y, "right"); cap("Amount", R, y, "right"); rule(y + 2);
  y += 2;
  for (const g of s.groups) {
    y = room(y, 14);
    y += 6.2; put(tr(g.station), L, y, { size: 10.5, bold: true, color: GREEN }); put(money(g.sub), R, y, { size: 10.5, bold: true, color: GREEN, align: "right" });
    for (const it of g.items) {
      y += 5.2; put(it.cat.split(" + ").map(tr).join(" + "), L + 4, y, { size: 8.5, bold: true, color: MUTE }); if (g.items.length > 1) put(money(it.sub), R, y, { size: 8.5, color: MUTE, align: "right" });
      for (const r of it.rows) { y += 5.4; put(tr(r.t), L + 8, y, { color: r.adj ? RED : INK }); if (r.c) put(tr(r.c), R - AMT, y, { color: MUTE, align: "right" }); put(money(r.a), R, y, { color: r.adj ? RED : INK, align: "right" }); }
    }
  }
  y += 3; rule(y);
  y += 5.2; put(tr("Deductions"), L, y, { bold: true }); put(tr("None"), R - AMT, y, { color: MUTE, align: "right" }); put(money(0), R, y, { align: "right" });
  y += 4;

  // net pay, in figures and in words; the amount ends 6 mm inside the box as the label starts 6 mm inside
  y = room(y, 26);
  doc.setFillColor(...TINT); box(L, y, CW, 20, 2.5, "F");
  put(tr(s.paid ? "Net pay" : "Net pay so far"), L + 6, y + 7.5, { size: 11.5, bold: true, color: GREEN });
  put(s.paid ? `${ur ? tr("Paid to") : "Paid to"} ${tr(s.wallet)} ${s.wnum}` : tr("Paid after 11 Nov 2026"), L + 6, y + 12.2, { size: 8.5, color: MUTE });
  put(ur ? inWordsUr(s.total) : inWords(s.total), L + 6, y + 16.8, { size: 8.5, italic: true });
  put(money(s.total), R - 6, y + 12.6, { size: 20, bold: true, color: GREEN, align: "right" });
  y += 25;

  // attendance at a glance: three boxes, equal widths, equal 4 mm gaps
  y = room(y, 20);
  const GAP = 4, BW = (CW - 2 * GAP) / 3;
  ([["Working days", s.work], ["All rates in", s.withRates], ["Days earned less", s.work - s.withRates]] as [string, number][]).forEach(([t, v], i) => {
    const x = L + i * (BW + GAP), bad = i === 2 && v > 0;
    doc.setDrawColor(...(bad ? ([243, 200, 181] as RGB) : LINE)); doc.setFillColor(...(bad ? ([253, 240, 234] as RGB) : WHITE)); box(x, y, BW, 14, 2, "FD");
    cap(t, x + 4, y + 5.2); put(String(v), x + 4, y + 11.4, { size: 13, bold: true, color: bad ? RED : INK });
  });
  y += 21;

  // compared with the last period
  if (s.last != null) {
    const d = s.total - s.last;
    y = room(y, 30); y = section("Compared with last period", y);
    const rows: [string, string, RGB, boolean][] = [["Last period", money(s.last), INK, false], ["This period", money(s.total), INK, false], ["Difference", signed(d < 0 ? "-" : "+", d), d < 0 ? RED : GREEN, true]];
    if (s.lastWhy) rows.push(["Reason", tr(s.lastWhy), MUTE, false]);
    for (const [t, v, c, b] of rows) { y += 5.6; put(tr(t), L, y, { bold: b, color: t === "Reason" ? MUTE : INK }); put(v, R, y, { bold: b, color: c, align: "right" }); }
    y += 6;
  }

  // the days that earned less: date, line, reason, amount (the amount ends on the same edge as every other figure)
  y = room(y, 16); y = section("Days that earned less", y);
  if (!s.missed.length) { y += 5.6; put(tr("None. Every working day earned in full."), L, y, { bold: true, color: GREEN }); }
  for (const x of s.missed) {
    y = room(y, 7); y += 5.6;
    const DC = ur ? 40 : 30; // the date column (Urdu weekday names are longer)
    put(ur ? dayLabelUr(x.date) : x.day, L, y, { bold: true, max: DC - 3 }); put(`${tr(x.station)} · ${tr(x.cat)}`, L + DC, y, { max: 60 }); put(tr(x.why), L + DC + 64, y, { max: R - AMT - (L + DC + 64) - 4 }); put(signed("-", x.a), R, y, { color: RED, align: "right" });
  }
  if (s.missed.length) { y += 3; rule(y); y += 5.2; put(tr("Missed in total"), L, y, { bold: true }); put(signed("-", s.missed.reduce((t, x) => t + x.a, 0)), R, y, { bold: true, color: RED, align: "right" }); }

  // footer on every page
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p); rule(PH - 17);
    put(tr("Computer-generated payslip · no signature needed. Fridays the mandi is closed."), L, PH - 12, { size: 7.5, color: MUTE, max: CW - 50 });
    put(tr(s.paid ? "Paid as the payment sheet shows. Questions: ask the Zarai Mandi team on WhatsApp." : "Counting so far · the final slip comes after 11 Nov with the money."), L, PH - 7.5, { size: 7.5, color: MUTE, max: CW - 50 });
    put(`${s.no}${pages > 1 ? `  ${p}/${pages}` : ""}`, R, PH - 12, { size: 7.5, color: MUTE, align: "right" });
  }
  doc.save(`Zarai-Mandi-payslip-${s.code}-${s.period.replace(/[^A-Za-z0-9]+/g, "-")}${ur ? "-urdu" : ""}.pdf`);
}

const SLIP_KEY = { sep: "payslip", oct: "payslipOct" } as const;
function Payslip({ month }: { month: keyof typeof MONTHS; only?: string }) {
  const [saved, setSaved] = useState<boolean | "busy" | "fail">(false);
  const s = slipOf(month);
  const lost = s.missed.reduce((t, x) => t + x.a, 0);
  const diff = s.last != null ? s.total - s.last : 0;
  const savePdf = async () => { setSaved("busy"); try { await savePayslipPdf(s); setSaved(true); } catch (e) { console.error("payslip pdf", e); setSaved("fail"); } };
  const label: CSSProperties = { display: "block", fontSize: 11, fontWeight: 800, letterSpacing: 0.6, color: C.faint, textTransform: "uppercase" };
  const value: CSSProperties = { display: "block", fontSize: 14.5, fontWeight: 700, color: C.ink, marginTop: 2, lineHeight: 1.3 };
  const amt = (n: number, style?: CSSProperties) => <span style={{ minWidth: 76, flex: "none", whiteSpace: "nowrap", paddingInlineStart: 8, textAlign: "end", font: `700 14px ${H}`, color: C.ink, ...style }} data-ur={Math.abs(n).toLocaleString("en-US")}>{n < 0 ? "−" : ""}{fmt(Math.abs(n))}</span>;
  // a slip edge: dashed line with a notch cut into each side
  const Tear = () => (
    <div style={{ position: "relative", height: 18 }}>
      <span style={{ position: "absolute", left: -9, top: 0, width: 18, height: 18, borderRadius: 999, background: C.bg }} />
      <span style={{ position: "absolute", right: -9, top: 0, width: 18, height: 18, borderRadius: 999, background: C.bg }} />
      <span style={{ position: "absolute", left: 16, right: 16, top: 8, borderTop: `2px dashed ${C.line}` }} />
    </div>
  );
  return (
    <Screen bg={C.bg} head={<Back t="Payslip" s={s.period} />} foot={
      <ActionBar note={s.paid ? undefined : "The final slip comes after 11 Nov, with the money."}>
        {/* a rep's own slip: save it, nothing to share it with */}
        {s.paid && (
          <button type="button" aria-label="Save payslip as PDF" data-local disabled={saved === "busy"} onClick={savePdf} style={{ ...btn(), height: 52 }}>{saved === true ? <><Ic.check size={17} sw={2.6} /> Saved to Downloads</> : saved === "busy" ? "Saving…" : saved === "fail" ? "Couldn't save · try again" : <><Ic.doc size={17} /> Save PDF</>}</button>
        )}
      </ActionBar>
    }>
      <div style={{ padding: "16px 16px 0" }}>
        <div className="p-rise" style={{ background: "#FFFFFF", borderRadius: 18, border: `1px solid ${C.line}`, boxShadow: "0 14px 30px -18px rgba(8,68,62,0.35)", overflow: "hidden" }}>
          {/* letterhead: the Zarai Mandi logo, the document name and its number, a brand rule */}
          <div style={{ padding: "14px 16px 12px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, borderBottom: `3px solid ${C.green}` }}>
            <img src="/assets/brand/logo-horizontal.png" alt="Zarai Mandi" style={{ height: 36, width: "auto", display: "block" }} />
            <span style={{ textAlign: "end", flex: "none" }}>
              <span style={{ display: "block", font: `800 15px ${H}`, letterSpacing: 2.5, color: C.green }}>PAYSLIP</span>
              <span style={{ display: "block", fontSize: 11.5, fontWeight: 600, color: C.muted, marginTop: 2, whiteSpace: "nowrap" }}><span>Slip no.</span> {s.no}</span>
            </span>
          </div>
          {/* status strip: the period and whether it is paid */}
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "9px 16px", background: "#F4F8F7", borderBottom: `1px solid ${C.line}` }}>
            <span style={{ fontSize: 13, fontWeight: 700, color: C.ink }}>{s.period}</span>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 5, padding: "3px 10px", borderRadius: 999, background: s.paid ? C.green : C.amberTint, color: s.paid ? "#FFFFFF" : C.amber, fontSize: 11.5, fontWeight: 800, letterSpacing: 0.8 }}>{s.paid ? <><Ic.check size={12} sw={3} /> PAID</> : "COUNTING"}</span>
          </div>

          {/* who, when, and where the money goes */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px 14px", padding: "14px 16px 8px" }}>
            <span><span style={label}>Name</span><span style={value}>{s.name}</span></span>
            <span><span style={label}>Rep code</span><span style={value}>{s.code}</span></span>
            <span style={{ gridColumn: "1 / -1" }}><span style={label}>{MULTI ? "Stations" : "Station"}</span><span style={value}>{s.stations}</span></span>
            <span><span style={label}>Pay period</span><span style={value}>{s.period}</span></span>
            <span><span style={label}>Days paid for</span><span style={value}>{s.paidDays}</span></span>
            <span><span style={label}>Paid to · {s.wallet}</span><span style={value}>{s.wnum}</span></span>
            <span><span style={label}>Account title</span><span style={value}>{s.title}</span></span>
          </div>
          <Tear />

          {/* earnings: a block per station, each category's rates and videos worked out */}
          <div style={{ padding: "0 16px" }}>
            <div style={{ display: "flex", padding: "0 0 6px" }}>
              <span style={{ ...label, flex: 1 }}>Earnings</span>
              <span style={{ ...label, minWidth: 84, flex: "none", paddingInlineStart: 8, textAlign: "end" }}>Count</span>
              <span style={{ ...label, minWidth: 76, flex: "none", paddingInlineStart: 8, textAlign: "end" }}>Amount</span>
            </div>
            {s.groups.map((g) => (
              <div key={g.station} style={{ borderTop: `1px solid ${C.line}`, padding: "9px 0 6px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <Ic.pin size={14} color={C.green} />
                  <span style={{ flex: 1, fontSize: 14, fontWeight: 800, color: C.green }}>{g.station}</span>
                  {amt(g.sub, { font: `800 14.5px ${H}`, color: C.green })}
                </div>
                {g.items.map((it) => (
                  <div key={it.cat} style={{ marginTop: 6, paddingInlineStart: 22 }}>
                    <div style={{ display: "flex", alignItems: "baseline" }}>
                      <span style={{ flex: 1, fontSize: 12.5, fontWeight: 800, color: C.muted, textTransform: "uppercase", letterSpacing: 0.4 }}>{it.cat}</span>
                      {g.items.length > 1 && amt(it.sub, { fontSize: 13, color: C.muted, font: `700 13px ${H}` })}
                    </div>
                    {it.rows.map((r) => (
                      <div key={r.t} style={{ display: "flex", alignItems: "baseline", padding: "4px 0" }}>
                        <span style={{ flex: 1, fontSize: 14, fontWeight: 600, color: r.adj ? C.red : C.ink }}>{r.t}</span>
                        <span style={{ minWidth: 84, flex: "none", whiteSpace: "nowrap", paddingInlineStart: 8, textAlign: "end", fontSize: 13, color: C.muted }}>{r.c}</span>
                        {amt(r.a, r.adj ? { color: C.red } : undefined)}
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            ))}
            <div style={{ display: "flex", alignItems: "baseline", padding: "9px 0", borderTop: `1px solid ${C.line}` }}>
              <span style={{ flex: 1, fontSize: 14, fontWeight: 700, color: C.ink }}>Deductions</span>
              <span style={{ minWidth: 84, flex: "none", textAlign: "end", fontSize: 13, color: C.muted }}>None</span>
              {amt(0)}
            </div>
          </div>

          {/* net pay, in figures and in words */}
          <div style={{ margin: "4px 12px 0", padding: "12px 14px", borderRadius: 14, background: C.tint }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <span style={{ flex: 1 }}>
                <span style={{ display: "block", fontSize: 13.5, fontWeight: 800, color: C.green }}>{s.paid ? "Net pay" : "Net pay so far"}</span>
                <span style={{ display: "block", fontSize: 12.5, color: C.muted }}>{s.paid ? `Paid to ${s.wallet}` : "Paid after 11 Nov 2026"}</span>
              </span>
              <span style={{ font: `800 28px ${H}`, color: C.green }} data-ur={s.total.toLocaleString("en-US")}>{fmt(s.total)}</span>
            </div>
            <p data-ur={inWordsUr(s.total)} style={{ margin: "6px 0 0", fontSize: 12.5, fontStyle: "italic", color: C.ink }}>{inWords(s.total)}</p>
          </div>

          {/* attendance at a glance */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 8, padding: "12px 12px 4px" }}>
            {([["Working days", s.work, false], ["All rates in", s.withRates, false], ["Days earned less", s.work - s.withRates, s.work - s.withRates > 0]] as [string, number, boolean][]).map(([t, v, bad]) => (
              <span key={t} style={{ border: `1px solid ${bad ? "#F3C8B5" : C.line}`, background: bad ? C.redTint : "#FFFFFF", borderRadius: 12, padding: "8px 10px" }}>
                <span style={{ ...label, fontSize: 10 }}>{t}</span>
                <span style={{ display: "block", font: `800 18px ${H}`, color: bad ? C.red : C.ink }}>{v}</span>
              </span>
            ))}
          </div>
          <Tear />
          <p style={{ margin: 0, padding: "0 16px 14px", fontSize: 11.5, color: C.faint, textAlign: "center" }}>Computer-generated payslip · no signature needed · <span style={{ whiteSpace: "nowrap" }}>{s.no}</span></p>
        </div>
        <p style={{ ...sub, fontSize: 13, margin: "10px 4px 0" }}>{s.paid ? "Each line pays its rate for every rate and every video, 12 Sep – 10 Oct, as the payment sheet shows." : "Each station pays Rs 50 on a day you send at least one rate there, and Rs 50 more if you send its video too."} Fridays the mandi is closed.</p>
      </div>

      {/* compared with the last period, as the payroll sheet does */}
      {s.last != null && (
        <Sec t="Compared with last period">
          <div style={{ ...card, padding: "4px 14px" }}>
            {([["Last period", s.last], ["This period", s.total]] as [string, number][]).map(([t, n]) => (
              <div key={t} style={{ display: "flex", alignItems: "baseline", padding: "8px 0" }}><span style={{ flex: 1, fontSize: 14.5, fontWeight: 600, color: C.ink }}>{t}</span>{amt(n)}</div>
            ))}
            <div style={{ display: "flex", alignItems: "baseline", padding: "8px 0", borderTop: `1px dashed ${C.line}` }}>
              <span style={{ flex: 1, fontSize: 14.5, fontWeight: 700, color: C.ink }}>Difference</span>
              <span style={{ font: `800 14.5px ${H}`, color: diff < 0 ? C.red : C.green }}>{diff < 0 ? "−" : "+"}{fmt(Math.abs(diff))}</span>
            </div>
            {s.lastWhy && <p style={{ margin: 0, padding: "6px 0 10px", borderTop: `1px dashed ${C.line}`, fontSize: 13, color: C.muted }}>Reason: {s.lastWhy}</p>}
          </div>
        </Sec>
      )}

      {/* the days that earned less: the date, the line, the reason */}
      <Sec t="Days that earned less">
        <div style={{ ...card, overflow: "hidden" }}>
          {s.missed.length === 0 ? (
            <p style={{ margin: 0, padding: "14px", display: "flex", alignItems: "center", gap: 8, fontSize: 14.5, fontWeight: 700, color: C.green }}><Ic.check size={16} sw={2.6} /> None · every working day earned in full</p>
          ) : (
            <>
              {s.missed.map((x, i) => (
                <div key={x.day + x.station + x.cat + i} style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 14px", borderBottom: `1px solid ${C.line}` }}>
                  <span data-ur={dayLabelUr(x.date)} style={{ minWidth: 86, flex: "none", whiteSpace: "nowrap", fontSize: 13.5, fontWeight: 800, color: C.ink }}>{x.day}</span>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: "block", fontSize: 14, fontWeight: 600, color: C.ink }}>{x.why}</span>
                    {MULTI || REP.lines.length > 1 ? <span style={{ display: "block", fontSize: 12.5, color: C.muted }}>{x.station} · {x.cat}</span> : null}
                  </span>
                  <span style={{ font: `800 14.5px ${H}`, color: C.red, whiteSpace: "nowrap" }}>−{fmt(x.a)}</span>
                </div>
              ))}
              <div style={{ display: "flex", alignItems: "center", padding: "10px 14px", background: "#F8FBFA" }}>
                <span style={{ flex: 1, fontSize: 14, fontWeight: 700, color: C.ink }}>Missed in total</span>
                <span style={{ font: `800 15px ${H}`, color: C.red }}>−{fmt(lost)}</span>
              </div>
            </>
          )}
        </div>
        {!s.paid && <p style={{ ...sub, fontSize: 13, margin: "8px 2px 0" }}>Today is still open.</p>}
      </Sec>

      {/* disagree? one tap to the team, instead of a phone call */}
      <Sec t="Think something is wrong?">
        <a href={OPS_WHATSAPP} target="_blank" rel="noreferrer" aria-label="Ask the team about this payslip" style={{ ...card, minHeight: 64, padding: "10px 12px", display: "flex", alignItems: "center", gap: 12, textDecoration: "none", font: "inherit" }}>
          <span style={{ width: 44, height: 44, borderRadius: 13, background: "#E7F6EC", color: "#1E8E4E", display: "flex", alignItems: "center", justifyContent: "center", flex: "none" }}><Ic.whatsapp size={22} /></span>
          <span style={{ flex: 1, minWidth: 0 }}><span style={{ display: "block", fontSize: 15.5, fontWeight: 700, color: C.ink }}>Ask the team about this payslip</span><span style={{ display: "block", fontSize: 13, color: C.muted }}>Sends {s.period} to the team on WhatsApp · say which day and station</span></span>
          <Ic.chev size={18} color={C.hint} />
        </a>
      </Sec>
      <div style={{ height: 18 }} />
    </Screen>
  );
}

/** a calendar day that earned less: what happened on each line and how much it cost */
// the latest past day of a kind (full / partly / missed), for the exported day sheets
const dayOfKind = (k: "f" | "h" | "a") => ([...PAST].reverse().find((d) => statusOf(d) === k) ?? PAST[PAST.length - 1]).n;
function SheetDayLess({ n }: { n: number }) {
  const d = OCT_DAYS[(LIVE && CUR.day ? CUR.day : n) - 1];
  n = d.n;
  return (
    <Over base={<Records />}>
      <Sheet t={dayLabel(n)} s={statusOf(d) === "a" ? "No rates received · nothing earned" : statusOf(d) === "f" ? "Every station paid · everything earned" : "Earned less this day"} action={<div style={{ display: "flex", flexDirection: "column", gap: 8 }}><button type="button" data-to="payslipOct" style={{ ...btn("soft"), height: 50 }}>See this period's payslip</button><button type="button" style={{ ...btn("ghost"), height: 48 }}>Close</button></div>}>
        <div style={{ ...card, padding: "4px 14px" }}>
          {LINES.map((l) => {
            const got = stationPay(d, l), vid = videoOf(d, l);
            return (
              <div key={l.key} style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 0", borderBottom: `1px dashed ${C.line}` }}>
                <span style={{ flex: 1, minWidth: 0 }}><span style={{ display: "block", fontSize: 14.5, fontWeight: 700, color: C.ink }}>{l.key}</span><span style={{ display: "block", fontSize: 13, color: got ? C.muted : C.red, fontWeight: 600 }}>{got ? (vid ? "Rates and video sent" : "Rates sent · no video") : d.why?.[l.key] ?? "No rates sent"}</span></span>
                <span style={{ font: `800 15px ${H}`, color: got ? C.ink : C.red }}>{fmt(got)}</span>
              </div>
            );
          })}
          <div style={{ display: "flex", padding: "10px 0" }}><span style={{ flex: 1, font: `800 15px ${H}`, color: C.ink }}>Earned this day</span><span style={{ font: `800 16px ${H}`, color: payOf(d) ? C.green : C.red }}>{fmt(payOf(d))}</span></div>
        </div>
        <p style={{ ...sub, fontSize: 13, margin: "10px 2px 0" }}>Each station earns Rs 50 for the day when at least one rate is received, and Rs 50 more with its video.</p>
      </Sheet>
    </Over>
  );
}

// ── Empty states ─────────────────────────────────────────────────────────────
function EmptyNotifications() {
  return (
    <Screen bg={C.bg} head={<Back t="Notifications" s="Nothing new" />}>
      <div style={{ padding: "40px 28px 0", textAlign: "center" }}>
        <span style={{ width: 84, height: 84, margin: "0 auto", borderRadius: 26, background: C.tint, color: C.green, display: "flex", alignItems: "center", justifyContent: "center" }}><svg width="38" height="38" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d="M6 9a6 6 0 0 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9z" /><path d="M10 20a2 2 0 0 0 4 0" /></svg></span>
        <p style={{ font: `800 21px ${H}`, color: C.ink, margin: "18px 0 0" }}>You're all caught up</p>
        <p style={{ ...sub, marginTop: 8 }}>Payments, reminders and anything the team sends you will show here. Reminder switches are in Profile.</p>
      </div>
    </Screen>
  );
}
function EmptyVideos() {
  return (
    <Screen bg={C.bg} head={<Back t="Upload video" s="+Rs 50 a station · on days you send rates" />} foot={
      <ActionBar note="Keep it 20–60 seconds: the mandi, the crowd and today's stock.">
        <div style={{ display: "flex", gap: 10 }}>
          <button type="button" style={{ ...btn(), flex: 1.3, height: 52 }}><Ic.video size={18} /> Record new</button>
          <button type="button" style={{ ...btn("ghost"), flex: 1, height: 52 }}>From gallery</button>
        </div>
      </ActionBar>
    }>
      <div style={{ padding: "16px 16px 0" }}>
        <div className="p-rise" style={{ ...card, padding: "28px 22px", textAlign: "center", borderStyle: "dashed", borderWidth: 2 }}>
          <span style={{ width: 76, height: 76, margin: "0 auto", borderRadius: 24, background: C.tint, color: C.green, display: "flex", alignItems: "center", justifyContent: "center" }}><Ic.video size={34} /></span>
          <p style={{ font: `800 20px ${H}`, color: C.ink, margin: "16px 0 0" }}>No video today yet</p>
          <p style={{ ...sub, marginTop: 6 }}>Record one at the mandi today. It uploads by itself when you're online.</p>
        </div>
      </div>
      <div style={{ height: 16 }} />
    </Screen>
  );
}

// ── Boards: expo standee + client mockups ────────────────────────────────────
/** a phone around a real P4 screen (1:1); crop shows only the top part, for phones rising out of a section */
function Phone({ children, crop }: { children: ReactNode; crop?: number }) {
  return (
    <div style={{ width: 428, height: crop ? crop : 889, padding: "14px 14px 0", borderRadius: crop ? "62px 62px 0 0" : 62, background: "linear-gradient(160deg, #1B2523, #0B100F)", boxShadow: "0 50px 90px -40px rgba(8,68,62,0.65), inset 0 0 0 2px #2A3634", boxSizing: "border-box", overflow: "hidden", flex: "none" }}>
      <div style={{ position: "relative", width: 400, height: crop ? crop - 14 : 861, borderRadius: crop ? "48px 48px 0 0" : 48, overflow: "hidden", background: "#FFFFFF" }}>
        {/* status bar: the notch sits here, never on the screen's content */}
        <div style={{ height: 44, display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 30px 0 34px", background: "#FFFFFF" }}>
          <span style={{ font: `700 15px ${H}`, color: C.ink }}>9:41</span>
          <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span style={{ display: "flex", alignItems: "flex-end", gap: 2 }}>{[5, 8, 11, 14].map((h) => <span key={h} style={{ width: 3, height: h, borderRadius: 1, background: C.ink }} />)}</span>
            <span style={{ width: 24, height: 12, borderRadius: 4, border: `1.5px solid ${C.ink}`, padding: 1.5, boxSizing: "border-box" }}><span style={{ display: "block", width: "75%", height: "100%", borderRadius: 2, background: C.ink }} /></span>
          </span>
        </div>
        {children}
        <span style={{ position: "absolute", top: 8, left: 145, width: 110, height: 28, borderRadius: 20, background: "#0B100F" }} />
      </div>
    </div>
  );
}
const STAT = ({ n, t }: { n: string; t: string }) => (
  <div style={{ flex: 1, padding: "22px 18px", borderRadius: 26, background: "rgba(255,255,255,0.1)", border: "1.5px solid rgba(255,255,255,0.2)", textAlign: "center" }}>
    <div style={{ font: `800 54px/1 ${H}`, color: MINT, textShadow: "0 0 30px rgba(254,205,133,0.45)" }}>{n}</div>
    <div style={{ fontSize: 21, fontWeight: 600, color: "#DCEFEC", marginTop: 10, lineHeight: 1.3 }}>{t}</div>
  </div>
);

/** Food & Agri Expo standee · 2 × 5 ft roll-up (960 × 2400 px; export at 6× for print). For customers: what Zarai Mandi
 *  prices and what they get. Bottom 70 px kept clear for the stand's base. Rates on the cards are illustrative. */
const ICON = (f: string) => `/src/icons/products/${f}`;
const BY = (dir: string, f: string) => `/src/icons/by-products/${dir}/${f}.png`;
function LiveCard({ icon, name, mandi, lo, hi, unit, up, change, shift }: { icon: string; name: string; mandi: string; lo: string; hi: string; unit: string; up: boolean; change: string; shift: number }) {
  return (
    <div style={{ marginLeft: shift, width: 700, borderRadius: 28, background: "#FFFFFF", padding: "16px 22px", display: "flex", alignItems: "center", gap: 20, boxShadow: "0 30px 60px -28px rgba(0,0,0,0.55)", boxSizing: "border-box" }}>
      <img src={ICON(icon)} alt="" style={{ width: 76, height: 76, borderRadius: 22, objectFit: "cover", background: C.tint, flex: "none" }} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, whiteSpace: "nowrap" }}>
          <span style={{ font: `800 26px ${H}`, color: C.ink }}>{name}</span>
          <span style={{ fontSize: 19, color: C.muted }}>· {mandi}</span>
          <span style={{ display: "flex", alignItems: "center", gap: 6, padding: "3px 10px", borderRadius: 999, background: "#FDECE6", color: C.red, font: `800 13px ${H}`, letterSpacing: 1 }}><span style={{ width: 8, height: 8, borderRadius: 999, background: C.red }} />LIVE</span>
        </div>
        <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginTop: 4, whiteSpace: "nowrap" }}>
          <span style={{ font: `800 34px ${H}`, color: C.ink }}>Rs {lo} – {hi}</span>
          <span style={{ fontSize: 18, color: C.hint }}>/ {unit}</span>
        </div>
      </div>
      <span style={{ padding: "10px 14px", borderRadius: 16, background: up ? C.tint : "#FDECE6", color: up ? C.green : C.red, font: `800 22px ${H}`, flex: "none" }}>{up ? "▲" : "▼"} {change}</span>
    </div>
  );
}
function Standee() {
  const families: [string, string][] = [["wheat200.png", "Wheat"], ["rice200.png", "Rice"], ["paddy200.png", "Paddy"], ["maize200.png", "Maize"], ["cotton200.png", "Cotton"],
    ["sugar200.png", "Sugar"], ["sesame200.png", "Sesame"], ["millet200.png", "Millet"], ["mustard200.png", "Mustard"], ["edible200.png", "Edible oils"],
    ["pulses200.png", "Pulses"], ["spices200.png", "Spices"], ["chillies200.png", "Chillies"], ["vegetables200.png", "Vegetables"], ["fruits200.png", "Fruits"],
    ["dryfruits200.png", "Dry fruits"], ["dates200.png", "Dates"], ["herbals200.png", "Herbs"], ["livestock200.png", "Livestock"], ["fertilizers.png", "Fertilizer"]];
  const chains: [string, string, string, [string, string][]][] = [
    ["wheat", "Wheat", "Wheat", [["Flour", "Flour"], ["Bran", "Bran"], ["Semolina", "Semolina"], ["Straw", "Straw"]]],
    ["cotton", "Lint-Cotton", "Cotton", [["Lint-Cotton", "Lint"], ["Cotton-Seed", "Seed"], ["Cotton-Seed-Oil", "Oil"], ["Cotton-Seed-Cake", "Cake"]]],
    ["sugar", "Sugarcane", "Sugarcane", [["Sugar", "Sugar"], ["Jaggery", "Jaggery"], ["Brown-Sugar", "Shakar"]]],
  ];
  const gets: [ReactNode, string][] = [[<Ic.clock key="a" size={38} />, "Live rates"], [<Ic.grid key="b" size={38} />, "Compare mandis"], [<Ic.calendar key="c" size={38} />, "Price history"],
    [<Ic.speaker key="d" size={38} />, "Urdu voice"], [<Ic.phone key="e" size={38} />, "SMS alerts"], [<Ic.video key="f" size={38} />, "Mandi videos"]];
  return (
    <div style={{ width: 960, height: 2400, background: "#FFFFFF", fontFamily: B, display: "flex", flexDirection: "column", overflow: "hidden" }}>
      {/* 1 · promise */}
      <div style={{ height: 290, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 12 }}>
        <img src="/assets/brand/logo-horizontal.png" alt="Zarai Mandi" data-hires style={{ height: 96, width: "auto" }} />
        <p style={{ font: `800 74px/1 ${H}`, color: C.ink, margin: "10px 0 0", letterSpacing: -1 }}>Every mandi rate. <span style={{ color: C.green }}>Live.</span></p>
        <p style={{ fontFamily: "'Noto Sans Arabic', sans-serif", fontSize: 36, fontWeight: 700, color: C.amber, margin: 0, direction: "rtl" }}>ہر منڈی کا ریٹ — لائیو</p>
      </div>
      {/* 2 · live rate tower */}
      <div style={{ position: "relative", height: 600, background: EMERALD, overflow: "hidden", padding: "34px 0 0", boxSizing: "border-box" }}>
        <div style={{ position: "absolute", inset: 0, background: `url(${PHOTO}) center 70% / cover`, opacity: 0.14 }} />
        <span style={{ position: "absolute", left: 92, top: 150, bottom: 60, width: 4, borderRadius: 4, background: "linear-gradient(180deg, rgba(254,205,133,0.9), rgba(254,205,133,0))" }} />
        <div style={{ position: "relative", display: "flex", flexDirection: "column", gap: 14, padding: "0 0 0 60px" }}>
          <span style={{ alignSelf: "flex-start", padding: "10px 22px", borderRadius: 999, background: "rgba(255,255,255,0.12)", border: "1.5px solid rgba(255,255,255,0.25)", color: "#FFFFFF", font: `800 20px ${H}`, letterSpacing: 2 }}>FROM 120+ MANDIS ACROSS PAKISTAN</span>
          <LiveCard icon="wheat200.png" name="Wheat" mandi="Okara" lo="4,050" hi="4,100" unit="40 kg" up change="50" shift={0} />
          <LiveCard icon="rice200.png" name="Rice 1121" mandi="Gujranwala" lo="9,300" hi="9,550" unit="40 kg" up change="120" shift={120} />
          <LiveCard icon="cotton200.png" name="Cotton" mandi="Multan" lo="8,200" hi="8,450" unit="40 kg" up={false} change="40" shift={40} />
          <LiveCard icon="maize200.png" name="Maize" mandi="Hasilpur" lo="2,800" hi="2,900" unit="40 kg" up change="25" shift={150} />
        </div>
        <span style={{ position: "absolute", right: 34, top: 48, fontSize: 15, color: "rgba(255,255,255,0.55)" }}>Sample rates</span>
      </div>
      {/* 3 · what we price */}
      <div style={{ height: 720, padding: "40px 50px 0", boxSizing: "border-box", textAlign: "center" }}>
        <p style={{ font: `800 46px ${H}`, color: C.ink, margin: 0 }}>From the field to the mill</p>
        <p style={{ fontSize: 24, color: C.muted, margin: "8px 0 0" }}><b style={{ color: C.green }}>20</b> families · <b style={{ color: C.green }}>290+</b> commodities & by-products</p>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(5, minmax(0, 1fr))", gap: "16px 10px", marginTop: 28 }}>
          {families.map(([f, n]) => (
            <div key={n} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8 }}>
              <img src={ICON(f)} alt="" style={{ width: 86, height: 86, borderRadius: 999, objectFit: "cover", background: C.tint, boxShadow: "0 10px 20px -14px rgba(8,68,62,0.6)" }} />
              <span style={{ font: `700 19px ${H}`, color: C.ink }}>{n}</span>
            </div>
          ))}
        </div>
      </div>
      {/* 4 · every by-product */}
      <div style={{ height: 340, background: "linear-gradient(180deg, #EEF6F4, #E2F0EE)", padding: "30px 50px 0", boxSizing: "border-box" }}>
        <p style={{ font: `800 34px ${H}`, color: C.ink, margin: 0, textAlign: "center" }}>Every by-product, priced too</p>
        <div style={{ display: "flex", flexDirection: "column", gap: 16, marginTop: 22 }}>
          {chains.map(([dir, src, name, outs]) => (
            <div key={name} style={{ display: "flex", alignItems: "center", gap: 14 }}>
              <span style={{ display: "flex", alignItems: "center", gap: 10, width: 230, flex: "none" }}>
                <img src={BY(dir, src)} alt="" style={{ width: 58, height: 58, borderRadius: 16, objectFit: "cover", background: "#FFFFFF" }} />
                <span style={{ font: `800 24px ${H}`, color: C.green }}>{name}</span>
              </span>
              <span style={{ font: `800 26px ${H}`, color: C.amber }}>→</span>
              {outs.map(([f, n]) => (
                <span key={n} style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 14px 6px 6px", borderRadius: 999, background: "#FFFFFF" }}>
                  <img src={BY(dir, f)} alt="" style={{ width: 40, height: 40, borderRadius: 999, objectFit: "cover" }} />
                  <span style={{ font: `700 19px ${H}`, color: C.ink }}>{n}</span>
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>
      {/* 5 · what you get */}
      <div style={{ height: 240, padding: "26px 40px 0", boxSizing: "border-box" }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(6, minmax(0, 1fr))", gap: 10 }}>
          {gets.map(([icon, t]) => (
            <div key={t} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10, textAlign: "center" }}>
              <span style={{ width: 76, height: 76, borderRadius: 24, background: C.tint, color: C.green, display: "flex", alignItems: "center", justifyContent: "center" }}>{icon}</span>
              <span style={{ font: `700 19px/1.2 ${H}`, color: C.ink }}>{t}</span>
            </div>
          ))}
        </div>
        <p style={{ fontSize: 22, color: C.muted, textAlign: "center", margin: "24px 0 0" }}>For <b style={{ color: C.ink }}>farmers</b> · <b style={{ color: C.ink }}>traders</b> · <b style={{ color: C.ink }}>millers</b> · <b style={{ color: C.ink }}>agri businesses</b></p>
      </div>
      {/* 6 · scan */}
      <div style={{ height: 210, background: C.deep, display: "flex", alignItems: "flex-start", gap: 26, padding: "26px 60px 0", boxSizing: "border-box" }}>
        <div style={{ width: 120, height: 120, borderRadius: 18, background: "#FFFFFF", border: `4px dashed ${MINT}`, display: "flex", alignItems: "center", justifyContent: "center", flex: "none", boxSizing: "border-box" }}>
          <span style={{ font: `800 15px ${H}`, color: C.muted, textAlign: "center", lineHeight: 1.3 }}>QR CODE<br />goes here</span>
        </div>
        <div style={{ flex: 1, paddingTop: 12 }}>
          <p style={{ font: `800 38px ${H}`, color: "#FFFFFF", margin: 0, whiteSpace: "nowrap" }}>Scan. Check today's rate.</p>
          <p style={{ fontSize: 22, fontWeight: 700, color: MINT, margin: "10px 0 0" }}>support@zaraimandi.com</p>
        </div>
        <img src="/assets/brand/logo-circle.png" alt="" data-hires style={{ width: 104, height: 104, borderRadius: 999, objectFit: "cover", objectPosition: "top", background: "#FFFFFF", flex: "none" }} />
      </div>
    </div>
  );
}

/** client mockups: the P4 rep app's key screens in phones, on a brand board (2600 wide) */
function Mockups() {
  const screens: [ReactNode, string, string][] = [
    [<Today key="t" />, "Today", "The whole day at a glance"],
    [<Forms key="f" />, "Forms", "Every product, in the app's order"],
    [<RateForm key="r" formKey="form-wheat" sample />, "Rate form", "Only verified fields, in reps' order"],
    [<Records key="rc" />, "Records & pay", "The month on a calendar, every rupee"],
    [<Videos key="v" />, "Mandi video", "+Rs 50 on days you send rates"],
  ];
  return (
    <div style={{ width: 2600, height: 1620, position: "relative", overflow: "hidden", background: "linear-gradient(135deg, #EEF6F4 0%, #F8FBFA 55%, #FFF6E6 100%)", fontFamily: B }}>
      <span style={{ position: "absolute", width: 900, height: 900, borderRadius: 999, right: -240, top: -380, background: "rgba(14,100,92,0.07)" }} />
      <span style={{ position: "absolute", width: 600, height: 600, borderRadius: 999, left: -200, bottom: -260, background: "rgba(254,205,133,0.22)" }} />
      <div style={{ position: "relative", display: "flex", alignItems: "flex-end", justifyContent: "space-between", padding: "80px 110px 0" }}>
        <div>
          <img src="/assets/brand/logo-horizontal.png" alt="Zarai Mandi" data-hires style={{ height: 70, width: "auto", display: "block" }} />
          <p style={{ font: `800 72px/1.05 ${H}`, color: C.ink, margin: "26px 0 0", letterSpacing: -1 }}>The Zarai Mandi rep app</p>
          <p style={{ fontSize: 28, color: C.muted, margin: "14px 0 0" }}>Daily mandi rates from the field — simple, offline-first and transparent.</p>
        </div>
        <div style={{ display: "flex", gap: 12, paddingBottom: 10 }}>
          {["Works offline", "Verified fields", "Paid monthly", "Urdu & English"].map((t) => <span key={t} style={{ padding: "12px 22px", borderRadius: 999, background: "#FFFFFF", border: `1.5px solid ${C.line}`, font: `700 21px ${H}`, color: C.green }}>{t}</span>)}
        </div>
      </div>
      <div style={{ position: "relative", display: "flex", gap: 56, padding: "70px 110px 0" }}>
        {screens.map(([el, t, x], i) => (
          <div key={t} style={{ marginTop: i % 2 ? 70 : 0, display: "flex", flexDirection: "column", alignItems: "center" }}>
            <Phone>{el}</Phone>
            <p style={{ font: `800 26px ${H}`, color: C.ink, margin: "26px 0 0" }}>{t}</p>
            <p style={{ fontSize: 19, color: C.muted, margin: "4px 0 0" }}>{x}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

/** soft round glow for dark boards */
const Glow = ({ x, y, size, color }: { x: number; y: number; size: number; color: string }) => (
  <span style={{ position: "absolute", left: x - size / 2, top: y - size / 2, width: size, height: size, borderRadius: 999, background: `radial-gradient(circle, ${color} 0%, rgba(0,0,0,0) 70%)` }} />
);
const Chip = ({ children, dark }: { children: ReactNode; dark?: boolean }) => (
  <span style={{ padding: "12px 22px", borderRadius: 999, background: dark ? "rgba(255,255,255,0.08)" : "#FFFFFF", border: `1.5px solid ${dark ? "rgba(255,255,255,0.18)" : C.line}`, font: `700 20px ${H}`, color: dark ? "#E6F2F0" : C.green, whiteSpace: "nowrap" }}>{children}</span>
);

/** Mockup 2 · Hero: dark premium board, one phone in front, two behind */
function MockupHero() {
  return (
    <div style={{ width: 1920, height: 1200, position: "relative", overflow: "hidden", background: "linear-gradient(140deg, #052F2B 0%, #08443E 45%, #0B5850 100%)", fontFamily: B }}>
      <Glow x={1350} y={560} size={1100} color="rgba(254,205,133,0.22)" />
      <Glow x={200} y={1150} size={800} color="rgba(46,174,104,0.18)" />
      <div style={{ position: "absolute", inset: 0, background: `url(${PHOTO}) center 70% / cover`, opacity: 0.06 }} />
      <div style={{ position: "absolute", left: 120, top: 150, width: 700 }}>
        <img src="/assets/brand/logo-circle.png" alt="" data-hires style={{ width: 96, height: 96, borderRadius: 999, objectFit: "cover", objectPosition: "top", background: "#FFFFFF" }} />
        <p style={{ font: `800 20px ${H}`, letterSpacing: 4, color: MINT, margin: "40px 0 0" }}>ZARAI MANDI · REP APP</p>
        <p style={{ font: `800 84px/1.02 ${H}`, color: "#FFFFFF", margin: "18px 0 0", letterSpacing: -1.5 }}>Rates from the field. <span style={{ color: MINT }}>Paid on time.</span></p>
        <p style={{ fontSize: 28, lineHeight: 1.45, color: "#BFE0DB", margin: "28px 0 0" }}>One simple app for mandi representatives — send today's rates in minutes, even without internet, and see every rupee you earn.</p>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 12, marginTop: 40 }}>
          <Chip dark>Works offline</Chip><Chip dark>Verified fields</Chip><Chip dark>Urdu & English</Chip>
        </div>
      </div>
      {/* phones: two behind, one in front */}
      <div style={{ position: "absolute", left: 1000, top: 250, opacity: 0.9 }}><Phone><Forms /></Phone></div>
      <div style={{ position: "absolute", left: 1460, top: 250, opacity: 0.9 }}><Phone><Records /></Phone></div>
      <div style={{ position: "absolute", left: 1230, top: 130, filter: "drop-shadow(0 60px 80px rgba(0,0,0,0.45))" }}><Phone><Today /></Phone></div>
    </div>
  );
}

/** Mockup 3 · Feature callouts: one Rate form phone with labelled lines */
function MockupFeatures() {
  // y = the feature's height on the phone (phone sits at x 746–1174)
  const left: [number, string, string][] = [[492, "Station, picked once", "for every item on the form"], [637, "Finished items fold away", "only what's left stays open"], [898, "Same as yesterday", "one tap fills both rates"]];
  const right: [number, string, string][] = [[424, "Saved on the phone", "sends itself when back online"], [787, "A rate type per item", "picked by the rep, never assumed"], [1064, "Send shows the count", "an empty form can't go"]];
  const Call = ({ y, t, x, side }: { y: number; t: string; x: string; side: "l" | "r" }) => (
    <div style={{ position: "absolute", top: y - 20, [side === "l" ? "right" : "left"]: 1920 - 600, width: 460, textAlign: side === "l" ? "right" : "left" } as CSSProperties}>
      <p style={{ font: `800 30px ${H}`, color: C.ink, margin: 0 }}>{t}</p>
      <p style={{ fontSize: 21, color: C.muted, margin: "4px 0 0" }}>{x}</p>
      {/* line from the text to the phone's edge, dot on the edge */}
      <span style={{ position: "absolute", top: 19, [side === "l" ? "right" : "left"]: -132, width: 120, height: 2, background: `linear-gradient(${side === "l" ? "90deg" : "270deg"}, rgba(14,100,92,0.15), ${C.green})` } as CSSProperties} />
      <span style={{ position: "absolute", top: 13, [side === "l" ? "right" : "left"]: -146, width: 14, height: 14, borderRadius: 999, background: MINT, border: `3px solid ${C.green}`, boxSizing: "border-box" } as CSSProperties} />
    </div>
  );
  return (
    <div style={{ width: 1920, height: 1200, position: "relative", overflow: "hidden", background: "linear-gradient(180deg, #FFFFFF 0%, #F1F8F6 100%)", fontFamily: B }}>
      <span style={{ position: "absolute", left: 1920 / 2 - 430, top: 120, width: 860, height: 860, borderRadius: 999, background: "radial-gradient(circle, rgba(14,100,92,0.12) 0%, rgba(14,100,92,0) 70%)" }} />
      <div style={{ position: "absolute", left: 0, right: 0, top: 60, textAlign: "center" }}>
        <p style={{ font: `800 20px ${H}`, letterSpacing: 4, color: C.green, margin: 0 }}>THE RATE FORM</p>
        <p style={{ font: `800 56px ${H}`, color: C.ink, margin: "10px 0 0", letterSpacing: -1 }}>Everything a rep needs. Nothing they don't.</p>
      </div>
      <div style={{ position: "absolute", left: 1920 / 2 - 214, top: 230 }}><Phone><RateForm formKey="form-wheat" sample /></Phone></div>
      {left.map(([y, t, x]) => <Call key={t} y={y} t={t} x={x} side="l" />)}
      {right.map(([y, t, x]) => <Call key={t} y={y} t={t} x={x} side="r" />)}
      <img src="/assets/brand/logo-horizontal.png" alt="Zarai Mandi" data-hires style={{ position: "absolute", left: 80, bottom: 60, height: 60, width: "auto" }} />
    </div>
  );
}

/** Mockup 4 · The flow: pick a product → send rates → get paid */
function MockupFlow() {
  const steps: [string, string, string, ReactNode][] = [
    ["01", "Pick a product", "Every product the app trades, in one list", <Forms key="f" />],
    ["02", "Send today's rates", "Saved on the phone — it sends by itself", <Today key="s" after="saved" />],
    ["03", "Get paid", "Every day and video, worked out openly", <Records key="p" />],
  ];
  return (
    <div style={{ width: 1920, height: 1200, position: "relative", overflow: "hidden", background: "#FFFFFF", fontFamily: B }}>
      <div style={{ position: "absolute", left: 0, top: 0, width: 1920, height: 640, background: "linear-gradient(120deg, #08443E 0%, #0E645C 60%, #12796F 100%)" }} />
      <div style={{ position: "absolute", left: 0, top: 640, width: 1920, height: 560, background: "linear-gradient(180deg, #FFF6E6, #FFFFFF)" }} />
      <Glow x={1700} y={80} size={700} color="rgba(254,205,133,0.25)" />
      <div style={{ position: "absolute", left: 110, top: 80, display: "flex", alignItems: "flex-end", justifyContent: "space-between", width: 1700 }}>
        <div>
          <p style={{ font: `800 20px ${H}`, letterSpacing: 4, color: MINT, margin: 0 }}>HOW IT WORKS</p>
          <p style={{ font: `800 64px ${H}`, color: "#FFFFFF", margin: "12px 0 0", letterSpacing: -1 }}>Three taps from the mandi to your wallet</p>
        </div>
        <img src="/assets/brand/logo-circle.png" alt="" data-hires style={{ width: 90, height: 90, borderRadius: 999, objectFit: "cover", objectPosition: "top", background: "#FFFFFF" }} />
      </div>
      <div style={{ position: "absolute", left: 150, top: 300, display: "flex", gap: 130 }}>
        {steps.map(([n, t, x, el]) => (
          <div key={n} style={{ display: "flex", flexDirection: "column", alignItems: "center", width: 460 }}>
            <div style={{ position: "relative" }}>
              <Phone crop={700}>{el}</Phone>
              <span style={{ position: "absolute", left: -36, top: -36, width: 92, height: 92, borderRadius: 999, background: MINT, color: C.deep, display: "flex", alignItems: "center", justifyContent: "center", font: `800 34px ${H}`, boxShadow: "0 18px 36px -14px rgba(0,0,0,0.45)" }}>{n}</span>
            </div>
            <p style={{ font: `800 34px ${H}`, color: C.ink, margin: "36px 0 0" }}>{t}</p>
            <p style={{ fontSize: 22, color: C.muted, margin: "8px 0 0", textAlign: "center" }}>{x}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

// ── Brand guidelines board ───────────────────────────────────────────────────
function Brand() {
  return (
    <BrandSheet s={{
      name: "Prototype 4 · Simple & transparent",
      tagline: "Built from the ops brief: plain big rows, honest numbers and a record of everything — rates keep working offline, every entry shows who sent it, and pay is worked out in the open.",
      principles: [["Say it plainly", "One job per row, big text, the rule written next to the number (Half day · 1–2 · Rs 25)."], ["Never lose a rate", "Everything saves on the phone first and sends itself — hollow arrow waits, filled arrow sent."], ["Show the receipts", "Records list every rate, who sent it (you or Ops), and how each rupee was earned."]],
      colors: [
        { name: "Zarai teal", hex: C.green, role: "Brand · actions, sent, full day" }, { name: "Deep teal", hex: C.deep, role: "Hero cards, emphasis" }, { name: "Amber", hex: C.amber, role: "Waiting, half day" }, { name: "Ops blue", hex: C.blue, role: "Sent by team" },
        { name: "Ink", hex: C.ink, role: "Text" }, { name: "Muted", hex: C.muted, role: "Secondary text" }, { name: "Page", hex: C.bg, role: "Background" }, { name: "Wheat gold", hex: C.gold, role: "Brand · highlights on teal" },
      ],
      type: TYPE(24), radii: [["Status", 999], ["Input", 12], ["Button", 14], ["Card", 18]],
      shadows: [["Card", "none"], ["Bar", "0 14px 30px -14px rgba(8,68,62,0.45)"]], spacing: [4, 8, 10, 14, 18, 24],
      ink: C.ink, muted: C.muted, accent: C.green, panel: C.bg, line: C.line, logo: "/assets/brand/logo-horizontal.png", mark: "/assets/brand/logo-circle.png",
      components: (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 18, alignItems: "start" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <button type="button" style={btn()}>Submit rates</button>
            <button type="button" style={btn("soft")}>Upload video</button>
            <button type="button" style={btn("ghost")}>From gallery</button>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}><Status state="sent" /><Status state="waiting" /><Status state="ops" /><Status state="todo" /></div>
            <div style={{ borderRadius: 12, overflow: "hidden", border: `1px solid ${C.line}` }}><OfflineBar count={2} /></div>
            <div style={{ display: "flex", gap: 8 }}><CnicFrame side="Front" done /><CnicFrame side="Back" done={false} /></div>
          </div>
          <div style={{ ...card, overflow: "hidden" }}>
            <Row icon={<Ic.doc size={20} />} t="Send rates" s="Maize is left for today" />
            <Row icon={<Ic.shield size={20} />} t="My documents" s="CNIC · verified" />
            <Row link={false} icon={<Ic.wallet size={19} />} t="12 Sep – 11 Oct 2026" s={`Paid · ${WALLET}`} right={<span style={{ font: `800 15px ${H}`, color: C.ink }}>{fmt(SEP_TOTAL)}</span>} />
          </div>
        </div>
      ),
      nav: <Nav active="Today" />,
    }} />
  );
}

export const P4: Record<string, () => React.ReactElement> = {
  obLang: ObLang, obRole: ObRole, obReg: ObReg, obOtp: ObOtp, obProfile: ObProfile, obCnic: ObCnic, obPending: ObPending,
  home: () => <Today />, homeDraft: () => <Today offline />, forms: Forms, records: () => <Records />, recordsSep: () => <Records start="sep" />, profile: Profile, form: () => <RateForm />,
  stations: () => <MyStations />, stationsPending: () => <MyStations pending />, stationRequest: StationRequest, stationRequested: StationRequested,
  submitted: Submitted, videos: Videos, cnic: Cnic, notifications: Notifications, sheetRateType: SheetRateType, sheetStation: () => <SheetStation />, modalSubmit: ModalSubmit, modalDiscard: ModalDiscard, sheetDay: () => <SheetDayLess n={dayOfKind("f")} />, sheetPayment: SheetPayment, toastSent: ToastSent, toastOnline: ToastOnline, toastUrdu: ToastUrdu, toastVideo: ToastVideo, pushReminder: PushReminder, videosFailed: VideosFailed, emptyRecords: EmptyRecords, cnicRetake: CnicRetake, camera: Camera, cameraDoc: CameraDoc, sheetGallery: SheetGallery, edit: EditProfile, terms: Terms, addCommodity: AddCommodity, brand: Brand, standee: Standee, mockups: Mockups, mockupHero: MockupHero, mockupFeatures: MockupFeatures, mockupFlow: MockupFlow,
  sentView: () => <SentView />, sentViewOps: () => <SentView ops />, sentViewWaiting: () => <SentView waiting />, formOpen: () => <RateForm open />, formCheck: () => <RateForm check />, guide1: () => <Guide step={1} />, guide2: () => <Guide step={2} />, guide3: () => <Guide step={3} />, toastSaved: ToastSaved, formErrors: () => <RateForm errors />,
  obLogin: ObLogin, obLoginOtp: ObLoginOtp, obOtpWrong: ObOtpWrong, modalLogout: ModalLogout,
  sheetPaymentPending: SheetPaymentPending, sheetPaymentHeld: SheetPaymentHeld, payslip: () => <Payslip month="sep" />, payslipOct: () => <Payslip month="oct" />, sheetDayHalf: () => <SheetDayLess n={dayOfKind("h")} />, sheetDayMissed: () => <SheetDayLess n={dayOfKind("a")} />,
  emptyNotifications: EmptyNotifications, emptyVideos: EmptyVideos,
};
for (const t of TILES_F) {
  if (t.type === "product") P4[t.key] = () => <RateForm formKey={t.key} />;
  else { P4[t.key] = () => <GroupForms groupKey={t.key} />; for (const f of t.forms ?? []) P4[f.key!] = () => <RateForm formKey={f.key} />; }
}
// each product's own full form (exported full length; product tiles open it in the Figma prototype)
for (const k of Object.keys(FORM_BY_KEY)) P4["cards-" + k.slice(5)] = () => <RateForm formKey={k} sample={false} />;
// beside each product's form on the canvas: every dropdown and its values, as in the Excel sheet
for (const k of Object.keys(FORM_BY_KEY)) P4["values-" + k.slice(5)] = () => <DropdownValues formKey={k} />;
