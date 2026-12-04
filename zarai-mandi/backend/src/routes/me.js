import { Router } from "express";
import { M, byId, insert, out, outAll, tx } from "../db.js";
import { auth, fail, h, phonePk } from "../http.js";
import { createRepProfile } from "../repProfile.js";
import { placeId } from "../places.js";
import { target, useCode } from "./auth.js";

const r = Router();
r.use(auth());

const PUBLIC_REP = { _id: 0, user_id: 1, status: 1, code: 1, whatsapp: 1, wallet: 1, wallet_number: 1, account_title: 1, cnic_front_id: 1, cnic_back_id: 1, cnic_status: 1, cnic_note: 1, terms_accepted_at: 1, verified_at: 1 };
const NOTIFY_KEYS = ["reminder", "payment", "team"];

async function profile(id) {
  const at = new Date();
  const u = await M.User.findById(id).lean();
  const l = u.location_id != null ? await M.Location.findById(u.location_id, { name: 1, province: 1 }).lean() : null;
  const rep = (await M.RepProfile.findOne({ user_id: id }, PUBLIC_REP).lean()) ?? null;
  const subs = await M.Subscription.find({ user_id: id, status: "active", ends_at: { $gt: at } }).lean();
  const trials = await M.ProductTrial.find({ user_id: id }).lean();
  const names = await byId(M.Commodity, [...subs, ...trials].map((x) => x.commodity_id), { name: 1 });
  const unread = await M.Notification.countDocuments({ user_id: id, read_at: null });
  return {
    ...out(u), location_name: l?.name ?? null, location_province: l?.province ?? null,
    rep, unread_notifications: unread,
    account_trial: { ends_at: u.trial_ends_at, active: !!u.trial_ends_at && u.trial_ends_at > at },
    subscriptions: subs.map((s) => ({ id: s._id, commodity_id: s.commodity_id, product: names.get(s.commodity_id)?.name ?? null, ends_at: s.ends_at, renews: s.auto_renew && s.renewed_by == null })),
    product_trials: trials.map((t) => ({ commodity_id: t.commodity_id, product: names.get(t.commodity_id)?.name ?? null, ends_at: t.ends_at, active: t.ends_at > at })),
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
    const set = Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined));
    for (const k of ["location_id", "avatar_id"]) if (set[k] != null) set[k] = Number(set[k]);
    if (b.prefs && typeof b.prefs === "object" && !Array.isArray(b.prefs)) {
      const change = JSON.stringify(b.prefs);
      if (change.length > 4000) fail(400, "prefs are too large");
      // merged into the saved prefs; a null removes that key (jsonb_strip_nulls)
      for (const [k, v] of Object.entries(b.prefs)) {
        if (!/^[\w-]{1,60}$/.test(k)) fail(400, "bad prefs key");
        if (v === null) (set.$unset ??= {})[`prefs.${k}`] = "";
        else set[`prefs.${k}`] = v;
      }
    }
    if (b.notify && typeof b.notify === "object")
      for (const k of NOTIFY_KEYS) if (typeof b.notify[k] === "boolean") set[`notify.${k}`] = b.notify[k];
    const { $unset, ...$set } = set;
    if (Object.keys($set).length || $unset) await M.User.updateOne({ _id: req.user.id }, { ...(Object.keys($set).length && { $set }), ...($unset && { $unset }) });
    if (b.rep) {
      if (!req.user.rep_status) fail(403, "not a representative account");
      if (req.user.rep_status !== "pending") fail(403, "to change your wallet, contact Zarai Mandi");
      const rep = {
        whatsapp: b.rep.whatsapp && phonePk(b.rep.whatsapp),
        wallet: b.rep.wallet,
        wallet_number: b.rep.wallet_number && phonePk(b.rep.wallet_number),
        account_title: b.rep.account_title?.trim(),
      };
      const repSet = Object.fromEntries(Object.entries(rep).filter(([, v]) => v !== undefined));
      if (Object.keys(repSet).length) await M.RepProfile.updateOne({ user_id: req.user.id }, { $set: repSet });
    }
  });
  res.json(await profile(req.user.id));
}));

r.post("/contact", h(async (req, res) => {
  const t = target(req.body);
  if (await M.User.exists({ [t.kind]: t.value, _id: { $ne: req.user.id } })) fail(409, `this ${t.kind} is used by another account`);
  await useCode(t.value, req.body.code);
  await M.User.updateOne({ _id: req.user.id }, { $set: { [t.kind]: t.value } });
  res.json(await profile(req.user.id));
}));

r.post("/rep", h(async (req, res) => {
  if (await M.RepProfile.exists({ user_id: req.user.id })) fail(409, "already a representative");
  await tx(() => createRepProfile(req.user.id, req.user.phone, req.body.rep ?? req.body));
  res.status(201).json(await profile(req.user.id));
}));

const leaving = (req, action) => insert(M.AccountExit, {
  user_id: req.user.id, action, reason: req.body?.reason ? String(req.body.reason).slice(0, 500) : null,
});

r.post("/deactivate", h(async (req, res) => {
  await tx(async () => {
    await leaving(req, "deactivate");
    await M.User.updateOne({ _id: req.user.id }, { $set: { status: "deactivated" } });
    await M.Session.deleteMany({ user_id: req.user.id });
  });
  res.json({ ok: true });
}));

r.delete("/", h(async (req, res) => {
  await tx(async () => {
    await leaving(req, "delete");
    await M.Subscription.updateMany({ user_id: req.user.id }, { $set: { auto_renew: false } });
    await M.User.updateOne({ _id: req.user.id }, { $set: { status: "deleted", prefs: {}, phone: null, email: null, google_sub: null, name: "Deleted user" } });
    await M.Session.deleteMany({ user_id: req.user.id });
    await M.PushToken.deleteMany({ user_id: req.user.id });
  });
  res.json({ ok: true });
}));

r.post("/push-tokens", h(async (req, res) => {
  if (!req.body.token) fail(400, "token is required");
  await M.PushToken.updateOne({ token: String(req.body.token) },
    { $set: { user_id: req.user.id, platform: req.body.platform ?? null }, $setOnInsert: { created_at: new Date() } }, { upsert: true });
  res.status(201).json({ ok: true });
}));

r.get("/notifications", h(async (req, res) => {
  const before = Number(req.query.before) || Number.MAX_SAFE_INTEGER;
  res.json(outAll(await M.Notification.find({ user_id: req.user.id, _id: { $lt: before } }).sort({ _id: -1 }).limit(50).lean()));
}));

r.post("/notifications/read", h(async (req, res) => {
  const ids = req.body?.ids;
  const filter = { user_id: req.user.id, read_at: null };
  if (Array.isArray(ids) && ids.length) filter._id = { $in: ids.map(Number).filter(Number.isFinite) };
  await M.Notification.updateMany(filter, { $set: { read_at: new Date() } });
  res.json({ ok: true });
}));

export default r;
