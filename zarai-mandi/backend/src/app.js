// The Express app, shared by the local server (src/server.js) and the Vercel function (api/index.js).
import express from "express";
import cors from "cors";
import { HttpError } from "./http.js";
import authRoutes from "./routes/auth.js";
import meRoutes from "./routes/me.js";
import fileRoutes from "./routes/files.js";
import catalogRoutes from "./routes/catalog.js";
import repRoutes from "./routes/rep.js";
import customerRoutes from "./routes/customer.js";
import adminRoutes from "./routes/admin.js";
import publicRoutes from "./routes/public.js";
import { runJobsOnce } from "./jobs.js";

const app = express();
app.disable("x-powered-by");
app.use(cors({ origin: process.env.CORS_ORIGIN?.split(",") ?? true }));
app.use("/files", fileRoutes);
app.use(express.json({ limit: "1mb" }));

app.get("/health", (_req, res) => res.json({ ok: true }));

// Vercel Cron calls this once a day (vercel.json); serverless functions can't keep a timer running.
app.get("/cron/jobs", async (req, res, next) => {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.authorization !== `Bearer ${secret}`) return res.status(401).json({ error: "unauthorized" });
  try {
    await runJobsOnce();
    res.json({ ok: true });
  } catch (e) {
    next(e);
  }
});

app.use("/auth", authRoutes);
app.use("/me", meRoutes);
app.use("/rep", repRoutes);
app.use("/admin", adminRoutes);
app.use("/", publicRoutes);
app.use("/", catalogRoutes);
app.use("/", customerRoutes);

// Mongoose: a value the schema refuses (enum, format, type) is bad input; a unique index clash is a conflict
const BAD_INPUT = new Set(["ValidationError", "CastError", "StrictModeError", "BSONError"]);
app.use((_req, res) => res.status(404).json({ error: "not found" }));
app.use((err, _req, res, _next) => {
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  if (err?.type === "entity.too.large") return res.status(413).json({ error: "too large" });
  if (err?.code === 11000) return res.status(409).json({ error: "already exists" });
  if (BAD_INPUT.has(err?.name)) return res.status(400).json({ error: "invalid value" });
  console.error(err);
  res.status(500).json({ error: "server error" });
});

export default app;
