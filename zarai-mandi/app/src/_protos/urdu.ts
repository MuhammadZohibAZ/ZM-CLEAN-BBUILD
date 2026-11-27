// Urdu for the live app: every text the screens show is swapped for its Urdu (src/_protos/p4-ur.json) right in the
// page, while the screens themselves stay written in English. Numbers stay English digits; phone numbers, e-mails,
// IDs and references are left as they are. Taps keep resolving by the English text (enLabel).
// Missing texts: node scripts/urdu-strings.mjs lists what p4-ur.json does not cover yet.
import UR from "./p4-ur.json";

const DICT = UR as Record<string, string>;
const NUM = /\d[\d,]*(?:\.\d+)?/g; // keys swallow a comma after a number ("Rs {n} Fertilizer" for "Rs 100, Fertilizer"); fill() drops it
const template = (s: string) => s.replace(NUM, "{n}").replace(/\s+/g, " ").trim();
const skip = (s: string) => !/[A-Za-z]{2,}/.test(s) || /@/.test(s) || /^[A-Z0-9][A-Z0-9-]*\d[A-Z0-9-]*$/.test(s) || /^https?:/.test(s);
// lower-case lookups for texts that only differ in case
const LOWER = new Map(Object.entries(DICT).map(([k, v]) => [k.toLowerCase(), v]));

// put the English numbers back: {n} in order, or {1} {2}… by position (Urdu often reorders them)
function fill(ur: string, nums: string[]) {
  let i = 0;
  const clean = nums.map((n) => n.replace(/,$/, "")); // a comma that only followed the number (the Urdu has its own ،)
  return ur.replace(/\{(n|\d+)\}/g, (_, k: string) => (k === "n" ? clean[i++] : clean[Number(k) - 1]) ?? "");
}
function lookup(core: string): string | null {
  const nums = core.match(NUM) ?? [];
  const t = template(core);
  const ur = DICT[t] ?? LOWER.get(t.toLowerCase());
  if (ur !== undefined) return fill(ur, nums);
  return null;
}
// in a right-to-left line, "4,000 – 4,080", "0300 1234567", "+50" and "JC-2026-09-88342" would come out reversed
// ("4,080 – 4,000"): each number group, range, phone number, signed amount and code is kept left-to-right (LRI…PDI)
const LRI = String.fromCharCode(0x2066), PDI = String.fromCharCode(0x2069); // left-to-right isolate … pop
const NUM_RUN = /[+\-−]?•*\d[\d,.:]*%?(?:\s*[–\-×x/]\s*[+\-−]?\d[\d,.:]*%?|\s+\d[\d,.:]*%?)*/g;
const ISOLATED = new RegExp(`(${LRI}[^${PDI}]*${PDI})`); // a part already kept left-to-right
const CODE = /\b[A-Z]{2,}(?:-[A-Z0-9]+)+\b/g;
function keepLtr(s: string) {
  if (s.includes(LRI)) return s;
  return s.replace(CODE, (m) => LRI + m + PDI).split(ISOLATED).map((part, i) => (i % 2 ? part : part.replace(NUM_RUN, (m) => LRI + m + PDI))).join("");
}
/** the Urdu for one text (keeps its leading/trailing spaces); the English when there is none */
export function toUrdu(text: string): string {
  const core = text.trim();
  if (!core) return text;
  if (core === "اردو") return text.replace(core, "English"); // the language switch offers the other language
  if (core === "(مقامی)") return ""; // "Local (مقامی)" is already Urdu once translated
  if (/^\S+@\S+$|^https?:/.test(core)) return text; // e-mails and web addresses stay as they are
  if (skip(core)) return text.replace(core, /[A-Za-z0-9]/.test(core) && !core.includes(LRI) ? LRI + core + PDI : core); // no words to translate (numbers, codes, "3XX XXXXXXX"): keep the whole thing left-to-right
  let ur = lookup(core);
  // a line made of parts ("Wheat · Sent · 09:12"): each part on its own
  if (ur === null && /\s·\s/.test(core)) { const parts = core.split(/\s·\s/); const out = parts.map((p) => (skip(p) ? p : lookup(p))); if (out.every((p) => p !== null)) ur = out.join(" · "); }
  // "Maize, Rice still to send": each commodity name, then the phrase
  if (ur === null && / still to send$/.test(core)) { const names = core.replace(/ still to send$/, "").split(", ").map((n) => lookup(n)); if (names.every((n) => n !== null)) ur = names.join("، ") + " ابھی باقی"; }
  // "Grain · Sukkur, Fertilizer not sent yet today": each line name (and its parts), then the phrase
  if (ur === null && / not sent yet today$/.test(core)) { const names = core.replace(/ not sent yet today$/, "").split(", ").map((n) => lookup(n) ?? (n.includes(" · ") && n.split(" · ").every((p) => lookup(p) !== null) ? n.split(" · ").map((p) => lookup(p)).join(" · ") : null)); if (names.every((n) => n !== null)) ur = names.join("، ") + " آج ابھی نہیں بھیجے"; }
  if (ur === null && / ▾$/.test(core)) { const base = lookup(core.replace(/\s*▾$/, "")); if (base !== null) ur = base + "  ▾"; }
  if (ur === null) return text;
  // a result with no Urdu letters (codes, "3XX XXXXXXX") stays left-to-right as a whole
  return text.replace(core, URDU_CHAR.test(ur) ? keepLtr(ur) : LRI + ur + PDI);
}

// what React wrote (English) and what we wrote (Urdu), per text node
const ORIG = new WeakMap<Text, string>();
const MINE = new WeakMap<Text, string>();
const PH = "data-en-ph";

function runsOf(el: Element) {
  const runs: Text[][] = [];
  let cur: Text[] = [];
  for (const n of Array.from(el.childNodes)) {
    if (n.nodeType === 3) cur.push(n as Text);
    else if (cur.length) { runs.push(cur); cur = []; }
  }
  if (cur.length) runs.push(cur);
  return runs;
}
// Naskh letters look smaller than English letters at the same size: Urdu text is set a little larger so it reads easily
const URDU_CHAR = new RegExp("[" + String.fromCharCode(0x600) + "-" + String.fromCharCode(0x6ff) + "]"); // Arabic-script letters
const GROW = 1.06, FS = "data-ur-fs";
// the size an Urdu text gets from its English size: big headings and numbers are already large, so only body-size
// text gets the full boost (else banners swell); some Urdu faces draw small (Lateef, Naskh): the app sets a per-font
// boost; Urdu letters under 13px are hard to read
function urduSize(px: number) {
  const grow = (window as unknown as { __urGrow?: number }).__urGrow ?? GROW;
  return Math.max(13, px >= 22 ? px * Math.min(grow, 1 + (grow - 1) / 2) : px * grow);
}
// a short Urdu label (a button, a title, an amount) keeps to one line: the boost is taken back step by step, never
// below the English size (headings a little under it); longer texts may wrap like any paragraph
const ONE = "data-ur-one", SHORT = 60;
function linesOf(run: Text[]) {
  const last = run[run.length - 1];
  const rg = document.createRange(); rg.setStart(run[0], 0); rg.setEnd(last, last.data.length);
  let lines = 0, mid = -1e9;
  for (const x of Array.from(rg.getClientRects()).filter((r) => r.width > 1).sort((a, b) => a.top - b.top)) if (x.top > mid) { lines++; mid = x.top + x.height * 0.6; }
  return lines;
}
const RUNS = new WeakMap<HTMLElement, Text[]>();
// fitting waits for the frame (after every text of the screen is in): a few rounds, each one layout read for all of
// them then the writes, so a screen change never measures text by text (that made the app stutter)
const FIT = new Set<HTMLElement>();
let fitFrame = 0;
function queueFit(el: HTMLElement) { FIT.add(el); if (!fitFrame) fitFrame = requestAnimationFrame(runFits); }
function runFits() {
  fitFrame = 0;
  let todo = Array.from(FIT).filter((el) => el.isConnected && RUNS.get(el)?.[0]?.isConnected);
  FIT.clear();
  for (let round = 0; round < 3 && todo.length; round++) {
    // reads only: does it wrap, how wide is the text, how wide is its box
    const plan = todo.map((el) => {
      const run = RUNS.get(el)!, last = run[run.length - 1];
      const rg = document.createRange(); rg.setStart(run[0], 0); rg.setEnd(last, last.data.length);
      const rects = Array.from(rg.getClientRects()).filter((r) => r.width > 1);
      const text = rects.reduce((t, r) => t + r.width, 0);
      const box = (getComputedStyle(el).display === "inline" ? el.parentElement ?? el : el).clientWidth;
      return { el, wraps: linesOf(run) > 1, text, box };
    });
    todo = [];
    for (const { el, wraps, text, box } of plan) { // writes only
      if (!wraps || !text || !box) continue;
      const enPx = parseFloat(el.getAttribute(ONE) ?? "0"), floor = enPx >= 18 ? enPx * 0.85 : enPx;
      const px = parseFloat(el.style.fontSize || "0");
      if (!px || px <= floor) continue;
      // the size that fits the box in one go; a text that cannot fit even at the floor keeps its size and wraps
      const fit = round === 0 ? Math.floor(px * (box / text) * 0.97 * 2) / 2 : px - 0.5;
      if (fit < floor) continue;
      const v = Math.min(px, fit).toFixed(1) + "px";
      el.style.fontSize = v; el.setAttribute(FS, v);
      todo.push(el);
    }
  }
}
// what a pass found to size: each Urdu text's element (sized after all the texts are in: reads, then writes)
let toSize: HTMLElement[] = [];
function sizeAll() {
  const list = toSize.filter((el) => { const mine = el.getAttribute(FS); return !(mine && el.style.fontSize === mine); }); // React has not reset it
  toSize = [];
  const reads = list.map((el) => [el, parseFloat(getComputedStyle(el).fontSize)] as const); // one style pass for all
  for (const [el, px] of reads) {
    if (!px) continue;
    if (!el.hasAttribute("data-en-fs")) el.setAttribute("data-en-fs", el.style.fontSize);
    const v = urduSize(px).toFixed(1) + "px";
    el.style.fontSize = v; el.setAttribute(FS, v);
    const run = RUNS.get(el);
    if (run && run.map((t) => t.data).join("").replace(/[⁦-⁩]/g, "").trim().length <= SHORT) { el.setAttribute(ONE, String(Math.max(13, px))); queueFit(el); }
    else el.removeAttribute(ONE);
  }
}
function translateRun(run: Text[]) {
  const host = run[0].parentElement;
  const changed = run.some((t) => MINE.get(t) !== t.data);
  if (!changed) { if (host?.hasAttribute(FS) && host.style.fontSize !== host.getAttribute(FS)) toSize.push(host); return; } // nothing new (React may have reset the size)
  for (const t of run) if (MINE.get(t) !== t.data) ORIG.set(t, t.data); // React changed it: that is the new English
  const en = run.map((t) => ORIG.get(t) ?? t.data).join("");
  // an element can carry its own Urdu (data-ur) when the English alone is ambiguous (calendar letters T / S)
  // the English | اردو switch keeps both names; only the Today button (one language at a time) offers "English"
  const inSwitch = en.trim() === "اردو" && !!host?.closest("[data-unit]");
  const forced = host?.getAttribute("data-ur");
  // a custom Urdu value gets the same left-to-right care for its numbers ("2 / 4", "1,250")
  const ur = forced != null ? (URDU_CHAR.test(forced) ? keepLtr(forced) : LRI + forced + PDI) : inSwitch ? en : toUrdu(en);
  run.forEach((t, i) => { const v = i === 0 ? ur : ""; if (t.data !== v) t.data = v; MINE.set(t, v); });
  if (URDU_CHAR.test(ur) && host) {
    RUNS.set(host, run);
    if (host.hasAttribute(FS)) { if (host.hasAttribute(ONE)) queueFit(host); } // already sized: a new text may need fitting
    else toSize.push(host);
  }
}
const ARROWS = new Map([["m9 5 7 7-7 7", "m15 5-7 7 7 7"], ["m15 5-7 7 7 7", "m9 5 7 7-7 7"]]);
// one element: its own texts, a chevron's direction, an input's placeholder
function translateEl(el: Element) {
  if (el.tagName === "STYLE" || el.tagName === "SCRIPT") return;
  // forward/back chevrons point the other way in right-to-left: swap the drawing itself (transforms are not always repainted)
  if (el.tagName === "path") { const d = el.getAttribute("d") ?? ""; if (d !== el.getAttribute("data-sw") && ARROWS.has(d)) { el.setAttribute("data-d", d); el.setAttribute("data-sw", ARROWS.get(d)!); el.setAttribute("d", ARROWS.get(d)!); } return; }
  for (const run of runsOf(el)) translateRun(run);
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
    const ph = el.getAttribute("placeholder");
    if (ph && !el.hasAttribute(PH)) el.setAttribute(PH, ph);
    const en = el.getAttribute(PH);
    if (en) { const u = toUrdu(en); if (ph !== u) el.setAttribute("placeholder", u); }
    // numbers and phone numbers are typed left-to-right; Urdu text right-to-left
    const dir = en && URDU_CHAR.test(toUrdu(en)) ? "rtl" : "ltr";
    if (el.dir !== dir) el.dir = dir;
  }
}
function translateTree(root: Element) {
  translateEl(root);
  for (const el of Array.from(root.querySelectorAll("*"))) translateEl(el);
}
function restoreTree(root: Element) {
  // a run we blanked gets its English back in its first node
  for (const el of [root, ...Array.from(root.querySelectorAll("*"))]) for (const run of runsOf(el)) {
    if (!run.some((t) => ORIG.has(t))) continue;
    const en = run.map((t) => (MINE.get(t) === t.data ? ORIG.get(t) ?? t.data : t.data));
    run.forEach((t, i) => { t.data = en[i]; });
  }
  root.querySelectorAll<HTMLElement>(`[${FS}]`).forEach((el) => { el.style.fontSize = el.getAttribute("data-en-fs") ?? ""; el.removeAttribute(FS); el.removeAttribute("data-en-fs"); el.removeAttribute(ONE); });
  root.querySelectorAll("path[data-d]").forEach((p) => { p.setAttribute("d", p.getAttribute("data-d")!); p.removeAttribute("data-d"); p.removeAttribute("data-sw"); });
  root.querySelectorAll(`[${PH}]`).forEach((el) => { el.setAttribute("placeholder", el.getAttribute(PH)!); el.removeAttribute(PH); });
}

/** start translating everything inside root; returns a stop function that puts the English back */
export function startUrdu(root: Element) {
  let busy = false;
  // after the first full pass, only what changed is looked at (a counting number no longer re-reads the whole screen)
  const pass = (records?: MutationRecord[]) => {
    if (busy) return;
    busy = true;
    if (!records) translateTree(root);
    else {
      const deep = new Set<Element>(), shallow = new Set<Element>();
      for (const r of records) {
        if (r.type === "characterData") { const p = r.target.parentElement; if (p) shallow.add(p); }
        else if (r.type === "attributes") { if (r.target instanceof Element) shallow.add(r.target); }
        else { if (r.target instanceof Element) shallow.add(r.target); r.addedNodes.forEach((n) => { if (n instanceof Element) deep.add(n); else if (n.parentElement) shallow.add(n.parentElement); }); }
      }
      for (const el of deep) if (el.isConnected) translateTree(el);
      for (const el of shallow) if (el.isConnected) translateEl(el);
    }
    sizeAll();
    obs.takeRecords();
    busy = false;
  };
  const obs = new MutationObserver((records) => pass(records));
  pass();
  obs.observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["placeholder"] });
  // the Urdu web font is wider than the fallback it replaces: short texts are fitted again when it arrives
  const refit = () => root.querySelectorAll<HTMLElement>(`[${ONE}]`).forEach(queueFit);
  document.fonts.addEventListener("loadingdone", refit);
  document.fonts.ready.then(refit);
  return () => { obs.disconnect(); document.fonts.removeEventListener("loadingdone", refit); restoreTree(root); };
}

// for scripts/proto-flow.mjs (UR=1): taps find buttons by their English text
(window as unknown as { __enLabel?: typeof enLabel }).__enLabel = (el: HTMLElement) => enLabel(el);

/** the English text of a tappable element (its first line), as the taps and links know it */
export function enLabel(el: HTMLElement) {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let out = "", lastParent: Element | null = null;
  while (walker.nextNode()) {
    const t = walker.currentNode as Text;
    const s = MINE.get(t) === t.data ? ORIG.get(t) ?? t.data : t.data;
    if (!s) continue;
    // a new box (block, or a flex item) starts a new line, as innerText does
    if (lastParent && t.parentElement !== lastParent && out && getComputedStyle(t.parentElement!).display !== "inline") out += "\n";
    out += s;
    lastParent = t.parentElement;
  }
  return out.trim().split("\n")[0]?.trim().slice(0, 32) ?? "";
}
