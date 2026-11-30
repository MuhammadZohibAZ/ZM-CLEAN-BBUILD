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

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is not set: copy .env.example to .env and fill it in");
  process.exit(1);
}

export const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: Number(process.env.DB_POOL || (process.env.VERCEL ? 3 : 10)) });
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

export const init = () => pool.query(fs.readFileSync(path.resolve(dir, "../db/schema.sql"), "utf8"));

export async function ensureDatabase(url = process.env.DATABASE_URL) {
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
