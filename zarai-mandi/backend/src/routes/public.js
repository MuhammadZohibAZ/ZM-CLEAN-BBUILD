// What the admin publishes, read by both apps without signing in.
//   GET /updates?audience=customer|rep&after=<id>&commodity_id=   newest first (rate updates, announcements, videos)
//   GET /outlooks?by_product=                                      Ops' newest next-week outlook per mandi
//   GET /config                                                    the settings the admin controls (app_settings)
import { Router } from "express";
import { M, byId } from "../db.js";
import { h, id } from "../http.js";
import { nameKey, outlookOut } from "../outlooks.js";

const r = Router();

r.get("/updates", h(async (req, res) => {
  const audience = ["customer", "rep"].includes(req.query.audience) ? req.query.audience : null;
  const ids = req.query.commodity_id ? String(req.query.commodity_id).split(",").filter(Boolean).map((x) => id(x, "commodity_id")) : null;
  const filter = { hidden: false, kind: { $ne: "outlook" }, _id: { $gt: Number(req.query.after) || 0 } };
  if (audience) filter.audience = { $in: ["all", audience] };
  if (ids) filter.$or = [{ commodity_id: null }, { commodity_id: { $in: ids } }];
  const list = await M.Update.find(filter).sort({ _id: -1 }).limit(Math.min(Number(req.query.limit) || 30, 100)).lean();
  const cs = await byId(M.Commodity, list.map((u) => u.commodity_id), { name: 1, category: 1 });
  res.json(list.map((u) => ({
    id: u._id, audience: u.audience, kind: u.kind, title: u.title, title_ur: u.title_ur, body: u.body, body_ur: u.body_ur,
    commodity_id: u.commodity_id, commodity: cs.get(u.commodity_id)?.name ?? null, category: cs.get(u.commodity_id)?.category ?? null,
    location_id: u.location_id, link: u.link, data: u.data, created_at: u.created_at,
  })));
}));

// Ops' newest next-week outlook for each mandi of one by-product (customer app, mandi updates).
r.get("/outlooks", h(async (req, res) => {
  const key = nameKey(req.query.by_product);
  if (!key) return res.json([]);
  const list = await M.Update.find({ kind: "outlook", hidden: false, "data.by_product_key": key }).sort({ _id: -1 }).limit(200).lean();
  const seen = new Set();
  const latest = list.filter((u) => {
    const k = u.data?.mandi_key;
    if (!k || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  res.set("Cache-Control", "public, max-age=30");
  res.json(latest.map(outlookOut).map(({ hidden: _h, ...o }) => o));
}));

r.get("/config", h(async (_req, res) => {
  const rows = await M.AppSetting.find({}, { key: 1, value: 1 }).lean();
  res.set("Cache-Control", "public, max-age=30");
  res.json(Object.fromEntries(rows.map((x) => [x.key, x.value])));
}));

export default r;
