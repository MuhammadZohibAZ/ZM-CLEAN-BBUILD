import { Router } from "express";
import crypto from "node:crypto";
import { M, insert, out, tx } from "../db.js";
import { auth, emailOk, fail, h, later, need, newSession, now, phonePk, randomToken, sha } from "../http.js";
import { SANDBOX, sendCode, verifyGoogle } from "../providers.js";
import { createRepProfile } from "../repProfile.js";
import { placeId } from "../places.js";
import { accountTrialDays } from "../settings.js";
import { escapeRegex } from "../http.js";

const r = Router();
// the new account's trial length is set in the admin panel (App settings → Free trials)
const isDev = SANDBOX;
const FIELD = { phone: "phone", email: "email", google: "google_sub" };

export const target = (b) => (b.phone ? { kind: "phone", value: phonePk(b.phone) } : { kind: "email", value: emailOk(need(b.email, "phone or email")) });
const findUser = (kind, value) => M.User.findOne({ [FIELD[kind]]: value, status: { $ne: "deleted" } }).lean();

async function signedIn(res, user) {
  if (user.status === "blocked") fail(403, "this account is blocked, contact Zarai Mandi");
  if (user.status === "deactivated") await M.User.updateOne({ _id: user._id }, { $set: { status: "active" } });
  const token = await newSession(user._id);
  res.json({ registered: true, token, user: out(await M.User.findById(user._id).lean()) });
}

export async function useCode(value, code) {
  const otp = await M.OtpCode.findOne({ target: value, used_at: null, expires_at: { $gt: new Date() } }).sort({ created_at: -1, _id: -1 }).lean();
  if (!otp) fail(401, "code expired, ask for a new one");
  if (otp.attempts >= 5) fail(429, "too many wrong tries, ask for a new code");
  if (otp.code_hash !== sha(need(code, "code"))) {
    await M.OtpCode.updateOne({ _id: otp._id }, { $inc: { attempts: 1 } });
    fail(401, "wrong code");
  }
  await M.OtpCode.updateOne({ _id: otp._id }, { $set: { used_at: new Date() } });
}

async function needsSignup(res, kind, value, extra = {}) {
  const token = randomToken();
  await M.SignupToken.create([{ token, kind, value, email: extra.email ?? null, expires_at: later(30) }]);
  res.json({ registered: false, signup_token: token, ...extra });
}

r.post("/otp", h(async (req, res) => {
  const t = target(req.body);
  const recent = await M.OtpCode.countDocuments({ target: t.value, created_at: { $gt: new Date(Date.now() - 10 * 60_000) } });
  if (recent >= 5) fail(429, "too many codes, try again in 10 minutes");
  const digits = Number(req.body.digits) === 4 ? 4 : 6;
  const code = String(crypto.randomInt(10 ** (digits - 1), 10 ** digits));
  await M.OtpCode.create([{ target: t.value, code_hash: sha(code), expires_at: later(5) }]);
  await sendCode(t.value, code);
  res.json({ ok: true, expires_in: 300, ...(isDev && { code }) });
}));

r.post("/verify", h(async (req, res) => {
  const t = target(req.body);
  await useCode(t.value, req.body.code);
  const user = await findUser(t.kind, t.value);
  user ? await signedIn(res, user) : await needsSignup(res, t.kind, t.value);
}));

r.post("/google", h(async (req, res) => {
  const g = await verifyGoogle(need(req.body.id_token, "id_token"));
  if (!g) fail(401, "Google sign-in failed");
  const user = (await findUser("google", g.sub)) ?? (g.email && (await findUser("email", g.email)));
  if (user) {
    if (!user.google_sub) await M.User.updateOne({ _id: user._id }, { $set: { google_sub: g.sub } });
    return signedIn(res, user);
  }
  await needsSignup(res, "google", g.sub, { email: g.email, name: g.name });
}));

r.post("/register", h(async (req, res) => {
  const b = req.body;
  const st = await M.SignupToken.findOne({ token: need(b.signup_token, "signup_token"), expires_at: { $gt: new Date() } }).lean();
  if (!st) fail(401, "verification expired, sign in again");
  const role = b.role === "rep" ? "rep" : "customer";
  const phone = st.kind === "phone" ? st.value : b.phone ? phonePk(b.phone) : null;
  const email = st.kind === "email" ? st.value : st.email;
  const name = String(need(b.name, "name")).trim();

  const user = await tx(async () => {
    const locationId = b.location_id ?? (await placeId(b.city, b.district, b.province));
    const u = await insert(M.User, {
      role, name, phone, email: email ?? null, google_sub: st.kind === "google" ? st.value : null,
      occupation: b.occupation ?? b.profession ?? null, location_id: locationId == null ? null : Number(locationId),
      lang: b.lang === "en" ? "en" : "ur",
      trial_ends_at: role === "customer" ? later((await accountTrialDays()) * 24 * 60) : null,
    });
    if (role === "rep") await createRepProfile(u._id, phone, b.rep);
    for (const p of Array.isArray(b.products) ? b.products : []) {
      const c = await M.Commodity.findOne({
        $or: [{ _id: Number.isInteger(Number(p)) ? Number(p) : 0 }, { name: new RegExp(`^${escapeRegex(String(p))}$`, "i") }],
      }, { _id: 1 }).sort({ _id: 1 }).lean();
      if (c) await M.Favorite.updateOne({ user_id: u._id, commodity_id: c._id }, { $setOnInsert: { user_id: u._id, commodity_id: c._id, location_id: null, created_at: new Date() } }, { upsert: true });
    }
    await M.SignupToken.deleteOne({ token: st.token });
    return M.User.findById(u._id).lean();
  });
  res.status(201).json({ token: await newSession(user._id), user: out(user) });
}));

/** A test rep for this phone, for demos and test runs (SANDBOX only): no code, no CNIC. It is an approved rep with
 * a Grain and a Fertilizer station at the given city, so rates sent from the rep app go to the admin panel for
 * approval like any rep's, and from there to the customer app. The same phone gets the same test rep back. The
 * admin panel shows them as "(test)" with code ZM-T…. */
r.post("/test-rep", h(async (req, res) => {
  if (!SANDBOX) fail(403, "test reps are only available in sandbox");
  const device = String(req.body?.device_id ?? "").replace(/[^A-Za-z0-9-]/g, "").slice(0, 64);
  if (device.length < 8) fail(400, "device_id is required");
  const email = `test-rep-${device.toLowerCase()}@test.zaraimandi.pk`;
  let user = await M.User.findOne({ email, status: { $ne: "deleted" } }).lean();
  if (!user) {
    const name = `${String(req.body?.name ?? "").trim().slice(0, 40) || "Guest Rep"} (test)`;
    const city = String(req.body?.city ?? "").trim();
    const found = city && (await M.Location.findOne({ name: new RegExp(`^${escapeRegex(city)}$`, "i") }, { _id: 1 }).sort({ kind: -1, _id: 1 }).lean());
    const loc = found?._id ?? (await M.Location.findOne({ kind: "mandi", name: "Lahore" }, { _id: 1 }).lean())?._id
      ?? (await M.Location.findOne({ kind: "mandi" }, { _id: 1 }).sort({ _id: 1 }).lean())?._id ?? null;
    user = await tx(async () => {
      const u = await insert(M.User, { role: "rep", name, email, occupation: "test", location_id: loc, lang: "en" });
      await M.RepProfile.create([{ user_id: u._id, status: "active", code: `ZM-T${u._id}`, wallet: "JazzCash", account_title: name, verified_at: now(), terms_accepted_at: now() }]);
      if (loc != null) for (const category of ["Grain", "Fertilizer"]) await insert(M.RepAssignment, { rep_id: u._id, location_id: loc, category });
      return u;
    });
  }
  if (user.status !== "active") fail(403, "this test rep is blocked");
  res.status(201).json({ token: await newSession(user._id), user: out(user), test: true });
}));

r.post("/logout", auth(), h(async (req, res) => {
  await M.Session.deleteOne({ token: req.token });
  if (req.body?.push_token) await M.PushToken.deleteOne({ token: req.body.push_token });
  res.json({ ok: true });
}));

export default r;
