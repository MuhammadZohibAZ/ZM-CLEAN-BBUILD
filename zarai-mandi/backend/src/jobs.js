// Scheduled work: subscription expiry and renewals, and the reps' daily reminder.
// Expired sign-in codes, sign-up tokens and sessions are removed by MongoDB itself (TTL indexes, models.js).
import { M, tx } from "./db.js";
import { pkDayStart, today } from "./http.js";
import { chargeSaved, sendPush } from "./providers.js";
import { createPayment, quote } from "./routes/customer.js";
import { activatePayment, notify } from "./events.js";
import { botPass } from "./bot.js";
import { backfillFx, FX_MAX_DAYS, refreshFx } from "./fx.js";

const REMINDER_HOUR = Number(process.env.REMINDER_HOUR || 11);
const RETRY_DAYS = [1, 2, 3];
const DAY = 86_400_000;

async function housekeeping() {
  await M.Subscription.updateMany({ status: "active", ends_at: { $lte: new Date() } }, { $set: { status: "expired" } });
}

const billingNote = (userId, title, body) => notify(userId, "payment", title, body, "billing");

export async function renewals() {
  const at = Date.now();
  const due = await M.Subscription.find({
    status: { $in: ["active", "expired"] }, auto_renew: true, renewed_by: null,
    ends_at: { $lte: new Date(at + DAY), $gt: new Date(at - 7 * DAY) },
    renew_attempts: { $lte: RETRY_DAYS.length },
    $or: [{ next_renew_at: null }, { next_renew_at: { $lte: new Date(at) } }],
  }).lean();
  const active = new Set(await M.User.distinct("_id", { _id: { $in: due.map((s) => s.user_id) }, status: "active" }));
  for (const s of due) {
    if (!active.has(s.user_id)) continue;
    const product = (await M.Commodity.findById(s.commodity_id, { name: 1 }).lean())?.name ?? "your product";
    const last = await M.Payment.findOne({ "items.subscription_id": s._id, status: "paid" }).lean();
    if (!last || last.pay_type === "direct") {
      await M.Subscription.updateOne({ _id: s._id }, { $set: { auto_renew: false } });
      await billingNote(s.user_id, `Renew ${product}`, `Your plan ends on ${s.ends_at.toISOString().slice(0, 10)}. Pay again in the app to keep its rates.`);
      continue;
    }
    const q = await quote([s.commodity_id], s.months);
    const p = await createPayment(s.user_id, q, { type: last.pay_type, provider: last.provider, wallet: last.wallet_number, last4: last.card_last4 }, s._id);
    const result = await chargeSaved({ method: p.provider, walletNumber: p.wallet_number, amount: p.amount });
    if (result.ok) {
      await tx(() => activatePayment(p._id, result.reference));
      continue;
    }
    await M.Payment.updateOne({ _id: p._id }, { $set: { status: "failed" } });
    const attempt = s.renew_attempts + 1;
    const retry = RETRY_DAYS[attempt - 1];
    await M.Subscription.updateOne({ _id: s._id }, { $set: { renew_attempts: attempt, next_renew_at: retry ? new Date(Date.now() + retry * DAY) : null } });
    await billingNote(s.user_id, `Renewal of ${product} failed`,
      retry ? `${result.error || "Payment failed"}. We'll try again in ${retry} day${retry > 1 ? "s" : ""}.` : `${result.error || "Payment failed"}. Pay again in the app to keep its rates.`);
  }
}

async function rateReminders() {
  const pkHour = (new Date().getUTCHours() + 5) % 24;
  if (pkHour < REMINDER_HOUR) return;
  const date = today();
  if (new Date(date).getUTCDay() === 5) return; // Fridays are closed
  const closedEverywhere = await M.MandiClosedDay.exists({ date, location_id: null });
  if (closedEverywhere) return;
  const closed = new Set(await M.MandiClosedDay.distinct("location_id", { date }));
  const as = (await M.RepAssignment.find({ active: true }).lean()).filter((a) => !closed.has(a.location_id));
  const sent = new Set(await M.RateSubmission.distinct("assignment_id", { report_date: date, status: { $ne: "draft" }, assignment_id: { $in: as.map((a) => a._id) } }));
  const waiting = [...new Set(as.filter((a) => !sent.has(a._id)).map((a) => a.rep_id))];
  if (!waiting.length) return;
  const reps = new Set(await M.RepProfile.distinct("user_id", { user_id: { $in: waiting }, status: "active" }));
  const users = await M.User.find({ _id: { $in: [...reps] }, status: "active", "notify.reminder": { $ne: false } }, { _id: 1 }).lean();
  const remindedToday = new Set(await M.Notification.distinct("user_id", { user_id: { $in: users.map((u) => u._id) }, kind: "reminder", created_at: { $gte: pkDayStart(date) } }));
  for (const { _id: repId } of users) {
    if (remindedToday.has(repId)) continue;
    const title = "Send today's rates", body = "Your stations are still waiting for today's rates.";
    await notify(repId, "reminder", title, body, "home");
    for (const t of await M.PushToken.find({ user_id: repId }, { token: 1 }).lean()) await sendPush(t.token, title, body);
  }
}

/** one pass of every job (Vercel Cron → GET /cron/jobs) */
export async function runJobsOnce() {
  await housekeeping();
  await renewals();
  await rateReminders();
  await botPass();
  await refreshFx().catch((e) => console.error("fx:", e.message));
  await backfillFx(FX_MAX_DAYS, 15_000).catch((e) => console.error("fx:", e.message));
}

export function startJobs() {
  const tick = () => {
    housekeeping().catch((e) => console.error("jobs:", e.message));
    renewals().catch((e) => console.error("renewals:", e.message));
    rateReminders().catch((e) => console.error("reminders:", e.message));
    botPass().catch((e) => console.error("bot:", e.message));
    refreshFx().catch((e) => console.error("fx:", e.message));
  };
  tick();
  setInterval(tick, 10 * 60_000).unref();
}
