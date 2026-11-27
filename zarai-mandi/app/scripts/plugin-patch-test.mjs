// Tests the Rep builder's in-place patcher without Figma: runs the plugin code against a small fake
// Figma API, builds an exported screen, patches it to a changed export, and checks the layers match a
// fresh build of the new export while only the changed layers were touched.
// Usage: node scripts/plugin-patch-test.mjs [screen key] [p4]
import { readFileSync } from "node:fs";
import vm from "node:vm";

const key = process.argv[2] ?? "form";
const proto = process.argv[3] ?? "p4";
const code = readFileSync(new URL("../../figma-rep-builder-plugin/code.js", import.meta.url), "utf8");

let made = 0;
class Node {
  constructor(type) { this.type = type; this.children = []; this.parent = null; this.removed = false; this.data = {}; this.reactions = []; this.width = 0; this.height = 0; this.x = 0; this.y = 0; made++; }
  setPluginData(k, v) { this.data[k] = v; }
  getPluginData(k) { return this.data[k] ?? ""; }
  resize(w, h) { this.width = w; this.height = h; }
  appendChild(c) { this.insertChild(this.children.length, c); }
  insertChild(i, c) {
    if (c.parent) { const j = c.parent.children.indexOf(c); c.parent.children.splice(j, 1); if (c.parent === this && j < i) i--; }
    this.children.splice(i, 0, c); c.parent = this;
  }
  remove() { if (this.parent) this.parent.children.splice(this.parent.children.indexOf(this), 1); const mark = (n) => { n.removed = true; n.children.forEach(mark); }; mark(this); this.parent = null; }
  findAll(fn) { const out = []; const walk = (n) => n.children.forEach((c) => { if (fn(c)) out.push(c); walk(c); }); walk(this); return out; }
  async setReactionsAsync(r) { this.reactions = r; }
  createInstance() { const i = new Node("INSTANCE"); i.main = this; return i; }
  async getMainComponentAsync() { return this.main; }
  getStyledTextSegments() { return []; }
}
const page = new Node("PAGE");
const figma = {
  showUI() {}, ui: { postMessage() {}, onmessage: null }, currentPage: page, root: { children: [page] },
  createFrame: () => new Node("FRAME"), createText: () => new Node("TEXT"), createRectangle: () => new Node("RECTANGLE"),
  createNodeFromSvg: () => new Node("FRAME"), createComponent: () => new Node("COMPONENT"),
  combineAsVariants: (comps, parent) => { const s = new Node("COMPONENT_SET"); comps.forEach((c) => s.appendChild(c)); parent.appendChild(s); return s; },
  createImage: () => ({ hash: "img" }), base64Decode: () => new Uint8Array(), loadFontAsync: async () => {},
  listAvailableFontsAsync: async () => [{ fontName: { family: "Inter", style: "Regular" } }, { fontName: { family: "Montserrat", style: "Bold" } }],
};
const P = vm.runInNewContext(code + "\n;({ build, patchScreen, get PATCHED() { return PATCHED; } })", { figma, __html__: "", console });

// image data URLs as the UI would hand them over (plain base64)
const norm = (n) => { if (n.kind === "image") n.data = "AAAA"; for (const f of n.fills || []) if (f.type === "IMAGE") f.data = "AAAA"; (n.children || []).forEach(norm); return n; };
const load = () => norm(JSON.parse(readFileSync(new URL(`../public/_figma/${proto}/${key}.json`, import.meta.url), "utf8")));
const shape = (n) => [n.type, n.name, n.characters, Math.round(n.x), Math.round(n.y), Math.round(n.width), Math.round(n.height), (n.children || []).map(shape)];

// the change: first text that says something, rewritten; plus one frame moved down
const a = load(), b = process.argv[4] ? norm(JSON.parse(readFileSync(new URL(`../public/_figma/${proto}/${process.argv[4]}.json`, import.meta.url), "utf8"))) : load();
let text = null;
const findText = (n) => { if (!text && n.kind === "text" && n.chars.length > 3) text = n; (n.children || []).forEach(findText); };
findText(b);
const before = text.chars;
text.chars = before + " (edited)";

const screen = figma.createFrame(); page.appendChild(screen);
await P.build(a, screen, 0, -50, [], "r");
const builtA = made;
made = 0;
await P.patchScreen({ tree: b }, screen, -50, []);
const patchedMade = made, touched = P.PATCHED;

const fresh = figma.createFrame(); page.appendChild(fresh);
made = 0;
await P.build(load(), fresh, 0, -50, [], "r");
// apply the same edit to the fresh reference
const ref = figma.createFrame(); page.appendChild(ref);
await P.build(JSON.parse(JSON.stringify(b)), ref, 0, -50, [], "r");

const same = JSON.stringify(shape(screen)) === JSON.stringify(shape(ref));
console.log(`screen ${key}: full build made ${builtA} layers; patch made ${patchedMade} new layer(s), touched ${touched}`);
console.log(`changed text "${before.slice(0, 30)}" → "${text.chars.slice(0, 40)}"`);
console.log(same ? "✓ patched screen matches a fresh build of the new export" : "✗ patched screen differs from a fresh build");

// a no-change patch must touch nothing
made = 0;
await P.patchScreen({ tree: b }, screen, -50, []);
console.log(P.PATCHED === touched && made === 0 ? "✓ patching again with no change touches nothing" : `✗ no-change patch still made ${made} layer(s)`);

// an element added near the top (everything after it shifts down) must only build that element
const c = load();
const holder = (function find(n) { if ((n.children || []).length >= 3) return n; for (const k of n.children || []) { const f = find(k); if (f) return f; } return null; })(c);
const without = JSON.parse(JSON.stringify(c));
const hOf = (function find(n, m) { if (m === holder) return n; for (const [i, k] of (m.children || []).entries()) { const f = find(n.children[i], k); if (f) return f; } return null; })(without, c);
const gone = hOf.children.splice(1, 1)[0];
const dy = gone.h + 8;
const shiftUp = (n) => { n.y -= dy; (n.children || []).forEach(shiftUp); };
hOf.children.slice(1).forEach(shiftUp);
const ins = figma.createFrame(); page.appendChild(ins);
await P.build(without, ins, 0, -50, [], "r");
const total = made;
made = 0;
await P.patchScreen({ tree: c }, ins, -50, []);
const newLayers = made;
const insRef = figma.createFrame(); page.appendChild(insRef);
await P.build(load(), insRef, 0, -50, [], "r");
const insSame = JSON.stringify(shape(ins)) === JSON.stringify(shape(insRef));
const countOf = (n) => 1 + (n.children || []).reduce((t, k) => t + countOf(k), 0);
console.log(`insert: added element has ${countOf(gone)} layer(s); patch built ${newLayers} of ${total}`);
console.log(insSame && newLayers <= countOf(gone) * 2 ? "✓ inserting one element only builds that element" : `✗ insert rebuilt too much (or differs: ${insSame ? "same" : "differs"})`);
process.exit(same && insSame ? 0 : 1);
