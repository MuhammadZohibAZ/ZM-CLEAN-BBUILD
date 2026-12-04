import { M, insert } from "./db.js";
import { fail, need, now, phonePk } from "./http.js";
import { onRepApproved } from "./events.js";

const WALLETS = ["JazzCash", "Easypaisa", "NayaPay"];

export async function createRepProfile(userId, phone, rep = {}) {
  if (rep.wallet || rep.wallet_number || rep.account_title) {
    if (!WALLETS.includes(rep.wallet)) fail(400, "wallet must be JazzCash, Easypaisa or NayaPay");
    need(rep.wallet_number, "wallet_number");
    if (String(need(rep.account_title, "account_title")).trim().length < 3) fail(400, "account_title is too short");
  }
  if (!phone && !rep.whatsapp) fail(400, "whatsapp is required");
  const mine = async (fileId) => (Number.isInteger(Number(fileId)) && fileId
    ? (await M.File.findOne({ _id: Number(fileId), owner_id: userId, kind: "cnic" }, { _id: 1 }).lean())?._id
    : undefined);
  const front = (await mine(rep.cnic_front_id)) ?? null, back = (await mine(rep.cnic_back_id)) ?? null;
  await M.RepProfile.create([{
    user_id: userId,
    whatsapp: rep.whatsapp ? phonePk(rep.whatsapp) : phone,
    wallet: rep.wallet || null,
    wallet_number: rep.wallet_number ? phonePk(rep.wallet_number) : null,
    account_title: rep.account_title?.trim() || null,
    cnic_front_id: front, cnic_back_id: back,
    cnic_status: front && back ? "review" : "missing",
    terms_accepted_at: rep.terms_accepted ? now() : null,
  }]);
  await insert(M.Notification, { user_id: userId, kind: "info", title: "Account under review",
    body: "The team will check your CNIC and message you on WhatsApp.", link: "home" });
  await demoApprove(userId);
}

/** DEMO_AUTO_APPROVE=1 (testing only): a new rep is approved at once and gets their own city as a station
 * (Grain and Fertilizer), so rates sent from the rep app reach the admin straight away. */
export async function demoApprove(userId) {
  if (!/^(1|true|yes)$/i.test(process.env.DEMO_AUTO_APPROVE ?? "")) return;
  const u = await M.User.findById(userId, { location_id: 1 }).lean();
  const loc = u?.location_id ?? (await M.Location.findOne({ kind: "mandi" }, { _id: 1 }).sort({ _id: 1 }).lean())?._id;
  if (!loc) return;
  for (const category of ["Grain", "Fertilizer"])
    if (!(await M.RepAssignment.exists({ rep_id: userId, location_id: loc, category })))
      await insert(M.RepAssignment, { rep_id: userId, location_id: loc, category, pay_full: 50, pay_partial: 25 });
  const p = await M.RepProfile.findOne({ user_id: userId, status: "pending" }).lean();
  if (!p) return;
  await M.RepProfile.updateOne({ _id: p._id }, { $set: { status: "active", code: p.code ?? `ZM-D${userId}`, verified_at: new Date() } });
  await onRepApproved(userId);
}
