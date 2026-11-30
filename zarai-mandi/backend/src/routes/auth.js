import { Router } from "express";
import crypto from "node:crypto";
import { one, run, tx } from "../db.js";
import { auth, emailOk, fail, h, later, need, newSession, phonePk, randomToken, sha } from "../http.js";
import { SANDBOX, sendCode, verifyGoogle } from "../providers.js";
import { createRepProfile } from "../repProfile.js";
import { placeId } from "../places.js";
import { accountTrialDays } from "../settings.js";

const r = Router();
// the new account's trial length is set in the admin panel (App settings → Free trials)
const isDev = SANDBOX;
const COLUMN = { phone: "phone", email: "email", google: "google_sub" };

export const target = (b) => (b.phone ? { kind: "phone", value: phonePk(b.phone) } : { kind: "email", value: emailOk(need(b.email, "phone or email")) });
const findUser = (kind, value) => one(`SELECT * FROM users WHERE ${COLUMN[kind]}=$1 AND status!='deleted'`, value);

async function signedIn(res, user) {
  if (user.status === "blocked") fail(403, "this account is blocked, contact Zarai Mandi");
  if (user.status === "deactivated") await run("UPDATE users SET status='active' WHERE id=$1", user.id);
  const token = await newSession(user.id);
  res.json({ registered: true, token, user: await one("SELECT * FROM users WHERE id=$1", user.id) });
}

export async function useCode(value, code) {
  const otp = await one("SELECT * FROM otp_codes WHERE target=$1 AND used_at IS NULL AND expires_at>now() ORDER BY id DESC LIMIT 1", value);
  if (!otp) fail(401, "code expired, ask for a new one");
  if (otp.attempts >= 5) fail(429, "too many wrong tries, ask for a new code");
  if (otp.code_hash !== sha(need(code, "code"))) {
    await run("UPDATE otp_codes SET attempts=attempts+1 WHERE id=$1", otp.id);
    fail(401, "wrong code");
  }
  await run("UPDATE otp_codes SET used_at=now() WHERE id=$1", otp.id);
}

async function needsSignup(res, kind, value, extra = {}) {
  const token = randomToken();
  await run("INSERT INTO signup_tokens (token,kind,value,email,expires_at) VALUES ($1,$2,$3,$4,$5)", token, kind, value, extra.email ?? null, later(30));
  res.json({ registered: false, signup_token: token, ...extra });
}

r.post("/otp", h(async (req, res) => {
  const t = target(req.body);
  const recent = (await one("SELECT COUNT(*) n FROM otp_codes WHERE target=$1 AND created_at > now() - interval '10 minutes'", t.value)).n;
  if (recent >= 5) fail(429, "too many codes, try again in 10 minutes");
  const digits = Number(req.body.digits) === 4 ? 4 : 6;
  const code = String(crypto.randomInt(10 ** (digits - 1), 10 ** digits));
  await run("INSERT INTO otp_codes (target,code_hash,expires_at) VALUES ($1,$2,$3)", t.value, sha(code), later(5));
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
    if (!user.google_sub) await run("UPDATE users SET google_sub=$1 WHERE id=$2", g.sub, user.id);
    return signedIn(res, user);
  }
  await needsSignup(res, "google", g.sub, { email: g.email, name: g.name });
}));

r.post("/register", h(async (req, res) => {
  const b = req.body;
  const st = await one("SELECT * FROM signup_tokens WHERE token=$1 AND expires_at>now()", need(b.signup_token, "signup_token"));
  if (!st) fail(401, "verification expired, sign in again");
  const role = b.role === "rep" ? "rep" : "customer";
  const phone = st.kind === "phone" ? st.value : b.phone ? phonePk(b.phone) : null;
  const email = st.kind === "email" ? st.value : st.email;
  const name = String(need(b.name, "name")).trim();

  const user = await tx(async () => {
    const locationId = b.location_id ?? (await placeId(b.city, b.district, b.province));
    const { id } = await run(
      `INSERT INTO users (role,name,phone,email,google_sub,occupation,location_id,lang,trial_ends_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
      role, name, phone, email ?? null, st.kind === "google" ? st.value : null,
      b.occupation ?? b.profession ?? null, locationId, b.lang === "en" ? "en" : "ur",
      role === "customer" ? later((await accountTrialDays()) * 24 * 60) : null);
    if (role === "rep") await createRepProfile(id, phone, b.rep);
    for (const p of Array.isArray(b.products) ? b.products : []) {
      const c = await one("SELECT id FROM commodities WHERE id=$1 OR lower(name)=lower($2) LIMIT 1", Number.isInteger(Number(p)) ? Number(p) : 0, String(p));
      if (c) await run("INSERT INTO favorites (user_id,commodity_id) VALUES ($1,$2) ON CONFLICT DO NOTHING", id, c.id);
    }
    await run("DELETE FROM signup_tokens WHERE token=$1", st.token);
    return one("SELECT * FROM users WHERE id=$1", id);
  });
  res.status(201).json({ token: await newSession(user.id), user });
}));

r.post("/logout", auth(), h(async (req, res) => {
  await run("DELETE FROM sessions WHERE token=$1", req.token);
  if (req.body?.push_token) await run("DELETE FROM push_tokens WHERE token=$1", req.body.push_token);
  res.json({ ok: true });
}));

export default r;
