// Urdu check: opens every P4 screen (and every product form) in the live app in Urdu and lists any English text
// that is still showing (phone numbers, e-mails, IDs and numbers are allowed). Needs the dev server on :8445.
// Usage: node scripts/urdu-check.mjs [out.json]   → prints leftovers per screen; writes the unique texts to out.json
import { execFile } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const index = JSON.parse(readFileSync(new URL("../public/_figma/p4/index.json", import.meta.url), "utf8"));
const keys = [...new Set(index.map((s) => s.key)
  .filter((k) => !/^(brand|standee|mockup.*|values-.*)$/.test(k) && !/-full$/.test(k))
  .map((k) => k.replace(/^cards-/, "form-")))];
const skip = (s) => s === "English" || /^[^A-Za-z]*JC-[\d-]+$/.test(s) || !/[A-Za-z]{2,}/.test(s) || /@/.test(s) || /^[A-Z0-9][A-Z0-9-]*\d[A-Z0-9-]*$/.test(s) || /^https?:/.test(s) || /^(ZM-PK-|JC-)\S*$/.test(s) || /^\d+XX XXXXXXX$/.test(s) || /zaraimandi\.com/.test(s);
const decode = (s) => s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, " ");

function dom(key) {
  return new Promise((res) => execFile(CHROME, ["--headless=new", "--disable-gpu", "--window-size=540,1170", "--virtual-time-budget=6000", "--dump-dom",
    `http://localhost:8445/rep.html?start=${key}&nosplash=1&lang=ur`], { maxBuffer: 64 << 20, timeout: 60000 }, (e, out) => res(out || "")));
}
const left = new Map();
let done = 0;
async function one(key) {
  const html = await dom(key);
  const app = html.slice(html.indexOf("data-app"));
  const body = app.replace(/<style[\s\S]*?<\/style>/g, "").replace(/<script[\s\S]*?<\/script>/g, "");
  const texts = [...body.matchAll(/>([^<>]+)</g)].map((m) => decode(m[1]).trim()).filter(Boolean);
  const phs = [...body.matchAll(/placeholder="([^"]*)"/g)].map((m) => decode(m[1]).trim());
  for (const t of [...texts, ...phs]) if (!skip(t)) { if (!left.has(t)) left.set(t, new Set()); left.get(t).add(key); }
  if (++done % 20 === 0) console.log(`  ${done}/${keys.length}`);
}
const queue = [...keys];
await Promise.all(Array.from({ length: 3 }, async () => { while (queue.length) await one(queue.shift()); }));
const list = [...left.entries()].sort((a, b) => b[1].size - a[1].size);
for (const [t, ks] of list.slice(0, 80)) console.log(`${t}   ← ${[...ks].slice(0, 3).join(", ")}${ks.size > 3 ? ` +${ks.size - 3}` : ""}`);
console.log(`\n${keys.length} screens · ${list.length} English texts left`);
if (process.argv[2]) writeFileSync(process.argv[2], JSON.stringify(list.map(([t]) => t), null, 0));
