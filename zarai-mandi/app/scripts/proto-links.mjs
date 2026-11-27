// Lists every tappable element in an exported prototype and where it goes in Figma,
// using the Rep builder plugin's own link rules (LINKS / transitionFor). Flags dead taps.
// Usage: node scripts/proto-links.mjs p4      (or "" for Prototype 1)
import { readFileSync } from "node:fs";
import vm from "node:vm";

const proto = process.argv[2] ?? "";
const dir = new URL(`../public/_figma/${proto ? proto + "/" : ""}`, import.meta.url);
const code = readFileSync(new URL("../../figma-rep-builder-plugin/code.js", import.meta.url), "utf8");
const figma = { showUI() {}, ui: { postMessage() {}, onmessage: null } };
const { linkMap, transitionFor, useLinks } = vm.runInNewContext(code + "\n;({ linkMap, transitionFor, useLinks })", { figma, __html__: "" });
useLinks(JSON.parse(readFileSync(new URL("../public/_figma/links.json", import.meta.url), "utf8")));

const index = JSON.parse(readFileSync(new URL("index.json", dir), "utf8")).filter((s) => !s.sheet && s.group !== "full" && s.group !== "cards"); // full copies and fields-check cards are for looking, not tapping
const keys = new Set(index.map((s) => s.key));
let dead = 0, total = 0;
for (const s of index) {
  const tree = JSON.parse(readFileSync(new URL(`${s.key}.json`, dir), "utf8"));
  const taps = [];
  const explicit = new Map();
  const walk = (n) => { if (n.kind === "frame" && n.link && n.url) { taps.push(n.link); explicit.set(n.link, "@url"); (n.children || []).forEach(walk); return; } if (n.kind === "frame" && n.link) { taps.push(n.link); if (n.to) explicit.set(n.link, keys.has(n.to) || !/^form-/.test(n.to) ? n.to : "form"); } (n.children || []).forEach(walk); };
  walk(tree);
  const map = linkMap(s.key, proto ? proto + "/" : "");
  console.log(`\n■ ${s.name}  (${s.key})`);
  const seen = new Map();
  for (const label of taps) seen.set(label, (seen.get(label) || 0) + 1);
  for (const [label, n] of seen) {
    total += n;
    if (explicit.get(label) === "@url") { console.log(`   ✓ ${label}  →  website`); continue; }
    if (explicit.has(label) && keys.has(explicit.get(label))) { console.log(`   ✓ ${label}${n > 1 ? ` ×${n}` : ""}  →  ${explicit.get(label)}`); continue; }
    const hit = Object.keys(map).find((m) => label.includes(m));
    const dest = hit ? ([].concat(map[hit])[0] === "@back" ? "@back" : [].concat(map[hit]).find((k) => keys.has(k))) : null;
    if (dest && dest !== s.key) console.log(`   ✓ ${label}${n > 1 ? ` ×${n}` : ""}  →  ${dest}  (${dest === "@back" ? "back" : transitionFor(s.key, dest).type.toLowerCase()})`);
    else { dead += n; console.log(`   ✗ ${label}${n > 1 ? ` ×${n}` : ""}  →  nothing`); }
  }
}
console.log(`\n${total} taps · ${total - dead} linked · ${dead} go nowhere`);
