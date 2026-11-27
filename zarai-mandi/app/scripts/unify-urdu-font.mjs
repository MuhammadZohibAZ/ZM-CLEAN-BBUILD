// Points every Urdu font stack in the app at 'Noto Sans Arabic'.
// Usage: node scripts/unify-urdu-font.mjs [--dry]
import { readdirSync, readFileSync, writeFileSync, statSync } from "node:fs";
import { join, extname, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const APP = join(dirname(fileURLToPath(import.meta.url)), "..");
const TARGETS = [join(APP, "src"), join(APP, "index.html")];
const EXTS = new Set([".ts", ".tsx", ".js", ".jsx", ".css", ".scss", ".html"]);
const DRY = process.argv.includes("--dry");

const OLD = /(Noto Nastaliq Urdu|NotoNastaliqUrdu|Jameel Noori Nastaleeq)/g;
const OLD_TW = /(Noto_Nastaliq_Urdu|Jameel_Noori_Nastaleeq)/g; // tailwind font-['A_B'] form
const DUPES = /((['"]?)Noto Sans Arabic\2)(\s*,\s*(['"]?)Noto Sans Arabic\4)+/g;

function walk(p, out = []) {
  const st = statSync(p, { throwIfNoEntry: false });
  if (!st) return out;
  if (st.isDirectory()) {
    for (const f of readdirSync(p)) if (f !== "node_modules") walk(join(p, f), out);
  } else if (EXTS.has(extname(p))) out.push(p);
  return out;
}

let files = 0;
let lines = 0;
for (const file of TARGETS.flatMap((t) => walk(t))) {
  const src = readFileSync(file, "utf8");
  if (!OLD.test(src) && !OLD_TW.test(src)) continue;
  OLD.lastIndex = OLD_TW.lastIndex = 0;

  let inFontFace = false;
  let changed = 0;
  const out = src.split("\n").map((line) => {
    // Leave the font definitions and remote font loads alone.
    if (line.includes("@font-face")) inFontFace = true;
    const skip = inFontFace || line.includes("@import") || line.includes("googleapis");
    if (inFontFace && line.includes("}")) inFontFace = false;
    if (skip) return line;

    const next = line
      .replace(OLD, "Noto Sans Arabic")
      .replace(OLD_TW, "Noto_Sans_Arabic")
      .replace(DUPES, "$1");
    if (next !== line) changed++;
    return next;
  });

  if (changed) {
    files++;
    lines += changed;
    console.log(`${changed.toString().padStart(4)}  ${file.slice(APP.length + 1)}`);
    if (!DRY) writeFileSync(file, out.join("\n"));
  }
}
console.log(`\n${DRY ? "[dry run] would change" : "changed"} ${lines} lines in ${files} files`);
