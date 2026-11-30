// Vercel serverless entry: every request (vercel.json rewrites) goes to the Express app.
// The schema is applied once per cold start; it only creates what is missing.
import app from "../src/app.js";
import { init } from "../src/db.js";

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
    return res.status(503).json({ error: "database not reachable" });
  }
  return app(req, res);
}
