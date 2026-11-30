import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

// The price history lives in one of two places:
// - Postgres (Supabase), when DATABASE_URL or POSTGRES_URL is set: the same database as accounts and
//   rep work (../backend), filled by ../backend/scripts/import-market.js. Rates the admin approves
//   from rep reports are rows here too, so they show in every view at once.
// - the bundled SQLite file otherwise (db/zarai_mandi.sqlite).
// The queries are written for Postgres; for SQLite the casts are stripped and $n becomes ?.

const __dirname = path.dirname(fileURLToPath(import.meta.url));
try { process.loadEnvFile(path.resolve(__dirname, "../.env")); } catch {}

const prefixed = Object.keys(process.env).find((k) => k.endsWith("_POSTGRES_URL"));
const PG_URL = process.env.DATABASE_URL || process.env.POSTGRES_URL || (prefixed && process.env[prefixed]) || "";
export const DB_KIND = PG_URL ? "postgres" : "sqlite";

function pgPool(url) {
  pg.types.setTypeParser(pg.types.builtins.INT8, Number);
  pg.types.setTypeParser(pg.types.builtins.NUMERIC, Number);
  pg.types.setTypeParser(pg.types.builtins.DATE, (v) => v); // "YYYY-MM-DD", as in SQLite
  const u = new URL(url);
  const local = ["localhost", "127.0.0.1", "::1"].includes(u.hostname);
  // Supabase/Neon need SSL; their chain isn't in Node's store, so encrypt without verifying.
  if (!local) for (const k of ["sslmode", "sslrootcert", "sslcert", "sslkey", "supa"]) u.searchParams.delete(k);
  const p = new pg.Pool({
    connectionString: u.toString(),
    ...(local ? {} : { ssl: { rejectUnauthorized: false } }),
    max: Number(process.env.DB_POOL || (process.env.VERCEL ? 3 : 10)),
  });
  return { query: (text, params = []) => p.query(text, params) };
}

function sqlitePool() {
  // SQLITE_PATH overrides the default (e.g. to try a freshly built database).
  const bundledPath = process.env.SQLITE_PATH
    ? path.resolve(process.env.SQLITE_PATH)
    : path.resolve(__dirname, "../db/zarai_mandi.sqlite");

  // On Vercel the function's files are read-only, and SQLite (WAL mode) needs to
  // write its side files, so the database is copied to /tmp once per cold start.
  function writablePath() {
    if (!process.env.VERCEL) return bundledPath;
    const tmp = "/tmp/zarai_mandi.sqlite";
    if (!fs.existsSync(tmp)) fs.copyFileSync(bundledPath, tmp);
    return tmp;
  }
  const dbPath = writablePath();
  const sqliteDb = new DatabaseSync(dbPath);

  sqliteDb.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA cache_size = -64000;");

  return {
    query: async (text, params = []) => {
      let sql = text;
      // Strip Postgres typecasts like ::numeric, ::text, etc.
      sql = sql.replace(/::[a-zA-Z_]+/g, "");

      const orderedParams = [];
      sql = sql.replace(/\$(\d+)/g, (_, idx) => {
        const paramIndex = parseInt(idx, 10) - 1;
        orderedParams.push(params[paramIndex]);
        return "?";
      });

      const finalParams = orderedParams.length > 0 ? orderedParams : params;
      const stmt = sqliteDb.prepare(sql);
      const rows = stmt.all(...finalParams);
      return { rows };
    }
  };
}

export const pool = PG_URL ? pgPool(PG_URL) : sqlitePool();
