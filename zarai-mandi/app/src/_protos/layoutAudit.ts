// Layout audit for the live app (?audit=1): measures the screen once it has settled and lists text that is cut off,
// sticks out of the phone, or overlaps other text. scripts/layout-audit.mjs runs it on every screen, English and Urdu.
export function layoutAudit(root: HTMLElement): string[] {
  const box = root.getBoundingClientRect();
  const issues: string[] = [];
  const label = (el: Element) => (el.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 40);
  const visible = (el: Element) => {
    for (let e: Element | null = el; e && e !== root; e = e.parentElement) {
      const cs = getComputedStyle(e);
      if (cs.display === "none" || cs.visibility === "hidden" || Number(cs.opacity) === 0) return false;
    }
    return true;
  };
  // a sheet or dialog is open: the screen behind it does not count
  const behind = (el: Element) => !!el.closest("[data-nolinks]") && !!root.querySelector("[data-nolinks]");
  // the part of a text line you can actually see: inside every box that clips or scrolls it
  const clipOf = (el: Element) => { let c = { l: box.left, t: box.top, r: box.right, b: box.bottom }; for (let e = el.parentElement; e && e !== root; e = e.parentElement) { const cs = getComputedStyle(e); if (cs.overflowX !== "visible" || cs.overflowY !== "visible") { const r = e.getBoundingClientRect(); c = { l: Math.max(c.l, r.left), t: Math.max(c.t, r.top), r: Math.min(c.r, r.right), b: Math.min(c.b, r.bottom) }; } } return c; };
  const leaves: { el: HTMLElement; rects: DOMRect[] }[] = [];
  for (const el of Array.from(root.querySelectorAll<HTMLElement>("*"))) {
    const texts = Array.from(el.childNodes).filter((n) => n.nodeType === 3 && (n as Text).data.trim());
    if (!texts.length || !visible(el) || behind(el)) continue;
    const rects: DOMRect[] = [];
    for (const t of texts) { const r = document.createRange(); r.selectNodeContents(t); rects.push(...Array.from(r.getClientRects()).filter((x) => x.width > 1 && x.height > 1)); }
    if (!rects.length) continue;
    const c = clipOf(el);
    const seen = rects.map((r) => new DOMRect(Math.max(r.left, c.l), Math.max(r.top, c.t), Math.min(r.right, c.r) - Math.max(r.left, c.l), Math.min(r.bottom, c.b) - Math.max(r.top, c.t))).filter((r) => r.width > 1 && r.height > 1);
    if (seen.length) leaves.push({ el, rects: seen });
    // cut off: the text is wider than its box and the box hides the rest (ellipsis or clipping)
    for (let e: HTMLElement | null = el; e && e !== root; e = e.parentElement) {
      const cs = getComputedStyle(e);
      if (cs.overflowX === "hidden" || cs.overflowX === "clip" || cs.textOverflow === "ellipsis") {
        const er = e.getBoundingClientRect();
        if (rects.some((r) => r.left < er.left - 1 || r.right > er.right + 1) || (cs.textOverflow === "ellipsis" && e.scrollWidth > e.clientWidth + 2)) issues.push(`cut off: "${label(el)}"`);
        break;
      }
      if (cs.overflowX !== "visible") break;
    }
    // sticks out of the phone sideways
    for (const r of rects) if (r.left < box.left - 1 || r.right > box.right + 1) { issues.push(`outside the screen: "${label(el)}"`); break; }
  }
  // dropdowns draw their text natively: measure the shown choice against the box (minus the arrow)
  const ctx = document.createElement("canvas").getContext("2d");
  for (const sel of Array.from(root.querySelectorAll<HTMLSelectElement>("select"))) {
    if (!ctx || !visible(sel) || behind(sel)) continue;
    const cs = getComputedStyle(sel);
    ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    const text = sel.selectedOptions[0]?.text ?? "";
    if (ctx.measureText(text).width + 22 > sel.clientWidth) issues.push(`cut off (dropdown): "${text.slice(0, 40)}"`);
  }
  // text drawn on top of other text (only where both are on screen)
  const onScreen = (r: DOMRect) => r.height > 1;
  for (let i = 0; i < leaves.length; i++) for (let j = i + 1; j < leaves.length; j++) {
    const a = leaves[i], b = leaves[j];
    if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
    const hit = a.rects.some((ra) => onScreen(ra) && b.rects.some((rb) => {
      const w = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left), h = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
      return w > 3 && h > Math.min(ra.height, rb.height) * 0.35;
    }));
    if (hit) issues.push(`overlap: "${label(a.el)}" × "${label(b.el)}"`);
  }
  return [...new Set(issues)];
}
