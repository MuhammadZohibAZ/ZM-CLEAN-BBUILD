// Rep accounts for the P4 live app: the six reps whose rates are in the submissions sheet (rep-payment-sheet.xlsx,
// 11–21 Oct 2026 → p4-submissions.json), with their pay lines, phone and wallet from Zarai Mandi's reps payment sheet
// for 12 Sep – 11 Oct 2026. Each pay line is one station × one category: `full` is what the line pays for a full
// month, `sep` what it was paid for 12 Sep – 11 Oct. `sheet` is the rep's name as the submissions sheet writes it,
// `alias` other spellings of a station there ("Yazman Mandi", "Bunner", "RYK").
import { liveRep } from "../lib/repLive";

export type RepLine = { station: string; cat: "Grain" | "Fertilizer" | "Kiryana"; full: number; sep: number; alias?: string[];
  // 12 Sep - 11 Oct from the sheet's formula: Rs a mark, rate days, video days, working days with no rate (and reason)
  sepMarks?: { rate: number | null; rates: number; videos: number; missed: Record<string, string>; amount: number | null } };
export type Rep = {
  code: string; name: string; first: string; initials: string; phone: string; wallet: "JazzCash" | "Easypaisa";
  title: string; province: string; sheet: string; lines: RepLine[]; last: number; lastWhy: string;
};

export const REPS: Rep[] = [
  { code: "538", name: "Inam", first: "Inam", initials: "I", phone: "0301 7714341", wallet: "JazzCash", title: "Inam", province: "Punjab", sheet: "Inam",
    lines: [{ station: "Bahawalpur", cat: "Grain", full: 2500, sep: 2500, alias: ["Bahwalpur"], sepMarks: {"rate": 50, "rates": 25, "videos": 25, "missed": {}, "amount": 2500}}, { station: "Bahawalpur", cat: "Fertilizer", full: 1250, sep: 1250, alias: ["Bahwalpur"], sepMarks: {"rate": 50, "rates": 25, "videos": 0, "missed": {}, "amount": 1250}}], last: 4050, lastWhy: "" },
  { code: "536", name: "Farhan", first: "Farhan", initials: "F", phone: "0332 6128061", wallet: "JazzCash", title: "Farhan", province: "Punjab", sheet: "Farhan",
    lines: [{ station: "Toba Tek Singh", cat: "Grain", full: 3430, sep: 3430, sepMarks: {"rate": 70, "rates": 25, "videos": 24, "missed": {}, "amount": 3430}}, { station: "Gojra", cat: "Grain", full: 1250, sep: 1250, sepMarks: {"rate": 50, "rates": 25, "videos": 0, "missed": {}, "amount": 1250}}, { station: "Sargodha", cat: "Grain", full: 1250, sep: 1250, sepMarks: {"rate": 50, "rates": 25, "videos": 0, "missed": {}, "amount": 1250}}, { station: "Toba Tek Singh", cat: "Fertilizer", full: 1250, sep: 1250, sepMarks: {"rate": 50, "rates": 25, "videos": 0, "missed": {}, "amount": 1250}}], last: 7250, lastWhy: "" },
  { code: "535", name: "Imran", first: "Imran", initials: "I", phone: "0303 0732034", wallet: "JazzCash", title: "Imran", province: "Punjab", sheet: "Imran",
    lines: [{ station: "Yazman", cat: "Grain", full: 1250, sep: 1250, alias: ["Yazman Mandi"], sepMarks: {"rate": 50, "rates": 25, "videos": 0, "missed": {}, "amount": 1250}}, { station: "Rahim Yar Khan", cat: "Grain", full: 1250, sep: 1250, alias: ["Rahimyarkhan", "RYK"], sepMarks: {"rate": 50, "rates": 25, "videos": 0, "missed": {}, "amount": 1250}}, { station: "Rahim Yar Khan", cat: "Fertilizer", full: 1250, sep: 1250, alias: ["Rahimyarkhan", "RYK"], sepMarks: {"rate": 50, "rates": 25, "videos": 1, "missed": {}, "amount": 1300}}], last: 3800, lastWhy: "" },
  { code: "500", name: "Tanveer Hussain", first: "Tanveer", initials: "TH", phone: "0305 6897257", wallet: "JazzCash", title: "Tanveer Hussain", province: "Punjab", sheet: "Tanveer",
    lines: [{ station: "Chowk Munda", cat: "Grain", full: 1250, sep: 1250, sepMarks: {"rate": 50, "rates": 25, "videos": 0, "missed": {}, "amount": 1250}}, { station: "Chowk Munda", cat: "Fertilizer", full: 1250, sep: 1250, sepMarks: {"rate": 50, "rates": 25, "videos": 0, "missed": {}, "amount": 1250}}], last: 2700, lastWhy: "" },
  { code: "516", name: "Muhammad Sabique", first: "Sabique", initials: "MS", phone: "0300 9313029", wallet: "JazzCash", title: "Muhammad Sabique", province: "Sindh", sheet: "Sabiq",
    lines: [{ station: "Pano Aqil", cat: "Grain", full: 2500, sep: 2500, sepMarks: {"rate": 50, "rates": 25, "videos": 25, "missed": {}, "amount": 2500}}, { station: "Pano Aqil", cat: "Kiryana", full: 1250, sep: 1200, sepMarks: {"rate": 50, "rates": 24, "videos": 0, "missed": {"2026-09-13": ""}, "amount": 1200}}, { station: "Pano Aqil", cat: "Fertilizer", full: 1250, sep: 1150, sepMarks: {"rate": 50, "rates": 23, "videos": 0, "missed": {"2026-09-13": "", "2026-09-17": ""}, "amount": 1150}}], last: 600, lastWhy: "He joined after umrah" },
  { code: "564", name: "Zakir Rehman", first: "Zakir", initials: "ZR", phone: "0340 9465734", wallet: "Easypaisa", title: "Hussain Rehman", province: "KPK", sheet: "Zakir",
    lines: [{ station: "Buner", cat: "Grain", full: 1250, sep: 1250, alias: ["Bunner"], sepMarks: {"rate": 50, "rates": 25, "videos": 0, "missed": {}, "amount": 1250}}], last: 1350, lastWhy: "" },
];

const KEY = "zm-rep";
// ?rep=536 opens the app as that rep (previews and screenshots); otherwise whoever logged in on this phone
const read = () => { const q = new URLSearchParams(location.search).get("rep"); if (q) return q; try { return localStorage.getItem(KEY); } catch { return null; } };
/** the rep logged in on this phone: the backend account when there is one (lib/repLive.ts), else a sample rep (Inam by default) */
const sampleAsked = new URLSearchParams(location.search).has("rep");
export const REP: Rep = (!sampleAsked && liveRep()) || REPS.find((r) => r.code === read()) || REPS[0];
/** log in as another rep: the app reloads so every screen is built from that rep's data */
export function logInAs(code: string, start = "home") {
  try { localStorage.setItem(KEY, code); } catch { /* private window: stays on the default rep */ }
  const q = new URLSearchParams(location.search);
  q.set("start", start); q.set("nosplash", "1"); q.delete("rep");
  location.search = q.toString();
}
/** a phone number typed on the login screen → the rep it belongs to */
export const repByPhone = (typed: string) => { const d = typed.replace(/\D/g, "").replace(/^92/, "0").replace(/^(?=3)/, "0"); return REPS.find((r) => r.phone.replace(/\D/g, "") === d); };
