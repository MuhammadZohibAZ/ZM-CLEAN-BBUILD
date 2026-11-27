// Layout audit: opens every P4 screen (and product form) in the live app, in English and in Urdu, and lists text that
// is cut off, sticks out of the phone, or overlaps other text. Problems that only Urdu has are listed first.
// Needs the dev server on :8445.   Usage: node scripts/layout-audit.mjs [ur|en|both]
import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";

const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const which = process.argv[2] ?? "both";
const index = JSON.parse(readFileSync(new URL("../public/_figma/p4/index.json", import.meta.url), "utf8"));
const keys = [...new Set(index.map((s) => s.key).filter((k) => !/^(brand|standee|mockup.*|values-.*)$/.test(k) && !/-full$/.test(k)).map((k) => k.replace(/^cards-/, "form-")))];
const run = (key, lang) => new Promise((res) => execFile(CHROME, ["--headless=new", "--disable-gpu", "--window-size=540,1170", "--virtual-time-budget=7000", "--dump-dom",
  `http://localhost:8445/rep.html?start=${key}&nosplash=1&audit=1&lang=${lang}`], { maxBuffer: 64 << 20, timeout: 60000 }, (e, out) => {
  const m = (out || "").match(/data-audit="([^"]*)"/);
  try { res(m ? JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#39;/g, "'")) : ["(no audit result)"]); } catch { res(["(unreadable audit)"]); }
}));
const langs = which === "both" ? ["en", "ur"] : [which];
const found = { en: new Map(), ur: new Map() };
const jobs = keys.flatMap((k) => langs.map((l) => [k, l]));
let done = 0;
await Promise.all(Array.from({ length: 3 }, async () => {
  while (jobs.length) { const [k, l] = jobs.shift(); found[l].set(k, await run(k, l)); if (++done % 40 === 0) console.log(`  ${done}/${keys.length * langs.length}`); }
}));
let total = 0;
for (const k of keys) {
  const ur = found.ur.get(k) ?? [], en = new Set(found.en.get(k) ?? []);
  const only = which === "both" ? ur.filter((x) => !en.has(x.replace(/"[^"]*"/g, (q) => q))) : found[which].get(k) ?? [];
  if (!only.length) continue;
  total += only.length;
  console.log(`\n${k}`);
  for (const x of only.slice(0, 12)) console.log("  " + x);
}
console.log(`\n${keys.length} screens · ${total} layout problems${which === "both" ? " in Urdu" : ""}`);
