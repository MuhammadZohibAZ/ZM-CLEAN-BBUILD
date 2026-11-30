import pg from "pg";
import fs from "node:fs";
import path from "node:path";
import { AsyncLocalStorage } from "node:async_hooks";
import { fileURLToPath } from "node:url";

const dir = path.dirname(fileURLToPath(import.meta.url));
try { process.loadEnvFile(path.resolve(dir, "../.env")); } catch {}

pg.types.setTypeParser(pg.types.builtins.INT8, Number);
pg.types.setTypeParser(pg.types.builtins.NUMERIC, Number);
pg.types.setTypeParser(pg.types.builtins.DATE, (v) => v);
pg.types.setTypeParser(pg.types.builtins.TIMESTAMPTZ, (v) => new Date(v).toISOString());

// DATABASE_URL, or the variables a Vercel storage integration adds (Supabase / Neon: POSTGRES_URL, or with a prefix)
const prefixed = Object.keys(process.env).find((k) => k.endsWith("_POSTGRES_URL"));
export const DB_URL = process.env.DATABASE_URL || process.env.POSTGRES_URL || (prefixed && process.env[prefixed]) || process.env.POSTGRES_URL_NON_POOLING;
/** which variable the URL came from (name only), for error messages */
export const DB_SOURCE = process.env.DATABASE_URL ? "DATABASE_URL" : process.env.POSTGRES_URL ? "POSTGRES_URL" : prefixed && process.env[prefixed] ? prefixed : process.env.POSTGRES_URL_NON_POOLING ? "POSTGRES_URL_NON_POOLING" : null;
if (!DB_URL) {
  console.error("DATABASE_URL is not set: copy .env.example to .env and fill it in");
  if (!process.env.VERCEL) process.exit(1);
}

// Hosted Postgres (Supabase, Neon) needs SSL; Supabase's certificate chain isn't in Node's store, so
// encrypt without verifying it. The URL's own ssl options are dropped so they don't override this.
function poolConfig(url) {
  if (!url) return {};
  const u = new URL(url);
  const local = ["localhost", "127.0.0.1", "::1"].includes(u.hostname);
  if (local) return { connectionString: url };
  for (const k of ["sslmode", "sslrootcert", "sslcert", "sslkey", "supa"]) u.searchParams.delete(k);
  return { connectionString: u.toString(), ssl: { rejectUnauthorized: false } };
}

export const pool = new pg.Pool({ ...poolConfig(DB_URL), max: Number(process.env.DB_POOL || (process.env.VERCEL ? 3 : 10)) });
const current = new AsyncLocalStorage();
const q = (sql, p) => (current.getStore() ?? pool).query(sql, p);

export const all = async (sql, ...p) => (await q(sql, p)).rows;
export const one = async (sql, ...p) => (await q(sql, p)).rows[0];
export const run = async (sql, ...p) => {
  const r = await q(sql, p);
  return { changes: r.rowCount, id: r.rows[0]?.id };
};

export async function tx(fn) {
  if (current.getStore()) return fn();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await current.run(client, fn);
    await client.query("COMMIT");
    return result;
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

export async function init() {
  await pool.query(fs.readFileSync(new URL("../db/schema.sql", import.meta.url), "utf8"));
  await pool.query(fs.readFileSync(new URL("../db/market.sql", import.meta.url), "utf8"));
  await pool.query(fs.readFileSync(new URL("../db/admin.sql", import.meta.url), "utf8"));
  await seedIfEmpty();
}

/** A new database gets the commodities and mandis from db/seed-data.json (scripts/export-seed.js). */
async function seedIfEmpty() {
  if ((await pool.query("SELECT 1 FROM commodities LIMIT 1")).rowCount) return;
  const { commodities, locations } = JSON.parse(fs.readFileSync(new URL("../db/seed-data.json", import.meta.url), "utf8"));
  await tx(async () => {
    for (const c of commodities)
      await q("INSERT INTO commodities (key,name,category,icon) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING", [c.key ?? null, c.name, c.category, c.icon ?? null]);
    for (const l of locations)
      await q(`INSERT INTO locations (name,district,province,kind) SELECT $1::text,$2::text,$3::text,'mandi'
               WHERE NOT EXISTS (SELECT 1 FROM locations WHERE name=$1 AND COALESCE(district,'')=COALESCE($2,''))`, [l.name, l.district ?? null, l.province ?? null]);
  });
  console.log(`seeded ${commodities.length} commodities and ${locations.length} mandis`);
}

export async function ensureDatabase(url = DB_URL) {
  const u = new URL(url);
  const name = decodeURIComponent(u.pathname.slice(1));
  u.pathname = "/postgres";
  const admin = new pg.Client({ connectionString: u.toString() });
  await admin.connect();
  try {
    const exists = await admin.query("SELECT 1 FROM pg_database WHERE datname=$1", [name]);
    if (!exists.rowCount) await admin.query(`CREATE DATABASE "${name.replace(/"/g, '""')}"`);
  } finally {
    await admin.end();
  }
}
