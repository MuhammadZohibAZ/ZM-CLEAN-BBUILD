// The settings the admin panel controls (app_settings, db/admin.sql), for the backend's own rules:
// trial lengths, how much history a trial shows, video pay. Cached for 30 s so each request stays cheap.
import { all } from "./db.js";

let cache = null;
let at = 0;
export async function settings() {
  if (!cache || Date.now() - at > 30_000) {
    cache = Object.fromEntries((await all("SELECT key, value FROM app_settings")).map((r) => [r.key, r.value]));
    at = Date.now();
  }
  return cache;
}
export const forgetSettings = () => { cache = null; };

const num = (v, d) => (Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : d);
export const accountTrialDays = async () => num((await settings()).trial?.account_days, 2);
export const productTrialDays = async () => num((await settings()).trial?.product_days, 2);
export const trialHistoryDays = async () => num((await settings()).trial?.history_days, 7) || 7;
export const videoPay = async () => num((await settings()).rep?.video_pay, Number(process.env.VIDEO_PAY || 50));
