import { Router } from "express";
import { all, one } from "../db.js";
import { auth, h, id } from "../http.js";
import { access } from "./customer.js";
import { trialHistoryDays } from "../settings.js";

const r = Router();
const like = (q) => `%${String(q ?? "").trim()}%`;
const optId = (v, name) => (v === undefined || v === "" ? null : id(v, name));

r.get("/locations", h(async (req, res) => {
  const { q, kind } = req.query;
  res.json(await all(
    `SELECT * FROM locations WHERE ($1::text IS NULL OR kind=$1) AND ($2::text IS NULL OR name ILIKE $3 OR name_ur ILIKE $3 OR district ILIKE $3)
     ORDER BY name LIMIT 500`, kind ?? null, q ?? null, like(q)));
}));

r.get("/commodities", h(async (req, res) => {
  const { q, category } = req.query;
  res.json(await all(
    `SELECT * FROM commodities WHERE active AND ($1::text IS NULL OR category=$1) AND ($2::text IS NULL OR name ILIKE $3 OR name_ur ILIKE $3)
     ORDER BY category, name`, category ?? null, q ?? null, like(q)));
}));

r.get("/categories", h(async (_req, res) =>
  res.json(await all("SELECT category, COUNT(*) commodities FROM commodities WHERE active GROUP BY category ORDER BY category"))));

r.get("/search", h(async (req, res) => {
  const q = like(req.query.q);
  res.json({
    commodities: await all("SELECT id,name,name_ur,category,icon FROM commodities WHERE active AND (name ILIKE $1 OR name_ur ILIKE $1) ORDER BY name LIMIT 20", q),
    locations: await all("SELECT id,name,name_ur,district,kind FROM locations WHERE name ILIKE $1 OR name_ur ILIKE $1 OR district ILIKE $1 ORDER BY name LIMIT 20", q),
  });
}));

const RATE = `SELECT r.id, r.commodity_id, c.name commodity, c.name_ur commodity_ur, c.unit, r.location_id, l.name location, l.name_ur location_ur,
                     r.rate_date, r.price_min, r.price_max, r.price_avg, r.attributes
              FROM rates r JOIN commodities c ON c.id=r.commodity_id JOIN locations l ON l.id=r.location_id`;

r.get("/rates/latest", h(async (req, res) => {
  const { category } = req.query;
  res.json(await all(
    `${RATE} JOIN (SELECT commodity_id cid, location_id lid, MAX(rate_date) d FROM rates WHERE published GROUP BY commodity_id, location_id) m
       ON m.cid=r.commodity_id AND m.lid=r.location_id AND m.d=r.rate_date
     WHERE r.published AND ($1::int IS NULL OR r.commodity_id=$1) AND ($2::int IS NULL OR r.location_id=$2) AND ($3::text IS NULL OR c.category=$3)
     ORDER BY c.name, r.price_avg DESC NULLS LAST LIMIT 1000`,
    optId(req.query.commodity_id, "commodity_id"), optId(req.query.location_id, "location_id"), category ?? null));
}));

r.get("/rates/history", auth(), h(async (req, res) => {
  const cid = id(req.query.commodity_id, "commodity_id");
  const a = await access(req.user.id);
  const p = a.products.filter((x) => x.id === cid);
  if (!a.all && !p.length) return res.status(402).json({ error: "subscribe to see this product's rates" });
  const onlyTrial = !a.all && p.every((x) => x.via === "trial");
  const days = Math.min(Number(req.query.days) || 30, onlyTrial ? await trialHistoryDays() : 730);
  res.json(await all(
    `SELECT rate_date, MIN(price_min) price_min, MAX(price_max) price_max, ROUND(AVG(price_avg)::numeric, 2) price_avg, COUNT(*) reports
     FROM rates WHERE published AND commodity_id=$1 AND ($2::int IS NULL OR location_id=$2)
       AND rate_date >= (now() AT TIME ZONE 'Asia/Karachi')::date - $3::int
     GROUP BY rate_date ORDER BY rate_date`, cid, optId(req.query.location_id, "location_id"), days));
}));

const idList = (v, name) => (v ? String(v).split(",").filter(Boolean).map((x) => id(x, name)) : null);
const textList = (v) => (v ? String(v).split(",").map((x) => x.trim()).filter(Boolean) : null);

r.get("/rates/feed", h(async (req, res) => {
  const before = Number(req.query.before) || Number.MAX_SAFE_INTEGER;
  res.json(await all(
    `SELECT r.id, r.commodity_id, c.name commodity, c.name_ur commodity_ur, c.category, c.unit,
            r.location_id, l.name location, l.name_ur location_ur, l.district, l.province,
            r.rate_date, r.rate_type, r.price_min, r.price_max, r.price_avg, r.attributes, s.submitted_at
     FROM rates r JOIN commodities c ON c.id=r.commodity_id JOIN locations l ON l.id=r.location_id
     LEFT JOIN rate_submissions s ON s.id=r.submission_id
     WHERE r.published AND r.id<$1::bigint
       AND ($2::int[] IS NULL OR r.commodity_id = ANY($2))
       AND ($3::text[] IS NULL OR c.category = ANY($3))
       AND ($4::int[] IS NULL OR r.location_id = ANY($4))
       AND ($5::text[] IS NULL OR l.province = ANY($5) OR l.district = ANY($5))
       AND ($6::text[] IS NULL OR r.rate_type = ANY($6))
     ORDER BY r.id DESC LIMIT 50`,
    before, idList(req.query.commodity_id, "commodity_id"), textList(req.query.category),
    idList(req.query.location_id, "location_id"), textList(req.query.province), textList(req.query.rate_type)));
}));

r.get("/rate-types", h(async (_req, res) =>
  res.json(await all("SELECT rate_type, COUNT(*) rates FROM rates WHERE published AND rate_type IS NOT NULL GROUP BY rate_type ORDER BY COUNT(*) DESC"))));

r.get("/rates/:id", h(async (req, res) => {
  const row = await one(`${RATE} WHERE r.id=$1 AND r.published`, id(req.params.id));
  row ? res.json(row) : res.status(404).json({ error: "not found" });
}));

export default r;
