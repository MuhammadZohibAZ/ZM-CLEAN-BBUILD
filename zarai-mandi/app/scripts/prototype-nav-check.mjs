// Checks the whole Figma prototype wiring without Figma: builds the P4 row with the Rep builder code against a fake
// Figma, then follows every tap / Back / Close / timed jump and reports anything that could show a blank or wrong screen:
//   · a destination that doesn't exist, isn't a top-level screen, or is an empty frame
//   · "Back" on a screen that can be opened from more than one place (or is a start screen) — history may be empty
//   · screens nobody can reach from the start, and screens with no way out (dead ends)
//   · overlays (keypad / choices) without a way to close
// Usage: node scripts/prototype-nav-check.mjs [p4]
import { readFileSync } from "node:fs";
import vm from "node:vm";

const proto = process.argv[2] ?? "p4";
const code = readFileSync(new URL("../../figma-rep-builder-plugin/code.js", import.meta.url), "utf8");
let nid = 0;
class Node {
  constructor(type) { this.id = "n" + ++nid; this.type = type; this.children = []; this.parent = null; this.removed = false; this.data = {}; this.reactions = []; this.width = 0; this.height = 0; this.x = 0; this.y = 0; this.name = ""; this.bound = {}; this.visible = true; this.fontName = { family: "Inter", style: "Regular" }; this._c = ""; }
  setPluginData(k, v) { this.data[k] = v; } getPluginData(k) { return this.data[k] ?? ""; }
  resize(w, h) { this.width = w; this.height = h; }
  appendChild(c) { this.insertChild(this.children.length, c); }
  insertChild(i, c) { if (c.parent) { const j = c.parent.children.indexOf(c); c.parent.children.splice(j, 1); if (c.parent === this && j < i) i--; } this.children.splice(i, 0, c); c.parent = this; }
  remove() { if (this.parent) this.parent.children.splice(this.parent.children.indexOf(this), 1); this.removed = true; this.parent = null; }
  findAll(fn) { const out = []; const walk = (n) => n.children.forEach((c) => { if (fn(c)) out.push(c); walk(c); }); walk(this); return out; }
  async setReactionsAsync(r) { this.reactions = r; }
  createInstance() { const i = new Node("INSTANCE"); i.main = this; return i; }
  async getMainComponentAsync() { return this.main; }
  clone() { const c = new Node(this.type); Object.assign(c, { name: this.name, _c: this._c, fontName: this.fontName }); c.data = { ...this.data }; return c; }
  setBoundVariable(f, v) { this.bound[f] = v.id; }
  set characters(v) { this._c = v; } get characters() { return this._c; }
}
const vars = new Map(), collection = { name: "Rep inputs", modes: [{ modeId: "m1" }], variableIds: [] };
const figma = {
  showUI() {}, ui: { postMessage(m) { if (m.log && /problem|Error/i.test(m.log)) console.log("plugin:", m.log); }, onmessage: null },
  root: { children: [] }, viewport: { scrollAndZoomIntoView() {} }, notify() {},
  loadAllPagesAsync: async () => {}, setCurrentPageAsync: async () => {},
  getNodeByIdAsync: async (id) => { const find = (n) => { if (n.id === id) return n; for (const c of n.children || []) { const r = find(c); if (r) return r; } return null; }; return id === "172:1255" ? null : find(page); },
  createFrame: () => new Node("FRAME"), createText: () => new Node("TEXT"), createRectangle: () => new Node("RECTANGLE"), createNodeFromSvg: () => new Node("FRAME"), createComponent: () => new Node("COMPONENT"),
  combineAsVariants: (comps, parent) => { const s = new Node("COMPONENT_SET"); comps.forEach((c) => s.appendChild(c)); parent.appendChild(s); return s; },
  createImage: () => ({ hash: "img" }), base64Decode: () => new Uint8Array(), loadFontAsync: async () => {},
  listAvailableFontsAsync: async () => ["Regular", "Semi Bold", "Bold", "Extra Bold"].flatMap((st) => [{ fontName: { family: "Inter", style: st } }, { fontName: { family: "Montserrat", style: st } }]),
  variables: {
    getLocalVariableCollectionsAsync: async () => [collection], createVariableCollection: () => collection, getVariableByIdAsync: async (id) => vars.get(id),
    createVariable: (name, col, type) => { const v = { id: "v" + (vars.size + 1), name, resolvedType: type, values: {}, setValueForMode(m, x) { this.values[m] = x; }, remove() { vars.delete(this.id); } }; vars.set(v.id, v); col.variableIds.push(v.id); return v; },
  },
};
const page = new Node("PAGE"); page.name = "Rep Design · Editable"; page.flowStartingPoints = [];
figma.root.children.push(page); figma.currentPage = page;
const P = vm.runInNewContext(code + "\n;({ buildRow, useLinks, checkTaps })", { figma, __html__: "", console });
const dir = new URL(`../public/_figma/${proto}/`, import.meta.url);
const norm = (n) => { if (n.kind === "image") n.data = "AAAA"; for (const f of n.fills || []) if (f.type === "IMAGE") f.data = "AAAA"; (n.children || []).forEach(norm); return n; };
const index = JSON.parse(readFileSync(new URL("index.json", dir), "utf8"));
const screens = index.map((s) => ({ ...s, tree: norm(JSON.parse(readFileSync(new URL(`${s.key}.json`, dir), "utf8"))) }));
P.useLinks(JSON.parse(readFileSync(new URL("../public/_figma/links.json", import.meta.url), "utf8")));
await P.buildRow({ row: "Prototype 4 · Simple & transparent", variant: proto + "/", screens, links: {} });

// --checker: also run Rep builder's own "Check prototype taps" on the built row and print its report
if (process.argv.includes("--checker")) {
  const post = figma.ui.postMessage;
  figma.ui.postMessage = (m) => { if (m.log && m.done) console.log("Rep builder check →\n" + m.log); else post(m); };
  await P.checkTaps("Prototype 4 · Simple & transparent");
  figma.ui.postMessage = post;
}
// ── the graph ───────────────────────────────────────────────────────────────────
const top = page.children.filter((n) => n.type === "FRAME");
const byId = new Map(top.map((n) => [n.id, n]));
const keyOf = (f) => f.getPluginData("key") || f.getPluginData("overlayFor") && "overlay:" + f.name || f.name;
const screenFrames = top.filter((f) => f.getPluginData("key") && !index.find((s) => s.key === f.getPluginData("key"))?.sheet);
const issues = [];
const edges = new Map(); // from key → [{to, how, label}]
const add = (from, e) => { if (!edges.has(from)) edges.set(from, []); edges.get(from).push(e); };
function actionsOf(acts, out) { for (const a of acts || []) { if (a.type === "CONDITIONAL") for (const b of a.conditionalBlocks) actionsOf(b.actions, out); else out.push(a); } return out; }
for (const f of top) {
  const from = keyOf(f);
  const nodes = [f, ...f.findAll(() => true)];
  for (const n of nodes) for (const r of n.reactions || []) for (const a of actionsOf(r.actions, [])) {
    const label = n === f ? `(${r.trigger?.type})` : n.name;
    if (a.type === "NODE") {
      if (a.navigation === "CHANGE_TO") continue; // a control switching its own look
      const dest = byId.get(a.destinationId);
      if (!dest) { issues.push(`✗ ${from} · "${label}" → a frame that isn't a top-level screen`); continue; }
      if (!dest.children.length) issues.push(`✗ ${from} · "${label}" → ${keyOf(dest)} is EMPTY (would look blank)`);
      add(from, { to: keyOf(dest), how: a.navigation, label });
    } else if (a.type === "BACK") add(from, { to: "@back", how: "BACK", label });
    else if (a.type === "CLOSE") add(from, { to: "@close", how: "CLOSE", label });
  }
}
// empty screens
for (const f of screenFrames) if (!f.children.length) issues.push(`✗ ${keyOf(f)} is an EMPTY frame`);
// who opens whom
const incoming = new Map();
for (const [from, es] of edges) for (const e of es) if (!e.to.startsWith("@")) { if (!incoming.has(e.to)) incoming.set(e.to, new Set()); incoming.get(e.to).add(from); }
const start = page.flowStartingPoints.map((p) => keyOf(byId.get(p.nodeId)));
// Back on screens with several ways in (history decides) or a start screen (no history)
for (const [from, es] of edges) for (const e of es) if (e.to === "@back") {
  const ins = [...(incoming.get(from) ?? [])];
  if (start.includes(from)) issues.push(`⚠ ${from} · "${e.label}" uses Back but is a start screen (nothing to go back to)`);
  else if (ins.length === 0) issues.push(`⚠ ${from} · "${e.label}" uses Back but nothing opens this screen`);
  else if (ins.length > 1) console.log(`  · ${from} · "${e.label}" = Back (opened from ${ins.join(", ")}: goes back to whichever opened it)`);
}
// reachability from the start
const seen = new Set(start), queue = [...start];
while (queue.length) { const k = queue.shift(); for (const e of edges.get(k) ?? []) if (!e.to.startsWith("@") && !seen.has(e.to)) { seen.add(e.to); queue.push(e.to); } }
const unreachable = screenFrames.map(keyOf).filter((k) => !seen.has(k));
// dead ends: screens with no way out at all
const deadEnds = screenFrames.map(keyOf).filter((k) => !(edges.get(k) ?? []).length);
// overlays must close
for (const f of top.filter((x) => x.getPluginData("overlayFor"))) if (!(edges.get(keyOf(f)) ?? []).some((e) => e.to === "@close")) issues.push(`✗ overlay ${f.name} has no way to close`);

console.log(`\n${screenFrames.length} screens · ${[...edges.values()].reduce((n, es) => n + es.length, 0)} navigations · start: ${start.join(", ")}`);
console.log(`unreachable from the start (${unreachable.length}): ${unreachable.join(", ") || "none"}`);
console.log(`no way out (${deadEnds.length}): ${deadEnds.join(", ") || "none"}`);
console.log(issues.length ? "\n" + issues.join("\n") : "\nno broken or blank navigations");
process.exit(issues.some((i) => i.startsWith("✗")) ? 1 : 0);
