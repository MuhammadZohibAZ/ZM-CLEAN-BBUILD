import { Router } from "express";
import { all, one, run, tx } from "../db.js";
import { auth, fail, h, phonePk } from "../http.js";
import { createRepProfile } from "../repProfile.js";
import { placeId } from "../places.js";
import { target, useCode } from "./auth.js";

const r = Router();
r.use(auth());

const PUBLIC_REP = "user_id,status,code,whatsapp,wallet,wallet_number,account_title,cnic_front_id,cnic_back_id,cnic_status,cnic_note,terms_accepted_at,verified_at";
const NOTIFY_KEYS = ["reminder", "payment", "team"];

async function profile(id) {
  const u = await one(`SELECT u.*, l.name location_name, l.province location_province FROM users u LEFT JOIN locations l ON l.id=u.location_id WHERE u.id=$1`, id);
  const rep = (await one(`SELECT ${PUBLIC_REP} FROM rep_profiles WHERE user_id=$1`, id)) ?? null;
  const subs = await all("SELECT s.id, s.commodity_id, c.name product, s.ends_at, s.auto_renew AND s.renewed_by IS NULL renews FROM subscriptions s JOIN commodities c ON c.id=s.commodity_id WHERE s.user_id=$1 AND s.status='active' AND s.ends_at>now()", id);
  const trials = await all("SELECT t.commodity_id, c.name product, t.ends_at, t.ends_at>now() active FROM product_trials t JOIN commodities c ON c.id=t.commodity_id WHERE t.user_id=$1", id);
  const unread = (await one("SELECT COUNT(*) n FROM notifications WHERE user_id=$1 AND read_at IS NULL", id)).n;
  return {
    ...u, rep, unread_notifications: unread,
    account_trial: { ends_at: u.trial_ends_at, active: !!u.trial_ends_at && u.trial_ends_at > new Date().toISOString() },
    subscriptions: subs,
    product_trials: trials,
  };
}

r.get("/", h(async (req, res) => res.json(await profile(req.user.id))));

r.patch("/", h(async (req, res) => {
  const b = req.body;
  const fields = {
    name: b.name, occupation: b.occupation, location_id: b.location_id, avatar_id: b.avatar_id,
    lang: b.lang && (b.lang === "en" ? "en" : "ur"), voice: b.voice === undefined ? undefined : !!b.voice,
  };
  await tx(async () => {
    if (fields.location_id === undefined && b.city) fields.location_id = await placeId(b.city, b.district, b.province);
    for (const [k, v] of Object.entries(fields)) if (v !== undefined) await run(`UPDATE users SET ${k}=$1 WHERE id=$2`, v, req.user.id);
    if (b.prefs && typeof b.prefs === "object" && !Array.isArray(b.prefs)) {
      const change = JSON.stringify(b.prefs);
      if (change.length > 4000) fail(400, "prefs are too large");
      await run("UPDATE users SET prefs = jsonb_strip_nulls(prefs || $1::jsonb) WHERE id=$2", change, req.user.id);
    }
    if (b.notify && typeof b.notify === "object") {
      const change = Object.fromEntries(NOTIFY_KEYS.filter((k) => typeof b.notify[k] === "boolean").map((k) => [k, b.notify[k]]));
      await run("UPDATE users SET notify = notify || $1::jsonb WHERE id=$2", JSON.stringify(change), req.user.id);
    }
    if (b.rep) {
      if (!req.user.rep_status) fail(403, "not a representative account");
      if (req.user.rep_status !== "pending") fail(403, "to change your wallet, contact Zarai Mandi");
      const rep = {
        whatsapp: b.rep.whatsapp && phonePk(b.rep.whatsapp),
        wallet: b.rep.wallet,
        wallet_number: b.rep.wallet_number && phonePk(b.rep.wallet_number),
        account_title: b.rep.account_title?.trim(),
      };
      for (const [k, v] of Object.entries(rep)) if (v !== undefined) await run(`UPDATE rep_profiles SET ${k}=$1 WHERE user_id=$2`, v, req.user.id);
    }
  });
  res.json(await profile(req.user.id));
}));

r.post("/contact", h(async (req, res) => {
  const t = target(req.body);
  if (await one(`SELECT 1 FROM users WHERE ${t.kind}=$1 AND id!=$2`, t.value, req.user.id)) fail(409, `this ${t.kind} is used by another account`);
  await useCode(t.value, req.body.code);
  await run(`UPDATE users SET ${t.kind}=$1 WHERE id=$2`, t.value, req.user.id);
  res.json(await profile(req.user.id));
}));

r.post("/rep", h(async (req, res) => {
  if (await one("SELECT 1 FROM rep_profiles WHERE user_id=$1", req.user.id)) fail(409, "already a representative");
  await tx(() => createRepProfile(req.user.id, req.user.phone, req.body.rep ?? req.body));
  res.status(201).json(await profile(req.user.id));
}));

const leaving = (req, action) => run("INSERT INTO account_exits (user_id,action,reason) VALUES ($1,$2,$3)",
  req.user.id, action, req.body?.reason ? String(req.body.reason).slice(0, 500) : null);

r.post("/deactivate", h(async (req, res) => {
  await tx(async () => {
    await leaving(req, "deactivate");
    await run("UPDATE users SET status='deactivated' WHERE id=$1", req.user.id);
    await run("DELETE FROM sessions WHERE user_id=$1", req.user.id);
  });
  res.json({ ok: true });
}));

r.delete("/", h(async (req, res) => {
  await tx(async () => {
    await leaving(req, "delete");
    await run("UPDATE subscriptions SET auto_renew=false WHERE user_id=$1", req.user.id);
    await run("UPDATE users SET status='deleted', prefs='{}', phone=NULL, email=NULL, google_sub=NULL, name='Deleted user' WHERE id=$1", req.user.id);
    await run("DELETE FROM sessions WHERE user_id=$1", req.user.id);
    await run("DELETE FROM push_tokens WHERE user_id=$1", req.user.id);
  });
  res.json({ ok: true });
}));

r.post("/push-tokens", h(async (req, res) => {
  if (!req.body.token) fail(400, "token is required");
  await run(`INSERT INTO push_tokens (token,user_id,platform) VALUES ($1,$2,$3)
             ON CONFLICT (token) DO UPDATE SET user_id=EXCLUDED.user_id, platform=EXCLUDED.platform`,
    req.body.token, req.user.id, req.body.platform ?? null);
  res.status(201).json({ ok: true });
}));

r.get("/notifications", h(async (req, res) => {
  const before = Number(req.query.before) || Number.MAX_SAFE_INTEGER;
  res.json(await all("SELECT * FROM notifications WHERE user_id=$1 AND id<$2::bigint ORDER BY id DESC LIMIT 50", req.user.id, before));
}));

r.post("/notifications/read", h(async (req, res) => {
  const ids = req.body?.ids;
  if (Array.isArray(ids) && ids.length) {
    await run("UPDATE notifications SET read_at=now() WHERE id = ANY($1::int[]) AND user_id=$2 AND read_at IS NULL", ids.map(Number), req.user.id);
  } else await run("UPDATE notifications SET read_at=now() WHERE user_id=$1 AND read_at IS NULL", req.user.id);
  res.json({ ok: true });
}));

export default r;
