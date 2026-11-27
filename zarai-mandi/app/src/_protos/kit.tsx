// Shared pieces for the Figma redesign prototypes (P2, P3). Dev-only: rendered by _rep-preview.html?proto=…
// The data mirrors the Prototype 1 captures (seed=1) so every variant shows the same rep, day and numbers.
import type { CSSProperties, ReactNode } from "react";
import { ProductIcon } from "../customer-face/components/ProductIcon";
import { getProductPngIcon } from "../customer-face/shared/data/productPngIcons";
import tilesJson from "./repTiles.json";

export const PHOTO = "/assets/backgrounds/band_punjab.jpg";
export const TILES = tilesJson as { slug: string; en: string; ur: string; group: string; icon: string; count: number }[];
export const tile = (slug: string) => TILES.find((t) => t.slug === slug)!;
export const GROUPS = ["Grains", "Fruits", "Vegetables", "Livestock", "Agri Inputs", "Dry Fruits", "Herbals", "Kiryana"];

export const DATA = {
  name: "Muhammad Arif",
  first: "Arif",
  phone: "03001234567",
  mandi: "Pakpattan Mandi",
  city: "Pakpattan",
  province: "Punjab",
  date: "Thursday 1 October",
  goal: 3,
  done: 2,
  earnedToday: 0,
  week: 200,
  month: 200,
  attendanceDays: 2,
  videos: 3,
  referrals: 0,
  ratesSent: 50,
  forms: 26,
  // the rep's commodities and today's state
  mine: [
    { slug: "wheat", sent: true, range: "4050 – 4100", last: "4000 – 4080" },
    { slug: "chillies", sent: true, range: "5200 – 5600", last: "5150 – 5500" },
    { slug: "rice", sent: false, range: "", last: "9300 – 9500" },
    { slug: "maize", sent: false, range: "", last: "2800 – 2900" },
  ],
  // Mon..Sun of this week (Rs)
  weekBars: [10, 100, 100, 30, 0, 0, 0],
  // days 1..31 of the month: 2 = paid, 1 = under 3 commodities, 0 = nothing
  monthDays: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 2, 1],
  history: [
    { title: "Attendance · Wednesday", note: "3 commodities sent", amount: 50 },
    { title: "Mandi video · Wednesday", note: "Uploaded 03:13 PM", amount: 50 },
    { title: "Attendance · Tuesday", note: "3 commodities sent", amount: 50 },
    { title: "Mandi video · Tuesday", note: "Uploaded 03:13 PM", amount: 50 },
  ],
  videoList: [
    { day: "Yesterday", time: "03:13 PM" },
    { day: "Tuesday 29 September", time: "03:13 PM" },
    { day: "Saturday 26 September", time: "03:13 PM" },
  ],
  formItems: ["Flour", "Flour Special", "Maida", "Semolina", "Sorghum", "Bran", "Wheat (desi)", "Wheat (imported)"],
  rateTypes: ["Broker", "Wholesale", "Retail", "Mandi", "Ex-Mill"],
  terms: [
    "Rates you submit must be the real rates you saw in your mandi on that day.",
    "Your account is for you only. Do not share your login with anyone.",
    "Zarai Mandi may check, correct or remove a rate that looks wrong.",
    "Repeated false rates can lead to your account being suspended.",
    "You can ask to deactivate or delete your account at any time.",
  ],
};

export function Img({ slug, size = 44, style }: { slug: string; size?: number; style?: CSSProperties }) {
  const t = tile(slug);
  return <ProductIcon name={t.icon} vertical={t.group} size={size} style={style} src={getProductPngIcon(t.icon)} />; // the customer app's PNG when it has one
}

// A phone-sized screen: header (fixed), body (scrolls), footer (fixed)
// Motion used by the prototypes. Every keyframe animates *into* the resting layout, so a frozen
// (or exported) screen shows the final state. ?freeze=… pauses every animation at that second (GIF frames).
export const MOTION_CSS = `
@keyframes p-rise { from { opacity: 0; transform: translateY(16px); } }
@keyframes p-slide { from { opacity: 0; transform: translateX(40px); } }
@keyframes p-pop { 0% { opacity: 0; transform: scale(0.6); } 70% { transform: scale(1.06); } }
@keyframes p-float { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-6px); } }
@keyframes p-flip { from { opacity: 0; transform: perspective(900px) rotateY(-85deg); } }
@keyframes p-tilt { 0%, 100% { transform: perspective(900px) rotateX(5deg) rotateY(-9deg); } 50% { transform: perspective(900px) rotateX(-4deg) rotateY(9deg); } }
@keyframes p-coin { from { transform: perspective(600px) rotateY(0deg); } to { transform: perspective(600px) rotateY(360deg); } }
@keyframes p-shine { from { transform: translateX(-120%) skewX(-18deg); } to { transform: translateX(220%) skewX(-18deg); } }
@keyframes p-ring { 0% { transform: scale(0.8); opacity: 0.7; } 100% { transform: scale(1.7); opacity: 0; } }
@keyframes p-fill { from { transform: scaleX(0); } }
.p-rise { animation: p-rise 0.55s cubic-bezier(0.2, 0.8, 0.2, 1) both; }
.p-slide { animation: p-slide 0.6s cubic-bezier(0.2, 0.8, 0.2, 1) both; }
.p-pop { animation: p-pop 0.6s cubic-bezier(0.2, 0.8, 0.2, 1) both; }
.p-float { animation: p-float 4s ease-in-out infinite; }
.p-flip { animation: p-flip 0.8s cubic-bezier(0.2, 0.8, 0.2, 1) both; transform-origin: left center; }
.p-tilt { animation: p-tilt 6s ease-in-out infinite; transform-style: preserve-3d; }
.p-coin { animation: p-coin 2.4s linear infinite; }
.p-shine { animation: p-shine 3s ease-in-out infinite; }
.p-ring { animation: p-ring 1.8s ease-out infinite; }
.p-fill { animation: p-fill 0.9s cubic-bezier(0.2, 0.8, 0.2, 1) both; transform-origin: left center; }
`;
const q = typeof location !== "undefined" ? new URLSearchParams(location.search) : new URLSearchParams();
const FREEZE = q.get("freeze");
const STILL = q.get("dump") ? "*, *::before, *::after { animation: none !important; transition: none !important; }" : FREEZE !== null ? `*, *::before, *::after { animation-delay: -${FREEZE}s !important; animation-play-state: paused !important; }` : "";
export const Motion = () => <style>{MOTION_CSS + STILL}</style>;
/** stagger helper: style={d(3)} delays an entrance animation by 3 steps */
export const d = (i: number): CSSProperties => ({ animationDelay: `${i * 70}ms` });

export function Screen({ bg, head, foot, children, bodyStyle }: { bg: string; head?: ReactNode; foot?: ReactNode; children: ReactNode; bodyStyle?: CSSProperties }) {
  return (
    <div data-screen style={{ width: 400, height: 817, background: bg, display: "flex", flexDirection: "column", overflow: "hidden", position: "relative" }}>
      <Motion />
      {head}
      <div data-body style={{ flex: 1, minHeight: 0, overflowY: "auto", ...bodyStyle }}>{children}</div>
      {foot}
    </div>
  );
}

// ── icons (stroke, 24 grid) ─────────────────────────────────────────────────
type IP = { size?: number; color?: string; sw?: number; fill?: string };
const I = (d: ReactNode) => ({ size = 20, color = "currentColor", sw = 1.9, fill = "none" }: IP) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill={fill} stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">{d}</svg>
);
export const Ic = {
  home: I(<><path d="M3 10.5 12 3l9 7.5" /><path d="M5 9.5V20h14V9.5" /><path d="M10 20v-6h4v6" /></>),
  grid: I(<><rect x="3.5" y="3.5" width="7" height="7" rx="2" /><rect x="13.5" y="3.5" width="7" height="7" rx="2" /><rect x="3.5" y="13.5" width="7" height="7" rx="2" /><rect x="13.5" y="13.5" width="7" height="7" rx="2" /></>),
  wallet: I(<><rect x="3" y="6" width="18" height="14" rx="3" /><path d="M3 10h18" /><path d="M16 15h2" /><path d="M6 6l9-3 1.5 3" /></>),
  user: I(<><circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" /></>),
  video: I(<><rect x="2.5" y="6" width="13" height="12" rx="2.5" /><path d="m15.5 10 6-3.5v11l-6-3.5" /></>),
  play: I(<path d="M8 5.5v13l11-6.5z" />),
  gift: I(<><rect x="3" y="8" width="18" height="5" rx="1.5" /><path d="M5 13v8h14v-8" /><path d="M12 8v13" /><path d="M12 8c-2-4-6-4-6-1.5S9 8 12 8c3 0 6-1 6-1.5S14 4 12 8z" /></>),
  search: I(<><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></>),
  star: I(<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9z" />),
  chev: I(<path d="m9 5 7 7-7 7" />),
  back: I(<path d="m15 5-7 7 7 7" />),
  check: I(<path d="m5 12.5 4.5 4.5L19 7.5" />),
  mic: I(<><rect x="9" y="3" width="6" height="12" rx="3" /><path d="M5 11a7 7 0 0 0 14 0" /><path d="M12 18v3" /></>),
  globe: I(<><circle cx="12" cy="12" r="9" /><path d="M3 12h18" /><path d="M12 3c3 3.5 3 14.5 0 18c-3-3.5-3-14.5 0-18z" /></>),
  shield: I(<><path d="M12 3 4.5 6v6c0 4.5 3.2 7.8 7.5 9 4.3-1.2 7.5-4.5 7.5-9V6z" /><path d="m9 12 2 2 4-4" /></>),
  doc: I(<><path d="M6 3h8l4 4v14H6z" /><path d="M14 3v4h4" /><path d="M9 12h6M9 16h6" /></>),
  trash: I(<><path d="M4 7h16" /><path d="M9 7V4h6v3" /><path d="M6 7l1 14h10l1-14" /></>),
  logout: I(<><path d="M15 4h4v16h-4" /><path d="M10 8l-4 4 4 4" /><path d="M6 12h10" /></>),
  camera: I(<><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></>),
  plus: I(<path d="M12 5v14M5 12h14" />),
  x: I(<path d="M6 6l12 12M18 6 6 18" />),
  clock: I(<><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>),
  phone: I(<><rect x="7" y="2.5" width="10" height="19" rx="2.5" /><path d="M11 18.5h2" /></>),
  pin: I(<><path d="M12 21s-7-6.5-7-12a7 7 0 0 1 14 0c0 5.5-7 12-7 12z" /><circle cx="12" cy="9" r="2.5" /></>),
  eye: I(<><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></>),
  speaker: I(<><path d="M4 9h4l5-4v14l-5-4H4z" /><path d="M17 9a4 4 0 0 1 0 6" /></>),
  share: I(<><circle cx="6" cy="12" r="2.5" /><circle cx="18" cy="6" r="2.5" /><circle cx="18" cy="18" r="2.5" /><path d="m8.2 10.8 7.6-3.6M8.2 13.2l7.6 3.6" /></>),
  bolt: I(<path d="M13 2 4 14h7l-1 8 9-12h-7z" />),
  calendar: I(<><rect x="3.5" y="5" width="17" height="15" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /></>),
  edit: I(<><path d="M4 20h4L19 9l-4-4L4 16z" /><path d="m13.5 6.5 4 4" /></>),
  help: I(<><circle cx="12" cy="12" r="9" /><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .9-1 1.7" /><path d="M12 17h.01" /></>),
  whatsapp: I(<><path d="M4 20l1.3-4A8 8 0 1 1 8 18.7z" /><path d="M9 9.5c0 3 2.5 5.5 5.5 5.5l1-1.5-2-1-1 .8c-1-.5-1.8-1.3-2.3-2.3l.8-1-1-2z" /></>),
};

export const fmt = (n: number) => "Rs " + n.toLocaleString("en-PK");
