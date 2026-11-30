// The admin panel's routes (/admin/*, app/admin.html). One place to run both apps:
// rep reports in for approval, rates out to customers, reps and stations, announcements,
// videos, payments, feedback and the settings both apps read (GET /config).
// Every route except /login needs an admin session (users.role = 'admin').
import { Router } from "express";
import crypto from "node:crypto";
import { all, one, run, tx } from "../db.js";
import { auth, emailOk, fail, h, id, need, newSession, today } from "../http.js";
import { forgetSettings } from "../settings.js";

const r = Router();

// ── Sign-in ──────────────────────────────────────────────────────────────────
// Passwords: scrypt, in admin_credentials. The first admin can come from ADMIN_EMAIL + ADMIN_PASSWORD
// (environment), so a fresh hosted database can be run without editing rows.
const hash = (pw, salt = crypto.randomBytes(16).toString("hex")) => `${salt}:${crypto.scryptSync(String(pw), salt, 32).toString("hex")}`;
const matches = (pw, stored) => {
  const [salt, h0] = String(stored).split(":");
  const h1 = crypto.scryptSync(String(pw), salt, 32).toString("hex");
  return h0 && h0.length === h1.length && crypto.timingSafeEqual(Buffer.from(h0), Buffer.from(h1));
};

export async function makeAdmin(email, password, name = "Admin") {
  const e = emailOk(email);
  if (String(password).length < 8) fail(400, "password must be at least 8 characters");
  return tx(async () => {
    let u = await one("SELECT * FROM users WHERE email=$1", e);
    if (!u) u = await one("INSERT INTO users (role,name,email,lang) VALUES ('admin',$1,$2,'en') RETURNING *", name, e);
    else if (u.role !== "admin") u = await one("UPDATE users SET role='admin' WHERE id=$1 RETURNING *", u.id);
    await run(`INSERT INTO admin_credentials (user_id,password_hash) VALUES ($1,$2)
               ON CONFLICT (user_id) DO UPDATE SET password_hash=EXCLUDED.password_hash`, u.id, hash(password));
    return u;
  });
}

r.post("/login", h(async (req, res) => {
  const email = emailOk(need(req.body.email, "email"));
  const password = String(need(req.body.password, "password"));
  let row = await one(`SELECT u.*, c.password_hash FROM users u JOIN admin_credentials c ON c.user_id=u.id
                       WHERE u.email=$1 AND u.role='admin' AND u.status='active'`, email);
  if (!row && process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD
      && email === process.env.ADMIN_EMAIL.trim().toLowerCase() && password === process.env.ADMIN_PASSWORD) {
    await makeAdmin(email, password);
    row = await one("SELECT u.*, c.password_hash FROM users u JOIN admin_credentials c ON c.user_id=u.id WHERE u.email=$1", email);
  }
  if (!row || !matches(password, row.password_hash)) fail(401, "wrong email or password");
  const { password_hash: _drop, ...user } = row;
  res.json({ token: await newSession(user.id), user });
}));

r.use(auth());
r.use((req, res, next) => (req.user.role === "admin" ? next() : res.status(403).json({ error: "admins only" })));

const log = (req, action, target, detail = {}) =>
  run("INSERT INTO admin_log (admin_id,action,target,detail) VALUES ($1,$2,$3,$4)", req.user.id, action, target, JSON.stringify(detail));

r.get("/me", h(async (req, res) => res.json({ id: req.user.id, name: req.user.name, email: req.user.email })));

// ── Dashboard ────────────────────────────────────────────────────────────────
r.get("/summary", h(async (_req, res) => {
  const n = async (sql, ...p) => Number((await one(sql, ...p)).n);
  res.json({
    pending_reports: await n("SELECT COUNT(*) n FROM rate_submissions WHERE status IN ('sent','waiting','ops')"),
    pending_rates: await n("SELECT COUNT(*) n FROM rates r JOIN rate_submissions s ON s.id=r.submission_id WHERE s.status IN ('sent','waiting','ops')"),
    pending_reps: await n("SELECT COUNT(*) n FROM rep_profiles WHERE status='pending'"),
    station_requests: await n("SELECT COUNT(*) n FROM station_requests WHERE status='pending'"),
    videos_to_review: await n("SELECT COUNT(*) n FROM rep_videos WHERE status='uploaded'"),
    payments_to_check: await n("SELECT COUNT(*) n FROM payments WHERE status='review'"),
    new_feedback: await n("SELECT COUNT(*) n FROM feedback WHERE status='new'"),
    customers: await n("SELECT COUNT(*) n FROM users WHERE role='customer' AND status<>'deleted'"),
    reps: await n("SELECT COUNT(*) n FROM rep_profiles WHERE status='active'"),
    approved_today: await n("SELECT COUNT(*) n FROM price_records WHERE source IN ('rep','admin') AND (created_at AT TIME ZONE 'Asia/Karachi')::date = (now() AT TIME ZONE 'Asia/Karachi')::date"),
    price_records: await n("SELECT COUNT(*) n FROM price_records"),
    latest_day: (await one("SELECT MAX(record_date) d FROM price_records")).d,
  });
}));

// ── Rep reports → approval ───────────────────────────────────────────────────
const SUBMISSION = `
  SELECT s.*, a.category, a.location_id, l.name location, l.district, l.province, u.id rep_id, u.name rep_name, u.phone rep_phone, p.code rep_code,
         COALESCE((SELECT json_agg(json_build_object('id', r.id, 'commodity_id', r.commodity_id, 'commodity', c.name, 'commodity_ur', c.name_ur,
                     'category', c.category, 'price_min', r.price_min, 'price_max', r.price_max, 'rate_type', r.rate_type,
                     'attributes', r.attributes, 'published', r.published,
                     'last', (SELECT json_build_object('min', pr.minimum, 'max', pr.maximum, 'date', pr.record_date)
                              FROM by_products b JOIN price_records pr ON pr.product=COALESCE(b.product,b.division)
                                AND pr.by_product=COALESCE(b.matched_by_product,b.by_product) AND pr.station=l.name AND pr.rate_id IS DISTINCT FROM r.id
                              WHERE b.id=c.by_product_id ORDER BY pr.record_date DESC, pr.id DESC LIMIT 1))
                   ORDER BY c.name) FROM rates r JOIN commodities c ON c.id=r.commodity_id WHERE r.submission_id=s.id), '[]') items
  FROM rate_submissions s JOIN rep_assignments a ON a.id=s.assignment_id JOIN locations l ON l.id=a.location_id
  JOIN users u ON u.id=a.rep_id LEFT JOIN rep_profiles p ON p.user_id=u.id`;

r.get("/submissions", h(async (req, res) => {
  const status = String(req.query.status || "pending");
  const where = status === "pending" ? "s.status IN ('sent','waiting','ops')" : status === "all" ? "s.status <> 'draft'" : "s.status = $3";
  res.json(await all(
    `${SUBMISSION} WHERE ${where} AND ($1::date IS NULL OR s.report_date=$1) AND ($2::int IS NULL OR u.id=$2)
     ORDER BY s.submitted_at DESC NULLS LAST, s.id DESC LIMIT 200`,
    req.query.date || null, req.query.rep_id ? id(req.query.rep_id) : null, ...(status === "pending" || status === "all" ? [] : [status])));
}));

/** Approve / reject / hold a report. Prices can be corrected first (items: [{id, price_min, price_max, rate_type}]). */
async function review(req, sid, b) {
  const status = need(b.status, "status");
  if (!["accepted", "rejected", "waiting", "sent"].includes(status)) fail(400, "status must be accepted, rejected or waiting");
  const s = await one("SELECT * FROM rate_submissions WHERE id=$1", sid);
  if (!s || s.status === "draft") fail(404, "no such report");
  await tx(async () => {
    for (const it of Array.isArray(b.items) ? b.items : []) {
      const min = it.price_min ?? null, max = it.price_max ?? null;
      if (min != null && max != null && Number(min) > Number(max)) fail(400, "Maximum is lower than Minimum");
      const avg = min != null && max != null ? (Number(min) + Number(max)) / 2 : min ?? max;
      await run("UPDATE rates SET price_min=$1, price_max=$2, price_avg=$3, rate_type=COALESCE($4, rate_type) WHERE id=$5 AND submission_id=$6",
        min, max, avg, it.rate_type ?? null, id(it.id), sid);
    }
    // re-accepting after an edit: take the old rows out first, so the trigger writes the new prices
    if (s.status === "accepted" && status === "accepted" && b.items?.length) await run("UPDATE rate_submissions SET status='waiting' WHERE id=$1", sid);
    await run("UPDATE rate_submissions SET status=$1, review_note=$2, updated_at=now() WHERE id=$3", status, b.review_note ?? null, sid);
  });
  await log(req, `report ${status}`, `submission ${sid}`, { note: b.review_note ?? null, edited: (b.items ?? []).length });
}

r.patch("/submissions/:id", h(async (req, res) => {
  const sid = id(req.params.id);
  await review(req, sid, req.body);
  res.json(await one(`${SUBMISSION} WHERE s.id=$1`, sid));
}));

r.post("/submissions/bulk", h(async (req, res) => {
  const ids = need(req.body.ids, "ids");
  if (!Array.isArray(ids) || !ids.length) fail(400, "ids must be a list");
  for (const sid of ids) await review(req, id(sid), { status: req.body.status, review_note: req.body.review_note });
  res.json({ ok: true, count: ids.length });
}));

// ── Rates the admin adds or takes down ───────────────────────────────────────
r.post("/rates", h(async (req, res) => {
  const b = req.body;
  const cid = id(need(b.commodity_id, "commodity_id"), "commodity_id");
  const lid = id(need(b.location_id, "location_id"), "location_id");
  const min = b.price_min ?? null, max = b.price_max ?? null;
  if (min == null && max == null) fail(400, "a price is needed");
  if (min != null && max != null && Number(min) > Number(max)) fail(400, "Maximum is lower than Minimum");
  const date = b.rate_date || today();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) fail(400, "rate_date must be YYYY-MM-DD");
  const avg = min != null && max != null ? (Number(min) + Number(max)) / 2 : min ?? max;
  const rate = await tx(async () => {
    const x = await one(`INSERT INTO rates (commodity_id,location_id,rate_date,price_min,price_max,price_avg,rate_type,attributes,published)
                         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,true) RETURNING *`,
      cid, lid, date, min, max, avg, b.rate_type ?? null, JSON.stringify(b.attributes ?? {}));
    await run("SELECT publish_rate_record($1,'admin')", x.id);
    const c = await one("SELECT name, name_ur FROM commodities WHERE id=$1", cid);
    const l = await one("SELECT name FROM locations WHERE id=$1", lid);
    const n = (v) => Math.round(Number(v)).toLocaleString("en-US");
    const price = `Rs ${n(min ?? max)}${max != null && min != null && Number(max) !== Number(min) ? "–" + n(max) : ""}`;
    if (b.announce !== false) {
      await run(`INSERT INTO updates (audience,kind,title,title_ur,body,commodity_id,location_id,link,data,created_by)
                 VALUES ('all','rate',$1,$2,$3,$4,$5,'rates',$6,$7)`,
        `New rate: ${c.name}`, `نیا ریٹ: ${c.name_ur || c.name}`, `${l.name} · ${price}`, cid, lid,
        JSON.stringify({ rate_id: x.id, rate_date: date, price_min: min, price_max: max, commodity: c.name, location: l.name }), req.user.id);
      await run("SELECT notify_followers($1,$2,$3,'rates')", cid, `New rate: ${c.name}`, `${l.name} · ${price}`);
    }
    return x;
  });
  await log(req, "rate added", `rate ${rate.id}`, { commodity_id: cid, location_id: lid, min, max, date });
  res.status(201).json(rate);
}));

/** Rates that reached customers from reps and admins (newest first). */
r.get("/rates", h(async (req, res) => {
  res.json(await all(
    `SELECT pr.id record_id, pr.rate_id, pr.source, pr.record_date, pr.price_type, pr.product, pr.by_product, pr.station, pr.district, pr.province,
            pr.minimum, pr.maximum, pr.created_at, s.id submission_id, u.name rep_name
     FROM price_records pr LEFT JOIN rates r ON r.id=pr.rate_id LEFT JOIN rate_submissions s ON s.id=r.submission_id
     LEFT JOIN rep_assignments a ON a.id=s.assignment_id LEFT JOIN users u ON u.id=a.rep_id
     WHERE pr.source IN ('rep','admin') AND ($1::text IS NULL OR pr.source=$1)
     ORDER BY pr.created_at DESC, pr.id DESC LIMIT 200`, req.query.source || null));
}));

r.delete("/rates/:rateId", h(async (req, res) => {
  const rid = id(req.params.rateId);
  const rate = await one("SELECT * FROM rates WHERE id=$1", rid);
  if (!rate) fail(404, "no such rate");
  if (rate.submission_id) {
    // a rep's rate: the whole report goes back to "waiting"
    await run("UPDATE rate_submissions SET status='waiting', review_note=$1 WHERE id=$2", req.body?.reason ?? "Taken down by the team", rate.submission_id);
  } else {
    await run("DELETE FROM rates WHERE id=$1", rid); // price_records row goes with it
  }
  await log(req, "rate taken down", `rate ${rid}`);
  res.json({ ok: true });
}));

// ── Reps and stations ────────────────────────────────────────────────────────
r.get("/reps", h(async (req, res) => {
  res.json(await all(
    `SELECT u.id, u.name, u.phone, u.email, u.created_at, l.name city, l.district, l.province, p.*,
            COALESCE((SELECT json_agg(json_build_object('id', a.id, 'location_id', a.location_id, 'location', l2.name, 'category', a.category,
                        'pay_full', a.pay_full, 'pay_partial', a.pay_partial, 'active', a.active) ORDER BY l2.name)
                      FROM rep_assignments a JOIN locations l2 ON l2.id=a.location_id WHERE a.rep_id=u.id), '[]') stations,
            (SELECT COUNT(*) FROM rate_submissions s JOIN rep_assignments a ON a.id=s.assignment_id WHERE a.rep_id=u.id AND s.status<>'draft') reports
     FROM users u JOIN rep_profiles p ON p.user_id=u.id LEFT JOIN locations l ON l.id=u.location_id
     WHERE ($1::text IS NULL OR p.status=$1) ORDER BY (p.status='pending') DESC, u.created_at DESC LIMIT 300`, req.query.status || null));
}));

r.patch("/reps/:id", h(async (req, res) => {
  const uid = id(req.params.id);
  const b = req.body;
  if (b.status && !["pending", "active", "blocked"].includes(b.status)) fail(400, "status must be pending, active or blocked");
  if (b.cnic_status && !["missing", "review", "ok", "retake"].includes(b.cnic_status)) fail(400, "bad cnic_status");
  const p = await one(
    `UPDATE rep_profiles SET status=COALESCE($1,status), cnic_status=COALESCE($2,cnic_status), cnic_note=COALESCE($3,cnic_note),
            code=CASE WHEN $1='active' THEN COALESCE(code, 'ZM-' || lpad(user_id::text, 4, '0')) ELSE code END,
            verified_at=CASE WHEN $1='active' THEN COALESCE(verified_at, now()) ELSE verified_at END
     WHERE user_id=$4 RETURNING *`, b.status ?? null, b.cnic_status ?? null, b.cnic_note ?? null, uid);
  if (!p) fail(404, "no such rep");
  if (b.cnic_status === "retake")
    await run("INSERT INTO notifications (user_id,kind,title,body,link) VALUES ($1,'info','Please send your CNIC again',$2,'profile')", uid, b.cnic_note ?? null);
  await log(req, "rep updated", `rep ${uid}`, b);
  res.json(p);
}));

r.post("/reps/:id/stations", h(async (req, res) => {
  const uid = id(req.params.id);
  const b = req.body;
  const a = await one(
    `INSERT INTO rep_assignments (rep_id,location_id,category,pay_full,pay_partial) VALUES ($1,$2,$3,$4,$5)
     ON CONFLICT (rep_id,location_id,category) DO UPDATE SET active=true, pay_full=EXCLUDED.pay_full, pay_partial=EXCLUDED.pay_partial RETURNING *`,
    uid, id(need(b.location_id, "location_id"), "location_id"), String(need(b.category, "category")), Number(b.pay_full ?? 50), Number(b.pay_partial ?? 25));
  await log(req, "station given", `rep ${uid}`, b);
  res.status(201).json(a);
}));

r.delete("/stations/:id", h(async (req, res) => {
  await run("UPDATE rep_assignments SET active=false WHERE id=$1", id(req.params.id));
  await log(req, "station removed", `assignment ${req.params.id}`);
  res.json({ ok: true });
}));

r.get("/station-requests", h(async (req, res) => res.json(await all(
  `SELECT q.*, u.name rep_name, u.phone rep_phone FROM station_requests q JOIN users u ON u.id=q.rep_id
   WHERE ($1::text IS NULL OR q.status=$1) ORDER BY q.id DESC LIMIT 200`, req.query.status || null))));

/** Approve: the station (an existing mandi, or a new one by name) is given for each asked category. */
r.patch("/station-requests/:id", h(async (req, res) => {
  const q = await one("SELECT * FROM station_requests WHERE id=$1", id(req.params.id));
  if (!q) fail(404, "no such request");
  const status = need(req.body.status, "status");
  if (!["approved", "rejected"].includes(status)) fail(400, "status must be approved or rejected");
  await tx(async () => {
    if (status === "approved") {
      const loc = req.body.location_id
        ? id(req.body.location_id, "location_id")
        : (await one("SELECT id FROM locations WHERE lower(name)=lower($1) LIMIT 1", q.name))?.id
          ?? (await one("INSERT INTO locations (name,district,province,kind) VALUES ($1,$2,$3,'mandi') RETURNING id", q.name, req.body.district ?? null, req.body.province ?? null)).id;
      for (const category of q.categories)
        await run(`INSERT INTO rep_assignments (rep_id,location_id,category,pay_full,pay_partial) VALUES ($1,$2,$3,50,25)
                   ON CONFLICT (rep_id,location_id,category) DO UPDATE SET active=true`, q.rep_id, loc, category);
    }
    await run("UPDATE station_requests SET status=$1, reply=$2 WHERE id=$3", status, req.body.reply ?? null, q.id);
  });
  await log(req, `station request ${status}`, `request ${q.id}`);
  res.json({ ok: true });
}));

// ── Announcements and other updates to the apps ──────────────────────────────
r.get("/updates", h(async (_req, res) => res.json(await all(
  `SELECT u.*, c.name commodity, a.name created_by_name FROM updates u LEFT JOIN commodities c ON c.id=u.commodity_id
   LEFT JOIN users a ON a.id=u.created_by ORDER BY u.id DESC LIMIT 200`))));

r.post("/updates", h(async (req, res) => {
  const b = req.body;
  const audience = ["all", "customer", "rep"].includes(b.audience) ? b.audience : "all";
  const title = String(need(b.title, "title")).trim();
  const u = await one(
    `INSERT INTO updates (audience,kind,title,title_ur,body,body_ur,commodity_id,link,created_by)
     VALUES ($1,'announcement',$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
    audience, title, b.title_ur || null, b.body || null, b.body_ur || null, b.commodity_id ? id(b.commodity_id) : null, b.link || null, req.user.id);
  // and each signed-in user of that app gets it in their notifications
  if (b.notify !== false)
    await run(`INSERT INTO notifications (user_id,kind,title,body,link)
               SELECT id,'info',$1,$2,$3 FROM users WHERE status='active' AND role<>'admin' AND ($4='all' OR role=$4)`,
      title, b.body || null, b.link || null, audience);
  await log(req, "update sent", `update ${u.id}`, { audience, title });
  res.status(201).json(u);
}));

r.patch("/updates/:id", h(async (req, res) => {
  const u = await one("UPDATE updates SET hidden=COALESCE($1,hidden) WHERE id=$2 RETURNING *", req.body.hidden ?? null, id(req.params.id));
  if (!u) fail(404, "no such update");
  await log(req, req.body.hidden ? "update hidden" : "update shown", `update ${u.id}`);
  res.json(u);
}));

// ── Videos (media) ───────────────────────────────────────────────────────────
r.get("/videos", h(async (req, res) => res.json(await all(
  `SELECT v.*, u.name rep_name, c.name commodity, l.name location FROM rep_videos v LEFT JOIN users u ON u.id=v.rep_id
   LEFT JOIN commodities c ON c.id=v.commodity_id LEFT JOIN locations l ON l.id=v.location_id
   WHERE ($1::text IS NULL OR v.status=$1) ORDER BY v.id DESC LIMIT 200`, req.query.status || null))));

r.patch("/videos/:id", h(async (req, res) => {
  const status = need(req.body.status, "status");
  if (!["approved", "rejected", "uploaded"].includes(status)) fail(400, "status must be approved or rejected");
  const v = await one("UPDATE rep_videos SET status=$1, title=COALESCE($2,title), caption=COALESCE($3,caption) WHERE id=$4 RETURNING *",
    status, req.body.title ?? null, req.body.caption ?? null, id(req.params.id));
  if (!v) fail(404, "no such video");
  if (status === "approved")
    await run(`INSERT INTO updates (audience,kind,title,body,commodity_id,link,data,created_by) VALUES ('customer','media',$1,$2,$3,'videos',$4,$5)`,
      `New video${v.title ? ": " + v.title : ""}`, v.caption, v.commodity_id, JSON.stringify({ video_id: v.id, file_id: v.file_id }), req.user.id);
  if (v.rep_id)
    await run("INSERT INTO notifications (user_id,kind,title,body,link) VALUES ($1,'review',$2,$3,'videos')", v.rep_id,
      status === "approved" ? "Video approved" : status === "rejected" ? "Video not approved" : "Video in review", req.body.note ?? v.title);
  await log(req, `video ${status}`, `video ${v.id}`);
  res.json(v);
}));

// ── Settings both apps read ──────────────────────────────────────────────────
r.get("/settings", h(async (_req, res) => res.json(await all("SELECT * FROM app_settings ORDER BY key"))));

r.put("/settings/:key", h(async (req, res) => {
  const key = String(req.params.key);
  if (!/^[a-z_]{2,40}$/.test(key)) fail(400, "bad key");
  if (req.body.value === undefined) fail(400, "value is required");
  const s = await one(`INSERT INTO app_settings (key,value,updated_by,updated_at) VALUES ($1,$2,$3,now())
                       ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, updated_by=EXCLUDED.updated_by, updated_at=now() RETURNING *`,
    key, JSON.stringify(req.body.value), req.user.id);
  forgetSettings();
  // the price is per product in the backend: one price for all of them
  if (key === "price_month" && Number(req.body.value) > 0) await run("UPDATE commodities SET price_month=$1", Math.round(Number(req.body.value)));
  await log(req, "setting changed", key, { value: req.body.value });
  res.json(s);
}));

// ── Payments, feedback, users ────────────────────────────────────────────────
r.get("/payments", h(async (req, res) => res.json(await all(
  `SELECT p.*, u.name user_name, u.phone user_phone,
          (SELECT string_agg(c.name, ', ') FROM payment_items i JOIN commodities c ON c.id=i.commodity_id WHERE i.payment_id=p.id) products
   FROM payments p JOIN users u ON u.id=p.user_id WHERE ($1::text IS NULL OR p.status=$1) ORDER BY p.id DESC LIMIT 200`, req.query.status || null))));

r.patch("/payments/:id", h(async (req, res) => {
  const status = need(req.body.status, "status");
  if (!["paid", "failed"].includes(status)) fail(400, "status must be paid or failed");
  const p = await one("UPDATE payments SET status=$1 WHERE id=$2 AND status='review' RETURNING *", status, id(req.params.id));
  if (!p) fail(409, "only payments waiting for a check can be marked");
  await log(req, `payment ${status}`, `payment ${p.id}`);
  res.json(p);
}));

r.get("/feedback", h(async (_req, res) => res.json(await all(
  `SELECT f.*, u.name user_name, u.role user_role FROM feedback f LEFT JOIN users u ON u.id=f.user_id ORDER BY f.id DESC LIMIT 200`))));

r.patch("/feedback/:id", h(async (req, res) => {
  const f = await one("UPDATE feedback SET status=$1 WHERE id=$2 RETURNING *", need(req.body.status, "status"), id(req.params.id));
  if (!f) fail(404, "no such message");
  res.json(f);
}));

r.get("/users", h(async (req, res) => {
  const q = req.query.q ? `%${req.query.q}%` : null;
  res.json(await all(
    `SELECT u.id, u.role, u.name, u.phone, u.email, u.status, u.created_at, u.trial_ends_at, l.name city,
            (SELECT string_agg(c.name, ', ') FROM subscriptions s JOIN commodities c ON c.id=s.commodity_id
             WHERE s.user_id=u.id AND s.status='active' AND s.ends_at>now()) subscribed
     FROM users u LEFT JOIN locations l ON l.id=u.location_id
     WHERE u.role<>'admin' AND ($1::text IS NULL OR u.role=$1) AND ($2::text IS NULL OR u.name ILIKE $2 OR u.phone ILIKE $2 OR u.email ILIKE $2)
     ORDER BY u.id DESC LIMIT 300`, req.query.role || null, q));
}));

r.patch("/users/:id", h(async (req, res) => {
  const status = need(req.body.status, "status");
  if (!["active", "blocked"].includes(status)) fail(400, "status must be active or blocked");
  const u = await one("UPDATE users SET status=$1 WHERE id=$2 AND role<>'admin' RETURNING id, status", status, id(req.params.id));
  if (!u) fail(404, "no such user");
  if (status === "blocked") await run("DELETE FROM sessions WHERE user_id=$1", u.id);
  await log(req, `user ${status}`, `user ${u.id}`);
  res.json(u);
}));

r.get("/log", h(async (_req, res) => res.json(await all(
  `SELECT g.*, u.name admin_name FROM admin_log g LEFT JOIN users u ON u.id=g.admin_id ORDER BY g.id DESC LIMIT 200`))));

export default r;
