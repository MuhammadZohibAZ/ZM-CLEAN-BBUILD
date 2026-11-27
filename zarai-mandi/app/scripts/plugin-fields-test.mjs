// Tests the Rep builder's workable fields without Figma: builds the proof screens against a fake Figma (with
// variables), then simulates prototype taps — keypad digits, choices, steppers — by running the reactions'
// SET_VARIABLE / CONDITIONAL actions, and checks that the bound text shows the expected values.
// Usage: node scripts/plugin-fields-test.mjs
import { readFileSync } from "node:fs";
import vm from "node:vm";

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
  clone() { const c = new Node(this.type); Object.assign(c, { name: this.name, _c: this._c, fontName: this.fontName, x: this.x, y: this.y, width: this.width, height: this.height }); c.data = { ...this.data }; c.bound = {}; return c; }
  setBoundVariable(field, v) { this.bound[field] = v.id; }
  set characters(v) { this._c = v; } get characters() { return this._c; }
}
const vars = new Map();
const collection = { name: "Rep inputs", modes: [{ modeId: "m1" }], variableIds: [] };
const figma = {
  showUI() {}, ui: { postMessage(m) { if (m.log && /Workable|problem|Error/.test(m.log)) console.log("  plugin:", m.log.split("\n").slice(0, 6).join(" | ")); }, onmessage: null },
  root: { children: [] }, viewport: { scrollAndZoomIntoView() {} }, notify() {},
  loadAllPagesAsync: async () => {}, setCurrentPageAsync: async () => {}, getNodeByIdAsync: async () => null,
  createFrame: () => new Node("FRAME"), createText: () => new Node("TEXT"), createRectangle: () => new Node("RECTANGLE"), createNodeFromSvg: () => new Node("FRAME"), createComponent: () => new Node("COMPONENT"),
  combineAsVariants: (comps, parent) => { const s = new Node("COMPONENT_SET"); comps.forEach((c) => s.appendChild(c)); parent.appendChild(s); return s; },
  createImage: () => ({ hash: "img" }), base64Decode: () => new Uint8Array(), loadFontAsync: async () => {},
  listAvailableFontsAsync: async () => ["Regular", "Semi Bold", "Bold", "Extra Bold"].flatMap((st) => [{ fontName: { family: "Inter", style: st } }, { fontName: { family: "Montserrat", style: st } }]),
  variables: {
    getLocalVariableCollectionsAsync: async () => [collection],
    createVariableCollection: () => collection,
    getVariableByIdAsync: async (id) => vars.get(id),
    createVariable: (name, col, type) => { const v = { id: "v" + (vars.size + 1), name, resolvedType: type, values: {}, setValueForMode(m, x) { this.values[m] = x; }, remove() { vars.delete(this.id); } }; vars.set(v.id, v); col.variableIds.push(v.id); return v; },
  },
};
const page = new Node("PAGE"); page.name = "Rep Design · Editable"; page.flowStartingPoints = [];
figma.root.children.push(page); figma.currentPage = page;
const P = vm.runInNewContext(code + "\n;({ buildRow, useLinks })", { figma, __html__: "", console });
const dir = new URL("../public/_figma/p4/", import.meta.url);
const norm = (n) => { if (n.kind === "image") n.data = "AAAA"; for (const f of n.fills || []) if (f.type === "IMAGE") f.data = "AAAA"; (n.children || []).forEach(norm); return n; };
const index = JSON.parse(readFileSync(new URL("index.json", dir), "utf8")).filter((s) => ["form", "cards-wheat", "cards-paddy", "forms", "home"].includes(s.key));
const screens = index.map((s) => ({ ...s, tree: norm(JSON.parse(readFileSync(new URL(`${s.key}.json`, dir), "utf8"))) }));
P.useLinks(JSON.parse(readFileSync(new URL("../public/_figma/links.json", import.meta.url), "utf8")));
await P.buildRow({ row: "Prototype 4 · Simple & transparent", variant: "p4/", screens, links: {} });

// ── simulate the prototype ────────────────────────────────────────────────────
const state = new Map([...vars.values()].map((v) => [v.id, v.values.m1]));
const val = (d) => (d.type === "VARIABLE_ALIAS" ? state.get(d.value.id) : d.type === "EXPRESSION" ? evalExpr(d.value) : d.value);
function evalExpr(e) {
  const [a, b] = e.expressionArguments.map(val);
  return { ADDITION: () => a + b, EQUALS: () => a === b, NOT_EQUAL: () => a !== b }[e.expressionFunction]();
}
let overlay = null;
function run(actions) {
  for (const a of actions) {
    if (a.type === "SET_VARIABLE") state.set(a.variableId, val(a.variableValue));
    else if (a.type === "CONDITIONAL") { const blk = a.conditionalBlocks.find((b) => !b.condition || val(b.condition)); if (blk) run(blk.actions); }
    else if (a.type === "NODE" && a.navigation === "OVERLAY") overlay = page.children.find((n) => n.id === a.destinationId);
    else if (a.type === "CLOSE") overlay = null;
  }
}
const tap = (node) => { if (!node) throw new Error("nothing to tap"); for (const r of node.reactions) run(r.actions); };
const shown = (t) => (t.bound.characters ? state.get(t.bound.characters) : t.characters);
const visible = (t) => (t.bound.visible ? state.get(t.bound.visible) : t.visible);
const screen = (k) => page.children.find((n) => n.getPluginData("key") === k);
const fieldsOf = (k) => screen(k).findAll((n) => n.type === "FRAME" && n.getPluginData("field"));
const textIn = (fr) => fr.findAll((t) => t.type === "TEXT" && visible(t) !== false && (t.name === "value" || t.name === "typed value" || t.name === "placeholder")).map(shown);
const keyIn = (ov, ch) => ov.findAll((n) => n.name === "key · " + ch)[0];
let pass = 0, fail = 0;
const check = (what, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); ok ? pass++ : fail++; console.log(`${ok ? "✓" : "✗"} ${what}: ${JSON.stringify(got)}${ok ? "" : "  (expected " + JSON.stringify(want) + ")"}`); };

console.log(`\nvariables: ${vars.size} · overlays: ${page.children.filter((n) => n.getPluginData("overlayFor")).map((n) => n.name).join(" | ")}`);
// Maize: type 2,9,5,0 into item 4 (Corn Silage, empty) Minimum
const maize = fieldsOf("form").filter((f) => JSON.parse(f.getPluginData("field")).type === "number");
const min2 = maize[0];
tap(min2); check("Maize · tap Minimum opens the keypad", overlay && overlay.name.startsWith("Keypad"), true);
for (const d of ["2", "9", "5", "0"]) tap(keyIn(overlay, d));
check("Maize · typed 2950 shows in the box", textIn(min2), ["2950"]);
tap(keyIn(overlay, "Done")); check("Maize · Done closes the keypad", overlay, null);
tap(maize[1]); tap(keyIn(overlay, "3")); tap(keyIn(overlay, "1")); tap(keyIn(overlay, "Clear")); tap(keyIn(overlay, "7"));
check("Maize · Clear then 7 in Maximum", textIn(maize[1]), ["7"]);
check("Maize · the other box kept its value", textIn(min2), ["2950"]);
// Wheat: dropdowns
const wheat = fieldsOf("cards-wheat");
const variety = wheat.find((f) => JSON.parse(f.getPluginData("field")).label === "Variety");
tap(variety); check("Wheat · tap Variety opens its choices", overlay && overlay.name.startsWith("Choices · Variety"), true);
const td1 = overlay.findAll((n) => n.name === "choice · TD-1")[0];
tap(td1); check("Wheat · picked TD-1", textIn(variety), ["TD-1  ▾"]);
check("Wheat · choices closed", overlay, null);
// Rate type: every item's chip opens its own price types from the sheet
const rt = fieldsOf("cards-wheat").find((f) => JSON.parse(f.getPluginData("field")).label === "Rate type");
tap(rt); check("Wheat · tap Rate type opens its choices", overlay && overlay.name.startsWith("Choices · Rate type"), true);
tap(overlay.findAll((n) => n.name === "choice · Farmgate")[0]); check("Wheat · picked Farmgate", textIn(rt), ["Farmgate  ▾"]);
// Paddy: steppers
const paddy = fieldsOf("cards-paddy");
const moist = paddy.find((f) => JSON.parse(f.getPluginData("field")).label === "Moisture min");
const plus = moist.findAll((n) => /^more /i.test(n.name))[0], minus = moist.findAll((n) => /^less /i.test(n.name))[0];
tap(plus); check("Paddy · + on empty moisture → 10", textIn(moist), ["10"]);
tap(plus); tap(plus); check("Paddy · + + → 12", textIn(moist), ["12"]);
tap(minus); check("Paddy · − → 11", textIn(moist), ["11"]);
const bag = paddy.find((f) => /Bag Weight/.test(JSON.parse(f.getPluginData("field")).label));
const bplus = bag.findAll((n) => /^more /i.test(n.name))[0];
for (let i = 0; i < 30; i++) tap(bplus);
check("Paddy · bag weight stops at 100", textIn(bag), ["100"]);
const arrival = paddy.find((f) => /Arrival \(Bags/.test(JSON.parse(f.getPluginData("field")).label));
tap(arrival); tap(keyIn(overlay, "4")); tap(keyIn(overlay, "0")); tap(keyIn(overlay, "Done"));
check("Paddy · arrival typed 40", textIn(arrival), ["40"]);
// Maize: "Same as yesterday" on Popcorn fills its own two boxes (and only those)
const same = screen("form").findAll((n) => n.type === "FRAME" && n.getPluginData("fill")).pop();
tap(same);
check("Maize · Same as yesterday fills Minimum", textIn(maize[2]), ["3,100"]);
check("Maize · Same as yesterday fills Maximum", textIn(maize[3]), ["3,250"]);
console.log(`\n${pass} passed · ${fail} failed`);
process.exit(fail ? 1 : 0);
