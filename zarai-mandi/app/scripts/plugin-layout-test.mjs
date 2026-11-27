// Runs the Rep builder's whole build against a fake Figma (no Figma needed) and prints where every row
// lands on the canvas: row labels top to bottom, and how many frames sit in each row. Catches overlaps.
// Usage: node scripts/plugin-layout-test.mjs [p4]
import { readFileSync } from "node:fs";
import vm from "node:vm";

const proto = process.argv[2] ?? "p4";
const code = readFileSync(new URL("../../figma-rep-builder-plugin/code.js", import.meta.url), "utf8");
class Node {
  constructor(type) { this.type = type; this.children = []; this.parent = null; this.removed = false; this.data = {}; this.reactions = []; this.width = 0; this.height = 0; this.x = 0; this.y = 0; this.name = ""; }
  setPluginData(k, v) { this.data[k] = v; } getPluginData(k) { return this.data[k] ?? ""; }
  resize(w, h) { this.width = w; this.height = h; }
  appendChild(c) { this.insertChild(this.children.length, c); }
  insertChild(i, c) { if (c.parent) { const j = c.parent.children.indexOf(c); c.parent.children.splice(j, 1); if (c.parent === this && j < i) i--; } this.children.splice(i, 0, c); c.parent = this; }
  remove() { if (this.parent) this.parent.children.splice(this.parent.children.indexOf(this), 1); this.removed = true; this.parent = null; }
  findAll(fn) { const out = []; const walk = (n) => n.children.forEach((c) => { if (fn(c)) out.push(c); walk(c); }); walk(this); return out; }
  async setReactionsAsync(r) { this.reactions = r; } createInstance() { const i = new Node("INSTANCE"); i.main = this; return i; }
  async getMainComponentAsync() { return this.main; } clone() { return new Node(this.type); }
  set characters(v) { this._c = v; } get characters() { return this._c; }
}
const page = new Node("PAGE"); page.name = "Rep Design · Editable"; page.flowStartingPoints = [];
const figma = {
  showUI() {}, ui: { postMessage() {}, onmessage: null }, currentPage: page, root: { children: [page] }, viewport: { scrollAndZoomIntoView() {} }, notify() {},
  loadAllPagesAsync: async () => {}, setCurrentPageAsync: async () => {}, getNodeByIdAsync: async () => null, createPage: () => page,
  createFrame: () => new Node("FRAME"), createText: () => new Node("TEXT"), createRectangle: () => new Node("RECTANGLE"), createNodeFromSvg: () => new Node("FRAME"), createComponent: () => new Node("COMPONENT"),
  combineAsVariants: (comps, parent) => { const s = new Node("COMPONENT_SET"); comps.forEach((c) => s.appendChild(c)); parent.appendChild(s); return s; },
  createImage: () => ({ hash: "img" }), base64Decode: () => new Uint8Array(), loadFontAsync: async () => {},
  listAvailableFontsAsync: async () => [{ fontName: { family: "Inter", style: "Bold" } }, { fontName: { family: "Montserrat", style: "Bold" } }],
};
const P = vm.runInNewContext(code + "\n;({ buildRow, useLinks })", { figma, __html__: "", console });
const dir = new URL(`../public/_figma/${proto}/`, import.meta.url);
const norm = (n) => { if (n.kind === "image") n.data = "AAAA"; for (const f of n.fills || []) if (f.type === "IMAGE") f.data = "AAAA"; (n.children || []).forEach(norm); return n; };
const index = JSON.parse(readFileSync(new URL("index.json", dir), "utf8"));
const screens = index.map((s) => ({ ...s, tree: norm(JSON.parse(readFileSync(new URL(`${s.key}.json`, dir), "utf8"))) }));
P.useLinks(JSON.parse(readFileSync(new URL("../public/_figma/links.json", import.meta.url), "utf8")));
await P.buildRow({ row: "Prototype 4 · Simple & transparent", variant: proto + "/", screens, links: {} });

const frames = page.children.filter((n) => n.type === "FRAME" && n.x > -8000 && n.getPluginData("key") && !index.find((s) => s.key === n.getPluginData("key"))?.sheet);
const labels = page.children.filter((n) => n.type === "TEXT").sort((a, b) => a.y - b.y);
for (const t of labels) {
  const rowFrames = frames.filter((f) => Math.abs(f.y - (t.y + 70)) < 2);
  console.log(String(Math.round(t.y)).padStart(7), " ", (t.characters || "").slice(0, 70).padEnd(72), rowFrames.length ? rowFrames.length + " frames" : "");
}
// overlap check between any two frames
let overlaps = 0;
for (let i = 0; i < frames.length; i++) for (let j = i + 1; j < frames.length; j++) {
  const a = frames[i], b = frames[j];
  if (a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height) { overlaps++; if (overlaps < 6) console.log("overlap:", a.name, "×", b.name); }
}
console.log(`${frames.length} frames placed · ${overlaps} overlaps`);
