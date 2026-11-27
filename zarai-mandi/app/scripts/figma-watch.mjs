// Keeps a prototype's Figma export in step with the code. Leave it running:
//   node scripts/figma-watch.mjs p4 [--test]
// • a change under src/_protos (or the exporter) → re-export the screens (4 at a time) and stamp a new version
// • a change to public/_figma/links.json        → just stamp a new version (links only)
// • after each export: tap audit; with --test also the live-app flow tests
// The Rep builder plugin with "Live sync" on sees the new version and rebuilds the row by itself.
import { watch, writeFileSync, readFileSync, existsSync } from "node:fs";
import { spawn } from "node:child_process";

const proto = process.argv[2] ?? "p4";
const withTests = process.argv.includes("--test");
const APP = new URL("../", import.meta.url);
const VERSION = new URL(`../public/_figma/${proto}/version.json`, import.meta.url);
const stamp = (why) => {
  const prev = existsSync(VERSION) ? JSON.parse(readFileSync(VERSION, "utf8")) : {};
  writeFileSync(VERSION, JSON.stringify({ ...prev, version: Date.now(), why }));
};
const time = () => new Date().toLocaleTimeString();
const run = (args) => new Promise((resolve) => {
  const p = spawn(process.execPath, args, { cwd: APP, stdio: ["ignore", "pipe", "pipe"] });
  let out = "";
  p.stdout.on("data", (d) => (out += d));
  p.stderr.on("data", (d) => (out += d));
  p.on("close", (code) => resolve({ code, out }));
});

let busy = false, again = null, timer = null;
async function cycle(kind) {
  if (busy) { again = again === "export" ? "export" : kind; return; }
  busy = true;
  try {
    if (kind === "export") {
      console.log(`[${time()}] change seen → exporting ${proto}…`);
      const t0 = Date.now();
      const r = await run(["scripts/figma-dump.mjs", "--proto", proto]);
      const ok = (r.out.match(/✓/g) || []).length, bad = (r.out.match(/✗/g) || []).length;
      console.log(`[${time()}] exported ${ok} screens${bad ? `, ${bad} failed` : ""} in ${Math.round((Date.now() - t0) / 1000)}s`);
    } else {
      stamp("links");
      console.log(`[${time()}] links changed → new version stamped`);
    }
    const audit = await run(["scripts/proto-links.mjs", proto]);
    console.log(`[${time()}] taps: ${audit.out.trim().split("\n").pop()}`);
    if (withTests) {
      const flow = await run(["scripts/proto-flow.mjs", proto]);
      console.log(`[${time()}] flows: ${flow.out.trim().split("\n").filter((l) => /steps passed/.test(l)).pop() ?? "did not run"}`);
      for (const l of flow.out.split("\n").filter((l) => l.includes("✗"))) console.log("   " + l.trim());
    }
    console.log(`[${time()}] ready — Rep builder (Live sync on) will rebuild "${proto}"\n`);
  } finally {
    busy = false;
    if (again) { const k = again; again = null; cycle(k); }
  }
}
const soon = (kind) => { clearTimeout(timer); timer = setTimeout(() => cycle(kind), 2500); };

watch(new URL("../src/_protos/", import.meta.url), { recursive: true }, (_, f) => f && soon("export"));
watch(new URL("../src/_figmaDump.ts", import.meta.url), () => soon("export"));
watch(new URL("../public/_figma/links.json", import.meta.url), () => soon("links"));
console.log(`[${time()}] watching ${proto}: src/_protos, the exporter and links.json${withTests ? " (with flow tests)" : ""}. Ctrl+C to stop.\n`);
