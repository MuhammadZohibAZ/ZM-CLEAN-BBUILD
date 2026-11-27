// Quick look at exported Figma layouts without Figma: renders public/_figma/[pN/]<key>.json to HTML
// and screenshots it. Gradients are approximate. Usage: node scripts/figma-render.mjs <out.png> <file.json> [file.json ...]
import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";

const [out, ...files] = process.argv.slice(2);
const css = (c) => `rgba(${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)},${c.a})`;
const grad = (p) => {
  const stops = p.stops.map((s) => `${css(s.color)} ${Math.round(s.pos * 100)}%`).join(",");
  if (p.type === "RADIAL") return `radial-gradient(${stops})`;
  const t = p.transform;
  const deg = t[0][0] === 1 && t[0][1] === 0 ? 90 : Math.round((Math.atan2(t[0][0], -t[0][1]) * 180) / Math.PI + 180) % 360;
  return `linear-gradient(${deg}deg,${stops})`;
};
function html(n, ox, oy) {
  const pos = `position:absolute;left:${n.x - ox}px;top:${n.y - oy}px;width:${n.w}px;height:${n.h}px;opacity:${n.opacity ?? 1};`;
  if (n.kind === "text")
    return `<div style="${pos}height:auto;font:${n.weight} ${n.size}px/${n.lineHeight}px '${n.family}',Inter,sans-serif;letter-spacing:${n.letterSpacing}px;color:${css(n.color)};white-space:${n.wrap ? "normal" : "nowrap"};text-align:${n.align.toLowerCase()}">${n.chars.replace(/</g, "&lt;")}</div>`;
  if (n.kind === "svg") return `<div style="${pos}">${n.svg}</div>`;
  if (n.kind === "image") return `<img src="${n.data}" style="${pos}object-fit:${n.fit === "FIT" ? "contain" : "cover"};border-radius:${n.radius.join("px ")}px">`;
  if (n.kind !== "frame") return "";
  const layers = [...n.fills].reverse().map((p) => (p.type === "SOLID" ? `linear-gradient(${css(p.color)},${css(p.color)})` : p.type === "IMAGE" ? `url(${p.data}) center/cover` : grad(p)));
  const imgOp = n.fills.find((p) => p.type === "IMAGE" && p.opacity !== undefined);
  const border = n.border ? `border-style:solid;border-color:${css(n.border.color)};border-width:${n.border.w.join("px ")}px;box-sizing:border-box;` : "";
  const sh = n.shadows.length ? `box-shadow:${n.shadows.map((s) => `${s.inset ? "inset " : ""}${s.x}px ${s.y}px ${s.blur}px ${s.spread}px ${css(s.color)}`).join(",")};` : "";
  const bg = layers.length ? `background:${layers.join(",")};` : "";
  const photo = imgOp ? `<div style="position:absolute;inset:0;background:url(${imgOp.data}) center/cover;opacity:${imgOp.opacity};${imgOp.blend ? "mix-blend-mode:luminosity;" : ""}"></div>` : "";
  const bgNoImg = imgOp ? `background:${[...n.fills].filter((p) => p.type !== "IMAGE").reverse().slice(0, 1).map((p) => (p.type === "SOLID" ? css(p.color) : grad(p))).join(",")};` : bg;
  const over = imgOp ? n.fills.slice(n.fills.indexOf(imgOp) + 1).map((p) => `<div style="position:absolute;inset:0;background:${p.type === "SOLID" ? css(p.color) : grad(p)}"></div>`).join("") : "";
  return `<div style="${pos}${bgNoImg}${border}${sh}border-radius:${n.radius.map((r) => Math.min(r, Math.min(n.w, n.h) / 2)).join("px ")}px;overflow:${n.clip ? "hidden" : "visible"}">${photo}${over}${n.children.map((c) => html(c, n.x, n.y)).join("")}</div>`;
}
const cols = files.map((f) => {
  const t = JSON.parse(readFileSync(f, "utf8"));
  return `<div style="position:relative;width:400px;height:817px;flex:none">${html(t, 0, 0)}</div>`;
});
const page = `<!doctype html><html><head><link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Poppins:wght@500;600;700;800&display=swap" rel="stylesheet"></head><body style="margin:0;display:flex;gap:20px;background:#fff">${cols.join("")}</body></html>`;
const tmp = join(tmpdir(), "figma-render.html");
writeFileSync(tmp, page);
execFileSync("C:/Program Files/Google/Chrome/Application/chrome.exe", ["--headless=new", "--disable-gpu", "--hide-scrollbars", `--window-size=${files.length * 420},817`, "--virtual-time-budget=6000", `--screenshot=${out}`, "file:///" + tmp.replace(/\\/g, "/")], { stdio: "ignore" });
console.log("rendered", out);
