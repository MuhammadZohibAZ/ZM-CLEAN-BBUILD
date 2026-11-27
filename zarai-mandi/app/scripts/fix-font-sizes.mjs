// Raises every font size below a readable floor, and keeps Urdu-specific
// sizes between the English size and English + 2px (Noto Sans Arabic does not
// need the big Nastaliq-era adjustments).
// Usage: node scripts/fix-font-sizes.mjs [--dry] [--floor=11] [--all]
//   --all  also rewrite the dense compare table and the PDF report
import { readdirSync, readFileSync, writeFileSync, statSync } from "node:fs";
import { join, extname, dirname, sep } from "node:path";
import { fileURLToPath } from "node:url";

const APP = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(APP, "src");
const EXTS = new Set([".ts", ".tsx", ".js", ".jsx", ".css", ".scss"]);
const args = process.argv.slice(2);
const DRY = args.includes("--dry");
const ALL = args.includes("--all");
const FLOOR = Number(args.find((a) => a.startsWith("--floor="))?.split("=")[1] ?? 11);
const URDU_MAX_EXTRA = 2;
const SKIP = [`components${sep}compare${sep}`, "compare-matrix.tsx", "report-pdf.ts"];

function walk(p, out = []) {
  for (const f of readdirSync(p)) {
    const full = join(p, f);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (EXTS.has(extname(full))) out.push(full);
  }
  return out;
}

const lift = (n) => String(Math.max(Number(n), FLOOR));
const FLOOR_PATTERNS = [
  /(fontSize:\s*["'`]?)(\d+(?:\.\d+)?)(?=(?:px)?["'`]?\s*[,}\n\r])/g,
  /(font-size:\s*)(\d+(?:\.\d+)?)(?=px)/g,
  /(text-\[)(\d+(?:\.\d+)?)(?=px\])/g,
  /(font-?[sS]ize:\s*["'`]?calc\(var\(--base\)\s*\*\s*)(\d+(?:\.\d+)?)(?=px\))/g,
];
// fontSize: lang === "ur" ? A : B
const URDU_TERNARY =
  /(fontSize:\s*\w*[lL]ang\w*\s*===\s*["']ur["']\s*\?\s*["'`]?)(\d+(?:\.\d+)?)((?:px)?["'`]?\s*:\s*["'`]?)(\d+(?:\.\d+)?)/g;

let files = 0;
let edits = 0;
for (const file of walk(SRC)) {
  if (!ALL && SKIP.some((s) => file.includes(s))) continue;
  const src = readFileSync(file, "utf8");
  let n = 0;
  let out = src.replace(URDU_TERNARY, (m, pre, ur, mid, en) => {
    const enNew = Math.max(Number(en), FLOOR);
    const urNew = Math.min(Math.max(Number(ur), enNew), enNew + URDU_MAX_EXTRA);
    const next = `${pre}${urNew}${mid}${enNew}`;
    if (next !== m) n++;
    return next;
  });
  for (const re of FLOOR_PATTERNS) {
    out = out.replace(re, (m, pre, num) => {
      const next = pre + lift(num);
      if (next !== m) n++;
      return next;
    });
  }
  if (n) {
    files++;
    edits += n;
    console.log(`${String(n).padStart(4)}  ${file.slice(APP.length + 1)}`);
    if (!DRY) writeFileSync(file, out);
  }
}
console.log(`\n${DRY ? "[dry run] would change" : "changed"} ${edits} sizes in ${files} files (floor ${FLOOR}px)`);
