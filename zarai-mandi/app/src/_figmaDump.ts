// Dev-only: walks a rendered rep screen and describes it as editable design layers
// (frames, text, vectors, images) for the Figma "Rep builder" plugin. Used by ?dump=1 in _rep-preview.html.

type RGBA = { r: number; g: number; b: number; a: number };
type Paint =
  | { type: "SOLID"; color: RGBA }
  | { type: "LINEAR" | "RADIAL"; stops: { pos: number; color: RGBA }[]; transform: number[][] }
  | { type: "IMAGE"; data: string; fit: "FILL" | "FIT" };
type Shadow = { inset: boolean; x: number; y: number; blur: number; spread: number; color: RGBA };
export type DumpNode =
  | { kind: "frame"; name: string; x: number; y: number; w: number; h: number; fills: Paint[]; radius: number[]; border?: { w: number[]; color: RGBA }; shadows: Shadow[]; opacity: number; blend?: string; clip: boolean; scroll: "VERTICAL" | "HORIZONTAL" | null; link?: string; to?: string; fill?: string; opt?: number; field?: Field; url?: string; children: DumpNode[] }
  | { kind: "text"; name: string; x: number; y: number; w: number; h: number; chars: string; family: string; weight: number; size: number; lineHeight: number; letterSpacing: number; color: RGBA; align: "LEFT" | "CENTER" | "RIGHT"; wrap: boolean; opacity: number }
  | { kind: "states"; name: string; x: number; y: number; w: number; h: number; toggle: boolean; options: number; states: DumpNode[]; opacity: number }
  | { kind: "svg"; name: string; x: number; y: number; w: number; h: number; svg: string; opacity: number }
  | { kind: "image"; name: string; x: number; y: number; w: number; h: number; data: string; radius: number[]; fit: "FILL" | "FIT"; opacity: number };

const r2 = (n: number) => Math.round(n * 100) / 100;
// a field the Figma prototype makes workable: typed with a keypad, picked from a sheet, or stepped with − / +
type Field = { type: string; label: string; options?: string[]; min?: number; max?: number; step?: number; unit?: string };
function fieldOf(el: Element): Field | undefined {
  const type = el.getAttribute("data-field");
  if (!type) return undefined;
  const num = (a: string) => (el.hasAttribute(a) ? Number(el.getAttribute(a)) : undefined);
  let options: string[] | undefined;
  try { options = el.hasAttribute("data-options") ? JSON.parse(el.getAttribute("data-options")!) : undefined; } catch { options = undefined; }
  return { type, label: el.getAttribute("data-field-label") ?? "", options, min: num("data-min"), max: num("data-max"), step: num("data-step"), unit: el.getAttribute("data-unit-text") ?? undefined };
}

function color(css: string): RGBA | null {
  const m = css.match(/rgba?\(([^)]+)\)/);
  if (!m) return null;
  const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
  return { r: p[0] / 255, g: p[1] / 255, b: p[2] / 255, a: p[3] ?? 1 };
}

// split a CSS list on top-level commas
function splitTop(s: string): string[] {
  const out: string[] = [];
  let depth = 0, cur = "";
  for (const ch of s) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) { out.push(cur.trim()); cur = ""; } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

function stopsOf(parts: string[]): { pos: number; color: RGBA }[] {
  const stops = parts.map((p) => {
    const c = color(p);
    const pos = p.replace(/rgba?\([^)]*\)/, "").match(/(-?[\d.]+)%/);
    return { color: c ?? { r: 0, g: 0, b: 0, a: 0 }, pos: pos ? Number(pos[1]) / 100 : NaN };
  });
  stops.forEach((s, i) => { if (Number.isNaN(s.pos)) s.pos = stops.length === 1 ? 0 : i / (stops.length - 1); });
  return stops.map((s) => ({ ...s, pos: Math.min(1, Math.max(0, s.pos)) }));
}

// CSS linear-gradient angle -> Figma gradientTransform for a w x h box
function linearTransform(deg: number, w: number, h: number): number[][] {
  const a = (deg * Math.PI) / 180;
  const dx = Math.sin(a), dy = -Math.cos(a);
  const L = Math.abs(w * dx) + Math.abs(h * dy) || 1;
  const cx = w / 2, cy = h / 2;
  const sx = cx - (dx * L) / 2, sy = cy - (dy * L) / 2;
  return [
    [(w * dx) / L, (h * dy) / L, -(sx * dx + sy * dy) / L],
    [(-w * dy) / L, (h * dx) / L, 0.5 - (cx * -dy + cy * dx) / L],
  ];
}

function gradient(css: string, w: number, h: number): Paint | null {
  const lin = css.match(/^linear-gradient\((.*)\)$/s);
  if (lin) {
    const parts = splitTop(lin[1]);
    let deg = 180;
    if (/deg$/.test(parts[0])) deg = parseFloat(parts.shift()!);
    else if (/^to /.test(parts[0])) {
      const dir = parts.shift()!;
      deg = { "to top": 0, "to right": 90, "to bottom": 180, "to left": 270, "to top right": 45, "to bottom right": 135, "to bottom left": 225, "to top left": 315 }[dir] ?? 180;
    }
    return { type: "LINEAR", stops: stopsOf(parts), transform: linearTransform(deg, w, h) };
  }
  const rad = css.match(/^radial-gradient\((.*)\)$/s);
  if (rad) {
    const parts = splitTop(rad[1]);
    if (!color(parts[0])) parts.shift();
    return { type: "RADIAL", stops: stopsOf(parts), transform: [[1, 0, 0], [0, 1, 0]] };
  }
  return null;
}

function shadows(css: string): Shadow[] {
  if (!css || css === "none") return [];
  return splitTop(css).map((s) => {
    const c = color(s) ?? { r: 0, g: 0, b: 0, a: 0.2 };
    const nums = s.replace(/rgba?\([^)]*\)/, "").match(/-?[\d.]+px|-?[\d.]+(?=\s|$)/g)?.map(parseFloat) ?? [];
    return { inset: /inset/.test(s), x: nums[0] ?? 0, y: nums[1] ?? 0, blur: nums[2] ?? 0, spread: nums[3] ?? 0, color: c };
  });
}

async function toDataUrl(src: string): Promise<string | null> {
  try {
    const blob = await (await fetch(src, { signal: AbortSignal.timeout(4000) })).blob();
    return await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result)); fr.readAsDataURL(blob); });
  } catch { return null; }
}

// draws the (eagerly loaded) image onto a canvas: PNG bytes Figma can take, no refetch
async function imgData(img: HTMLImageElement): Promise<string | null> {
  const src = img.currentSrc || img.src;
  if (/^data:image\/(png|jpeg|svg)/.test(src)) return src;
  if (/\.svg(\?|$)/.test(src)) return toDataUrl(src);
  if (!img.complete || !img.naturalWidth) {
    img.loading = "eager";
    await Promise.race([img.decode().catch(() => {}), new Promise((r) => setTimeout(r, 3000))]);
  }
  if (!img.naturalWidth) return null;
  // brand assets (data-hires) stay sharp; product icons are small so 240px is plenty
  const scale = Math.min(1, (img.hasAttribute("data-hires") ? 1200 : 240) / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(img.naturalWidth * scale));
  c.height = Math.max(1, Math.round(img.naturalHeight * scale));
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL("image/png");
}

function nameOf(el: Element): string {
  const aria = el.getAttribute("aria-label");
  if (aria) return aria;
  const tag = el.tagName.toLowerCase();
  const txt = (el as HTMLElement).innerText?.trim().split("\n")[0]?.slice(0, 32);
  if ((tag === "button" || tag === "a") && txt) return `${tag} · ${txt}`;
  const cls = typeof el.className === "string" ? el.className.split(/\s+/).find((c) => /^(rep-|zm-)/.test(c)) : undefined;
  return cls ?? tag;
}

const family = (css: string) => {
  const f = css.toLowerCase();
  if (f.startsWith("'noto sans arabic'") || f.startsWith('"noto sans arabic"') || f.startsWith("noto sans arabic")) return "Noto Sans Arabic";
  // brand: Montserrat is the primary face (the live app still loads Poppins, which maps to Montserrat in Figma)
  if ((f.includes("poppins") || f.includes("montserrat")) && !f.startsWith("'inter'") && !f.startsWith('"inter"') && !f.startsWith("inter")) return "Montserrat";
  return "Inter";
};

export async function dumpScreen(root: HTMLElement): Promise<DumpNode> {
  // controls with states: each option button gets its index inside its control
  const units: { el: Element; node: DumpNode }[] = [];
  const optIndex = new WeakMap<Element, number>();
  const optionsOf = (u: Element) => (u.matches("button[data-local]") ? [u] : Array.from(u.querySelectorAll("button[data-local]")));
  root.querySelectorAll("[data-unit]").forEach((u) => { if (!u.closest("[data-nolinks]")) optionsOf(u).forEach((b, k) => optIndex.set(b, k)); });
  const base = root.getBoundingClientRect();
  const rel = (r: DOMRect) => ({ x: r2(r.left - base.left), y: r2(r.top - base.top), w: r2(r.width), h: r2(r.height) });

  async function walk(el: Element, into: DumpNode[], inUnit = false): Promise<void> {
    const cs = getComputedStyle(el);
    if (cs.display === "none" || cs.visibility === "hidden" || Number(cs.opacity) === 0) return;
    const rect = el.getBoundingClientRect();
    const box = rel(rect);
    const opacity = Number(cs.opacity);
    const tag = el.tagName.toLowerCase();

    // a control with states (switch, tick, choice, tabs): its looks are recorded after the main walk
    if (!inUnit && el.hasAttribute("data-unit") && !el.closest("[data-nolinks]")) {
      const first: DumpNode[] = [];
      await walk(el, first, true);
      const node: DumpNode = { kind: "states", name: "control · " + el.getAttribute("data-unit"), ...box, toggle: false, options: 0, states: first, opacity };
      into.push(node);
      units.push({ el, node });
      return;
    }

    // a 3D / motion moment: use its pre-rendered GIF (scripts/proto-gifs.mjs), padded like the render
    const gif = el.getAttribute("data-gif");
    if (gif) {
      const data = await toDataUrl(`/_figma/gifs/${gif}.gif`);
      if (data && data.startsWith("data:image/gif")) {
        const pad = Number(el.getAttribute("data-gif-pad") ?? 0);
        into.push({ kind: "image", name: `${gif} (animated)`, x: r2(box.x - pad), y: r2(box.y - pad), w: r2(box.w + pad * 2), h: r2(box.h + pad * 2), data, radius: [0, 0, 0, 0], fit: "FILL", opacity });
        // keep the buttons inside it tappable: invisible hotspots on top of the GIF
        for (const b of Array.from(el.querySelectorAll("button, a"))) {
          const bb = rel(b.getBoundingClientRect());
          into.push({ kind: "frame", name: `hotspot · ${nameOf(b)}`, ...bb, fills: [], radius: [0, 0, 0, 0], shadows: [], opacity: 1, clip: false, scroll: null, link: nameOf(b), children: [] });
        }
        return;
      }
    }

    if (tag === "svg") {
      if (box.w < 1 || box.h < 1) return;
      const clone = el.cloneNode(true) as SVGElement;
      clone.setAttribute("width", String(box.w));
      clone.setAttribute("height", String(box.h));
      clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
      clone.removeAttribute("class");
      clone.removeAttribute("style");
      const svg = clone.outerHTML.replace(/currentColor/g, cs.color);
      into.push({ kind: "svg", name: el.getAttribute("aria-label") ?? "icon", ...box, svg, opacity });
      return;
    }
    // a real input: its value (or placeholder) becomes editable text in Figma
    if (tag === "input" || tag === "textarea" || tag === "select") {
      const inp = el as HTMLInputElement;
      const val = tag === "select" ? ((el as HTMLSelectElement).selectedOptions[0]?.text ?? "") + "  ▾" : inp.value || inp.placeholder;
      if (val && box.w > 0) {
        const size = parseFloat(cs.fontSize);
        const lh = cs.lineHeight === "normal" ? size * 1.25 : parseFloat(cs.lineHeight);
        const c = color(cs.color) ?? { r: 0, g: 0, b: 0, a: 1 };
        const align = cs.textAlign === "right" || cs.textAlign === "end" ? "RIGHT" : cs.textAlign === "center" ? "CENTER" : "LEFT";
        into.push({ kind: "text", name: inp.value ? "value" : "placeholder", x: box.x, y: r2(box.y + (box.h - lh) / 2), w: box.w, h: r2(lh), chars: val, family: family(cs.fontFamily), weight: Number(cs.fontWeight) || 400, size, lineHeight: r2(lh), letterSpacing: 0, color: inp.value ? c : { ...c, a: c.a * 0.45 }, align, wrap: true, opacity: 1 });
      }
      return;
    }
    if (tag === "img") {
      const data = await imgData(el as HTMLImageElement);
      if (data) into.push({ kind: "image", name: (el as HTMLImageElement).alt || "image", ...box, data, radius: radii(cs), fit: cs.objectFit === "contain" ? "FIT" : "FILL", opacity });
      return;
    }

    const fills: Paint[] = [];
    const bg = color(cs.backgroundColor);
    if (bg && bg.a > 0) fills.push({ type: "SOLID", color: bg });
    if (cs.backgroundImage && cs.backgroundImage !== "none") {
      for (const layer of splitTop(cs.backgroundImage).reverse()) {
        const g = gradient(layer, box.w, box.h);
        if (g) fills.push(g);
        const url = layer.match(/^url\("?([^")]+)"?\)$/);
        if (url) { const data = await toDataUrl(url[1]); if (data) fills.push({ type: "IMAGE", data, fit: "FILL" }); }
      }
    }
    const bw = [cs.borderTopWidth, cs.borderRightWidth, cs.borderBottomWidth, cs.borderLeftWidth].map(parseFloat);
    const bc = color(cs.borderTopColor) ?? color(cs.borderBottomColor);
    const sideColors = [cs.borderTopColor, cs.borderRightColor, cs.borderBottomColor, cs.borderLeftColor];
    const firstSide = bw.findIndex((w) => w > 0);
    const borderColor = firstSide >= 0 ? color(sideColors[firstSide]) : bc;
    const border = bw.some((w) => w > 0) && borderColor && borderColor.a > 0 ? { w: bw, color: borderColor } : undefined;
    const sh = shadows(cs.boxShadow);
    const clip = ["hidden", "auto", "scroll", "clip"].includes(cs.overflowX) || ["hidden", "auto", "scroll", "clip"].includes(cs.overflowY);
    const he = el as HTMLElement;
    const scroll = cs.overflowY === "auto" || cs.overflowY === "scroll" ? (he.scrollHeight > he.clientHeight + 1 ? "VERTICAL" : null) : cs.overflowX === "auto" || cs.overflowX === "scroll" ? (he.scrollWidth > he.clientWidth + 1 ? "HORIZONTAL" : null) : null;
    // screens drawn under a sheet/dialog/toast keep their look but not their taps
    const clickable = (tag === "button" || tag === "a" || el.hasAttribute("data-to")) && !el.closest("[data-nolinks]") && !el.hasAttribute("data-local"); // data-local = works on the screen (switch, choice), not navigation
    const paints = fills.length > 0 || !!border || sh.length > 0;

    let target = into;
    if (paints || clip || clickable || optIndex.has(el) || opacity < 1 || cs.mixBlendMode !== "normal" || el === root || el.hasAttribute("data-field")) {
      const nm = nameOf(el);
      const node: DumpNode = { kind: "frame", name: el === root ? "screen" : scroll ? "scroll area" : el.closest("[data-nolinks]") ? nm.replace(/^button · /, "") : nm, ...box, fills, radius: radii(cs), border, shadows: sh, opacity, blend: cs.mixBlendMode !== "normal" ? cs.mixBlendMode.toUpperCase().replace(/-/g, "_") : undefined, clip, scroll, link: clickable ? nameOf(el) : undefined, opt: optIndex.get(el), to: clickable ? el.getAttribute("data-to") ?? undefined : undefined, fill: clickable ? el.getAttribute("data-fill") ?? undefined : undefined, field: el.closest("[data-nolinks]") ? undefined : fieldOf(el), url: clickable && tag === "a" && /^https?:/.test(el.getAttribute("href") ?? "") ? el.getAttribute("href")! : undefined, children: [] };
      into.push(node);
      target = node.children;
    }

    // neighbouring text pieces ({count} + " ITEM" + "S" in JSX) become ONE text layer, so Figma keeps their spacing
    const kids: (Element | Text[])[] = [];
    for (const child of Array.from(el.childNodes)) {
      if (child.nodeType === Node.TEXT_NODE) { const last = kids[kids.length - 1]; if (Array.isArray(last)) last.push(child as Text); else kids.push([child as Text]); }
      else if (child.nodeType === Node.ELEMENT_NODE) kids.push(child as Element);
    }
    for (const child of kids) {
      if (Array.isArray(child)) {
        const raw = child.map((t) => t.textContent ?? "").join("");
        if (!raw.trim()) continue;
        const range = document.createRange();
        const pre = /pre/.test(cs.whiteSpace), first = child.find((t) => /\S/.test(t.textContent ?? "")), last = [...child].reverse().find((t) => /\S/.test(t.textContent ?? ""));
        if (!first || !last) continue;
        const firstText = first.textContent ?? "", lastText = last.textContent ?? "";
        const s0 = Math.max(0, firstText.search(/\S/)), e0 = Math.max(0, lastText.replace(/\s+$/, "").length);
        // an edge space the browser actually draws (e.g. " · 1 waiting" right after "2 sent") is kept; collapsed ones are not
        const drawn = (t: Text, a: number, b: number) => { if (a >= b) return false; const q = document.createRange(); q.setStart(t, a); q.setEnd(t, b); return Array.from(q.getClientRects()).some((x) => x.width > 0.5); };
        const keepLead = !pre && drawn(first, 0, s0), keepTrail = !pre && drawn(last, e0, lastText.length);
        range.setStart(first, pre || keepLead ? 0 : s0);
        range.setEnd(last, pre || keepTrail ? lastText.length : e0);
        const rects = Array.from(range.getClientRects()).filter((r) => r.width > 0);
        if (!rects.length) continue;
        const r = range.getBoundingClientRect();
        const tb = rel(r);
        const size = parseFloat(cs.fontSize);
        const lineTops = new Set(rects.map((x) => Math.round(x.top)));
        const lines = lineTops.size;
        const lh = cs.lineHeight === "normal" ? size * 1.25 : parseFloat(cs.lineHeight);
        const perLine = tb.h / lines;
        let chars = raw.replace(/\s+/g, " ");
        if (!pre) chars = (keepLead ? " " : "") + chars.trim() + (keepTrail ? " " : "");
        if (cs.textTransform === "uppercase") chars = chars.toUpperCase();
        // text the browser cuts with "…" (text-overflow: ellipsis): export the cut text, as wide as the box shows it
        // (the "…" can be set on the text's box or on a box around it)
        let ell: HTMLElement | null = el as HTMLElement;
        for (let up = 0; ell && up < 3 && getComputedStyle(ell).textOverflow !== "ellipsis"; up++) ell = ell.parentElement;
        const ecs = ell ? getComputedStyle(ell) : null;
        if (lines === 1 && ell && ecs && ecs.textOverflow === "ellipsis" && ell.scrollWidth > ell.clientWidth + 1) {
          const box = ell.getBoundingClientRect();
          const avail = box.right - parseFloat(ecs.paddingRight) - parseFloat(ecs.borderRightWidth) - r.left;
          const ctx = document.createElement("canvas").getContext("2d")!;
          ctx.font = cs.font;
          const fits = (s: string) => ctx.measureText(s).width <= avail;
          if (!fits(chars)) {
            let lo = 0, hi = chars.length;
            while (lo < hi) { const m = Math.ceil((lo + hi) / 2); if (fits(chars.slice(0, m).trimEnd() + "…")) lo = m; else hi = m - 1; }
            chars = chars.slice(0, lo).trimEnd() + "…";
            tb.w = r2(Math.min(tb.w, avail));
          }
        }
        const c = color(cs.color) ?? { r: 0, g: 0, b: 0, a: 1 };
        const align = cs.textAlign === "center" ? "CENTER" : cs.textAlign === "right" || (cs.textAlign === "end" && cs.direction === "ltr") ? "RIGHT" : "LEFT";
        target.push({
          kind: "text", name: el.hasAttribute("data-field-value") ? "value" : chars.slice(0, 40), x: tb.x, y: r2(tb.y - (lh - perLine) / 2), w: r2(tb.w + 1), h: r2(lh * lines), chars,
          family: family(cs.fontFamily), weight: Number(cs.fontWeight) || 400, size, lineHeight: r2(lh), letterSpacing: cs.letterSpacing === "normal" ? 0 : parseFloat(cs.letterSpacing),
          color: c, align: lines > 1 ? (align === "LEFT" ? "LEFT" : align) : "LEFT", wrap: lines > 1, opacity: 1,
        });
      } else {
        await walk(child, target);
      }
    }
  }

  function radii(cs: CSSStyleDeclaration): number[] {
    return [cs.borderTopLeftRadius, cs.borderTopRightRadius, cs.borderBottomRightRadius, cs.borderBottomLeftRadius].map((v) => parseFloat(v) || 0);
  }

  // a full-cover opaque layer (a sub-page drawn over its tab) hides everything before it: drop those layers
  const covers = (a: DumpNode, b: DumpNode) => a.x <= b.x + 0.5 && a.y <= b.y + 0.5 && a.x + a.w >= b.x + b.w - 0.5 && a.y + a.h >= b.y + b.h - 0.5;
  const opaque = (n: DumpNode) => n.kind === "frame" && n.opacity === 1 && n.fills.some((f) => f.type === "SOLID" && f.color.a === 1);
  function prune(n: DumpNode) {
    if (n.kind !== "frame") return;
    let last = -1;
    n.children.forEach((c, i) => { if (opaque(c) && covers(c, n)) last = i; });
    if (last > 0) n.children = n.children.slice(last);
    n.children.forEach(prune);
  }

  const out: DumpNode[] = [];
  await walk(root, out);
  // tap each control in the page and record every look it can take
  const tick = () => new Promise((res) => setTimeout(res, 160));
  for (const { el, node } of units) {
    if (node.kind !== "states") continue;
    const opts = optionsOf(el);
    if (!opts.length) continue;
    if (opts.length === 1) {
      (opts[0] as HTMLElement).click(); await tick();
      const on: DumpNode[] = []; await walk(el, on, true);
      (opts[0] as HTMLElement).click(); await tick();
      node.states.push(...on); node.toggle = true; node.options = 1;
    } else {
      for (const o of opts) { (o as HTMLElement).click(); await tick(); const st: DumpNode[] = []; await walk(el, st, true); node.states.push(...st); }
      node.options = opts.length;
    }
  }
  prune(out[0]);
  return out[0];
}
