// Checks an exported prototype for text that will look wrong in Figma: pieces of one phrase split into
// separate layers with no space between them ("10" "ITEM" "S"), and text layers that run past their frame.
// Usage: node scripts/figma-text-check.mjs p4
import { readFileSync, readdirSync } from "node:fs";

const proto = process.argv[2] ?? "p4";
const dir = new URL(`../public/_figma/${proto}/`, import.meta.url);
const issues = [];
for (const f of readdirSync(dir).filter((f) => f.endsWith(".json") && !/^(index|version)\.json$/.test(f))) {
  const tree = JSON.parse(readFileSync(new URL(f, dir), "utf8"));
  const walk = (n) => {
    const kids = n.children || [];
    const texts = kids.filter((c) => c.kind === "text").sort((a, b) => a.x - b.x);
    for (let i = 1; i < texts.length; i++) {
      const a = texts[i - 1], b = texts[i];
      const sameLine = Math.abs(a.y - b.y) < 3 && !a.wrap && !b.wrap;
      const touching = b.x - (a.x + a.w) < 2 && b.x > a.x;
      // touching pieces are fine when a space sits between them (kept at the edge of one of them)
      if (sameLine && touching && !/\s$/.test(a.chars) && !/^\s/.test(b.chars) && /\w$/.test(a.chars) && /^[\w·]/.test(b.chars)) issues.push(`${f}: "${a.chars}" + "${b.chars}" have no space between them`);
    }
    // positions are screen coordinates, so compare against the frame's own right edge
    for (const t of texts) if (n.kind === "frame" && n.clip && t.x + t.w > n.x + n.w + 2 && !t.wrap) issues.push(`${f}: "${t.chars.slice(0, 30)}" runs ${(t.x + t.w - n.x - n.w).toFixed(0)}px past its frame`);
    kids.forEach(walk);
  };
  walk(tree);
}
console.log([...new Set(issues)].join("\n") || "no text problems");
console.log(`${new Set(issues).size} issue(s)`);
