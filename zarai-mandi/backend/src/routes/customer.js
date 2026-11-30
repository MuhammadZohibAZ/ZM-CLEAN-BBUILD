import { Router } from "express";
import { productTrialDays } from "../settings.js";
import { all, one, run, tx } from "../db.js";
import { auth, fail, h, id, need, now, optionalAuth, phonePk } from "../http.js";
import { chargeWallet } from "../providers.js";

const r = Router();

r.get("/favorites", auth(), h(async (req, res) =>
  res.json(await all(
    `SELECT f.commodity_id, f.location_id, c.name, c.name_ur, c.category, c.icon, c.unit,
            (SELECT price_avg FROM rates WHERE published AND commodity_id=f.commodity_id AND (f.location_id IS NULL OR location_id=f.location_id)
             ORDER BY rate_date DESC LIMIT 1) latest_price
     FROM favorites f JOIN commodities c ON c.id=f.commodity_id WHERE f.user_id=$1 ORDER BY f.created_at`, req.user.id))));

r.post("/favorites", auth(), h(async (req, res) => {
  await run(`INSERT INTO favorites (user_id,commodity_id,location_id) VALUES ($1,$2,$3)
             ON CONFLICT (user_id,commodity_id) DO UPDATE SET location_id=EXCLUDED.location_id`,
    req.user.id, id(need(req.body.commodity_id, "commodity_id"), "commodity_id"), req.body.location_id ?? null);
  res.status(201).json({ ok: true });
}));

r.delete("/favorites/:commodityId", auth(), h(async (req, res) => {
  await run("DELETE FROM favorites WHERE user_id=$1 AND commodity_id=$2", req.user.id, id(req.params.commodityId));
  res.json({ ok: true });
}));

export async function access(userId) {
  const u = await one("SELECT trial_ends_at, trial_ends_at > now() AS active FROM users WHERE id=$1", userId);
  const products = await all(
    `SELECT commodity_id id, MAX(ends_at) ends_at, 'subscription' via FROM subscriptions WHERE user_id=$1 AND status='active' AND ends_at>now() GROUP BY commodity_id
     UNION ALL SELECT commodity_id, ends_at, 'trial' FROM product_trials WHERE user_id=$1 AND ends_at>now()`, userId);
  return { all: !!u?.active, trial_ends_at: u?.trial_ends_at ?? null, products };
}
r.get("/access", auth(), h(async (req, res) => res.json(await access(req.user.id))));

r.post("/trials", auth(), h(async (req, res) => {
  const cid = id(need(req.body.commodity_id, "commodity_id"), "commodity_id");
  if (!(await one("SELECT 1 FROM commodities WHERE id=$1 AND active", cid))) fail(404, "no such product");
  const a = await access(req.user.id);
  if (a.all) fail(409, "your free trial already includes every product");
  if (a.products.some((p) => p.id === cid && p.via === "subscription")) fail(409, "already subscribed");
  if (await one("SELECT 1 FROM product_trials WHERE user_id=$1 AND commodity_id=$2", req.user.id, cid)) fail(409, "free trial already used for this product");
  const start = now(), end = new Date(Date.now() + (await productTrialDays()) * 86_400_000).toISOString();
  await run("INSERT INTO product_trials (user_id,commodity_id,starts_at,ends_at) VALUES ($1,$2,$3,$4)", req.user.id, cid, start, end);
  res.status(201).json({ commodity_id: cid, starts_at: start, ends_at: end });
}));

r.get("/trials", auth(), h(async (req, res) => {
  const trials = await all("SELECT t.*, c.name product, t.ends_at>now() active FROM product_trials t JOIN commodities c ON c.id=t.commodity_id WHERE t.user_id=$1", req.user.id);
  const total = (await one("SELECT COUNT(*) n FROM commodities WHERE active")).n;
  res.json({ trials, left: total - trials.length, days: await productTrialDays() });
}));

r.post("/feedback", optionalAuth, h(async (req, res) => {
  const msg = String(need(req.body.message, "message")).trim();
  if (msg.length > 4000) fail(400, "message is too long");
  await run("INSERT INTO feedback (user_id,topic,message,contact) VALUES ($1,$2,$3,$4)",
    req.user?.id ?? null, String(req.body.topic ?? "general").slice(0, 40), msg, req.body.contact ?? null);
  res.status(201).json({ ok: true });
}));

const REEL_CATEGORIES = ["products", "general", "baithak"];
r.get("/reels", optionalAuth, h(async (req, res) => {
  const before = Number(req.query.before) || Number.MAX_SAFE_INTEGER;
  const location = req.query.location_id ? id(req.query.location_id, "location_id") : null;
  const commodity = req.query.commodity_id ? id(req.query.commodity_id, "commodity_id") : null;
  const category = req.query.category ?? null;
  if (category && !REEL_CATEGORIES.includes(category)) fail(400, "category must be products, general or baithak");
  const saved = req.query.saved === "1";
  if (saved && !req.user) fail(401, "sign in");
  res.json(await all(
    `SELECT v.id, v.category, v.title, v.caption, v.tags, v.video_date, '/files/' || v.file_id url,
            COALESCE(v.author, u.name, 'Zarai Mandi') author, v.commodity_id, c.name commodity, c.name_ur commodity_ur,
            l.name location, l.name_ur location_ur, v.views, v.shares,
            (SELECT COUNT(*) FROM reel_likes WHERE video_id=v.id) likes,
            (SELECT COUNT(*) FROM reel_comments WHERE video_id=v.id AND status='visible') comments,
            EXISTS (SELECT 1 FROM reel_likes WHERE video_id=v.id AND user_id=$1) liked,
            EXISTS (SELECT 1 FROM reel_saves WHERE video_id=v.id AND user_id=$1) saved
     FROM rep_videos v LEFT JOIN users u ON u.id=v.rep_id LEFT JOIN locations l ON l.id=v.location_id LEFT JOIN commodities c ON c.id=v.commodity_id
     WHERE v.status='approved' AND v.id<$2::bigint AND ($3::int IS NULL OR v.location_id=$3) AND ($4::int IS NULL OR v.commodity_id=$4)
       AND ($5::text IS NULL OR v.category=$5) AND (NOT $6 OR EXISTS (SELECT 1 FROM reel_saves WHERE video_id=v.id AND user_id=$1))
     ORDER BY v.id DESC LIMIT 20`, req.user?.id ?? 0, before, location, commodity, category, saved));
}));

const reel = async (rid) => {
  const v = await one("SELECT id FROM rep_videos WHERE id=$1 AND status='approved'", id(rid));
  if (!v) fail(404, "no such reel");
  return v.id;
};
for (const [path, table] of [["like", "reel_likes"], ["save", "reel_saves"]]) {
  r.post(`/reels/:id/${path}`, auth(), h(async (req, res) => {
    await run(`INSERT INTO ${table} (user_id,video_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`, req.user.id, await reel(req.params.id));
    res.json({ ok: true });
  }));
  r.delete(`/reels/:id/${path}`, auth(), h(async (req, res) => {
    await run(`DELETE FROM ${table} WHERE user_id=$1 AND video_id=$2`, req.user.id, id(req.params.id));
    res.json({ ok: true });
  }));
}
for (const counter of ["views", "shares"]) {
  r.post(`/reels/:id/${counter === "views" ? "view" : "share"}`, h(async (req, res) => {
    const row = await one(`UPDATE rep_videos SET ${counter}=${counter}+1 WHERE id=$1 AND status='approved' RETURNING ${counter} n`, id(req.params.id));
    if (!row) fail(404, "no such reel");
    res.json({ [counter]: row.n });
  }));
}
r.get("/reels/:id/comments", h(async (req, res) => {
  const before = Number(req.query.before) || Number.MAX_SAFE_INTEGER;
  res.json(await all(
    `SELECT m.id, m.text, m.created_at, COALESCE(u.name, 'User') author, u.avatar_id
     FROM reel_comments m LEFT JOIN users u ON u.id=m.user_id
     WHERE m.video_id=$1 AND m.status='visible' AND m.id<$2::bigint ORDER BY m.id DESC LIMIT 50`, await reel(req.params.id), before));
}));
r.post("/reels/:id/comments", auth(), h(async (req, res) => {
  const text = String(need(req.body.text, "text")).trim();
  if (!text || text.length > 1000) fail(400, "comment must be 1 to 1000 characters");
  res.status(201).json(await one("INSERT INTO reel_comments (video_id,user_id,text) VALUES ($1,$2,$3) RETURNING id, text, created_at",
    await reel(req.params.id), req.user.id, text));
}));
r.delete("/reels/:id/comments/:commentId", auth(), h(async (req, res) => {
  const gone = await run("DELETE FROM reel_comments WHERE id=$1 AND video_id=$2 AND user_id=$3", id(req.params.commentId), id(req.params.id), req.user.id);
  if (!gone.changes) fail(404, "not found");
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
  const items = await all("SELECT id commodity_id, name product, price_month FROM commodities WHERE id = ANY($1::int[]) AND active ORDER BY name", ids);
  if (items.length !== ids.length) fail(404, "no such product");
  const m = Math.trunc(Number(months));
  if (!(m >= 1 && m <= 36)) fail(400, "months must be 1 to 36");
  const monthly = items.reduce((t, x) => t + x.price_month, 0);
  const regular = monthly * m, discount = monthlyDiscount(m), off = Math.round(regular * discount);
  return { items, months: m, price_month: monthly, regular_total: regular, discount, discount_amount: off, total: regular - off };
}

export async function createPayment(userId, q, pay, renewalOf = null) {
  return tx(async () => {
    const p = await one(
      `INSERT INTO payments (user_id,months,renewal_of,regular_total,discount,amount,pay_type,provider,wallet_number,card_last4,receipt_file_id,status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *`,
      userId, q.months, renewalOf, q.regular_total, q.discount, q.total, pay.type, pay.provider, pay.wallet ?? null, pay.last4 ?? null, pay.receipt ?? null, pay.status ?? "pending");
    for (const it of q.items) await run("INSERT INTO payment_items (payment_id,commodity_id,price_month) VALUES ($1,$2,$3)", p.id, it.commodity_id, it.price_month);
    return p;
  });
}

const paymentOut = async (pid) => {
  const p = await one("SELECT * FROM payments WHERE id=$1", pid);
  p.items = await all("SELECT i.commodity_id, c.name product, i.price_month, i.subscription_id FROM payment_items i JOIN commodities c ON c.id=i.commodity_id WHERE i.payment_id=$1 ORDER BY c.name", pid);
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
    pay.receipt = (await one("SELECT id FROM files WHERE id=$1 AND owner_id=$2 AND kind='image'", id(need(b.receipt_file_id, "receipt_file_id"), "receipt_file_id"), req.user.id))?.id;
    if (!pay.receipt) fail(400, "upload the receipt first (POST /files?kind=image)");
    pay.status = "review";
  } else fail(400, "pay_type must be wallet, card or direct");
  const p = await createPayment(req.user.id, q, pay);
  res.status(201).json(await paymentOut(p.id));
}));

r.post("/billing/confirm", auth(), h(async (req, res) => {
  const p = await one("SELECT * FROM payments WHERE id=$1 AND user_id=$2", id(need(req.body.payment_id, "payment_id"), "payment_id"), req.user.id);
  if (!p) fail(404, "no such payment");
  if (p.status !== "pending") fail(409, `payment is ${p.status}`);
  const result = await chargeWallet({ method: p.provider, walletNumber: p.wallet_number, amount: p.amount, mpin: p.pay_type === "wallet" ? need(req.body.mpin, "mpin") : "0000" });
  if (!result.ok) {
    await run("UPDATE payments SET status='failed' WHERE id=$1", p.id);
    fail(402, result.error || "payment failed");
  }
  await tx(() => run("SELECT activate_payment($1,$2)", p.id, result.reference));
  const out = await paymentOut(p.id);
  res.json({ ok: true, payment: out, subscriptions: await all("SELECT * FROM subscriptions WHERE id = ANY($1::int[]) ORDER BY id", out.items.map((i) => i.subscription_id)) });
}));

r.get("/subscriptions", auth(), h(async (req, res) =>
  res.json(await all(
    `SELECT s.*, s.auto_renew AND s.renewed_by IS NULL renews, c.name product, c.category FROM subscriptions s JOIN commodities c ON c.id=s.commodity_id
     WHERE s.user_id=$1 AND s.status='active' AND s.ends_at>now() ORDER BY s.ends_at`, req.user.id))));

r.patch("/subscriptions/:id", auth(), h(async (req, res) => {
  if (typeof req.body.auto_renew !== "boolean") fail(400, "auto_renew must be true or false");
  const s = await one("UPDATE subscriptions SET auto_renew=$1 WHERE id=$2 AND user_id=$3 AND status='active' RETURNING *", req.body.auto_renew, id(req.params.id), req.user.id);
  if (!s) fail(404, "no such subscription");
  res.json(s);
}));

r.post("/subscriptions/:id/cancel", auth(), h(async (req, res) => {
  const s = await one("UPDATE subscriptions SET auto_renew=false WHERE id=$1 AND user_id=$2 AND status='active' RETURNING ends_at", id(req.params.id), req.user.id);
  if (!s) fail(404, "no such subscription");
  res.json({ ok: true, access_until: s.ends_at });
}));

r.get("/payments", auth(), h(async (req, res) => {
  const list = await all("SELECT id FROM payments WHERE user_id=$1 ORDER BY id DESC LIMIT 100", req.user.id);
  res.json(await Promise.all(list.map((p) => paymentOut(p.id))));
}));

export default r;
