// Real-tap sweep of the live prototype: on every screen, for every visible button, (1) checks what is really
// under its centre (is something covering it?) and (2) sends a real mouse tap there and records what happened:
// navigated, changed on the screen (switch/tick/choice), or nothing.
// Usage: node scripts/proto-tapsweep.mjs p4
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const proto = process.argv[2] ?? "p4";
const PORT = 9337;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const chrome = spawn("C:/Program Files/Google/Chrome/Application/chrome.exe", ["--headless=new", "--disable-gpu", "--hide-scrollbars", `--remote-debugging-port=${PORT}`, "--window-size=420,840", `--user-data-dir=${mkdtempSync(join(tmpdir(), "sweep-"))}`, "about:blank"], { stdio: "ignore" });
for (let i = 0, ok = false; i < 50 && !ok; i++) { await sleep(200); ok = await fetch(`http://127.0.0.1:${PORT}/json/version`).then((r) => r.ok).catch(() => false); }
const t = await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: "PUT" }).then((r) => r.json());
const ws = new WebSocket(t.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener("open", r, { once: true }));
let id = 0;
const pending = new Map();
ws.addEventListener("message", (e) => { const m = JSON.parse(e.data); if (pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
const send = (method, params = {}) => new Promise((r) => { const n = ++id; pending.set(n, r); ws.send(JSON.stringify({ id: n, method, params })); });
const ev = async (expr) => (await send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true })).result?.result?.value;
await send("Emulation.setDeviceMetricsOverride", { width: 420, height: 840, deviceScaleFactor: 1, mobile: true });

const open = async (screen) => {
  await send("Page.navigate", { url: `http://localhost:8445/_rep-preview.html?app=${proto}&start=${screen}` });
  for (let i = 0; i < 60 && (await ev("window.__liveHere")) !== screen; i++) await sleep(200);
  await sleep(700);
};
// every visible button: name, centre, and whether the centre really hits it
const LIST = `(() => {
  const name = (el) => el.getAttribute("aria-label") || ("button · " + (el.innerText || "").trim().split("\\n")[0].slice(0, 32));
  return [...document.querySelectorAll("[data-app] button")].filter((b) => !b.closest("[data-nolinks]")).map((b, i) => {
    const r = b.getBoundingClientRect();
    const app = document.querySelector("[data-app]").getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    const vis = r.width > 4 && r.height > 4 && x > app.left && x < app.right && y > app.top && y < app.bottom;
    const hit = vis ? document.elementFromPoint(x, y) : null;
    return { i, name: name(b), x, y, vis, covered: vis && !(hit && b.contains(hit)), by: hit && !b.contains(hit) ? (hit.tagName + "." + (hit.getAttribute("data-body") !== null ? "body" : (hit.className || "")).toString().slice(0, 30)) : "", local: b.hasAttribute("data-local") };
  });
})()`;

import { readFileSync } from "node:fs";
const screens = JSON.parse(readFileSync(new URL(`../public/_figma/${proto}/index.json`, import.meta.url), "utf8")).filter((x) => !x.sheet && x.group !== "full").map((x) => x.key);
let total = 0, nav = 0, local = 0, none = 0, covered = 0, offscreen = 0;
const problems = [];
try {
  for (const s of screens) {
    await open(s);
    const buttons = await ev(LIST);
    const line = [];
    for (const b of buttons) {
      total++;
      if (!b.vis) { offscreen++; continue; } // below the fold (reachable by scrolling)
      if (b.covered) { covered++; problems.push(`${s}: "${b.name}" is covered by ${b.by}`); line.push(`⛔${b.name}`); continue; }
      await open(s);
      const before = await ev(`document.querySelector("[data-app]").innerHTML.length + ":" + window.__liveHere`);
      await send("Input.dispatchMouseEvent", { type: "mousePressed", x: b.x, y: b.y, button: "left", clickCount: 1 });
      await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: b.x, y: b.y, button: "left", clickCount: 1 });
      await sleep(550);
      const here = await ev("window.__liveHere");
      const after = await ev(`document.querySelector("[data-app]").innerHTML.length + ":" + window.__liveHere`);
      if (here !== s) { nav++; line.push(`✓${b.name}→${here}`); }
      else if (after !== before) { local++; line.push(`◐${b.name}`); }
      else { none++; problems.push(`${s}: "${b.name}" does nothing`); line.push(`✗${b.name}`); }
    }
    console.log(`■ ${s}: ${line.join("  ") || "(no visible buttons)"}`);
  }
} finally {
  ws.close();
  chrome.kill();
}
console.log(`\n${total} buttons · ${nav} navigate · ${local} change on screen · ${none} do nothing · ${covered} covered · ${offscreen} below the fold`);
if (problems.length) console.log("\nProblems:\n  " + problems.join("\n  "));
