// Urdu layout audit of P4 screens: opens each screen in English and in Urdu and lists the texts that
//  - wrap onto more lines in Urdu than in English (a one-line label that becomes two),
//  - overflow their own box (scrollWidth > clientWidth) or run off the 500px screen,
//  - are cut off with an ellipsis in Urdu only.
// Usage: node scripts/ur-audit.mjs key [key ...]   (env REP=503, FONT overrides the Urdu font, JSON=1 prints raw)
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const keys = process.argv.slice(2);
// DESK=1: a desktop window, where the app sits in a 400-wide phone frame (narrower than a 500px phone)
const VW = process.env.DESK ? 1280 : 500;
const font = process.env.FONT ?? "Noto Naskh Arabic";
// each run lets Chrome pick a free port (parallel runs must not share one browser)
const profile = mkdtempSync(join(tmpdir(), "uraudit-"));
// the throwaway Chrome profile is deleted (once Chrome has let go of it), so runs do not fill the disk
const dropProfile = async (dir) => { for (let i = 0; i < 10; i++) { try { rmSync(dir, { recursive: true, force: true }); return; } catch { await new Promise((r) => setTimeout(r, 300)); } } };
const chrome = spawn("C:/Program Files/Google/Chrome/Application/chrome.exe", ["--headless=new", "--disable-gpu", "--hide-scrollbars", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--window-size=500,900", "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let target, port;
for (let i = 0; i < 60 && !target; i++) { await sleep(250); try { port ??= readFileSync(join(profile, "DevToolsActivePort"), "utf8").split(/\s/)[0]; target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === "page"); } catch {} }
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener("open", r));
let id = 0;
const call = (method, params = {}) => new Promise((res) => { const my = ++id; const h = (e) => { const m = JSON.parse(e.data); if (m.id === my) { ws.removeEventListener("message", h); res(m.result); } }; ws.addEventListener("message", h); ws.send(JSON.stringify({ id: my, method, params })); });
await call("Page.enable");
await call("Emulation.setDeviceMetricsOverride", { width: VW, height: 900, deviceScaleFactor: 1, mobile: false });

// every element that holds text of its own: its DOM path, text, line count, overflow
const MEASURE = `(() => {
  const out = [];
  const W = innerWidth;
  const path = (el) => { const p = []; for (let e = el; e && e !== document.body; e = e.parentElement) p.unshift(Array.prototype.filter.call(e.parentElement?.children ?? [], (c) => !/^(STYLE|SCRIPT|LINK)$/.test(c.tagName)).indexOf(e)); return p.join("."); };
  for (const el of document.body.querySelectorAll("*")) {
    if (/^(STYLE|SCRIPT|svg|path)$/i.test(el.tagName)) continue;
    const own = Array.from(el.childNodes).filter((n) => n.nodeType === 3).map((n) => n.data).join("").trim();
    if (!own) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === "hidden" || cs.display === "none" || +cs.opacity === 0) continue;
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) continue;
    // lines: measure text height with a Range (works for inline elements too)
    const rg = document.createRange(); rg.selectNodeContents(el);
    const rects = Array.from(rg.getClientRects()).filter((x) => x.width > 1);
    // a new line starts when a box begins below the middle of the current line (mixed scripts sit a little apart)
    let lines = 0, mid = -1e9; for (const x of rects.sort((a, b) => a.top - b.top)) if (x.top > mid) { lines++; mid = x.top + x.height * 0.6; }
    const fs = parseFloat(cs.fontSize);
    const tr = rg.getBoundingClientRect();
    out.push({ p: path(el), t: own.slice(0, 60), lines, fs, ovf: el.scrollWidth > el.clientWidth + 1 && cs.overflowX !== "visible" && el.clientWidth > 0,
      off: tr.right > W + 1 || tr.left < -1, spill: tr.right > r.right + 2 || tr.left < r.left - 2, ell: cs.textOverflow === "ellipsis" && el.scrollWidth > el.clientWidth + 1, nowrap: cs.whiteSpace === "nowrap", y: Math.round(r.top) });
  }
  return out;
})()`;

async function measure(key, lang) {
  const url = `http://localhost:8445/rep.html?app=p4&start=${key}&nosplash=1&lang=${lang}${process.env.REP ? "&rep=" + process.env.REP : ""}${lang === "ur" ? "&urfont=" + encodeURIComponent(font) : ""}`;
  await call("Page.navigate", { url });
  await sleep(Number(process.env.WAIT ?? 3500));
  // the Urdu web font arrives after the first paint and is wider than the fallback: measure only once it is in
  if (lang === "ur") await call("Runtime.evaluate", { expression: `(async () => { for (let i = 0; i < 40; i++) { try { await document.fonts.load('16px "${font}"', "ابت"); } catch {} if (document.fonts.check('16px "${font}"', "ابت") && [...document.fonts].some((f) => f.family.replace(/"/g, "") === "${font}" && f.status === "loaded")) break; await new Promise((r) => setTimeout(r, 250)); } await document.fonts.ready; await new Promise((r) => setTimeout(r, 600)); })()`, awaitPromise: true });
  await call("Runtime.evaluate", { expression: "document.fonts.ready", awaitPromise: true });
  const r = await call("Runtime.evaluate", { expression: MEASURE, returnByValue: true });
  if (lang === "ur" && process.env.SHOTS) { const full = await call("Runtime.evaluate", { expression: "Math.max(document.documentElement.scrollHeight, 900)", returnByValue: true }); await call("Emulation.setDeviceMetricsOverride", { width: VW, height: Math.min(full.result.value, 4000), deviceScaleFactor: 1, mobile: false }); await sleep(400); const img = await call("Page.captureScreenshot", { format: "png" }); (await import("node:fs")).mkdirSync(process.env.SHOTS, { recursive: true }); (await import("node:fs")).writeFileSync(join(process.env.SHOTS, key + ".png"), Buffer.from(img.data, "base64")); await call("Emulation.setDeviceMetricsOverride", { width: VW, height: 900, deviceScaleFactor: 1, mobile: false }); }
  return r.result.value ?? [];
}

const report = {};
for (const key of keys) {
  // paths skip <style> tags (the Urdu page adds one for its font), so the same text has the same path in both
  const tail = (p) => p;
  const enList = await measure(key, "en");
  const en = new Map(enList.map((x) => [tail(x.p), x]));
  const ur = await measure(key, "ur");
  const issues = [];
  if (process.env.DEBUG) { for (const u of ur) if (u.t.includes(process.env.DEBUG)) console.log("ur", JSON.stringify(u)); for (const e of enList) if (e.t.includes(process.env.DEBUG)) console.log("en", JSON.stringify(e)); }
  for (const u of ur) {
    const e = en.get(tail(u.p));
    if (u.off) issues.push(["OFFSCREEN", u]);
    else if (u.spill && !(e && e.spill)) issues.push(["SPILL", u]);
    else if (u.ovf && !(e && e.ovf)) issues.push([u.ell ? "CLIPPED" : "OVERFLOW", u]);
    if (e && u.lines > e.lines) issues.push([`WRAP ${e.lines}→${u.lines}`, u, e]);
  }
  report[key] = issues.map(([k, u, e]) => ({ k, t: u.t, en: e?.t, fs: u.fs, y: u.y, p: u.p }));
  if (!process.env.JSON) {
    console.log(`\n■ ${key} (${ur.length} texts): ${issues.length ? issues.length + " issue(s)" : "clean"}`);
    for (const [k, u, e] of issues) console.log(`  ${k.padEnd(10)} y${String(u.y).padStart(4)} ${u.fs}px  ${u.t}${e ? `   ⟵ "${e.t}"` : ""}`);
  }
}
if (process.env.JSON) console.log(JSON.stringify(report, null, 1));
ws.close(); chrome.kill();
await dropProfile(profile);
process.exit(0);
