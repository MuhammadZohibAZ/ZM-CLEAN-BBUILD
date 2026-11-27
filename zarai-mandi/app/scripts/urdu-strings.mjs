// Collects every English text the P4 app shows (from the Figma export of every screen and form, plus dropdown
// choices) as templates with numbers taken out ("3 of 10 filled" → "{0} of {1} filled"), and lists the ones
// src/_protos/p4-ur.json does not translate yet.
// Usage: node scripts/urdu-strings.mjs [out.json]   → prints counts; writes the missing templates to out.json
import { readFileSync, readdirSync, writeFileSync, existsSync } from "node:fs";

const DIR = new URL("../public/_figma/p4/", import.meta.url);
const UR = new URL("../src/_protos/p4-ur.json", import.meta.url);
// same rules as the app's translator (src/_protos/urdu.ts)
export const NUM = /\d[\d,]*(?:\.\d+)?/g;
export const template = (s) => s.replace(NUM, "{n}").replace(/\s+/g, " ").trim();
export const skip = (s) => !/[A-Za-z]{2,}/.test(s) || /@/.test(s) || /^[A-Z0-9][A-Z0-9-]*\d[A-Z0-9-]*$/.test(s) || /^https?:/.test(s);

const found = new Map();
const add = (s, where) => { if (typeof s !== "string") return; const t = template(s); if (!t || skip(t)) return; if (!found.has(t)) found.set(t, where); };
const walk = (n, where) => {
  if (!n || typeof n !== "object") return;
  if (n.kind === "text") add(n.chars, where);
  if (n.field) { add(n.field.label, where); for (const o of n.field.options ?? []) add(o, where); }
  for (const k of n.children ?? []) walk(k, where);
};
// the app screens only (not the brand board, standee, mockups or the Figma-only dropdown-values frames)
for (const f of readdirSync(DIR)) if (f.endsWith(".json") && !/^(index|brand|standee|mockup.*|values-.*).json$/.test(f)) walk(JSON.parse(readFileSync(new URL(f, DIR), "utf8")), f.replace(/\.json$/, ""));
// every choice in every form (some only appear once a dropdown is open)
const forms = JSON.parse(readFileSync(new URL("../src/_protos/p4-forms.json", import.meta.url), "utf8"));
const allForms = forms.tiles.flatMap((t) => (t.form ? [t.form] : t.forms.map((f) => f.form || f)));
for (const f of allForms) {
  add(f.name, "forms");
  for (const [k, o] of Object.entries(f.dropdowns ?? {})) { add(k, "forms"); o.forEach((x) => add(x, "forms")); }
  for (const it of f.items) { add(it.name, "forms"); for (const fl of it.fields) { add(fl.label.replace(/\s*Options?$/i, ""), "forms"); (fl.options ?? []).forEach((x) => add(x, "forms")); } }
}
for (const t of forms.tiles) add(t.name, "forms");

const have = existsSync(UR) ? JSON.parse(readFileSync(UR, "utf8")) : {};
const missing = [...found.keys()].filter((t) => !(t in have));
console.log(`${found.size} texts · ${found.size - missing.length} translated · ${missing.length} missing`);
if (process.argv[2]) writeFileSync(process.argv[2], JSON.stringify(missing, null, 0));
