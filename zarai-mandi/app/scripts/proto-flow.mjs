// Flow test for the live prototype: taps through real user journeys in headless Chrome and checks
// that each tap lands on the expected screen. Saves a screenshot per step + a contact sheet.
// Usage: node scripts/proto-flow.mjs p4 [out.png]
import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const proto = process.argv[2] ?? "p4";
const out = process.argv[3];
// UR=1: the same journeys with the app in Urdu (taps still find buttons by their English text; text checks are skipped)
const UR = !!process.env.UR;
// [start screen, [tap label (substring of the exported name), expected screen], ...]
const FLOWS = {
  p4: [
    ["Onboarding to Today", "obRole", [["Continue", "obReg"], ["Send code on WhatsApp", "obOtp"], ["Verify code", "obProfile"], ["Next: CNIC", "obCnic"], ["Submit documents", "obPending"], ["Open the app", "guide1"], ["Next", "guide2"], ["Next", "guide3"], ["Start sending", "home"]]],
    ["Send rates (offline)", "home", [["another commodity", "forms"], ["Maize", "form-maize"], ["Send rates", "modalSubmit"], ["Send 3 rates", "toastSaved"], ["@wait", "home"]]],
    // a product's form stays that product through its sheets and dialogs, and keeps what was typed
    ["Wheat stays Wheat", "forms", [["Wheat", "form-wheat"], ["@type", "form-wheat"], ["Station", "sheetStation"], ["Arifwala", "sheetStation"], ["Done", "form-wheat"], ["@text:Arifwala", "form-wheat"], ["@text:1 of 10 filled", "form-wheat"],
      ["Back", "modalDiscard"], ["Keep filling", "form-wheat"], ["@text:1 of 10 filled", "form-wheat"], ["Send rates", "modalSubmit"], ["@text:Send Wheat rates?", "modalSubmit"], ["Send 1 rate", "toastSaved"], ["@text:Wheat rates saved", "toastSaved"]]],
    ["An empty form just goes back", "forms", [["Rice", "form-rice"], ["Back", "forms"]]],
    // a half-filled form waits on Today; a sent one stays sent after the toast
    ["Unfinished form shows on Today", "forms", [["Wheat", "form-wheat"], ["@type", "form-wheat"], ["Back", "modalDiscard"], ["Leave for now", "forms"], ["Today", "home"], ["@text:You didn't finish", "home"], ["@text:Wheat · 1 of 10 filled", "home"], ["Continue", "form-wheat"], ["@text:1 of 10 filled", "form-wheat"]]],
    ["Throw away an unfinished form", "forms", [["Wheat", "form-wheat"], ["@type", "form-wheat"], ["Back", "modalDiscard"], ["Leave for now", "forms"], ["Today", "home"], ["Discard this draft", "home"], ["@text:Discard Wheat rates?", "home"], ["Discard", "home"], ["@notext:You didn't finish", "home"]]],
    ["Sent stays sent", "home", [["Fill Maize", "form"], ["Send rates", "modalSubmit"], ["Send 3 rates", "toastSaved"], ["@wait", "home"], ["@text:2 waiting", "home"]]],
    ["Leave a form safely", "home", [["Fill Maize", "form"], ["Back", "modalDiscard"], ["Keep filling", "form"], ["Back", "modalDiscard"], ["Leave for now", "home"]]],
    ["Money & records", "home", [["Records", "records"], ["September 2026", "payslip"], ["Back", "records"], ["Wed 21 Oct", "sheetDay"], ["Close", "records"], ["Wed 7 Oct", "sheetDayMissed"], ["See October payslip", "payslipOct"], ["Back", "records"], ["October payslip", "payslipOct"]]],
    ["Notifications", "home", [["Notifications", "notifications"], ["Maize not sent", "form"]]],
    ["Profile & documents", "home", [["Profile", "profile"], ["My documents", "cnic"], ["Back", "profile"], ["Terms", "terms"]]],
    ["Skip the guide", "guide1", [["Skip", "home"]]],
    ["Toast goes away by itself", "toastSent", [["@wait", "home"]]],
    ["Record a video", "home", [["Upload video", "videos"], ["Record new", "camera"], ["Stop recording", "toastVideo"], ["@wait", "videos"]]],
    ["Video from gallery", "videos", [["From gallery", "sheetGallery"], ["Use this video", "toastVideo"]]],
    ["CNIC photo comes back", "obProfile", [["Next: CNIC", "obCnic"], ["Take photo", "cameraDoc"], ["Take photo", "obCnic"]]],
    ["A switch really switches", "profile", [["@switch", "profile"]]],
    ["Typing fills the form", "form", [["@fill", "form"]]],
    ["Search filters the list", "addCommodity", [["@search:cot", "addCommodity"]]],
    ["See what was sent", "home", [["View Rice", "sentViewWaiting"], ["Back", "home"]]],
    ["Records tab from Today", "home", [["Records", "records"], ["Forms", "forms"]]],
    ["Returning rep logs in", "obReg", [["Log in", "obLogin"], ["Send code on WhatsApp", "obLoginOtp"], ["Verify and log in", "home"]]],
    ["Log out", "profile", [["Log out", "modalLogout"], ["Stay logged in", "profile"], ["Log out", "modalLogout"], ["Log out", "obLogin"]]],
    ["Payment on hold", "records", [["June 2026", "sheetPaymentHeld"], ["Update payment number", "edit"]]],
    ["Payment processing", "records", [["Paid on 5 Nov", "sheetPaymentPending"], ["Close", "records"]]],
  ],
};

const PORT = 9336;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const chrome = spawn("C:/Program Files/Google/Chrome/Application/chrome.exe", ["--headless=new", "--disable-gpu", "--hide-scrollbars", `--remote-debugging-port=${PORT}`, "--window-size=900,1000", `--user-data-dir=${mkdtempSync(join(tmpdir(), "flow-"))}`, "about:blank"], { stdio: "ignore" });
for (let i = 0, ok = false; i < 50 && !ok; i++) { await sleep(200); ok = await fetch(`http://127.0.0.1:${PORT}/json/version`).then((r) => r.ok).catch(() => false); }
const t = await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: "PUT" }).then((r) => r.json());
const ws = new WebSocket(t.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener("open", r, { once: true }));
let id = 0;
const pending = new Map();
ws.addEventListener("message", (e) => { const m = JSON.parse(e.data); if (pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
const send = (method, params = {}) => new Promise((r) => { const n = ++id; pending.set(n, r); ws.send(JSON.stringify({ id: n, method, params })); });
const evaluate = async (expr) => (await send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true })).result?.result?.value;

// tap the first visible, tappable element whose exported name contains the label (skips anything under an overlay)
const TAP = (label) => `(() => {
  const name = (el) => el.getAttribute("aria-label") || ("button · " + (document.querySelector("[data-lang=ur]") && window.__enLabel ? window.__enLabel(el) : (el.innerText || "").trim().split("\\n")[0].slice(0, 32)));
  const els = [...document.querySelectorAll("[data-app] button, [data-app] a")].filter((el) => !el.closest("[data-nolinks]") && el.getBoundingClientRect().width > 0);
  const el = els.find((x) => name(x).includes(${JSON.stringify(label)}));
  if (!el) return "no element";
  el.click();
  return name(el);
})()`;

const shots = [];
let pass = 0, fail = 0;
const dir = mkdtempSync(join(tmpdir(), "flowshots-"));
try {
  for (const [title, start, steps] of FLOWS[proto] ?? []) {
    console.log(`\n▶ ${title}`);
    await send("Page.navigate", { url: `http://localhost:8445/_rep-preview.html?app=${proto}&start=${start}&nosplash=1&lang=${UR ? "ur" : "en"}` });
    for (let i = 0; i < 60 && !(await evaluate("window.__liveHere")); i++) await sleep(250);
    await sleep(900);
    for (const [label, expect] of steps) {
      let tapped = "auto";
      if (UR && /^@(text:|notext:|fill|search:)/.test(label)) continue;
      if (label === "@wait") await sleep(3400);
      else if (label === "@switch") {
        tapped = await evaluate(`(() => { const b = document.querySelector("[data-app] button[aria-pressed]"); if (!b) return "no switch"; const before = b.getAttribute("aria-pressed"); b.click(); return new Promise((r) => setTimeout(() => r(before !== b.getAttribute("aria-pressed") ? "switch flipped" : "switch did not flip"), 300)); })()`);
        if (tapped !== "switch flipped") { fail++; console.log(`  ✗ ${tapped}`); continue; }
      } else if (label === "@type") {
        // type a Minimum and Maximum into the first empty item
        tapped = await evaluate(`(() => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set; const ins = [...document.querySelectorAll("[data-app] input")].filter((i) => !i.value && i.placeholder === "—").slice(0, 2); ins.forEach((i, k) => { set.call(i, k ? "4200" : "4100"); i.dispatchEvent(new Event("input", { bubbles: true })); }); return ins.length === 2 ? "typed 4100 – 4200" : "no empty rate boxes"; })()`);
        await sleep(400);
        if (!/typed/.test(tapped)) { fail++; console.log(`  ✗ ${tapped}`); continue; }
      } else if (label.startsWith("@notext:")) {
        // the screen no longer shows this text (e.g. a discarded draft)
        const gone = label.slice(8);
        tapped = await evaluate(`document.querySelector("[data-app]").innerText.includes(${JSON.stringify(gone)}) ? "still shows it" : "gone"`);
        if (tapped !== "gone") { fail++; console.log(`  ✗ ${gone}: ${tapped}`); continue; }
      } else if (label.startsWith("@text:")) {
        // the screen shows this text (e.g. the product name stays the same)
        const want = label.slice(6);
        tapped = await evaluate(`document.querySelector("[data-app]").innerText.includes(${JSON.stringify(want)}) ? "shows ${want.replace(/"/g, "")}" : "missing ${want.replace(/"/g, "")}"`);
        if (!/^shows/.test(tapped)) { fail++; console.log(`  ✗ ${tapped}`); continue; }
      } else if (label === "@fill" || label.startsWith("@search:")) {
        const text = label === "@fill" ? "4100" : label.slice(8);
        tapped = await evaluate(`(() => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set; const ins = [...document.querySelectorAll("[data-app] input")].filter((i) => !i.value && (i.placeholder === "—" || ${label !== "@fill"})).slice(0, ${label === "@fill" ? 2 : 1}); ins.forEach((i, k) => { set.call(i, k ? "4200" : "${text}"); i.dispatchEvent(new Event("input", { bubbles: true })); }); return new Promise((r) => setTimeout(() => r(${label === "@fill"} ? (/4 of [0-9]+ filled/.test(document.body.innerText) ? "form count went up" : "count did not update") : ([...document.querySelectorAll("[data-app] button[data-local]")].filter((b) => /Cotton/.test(b.innerText) && b.offsetParent).length && ![...document.querySelectorAll("[data-app] button[data-local]")].some((b) => /Paddy/.test(b.innerText)) ? "list filtered to Cotton" : "list not filtered")), 400)); })()`);
        if (!/shows|went up|filtered to/.test(tapped)) { fail++; console.log(`  ✗ ${tapped}`); continue; }
      }
      else if (!label.startsWith("@")) { tapped = await evaluate(TAP(label)); await sleep(650); }
      const here = await evaluate("window.__liveHere");
      const ok = here === expect;
      ok ? pass++ : fail++;
      console.log(`  ${ok ? "✓" : "✗"} tap "${label}" (${tapped}) → ${here}${ok ? "" : `  (expected ${expect})`}`);
      if (out) {
        const shot = await send("Page.captureScreenshot", { format: "png" });
        const f = join(dir, `${String(shots.length).padStart(2, "0")}.png`);
        writeFileSync(f, Buffer.from(shot.result.data, "base64"));
        shots.push([f, `${title}: ${label} → ${here}`]);
      }
    }
  }
} finally {
  ws.close();
  chrome.kill();
}
console.log(`\n${pass} steps passed · ${fail} failed`);
if (out && shots.length) {
  const ps = `Add-Type -AssemblyName System.Drawing
$files = @(${shots.map(([f]) => `'${f}'`).join(",")})
$cols = 8; $w = 300; $h = 333
$rows = [math]::Ceiling($files.Count / $cols)
$o = New-Object System.Drawing.Bitmap ($cols * $w), ($rows * $h)
$g = [System.Drawing.Graphics]::FromImage($o); $g.Clear([System.Drawing.Color]::White)
for ($i = 0; $i -lt $files.Count; $i++) { $im = [System.Drawing.Image]::FromFile($files[$i]); $g.DrawImage($im, ($i % $cols) * $w, [math]::Floor($i / $cols) * $h, $w, $h); $im.Dispose() }
$g.Dispose(); $o.Save('${out}'); $o.Dispose()`;
  writeFileSync(join(dir, "sheet.ps1"), ps);
  execFileSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", join(dir, "sheet.ps1")]);
  console.log("sheet", out);
}
process.exit(fail ? 1 : 0);
