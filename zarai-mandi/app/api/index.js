// The accounts / rep backend (../../backend) served from this app's own Vercel project at /api,
// on the Postgres database connected to the project (Supabase: POSTGRES_URL; or DATABASE_URL).
// The app calls it when VITE_BACKEND_URL=/api is set on the project. See ../../backend/README.md.
import app from "../../backend/src/app.js";
import { DB_SOURCE, init } from "../../backend/src/db.js";

/** The backend route for this request: /api/auth/otp → /auth/otp. vercel.json passes the original
 * path as ?__path= when it rewrites to this function; without it the path itself starts with /api. */
export function backendPath(url) {
  const u = new URL(url, "http://x");
  const rewritten = u.searchParams.get("__path");
  u.searchParams.delete("__path");
  const p = rewritten != null ? "/" + rewritten.replace(/^\/+/, "") : u.pathname.replace(/^\/api(?=\/|$)/, "");
  return (p === "/index" ? "/" : p || "/") + (u.search || "");
}

let ready;
export default async function handler(req, res) {
  ready ??= init().catch((e) => {
    ready = undefined; // try again on the next request
    throw e;
  });
  try {
    await ready;
  } catch (e) {
    console.error("database:", e.message);
    // no secrets: the variable's name and the error (passwords never appear in pg errors)
    const env = Object.keys(process.env).filter((k) => /POSTGRES|DATABASE|SUPABASE/.test(k)).sort();
    return res.status(503).json({ error: "database not reachable", source: DB_SOURCE, reason: e.code ? `${e.code}: ${e.message}` : e.message, env });
  }
  req.url = backendPath(req.url);
  return app(req, res);
}
