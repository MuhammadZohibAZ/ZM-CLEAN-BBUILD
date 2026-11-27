// Dead taps: opens every P4 screen in the live app and lists buttons/links that would do nothing when tapped
// (no screen, no on-screen action). Needs the dev server on :8445.   Usage: node scripts/dead-taps.mjs
import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";

const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const index = JSON.parse(readFileSync(new URL("../public/_figma/p4/index.json", import.meta.url), "utf8"));
const keys = [...new Set(index.map((s) => s.key).filter((k) => !/^(brand|standee|mockup.*|values-.*)$/.test(k) && !/-full$/.test(k)).map((k) => k.replace(/^cards-/, "form-")))];
const run = (key) => new Promise((res) => execFile(CHROME, ["--headless=new", "--disable-gpu", "--window-size=540,1170", "--virtual-time-budget=6000", "--dump-dom",
  `http://localhost:8445/rep.html?start=${key}&nosplash=1&deadtaps=1`], { maxBuffer: 64 << 20, timeout: 60000 }, (e, out) => {
  const m = (out || "").match(/data-dead="([^"]*)"/);
  try { res(m ? JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&#39;/g, "'")) : ["(no result)"]); } catch { res(["(unreadable)"]); }
}));
const found = new Map();
const queue = [...keys];
await Promise.all(Array.from({ length: 3 }, async () => { while (queue.length) { const k = queue.shift(); const d = await run(k); if (d.length) found.set(k, d); } }));
// the same dead button on many forms is one finding
const byLabel = new Map();
for (const [k, list] of found) for (const l of list) { if (!byLabel.has(l)) byLabel.set(l, []); byLabel.get(l).push(k); }
for (const [l, ks] of [...byLabel].sort((a, b) => b[1].length - a[1].length)) console.log(`${l}   ← ${ks.slice(0, 4).join(", ")}${ks.length > 4 ? ` +${ks.length - 4}` : ""}`);
console.log(`\n${keys.length} screens · ${byLabel.size} dead buttons`);
