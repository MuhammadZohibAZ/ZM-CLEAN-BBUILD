// What the admin publishes, read by both apps without signing in.
//   GET /updates?audience=customer|rep&after=<id>&commodity_id=   newest first (rate updates, announcements, videos)
//   GET /outlooks?by_product=                                      Ops' newest next-week outlook per mandi
//   GET /bulletins?by_product=&limit=                              Ops' mandi news bulletins, newest first
//   GET /config                                                    the settings the admin controls (app_settings)
//   GET /fx?days=                                                   US dollar rate (PKR per USD) per day, for rates in dollars
import { Router } from "express";
import { M, byId } from "../db.js";
import { h, id } from "../http.js";
import { nameKey, outlookOut } from "../outlooks.js";
import { bulletinOut } from "../bulletins.js";
import { fxRates } from "../fx.js";

const r = Router();

r.get("/fx", h(async (req, res) => {
  const out = await fxRates(req.query.days);
  res.set("Cache-Control", "public, max-age=1800");
  res.json(out);
}));

r.get("/updates", h(async (req, res) => {
  const audience = ["customer", "rep"].includes(req.query.audience) ? req.query.audience : null;
  const ids = req.query.commodity_id ? String(req.query.commodity_id).split(",").filter(Boolean).map((x) => id(x, "commodity_id")) : null;
  const filter = { hidden: false, kind: { $nin: ["outlook", "bulletin"] }, _id: { $gt: Number(req.query.after) || 0 } };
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

// Ops' news bulletins (the "New Maize Update, Chishtian" articles), newest first; one by-product or all.
r.get("/bulletins", h(async (req, res) => {
  const filter = { kind: "bulletin", hidden: false };
  const key = nameKey(req.query.by_product);
  if (key) filter["data.by_product_key"] = key;
  const list = await M.Update.find(filter).sort({ "data.date": -1, _id: -1 }).limit(Math.min(Number(req.query.limit) || 20, 50)).lean();
  res.set("Cache-Control", "public, max-age=30");
  res.json(list.map(bulletinOut).map(({ hidden: _h, ...b }) => b));
}));

r.get("/config", h(async (_req, res) => {
  const rows = await M.AppSetting.find({}, { key: 1, value: 1 }).lean();
  res.set("Cache-Control", "public, max-age=30");
  res.json(Object.fromEntries(rows.map((x) => [x.key, x.value])));
}));

export default r;
