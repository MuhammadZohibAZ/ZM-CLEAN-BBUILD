// One-off move of the ZM Database from PostgreSQL (Supabase) to MongoDB.
//
//   POSTGRES_URL=postgresql://… MONGODB_URI=mongodb+srv://… node scripts/migrate-from-postgres.js            # into an empty MongoDB
//   POSTGRES_URL=postgresql://… MONGODB_URI=mongodb+srv://… node scripts/migrate-from-postgres.js --replace  # empties the MongoDB collections first
//   … --skip-prices   accounts, reps, billing and the catalogue only (load prices with scripts/import-market.js)
//
// Every table becomes a collection with the same fields; ids are kept (so links, file URLs and the apps'
// stored ids stay valid) and the id counters start after them. payment_items go inside their payment.
// price_records' generated columns are worked out again. At the end each table's row count is compared
// with its collection's count; any difference stops the script with an error. Postgres is only read.
// Leftovers of the old triggers (a "New rate" update for a rate taken down, a record_count not lowered) are
// repaired in MongoDB and listed.
import pg from "pg";
import { M, bumpCounter, close, connect, init } from "../src/db.js";
import { marketRecord } from "../src/models.js";

const PG_URL = process.env.POSTGRES_URL || process.env.POSTGRES_URL_NON_POOLING || (/^postgres/.test(process.env.DATABASE_URL ?? "") ? process.env.DATABASE_URL : null);
if (!PG_URL) {
  console.error("set POSTGRES_URL to the Postgres database to copy from");
  process.exit(1);
}
const replace = process.argv.includes("--replace");
const skipPrices = process.argv.includes("--skip-prices");

pg.types.setTypeParser(1082, (v) => v); // date → "YYYY-MM-DD", as the apps use it
pg.types.setTypeParser(20, Number); // bigint (price_records.id)
const u = new URL(PG_URL);
const local = ["localhost", "127.0.0.1", "::1"].includes(u.hostname);
if (!local) for (const k of ["sslmode", "sslrootcert", "sslcert", "sslkey", "supa"]) u.searchParams.delete(k);
const db = new pg.Client({ connectionString: u.toString(), ...(local ? {} : { ssl: { rejectUnauthorized: false } }) });
await db.connect();
const q = async (sql, ...p) => (await db.query(sql, p)).rows;
const tableExists = async (t) => (await q("SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name=$1", t)).length > 0;

await connect();
if (replace) {
  for (const m of Object.values(M)) if (!(skipPrices && m === M.PriceRecord)) await m.collection.drop().catch(() => {});
} else {
  const busy = [];
  for (const m of [M.User, M.Commodity, M.Location, M.PriceRecord]) if (await m.exists({})) busy.push(m.collection.name);
  if (busy.length) {
    console.error(`MongoDB already has data (${busy.join(", ")}): run with --replace to empty it first`);
    process.exit(1);
  }
}
// indexes and the default settings first, so every unique rule is checked while copying
await Promise.all(Object.values(M).map((m) => m.createIndexes()));

/** id → _id; everything else as it is (dates, json and arrays come through as their JS types) */
const withId = ({ id, ...rest }) => ({ _id: id, ...rest });
const plain = ({ id: _drop, ...rest }) => rest;

const report = [];
async function copy(table, model, map = withId, { orderBy = "id" } = {}) {
  if (!(await tableExists(table))) return report.push({ table, rows: 0, docs: 0, note: "no table" });
  const rows = await q(`SELECT * FROM ${table}${orderBy ? ` ORDER BY ${orderBy}` : ""}`);
  const docs = rows.map(map);
  if (docs.length) await model.insertMany(docs, { ordered: true }); // validated against the schema
  report.push({ table, rows: rows.length, docs: await model.countDocuments({}) });
}

await copy("locations", M.Location);
await copy("users", M.User);
await copy("files", M.File);
await copy("rep_profiles", M.RepProfile, (r) => r, { orderBy: "user_id" });
await copy("otp_codes", M.OtpCode, plain);
await copy("signup_tokens", M.SignupToken, (r) => r, { orderBy: null });
await copy("sessions", M.Session, (r) => r, { orderBy: "created_at" });
await copy("push_tokens", M.PushToken, (r) => r, { orderBy: "created_at" });
await copy("commodities", M.Commodity);
await copy("rep_assignments", M.RepAssignment);
await copy("station_requests", M.StationRequest);
await copy("rep_commodities", M.RepCommodity, (r) => r, { orderBy: "rep_id, commodity_id" });
await copy("rate_submissions", M.RateSubmission);
await copy("rates", M.Rate);
await copy("mandi_closed_days", M.MandiClosedDay, (r) => r, { orderBy: "date" });
await copy("rep_videos", M.RepVideo);
await copy("rep_day_notes", M.RepDayNote, (r) => r, { orderBy: "date" });
await copy("rep_payouts", M.RepPayout);
await copy("favorites", M.Favorite, (r) => r, { orderBy: "created_at" });
await copy("product_trials", M.ProductTrial, (r) => r, { orderBy: "starts_at" });
await copy("feedback", M.Feedback);
await copy("reel_likes", M.ReelLike, (r) => r, { orderBy: "video_id, user_id" });
await copy("reel_saves", M.ReelSave, (r) => r, { orderBy: "created_at" });
await copy("reel_comments", M.ReelComment);
await copy("account_exits", M.AccountExit);
await copy("subscriptions", M.Subscription);
// payments with their payment_items inside
{
  const items = (await tableExists("payment_items")) ? await q("SELECT * FROM payment_items ORDER BY payment_id, commodity_id") : [];
  const byPayment = new Map();
  for (const { payment_id, ...it } of items) byPayment.set(payment_id, [...(byPayment.get(payment_id) ?? []), it]);
  await copy("payments", M.Payment, (r) => ({ ...withId(r), items: byPayment.get(r.id) ?? [] }));
  const nested = (await M.Payment.aggregate([{ $project: { n: { $size: "$items" } } }, { $group: { _id: null, n: { $sum: "$n" } } }]))[0]?.n ?? 0;
  report.push({ table: "payment_items", rows: items.length, docs: nested, note: "inside payments.items" });
}
await copy("notifications", M.Notification);
await copy("admin_credentials", M.AdminCredential, (r) => r, { orderBy: "user_id" });
await copy("updates", M.Update);
await copy("app_settings", M.AppSetting, (r) => r, { orderBy: "key" });
await copy("admin_log", M.AdminLog);
await copy("by_products", M.ByProduct);
await copy("catalog_entries", M.CatalogEntry);
await copy("catalog_aliases", M.CatalogAlias, (r) => r, { orderBy: "catalog_id" });
await copy("by_product_attribute_stats", M.ByProductAttributeStat, (r) => r, { orderBy: "ctid" }); // as built (the API lists them in this order)

if (!skipPrices && (await tableExists("price_records"))) {
  // 400k rows: read in pages by id and written without Mongoose's per-document overhead
  const total = Number((await q("SELECT count(*) n FROM price_records"))[0].n);
  const GENERATED = ["price_valid", "arrival_reported", "arrival_weight_known", "arrival_weight_kg"];
  let after = 0, done = 0;
  for (;;) {
    const rows = await q("SELECT * FROM price_records WHERE id > $1 ORDER BY id LIMIT 10000", after);
    if (!rows.length) break;
    const docs = rows.map((r) => {
      const d = { ...r };
      for (const k of GENERATED) delete d[k];
      if (d.rate_id == null) delete d.rate_id;
      return marketRecord(withId(d));
    });
    await M.PriceRecord.collection.insertMany(docs, { ordered: false });
    done += rows.length;
    after = rows[rows.length - 1].id;
    process.stdout.write(`\rprice_records: ${done} / ${total}`);
  }
  if (total) console.log();
  report.push({ table: "price_records", rows: total, docs: await M.PriceRecord.countDocuments({}) });
}

// Leftovers of the old triggers, which did not undo everything when a rate was taken down (events.js now does):
// a "New rate" update still showing for a rate that is gone or unpublished, and a by-product's record_count
// still counting the removed record. record_count is the number of its price records (true for every by-product
// of a fresh import), so it is counted again. Each repair is printed.
const repairs = [];
{
  const live = new Set((await M.Rate.find({ published: true }, { _id: 1 }).lean()).map((r) => r._id));
  for (const u of await M.Update.find({ kind: "rate", hidden: { $ne: true } }, { _id: 1, title: 1, data: 1 }).lean()) {
    const rid = u.data?.rate_id;
    if (rid != null && !live.has(Number(rid))) {
      await M.Update.updateOne({ _id: u._id }, { $set: { hidden: true } });
      repairs.push(`update ${u._id} "${u.title}" hidden (rate ${rid} is no longer published)`);
    }
  }
  if (!skipPrices) {
    const counts = new Map((await M.PriceRecord.aggregate([{ $group: { _id: { p: "$product", b: "$by_product" }, n: { $sum: 1 } } }])).map((x) => [`${x._id.p}\u0000${x._id.b}`, x.n]));
    for (const b of await M.ByProduct.find({}, { product: 1, matched_by_product: 1, record_count: 1 }).lean()) {
      const n = counts.get(`${b.product}\u0000${b.matched_by_product}`) ?? 0;
      if (n !== b.record_count) {
        await M.ByProduct.updateOne({ _id: b._id }, { $set: { record_count: n } });
        repairs.push(`by-product ${b._id} (${b.product} / ${b.matched_by_product}) record_count ${b.record_count} → ${n}`);
      }
    }
  }
}

// the next new document of each kind gets an id after the copied ones
for (const m of Object.values(M)) if (m.schema.path("_id")?.instance === "Number") await bumpCounter(m.collection.name, m);
await init(); // default settings that were missing, nothing else (the database is no longer empty)

await db.end();
console.table(report);
if (repairs.length) console.log(`repaired:\n  ${repairs.join("\n  ")}`);
const bad = report.filter((x) => x.note !== "no table" && x.rows !== x.docs);
await close();
if (bad.length) {
  console.error(`counts differ for: ${bad.map((x) => x.table).join(", ")}`);
  process.exit(1);
}
console.log("Postgres → MongoDB: every table copied and counted.");
