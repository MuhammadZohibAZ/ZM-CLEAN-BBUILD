// Reports every font size used in the app, grouped by px value.
// Usage: node scripts/audit-font-sizes.mjs [maxPxToListFiles=11]
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, extname, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const APP = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(APP, "src");
const EXTS = new Set([".ts", ".tsx", ".js", ".jsx", ".css", ".scss"]);
const LIST_BELOW = Number(process.argv[2] ?? 11);

const PATTERNS = [
  ["fontSize: N", /fontSize:\s*["'`]?(\d+(?:\.\d+)?)(?:px)?["'`]?\s*[,}\n]/g],
  ["font-size: Npx", /font-size:\s*(\d+(?:\.\d+)?)px/g],
  ["text-[Npx]", /text-\[(\d+(?:\.\d+)?)px\]/g],
  ["calc(base*Npx)", /font-?[sS]ize:\s*["'`]?calc\(var\(--base\)\s*\*\s*(\d+(?:\.\d+)?)px\)/g],
];
const TW = { "text-xs": 12, "text-sm": 14, "text-base": 16, "text-lg": 18 };

function walk(p, out = []) {
  for (const f of readdirSync(p)) {
    const full = join(p, f);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (EXTS.has(extname(full))) out.push(full);
  }
  return out;
}

const bySize = new Map(); // px -> count
const byForm = new Map(); // form -> count
const smallByFile = new Map(); // file -> count of sizes < LIST_BELOW
const urduCond = []; // sizes chosen conditionally for Urdu

const bump = (m, k, n = 1) => m.set(k, (m.get(k) ?? 0) + n);

for (const file of walk(SRC)) {
  const src = readFileSync(file, "utf8");
  const rel = file.slice(APP.length + 1);
  for (const [form, re] of PATTERNS) {
    for (const m of src.matchAll(re)) {
      const px = Number(m[1]);
      bump(bySize, px);
      bump(byForm, form);
      if (px < LIST_BELOW) bump(smallByFile, rel);
    }
  }
  for (const [cls, px] of Object.entries(TW)) {
    const n = (src.match(new RegExp(`(?<![\\w-])${cls}(?![\\w-])`, "g")) ?? []).length;
    if (n) {
      bump(bySize, px, n);
      bump(byForm, "tailwind " + cls, n);
    }
  }
  // fontSize: lang === "ur" ? A : B
  for (const m of src.matchAll(/fontSize:\s*\w*[lL]ang\w*\s*===\s*["']ur["']\s*\?\s*["'`]?(\d+(?:\.\d+)?)(?:px)?["'`]?\s*:\s*["'`]?(\d+(?:\.\d+)?)/g)) {
    urduCond.push(`${m[1]} (ur) vs ${m[2]} (en)`);
  }
}

console.log("px    count");
for (const [px, n] of [...bySize].sort((a, b) => a[0] - b[0])) console.log(`${String(px).padEnd(5)} ${n}`);
console.log("\nby form:");
for (const [f, n] of [...byForm].sort((a, b) => b[1] - a[1])) console.log(`  ${String(n).padStart(5)}  ${f}`);
console.log(`\nfiles with sizes below ${LIST_BELOW}px:`);
for (const [f, n] of [...smallByFile].sort((a, b) => b[1] - a[1]).slice(0, 25)) console.log(`  ${String(n).padStart(5)}  ${f}`);
const cond = new Map();
urduCond.forEach((c) => bump(cond, c));
console.log("\nUrdu-specific size overrides:");
for (const [c, n] of [...cond].sort((a, b) => b[1] - a[1]).slice(0, 20)) console.log(`  ${String(n).padStart(5)}  ${c}`);
