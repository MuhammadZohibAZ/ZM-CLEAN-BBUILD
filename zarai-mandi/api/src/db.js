// The price history lives in MongoDB — the same database as accounts and rep work (../backend), filled
// from the spreadsheets by ../backend/scripts/import-market.js. Rates the admin approves from rep reports
// are documents there too (source "rep"), so they show in every view at once.
//
// MONGODB_URI (or MONGODB_URL / MONGO_URL, or DATABASE_URL when it is a mongodb:// URL); the database name
// comes from the URL path, or MONGODB_DB, or "zarai_mandi".
import mongoose from "mongoose";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
try { process.loadEnvFile(path.resolve(__dirname, "../.env")); } catch {}

const isMongo = (v) => /^mongodb(\+srv)?:\/\//.test(v ?? "");
const SOURCE = ["MONGODB_URI", "MONGODB_URL", "MONGO_URL", "DATABASE_URL"].find((k) => isMongo(process.env[k]));
export const DB_URL = SOURCE ? process.env[SOURCE] : null;
export const DB_KIND = "mongodb";

let connecting = null;
export function connect() {
  if (!DB_URL) return Promise.reject(new Error("MONGODB_URI is not set: copy .env.example to .env and fill it in"));
  if (mongoose.connection.readyState === 1) return Promise.resolve(mongoose.connection.db);
  connecting ??= mongoose
    .connect(DB_URL, {
      dbName: process.env.MONGODB_DB || decodeURIComponent(DB_URL.match(/^mongodb(?:\+srv)?:\/\/[^/]+\/([^?]*)/)?.[1] || "") || "zarai_mandi",
      maxPoolSize: Number(process.env.DB_POOL || (process.env.VERCEL ? 10 : 30)),
      serverSelectionTimeoutMS: 10_000,
      autoIndex: false,
    })
    .then(() => mongoose.connection.db)
    .catch((e) => {
      connecting = null;
      throw e;
    });
  return connecting;
}

/** a collection of the ZM Database (connecting first if needed) */
export async function collection(name) {
  return (await connect()).collection(name);
}
export const priceRecords = () => collection("price_records");
export const byProducts = () => collection("by_products");
export const attributeStats = () => collection("by_product_attribute_stats");

export async function close() {
  connecting = null;
  await mongoose.disconnect();
}
