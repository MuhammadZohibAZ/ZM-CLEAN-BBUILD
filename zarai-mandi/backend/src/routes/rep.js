import { Router } from "express";
import { all, one, run, tx } from "../db.js";
import { auth, fail, h, id, need, now, today } from "../http.js";
import { videoPay } from "../settings.js";
import { placeId } from "../places.js";

const r = Router();
r.use(auth("rep"));
r.use((req, res, next) => refreshPay(req, res, next).catch(next));

const COUNTED = "('sent','waiting','ops','accepted')";
// video pay is set in the admin panel (App settings → Rep app); VIDEO_PAY is the starting value
let VIDEO_PAY = Number(process.env.VIDEO_PAY || 50);
const refreshPay = async (_req, _res, next) => { VIDEO_PAY = await videoPay(); next(); };
const PERIOD_START = 12;

const dateOf = (v) => {
  if (!v) return today();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v))) fail(400, "date must be YYYY-MM-DD");
  return v;
};
const addDays = (iso, n) => new Date(Date.parse(iso) + n * 86_400_000).toISOString().slice(0, 10);
const isFriday = (iso) => new Date(iso).getUTCDay() === 5;

export function periodOf(q) {
  if (/^\d{4}-\d{2}$/.test(q ?? "")) return q;
  const t = today(), [y, m, d] = t.split("-").map(Number);
  return d >= PERIOD_START ? t.slice(0, 7) : new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7);
}
export function rangeOf(period) {
  const [y, m] = period.split("-").map(Number);
  return { from: `${period}-${PERIOD_START}`, to: new Date(Date.UTC(y, m, PERIOD_START - 1)).toISOString().slice(0, 10) };
}
const previousPeriod = (period) => {
  const [y, m] = period.split("-").map(Number);
  return new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7);
};

async function payDays(repId, from, to) {
  const last = to < today() ? to : today();
  if (from > last) return [];
  const stations = (await one("SELECT COUNT(*) n FROM rep_assignments WHERE rep_id=$1 AND active", repId)).n;
  const closed = new Map((await all(
    `SELECT date, reason FROM mandi_closed_days WHERE date BETWEEN $1 AND $2 AND (location_id IS NULL OR location_id IN
       (SELECT location_id FROM rep_assignments WHERE rep_id=$3 AND active))`, from, last, repId)).map((x) => [x.date, x.reason]));
  const rows = await all(
    `SELECT s.report_date d, s.completeness c, a.pay_full, a.pay_partial, a.location_id loc FROM rate_submissions s JOIN rep_assignments a ON a.id=s.assignment_id
     WHERE a.rep_id=$1 AND s.report_date BETWEEN $2 AND $3 AND s.status IN ${COUNTED}`, repId, from, last);
  const videos = await all("SELECT video_date d, location_id loc FROM rep_videos WHERE rep_id=$1 AND status<>'rejected' AND video_date BETWEEN $2 AND $3", repId, from, last);
  const notes = await all("SELECT date, reason FROM rep_day_notes WHERE rep_id=$1 AND date BETWEEN $2 AND $3", repId, from, last);
  const days = [];
  for (let date = from; date <= last; date = addDays(date, 1)) {
    const sent = rows.filter((x) => x.d === date);
    const full = sent.filter((x) => x.c === "full").length;
    const off = closed.has(date) || isFriday(date);
    const kind = !sent.length ? (off ? "c" : "a") : stations && full >= stations ? "f" : "h";
    const sentAt = new Set(sent.map((x) => x.loc));
    const vids = videos.filter((v) => v.d === date);
    const withVideo = [...sentAt].filter((loc) => vids.some((v) => v.loc === loc)).length || (sentAt.size && vids.some((v) => v.loc == null) ? 1 : 0);
    const why = notes.filter((n) => n.date === date).map((n) => n.reason).join("; ") || (off && !sent.length ? closed.get(date) || "Friday" : null);
    days.push({
      date, kind, reports: sent.length, videos: withVideo,
      amount: sent.reduce((t, x) => t + (x.c === "full" ? x.pay_full : x.pay_partial), 0) + withVideo * VIDEO_PAY,
      why,
    });
  }
  return days;
}
const periodDays = (repId, period) => { const { from, to } = rangeOf(period); return payDays(repId, from, to); };
const earnedOf = (days) => days.reduce((t, d) => t + d.amount, 0);
const countOf = (days, k) => days.filter((d) => d.kind === k).length;

r.get("/today", h(async (req, res) => {
  const date = dateOf(req.query.date);
  const [day] = await payDays(req.user.id, date, date);
  res.json({
    date,
    period: { key: periodOf(), ...rangeOf(periodOf()) },
    earned_today: day?.amount ?? 0,
    video_pay: VIDEO_PAY,
    closed: !!day && day.kind === "c",
    stations: await all(
      `SELECT a.id assignment_id, a.category, a.location_id, a.pay_full, a.pay_partial, l.name location, l.name_ur location_ur,
              s.id submission_id, COALESCE(s.status,'todo') status, s.completeness, s.submitted_at, s.sent_by
       FROM rep_assignments a JOIN locations l ON l.id=a.location_id
       LEFT JOIN rate_submissions s ON s.assignment_id=a.id AND s.report_date=$1
       WHERE a.rep_id=$2 AND a.active ORDER BY l.name, a.category`, date, req.user.id),
    commodities: await all("SELECT c.* FROM rep_commodities rc JOIN commodities c ON c.id=rc.commodity_id WHERE rc.rep_id=$1 ORDER BY c.category, c.name", req.user.id),
    video: (await one("SELECT * FROM rep_videos WHERE rep_id=$1 AND video_date=$2 ORDER BY id DESC LIMIT 1", req.user.id, date)) ?? null,
    account: await one("SELECT status, cnic_status, cnic_note, terms_accepted_at FROM rep_profiles WHERE user_id=$1", req.user.id),
  });
}));

r.get("/stations", h(async (req, res) => res.json({
  stations: await all(`SELECT a.*, l.name location, l.name_ur location_ur, l.district FROM rep_assignments a JOIN locations l ON l.id=a.location_id
                       WHERE a.rep_id=$1 AND a.active ORDER BY l.name`, req.user.id),
  requests: await all("SELECT * FROM station_requests WHERE rep_id=$1 ORDER BY id DESC", req.user.id),
})));

r.post("/station-requests", h(async (req, res) => {
  const name = String(need(req.body.name, "name")).trim();
  const cats = need(req.body.categories, "categories");
  if (!Array.isArray(cats) || !cats.length) fail(400, "pick at least one category");
  if (await one("SELECT 1 FROM station_requests WHERE rep_id=$1 AND name=$2 AND status='pending'", req.user.id, name)) fail(409, "already requested");
  res.status(201).json(await one("INSERT INTO station_requests (rep_id,name,categories) VALUES ($1,$2,$3) RETURNING *", req.user.id, name, JSON.stringify(cats)));
}));

r.get("/commodities", h(async (req, res) =>
  res.json(await all("SELECT c.* FROM rep_commodities rc JOIN commodities c ON c.id=rc.commodity_id WHERE rc.rep_id=$1 ORDER BY c.category, c.name", req.user.id))));

r.put("/commodities", h(async (req, res) => {
  const ids = need(req.body.commodity_ids, "commodity_ids");
  if (!Array.isArray(ids)) fail(400, "commodity_ids must be a list");
  const list = [...new Set(ids.map((x) => id(x, "commodity_ids")))];
  await tx(async () => {
    await run("DELETE FROM rep_commodities WHERE rep_id=$1", req.user.id);
    await run("INSERT INTO rep_commodities (rep_id,commodity_id) SELECT $1, unnest($2::int[]) ON CONFLICT DO NOTHING", req.user.id, list);
  });
  res.json({ ok: true, count: list.length });
}));

r.put("/submissions", h(async (req, res) => {
  const b = req.body;
  const a = b.assignment_id
    ? await one("SELECT * FROM rep_assignments WHERE id=$1 AND rep_id=$2 AND active", id(b.assignment_id, "assignment_id"), req.user.id)
    : await stationFor(req.user, b.station, b.category);
  if (!a) fail(404, "no such station");
  const date = dateOf(b.report_date);
  if (date > today()) fail(400, "date is in the future");
  const status = b.status === "draft" ? "draft" : "sent";
  const items = Array.isArray(b.items) ? b.items : [];
  if (status === "sent") {
    // a rep still under review can send too: every report waits for the admin's approval before customers see it
    if (!items.length) fail(400, "add at least one rate");
    for (const it of items) {
      if (!it.commodity_id && !String(it.name ?? "").trim()) fail(400, "commodity_id is required");
      if (it.price_min == null && it.price_max == null) fail(400, "each rate needs a price");
      if (it.price_min != null && it.price_max != null && Number(it.price_min) > Number(it.price_max)) fail(400, "Maximum is lower than Minimum");
      if (!it.rate_type && !b.rate_type) fail(400, "pick a rate type for each item");
    }
  }
  const old = await one("SELECT * FROM rate_submissions WHERE assignment_id=$1 AND report_date=$2", a.id, date);
  const reviewed = old && ["ops", "accepted"].includes(old.status);
  if (reviewed && status === "draft") fail(409, "this report is already checked and can't be changed");
  // One report per station per day (pay counts station-days). Each send is one product form: its products replace
  // their earlier rates in the report and the other products stay, so a rep can send several forms in a day.
  const resolved = [];
  for (const it of items)
    resolved.push({ ...it, commodity_id: it.commodity_id ? id(it.commodity_id, "commodity_id") : await commodityFor(it.name, b.product, a.category) });
  const ids = resolved.map((it) => it.commodity_id);
  if (old && old.status !== "draft" && date !== today()
      && await one("SELECT 1 FROM rates WHERE submission_id=$1 AND commodity_id = ANY($2::int[]) LIMIT 1", old.id, ids))
    fail(409, "sent reports can only be corrected on the same day");

  const sid = await tx(async () => {
    const vals = [status, b.completeness === "partial" ? "partial" : "full", b.rate_type ?? null, b.note ?? null, status === "sent" ? now() : null];
    // an accepted report keeps its status (its rates stay live); the new rates wait in the admin panel on their own
    const s = !old
      ? (await run("INSERT INTO rate_submissions (status,completeness,rate_type,note,submitted_at,assignment_id,report_date) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id", ...vals, a.id, date)).id
      : reviewed
        ? (await run("UPDATE rate_submissions SET updated_at=now() WHERE id=$1 RETURNING id", old.id)).id
        : (await run("UPDATE rate_submissions SET status=$1,completeness=$2,rate_type=$3,note=$4,submitted_at=$5,updated_at=now(),review_note=NULL WHERE id=$6 RETURNING id", ...vals, old.id)).id;
    await run("DELETE FROM rates WHERE submission_id=$1 AND commodity_id = ANY($2::int[])", s, ids);
    for (const it of resolved) {
      const min = it.price_min ?? null, max = it.price_max ?? null;
      const avg = min != null && max != null ? (Number(min) + Number(max)) / 2 : min ?? max;
      await run(`INSERT INTO rates (submission_id,commodity_id,location_id,rate_date,price_min,price_max,price_avg,rate_type,attributes,published)
                 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        s, it.commodity_id, a.location_id, date, min, max, avg, it.rate_type ?? b.rate_type ?? null,
        JSON.stringify(it.attributes ?? {}), false); // published when the admin accepts (db/admin.sql)
    }
    return s;
  });
  res.status(old ? 200 : 201).json(await submission(sid, req.user.id));
}));

/** A rep's station for this report: the mandi by name and the kind of product (Grain, Fertilizer…), as pay is
 * counted per station and kind. A rep without one yet gets it here, at that mandi or their own city. */
async function stationFor(user, station, category) {
  const cat = String(category || "Grain");
  const mine = await all("SELECT a.*, l.name location FROM rep_assignments a JOIN locations l ON l.id=a.location_id WHERE a.rep_id=$1 AND a.active", user.id);
  const name = String(station ?? "").trim().toLowerCase();
  const sameCat = (x) => x.category.toLowerCase() === cat.toLowerCase();
  // the named station for this kind of product; with no name, this rep's station for it (else their first)
  const found = name ? mine.find((x) => x.location.toLowerCase() === name && sameCat(x)) : mine.find(sameCat) ?? mine[0];
  if (found) return found;
  // a station for this kind of product is added (the admin sets its pay or removes it in Reps & stations)
  const loc = (station && (await placeId(station))) || user.location_id;
  if (!loc) fail(400, "pick your station first");
  return one(`INSERT INTO rep_assignments (rep_id,location_id,category) VALUES ($1,$2,$3)
              ON CONFLICT (rep_id,location_id,category) DO UPDATE SET active=true RETURNING *`, user.id, loc, cat);
}

/** The catalogue by-products (price data), by a forgiving form of their names: case, spaces, hyphens, word order
 * and "grade"/"quality" don't matter ("Maize Grade A" = "Maize A"). Reloaded every 10 minutes. */
const norm = (v) => String(v ?? "").toLowerCase().replace(/(grade|quality)/g, " ").replace(/[^a-z0-9]+/g, " ")
  .trim().split(" ").filter(Boolean).sort().join(" ");
let catalogueCache = null, catalogueAt = 0;
async function catalogue() {
  if (catalogueCache && Date.now() - catalogueAt < 10 * 60_000) return catalogueCache;
  const map = new Map();
  try {
    for (const b of await all("SELECT id, division, by_product, display_name FROM by_products"))
      for (const n of [b.display_name, b.by_product]) { const k = norm(n); if (k && !map.has(k)) map.set(k, b); }
  } catch { /* price data not imported yet: no links */ }
  catalogueCache = map; catalogueAt = Date.now();
  return map;
}

/** The commodity for an item the rep app sends by name (with its form's product name for context). It is linked to
 * its catalogue by-product, so an approved rate reaches the customer screens; a name the catalogue doesn't have is
 * still saved (the admin sees "not in the customer catalogue" with the report). */
async function commodityFor(name, product, category) {
  const n = String(name ?? "").trim();
  const map = await catalogue();
  const b = [norm(n), norm(`${product ?? ""} ${n}`)].map((k) => map.get(k)).find(Boolean) ?? null;
  if (b) {
    const linked = await one("SELECT id FROM commodities WHERE by_product_id=$1 ORDER BY id LIMIT 1", b.id);
    if (linked) return linked.id;
  }
  const same = await one("SELECT id FROM commodities WHERE lower(name)=lower($1) LIMIT 1", n);
  if (same) {
    if (b) await run("UPDATE commodities SET by_product_id=$1 WHERE id=$2 AND by_product_id IS NULL", b.id, same.id);
    return same.id;
  }
  return (await one(
    `INSERT INTO commodities (name,category,by_product_id) VALUES ($1,$2,$3)
     ON CONFLICT (name) DO UPDATE SET by_product_id=COALESCE(commodities.by_product_id, EXCLUDED.by_product_id) RETURNING id`,
    b ? b.display_name || b.by_product : n, b?.division ?? category ?? "Other", b?.id ?? null)).id;
}

async function submission(sid, repId) {
  const s = await one(`SELECT s.*, a.category, a.location_id, l.name location FROM rate_submissions s
                       JOIN rep_assignments a ON a.id=s.assignment_id JOIN locations l ON l.id=a.location_id
                       WHERE s.id=$1 AND a.rep_id=$2`, sid, repId);
  if (!s) return null;
  s.items = await all("SELECT r.*, c.name commodity FROM rates r JOIN commodities c ON c.id=r.commodity_id WHERE submission_id=$1 ORDER BY r.id", sid);
  return s;
}

r.get("/submissions", h(async (req, res) => {
  const { from, to } = rangeOf(periodOf(req.query.month));
  res.json(await all(
    `SELECT s.id, s.report_date, s.status, s.completeness, s.submitted_at, s.sent_by, s.review_note, a.category, l.name location,
            (SELECT COUNT(*) FROM rates WHERE submission_id=s.id) items
     FROM rate_submissions s JOIN rep_assignments a ON a.id=s.assignment_id JOIN locations l ON l.id=a.location_id
     WHERE a.rep_id=$1 AND s.report_date BETWEEN $2 AND $3 ORDER BY s.report_date DESC, l.name`, req.user.id, from, to));
}));

r.get("/submissions/:id", h(async (req, res) => {
  const s = await submission(id(req.params.id), req.user.id);
  s ? res.json(s) : res.status(404).json({ error: "not found" });
}));

r.delete("/submissions/:id", h(async (req, res) => {
  const s = await submission(id(req.params.id), req.user.id);
  if (!s) fail(404, "not found");
  if (s.status !== "draft") fail(409, "only drafts can be discarded");
  await run("DELETE FROM rate_submissions WHERE id=$1", s.id);
  res.json({ ok: true });
}));

r.get("/attendance", h(async (req, res) => {
  const period = periodOf(req.query.month);
  const days = await periodDays(req.user.id, period);
  res.json({
    month: period, ...rangeOf(period),
    full: countOf(days, "f"), half: countOf(days, "h"), missed: countOf(days, "a"), closed: countOf(days, "c"),
    videos: days.reduce((t, d) => t + d.videos, 0), earned: earnedOf(days), days,
  });
}));

r.get("/payslips/:month", h(async (req, res) => {
  const period = periodOf(req.params.month);
  const { from, to } = rangeOf(period);
  const days = await periodDays(req.user.id, period);
  const payout = await one("SELECT * FROM rep_payouts WHERE rep_id=$1 AND month=$2", req.user.id, period);
  const wallet = await one("SELECT code rep_code, wallet, wallet_number, account_title FROM rep_profiles WHERE user_id=$1", req.user.id);
  const earned = earnedOf(days);
  const prev = previousPeriod(period);
  const prevEarned = earnedOf(await periodDays(req.user.id, prev));
  const stations = await all(
    `SELECT l.name station, a.category,
            COUNT(*) FILTER (WHERE s.completeness='full') full_days,
            COUNT(*) FILTER (WHERE s.completeness='partial') partial_days,
            SUM(CASE s.completeness WHEN 'full' THEN a.pay_full ELSE a.pay_partial END) amount
     FROM rate_submissions s JOIN rep_assignments a ON a.id=s.assignment_id JOIN locations l ON l.id=a.location_id
     WHERE a.rep_id=$1 AND s.report_date BETWEEN $2 AND $3 AND s.status IN ${COUNTED}
     GROUP BY a.id, l.name ORDER BY l.name`, req.user.id, from, to);
  const videos = days.reduce((t, d) => t + d.videos, 0);
  res.json({
    month: period, from, to, slip_no: `${period.replace("-", "")}-${req.user.id}`, ...wallet,
    full_days: countOf(days, "f"),
    half_days: countOf(days, "h"),
    missed_days: countOf(days, "a"),
    closed_days: countOf(days, "c"),
    videos: { days: videos, pay: VIDEO_PAY, amount: videos * VIDEO_PAY },
    earned,
    previous: { month: prev, earned: prevEarned, difference: earned - prevEarned },
    stations,
    less: days.filter((d) => d.kind === "a" || d.kind === "h").map((d) => ({ date: d.date, kind: d.kind, why: d.why ?? "No rates sent" })),
    payout: payout ?? { status: "pending" },
    days,
  });
}));

r.get("/payouts", h(async (req, res) => res.json(await all("SELECT * FROM rep_payouts WHERE rep_id=$1 ORDER BY month DESC", req.user.id))));

r.post("/videos", h(async (req, res) => {
  const f = await one("SELECT * FROM files WHERE id=$1 AND owner_id=$2 AND kind='video'", id(need(req.body.file_id, "file_id"), "file_id"), req.user.id);
  if (!f) fail(400, "upload the video first");
  const tags = Array.isArray(req.body.tags) ? req.body.tags.map(String).slice(0, 10) : [];
  res.status(201).json(await one(
    `INSERT INTO rep_videos (rep_id,location_id,commodity_id,file_id,video_date,category,title,caption,tags)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
    req.user.id, req.body.location_id ?? null, req.body.commodity_id ?? null, f.id, dateOf(req.body.video_date),
    req.body.category ?? "products", req.body.title ?? null, req.body.caption ?? null, JSON.stringify(tags)));
}));

r.get("/videos", h(async (req, res) =>
  res.json(await all("SELECT v.*, '/files/' || v.file_id url FROM rep_videos v WHERE rep_id=$1 ORDER BY id DESC LIMIT 100", req.user.id))));

r.put("/cnic", h(async (req, res) => {
  const front = id(need(req.body.front_id, "front_id"), "front_id"), back = id(need(req.body.back_id, "back_id"), "back_id");
  const mine = await one("SELECT COUNT(*) n FROM files WHERE id = ANY($1::int[]) AND owner_id=$2 AND kind='cnic'", [front, back], req.user.id);
  if (mine.n < (front === back ? 1 : 2)) fail(400, "upload both CNIC photos first");
  await run("UPDATE rep_profiles SET cnic_front_id=$1, cnic_back_id=$2, cnic_status='review', cnic_note=NULL WHERE user_id=$3", front, back, req.user.id);
  res.json({ ok: true, cnic_status: "review" });
}));

r.post("/terms", h(async (req, res) => {
  await run("UPDATE rep_profiles SET terms_accepted_at=COALESCE(terms_accepted_at, now()) WHERE user_id=$1", req.user.id);
  res.json({ ok: true });
}));

export default r;
