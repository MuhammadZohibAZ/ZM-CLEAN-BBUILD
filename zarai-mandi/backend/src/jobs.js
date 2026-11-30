import { all, one, run, tx } from "./db.js";
import { today } from "./http.js";
import { chargeSaved, sendPush } from "./providers.js";
import { createPayment, quote } from "./routes/customer.js";

const REMINDER_HOUR = Number(process.env.REMINDER_HOUR || 11);
const RETRY_DAYS = [1, 2, 3];

async function housekeeping() {
  await run("UPDATE subscriptions SET status='expired' WHERE status='active' AND ends_at<=now()");
  await run("DELETE FROM otp_codes WHERE expires_at < now() - interval '1 day'");
  await run("DELETE FROM signup_tokens WHERE expires_at < now()");
  await run("DELETE FROM sessions WHERE expires_at < now()");
}

const notify = (userId, title, body) =>
  run("INSERT INTO notifications (user_id,kind,title,body,link) VALUES ($1,'payment',$2,$3,'billing')", userId, title, body);

export async function renewals() {
  const due = await all(
    `SELECT s.*, c.name product FROM subscriptions s JOIN commodities c ON c.id=s.commodity_id JOIN users u ON u.id=s.user_id
     WHERE s.status IN ('active','expired') AND s.auto_renew AND s.renewed_by IS NULL AND u.status='active'
       AND s.ends_at <= now() + interval '1 day' AND s.ends_at > now() - interval '7 days' AND s.renew_attempts <= $1 AND (s.next_renew_at IS NULL OR s.next_renew_at <= now())`, RETRY_DAYS.length);
  for (const s of due) {
    const last = await one(
      "SELECT p.* FROM payments p JOIN payment_items i ON i.payment_id=p.id WHERE i.subscription_id=$1 AND p.status='paid'", s.id);
    if (!last || last.pay_type === "direct") {
      await run("UPDATE subscriptions SET auto_renew=false WHERE id=$1", s.id);
      await notify(s.user_id, `Renew ${s.product}`, `Your plan ends on ${s.ends_at.slice(0, 10)}. Pay again in the app to keep its rates.`);
      continue;
    }
    const q = await quote([s.commodity_id], s.months);
    const p = await createPayment(s.user_id, q, { type: last.pay_type, provider: last.provider, wallet: last.wallet_number, last4: last.card_last4 }, s.id);
    const result = await chargeSaved({ method: p.provider, walletNumber: p.wallet_number, amount: p.amount });
    if (result.ok) {
      await tx(() => run("SELECT activate_payment($1,$2)", p.id, result.reference));
      continue;
    }
    await run("UPDATE payments SET status='failed' WHERE id=$1", p.id);
    const attempt = s.renew_attempts + 1;
    const retry = RETRY_DAYS[attempt - 1];
    await run("UPDATE subscriptions SET renew_attempts=$1, next_renew_at=$2 WHERE id=$3",
      attempt, retry ? new Date(Date.now() + retry * 86_400_000).toISOString() : null, s.id);
    await notify(s.user_id, `Renewal of ${s.product} failed`,
      retry ? `${result.error || "Payment failed"}. We'll try again in ${retry} day${retry > 1 ? "s" : ""}.` : `${result.error || "Payment failed"}. Pay again in the app to keep its rates.`);
  }
}

async function rateReminders() {
  const pkHour = (new Date().getUTCHours() + 5) % 24;
  if (pkHour < REMINDER_HOUR) return;
  const date = today();
  const reps = await all(
    `SELECT DISTINCT a.rep_id FROM rep_assignments a JOIN users u ON u.id=a.rep_id JOIN rep_profiles p ON p.user_id=u.id
     WHERE a.active AND u.status='active' AND p.status='active' AND (u.notify->>'reminder') IS DISTINCT FROM 'false'
       AND extract(isodow FROM $1::date) <> 5
       AND NOT EXISTS (SELECT 1 FROM mandi_closed_days m WHERE m.date=$1 AND (m.location_id IS NULL OR m.location_id=a.location_id))
       AND NOT EXISTS (SELECT 1 FROM rate_submissions s WHERE s.assignment_id=a.id AND s.report_date=$1 AND s.status!='draft')
       AND NOT EXISTS (SELECT 1 FROM notifications n WHERE n.user_id=a.rep_id AND n.kind='reminder'
                         AND (n.created_at AT TIME ZONE 'Asia/Karachi')::date=$1)`, date);
  for (const { rep_id } of reps) {
    const title = "Send today's rates", body = "Your stations are still waiting for today's rates.";
    await run("INSERT INTO notifications (user_id,kind,title,body,link) VALUES ($1,$2,$3,$4,$5)", rep_id, "reminder", title, body, "home");
    for (const t of await all("SELECT token FROM push_tokens WHERE user_id=$1", rep_id)) await sendPush(t.token, title, body);
  }
}

/** one pass of every job (Vercel Cron → GET /cron/jobs) */
export async function runJobsOnce() {
  await housekeeping();
  await renewals();
  await rateReminders();
}

export function startJobs() {
  const tick = () => {
    housekeeping().catch((e) => console.error("jobs:", e.message));
    renewals().catch((e) => console.error("renewals:", e.message));
    rateReminders().catch((e) => console.error("reminders:", e.message));
  };
  tick();
  setInterval(tick, 10 * 60_000).unref();
}
