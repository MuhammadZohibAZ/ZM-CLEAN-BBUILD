// Screenshots every screen of a redesign prototype into one contact sheet for review.
// Usage: node scripts/proto-sheet.mjs p4 <out.png> [key ...]
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const KEYS = ["obLang", "obRole", "obReg", "obOtp", "obProfile", "obPending", "home", "homeDraft", "forms", "earnings", "profile", "form", "videos", "edit", "terms", "deactivate", "addCommodity"];
const [proto, out, ...only] = process.argv.slice(2);
const keys = only.length ? only : KEYS;
const dir = mkdtempSync(join(tmpdir(), "sheet-"));
const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
for (const k of keys)
  execFileSync(CHROME, ["--headless=new", "--disable-gpu", "--hide-scrollbars", "--window-size=400,817", "--virtual-time-budget=6000", `--screenshot=${join(dir, k + ".png")}`, `http://localhost:8445/_rep-preview.html?proto=${proto}&screen=${k}`], { stdio: "ignore" });
const cols = Math.min(keys.length, 6);
const ps = `Add-Type -AssemblyName System.Drawing
$keys = @(${keys.map((k) => `'${k}'`).join(",")})
$cols = ${cols}; $w = 400; $h = 817; $gap = 16
$rows = [math]::Ceiling($keys.Count / $cols)
$o = New-Object System.Drawing.Bitmap ($cols * ($w + $gap)), ($rows * ($h + $gap + 26))
$g = [System.Drawing.Graphics]::FromImage($o); $g.Clear([System.Drawing.Color]::White)
$f = New-Object System.Drawing.Font 'Segoe UI', 13, ([System.Drawing.FontStyle]::Bold)
for ($i = 0; $i -lt $keys.Count; $i++) {
  $x = ($i % $cols) * ($w + $gap); $y = [math]::Floor($i / $cols) * ($h + $gap + 26)
  $im = [System.Drawing.Image]::FromFile('${dir.replace(/\\/g, "\\\\")}\\' + $keys[$i] + '.png')
  $g.DrawString($keys[$i], $f, [System.Drawing.Brushes]::Black, $x, $y)
  $g.DrawImage($im, $x, $y + 24, $w, $h); $im.Dispose()
}
$g.Dispose(); $o.Save('${out}'); $o.Dispose()`;
writeFileSync(join(dir, "sheet.ps1"), ps);
execFileSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", join(dir, "sheet.ps1")], { stdio: "inherit" });
console.log("sheet", out);
