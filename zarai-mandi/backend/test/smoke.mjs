// Every route, end to end, against the server test/run.mjs started (MongoDB in memory).
// The admin's steps go through the admin panel's own routes; the few things no route does
// (backdating a report, ending a trial early, a closed day) are written straight to MongoDB.
import { M, close, connect } from "../src/db.js";

const B = "http://localhost:8091";
await connect();
let fails = 0;
const ok = (label, cond, extra) => { console.log(cond ? "ok  " : "FAIL", label, cond ? "" : JSON.stringify(extra)); if (!cond) fails++; };
const call = async (m, p, body, t, type) => {
  const r = await fetch(B + p, { method: m, headers: { ...(body && { "content-type": type ?? "application/json" }), ...(t && { authorization: "Bearer " + t }) }, body: body && (type ? body : JSON.stringify(body)) });
  return { status: r.status, body: r.headers.get("content-type")?.includes("json") ? await r.json() : await r.arrayBuffer() };
};
async function signUp(phone, extra) {
  const o = await call("POST", "/auth/otp", { phone });
  const bad = await call("POST", "/auth/verify", { phone, code: "000000" });
  ok("wrong code refused", bad.status === 401, bad.body);
  const v = await call("POST", "/auth/verify", { phone, code: o.body.code });
  ok("new number -> signup_token", v.body.registered === false && v.body.signup_token, v.body);
  const r = await call("POST", "/auth/register", { signup_token: v.body.signup_token, ...extra });
  ok("register " + (extra.role ?? "customer"), r.status === 201, r.body);
  return r.body;
}
const pkToday = () => new Date(Date.now() + 5 * 3600e3).toISOString().slice(0, 10);

// ── the admin panel signs in (first admin from ADMIN_EMAIL / ADMIN_PASSWORD) ──
ok("admin wrong password refused", (await call("POST", "/admin/login", { email: "admin@test.pk", password: "nope-nope" })).status === 401);
const adm = await call("POST", "/admin/login", { email: "admin@test.pk", password: "test-admin-password" });
ok("admin signs in", adm.status === 200 && adm.body.user?.role === "admin", adm.body);
const at = adm.body.token;
ok("admin summary", typeof (await call("GET", "/admin/summary", null, at)).body.price_records === "number");
// the approval bot is tested on its own at the end; until then every report waits for the admin as before
ok("approval bot off for the manual tests", (await call("PUT", "/admin/settings/bot", { value: { enabled: false } }, at)).status === 200);

// Wheat is a catalogue product with price history, so its approved rates reach the market views
const com = (await call("GET", "/commodities?q=Wheat")).body;
ok("commodities seeded", com.length > 0, com);
const loc = (await call("GET", "/locations")).body;
ok("locations seeded", loc.length > 0);
ok("search", (await call("GET", "/search?q=wh")).body.commodities.length > 0);
ok("categories", (await call("GET", "/categories")).body.some((c) => c.commodities > 0));
ok("bad id refused", (await call("GET", "/rates/abc")).status === 400);
ok("config has defaults", (await call("GET", "/config")).body.trial?.account_days === 2);
{
  const fx = (await call("GET", "/fx?days=7")).body;
  ok("fx answers without a stored rate", fx.base === "USD" && fx.quote === "PKR" && Array.isArray(fx.rates) && fx.latest === null);
}
const forged = await call("POST", "/auth/register", { signup_token: "nope", name: "x" });
ok("register without verification refused", forged.status === 401, forged.body);

const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
const rep = await signUp("03001112222", { role: "rep", name: "Test Rep", location_id: loc[0].id, rep: { wallet: "JazzCash", wallet_number: "03001112222", account_title: "Test Rep", terms_accepted: true } });
const rt = rep.token;
const f1 = await call("POST", "/files?kind=cnic", png, rt, "image/png"), f2 = await call("POST", "/files?kind=cnic", png, rt, "image/png");
ok("cnic upload", f1.status === 201, f1.body);
ok("cnic private to others", (await call("GET", f1.body.url)).status === 404);
ok("cnic visible to owner", (await call("GET", f1.body.url, null, rt)).status === 200);
ok("cnic visible to the admin", (await call("GET", f1.body.url, null, at)).status === 200);
ok("cnic set", (await call("PUT", "/rep/cnic", { front_id: f1.body.id, back_id: f2.body.id }, rt)).body.cnic_status === "review");
const sr = await call("POST", "/rep/station-requests", { name: "Lodhran", categories: ["Grain"] }, rt);
ok("station request", sr.status === 201 && sr.body.categories[0] === "Grain", sr.body);
ok("my commodities", (await call("PUT", "/rep/commodities", { commodity_ids: [com[0].id] }, rt)).body.count === 1);
const early = await call("PUT", "/rep/submissions", { assignment_id: 1, items: [] }, rt);
ok("pending rep can't send (no station yet)", early.status === 404, early.body);
ok("admin sees pending rep", (await call("GET", "/admin/reps?status=pending", null, at)).body.some((x) => x.id === rep.user.id));
const approved = await call("PATCH", `/admin/reps/${rep.user.id}`, { status: "active", cnic_status: "ok" }, at);
ok("admin approves rep (code given)", approved.body.status === "active" && approved.body.code === `ZM-${String(rep.user.id).padStart(4, "0")}`, approved.body);
const st = await call("POST", `/admin/reps/${rep.user.id}/stations`, { location_id: loc[0].id, category: "Grain", pay_full: 500, pay_partial: 250 }, at);
ok("admin gives a station", st.status === 201 && st.body.pay_full === 500, st.body);
const aid = st.body.id;
const today = (await call("GET", "/rep/today", null, rt)).body;
ok("today shows station as todo", today.stations[0]?.status === "todo", today);
const draft = await call("PUT", "/rep/submissions", { assignment_id: aid, status: "draft", items: [{ commodity_id: com[0].id, price_min: 3000 }] }, rt);
ok("draft saved", draft.body.status === "draft", draft.body);
ok("draft rates not public", (await call("GET", `/rates/latest?commodity_id=${com[0].id}`)).body.length === 0);
const bad = await call("PUT", "/rep/submissions", { assignment_id: aid, items: [{ commodity_id: com[0].id, price_min: 3200, price_max: 3100 }] }, rt);
ok("min>max refused", bad.status === 400, bad.body);
const noType = await call("PUT", "/rep/submissions", { assignment_id: aid, items: [{ commodity_id: com[0].id, price_min: 3100 }] }, rt);
ok("rate type required", noType.status === 400, noType.body);
ok("unknown commodity refused", (await call("PUT", "/rep/submissions", { assignment_id: aid, items: [{ commodity_id: 999999, price_min: 1, rate_type: "x" }] }, rt)).status === 400);
const sent = await call("PUT", "/rep/submissions", { assignment_id: aid, items: [{ commodity_id: com[0].id, price_min: 3100, price_max: 3200, rate_type: "Open market", attributes: { moisture: "12%" } }] }, rt);
ok("report sent", sent.body.status === "sent" && sent.body.items[0]?.rate_type === "Open market" && sent.body.items[0]?.attributes.moisture === "12%", sent.body);
ok("earned today", (await call("GET", "/rep/today", null, rt)).body.earned_today === 500);
const y = new Date(Date.now() + 5 * 3600e3 - 86400e3).toISOString().slice(0, 10);
await M.RateSubmission.create([{ _id: 900001, assignment_id: aid, report_date: y, status: "sent" }]);
await M.Rate.create([{ _id: 900001, submission_id: 900001, commodity_id: com[0].id, location_id: loc[0].id, rate_date: y, price_min: 5, rate_type: "x" }]);
const late = await call("PUT", "/rep/submissions", { assignment_id: aid, report_date: y, items: [{ commodity_id: com[0].id, price_min: 1, rate_type: "x" }] }, rt);
ok("old sent report locked for its products", late.status === 409, late.body);
const lateOther = await call("PUT", "/rep/submissions", { assignment_id: aid, report_date: y, items: [{ commodity_id: com[2].id, price_min: 1, rate_type: "x" }] }, rt);
ok("another product's form joins that day's report", lateOther.status === 200 && lateOther.body.items.length === 2, lateOther.body);
await M.RateSubmission.deleteOne({ _id: 900001 });
await M.Rate.deleteMany({ submission_id: 900001 });
ok("sent rate waits for the admin", (await call("GET", `/rates/latest?commodity_id=${com[0].id}`)).body.length === 0);
const pend = (await call("GET", "/admin/submissions", null, at)).body;
ok("admin sees the report with its rates", pend.length === 1 && pend[0].items[0]?.commodity === com[0].name && pend[0].rep_name === "Test Rep", pend);
// the admin accepts the report (admin panel → Rate approvals)
const acc = await call("PATCH", `/admin/submissions/${sent.body.id}`, { status: "accepted" }, at);
ok("admin accepts", acc.status === 200 && acc.body.status === "accepted" && acc.body.items[0].published === true, acc.body);
const latest = (await call("GET", `/rates/latest?commodity_id=${com[0].id}`)).body;
ok("accepted rate public", latest[0]?.price_avg === 3150, latest);
const rec = await M.PriceRecord.findOne({ rate_id: sent.body.items[0].id }).lean();
ok("accepted rate is in the price history (cards, tables, trends)", rec?.source === "rep" && rec.minimum === 3100 && rec.maximum === 3200 && rec.price_type === "Open Market Rate" && rec.price_valid === true && rec.record_date === pkToday() && rec.moisture_min === 12 && rec.station === loc[0].name && !!rec.province && !!rec.district, rec);
const upd = (await call("GET", "/updates?audience=customer", null)).body;
ok("'New rate' update for both apps", upd[0]?.kind === "rate" && upd[0].title === `New rate: ${com[0].name}` && upd[0].body.includes("Rs 3,100–3,200"), upd[0]);
ok("admin live rates list", (await call("GET", "/admin/rates", null, at)).body[0]?.rep_name === "Test Rep");
ok("history needs sign-in", (await call("GET", `/rates/history?commodity_id=${com[0].id}`)).status === 401);
ok("records", (await call("GET", "/rep/submissions", null, rt)).body.length === 1);
const att = (await call("GET", "/rep/attendance", null, rt)).body;
ok("today is a full day", att.days.at(-1).kind === "f", att.days.at(-1));
const slip = (await call("GET", `/rep/payslips/${att.month}`, null, rt)).body;
ok("payslip earned 500, per station, vs last period", slip.earned === 500 && slip.stations[0]?.full_days === 1 && slip.previous.difference === 500, slip);
if (att.days.length > 1) {
  await M.MandiClosedDay.create([{ date: att.days[0].date }]);
  ok("closed day not missed", (await call("GET", "/rep/attendance", null, rt)).body.days[0].kind === "c");
}
ok("payslip question", (await call("POST", "/feedback", { topic: "payslip", message: "Day 3 missing" }, rt)).status === 201);
await call("PATCH", `/admin/submissions/${sent.body.id}`, { status: "rejected", review_note: "Price looks wrong" }, at);
ok("rejected rate hidden", (await call("GET", `/rates/latest?commodity_id=${com[0].id}`)).body.length === 0);
ok("rejected rate out of the price history", !(await M.PriceRecord.exists({ rate_id: sent.body.items[0].id })));
ok("its 'New rate' update hidden", !(await call("GET", "/updates?audience=customer")).body.some((u) => u.data?.rate_id === sent.body.items[0].id));

// the rep app sends forms by station and product name; later forms the same day join the day's report
const byName = await call("PUT", "/rep/submissions", { station: loc[0].name, category: "Grain", product: com[1].category, items: [{ name: com[1].name, price_min: 2000, price_max: 2100, rate_type: "Mandi Rate" }] }, rt);
ok("form sent by station and product name", byName.status === 200 && byName.body.id === sent.body.id && byName.body.status === "sent", byName.body);
ok("product name matched to the catalogue", byName.body.items.some((x) => x.commodity_id === com[1].id), byName.body.items);
ok("the earlier form's rates stay in the report", byName.body.items.some((x) => x.commodity_id === com[0].id) && byName.body.items.length === 2, byName.body.items);
await call("PATCH", `/admin/submissions/${sent.body.id}`, { status: "accepted" }, at);
const firstLive = await M.Rate.findOne({ submission_id: sent.body.id, commodity_id: com[1].id }).lean();
ok("both rates published", (await M.Rate.countDocuments({ submission_id: sent.body.id, published: true })) === 2);
const extra = await call("PUT", "/rep/submissions", { station: loc[0].name, category: "Grain", items: [{ name: "Zzq Test Seed", price_min: 900, rate_type: "Mandi Rate" }] }, rt);
ok("a form after acceptance: report stays accepted, new rate waits", extra.status === 200 && extra.body.status === "accepted" && extra.body.items.find((x) => x.commodity === "Zzq Test Seed")?.published === false, extra.body);
const pend2 = (await call("GET", "/admin/submissions", null, at)).body.find((x) => x.id === sent.body.id);
ok("admin sees it pending, marked not in the catalogue", pend2?.items.find((x) => x.commodity === "Zzq Test Seed")?.in_catalogue === false && pend2.items.find((x) => x.commodity_id === com[1].id)?.in_catalogue === true, pend2);
ok("summary counts the new rate", (await call("GET", "/admin/summary", null, at)).body.pending_rates >= 1);
const reacc = await call("PATCH", `/admin/submissions/${sent.body.id}`, { status: "accepted" }, at);
ok("accepting again publishes just the new rate", reacc.body.items.every((x) => x.published) && reacc.body.not_on_cards?.length === 1, reacc.body);
ok("earlier rates not announced twice", (await M.Update.countDocuments({ "data.rate_id": firstLive._id })) === 1);
ok("no longer pending", !(await call("GET", "/admin/submissions", null, at)).body.some((x) => x.id === sent.body.id));
await call("PATCH", `/admin/submissions/${sent.body.id}`, { status: "rejected", review_note: "Price looks wrong" }, at);
ok("sending back takes all its rates down", (await M.PriceRecord.countDocuments({ rate_id: { $in: reacc.body.items.map((x) => x.id) } })) === 0);
// (the forms above stay in today's report; the checks below expect only the first product in it)
await M.Rate.deleteMany({ submission_id: sent.body.id, commodity_id: { $ne: com[0].id } });
const vf = await call("POST", "/files?kind=video", new Uint8Array(16), rt, "video/mp4");
const vid = await call("POST", "/rep/videos", { file_id: vf.body.id, caption: "Wheat arrivals" }, rt);
ok("video posted", vid.status === 201, vid.body);
ok("admin approves video", (await call("PATCH", `/admin/videos/${vid.body.id}`, { status: "approved" }, at)).body.status === "approved");
const pay0 = await call("PUT", "/admin/payouts", { rep_id: rep.user.id, month: att.month, amount: 500 }, at);
ok("admin records a payout", pay0.body.status === "pending" && pay0.body.amount === 500, pay0.body);
ok("payout marked paid", (await call("PUT", "/admin/payouts", { rep_id: rep.user.id, month: att.month, status: "paid", reference: "JC-1" }, at)).body.paid_at != null);
ok("rep sees the payout", (await call("GET", "/rep/payouts", null, rt)).body[0]?.status === "paid");
const sq = (await call("GET", "/admin/station-requests?status=pending", null, at)).body[0];
ok("admin approves station request", (await call("PATCH", `/admin/station-requests/${sq.id}`, { status: "approved", reply: "Added" }, at)).status === 200);
const lodhran = (await call("GET", "/rep/stations", null, rt)).body.stations.find((s) => s.location === "Lodhran");
ok("requested station given", lodhran?.category === "Grain", lodhran);
const notes = (await call("GET", "/me/notifications", null, rt)).body.map((n) => n.title);
ok("rep notifications", ["Report needs fixing", "Account approved", "Payment sent", "Station added: Lodhran", "Video approved", "Report accepted"].every((t) => notes.includes(t)), notes);
ok("wallet locked after approval", (await call("PATCH", "/me", { rep: { wallet: "Easypaisa" } }, rt)).status === 403);
const np = (await call("PATCH", "/me", { notify: { reminder: false } }, rt)).body.notify;
ok("notification switches", np.reminder === false && np.payment === true, np);

const cu = await signUp("03334445555", { name: "Test Farmer", profession: "farmer", city: "Testpur", district: "Multan", province: "Punjab", products: [com[1].name] });
const ct = cu.token;
ok("sign-up products -> favourites", (await call("GET", "/favorites", null, ct)).body.length === 1);
ok("sign-up city saved", cu.user.location_id > 0 && cu.user.occupation === "farmer", cu.user);
ok("rep routes refused for customer", (await call("GET", "/rep/today", null, ct)).status === 403);
ok("admin routes refused for customer", (await call("GET", "/admin/summary", null, ct)).status === 403);
const me0 = (await call("GET", "/me", null, ct)).body;
ok("new customer on account trial", me0.account_trial.active === true, me0.account_trial);
ok("history open during trial", (await call("GET", `/rates/history?commodity_id=${com[1].id}`, null, ct)).status === 200);
ok("product trial refused during account trial", (await call("POST", "/trials", { commodity_id: com[1].id }, ct)).status === 409);
await M.User.updateOne({ _id: cu.user.id }, { $set: { trial_ends_at: new Date("2000-01-01T00:00:00Z") } });
ok("history locked after trial", (await call("GET", `/rates/history?commodity_id=${com[1].id}`, null, ct)).status === 402);
ok("product trial", (await call("POST", "/trials", { commodity_id: com[1].id }, ct)).status === 201);
const tl = (await call("GET", "/trials", null, ct)).body;
ok("trials left", tl.trials.length === 1 && tl.trials[0].active === true && tl.left > 400, tl);
ok("product trial only once", (await call("POST", "/trials", { commodity_id: com[1].id }, ct)).status === 409);
ok("history open on product trial", (await call("GET", `/rates/history?commodity_id=${com[1].id}`, null, ct)).status === 200);
ok("access lists the trial", (await call("GET", "/access", null, ct)).body.products.some((p) => p.via === "trial"));
ok("voice off", (await call("PATCH", "/me", { voice: false }, ct)).body.voice === false);
const c4 = await call("POST", "/auth/otp", { email: "farmer@example.com", digits: 4 });
ok("4-digit code", String(c4.body.code).length === 4, c4.body);
ok("change contact", (await call("POST", "/me/contact", { email: "farmer@example.com", code: c4.body.code }, ct)).body.email === "farmer@example.com");
ok("feedback", (await call("POST", "/feedback", { message: "Please add Lodhran rates" }, ct)).status === 201);
ok("admin reads feedback", (await call("GET", "/admin/feedback", null, at)).body.length === 2);
ok("admin feedback status checked", (await call("PATCH", `/admin/feedback/${(await call("GET", "/admin/feedback", null, at)).body[0].id}`, { status: "bogus" }, at)).status === 400);
const become = await call("POST", "/me/rep", { rep: { wallet: "Easypaisa", wallet_number: "03334445555", account_title: "Test Farmer" } }, ct);
ok("customer becomes rep (pending)", become.body.rep?.status === "pending", become.body);
ok("rep app opens for that customer", (await call("GET", "/rep/today", null, ct)).status === 200);
const quick = await signUp("03007778888", { name: "Quick Rep" });
ok("half wallet refused", (await call("POST", "/me/rep", { wallet: "JazzCash" }, quick.token)).status === 400);
const qr = await call("POST", "/me/rep", {}, quick.token);
ok("become rep without wallet", qr.status === 201 && qr.body.rep?.status === "pending" && !qr.body.rep?.wallet, qr.body);
ok("add wallet while pending", (await call("PATCH", "/me", { rep: { wallet: "JazzCash", wallet_number: "03007778888", account_title: "Quick Rep" } }, quick.token)).status === 200);
ok("favourite add", (await call("POST", "/favorites", { commodity_id: com[0].id }, ct)).status === 201);
ok("favourites list", (await call("GET", "/favorites", null, ct)).body.length === 2);
const reels = (await call("GET", "/reels", null, ct)).body;
ok("reels show approved video", reels.length === 1, reels);
await call("POST", `/reels/${reels[0].id}/like`, null, ct);
const liked = (await call("GET", "/reels", null, ct)).body[0];
ok("like counted", liked.likes === 1 && liked.liked === true, liked);
const q = (await call("GET", `/billing/quote?commodity_id=${com[0].id}&months=12`)).body;
ok("quote 12 months = 24000 - 25%", q.total === 18000, q);
const pay = await call("POST", "/billing/checkout", { commodity_id: com[0].id, months: 3, pay_type: "wallet", provider: "jazzcash", wallet_number: "03334445555" }, ct);
ok("checkout", pay.body.amount === 5400, pay.body);
ok("wrong MPIN refused", (await call("POST", "/billing/confirm", { payment_id: pay.body.id, mpin: "12" }, ct)).status === 402);
const pay2 = await call("POST", "/billing/checkout", { commodity_id: com[0].id, months: 1, pay_type: "wallet", provider: "easypaisa", wallet_number: "03334445555" }, ct);
const conf = await call("POST", "/billing/confirm", { payment_id: pay2.body.id, mpin: "1234" }, ct);
ok("paid -> subscription", conf.body.subscriptions?.[0]?.months === 1, conf.body);
const rc = await call("POST", "/files?kind=image", png, ct, "image/png");
const dir = await call("POST", "/billing/checkout", { commodity_id: com[0].id, months: 6, pay_type: "direct", provider: "bank", receipt_file_id: rc.body.id }, ct);
ok("direct payment waits for review", dir.body.status === "review", dir.body);
ok("admin sees payment to check", (await call("GET", "/admin/payments?status=review", null, at)).body[0]?.id === dir.body.id);
ok("admin marks receipt paid", (await call("PATCH", `/admin/payments/${dir.body.id}`, { status: "paid" }, at)).body.status === "paid");
ok("only payments in review can be marked", (await call("PATCH", `/admin/payments/${dir.body.id}`, { status: "paid" }, at)).status === 409);
const subs = (await call("GET", "/subscriptions", null, ct)).body;
ok("receipt approved -> 2nd subscription after the 1st", subs.length === 2 && new Date(subs[1].starts_at).toISOString().slice(0, 10) === new Date(subs[0].ends_at).toISOString().slice(0, 10), subs);
ok("payment linked to its subscription", (await call("GET", "/payments", null, ct)).body.find((p) => p.id === dir.body.id)?.items[0]?.subscription_id === subs[1].id);
ok("me", (await call("GET", "/me", null, ct)).body.subscriptions.length === 2);

const [p1, p2] = (await call("GET", "/commodities")).body.filter((c) => ![com[0].id, com[1].id].includes(c.id));
const multiQ = (await call("GET", `/billing/quote?commodity_ids=${p1.id},${p2.id}&months=3`)).body;
ok("quote 2 products x 3 months = 12000 - 10%", multiQ.items?.length === 2 && multiQ.total === 10800, multiQ);
const multi = await call("POST", "/billing/checkout", { commodity_ids: [p1.id, p2.id], months: 3, pay_type: "card", card_number: "4111111111111111" }, ct);
ok("one payment for 2 products", multi.status === 201 && multi.body.items.length === 2 && multi.body.amount === 10800, multi.body);
const multiPaid = await call("POST", "/billing/confirm", { payment_id: multi.body.id }, ct);
ok("2 subscriptions from one payment", multiPaid.body.subscriptions?.length === 2, multiPaid.body);
ok("access has both products", (await call("GET", "/access", null, ct)).body.products.filter((p) => [p1.id, p2.id].includes(p.id)).length === 2);

const walletSub = subs[0];
ok("subscription renews by default", walletSub.renews === true, walletSub);
const { renewals } = await import("../src/jobs.js");
const soon = () => new Date(Date.now() + 2 * 3600e3);
await M.Subscription.updateOne({ _id: walletSub.id }, { $set: { ends_at: soon() } });
process.env.SANDBOX_RENEWALS = "fail";
await renewals();
const failed = await M.Subscription.findById(walletSub.id).lean();
ok("failed renewal retried after 1 day", failed.renew_attempts === 1 && failed.next_renew_at != null, failed);
delete process.env.SANDBOX_RENEWALS;
await M.Subscription.updateOne({ _id: walletSub.id }, { $set: { next_renew_at: new Date(Date.now() - 60e3) } });
await renewals();
const renewed = await M.Subscription.findById(walletSub.id).lean();
ok("renewal charged and new period added", renewed.renewed_by != null, renewed);
await M.Subscription.updateOne({ _id: subs[1].id }, { $set: { ends_at: soon() } });
await renewals();
ok("transfer plan asks to pay again", (await M.Subscription.findById(subs[1].id).lean()).auto_renew === false);
const renewNotes = (await call("GET", "/me/notifications", null, ct)).body.map((n) => n.title);
ok("renewal notifications", renewNotes.includes("Subscription renewed") && renewNotes.some((t) => t.startsWith("Renewal of")) && renewNotes.some((t) => t.startsWith("Renew ")), renewNotes);
const stop = await call("POST", `/subscriptions/${multiPaid.body.subscriptions[0].id}/cancel`, {}, ct);
ok("cancel stops renewal, access stays", stop.status === 200 && stop.body.access_until, stop.body);
ok("renewal switch", (await call("PATCH", `/subscriptions/${multiPaid.body.subscriptions[1].id}`, { auto_renew: false }, ct)).body.auto_renew === false);

const reelId = reels[0].id;
ok("save reel", (await call("POST", `/reels/${reelId}/save`, null, ct)).status === 200);
ok("saved tab", (await call("GET", "/reels?saved=1", null, ct)).body.map((x) => x.id).includes(reelId));
ok("reel category filter", (await call("GET", "/reels?category=baithak", null, ct)).body.length === 0);
ok("reel view counted", (await call("POST", `/reels/${reelId}/view`)).body.views === 1);
ok("reel share counted", (await call("POST", `/reels/${reelId}/share`)).body.shares === 1);
const cm = await call("POST", `/reels/${reelId}/comments`, { text: "Good rates today" }, ct);
ok("comment posted", cm.status === 201, cm.body);
ok("comments listed", (await call("GET", `/reels/${reelId}/comments`)).body[0]?.text === "Good rates today");
ok("reel shows counts", (await call("GET", "/reels", null, ct)).body.find((x) => x.id === reelId)?.comments === 1);

const sent2 = await call("PUT", "/rep/submissions", { assignment_id: aid, items: [{ commodity_id: com[0].id, price_min: 3300, price_max: 3400, rate_type: "Open market" }] }, rt);
ok("rep corrects today's report", sent2.status === 200, sent2.body);
ok("corrected report waits for the admin again", (await call("GET", `/rates/feed?commodity_id=${com[0].id}`)).body.length === 0);
await call("PATCH", `/admin/submissions/${sent2.body.id}`, { status: "accepted" }, at);
const feed = (await call("GET", `/rates/feed?commodity_id=${com[0].id}&rate_type=Open market`)).body;
ok("mandi updates feed", feed.length === 1 && feed[0].rate_type === "Open market" && "province" in feed[0] && feed[0].submitted_at, feed);
ok("feed filter by rate type", (await call("GET", `/rates/feed?rate_type=Wholesale`)).body.length === 0);
ok("feed filter by category", (await call("GET", `/rates/feed?category=${encodeURIComponent(com[0].category)}`)).body.length === 1);
ok("rate types", (await call("GET", "/rate-types")).body[0]?.rate_type === "Open market");
ok("one rate by id", (await call("GET", `/rates/${feed[0].id}`)).body.price_avg === 3350);
// the admin corrects a price on an accepted report: the customer views get the new price
const fixed = await call("PATCH", `/admin/submissions/${sent2.body.id}`, { status: "accepted", items: [{ id: feed[0].id, price_min: 3350, price_max: 3450 }] }, at);
ok("admin corrects an accepted price", fixed.body.items[0].price_min === 3350, fixed.body);
const rec2 = await M.PriceRecord.findOne({ rate_id: feed[0].id }).lean();
ok("corrected price in the price history", rec2?.minimum === 3350 && rec2.maximum === 3450 && (await M.PriceRecord.countDocuments({ rate_id: feed[0].id })) === 1, rec2);
const slip2 = (await call("GET", `/rep/payslips/${att.month}`, null, rt)).body;
ok("video pay on a day with rates", slip2.videos.days === 1 && slip2.earned === 500 + slip2.videos.pay, slip2);
ok("pay period 12th to 11th", slip2.from.endsWith("-12") && slip2.to.endsWith("-11"), slip2);
if (att.days.length > 1) {
  await M.RepDayNote.create([{ rep_id: rep.user.id, date: att.days[1].date, reason: "Mandi strike" }]);
  const slip3 = (await call("GET", `/rep/payslips/${att.month}`, null, rt)).body;
  ok("reason for a day that earned less", slip3.days[1].why === "Mandi strike", slip3.days[1]);
}

// ── Rep → admin → customers, free trial and paid alike ──────────────────────
// A customer on the account's free trial and a paying customer, both following Wheat.
const trialist = await signUp("03215556666", { name: "Trial Farmer", products: [com[0].name] });
ok("trial customer has every product", (await call("GET", "/access", null, trialist.token)).body.all === true);
ok("paying customer has wheat", (await call("GET", "/access", null, ct)).body.products.some((p) => p.id === com[0].id && p.via === "subscription"));
const before = (await call("GET", "/updates?audience=customer")).body[0]?.id ?? 0;
const lodhranSent = await call("PUT", "/rep/submissions", { assignment_id: lodhran.id, items: [{ commodity_id: com[0].id, price_min: 2950, price_max: 3050, rate_type: "Mandi" }] }, rt);
ok("rep sends from the second station", lodhranSent.status === 201, lodhranSent.body);
ok("not on the customer views before approval", !(await M.PriceRecord.exists({ rate_id: lodhranSent.body.items[0].id })));
await call("PATCH", `/admin/submissions/${lodhranSent.body.id}`, { status: "accepted" }, at);
const lodhranRec = await M.PriceRecord.findOne({ rate_id: lodhranSent.body.items[0].id }).lean();
ok("approved: on the cards / mandi tables / trends (price history)", lodhranRec?.station === "Lodhran" && lodhranRec.price_type === "Mandi Rate" && lodhranRec.province && lodhranRec.district, lodhranRec);
const fresh = (await call("GET", `/updates?audience=customer&after=${before}`)).body;
ok("approved: in both apps' updates", fresh.some((u) => u.data?.rate_id === lodhranSent.body.items[0].id && u.body.startsWith("Lodhran")), fresh);
ok("approved: in the live mandi feed", (await call("GET", `/rates/feed?commodity_id=${com[0].id}`)).body.some((x) => x.location === "Lodhran"));
const tNotes = (await call("GET", "/me/notifications", null, trialist.token)).body;
ok("free-trial customer notified", tNotes.some((n) => n.kind === "rate" && n.title === `New rate: ${com[0].name}` && n.body.startsWith("Lodhran")), tNotes);
const pNotes = (await call("GET", "/me/notifications", null, ct)).body;
ok("paying customer notified", pNotes.some((n) => n.kind === "rate" && n.body?.startsWith("Lodhran")), pNotes);
ok("free-trial customer sees its history", (await call("GET", `/rates/history?commodity_id=${com[0].id}`, null, trialist.token)).body.some((d) => d.rate_date === pkToday()));
ok("paying customer sees its history", (await call("GET", `/rates/history?commodity_id=${com[0].id}`, null, ct)).body.some((d) => d.rate_date === pkToday() && d.reports === 2));
// the team takes it down: out of every customer view again
ok("admin takes the rate down", (await call("DELETE", `/admin/rates/${lodhranSent.body.items[0].id}`, { reason: "Checking" }, at)).status === 200);
ok("taken down: out of the price history", !(await M.PriceRecord.exists({ rate_id: lodhranSent.body.items[0].id })));
ok("taken down: out of the updates", !(await call("GET", "/updates?audience=customer")).body.some((u) => u.data?.rate_id === lodhranSent.body.items[0].id));
ok("taken down: out of the feed", !(await call("GET", `/rates/feed?commodity_id=${com[0].id}`)).body.some((x) => x.location === "Lodhran"));
ok("taken down: report waits again", (await call("GET", "/admin/submissions", null, at)).body.some((s) => s.id === lodhranSent.body.id && s.status === "waiting"));
ok("admin log kept", (await call("GET", "/admin/log", null, at)).body.some((g) => g.action === "rate taken down"));

const ann = await call("POST", "/admin/updates", { title: "Mandi closed on Friday", audience: "customer" }, at);
ok("announcement", ann.status === 201, ann.body);
ok("announcement reaches customers", (await call("GET", "/me/notifications", null, trialist.token)).body.some((n) => n.title === "Mandi closed on Friday"));
ok("announcement not sent to reps", !(await call("GET", "/me/notifications", null, rt)).body.some((n) => n.title === "Mandi closed on Friday"));

// Ops' next-week outlook: newest per mandi, not in the updates feed, hidden like an update
ok("outlook: max below min refused", (await call("POST", "/admin/outlooks", { by_product: "Paddy 1509", mandi: "Narowal", price_min: 3000, price_max: 2900 }, at)).status === 400);
ok("outlook: customers can't publish", (await call("POST", "/admin/outlooks", { by_product: "Paddy 1509", mandi: "Narowal", price_min: 1, price_max: 2 }, ct)).status === 403);
const ol1 = await call("POST", "/admin/outlooks", { by_product: "Paddy 1509", mandi: "Narowal Mandi", price_min: 3900, price_max: 4100, reason: "Mills buying more" }, at);
ok("outlook published", ol1.status === 201 && ol1.body.price_max === 4100, ol1.body);
const ol2 = await call("POST", "/admin/outlooks", { by_product: "Paddy 1509", mandi: "Narowal", price_min: 4000, price_max: 4200 }, at);
await call("POST", "/admin/outlooks", { by_product: "Paddy 1509", mandi: "Pasrur", price_min: 3800, price_max: 3900 }, at);
const ols = (await call("GET", "/outlooks?by_product=paddy-1509")).body;
ok("outlooks: newest per mandi", ols.length === 2 && ols.find((o) => o.mandi.startsWith("Narowal"))?.id === ol2.body.id, ols);
ok("outlooks: not in the updates feed", !(await call("GET", "/updates?audience=customer")).body.some((u) => u.kind === "outlook"));
ok("outlooks: not in the admin announcements", !(await call("GET", "/admin/updates", null, at)).body.some((u) => u.kind === "outlook"));
await call("PATCH", `/admin/updates/${ol2.body.id}`, { hidden: true }, at);
ok("outlooks: hidden one falls back to the earlier", (await call("GET", "/outlooks?by_product=Paddy 1509")).body.find((o) => o.mandi.startsWith("Narowal"))?.id === ol1.body.id);
ok("admin lists outlooks", (await call("GET", "/admin/outlooks?by_product=Paddy 1509", null, at)).body.length === 3);
ok("outlook mandis answer", Array.isArray((await call("GET", "/admin/outlook-mandis?by_product=Paddy 1509", null, at)).body));

// Ops' mandi news bulletins: English and Urdu text, newest first, hidden like an update, not in the updates feed
const blt = { by_product: "Maize - Grade A", by_product_ur: "مکئی", mandi: "Chishtian", mandi_ur: "چشتیاں", province: "Punjab", date: "2026-08-03",
  headline_en: "New maize Rs 2,400–2,650 in Chishtian", text_en: "Today the new maize rate in Chishtian stayed at Rs. 2,400 - 2,650/40 kg.", text_ur: "آج چشتیاں میں نئی مکئی کا ریٹ 2,400 سے 2,650 روپے فی 40 کلو رہا۔",
  facts: { rate_min: 2400, rate_max: 2650, moisture: "12-16", arrivals: 250, bag_kg: 50, week_arrivals: 1000, top_buyer: "Khaleel ur Rehman & Co.", outlook: { change: 200, days_from: 10, days_to: 15, target: 2850, reason: "Lower arrivals, higher demand" } } };
ok("bulletin: needs a text", (await call("POST", "/admin/bulletins", { ...blt, text_en: "", text_ur: "" }, at)).status === 400);
ok("bulletin: customers can't publish", (await call("POST", "/admin/bulletins", blt, ct)).status === 403);
const b1 = await call("POST", "/admin/bulletins", blt, at);
ok("bulletin published", b1.status === 201 && b1.body.text_ur.startsWith("آج") && b1.body.facts.outlook.target === 2850, b1.body);
const b2 = await call("POST", "/admin/bulletins", { ...blt, date: "2026-08-17", text_ur: null }, at);
const bl = (await call("GET", "/bulletins?by_product=Maize Grade A")).body;
ok("bulletins: newest first, by forgiving name", bl.length === 2 && bl[0].id === b2.body.id, bl);
ok("bulletins: not in the updates feed", !(await call("GET", "/updates?audience=customer")).body.some((u) => u.kind === "bulletin"));
const be = await call("PUT", `/admin/bulletins/${b1.body.id}`, { ...blt, text_en: "Corrected text." }, at);
ok("bulletin edited", be.body.text_en === "Corrected text.", be.body);
await call("PATCH", `/admin/updates/${b2.body.id}`, { hidden: true }, at);
ok("bulletins: hidden one gone", (await call("GET", "/bulletins?by_product=Maize - Grade A")).body.length === 1);
ok("bulletin prefill answers", (await call("GET", "/admin/bulletin-prefill?by_product=Maize - Grade A&mandi=Chishtian", null, at)).status === 200);
ok("setting changed", (await call("PUT", "/admin/settings/banner", { value: { on: true, text: "Hello", text_ur: "", tone: "info" } }, at)).status === 200);
ok("apps read the setting", (await call("GET", "/config")).body.banner.text === "Hello");
ok("admin lists users", (await call("GET", "/admin/users?q=Farmer", null, at)).body.length === 2);

const moved = (await call("PATCH", "/me", { city: "Okara", province: "Punjab", prefs: { scope: "district", tourSeen: true } }, ct)).body;
ok("profile city as text", moved.location_name === "Okara", moved);
ok("app preferences saved", moved.prefs.scope === "district" && moved.prefs.tourSeen === true, moved.prefs);
ok("a null pref is removed", !("scope" in (await call("PATCH", "/me", { prefs: { scope: null } }, ct)).body.prefs));
await call("POST", "/me/notifications/read", {}, ct);
ok("all read", (await call("GET", "/me", null, ct)).body.unread_notifications === 0);
ok("logout", (await call("POST", "/auth/logout", {}, ct)).status === 200);
ok("token dead after logout", (await call("GET", "/me", null, ct)).status === 401);
const back = await call("POST", "/auth/otp", { phone: "03334445555" });
const si = await call("POST", "/auth/verify", { phone: "03334445555", code: back.body.code });
ok("sign back in", si.body.registered === true);
ok("deactivate with a reason", (await call("POST", "/me/deactivate", { reason: "Too many alerts" }, si.body.token)).status === 200);
ok("reason stored", (await M.AccountExit.findOne({ action: "deactivate" }).lean())?.reason === "Too many alerts");
ok("deactivated token dead", (await call("GET", "/me", null, si.body.token)).status === 401);
const back2 = await call("POST", "/auth/otp", { phone: "03334445555" });
const si2 = await call("POST", "/auth/verify", { phone: "03334445555", code: back2.body.code });
ok("signing in reactivates", si2.body.user?.status === "active", si2.body);
ok("delete account", (await call("DELETE", "/me", null, si2.body.token)).status === 200);
const back3 = await call("POST", "/auth/otp", { phone: "03334445555" });
ok("deleted number signs up fresh", (await call("POST", "/auth/verify", { phone: "03334445555", code: back3.body.code })).body.registered === false);
ok("admin blocks a user", (await call("PATCH", `/admin/users/${quick.user.id}`, { status: "blocked" }, at)).body.status === "blocked");
ok("blocked user signed out", (await call("GET", "/me", null, quick.token)).status === 401);
// guest in the rep app (rep.html?guest=1): a test rep for the phone, whose rates go through approval to customers
ok("test rep needs a device id", (await call("POST", "/auth/test-rep", {})).status === 400);
const g1 = await call("POST", "/auth/test-rep", { device_id: "phone-abc-12345", city: loc[0].name });
ok("guest gets a test rep", g1.status === 201 && g1.body.user.role === "rep" && g1.body.user.name.endsWith("(test)"), g1.body);
const g2 = await call("POST", "/auth/test-rep", { device_id: "phone-abc-12345" });
ok("same phone, same test rep", g2.body.user?.id === g1.body.user.id, g2.body);
const gst = (await call("GET", "/rep/stations", null, g1.body.token)).body.stations;
ok("test rep has Grain and Fertilizer stations", gst.length === 2 && gst.every((x) => x.location === loc[0].name), gst);
const gSent = await call("PUT", "/rep/submissions", { station: loc[0].name, category: "Grain", product: com[3].category, items: [{ name: com[3].name, price_min: 4100, price_max: 4300, rate_type: "Retail (Parchun)" }] }, g1.body.token);
ok("guest rates sent", gSent.status === 201 && gSent.body.status === "sent" && gSent.body.items[0]?.commodity_id === com[3].id, gSent.body);
const gPend = (await call("GET", "/admin/submissions", null, at)).body.find((x) => x.id === gSent.body.id);
ok("guest report in the admin panel", gPend?.rep_name?.endsWith("(test)") && gPend.rep_code === `ZM-T${g1.body.user.id}`, gPend);
ok("not public before approval", !(await M.PriceRecord.exists({ rate_id: gSent.body.items[0].id })));
await call("PATCH", `/admin/submissions/${gSent.body.id}`, { status: "accepted" }, at);
const gCust = await signUp("03459998877", { name: "Demo Farmer", city: loc[0].name, products: [com[3].name] });
const gHist = (await call("GET", `/rates/history?commodity_id=${com[3].id}`, null, gCust.token)).body;
ok("customer sees the approved guest rate", JSON.stringify(gHist).includes("4100") || JSON.stringify(gHist).includes("4200"), gHist);
const gRec = await M.PriceRecord.findOne({ rate_id: gSent.body.items[0].id }).lean();
ok("in the price history for the cards", gRec?.minimum === 4100, gRec);
ok("rep app's \"Retail (Parchun)\" joins the data's Retail Rate (one line, not a rate type of its own)", gRec?.price_type === "Retail Rate", gRec);
{
  const { canonicalRateType } = await import("../src/events.js");
  const names = ["Broker/Dealer", "Farmgate", "Stock", "Mandi Rate", "ex-mill"].map(canonicalRateType);
  ok("rep app rate types → the data's names", names.join() === "Broker Rate,Farm Rate,Stock Rate,Mandi Rate,Ex-Mill Rate", names);
}
// ── the approval bot (src/bot.js): dummy market data, then right and wrong rates from a rep ──
{
  const addDays = (d, n) => new Date(new Date(`${d}T00:00:00Z`).getTime() + n * 86400e3).toISOString().slice(0, 10);
  const T = pkToday();
  ok("approval bot on, approving by itself", (await call("PUT", "/admin/settings/bot", { value: { enabled: true, auto_approve: true, min_confidence: 0.85, ask_rep: true } }, at)).status === 200);
  // a by-product with a commodity linked to it, and a mandi with a province
  const bp = await M.ByProduct.findOne({ has_data: true, product: { $ne: null } }).sort({ _id: 1 }).lean();
  const bc = await M.Commodity.findOne({ by_product_id: bp._id }).lean();
  const home = await M.Location.findOne({ province: { $ne: null }, name: { $ne: null } }).sort({ _id: 1 }).lean();
  const P = (station, date, min, max, price_type = "Mandi Rate") => ({
    record_date: date, price_type, product: bp.product, by_product: bp.matched_by_product, province: home.province, district: home.district ?? home.name, station,
    minimum: min, maximum: max, source: "sample", price_valid: true, arrival_reported: false, arrival_weight_known: false, row_num: 0, created_at: new Date(),
  });
  // eight other mandis around Rs 4,600 for the last four days, and this mandi's own last three days
  const dummy = [];
  let nextId = 9_000_000;
  for (let k = 1; k <= 4; k++)
    for (let i = 0; i < 8; i++) dummy.push(P(`Peer Mandi ${i}`, addDays(T, -k), 4500 + i * 25, 4650 + i * 25));
  for (let k = 1; k <= 3; k++) dummy.push(P(home.name, addDays(T, -k), 4550, 4700));
  await M.PriceRecord.collection.insertMany(dummy.map((d) => ({ _id: nextId++, ...d })));
  await M.ByProduct.updateOne({ _id: bp._id }, { $set: { volatility: { all: { p95: 0.02, p99: 0.05, spread_p99: 0.12, n: 500 }, types: {} } } });

  const br = await call("POST", "/auth/test-rep", { device_id: "bot-test-device-1", city: home.name });
  const bt = br.body.token;
  const bst = (await call("GET", "/rep/stations", null, bt)).body.stations;
  const bAid = bst.find((x) => x.category === "Grain")?.id ?? bst[0].id;
  const send = (min, max, extra = {}) => call("PUT", "/rep/submissions", { assignment_id: bAid, items: [{ commodity_id: bc._id, price_min: min, price_max: max, rate_type: "Mandi Rate", ...extra }] }, bt);
  const pub = async (sid) => M.PriceRecord.exists({ rate_id: { $in: await M.Rate.distinct("_id", { submission_id: sid }) } });

  // 1. a right rate: in line with this mandi and the others → live at once, no admin
  const good = await send(4600, 4720);
  ok("bot: right rate approved by itself", good.body.status === "accepted" && good.body.ai_review?.applied === "accepted" && good.body.ai_review.confidence >= 0.85, good.body.ai_review);
  ok("bot: approved rate is on the customer cards", !!(await pub(good.body.id)));
  ok("bot: logged as the bot", !!(await M.AdminLog.exists({ action: "bot: report accepted", target: `submission ${good.body.id}` })));

  // 2. the same rate per 100 kg (×2.5): held for ops, with the reason and the likely right price; the rep is asked
  await M.RateSubmission.updateOne({ _id: good.body.id }, { $set: { report_date: addDays(T, -10) } }); // yesterday's report out of the way
  await M.Rate.updateMany({ submission_id: good.body.id }, { $set: { rate_date: addDays(T, -10) } });
  const slip = await send(11500, 11800);
  const sr = slip.body.items?.[0]?.ai_review;
  ok("bot: ×2.5 slip held for ops", slip.body.status === "ops" && slip.body.ai_review?.decision === "hold", slip.body.ai_review);
  ok("bot: says it looks like per 100 kg, suggests ~Rs 4,600", sr?.flags.includes("unit_slip") && /100 kg/.test(sr.reasons.join(" ")) && Math.abs(sr.stats.suggested.min - 4600) < 250, sr);
  ok("bot: held rate not on the customer cards", !(await pub(slip.body.id)));
  ok("bot: rep asked to check", !!(await M.Notification.exists({ user_id: br.body.user.id, title: "Please check your rate" })));
  ok("bot: held report waits in the admin panel", (await call("GET", "/admin/submissions", null, at)).body.some((x) => x.id === slip.body.id && x.status === "ops" && x.items[0].ai_review?.decision === "hold"));

  // 3. the rep corrects it: the bot checks again and it goes live
  const fixed = await send(4620, 4740);
  ok("bot: corrected rate approved by itself", fixed.body.id === slip.body.id && fixed.body.status === "accepted", fixed.body.ai_review);

  // 4. a missing zero, an extra zero, a wide range, max below min
  await M.RateSubmission.updateOne({ _id: slip.body.id }, { $set: { report_date: addDays(T, -11) } });
  await M.Rate.updateMany({ submission_id: slip.body.id }, { $set: { rate_date: addDays(T, -11) } });
  const zero = await send(46000, 47000);
  ok("bot: extra zero held (×10)", zero.body.status === "ops" && /extra zero/.test(zero.body.items[0].ai_review.reasons.join(" ")), zero.body.items?.[0]?.ai_review);
  const wide = await send(3000, 6500);
  ok("bot: very wide range held", wide.body.status === "ops" && wide.body.items[0].ai_review.flags.includes("wide_range"), wide.body.items?.[0]?.ai_review);

  // 5. one rep +15% while every other mandi is flat: held
  const jump = await send(5280, 5420);
  ok("bot: lone +15% jump held", jump.body.status === "ops" && jump.body.items[0].ai_review.flags.includes("peer_outlier"), jump.body.items?.[0]?.ai_review);

  // 6. the whole market moved +12% today (other mandis already report it): the same move here is the market, approved
  await M.PriceRecord.collection.insertMany(Array.from({ length: 8 }, (_, i) => ({ _id: nextId++, ...P(`Peer Mandi ${i}`, T, 5050 + i * 25, 5200 + i * 25) })));
  const market = await send(5150, 5300);
  ok("bot: market-wide move recognised and approved", market.body.status === "accepted" && market.body.items[0].ai_review.decision === "approve", market.body.items?.[0]?.ai_review);

  // 7. advise only: the verdict is written, the admin approves
  await M.RateSubmission.updateOne({ _id: market.body.id }, { $set: { report_date: addDays(T, -12) } });
  await M.Rate.updateMany({ submission_id: market.body.id }, { $set: { rate_date: addDays(T, -12) } });
  await call("PUT", "/admin/settings/bot", { value: { enabled: true, auto_approve: false, min_confidence: 0.85 } }, at);
  const adv = await send(5150, 5300);
  ok("bot: advise mode leaves it to the admin", adv.body.status === "sent" && adv.body.ai_review?.decision === "approve" && adv.body.ai_review.mode === "advise", adv.body.ai_review);
  await call("PUT", "/admin/settings/bot", { value: { enabled: true, auto_approve: true, min_confidence: 0.85 } }, at);
  const run = await call("POST", "/admin/bot/run", { ids: [adv.body.id] }, at);
  ok("bot: 'check again' approves it once allowed", run.body.accepted === 1 && (await M.RateSubmission.findById(adv.body.id).lean()).status === "accepted", run.body);
  const sum = (await call("GET", "/admin/bot/summary", null, at)).body;
  ok("bot: today's numbers", sum.today.accepted >= 4 && sum.today.to_ops >= 3, sum);

  // 8. off: reports wait for the admin
  await call("PUT", "/admin/settings/bot", { value: { enabled: false } }, at);
  await M.RateSubmission.updateOne({ _id: adv.body.id }, { $set: { report_date: addDays(T, -13) } });
  await M.Rate.updateMany({ submission_id: adv.body.id }, { $set: { rate_date: addDays(T, -13) } });
  const off = await send(4600, 4720);
  ok("bot: off → waits for the admin", off.body.status === "sent" && !off.body.ai_review, off.body);
}
await close();
console.log(fails ? `${fails} FAILED` : "all passed");
process.exit(fails ? 1 : 0);
