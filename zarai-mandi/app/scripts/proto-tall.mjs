// Full-length screenshots of redesign screens, side by side, for spacing review.
// Usage: node scripts/proto-tall.mjs <out.png> p4:home ...
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const [out, ...shots] = process.argv.slice(2);
const dir = mkdtempSync(join(tmpdir(), "tall-"));
const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
shots.forEach((s, i) => {
  const [proto, key] = s.split(":");
  execFileSync(CHROME, ["--headless=new", "--disable-gpu", "--hide-scrollbars", "--window-size=400,2400", "--virtual-time-budget=6000", `--screenshot=${join(dir, i + ".png")}`, `http://localhost:8445/_rep-preview.html?proto=${proto}&screen=${key}&tall=1`], { stdio: "ignore" });
});
const ps = `Add-Type -AssemblyName System.Drawing
$n = ${shots.length}; $o = New-Object System.Drawing.Bitmap ($n * 416), 2400
$g = [System.Drawing.Graphics]::FromImage($o); $g.Clear([System.Drawing.Color]::Magenta)
for ($i = 0; $i -lt $n; $i++) { $im = [System.Drawing.Image]::FromFile('${dir.replace(/\\/g, "\\\\")}\\' + $i + '.png'); $g.DrawImage($im, $i * 416, 0, 400, 2400); $im.Dispose() }
$g.Dispose(); $o.Save('${out}'); $o.Dispose()`;
writeFileSync(join(dir, "s.ps1"), ps);
execFileSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", join(dir, "s.ps1")], { stdio: "inherit" });
console.log("saved", out);
