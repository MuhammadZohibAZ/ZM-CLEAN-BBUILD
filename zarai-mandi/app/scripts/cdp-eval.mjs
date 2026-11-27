// Opens a URL in headless Chrome and prints the result of a JS expression (via the DevTools protocol).
// Usage: node scripts/cdp-eval.mjs "<url>" "<expression>" [waitMs]
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const [url, expr, wait = "6000"] = process.argv.slice(2);
const port = 9300 + Math.floor(Math.random() * 500);
const profile = mkdtempSync(join(tmpdir(), "cdp-"));
// the throwaway Chrome profile is deleted (once Chrome has let go of it), so runs do not fill the disk
const dropProfile = async (dir) => { for (let i = 0; i < 10; i++) { try { rmSync(dir, { recursive: true, force: true }); return; } catch { await new Promise((r) => setTimeout(r, 300)); } } };
const chrome = spawn("C:/Program Files/Google/Chrome/Application/chrome.exe", ["--headless=new", "--disable-gpu", `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, "--window-size=500,900", url], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let target;
for (let i = 0; i < 40 && !target; i++) { await sleep(250); try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === "page"); } catch {} }
await sleep(Number(wait));
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener("open", r));
ws.send(JSON.stringify({ id: 1, method: "Runtime.evaluate", params: { expression: expr, returnByValue: true, awaitPromise: true } }));
const msg = await new Promise((r) => ws.addEventListener("message", (e) => { const m = JSON.parse(e.data); if (m.id === 1) r(m); }));
console.log(JSON.stringify(msg.result?.result?.value ?? msg.result, null, 1));
if (process.env.SHOT) { ws.send(JSON.stringify({ id: 2, method: "Page.captureScreenshot", params: { format: "png" } })); const m2 = await new Promise((r) => ws.addEventListener("message", (e) => { const m = JSON.parse(e.data); if (m.id === 2) r(m); })); (await import("node:fs")).writeFileSync(process.env.SHOT, Buffer.from(m2.result.data, "base64")); }
ws.close(); chrome.kill();
await dropProfile(profile);
process.exit(0);
