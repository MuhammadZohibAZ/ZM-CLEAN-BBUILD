import { one, run } from "./db.js";
import { fail, need, now, phonePk } from "./http.js";

const WALLETS = ["JazzCash", "Easypaisa", "NayaPay"];

export async function createRepProfile(userId, phone, rep = {}) {
  if (rep.wallet || rep.wallet_number || rep.account_title) {
    if (!WALLETS.includes(rep.wallet)) fail(400, "wallet must be JazzCash, Easypaisa or NayaPay");
    need(rep.wallet_number, "wallet_number");
    if (String(need(rep.account_title, "account_title")).trim().length < 3) fail(400, "account_title is too short");
  }
  if (!phone && !rep.whatsapp) fail(400, "whatsapp is required");
  const mine = async (fileId) => (Number.isInteger(Number(fileId)) && fileId
    ? (await one("SELECT id FROM files WHERE id=$1 AND owner_id=$2 AND kind='cnic'", Number(fileId), userId))?.id
    : undefined);
  const front = (await mine(rep.cnic_front_id)) ?? null, back = (await mine(rep.cnic_back_id)) ?? null;
  await run(`INSERT INTO rep_profiles (user_id,whatsapp,wallet,wallet_number,account_title,cnic_front_id,cnic_back_id,cnic_status,terms_accepted_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    userId, rep.whatsapp ? phonePk(rep.whatsapp) : phone, rep.wallet || null,
    rep.wallet_number ? phonePk(rep.wallet_number) : null, rep.account_title?.trim() || null,
    front, back, front && back ? "review" : "missing", rep.terms_accepted ? now() : null);
  await run("INSERT INTO notifications (user_id,kind,title,body,link) VALUES ($1,$2,$3,$4,$5)", userId, "info",
    "Account under review", "The team will check your CNIC and message you on WhatsApp.", "home");
  await demoApprove(userId);
}

/** DEMO_AUTO_APPROVE=1 (testing only): a new rep is approved at once and gets their own city as a station
 * (Grain and Fertilizer), so rates sent from the rep app are published to customers straight away. */
export async function demoApprove(userId) {
  if (!/^(1|true|yes)$/i.test(process.env.DEMO_AUTO_APPROVE ?? "")) return;
  const u = await one("SELECT location_id FROM users WHERE id=$1", userId);
  const loc = u?.location_id ?? (await one("SELECT id FROM locations WHERE kind='mandi' ORDER BY id LIMIT 1"))?.id;
  if (!loc) return;
  for (const category of ["Grain", "Fertilizer"])
    await run("INSERT INTO rep_assignments (rep_id,location_id,category,pay_full,pay_partial) VALUES ($1,$2,$3,50,25) ON CONFLICT DO NOTHING", userId, loc, category);
  await run("UPDATE rep_profiles SET status='active', code=COALESCE(code, 'ZM-D' || $1::text), verified_at=now() WHERE user_id=$1 AND status='pending'", userId);
}
