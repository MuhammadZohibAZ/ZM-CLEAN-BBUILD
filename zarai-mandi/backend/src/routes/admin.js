// The admin panel's routes (/admin/*, app/admin.html). One place to run both apps:
// rep reports in for approval, rates out to customers, reps and stations, announcements,
// videos, payments, payouts, feedback and the settings both apps read (GET /config).
// Every route except /login needs an admin session (users.role = 'admin').
import { Router } from "express";
import crypto from "node:crypto";
import { M, byId, insert, out, outAll, tx } from "../db.js";
import { auth, contains, emailOk, fail, h, id, need, newSession, pkDayStart, today } from "../http.js";
import { forgetSettings } from "../settings.js";
import { botReview, botSettings } from "../bot.js";
import { nameKey, outlookOut } from "../outlooks.js";
import { bulletinData, bulletinOut } from "../bulletins.js";
import {
  acceptNewRates, notify, onDirectPaymentChecked, onPayoutStatus, onRepApproved, onStationReply,
  publishRateRecord, setSubmissionStatus, unpublishRates,
} from "../events.js";

const r = Router();

// ── Sign-in ──────────────────────────────────────────────────────────────────
// Passwords: scrypt, in admin_credentials. The first admin can come from ADMIN_EMAIL + ADMIN_PASSWORD
// (environment), so a fresh hosted database can be run without editing documents.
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
    let u = await M.User.findOne({ email: e }).lean();
    if (!u) u = await insert(M.User, { role: "admin", name, email: e, lang: "en" });
    else if (u.role !== "admin") await M.User.updateOne({ _id: u._id }, { $set: { role: "admin" } });
    await M.AdminCredential.updateOne({ user_id: u._id }, { $set: { password_hash: hash(password) } }, { upsert: true });
    return out(await M.User.findById(u._id).lean());
  });
}

async function adminWithPassword(email) {
  const u = await M.User.findOne({ email, role: "admin", status: "active" }).lean();
  const c = u && (await M.AdminCredential.findOne({ user_id: u._id }).lean());
  return c ? { ...out(u), password_hash: c.password_hash } : null;
}

r.post("/login", h(async (req, res) => {
  const email = emailOk(need(req.body.email, "email"));
  const password = String(need(req.body.password, "password"));
  let row = await adminWithPassword(email);
  if (!row && process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD
      && email === process.env.ADMIN_EMAIL.trim().toLowerCase() && password === process.env.ADMIN_PASSWORD) {
    await makeAdmin(email, password);
    row = await adminWithPassword(email);
  }
  if (!row || !matches(password, row.password_hash)) fail(401, "wrong email or password");
  const { password_hash: _drop, ...user } = row;
  res.json({ token: await newSession(user.id), user });
}));

r.use(auth());
r.use((req, res, next) => (req.user.role === "admin" ? next() : res.status(403).json({ error: "admins only" })));

const log = (req, action, target, detail = {}) => insert(M.AdminLog, { admin_id: req.user.id, action, target, detail });

r.get("/me", h(async (req, res) => res.json({ id: req.user.id, name: req.user.name, email: req.user.email })));

const PENDING = ["sent", "waiting", "ops"];
/** Reports waiting for the admin: not reviewed yet, or accepted with rates the rep added later that day. */
const pendingFilter = async () => ({
  $or: [{ status: { $in: PENDING } }, { status: "accepted", _id: { $in: await M.Rate.distinct("submission_id", { published: false }) } }],
});

// ── Dashboard ────────────────────────────────────────────────────────────────
r.get("/summary", h(async (_req, res) => {
  const pendingIds = await M.RateSubmission.distinct("_id", await pendingFilter());
  const acceptedIds = await M.RateSubmission.distinct("_id", { _id: { $in: pendingIds }, status: "accepted" });
  const latest = await M.PriceRecord.findOne({}, { record_date: 1 }).sort({ record_date: -1 }).lean();
  res.json({
    pending_reports: pendingIds.length,
    pending_rates: await M.Rate.countDocuments({ $or: [
      { submission_id: { $in: pendingIds.filter((x) => !acceptedIds.includes(x)) } },
      { submission_id: { $in: acceptedIds }, published: false },
    ] }),
    pending_reps: await M.RepProfile.countDocuments({ status: "pending" }),
    station_requests: await M.StationRequest.countDocuments({ status: "pending" }),
    videos_to_review: await M.RepVideo.countDocuments({ status: "uploaded" }),
    payments_to_check: await M.Payment.countDocuments({ status: "review" }),
    new_feedback: await M.Feedback.countDocuments({ status: "new" }),
    customers: await M.User.countDocuments({ role: "customer", status: { $ne: "deleted" } }),
    reps: await M.RepProfile.countDocuments({ status: "active" }),
    approved_today: await M.PriceRecord.countDocuments({ source: { $in: ["rep", "admin"] }, created_at: { $gte: pkDayStart(today()) } }),
    price_records: await M.PriceRecord.estimatedDocumentCount(),
    latest_day: latest?.record_date ?? null,
  });
}));

// ── Rep reports → approval ───────────────────────────────────────────────────
/** Reports as the Approvals page shows them: station, rep, and each rate with the last price on record there. */
async function submissionRows(subs) {
  if (!subs.length) return [];
  const as = await byId(M.RepAssignment, subs.map((s) => s.assignment_id));
  const ls = await byId(M.Location, [...as.values()].map((a) => a.location_id));
  const us = await byId(M.User, [...as.values()].map((a) => a.rep_id), { name: 1, phone: 1 });
  const codes = new Map((await M.RepProfile.find({ user_id: { $in: [...us.keys()] } }, { user_id: 1, code: 1 }).lean()).map((p) => [p.user_id, p.code]));
  const rates = await M.Rate.find({ submission_id: { $in: subs.map((s) => s._id) } }).lean();
  const cs = await byId(M.Commodity, rates.map((x) => x.commodity_id));
  const bps = await byId(M.ByProduct, [...cs.values()].map((c) => c.by_product_id));
  return Promise.all(subs.map(async (s) => {
    const a = as.get(s.assignment_id) ?? {}, l = ls.get(a.location_id) ?? {}, u = us.get(a.rep_id) ?? {};
    const items = await Promise.all(rates.filter((x) => x.submission_id === s._id).map(async (x) => {
      const c = cs.get(x.commodity_id) ?? {}, b = bps.get(c.by_product_id);
      const last = b && l.name ? await M.PriceRecord.findOne({
        product: b.product ?? b.division, by_product: b.matched_by_product ?? b.by_product, station: l.name, rate_id: { $ne: x._id },
      }, { minimum: 1, maximum: 1, record_date: 1 }).sort({ record_date: -1, _id: -1 }).lean() : null;
      return {
        id: x._id, commodity_id: x.commodity_id, commodity: c.name ?? null, commodity_ur: c.name_ur ?? null, category: c.category ?? null,
        in_catalogue: c.by_product_id != null,
        price_min: x.price_min, price_max: x.price_max, rate_type: x.rate_type, attributes: x.attributes, published: x.published,
        ai_review: x.ai_review ?? null,
        last: last ? { min: last.minimum, max: last.maximum, date: last.record_date } : null,
      };
    }));
    items.sort((p, q) => String(p.commodity).localeCompare(String(q.commodity)));
    return {
      ...out(s), category: a.category ?? null, location_id: a.location_id ?? null, location: l.name ?? null, district: l.district ?? null, province: l.province ?? null,
      rep_id: a.rep_id ?? null, rep_name: u.name ?? null, rep_phone: u.phone ?? null, rep_code: codes.get(a.rep_id) ?? null, items,
    };
  }));
}

r.get("/submissions", h(async (req, res) => {
  const status = String(req.query.status || "pending");
  // pending: not reviewed yet, or accepted with rates the rep added later that day
  const filter = status === "pending" ? await pendingFilter() : { status: status === "all" ? { $ne: "draft" } : status };
  if (req.query.date) filter.report_date = String(req.query.date);
  if (req.query.rep_id) filter.assignment_id = { $in: await M.RepAssignment.distinct("_id", { rep_id: id(req.query.rep_id) }) };
  const subs = await M.RateSubmission.find(filter).sort({ submitted_at: -1, _id: -1 }).limit(200).lean();
  res.json(await submissionRows(subs));
}));

/** Approve / reject / hold a report. Prices can be corrected first (items: [{id, price_min, price_max, rate_type}]). */
async function review(req, sid, b) {
  const status = need(b.status, "status");
  if (!["accepted", "rejected", "waiting", "sent"].includes(status)) fail(400, "status must be accepted, rejected or waiting");
  const s = await M.RateSubmission.findById(sid).lean();
  if (!s || s.status === "draft") fail(404, "no such report");
  const edits = Array.isArray(b.items) ? b.items : [];
  const missing = await tx(async () => {
    for (const it of edits) {
      const min = it.price_min ?? null, max = it.price_max ?? null;
      if (min != null && max != null && Number(min) > Number(max)) fail(400, "Maximum is lower than Minimum");
      const avg = min != null && max != null ? (Number(min) + Number(max)) / 2 : min ?? max;
      await M.Rate.updateOne({ _id: id(it.id), submission_id: sid }, {
        $set: { price_min: min == null ? null : Number(min), price_max: max == null ? null : Number(max), price_avg: avg == null ? null : Number(avg), ...(it.rate_type && { rate_type: it.rate_type }) },
      });
    }
    // an accepted report accepted again: corrected prices replace its rows in the customer views, and rates the
    // rep added after it was accepted (a later form that day) are published now; the others stay live
    if (s.status === "accepted" && status === "accepted") {
      const left = [];
      if (edits.length) for (const rid of await M.Rate.distinct("_id", { submission_id: sid, published: true })) if (!(await publishRateRecord(rid, "rep"))) left.push({ rate_id: rid });
      left.push(...(await acceptNewRates(sid)).missing);
      await M.RateSubmission.updateOne({ _id: sid }, { $set: { review_note: b.review_note ?? null, updated_at: new Date() } });
      return left;
    }
    return setSubmissionStatus(sid, status, b.review_note ?? null);
  });
  await log(req, `report ${status}`, `submission ${sid}`, { note: b.review_note ?? null, edited: edits.length, ...(missing.length && { not_on_cards: missing }) });
  return missing;
}

r.patch("/submissions/:id", h(async (req, res) => {
  const sid = id(req.params.id);
  const missing = await review(req, sid, req.body);
  const [row] = await submissionRows([await M.RateSubmission.findById(sid).lean()]);
  // rates whose product is not in the catalogue can't show on the customer cards (the live feed still shows them)
  res.json({ ...row, ...(missing.length && { not_on_cards: missing }) });
}));

r.post("/submissions/bulk", h(async (req, res) => {
  const ids = need(req.body.ids, "ids");
  if (!Array.isArray(ids) || !ids.length) fail(400, "ids must be a list");
  for (const sid of ids) await review(req, id(sid), { status: req.body.status, review_note: req.body.review_note });
  res.json({ ok: true, count: ids.length });
}));

// ── Approval bot (src/bot.js) ────────────────────────────────────────────────
/** Check reports again (all waiting ones, or these ids) and apply the verdict as the settings say. */
r.post("/bot/run", h(async (req, res) => {
  const ids = Array.isArray(req.body?.ids) && req.body.ids.length
    ? req.body.ids.map((x) => id(x))
    : await M.RateSubmission.distinct("_id", await pendingFilter());
  const results = [];
  for (const sid of ids.slice(0, 200)) {
    const v = await botReview(sid, { force: true });
    if (v) results.push({ id: sid, decision: v.decision, applied: v.applied ?? null, confidence: v.confidence, summary: v.summary });
  }
  await log(req, "bot run", `${results.length} reports`, { accepted: results.filter((x) => x.applied === "accepted").length });
  res.json({ checked: results.length, accepted: results.filter((x) => x.applied === "accepted").length, to_ops: results.filter((x) => x.decision === "hold").length, results });
}));

/** What the bot did today. */
r.get("/bot/summary", h(async (_req, res) => {
  const since = pkDayStart(today());
  const [accepted, toOps] = await Promise.all([
    M.AdminLog.countDocuments({ action: "bot: report accepted", created_at: { $gte: since } }),
    M.AdminLog.countDocuments({ action: "bot: report to ops", created_at: { $gte: since } }),
  ]);
  res.json({ settings: await botSettings(), today: { accepted, to_ops: toOps } });
}));

// ── Rates on the apps ────────────────────────────────────────────────────────
// Rates are not added from the panel: they come only from the rep app (each product's own fields) and
// reach customers when the admin accepts the report. The admin can see them here and take one down.
/** Rates that reached customers from reps (newest first). */
r.get("/rates", h(async (req, res) => {
  const source = req.query.source ? String(req.query.source) : null;
  const recs = await M.PriceRecord.find({ source: source ? source : { $in: ["rep", "admin"] } }).sort({ created_at: -1, _id: -1 }).limit(200).lean();
  const rates = await byId(M.Rate, recs.map((p) => p.rate_id), { submission_id: 1 });
  const subs = await byId(M.RateSubmission, [...rates.values()].map((x) => x.submission_id), { assignment_id: 1 });
  const as = await byId(M.RepAssignment, [...subs.values()].map((s) => s.assignment_id), { rep_id: 1 });
  const us = await byId(M.User, [...as.values()].map((a) => a.rep_id), { name: 1 });
  res.json(recs.map((p) => {
    const sid = rates.get(p.rate_id)?.submission_id ?? null;
    const a = as.get(subs.get(sid)?.assignment_id);
    return {
      record_id: p._id, rate_id: p.rate_id ?? null, source: p.source, record_date: p.record_date, price_type: p.price_type ?? null,
      product: p.product, by_product: p.by_product, station: p.station ?? null, district: p.district ?? null, province: p.province ?? null,
      minimum: p.minimum, maximum: p.maximum, created_at: p.created_at, submission_id: sid, rep_name: us.get(a?.rep_id)?.name ?? null,
    };
  }));
}));

r.delete("/rates/:rateId", h(async (req, res) => {
  const rid = id(req.params.rateId);
  const rate = await M.Rate.findById(rid).lean();
  if (!rate) fail(404, "no such rate");
  await tx(async () => {
    if (rate.submission_id) {
      // a rep's rate: the whole report goes back to "waiting" (its rows leave the customer views, its updates are hidden)
      await setSubmissionStatus(rate.submission_id, "waiting", req.body?.reason ?? "Taken down by the team");
    } else {
      await unpublishRates([rid]);
      await M.Rate.deleteOne({ _id: rid });
    }
  });
  await log(req, "rate taken down", `rate ${rid}`);
  res.json({ ok: true });
}));

// ── Reps and stations ────────────────────────────────────────────────────────
r.get("/reps", h(async (req, res) => {
  const profiles = await M.RepProfile.find(req.query.status ? { status: String(req.query.status) } : {}).lean();
  const us = await byId(M.User, profiles.map((p) => p.user_id));
  const ls = await byId(M.Location, [...us.values()].map((u) => u.location_id));
  const as = await M.RepAssignment.find({ rep_id: { $in: profiles.map((p) => p.user_id) } }).lean();
  const als = await byId(M.Location, as.map((a) => a.location_id), { name: 1 });
  const reports = new Map((await M.RateSubmission.aggregate([
    { $match: { assignment_id: { $in: as.map((a) => a._id) }, status: { $ne: "draft" } } },
    { $group: { _id: "$assignment_id", n: { $sum: 1 } } },
  ])).map((x) => [x._id, x.n]));
  const rows = profiles.filter((p) => us.has(p.user_id)).map((p) => {
    const u = us.get(p.user_id), l = ls.get(u.location_id) ?? {};
    const mine = as.filter((a) => a.rep_id === p.user_id);
    const { _id, ...profile } = p;
    return {
      id: u._id, name: u.name, phone: u.phone, email: u.email, created_at: u.created_at, city: l.name ?? null, district: l.district ?? null, province: l.province ?? null,
      ...profile,
      stations: mine.map((a) => ({ id: a._id, location_id: a.location_id, location: als.get(a.location_id)?.name ?? null, category: a.category, pay_full: a.pay_full, pay_partial: a.pay_partial, active: a.active }))
        .sort((x, y) => String(x.location).localeCompare(String(y.location))),
      reports: mine.reduce((t, a) => t + (reports.get(a._id) ?? 0), 0),
    };
  });
  rows.sort((x, y) => (y.status === "pending") - (x.status === "pending") || y.created_at - x.created_at);
  res.json(rows.slice(0, 300));
}));

r.patch("/reps/:id", h(async (req, res) => {
  const uid = id(req.params.id);
  const b = req.body;
  if (b.status && !["pending", "active", "blocked"].includes(b.status)) fail(400, "status must be pending, active or blocked");
  if (b.cnic_status && !["missing", "review", "ok", "retake"].includes(b.cnic_status)) fail(400, "bad cnic_status");
  const before = await M.RepProfile.findOne({ user_id: uid }).lean();
  if (!before) fail(404, "no such rep");
  const set = {};
  if (b.status) set.status = b.status;
  if (b.cnic_status) set.cnic_status = b.cnic_status;
  if (b.cnic_note != null) set.cnic_note = b.cnic_note;
  if (b.status === "active") {
    set.code = before.code ?? `ZM-${String(uid).padStart(4, "0")}`;
    set.verified_at = before.verified_at ?? new Date();
  }
  const p = Object.keys(set).length ? await M.RepProfile.findOneAndUpdate({ user_id: uid }, { $set: set }, { returnDocument: "after" }).lean() : before;
  if (before.status === "pending" && p.status === "active") await onRepApproved(uid);
  if (b.cnic_status === "retake") await notify(uid, "info", "Please send your CNIC again", b.cnic_note ?? null, "profile");
  await log(req, "rep updated", `rep ${uid}`, b);
  res.json(out(p));
}));

r.post("/reps/:id/stations", h(async (req, res) => {
  const uid = id(req.params.id);
  const b = req.body;
  const key = { rep_id: uid, location_id: id(need(b.location_id, "location_id"), "location_id"), category: String(need(b.category, "category")) };
  if (!(await M.User.exists({ _id: uid })) || !(await M.Location.exists({ _id: key.location_id }))) fail(400, "invalid value");
  const pay = { pay_full: Number(b.pay_full ?? 50), pay_partial: Number(b.pay_partial ?? 25) };
  const existing = await M.RepAssignment.findOne(key).lean();
  const a = existing
    ? await M.RepAssignment.findOneAndUpdate({ _id: existing._id }, { $set: { active: true, ...pay } }, { returnDocument: "after" }).lean()
    : await insert(M.RepAssignment, { ...key, ...pay });
  await log(req, "station given", `rep ${uid}`, b);
  res.status(201).json(out(a));
}));

r.delete("/stations/:id", h(async (req, res) => {
  await M.RepAssignment.updateOne({ _id: id(req.params.id) }, { $set: { active: false } });
  await log(req, "station removed", `assignment ${req.params.id}`);
  res.json({ ok: true });
}));

r.get("/station-requests", h(async (req, res) => {
  const list = await M.StationRequest.find(req.query.status ? { status: String(req.query.status) } : {}).sort({ _id: -1 }).limit(200).lean();
  const us = await byId(M.User, list.map((q) => q.rep_id), { name: 1, phone: 1 });
  res.json(list.map((q) => ({ ...out(q), rep_name: us.get(q.rep_id)?.name ?? null, rep_phone: us.get(q.rep_id)?.phone ?? null })));
}));

/** Approve: the station (an existing mandi, or a new one by name) is given for each asked category. */
r.patch("/station-requests/:id", h(async (req, res) => {
  const q = await M.StationRequest.findById(id(req.params.id)).lean();
  if (!q) fail(404, "no such request");
  const status = need(req.body.status, "status");
  if (!["approved", "rejected"].includes(status)) fail(400, "status must be approved or rejected");
  await tx(async () => {
    if (status === "approved") {
      const loc = req.body.location_id
        ? id(req.body.location_id, "location_id")
        : (await M.Location.findOne({ name: new RegExp(`^${q.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i") }, { _id: 1 }).lean())?._id
          ?? (await insert(M.Location, { name: q.name, district: req.body.district ?? null, province: req.body.province ?? null, kind: "mandi" }))._id;
      for (const category of q.categories) {
        const done = await M.RepAssignment.updateOne({ rep_id: q.rep_id, location_id: loc, category }, { $set: { active: true } });
        if (!done.matchedCount) await insert(M.RepAssignment, { rep_id: q.rep_id, location_id: loc, category, pay_full: 50, pay_partial: 25 });
      }
    }
    await M.StationRequest.updateOne({ _id: q._id }, { $set: { status, reply: req.body.reply ?? null } });
    if (q.status !== status) await onStationReply({ ...q, status, reply: req.body.reply ?? null });
  });
  await log(req, `station request ${status}`, `request ${q._id}`);
  res.json({ ok: true });
}));

// ── Rep pay (the payslip's "Paid" / "On hold") ───────────────────────────────
r.get("/payouts", h(async (req, res) => {
  const list = await M.RepPayout.find(req.query.month ? { month: String(req.query.month) } : {}).sort({ month: -1, _id: -1 }).limit(300).lean();
  const us = await byId(M.User, list.map((p) => p.rep_id), { name: 1, phone: 1 });
  res.json(list.map((p) => ({ ...out(p), rep_name: us.get(p.rep_id)?.name ?? null, rep_phone: us.get(p.rep_id)?.phone ?? null })));
}));

/** Record a rep's pay for a period: {rep_id, month: "2026-10", amount, status: pending|paid|held, hold_reason?, reference?} */
r.put("/payouts", h(async (req, res) => {
  const b = req.body;
  const key = { rep_id: id(need(b.rep_id, "rep_id"), "rep_id"), month: String(need(b.month, "month")) };
  if (!/^\d{4}-\d{2}$/.test(key.month)) fail(400, "month must be YYYY-MM");
  const status = b.status ?? "pending";
  if (!["pending", "paid", "held"].includes(status)) fail(400, "status must be pending, paid or held");
  const before = await M.RepPayout.findOne(key).lean();
  const set = { amount: Math.round(Number(need(b.amount ?? before?.amount, "amount"))), status, hold_reason: b.hold_reason ?? null, reference: b.reference ?? before?.reference ?? null,
    paid_at: status === "paid" ? before?.paid_at ?? new Date() : null };
  const p = before
    ? await M.RepPayout.findOneAndUpdate({ _id: before._id }, { $set: set }, { returnDocument: "after" }).lean()
    : await insert(M.RepPayout, { ...key, ...set });
  if ((before?.status ?? "pending") !== status && ["paid", "held"].includes(status)) await onPayoutStatus(p);
  await log(req, `payout ${status}`, `rep ${key.rep_id}`, { month: key.month, amount: set.amount });
  res.json(out(p));
}));

// ── Announcements and other updates to the apps ──────────────────────────────
r.get("/updates", h(async (_req, res) => {
  const list = await M.Update.find({ kind: { $nin: ["outlook", "bulletin"] } }).sort({ _id: -1 }).limit(200).lean();
  const cs = await byId(M.Commodity, list.map((u) => u.commodity_id), { name: 1 });
  const us = await byId(M.User, list.map((u) => u.created_by), { name: 1 });
  res.json(list.map((u) => ({ ...out(u), commodity: cs.get(u.commodity_id)?.name ?? null, created_by_name: us.get(u.created_by)?.name ?? null })));
}));

r.post("/updates", h(async (req, res) => {
  const b = req.body;
  const audience = ["all", "customer", "rep"].includes(b.audience) ? b.audience : "all";
  const title = String(need(b.title, "title")).trim();
  const u = await insert(M.Update, {
    audience, kind: "announcement", title, title_ur: b.title_ur || null, body: b.body || null, body_ur: b.body_ur || null,
    commodity_id: b.commodity_id ? id(b.commodity_id) : null, link: b.link || null, created_by: req.user.id,
  });
  // and each signed-in user of that app gets it in their notifications
  if (b.notify !== false) {
    const users = await M.User.find({ status: "active", role: audience === "all" ? { $ne: "admin" } : audience }, { _id: 1 }).lean();
    for (const x of users) await notify(x._id, "info", title, b.body || null, b.link || null);
  }
  await log(req, "update sent", `update ${u._id}`, { audience, title });
  res.status(201).json(out(u));
}));

r.patch("/updates/:id", h(async (req, res) => {
  const u = await M.Update.findOneAndUpdate({ _id: id(req.params.id) }, req.body.hidden == null ? {} : { $set: { hidden: !!req.body.hidden } }, { returnDocument: "after" }).lean();
  if (!u) fail(404, "no such update");
  await log(req, req.body.hidden ? "update hidden" : "update shown", `update ${u._id}`);
  res.json(out(u));
}));

// ── Next-week outlook per by-product and mandi (shown in the customer app's mandi updates) ──
// Hidden / shown with PATCH /updates/:id like any other update.
r.get("/outlooks", h(async (req, res) => {
  const filter = { kind: "outlook" };
  if (req.query.by_product) filter["data.by_product_key"] = nameKey(req.query.by_product);
  const list = await M.Update.find(filter).sort({ _id: -1 }).limit(200).lean();
  const us = await byId(M.User, list.map((u) => u.created_by), { name: 1 });
  res.json(list.map((u) => ({ ...outlookOut(u), created_by_name: us.get(u.created_by)?.name ?? null })));
}));

r.post("/outlooks", h(async (req, res) => {
  const b = req.body;
  const byProduct = String(need(b.by_product, "by_product")).trim();
  const mandi = String(need(b.mandi, "mandi")).trim();
  if (!nameKey(byProduct) || !nameKey(mandi)) fail(400, "by-product and mandi are needed");
  const min = Math.round(Number(b.price_min));
  const max = Math.round(Number(b.price_max));
  if (!(min > 0) || !(max >= min)) fail(400, "expected price: min above 0 and max not below min");
  const reason = String(b.reason ?? "").trim() || null;
  const data = {
    by_product: byProduct, by_product_key: nameKey(byProduct), mandi, mandi_key: nameKey(mandi),
    price_min: min, price_max: max, rate_type: String(b.rate_type ?? "").trim() || null,
    reason, reason_ur: String(b.reason_ur ?? "").trim() || null,
    top_buyer: String(b.top_buyer ?? "").trim() || null, top_buyer_ur: String(b.top_buyer_ur ?? "").trim() || null,
  };
  const u = await insert(M.Update, {
    audience: "customer", kind: "outlook",
    title: `${byProduct}, ${mandi}: next week Rs ${min}–${max}`, body: reason,
    location_id: b.location_id ? id(b.location_id, "location_id") : null, data, created_by: req.user.id,
  });
  await log(req, "outlook published", `update ${u._id}`, { by_product: byProduct, mandi, price_min: min, price_max: max });
  res.status(201).json(outlookOut(u));
}));

/** Mandis that report this by-product (last 60 days), with their latest rate, for the outlook form. */
r.get("/outlook-mandis", h(async (req, res) => {
  const key = nameKey(need(req.query.by_product, "by_product"));
  const bps = await M.ByProduct.find({}, { by_product: 1, display_name: 1, product: 1, matched_by_product: 1 }).lean();
  const bp = bps.find((x) => nameKey(x.display_name) === key) ?? bps.find((x) => nameKey(x.by_product) === key);
  if (!bp?.product || !bp?.matched_by_product) return res.json([]);
  const since = new Date(Date.now() - 60 * 864e5).toISOString().slice(0, 10);
  const rows = await M.PriceRecord.aggregate([
    { $match: { product: bp.product, by_product: bp.matched_by_product, record_date: { $gte: since }, station: { $nin: [null, ""] } } },
    { $sort: { record_date: -1, _id: -1 } },
    { $group: { _id: "$station", district: { $first: "$district" }, province: { $first: "$province" }, date: { $first: "$record_date" },
      price_type: { $first: "$price_type" }, min: { $first: "$minimum" }, max: { $first: "$maximum" } } },
    { $sort: { date: -1, _id: 1 } },
    { $limit: 300 },
  ]);
  res.json(rows.map((x) => ({ mandi: x._id, district: x.district ?? null, province: x.province ?? null, date: x.date, price_type: x.price_type ?? null, min: x.min, max: x.max })));
}));

/** By-product names for the outlook form (the names the customer app shows). */
r.get("/outlook-byproducts", h(async (_req, res) => {
  const bps = await M.ByProduct.find({}, { display_name: 1, has_data: 1 }).sort({ has_data: -1, display_name: 1 }).lean();
  res.json([...new Set(bps.map((x) => x.display_name).filter(Boolean))]);
}));

// ── Mandi news bulletins (src/bulletins.js): Ops' written update per by-product and mandi ──
// Hidden / shown with PATCH /updates/:id like any other update.
r.get("/bulletins", h(async (req, res) => {
  const filter = { kind: "bulletin" };
  if (req.query.by_product) filter["data.by_product_key"] = nameKey(req.query.by_product);
  const list = await M.Update.find(filter).sort({ "data.date": -1, _id: -1 }).limit(200).lean();
  const us = await byId(M.User, list.map((u) => u.created_by), { name: 1 });
  res.json(list.map((u) => ({ ...bulletinOut(u), created_by_name: us.get(u.created_by)?.name ?? null })));
}));

const bulletinBody = (b) => {
  try {
    return bulletinData(b);
  } catch (e) {
    fail(400, e.message);
  }
};
const bulletinTitle = (d) => d.headline_en || `${d.by_product} update, ${d.mandi}`;

r.post("/bulletins", h(async (req, res) => {
  const data = bulletinBody(req.body);
  const u = await insert(M.Update, {
    audience: "customer", kind: "bulletin", title: bulletinTitle(data), title_ur: data.headline_ur,
    body: data.text_en, body_ur: data.text_ur, data, created_by: req.user.id,
  });
  await log(req, "bulletin published", `update ${u._id}`, { by_product: data.by_product, mandi: data.mandi, date: data.date });
  res.status(201).json(bulletinOut(u));
}));

r.put("/bulletins/:id", h(async (req, res) => {
  const bid = id(req.params.id);
  if (!(await M.Update.exists({ _id: bid, kind: "bulletin" }))) fail(404, "no such bulletin");
  const data = bulletinBody(req.body);
  await M.Update.updateOne({ _id: bid }, { $set: { title: bulletinTitle(data), title_ur: data.headline_ur, body: data.text_en, body_ur: data.text_ur, data } });
  await log(req, "bulletin edited", `update ${bid}`, { by_product: data.by_product, mandi: data.mandi });
  res.json(bulletinOut(await M.Update.findById(bid).lean()));
}));

/** The figures for a bulletin from the approved reports: the mandi's latest report day for this by-product
 * (rate, rate type, moisture, arrivals and bag size) and the arrivals over the 7 days before it. */
r.get("/bulletin-prefill", h(async (req, res) => {
  const key = nameKey(need(req.query.by_product, "by_product"));
  const mk = nameKey(need(req.query.mandi, "mandi"));
  const bps = await M.ByProduct.find({}, { by_product: 1, display_name: 1, product: 1, matched_by_product: 1 }).lean();
  const bp = bps.find((x) => nameKey(x.display_name) === key) ?? bps.find((x) => nameKey(x.by_product) === key);
  if (!bp?.product || !bp?.matched_by_product) return res.json(null);
  const f = { product: bp.product, by_product: bp.matched_by_product };
  const since = new Date(Date.now() - 120 * 864e5).toISOString().slice(0, 10);
  const station = (await M.PriceRecord.distinct("station", { ...f, record_date: { $gte: since } })).find((s) => nameKey(s) === mk);
  if (!station) return res.json(null);
  const latest = await M.PriceRecord.findOne({ ...f, station, price_valid: true }, { record_date: 1 }).sort({ record_date: -1 }).lean();
  if (!latest) return res.json(null);
  const day = latest.record_date;
  const rows = await M.PriceRecord.find({ ...f, station, record_date: day, price_valid: true }).lean();
  const type = rows.find((x) => x.price_type === "Mandi Rate")?.price_type ?? rows[0].price_type ?? null;
  const same = rows.filter((x) => x.price_type === type);
  const weekFrom = new Date(Date.parse(`${day}T00:00:00Z`) - 7 * 864e5).toISOString().slice(0, 10);
  const week = await M.PriceRecord.find({ ...f, station, price_type: type, record_date: { $gte: weekFrom, $lt: day } }, { arrivals: 1 }).lean();
  const ms = rows.flatMap((x) => [x.moisture_min, x.moisture_max]).filter((x) => x != null);
  const arrivals = same.reduce((a, x) => a + (x.arrivals > 0 ? x.arrivals : 0), 0);
  const weekArrivals = week.reduce((a, x) => a + (x.arrivals > 0 ? x.arrivals : 0), 0);
  res.json({
    mandi: station, province: same[0]?.province ?? null, district: same[0]?.district ?? null, date: day, rate_type: type,
    rate_min: Math.min(...same.map((x) => x.minimum)), rate_max: Math.max(...same.map((x) => x.maximum)),
    moisture: ms.length ? (Math.min(...ms) === Math.max(...ms) ? `${Math.min(...ms)}` : `${Math.min(...ms)}-${Math.max(...ms)}`) : null,
    arrivals: arrivals || null, bag_kg: same.find((x) => x.arrivals_unit > 0)?.arrivals_unit ?? null, week_arrivals: weekArrivals || null,
  });
}));

// ── Videos (media) ───────────────────────────────────────────────────────────
r.get("/videos", h(async (req, res) => {
  const list = await M.RepVideo.find(req.query.status ? { status: String(req.query.status) } : {}).sort({ _id: -1 }).limit(200).lean();
  const us = await byId(M.User, list.map((v) => v.rep_id), { name: 1 });
  const cs = await byId(M.Commodity, list.map((v) => v.commodity_id), { name: 1 });
  const ls = await byId(M.Location, list.map((v) => v.location_id), { name: 1 });
  res.json(list.map((v) => ({ ...out(v), rep_name: us.get(v.rep_id)?.name ?? null, commodity: cs.get(v.commodity_id)?.name ?? null, location: ls.get(v.location_id)?.name ?? null })));
}));

r.patch("/videos/:id", h(async (req, res) => {
  const status = need(req.body.status, "status");
  if (!["approved", "rejected", "uploaded"].includes(status)) fail(400, "status must be approved or rejected");
  const set = { status };
  if (req.body.title != null) set.title = req.body.title;
  if (req.body.caption != null) set.caption = req.body.caption;
  const v = await M.RepVideo.findOneAndUpdate({ _id: id(req.params.id) }, { $set: set }, { returnDocument: "after" }).lean();
  if (!v) fail(404, "no such video");
  if (status === "approved")
    await insert(M.Update, { audience: "customer", kind: "media", title: `New video${v.title ? ": " + v.title : ""}`, body: v.caption, commodity_id: v.commodity_id, link: "videos", data: { video_id: v._id, file_id: v.file_id }, created_by: req.user.id });
  if (v.rep_id)
    await notify(v.rep_id, "review", status === "approved" ? "Video approved" : status === "rejected" ? "Video not approved" : "Video in review", req.body.note ?? v.title, "videos");
  await log(req, `video ${status}`, `video ${v._id}`);
  res.json(out(v));
}));

// ── Settings both apps read ──────────────────────────────────────────────────
r.get("/settings", h(async (_req, res) => res.json((await M.AppSetting.find({}).sort({ key: 1 }).lean()).map(out))));

r.put("/settings/:key", h(async (req, res) => {
  const key = String(req.params.key);
  if (!/^[a-z_]{2,40}$/.test(key)) fail(400, "bad key");
  if (req.body.value === undefined) fail(400, "value is required");
  const s = await M.AppSetting.findOneAndUpdate({ key }, { $set: { value: req.body.value, updated_by: req.user.id, updated_at: new Date() } }, { upsert: true, returnDocument: "after" }).lean();
  forgetSettings();
  // the price is per product in the backend: one price for all of them
  if (key === "price_month" && Number(req.body.value) > 0) await M.Commodity.updateMany({}, { $set: { price_month: Math.round(Number(req.body.value)) } });
  await log(req, "setting changed", key, { value: req.body.value });
  res.json(out(s));
}));

// ── Payments, feedback, users ────────────────────────────────────────────────
r.get("/payments", h(async (req, res) => {
  const list = await M.Payment.find(req.query.status ? { status: String(req.query.status) } : {}).sort({ _id: -1 }).limit(200).lean();
  const us = await byId(M.User, list.map((p) => p.user_id), { name: 1, phone: 1 });
  const cs = await byId(M.Commodity, list.flatMap((p) => p.items.map((i) => i.commodity_id)), { name: 1 });
  res.json(list.map(({ items, ...p }) => ({ ...out(p), user_name: us.get(p.user_id)?.name ?? null, user_phone: us.get(p.user_id)?.phone ?? null,
    products: items.map((i) => cs.get(i.commodity_id)?.name).filter(Boolean).join(", ") || null })));
}));

r.patch("/payments/:id", h(async (req, res) => {
  const status = need(req.body.status, "status");
  if (!["paid", "failed"].includes(status)) fail(400, "status must be paid or failed");
  const p = await tx(async () => {
    const x = await M.Payment.findOneAndUpdate({ _id: id(req.params.id), status: "review" }, { $set: { status } }, { returnDocument: "after" }).lean();
    if (!x) fail(409, "only payments waiting for a check can be marked");
    await onDirectPaymentChecked(x);
    return M.Payment.findById(x._id).lean();
  });
  await log(req, `payment ${status}`, `payment ${p._id}`);
  const { items: _items, ...rest } = p;
  res.json(out(rest));
}));

r.get("/feedback", h(async (_req, res) => {
  const list = await M.Feedback.find({}).sort({ _id: -1 }).limit(200).lean();
  const us = await byId(M.User, list.map((f) => f.user_id), { name: 1, role: 1 });
  res.json(list.map((f) => ({ ...out(f), user_name: us.get(f.user_id)?.name ?? null, user_role: us.get(f.user_id)?.role ?? null })));
}));

r.patch("/feedback/:id", h(async (req, res) => {
  const f = await M.Feedback.findOneAndUpdate({ _id: id(req.params.id) }, { $set: { status: need(req.body.status, "status") } }, { returnDocument: "after" }).lean();
  if (!f) fail(404, "no such message");
  res.json(out(f));
}));

r.get("/users", h(async (req, res) => {
  const filter = { role: req.query.role ? String(req.query.role) : { $ne: "admin" } };
  if (req.query.role === "admin") filter.role = "__none__";
  if (req.query.q) filter.$or = [{ name: contains(req.query.q) }, { phone: contains(req.query.q) }, { email: contains(req.query.q) }];
  const list = await M.User.find(filter).sort({ _id: -1 }).limit(300).lean();
  const ls = await byId(M.Location, list.map((u) => u.location_id), { name: 1 });
  const subs = await M.Subscription.find({ user_id: { $in: list.map((u) => u._id) }, status: "active", ends_at: { $gt: new Date() } }, { user_id: 1, commodity_id: 1 }).lean();
  const cs = await byId(M.Commodity, subs.map((s) => s.commodity_id), { name: 1 });
  res.json(list.map((u) => ({
    id: u._id, role: u.role, name: u.name, phone: u.phone, email: u.email, status: u.status, created_at: u.created_at, trial_ends_at: u.trial_ends_at,
    city: ls.get(u.location_id)?.name ?? null,
    subscribed: subs.filter((s) => s.user_id === u._id).map((s) => cs.get(s.commodity_id)?.name).filter(Boolean).join(", ") || null,
  })));
}));

r.patch("/users/:id", h(async (req, res) => {
  const status = need(req.body.status, "status");
  if (!["active", "blocked"].includes(status)) fail(400, "status must be active or blocked");
  const u = await M.User.findOneAndUpdate({ _id: id(req.params.id), role: { $ne: "admin" } }, { $set: { status } }, { returnDocument: "after", projection: { status: 1 } }).lean();
  if (!u) fail(404, "no such user");
  if (status === "blocked") await M.Session.deleteMany({ user_id: u._id });
  await log(req, `user ${status}`, `user ${u._id}`);
  res.json({ id: u._id, status: u.status });
}));

r.get("/log", h(async (_req, res) => {
  const list = await M.AdminLog.find({}).sort({ _id: -1 }).limit(200).lean();
  const us = await byId(M.User, list.map((g) => g.admin_id), { name: 1 });
  res.json(list.map((g) => ({ ...out(g), admin_name: us.get(g.admin_id)?.name ?? null })));
}));

export default r;
