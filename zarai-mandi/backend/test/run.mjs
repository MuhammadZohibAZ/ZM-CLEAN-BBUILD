// npm test: every route against a throwaway MongoDB replica set (in memory, so transactions run as on
// Atlas), seeded with the real catalogue and a slice of the price history. Nothing outside is touched.
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { MongoMemoryReplSet } from "mongodb-memory-server";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const rs = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: "wiredTiger" } });
const dir = mkdtempSync(join(tmpdir(), "zm-test-"));
const env = {
  ...process.env, MONGODB_URI: rs.getUri("zm_test"), DATABASE_URL: "", UPLOADS_DIR: join(dir, "uploads"), PORT: "8091", NODE_ENV: "test",
  ADMIN_EMAIL: "admin@test.pk", ADMIN_PASSWORD: "test-admin-password", DEMO_AUTO_APPROVE: "",
};
// async on purpose: the in-memory mongod writes its log to this process, which must keep reading it
const step = (file, ...args) => new Promise((done) =>
  spawn(process.execPath, [file, ...args], { cwd: root, env, stdio: "inherit" }).on("exit", (c) => done(c ?? 1)));

let code = (await step("scripts/seed.js")) || (await step("scripts/import-market.js", "--limit", "20000"));
const server = code ? null : spawn(process.execPath, ["src/server.js"], { cwd: root, env, stdio: ["ignore", "ignore", "inherit"] });
try {
  if (server) {
    for (let i = 0; i < 100; i++) {
      try { await fetch("http://localhost:8091/health"); break; } catch { await new Promise((r) => setTimeout(r, 200)); }
    }
    code = await step("test/smoke.mjs");
  }
} finally {
  server?.kill();
  await new Promise((r) => setTimeout(r, 300));
  await rs.stop();
  try { rmSync(dir, { recursive: true, force: true }); } catch {}
}
process.exit(code);
