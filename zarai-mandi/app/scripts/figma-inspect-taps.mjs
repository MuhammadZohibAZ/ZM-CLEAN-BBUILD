// Reads a built prototype row back from Figma (via the Talk-to-Figma relay) and checks every button layer:
// does it have a tap reaction, and where does it go? Finds what's actually broken in the file.
// Usage: bun scripts/figma-inspect-taps.mjs <channel> "Prototype 4"
import { connect } from "./figma-relay.mjs";

const [channel, rowName = "Prototype 4"] = process.argv.slice(2);
const fig = await connect(channel);
const run = (c, p, t) => fig.run(c, p, t);
const PAGE_NAME = process.argv[4] ?? "Rep Design · Editable";
const page = (await run("get_pages")).pages.find((p) => p.name === PAGE_NAME);
if (!page) { console.log("no page " + PAGE_NAME); process.exit(1); }
const top = (await run("get_node_info", { nodeId: page.id, depth: 1 })).children;
const titles = top.filter((n) => n.type === "TEXT").map((n) => ({ ...n, y: n.absoluteBoundingBox?.y ?? 0 })).sort((a, b) => a.y - b.y);
const mine = titles.find((t) => (t.characters || t.name || "").startsWith(rowName));
if (!mine) { console.log("row title not found; titles:", titles.map((t) => t.name).join(" | ")); process.exit(1); }
const nextRow = titles.find((t) => t.y > mine.y + 50 && /^Prototype \d/.test(t.characters || t.name || ""));
const yMax = nextRow ? nextRow.y : Infinity;
const frames = top.filter((n) => n.type === "FRAME" && n.absoluteBoundingBox && n.absoluteBoundingBox.y > mine.y && n.absoluteBoundingBox.y < yMax && n.absoluteBoundingBox.x >= 0);
const idToName = Object.fromEntries(frames.map((f) => [f.id, f.name]));
console.log(`${rowName}: ${frames.length} screens (y ${Math.round(mine.y)}…${yMax === Infinity ? "end" : Math.round(yMax)})\n`);

let withTap = 0, without = 0;
const missing = [];
for (const f of frames.filter((f) => !/full length|^Form · |^Group · |^Keypad|^Choices|Standee|Mockups|Brand/.test(f.name))) {
  // light read: tapped screens only, a shallow walk (the long product forms are checked by prototype-nav-check.mjs)
  const tree = await run("get_node_info", { nodeId: f.id, depth: 14 }, 60000).catch((e) => (console.log("  (skipped " + f.name + ": " + e.message + ")"), null));
  if (!tree) continue;
  const buttons = [];
  const walk = (n) => { for (const c of n.children || []) { if (c.type === "FRAME" && (/^button( ·|$)/.test(c.name) || /^(Back|Close|Profile|Today|Forms|Records|Payments|Earnings|Notifications|Open reminder|Close camera|Stop recording|Take photo)/.test(c.name) || c.name.startsWith("hotspot · "))) buttons.push(c); walk(c); } };
  walk(tree);
  let ok = 0;
  const bad = [];
  for (const b of buttons) {
    const r = await run("get_reactions", { nodeId: b.id }).catch(() => null);
    const list = r?.reactions || r?.[0]?.reactions || (Array.isArray(r) ? r : []);
    const act = list?.[0]?.actions?.[0] || list?.[0]?.action;
    if (act) { ok++; withTap++; } else { bad.push(b.name); without++; }
  }
  console.log(`■ ${f.name.padEnd(28)} ${ok}/${buttons.length} buttons linked${bad.length ? "   missing: " + [...new Set(bad)].join(" · ") : ""}`);
  if (bad.length) missing.push([f.name, bad]);
}
console.log(`\n${withTap} linked · ${without} without a tap`);
fig.close();
