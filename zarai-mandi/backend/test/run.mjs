import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
try { process.loadEnvFile(join(root, ".env")); } catch {}
if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is not set: copy .env.example to .env and fill it in");
  process.exit(1);
}

const testUrl = new URL(process.env.DATABASE_URL);
const testDb = `zm_test_${Date.now()}`;
testUrl.pathname = `/${testDb}`;
const adminUrl = new URL(process.env.DATABASE_URL);
adminUrl.pathname = "/postgres";

const dir = mkdtempSync(join(tmpdir(), "zm-test-"));
const env = { ...process.env, DATABASE_URL: testUrl.toString(), UPLOADS_DIR: join(dir, "uploads"), PORT: "8091", NODE_ENV: "test" };

const seed = spawnSync(process.execPath, ["scripts/seed.js"], { cwd: root, env, stdio: "inherit" });
let code = seed.status ?? 1;
const server = code ? null : spawn(process.execPath, ["src/server.js"], { cwd: root, env, stdio: ["ignore", "ignore", "inherit"] });
try {
  if (server) {
    for (let i = 0; i < 50; i++) {
      try { await fetch("http://localhost:8091/health"); break; } catch { await new Promise((r) => setTimeout(r, 200)); }
    }
    code = spawnSync(process.execPath, ["test/smoke.mjs"], { cwd: root, env, stdio: "inherit" }).status ?? 1;
  }
} finally {
  server?.kill();
  await new Promise((r) => setTimeout(r, 300));
  const admin = new pg.Client({ connectionString: adminUrl.toString() });
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS "${testDb}" WITH (FORCE)`);
  await admin.end();
  try { rmSync(dir, { recursive: true, force: true }); } catch {}
}
process.exit(code);
