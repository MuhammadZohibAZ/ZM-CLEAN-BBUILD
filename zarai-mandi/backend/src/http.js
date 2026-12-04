import crypto from "node:crypto";
import { M, out } from "./db.js";

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
export const fail = (status, message) => { throw new HttpError(status, message); };

export const h = (fn) => async (req, res, next) => {
  try { await fn(req, res, next); } catch (e) { next(e); }
};

export const now = () => new Date();
export const later = (min) => new Date(Date.now() + min * 60_000);
/** today's date in Pakistan (UTC+5, no daylight saving) */
export const today = () => new Date(Date.now() + 5 * 3_600_000).toISOString().slice(0, 10);
/** the moment a Pakistan day starts */
export const pkDayStart = (day) => new Date(`${day}T00:00:00+05:00`);
export const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** case-insensitive "contains" (the old ILIKE '%q%') */
export const contains = (q) => new RegExp(escapeRegex(String(q ?? "").trim()), "i");
export const sha = (s) => crypto.createHash("sha256").update(String(s)).digest("hex");
export const randomToken = () => crypto.randomBytes(24).toString("hex");

export function phonePk(v) {
  const d = String(v ?? "").replace(/\D/g, "").replace(/^(92|0)/, "");
  if (!/^3\d{9}$/.test(d)) fail(400, "phone must be a Pakistani mobile number");
  return "+92" + d;
}
export function emailOk(v) {
  const e = String(v ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) fail(400, "invalid email");
  return e;
}
export const need = (v, name) => (v === undefined || v === null || v === "" ? fail(400, `${name} is required`) : v);
export const id = (v, name = "id") => {
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1 || n > 2147483647) fail(400, `${name} must be a number`);
  return n;
};

export async function newSession(userId) {
  const token = randomToken();
  await M.Session.create([{ token, user_id: userId, expires_at: later(60 * 24 * 60) }]);
  return token;
}

/** the signed-in user (and their rep status), or null */
async function sessionUser(token) {
  if (!token) return null;
  const s = await M.Session.findOne({ token, expires_at: { $gt: new Date() } }).lean();
  if (!s) return null;
  const u = await M.User.findOne({ _id: s.user_id, status: "active" }).lean();
  if (!u) return null;
  const p = await M.RepProfile.findOne({ user_id: u._id }, { status: 1 }).lean();
  return { ...out(u), rep_status: p?.status ?? null };
}

export const auth = (...roles) => h(async (req, _res, next) => {
  const token = (req.headers.authorization || "").replace(/^Bearer /, "");
  const user = await sessionUser(token);
  if (!user) fail(401, "sign in");
  if (roles.includes("rep") && (!user.rep_status || user.rep_status === "blocked")) fail(403, "not a representative account");
  req.user = user;
  req.token = token;
  next();
});

export const optionalAuth = (req, res, next) => (req.headers.authorization ? auth()(req, res, next) : next());
