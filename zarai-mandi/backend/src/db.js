// The connection to the ZM Database (MongoDB), shared by the local server, the Vercel function,
// the scripts and the tests.
//
// MONGODB_URI (or MONGODB_URL / MONGO_URL, or DATABASE_URL when it is a mongodb:// URL) points at the
// database; the database name comes from the URL path, or MONGODB_DB, or "zarai_mandi".
import mongoose from "mongoose";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { M, DEFAULT_SETTINGS } from "./models.js";

const dir = path.dirname(fileURLToPath(import.meta.url));
try { process.loadEnvFile(path.resolve(dir, "../.env")); } catch {}

mongoose.set("transactionAsyncLocalStorage", true); // every query inside tx() joins its transaction
mongoose.set("runValidators", true); // updates are checked against the schema too (enums, formats)
mongoose.set("strictQuery", true);

const isMongo = (v) => /^mongodb(\+srv)?:\/\//.test(v ?? "");
const SOURCES = ["MONGODB_URI", "MONGODB_URL", "MONGO_URL", "DATABASE_URL"];
/** which variable the URL came from (name only), for error messages */
export const DB_SOURCE = SOURCES.find((k) => isMongo(process.env[k])) ?? null;
export const DB_URL = DB_SOURCE ? process.env[DB_SOURCE] : null;
if (!DB_URL) {
  console.error("MONGODB_URI is not set: copy .env.example to .env and fill it in");
  if (!process.env.VERCEL && !process.env.ZM_NO_EXIT) process.exit(1);
}

export { M };
export const conn = mongoose.connection;

let connecting = null;
/** Connects once per process (a Vercel instance reuses it between requests). */
export function connect(url = DB_URL) {
  if (mongoose.connection.readyState === 1) return Promise.resolve(mongoose.connection);
  connecting ??= mongoose
    .connect(url, {
      dbName: process.env.MONGODB_DB || decodeURIComponent(url.match(/^mongodb(?:\+srv)?:\/\/[^/]+\/([^?]*)/)?.[1] || "") || "zarai_mandi",
      maxPoolSize: Number(process.env.DB_POOL || (process.env.VERCEL ? 5 : 20)),
      serverSelectionTimeoutMS: 10_000,
      autoIndex: false, // init() builds them once instead of on every cold start
    })
    .then(() => mongoose.connection)
    .catch((e) => {
      connecting = null;
      throw e;
    });
  return connecting;
}

export async function close() {
  connecting = null;
  await mongoose.disconnect();
}

/** The next integer id for a collection. Taken outside any transaction, so ids never clash (gaps are fine). */
export async function nextId(name, n = 1) {
  const c = await M.Counter.findOneAndUpdate({ _id: name }, { $inc: { seq: n } }, { upsert: true, returnDocument: "after", session: null }).lean();
  return c.seq - n + 1;
}
/** Make sure the counter is past every id already in the collection (after an import). */
export async function bumpCounter(name, model) {
  const top = await model.findOne({}, { _id: 1 }).sort({ _id: -1 }).lean();
  if (top?._id) await M.Counter.updateOne({ _id: name }, { $max: { seq: top._id } }, { upsert: true });
}
/** Insert one document, giving it the next integer id when the collection uses them. */
export async function insert(model, doc) {
  const d = model.schema.path("_id")?.instance === "Number" && doc._id == null ? { _id: await nextId(model.collection.name), ...doc } : doc;
  const [created] = await model.create([d]);
  return created.toObject();
}

// Transactions need a replica set (Atlas always is one). A single local mongod is not: there tx() runs
// the work without one, and says so once.
let txSupported = true;
const inTx = () => mongoose.transactionAsyncLocalStorage?.getStore()?.session != null;
export async function tx(fn) {
  if (inTx() || !txSupported) return fn();
  try {
    return await mongoose.connection.transaction(fn);
  } catch (e) {
    if (e?.code === 20 || /replica set|Transaction numbers/i.test(e?.message ?? "")) {
      txSupported = false;
      console.warn("MongoDB is not a replica set: writes run without transactions");
      return fn();
    }
    throw e;
  }
}

/** A document as the API shows it: integer `_id` → `id`; ObjectIds are internal and left out. */
export function out(doc) {
  if (!doc) return doc ?? null;
  const { _id, ...rest } = doc.toObject ? doc.toObject() : doc;
  return typeof _id === "number" ? { id: _id, ...rest } : rest;
}
export const outAll = (docs) => docs.map(out);

/** {id → doc} for the given ids, for the joins the apps' lists need. */
export async function byId(model, ids, projection) {
  const list = [...new Set(ids.filter((x) => x != null))];
  if (!list.length) return new Map();
  const docs = await model.find({ _id: { $in: list } }, projection).lean();
  return new Map(docs.map((d) => [d._id, d]));
}

let ready = null;
/** Connect, build the indexes, add missing settings and fill an empty database with commodities and mandis. */
export function init() {
  ready ??= (async () => {
    await connect();
    await Promise.all(Object.values(M).map((m) => m.createIndexes()));
    for (const [key, value] of Object.entries(DEFAULT_SETTINGS))
      await M.AppSetting.updateOne({ key }, { $setOnInsert: { key, value, updated_at: new Date() } }, { upsert: true });
    await seedIfEmpty();
  })().catch((e) => {
    ready = null;
    throw e;
  });
  return ready;
}

/** A new database gets the commodities and mandis from db/seed-data.json (scripts/export-seed.js). */
async function seedIfEmpty() {
  if (await M.Commodity.exists({})) return;
  const { commodities, locations } = JSON.parse(fs.readFileSync(new URL("../db/seed-data.json", import.meta.url), "utf8"));
  const seen = new Set();
  const cs = commodities.filter((c) => !seen.has(c.name) && seen.add(c.name));
  let id = await nextId("commodities", cs.length);
  await M.Commodity.insertMany(cs.map((c) => ({ _id: id++, key: c.key ?? null, name: c.name, category: c.category, icon: c.icon ?? null })), { ordered: false }).catch(ignoreDuplicates);
  const places = new Set();
  const ls = locations.filter((l) => {
    const k = `${l.name}|${l.district ?? ""}`;
    return !places.has(k) && places.add(k);
  });
  id = await nextId("locations", ls.length);
  await M.Location.insertMany(ls.map((l) => ({ _id: id++, name: l.name, district: l.district ?? null, province: l.province ?? null, kind: "mandi" })));
  console.log(`seeded ${cs.length} commodities and ${ls.length} mandis`);
}

/** insertMany({ordered:false}) after another instance seeded at the same moment: duplicates are fine. */
export function ignoreDuplicates(e) {
  if (e?.code === 11000 || e?.writeErrors?.every?.((w) => w.code === 11000)) return;
  throw e;
}
