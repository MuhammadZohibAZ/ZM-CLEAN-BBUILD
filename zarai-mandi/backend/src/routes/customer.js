import { Router } from "express";
import { productTrialDays } from "../settings.js";
import { M, byId, insert, out, tx } from "../db.js";
import { auth, fail, h, id, need, now, optionalAuth, phonePk } from "../http.js";
import { chargeWallet } from "../providers.js";
import { activatePayment } from "../events.js";

const r = Router();

r.get("/favorites", auth(), h(async (req, res) => {
  const favs = await M.Favorite.find({ user_id: req.user.id }).sort({ created_at: 1, _id: 1 }).lean();
  const cs = await byId(M.Commodity, favs.map((f) => f.commodity_id));
  const rows = [];
  for (const f of favs) {
    const c = cs.get(f.commodity_id);
    if (!c) continue;
    const latest = await M.Rate.findOne({ published: true, commodity_id: f.commodity_id, ...(f.location_id != null && { location_id: f.location_id }) }, { price_avg: 1 }).sort({ rate_date: -1, _id: -1 }).lean();
    rows.push({ commodity_id: f.commodity_id, location_id: f.location_id, name: c.name, name_ur: c.name_ur, category: c.category, icon: c.icon, unit: c.unit, latest_price: latest?.price_avg ?? null });
  }
  res.json(rows);
}));

r.post("/favorites", auth(), h(async (req, res) => {
  const cid = id(need(req.body.commodity_id, "commodity_id"), "commodity_id");
  if (!(await M.Commodity.exists({ _id: cid }))) fail(400, "invalid value");
  const location_id = req.body.location_id == null ? null : id(req.body.location_id, "location_id");
  await M.Favorite.updateOne({ user_id: req.user.id, commodity_id: cid },
    { $set: { location_id }, $setOnInsert: { created_at: new Date() } }, { upsert: true });
  res.status(201).json({ ok: true });
}));

r.delete("/favorites/:commodityId", auth(), h(async (req, res) => {
  await M.Favorite.deleteOne({ user_id: req.user.id, commodity_id: id(req.params.commodityId) });
  res.json({ ok: true });
}));

/** What a customer can open: everything during the account's free trial, then subscribed products and product trials. */
export async function access(userId) {
  const at = new Date();
  const u = await M.User.findById(userId, { trial_ends_at: 1 }).lean();
  const subs = await M.Subscription.aggregate([
    { $match: { user_id: userId, status: "active", ends_at: { $gt: at } } },
    { $group: { _id: "$commodity_id", ends_at: { $max: "$ends_at" } } },
    { $sort: { _id: 1 } },
  ]);
  const trials = await M.ProductTrial.find({ user_id: userId, ends_at: { $gt: at } }).lean();
  return {
    all: !!u?.trial_ends_at && u.trial_ends_at > at,
    trial_ends_at: u?.trial_ends_at ?? null,
    products: [
      ...subs.map((s) => ({ id: s._id, ends_at: s.ends_at, via: "subscription" })),
      ...trials.map((t) => ({ id: t.commodity_id, ends_at: t.ends_at, via: "trial" })),
    ],
  };
}
r.get("/access", auth(), h(async (req, res) => res.json(await access(req.user.id))));

r.post("/trials", auth(), h(async (req, res) => {
  const cid = id(need(req.body.commodity_id, "commodity_id"), "commodity_id");
  if (!(await M.Commodity.exists({ _id: cid, active: true }))) fail(404, "no such product");
  const a = await access(req.user.id);
  if (a.all) fail(409, "your free trial already includes every product");
  if (a.products.some((p) => p.id === cid && p.via === "subscription")) fail(409, "already subscribed");
  if (await M.ProductTrial.exists({ user_id: req.user.id, commodity_id: cid })) fail(409, "free trial already used for this product");
  const start = now(), end = new Date(Date.now() + (await productTrialDays()) * 86_400_000);
  await M.ProductTrial.create([{ user_id: req.user.id, commodity_id: cid, starts_at: start, ends_at: end }]);
  res.status(201).json({ commodity_id: cid, starts_at: start, ends_at: end });
}));

r.get("/trials", auth(), h(async (req, res) => {
  const at = new Date();
  const list = await M.ProductTrial.find({ user_id: req.user.id }).lean();
  const cs = await byId(M.Commodity, list.map((t) => t.commodity_id), { name: 1 });
  const trials = list.map((t) => ({ ...out(t), product: cs.get(t.commodity_id)?.name ?? null, active: t.ends_at > at }));
  const total = await M.Commodity.countDocuments({ active: true });
  res.json({ trials, left: total - trials.length, days: await productTrialDays() });
}));

r.post("/feedback", optionalAuth, h(async (req, res) => {
  const msg = String(need(req.body.message, "message")).trim();
  if (msg.length > 4000) fail(400, "message is too long");
  await insert(M.Feedback, { user_id: req.user?.id ?? null, topic: String(req.body.topic ?? "general").slice(0, 40), message: msg, contact: req.body.contact ?? null });
  res.status(201).json({ ok: true });
}));

const REEL_CATEGORIES = ["products", "general", "baithak"];
r.get("/reels", optionalAuth, h(async (req, res) => {
  const before = Number(req.query.before) || Number.MAX_SAFE_INTEGER;
  const category = req.query.category ?? null;
  if (category && !REEL_CATEGORIES.includes(category)) fail(400, "category must be products, general or baithak");
  const saved = req.query.saved === "1";
  if (saved && !req.user) fail(401, "sign in");
  const me = req.user?.id ?? 0;
  const filter = { status: "approved", _id: { $lt: before } };
  if (req.query.location_id) filter.location_id = id(req.query.location_id, "location_id");
  if (req.query.commodity_id) filter.commodity_id = id(req.query.commodity_id, "commodity_id");
  if (category) filter.category = category;
  if (saved) filter._id.$in = await M.ReelSave.distinct("video_id", { user_id: me });
  const vids = await M.RepVideo.find(filter).sort({ _id: -1 }).limit(20).lean();
  const ids = vids.map((v) => v._id);
  const users = await byId(M.User, vids.map((v) => v.rep_id), { name: 1 });
  const ls = await byId(M.Location, vids.map((v) => v.location_id), { name: 1, name_ur: 1 });
  const cs = await byId(M.Commodity, vids.map((v) => v.commodity_id), { name: 1, name_ur: 1 });
  const count = async (model, match) => new Map((await model.aggregate([{ $match: { video_id: { $in: ids }, ...match } }, { $group: { _id: "$video_id", n: { $sum: 1 } } }])).map((x) => [x._id, x.n]));
  const likes = await count(M.ReelLike), comments = await count(M.ReelComment, { status: "visible" });
  const myLikes = new Set(await M.ReelLike.distinct("video_id", { user_id: me, video_id: { $in: ids } }));
  const mySaves = new Set(await M.ReelSave.distinct("video_id", { user_id: me, video_id: { $in: ids } }));
  res.json(vids.map((v) => ({
    id: v._id, category: v.category, title: v.title, caption: v.caption, tags: v.tags, video_date: v.video_date, url: `/files/${v.file_id}`,
    author: v.author ?? users.get(v.rep_id)?.name ?? "Zarai Mandi", commodity_id: v.commodity_id,
    commodity: cs.get(v.commodity_id)?.name ?? null, commodity_ur: cs.get(v.commodity_id)?.name_ur ?? null,
    location: ls.get(v.location_id)?.name ?? null, location_ur: ls.get(v.location_id)?.name_ur ?? null,
    views: v.views, shares: v.shares, likes: likes.get(v._id) ?? 0, comments: comments.get(v._id) ?? 0,
    liked: myLikes.has(v._id), saved: mySaves.has(v._id),
  })));
}));

const reel = async (rid) => {
  const v = await M.RepVideo.findOne({ _id: id(rid), status: "approved" }, { _id: 1 }).lean();
  if (!v) fail(404, "no such reel");
  return v._id;
};
for (const [path, model] of [["like", M.ReelLike], ["save", M.ReelSave]]) {
  r.post(`/reels/:id/${path}`, auth(), h(async (req, res) => {
    const video_id = await reel(req.params.id);
    await model.updateOne({ user_id: req.user.id, video_id }, { $setOnInsert: { user_id: req.user.id, video_id, ...(path === "save" && { created_at: new Date() }) } }, { upsert: true });
    res.json({ ok: true });
  }));
  r.delete(`/reels/:id/${path}`, auth(), h(async (req, res) => {
    await model.deleteOne({ user_id: req.user.id, video_id: id(req.params.id) });
    res.json({ ok: true });
  }));
}
for (const counter of ["views", "shares"]) {
  r.post(`/reels/:id/${counter === "views" ? "view" : "share"}`, h(async (req, res) => {
    const row = await M.RepVideo.findOneAndUpdate({ _id: id(req.params.id), status: "approved" }, { $inc: { [counter]: 1 } }, { returnDocument: "after", projection: { [counter]: 1 } }).lean();
    if (!row) fail(404, "no such reel");
    res.json({ [counter]: row[counter] });
  }));
}
r.get("/reels/:id/comments", h(async (req, res) => {
  const before = Number(req.query.before) || Number.MAX_SAFE_INTEGER;
  const list = await M.ReelComment.find({ video_id: await reel(req.params.id), status: "visible", _id: { $lt: before } }).sort({ _id: -1 }).limit(50).lean();
  const users = await byId(M.User, list.map((m) => m.user_id), { name: 1, avatar_id: 1 });
  res.json(list.map((m) => ({ id: m._id, text: m.text, created_at: m.created_at, author: users.get(m.user_id)?.name ?? "User", avatar_id: users.get(m.user_id)?.avatar_id ?? null })));
}));
r.post("/reels/:id/comments", auth(), h(async (req, res) => {
  const text = String(need(req.body.text, "text")).trim();
  if (!text || text.length > 1000) fail(400, "comment must be 1 to 1000 characters");
  const c = await insert(M.ReelComment, { video_id: await reel(req.params.id), user_id: req.user.id, text });
  res.status(201).json({ id: c._id, text: c.text, created_at: c.created_at });
}));
r.delete("/reels/:id/comments/:commentId", auth(), h(async (req, res) => {
  const gone = await M.ReelComment.deleteOne({ _id: id(req.params.commentId), video_id: id(req.params.id), user_id: req.user.id });
  if (!gone.deletedCount) fail(404, "not found");
  res.json({ ok: true });
}));

export function monthlyDiscount(m) {
  if (m <= 1) return 0;
  if (m === 2) return 0.05;
  if (m === 3) return 0.1;
  if (m <= 5) return 0.125;
  if (m === 6) return 0.15;
  if (m <= 8) return 0.175;
  if (m <= 11) return 0.2;
  return 0.25;
}
const WALLETS = ["jazzcash", "easypaisa", "sadapay", "nayapay", "upaisa"];
const DIRECT = ["jazzcash", "easypaisa", "bank"];

export async function quote(commodityIds, months) {
  const ids = [...new Set((Array.isArray(commodityIds) ? commodityIds : String(commodityIds ?? "").split(",")).filter((x) => x !== "").map((x) => id(x, "commodity_id")))];
  if (!ids.length) fail(400, "pick at least one product");
  if (ids.length > 50) fail(400, "too many products");
  const items = (await M.Commodity.find({ _id: { $in: ids }, active: true }, { name: 1, price_month: 1 }).sort({ name: 1 }).lean())
    .map((c) => ({ commodity_id: c._id, product: c.name, price_month: c.price_month }));
  if (items.length !== ids.length) fail(404, "no such product");
  const m = Math.trunc(Number(months));
  if (!(m >= 1 && m <= 36)) fail(400, "months must be 1 to 36");
  const monthly = items.reduce((t, x) => t + x.price_month, 0);
  const regular = monthly * m, discount = monthlyDiscount(m), off = Math.round(regular * discount);
  return { items, months: m, price_month: monthly, regular_total: regular, discount, discount_amount: off, total: regular - off };
}

export function createPayment(userId, q, pay, renewalOf = null) {
  return insert(M.Payment, {
    user_id: userId, months: q.months, renewal_of: renewalOf, regular_total: q.regular_total, discount: q.discount, amount: q.total,
    pay_type: pay.type, provider: pay.provider, wallet_number: pay.wallet ?? null, card_last4: pay.last4 ?? null,
    receipt_file_id: pay.receipt ?? null, status: pay.status ?? "pending",
    items: q.items.map((it) => ({ commodity_id: it.commodity_id, price_month: it.price_month, subscription_id: null })),
  });
}

const paymentOut = async (pid) => {
  const p = out(await M.Payment.findById(pid).lean());
  const cs = await byId(M.Commodity, p.items.map((i) => i.commodity_id), { name: 1 });
  p.items = p.items.map((i) => ({ commodity_id: i.commodity_id, product: cs.get(i.commodity_id)?.name ?? null, price_month: i.price_month, subscription_id: i.subscription_id ?? null }))
    .sort((a, b) => String(a.product).localeCompare(String(b.product)));
  return p;
};

r.get("/billing/quote", h(async (req, res) => res.json(await quote(req.query.commodity_ids ?? req.query.commodity_id, req.query.months ?? 1))));

r.post("/billing/checkout", auth(), h(async (req, res) => {
  const b = req.body, q = await quote(b.commodity_ids ?? need(b.commodity_id, "commodity_id"), b.months ?? 1);
  const type = need(b.pay_type, "pay_type");
  const pay = { type, provider: String(b.provider ?? "").toLowerCase() };
  if (type === "wallet") {
    if (!WALLETS.includes(pay.provider)) fail(400, "unknown wallet");
    pay.wallet = phonePk(need(b.wallet_number, "wallet_number"));
  } else if (type === "card") {
    pay.provider = "card";
    pay.last4 = String(need(b.card_number, "card_number")).replace(/\D/g, "").slice(-4);
  } else if (type === "direct") {
    if (!DIRECT.includes(pay.provider)) fail(400, "unknown transfer method");
    pay.receipt = (await M.File.findOne({ _id: id(need(b.receipt_file_id, "receipt_file_id"), "receipt_file_id"), owner_id: req.user.id, kind: "image" }, { _id: 1 }).lean())?._id;
    if (!pay.receipt) fail(400, "upload the receipt first (POST /files?kind=image)");
    pay.status = "review";
  } else fail(400, "pay_type must be wallet, card or direct");
  const p = await createPayment(req.user.id, q, pay);
  res.status(201).json(await paymentOut(p._id));
}));

r.post("/billing/confirm", auth(), h(async (req, res) => {
  const p = await M.Payment.findOne({ _id: id(need(req.body.payment_id, "payment_id"), "payment_id"), user_id: req.user.id }).lean();
  if (!p) fail(404, "no such payment");
  if (p.status !== "pending") fail(409, `payment is ${p.status}`);
  const result = await chargeWallet({ method: p.provider, walletNumber: p.wallet_number, amount: p.amount, mpin: p.pay_type === "wallet" ? need(req.body.mpin, "mpin") : "0000" });
  if (!result.ok) {
    await M.Payment.updateOne({ _id: p._id }, { $set: { status: "failed" } });
    fail(402, result.error || "payment failed");
  }
  await tx(() => activatePayment(p._id, result.reference));
  const o = await paymentOut(p._id);
  const subs = await M.Subscription.find({ _id: { $in: o.items.map((i) => i.subscription_id) } }).sort({ _id: 1 }).lean();
  res.json({ ok: true, payment: o, subscriptions: subs.map(out) });
}));

const subOut = (s, c) => ({ ...out(s), renews: s.auto_renew && s.renewed_by == null, product: c?.name ?? null, category: c?.category ?? null });

r.get("/subscriptions", auth(), h(async (req, res) => {
  const subs = await M.Subscription.find({ user_id: req.user.id, status: "active", ends_at: { $gt: new Date() } }).sort({ ends_at: 1, _id: 1 }).lean();
  const cs = await byId(M.Commodity, subs.map((s) => s.commodity_id), { name: 1, category: 1 });
  res.json(subs.map((s) => subOut(s, cs.get(s.commodity_id))));
}));

r.patch("/subscriptions/:id", auth(), h(async (req, res) => {
  if (typeof req.body.auto_renew !== "boolean") fail(400, "auto_renew must be true or false");
  const s = await M.Subscription.findOneAndUpdate({ _id: id(req.params.id), user_id: req.user.id, status: "active" }, { $set: { auto_renew: req.body.auto_renew } }, { returnDocument: "after" }).lean();
  if (!s) fail(404, "no such subscription");
  res.json(out(s));
}));

r.post("/subscriptions/:id/cancel", auth(), h(async (req, res) => {
  const s = await M.Subscription.findOneAndUpdate({ _id: id(req.params.id), user_id: req.user.id, status: "active" }, { $set: { auto_renew: false } }, { returnDocument: "after" }).lean();
  if (!s) fail(404, "no such subscription");
  res.json({ ok: true, access_until: s.ends_at });
}));

r.get("/payments", auth(), h(async (req, res) => {
  const list = await M.Payment.find({ user_id: req.user.id }, { _id: 1 }).sort({ _id: -1 }).limit(100).lean();
  res.json(await Promise.all(list.map((p) => paymentOut(p._id))));
}));

export default r;
