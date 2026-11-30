// What the admin publishes, read by both apps without signing in.
//   GET /updates?audience=customer|rep&after=<id>&commodity_id=   newest first (rate updates, announcements, videos)
//   GET /config                                                    the settings the admin controls (app_settings)
import { Router } from "express";
import { all } from "../db.js";
import { h, id } from "../http.js";

const r = Router();

r.get("/updates", h(async (req, res) => {
  const audience = ["customer", "rep"].includes(req.query.audience) ? req.query.audience : null;
  const ids = req.query.commodity_id ? String(req.query.commodity_id).split(",").filter(Boolean).map((x) => id(x, "commodity_id")) : null;
  res.json(await all(
    `SELECT u.id, u.audience, u.kind, u.title, u.title_ur, u.body, u.body_ur, u.commodity_id, c.name commodity, c.category,
            u.location_id, u.link, u.data, u.created_at
     FROM updates u LEFT JOIN commodities c ON c.id=u.commodity_id
     WHERE NOT u.hidden AND ($1::text IS NULL OR u.audience IN ('all', $1)) AND u.id > $2::int
       AND ($3::int[] IS NULL OR u.commodity_id IS NULL OR u.commodity_id = ANY($3))
     ORDER BY u.id DESC LIMIT $4::int`,
    audience, Number(req.query.after) || 0, ids, Math.min(Number(req.query.limit) || 30, 100)));
}));

r.get("/config", h(async (_req, res) => {
  const rows = await all("SELECT key, value FROM app_settings");
  res.set("Cache-Control", "public, max-age=30");
  res.json(Object.fromEntries(rows.map((x) => [x.key, x.value])));
}));

export default r;
