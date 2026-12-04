import { Router, raw } from "express";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { M, insert } from "../db.js";
import { auth, fail, h, id, optionalAuth } from "../http.js";

const ROOT = process.env.UPLOADS_DIR || (process.env.VERCEL ? "/tmp/zm-uploads" : null) || path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../uploads");
const LIMITS = { cnic: 8, avatar: 4, image: 8, video: 80 };
const TYPES = { cnic: /^image\//, avatar: /^image\//, image: /^image\//, video: /^video\// };
const EXT = { "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "image/heic": ".heic", "video/mp4": ".mp4", "video/quicktime": ".mov", "video/webm": ".webm" };

const r = Router();

r.post("/", auth(), raw({ type: () => true, limit: "80mb" }), h(async (req, res) => {
  const kind = String(req.query.kind || "");
  if (!LIMITS[kind]) fail(400, "kind must be cnic, video, avatar or image");
  const mime = String(req.headers["content-type"] || "").split(";")[0];
  if (!TYPES[kind].test(mime)) fail(415, `${kind} must be ${kind === "video" ? "a video" : "an image"}`);
  if (!req.body?.length) fail(400, "empty file");
  if (req.body.length > LIMITS[kind] * 1024 * 1024) fail(413, `max ${LIMITS[kind]} MB`);

  const rel = path.join(new Date().toISOString().slice(0, 7), crypto.randomBytes(12).toString("hex") + (EXT[mime] ?? ""));
  fs.mkdirSync(path.dirname(path.join(ROOT, rel)), { recursive: true });
  fs.writeFileSync(path.join(ROOT, rel), req.body);
  const file = await insert(M.File, { owner_id: req.user.id, kind, mime, size: req.body.length, path: rel, is_public: kind !== "cnic" });
  res.status(201).json({ id: file._id, url: `/files/${file._id}` });
}));

r.get("/:id", optionalAuth, h(async (req, res) => {
  const f = await M.File.findById(id(req.params.id)).lean();
  if (!f || (!f.is_public && f.owner_id !== req.user?.id && req.user?.role !== "admin")) return res.status(404).json({ error: "not found" });
  res.type(f.mime);
  if (!f.is_public) res.set("Cache-Control", "private, no-store");
  res.sendFile(path.join(ROOT, f.path));
}));

export default r;
