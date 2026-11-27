// Alignment & spacing audit for the redesign prototypes (src/_protos). Loads every screen in headless Chrome
// and reports: overflow past the screen, off-gutter blocks, clipped/ellipsised text, unexpected wraps,
// overlapping siblings, small tap targets, tiny text and uneven vertical gaps in stacks.
// Usage: node scripts/proto-audit.mjs p4
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const KEYS = ["obLang", "obRole", "obReg", "obOtp", "obProfile", "obPending", "home", "homeDraft", "forms", "earnings", "profile", "form", "videos", "edit", "terms", "deactivate", "addCommodity"];
const PORT = 9334;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// runs inside the page
function audit() {
  const root = [...document.getElementById("preview").children].find((c) => c.tagName === "DIV");
  const R = root.getBoundingClientRect();
  const out = [];
  const label = (el) => (el.getAttribute("aria-label") || el.innerText || el.tagName).trim().split("\n")[0].slice(0, 30);
  const visible = (el) => { const cs = getComputedStyle(el); return cs.display !== "none" && cs.visibility !== "hidden" && Number(cs.opacity) > 0; };
  const inHScroll = (el) => { for (let p = el.parentElement; p && p !== root; p = p.parentElement) { const cs = getComputedStyle(p); if ((cs.overflowX === "auto" || cs.overflowX === "scroll") && p.scrollWidth > p.clientWidth + 1) return true; } return false; };
  const clippedBy = (el) => { for (let p = el.parentElement; p && p !== root; p = p.parentElement) { const cs = getComputedStyle(p); if (cs.overflowX !== "visible") return p; } return null; };
  const all = [...root.querySelectorAll("*")].filter((el) => !(el instanceof SVGElement && el.tagName !== "svg") && visible(el));

  for (const el of all) {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    const x = r.left - R.left, right = r.right - R.left;
    const cs = getComputedStyle(el);
    // 1. past the screen edge (not inside a horizontal scroller, not deliberately clipped)
    if ((x < -0.5 || right > 400.5) && !inHScroll(el) && cs.position !== "absolute" && !clippedBy(el)) out.push(["overflow", label(el), `x ${x.toFixed(1)}→${right.toFixed(1)}`]);
    // 2. text that is cut off
    const hasText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (hasText) {
      if (el.scrollWidth > el.clientWidth + 1 && cs.overflowX !== "visible") out.push(["clipped text", label(el), `${el.scrollWidth} > ${el.clientWidth}`]);
      const fs = parseFloat(cs.fontSize);
      if (fs < 11) out.push(["tiny text", label(el), `${fs}px`]);
      // short labels (≤ 3 words) whose text actually breaks onto 2+ lines
      const txt = el.textContent.trim();
      // lines of the text itself (an icon beside the text is not a second line)
      const tops = new Set();
      for (const t of [...el.childNodes].filter((c) => c.nodeType === 3 && c.textContent.trim())) {
        const range = document.createRange();
        range.selectNodeContents(t);
        for (const q of range.getClientRects()) if (q.width > 1) tops.add(Math.round(q.top / 4));
      }
      const lines = tops.size;
      if (lines > 1 && txt.split(/\s+/).length <= 3) out.push(["wraps", label(el), `"${txt}" on ${lines} lines`]);
      // text overflowing its parent box horizontally
      const pr = el.parentElement.getBoundingClientRect();
      if (r.right > pr.right + 1 && !inHScroll(el) && getComputedStyle(el.parentElement).overflowX === "visible") out.push(["text past box", label(el), `${(r.right - pr.right).toFixed(1)}px`]);
    }
    // 2b. a box sticking out past its parent's padding (e.g. two inputs wider than their card)
    const par = el.parentElement, pcs = par && getComputedStyle(par);
    if (par && par !== root && cs.position !== "absolute" && cs.position !== "fixed" && pcs.overflowX === "visible" && !inHScroll(el) && !(el instanceof SVGElement)) {
      const pr2 = par.getBoundingClientRect(), padR = parseFloat(pcs.paddingRight) + parseFloat(pcs.borderRightWidth), padL = parseFloat(pcs.paddingLeft) + parseFloat(pcs.borderLeftWidth);
      if (r.right > pr2.right - padR + 1.5 && pr2.width > 40) out.push(["past padding", label(el), `${(r.right - (pr2.right - padR)).toFixed(1)}px right`]);
      if (r.left < pr2.left + padL - 1.5 && pr2.width > 40 && parseFloat(cs.marginLeft) >= 0) out.push(["past padding", label(el), `${((pr2.left + padL) - r.left).toFixed(1)}px left`]);
    }
    // 3. tap targets
    if ((el.tagName === "BUTTON" || el.tagName === "A") && (r.height < 32 || r.width < 32)) out.push(["small tap", label(el), `${Math.round(r.width)}×${Math.round(r.height)}`]);
  }

  // 4. overlapping in-flow siblings
  for (const el of all) {
    const kids = [...el.children].filter((k) => visible(k) && !["absolute", "fixed"].includes(getComputedStyle(k).position) && !(k instanceof SVGElement));
    for (let i = 0; i < kids.length; i++)
      for (let j = i + 1; j < kids.length; j++) {
        const a = kids[i].getBoundingClientRect(), b = kids[j].getBoundingClientRect();
        const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left), oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (ox > 1 && oy > 1 && a.width && b.width) out.push(["overlap", `${label(kids[i])} × ${label(kids[j])}`, `${ox.toFixed(0)}×${oy.toFixed(0)}`]);
      }
  }

  // 5. gutters: left edges of blocks that start near the screen edge
  const lefts = {};
  for (const el of all) {
    if (inHScroll(el)) continue;
    const r = el.getBoundingClientRect();
    const x = Math.round(r.left - R.left), w = r.width;
    if (x > 6 && x < 34 && w > 160) lefts[x] = (lefts[x] || 0) + 1;
  }
  out.push(["gutters", Object.entries(lefts).sort((a, b) => b[1] - a[1]).map(([x, n]) => `${x}px×${n}`).join(" "), ""]);

  // 6. uneven gaps inside vertical stacks (3+ children of similar kind)
  for (const el of all) {
    const cs = getComputedStyle(el);
    if (!(cs.display === "flex" && cs.flexDirection === "column") && cs.display !== "block") continue;
    const kids = [...el.children].filter((k) => visible(k) && getComputedStyle(k).position !== "absolute" && k.getBoundingClientRect().height > 20);
    if (kids.length < 3) continue;
    const rs = kids.map((k) => k.getBoundingClientRect());
    if (rs.some((r, i) => i && Math.abs(r.left - rs[0].left) > 1)) continue; // not a vertical stack
    const gaps = rs.slice(1).map((r, i) => Math.round(r.top - rs[i].bottom));
    const kinds = new Set(kids.map((k) => k.tagName + (k.getAttribute("style") || "").slice(0, 40)));
    if (kinds.size === 1 && Math.max(...gaps) - Math.min(...gaps) > 2) out.push(["uneven gaps", label(el), gaps.join(",")]);
  }
  return out;
}

const chrome = spawn("C:/Program Files/Google/Chrome/Application/chrome.exe", ["--headless=new", "--disable-gpu", `--remote-debugging-port=${PORT}`, "--window-size=400,817", `--user-data-dir=${mkdtempSync(join(tmpdir(), "audit-"))}`, "about:blank"], { stdio: "ignore" });
let ok;
for (let i = 0; i < 50 && !ok; i++) { await sleep(200); ok = await fetch(`http://127.0.0.1:${PORT}/json/version`).then((r) => r.ok).catch(() => false); }
try {
  for (const proto of process.argv.slice(2)) {
    console.log(`\n══ ${proto} ══`);
    // P4: every exported screen (states, groups, product cards), each at full length so scrolled content is checked too
    const keys = proto === "p4" ? JSON.parse(readFileSync(new URL("../public/_figma/p4/index.json", import.meta.url), "utf8")).filter((s) => !s.sheet && s.group !== "full").map((s) => s.key) : KEYS;
    for (const key of keys) {
      const t = await fetch(`http://127.0.0.1:${PORT}/json/new?${encodeURIComponent(`http://localhost:8445/_rep-preview.html?proto=${proto}&screen=${key}${proto === "p4" ? "&tall=1" : ""}`)}`, { method: "PUT" }).then((r) => r.json());
      const ws = new WebSocket(t.webSocketDebuggerUrl);
      await new Promise((r) => ws.addEventListener("open", r, { once: true }));
      let n = 0;
      const ev = (expr) => new Promise((r) => { const id = ++n; const h = (e) => { const m = JSON.parse(e.data); if (m.id === id) { ws.removeEventListener("message", h); r(m); } }; ws.addEventListener("message", h); ws.send(JSON.stringify({ id, method: "Runtime.evaluate", params: { expression: expr, returnByValue: true } })); });
      // wait until the screen has rendered, then let entrance motion settle
      for (let i = 0; i < 40; i++) { const m = await ev(`!!(document.getElementById("preview") && [...document.getElementById("preview").children].find((c) => c.tagName === "DIV"))`); if (m.result?.result?.value) break; await sleep(250); }
      await sleep(1400);
      const res = await ev(`(${audit})()`);
      ws.close();
      await fetch(`http://127.0.0.1:${PORT}/json/close/${t.id}`).catch(() => {});
      const rows = res.result?.result?.value ?? [["error", JSON.stringify(res.result?.exceptionDetails?.exception?.description ?? res).slice(0, 200), ""]];
      const issues = rows.filter((r) => r[0] !== "gutters");
      const gut = rows.find((r) => r[0] === "gutters");
      console.log(`■ ${key}  gutters: ${gut?.[1] || "-"}${issues.length ? "" : "  ✓"}`);
      const seen = new Set();
      for (const [kind, what, detail] of issues) { const k = kind + what + detail; if (seen.has(k)) continue; seen.add(k); console.log(`   ${kind.padEnd(14)} ${what}  ${detail}`); }
    }
  }
} finally {
  chrome.kill();
}
