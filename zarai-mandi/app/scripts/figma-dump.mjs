// Dumps rep screens as editable-layer JSON for the Figma "Rep builder" plugin.
// Drives a real headless Chrome over the DevTools protocol, waits for each screen to settle,
// then calls window.__figDump() (see _repPreview.tsx / _figmaDump.ts).
// Output: public/_figma/<key>.json + public/_figma/index.json (served by Vite so the plugin can fetch them).
// Usage: node scripts/figma-dump.mjs [key ...]   (default: every screen)
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync, readFileSync, existsSync, mkdtempSync, unlinkSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const PREVIEW = "http://localhost:8445/_rep-preview.html";
const OUT = new URL("../public/_figma/", import.meta.url);
const PORT = 9333;
mkdirSync(OUT, { recursive: true });

// key, Figma name, preview params, wait (ms) before dumping
const SCREENS = [
  ["obLang", "Onboarding 1 · Language", "onboard=1", 4000],
  ["obRole", "Onboarding 2 · Role", "onboard=1&click=English", 6000],
  ["obReg", "Onboarding 3 · Register", "onboard=1&click=English|Representative|Continue", 8000],
  ["obOtp", "Onboarding 4 · OTP", "onboard=1&click=English|Representative|Continue|fill:03XX=3001234567|Send WhatsApp OTP", 14000],
  ["obProfile", "Onboarding 5 · Profile", "onboard=1&click=English|Representative|Continue|fill:03XX=3001234567|Send WhatsApp OTP|fillall:1|Verify OTP", 18000],
  ["obCnic", "Onboarding · CNIC", null, 5000], // P4 only
  ["obPending", "Onboarding 6 · Application pending", "onboard=1&click=English|Representative|Continue|fill:03XX=3001234567|Send WhatsApp OTP|fillall:1|Verify OTP|Select location|Lahore|Continue to Zarai Mandi", 30000],
  ["home", "Today", "seed=1", 5000],
  ["homeDraft", "Today · unfinished form", "seed=1&draft=1", 5000],
  ["forms", "Forms", "seed=1&tab=forms", 5000],
  ["records", "Records", null, 5000], // P4 only
  ["recordsSep", "Records · previous period (12 Sep – 11 Oct)", null, 5000], // P4 only
  ["earnings", "Earnings", "seed=1&tab=earnings", 5000],
  ["profile", "Profile", "seed=1&tab=profile", 5000],
  ["form", "Rate form", "form=wheat", 5000],
  ["submitted", "Rates sent", null, 5000], // redesigns only
  ["cnic", "Documents", null, 5000], // P4 only
  ["stations", "My stations", null, 4000], // P4 only
  ["stationsPending", "My stations · new one requested", null, 4000], // P4 only
  ["stationRequest", "Request a new station", null, 4000], // P4 only
  ["stationRequested", "Request sent · new station", null, 4000], // P4 only
  ["notifications", "Notifications", null, 3000, "states"], // P4 only
  ["sheetRateType", "Sheet · Rate type", null, 3000, "states"], // P4 only
  ["sheetStation", "Sheet · Station", null, 3000, "states"], // P4 only
  ["sentView", "Sent rates · by you", null, 3000, "states"], // P4 only
  ["sentViewOps", "Sent rates · by Ops", null, 3000, "states"], // P4 only
  ["sentViewWaiting", "Saved rates · waiting to send", null, 3000, "states"], // P4 only
  ["toastSaved", "Toast · Rates saved", null, 3000, "states"], // P4 only
  ["formOpen", "Rate form · all items open (Edit)", null, 3000, "states"], // P4 only
  ["formCheck", "Rate form · is this right? (typo check)", null, 3000, "states"], // P4 only
  ["guide1", "First-time guide 1 · Tap a commodity", null, 3000, "states"], // P4 only
  ["guide2", "First-time guide 2 · Type the rates", null, 3000, "states"], // P4 only
  ["guide3", "First-time guide 3 · Submit", null, 3000, "states"], // P4 only
  ["formErrors", "Rate form · mistakes to fix", null, 3000, "states"], // P4 only
  ["obLogin", "Log in · returning rep", null, 3000, "states"], // P4 only
  ["obLoginOtp", "Log in · code", null, 3000, "states"], // P4 only
  ["obOtpWrong", "Log in · wrong code", null, 3000, "states"], // P4 only
  ["modalLogout", "Dialog · Log out", null, 3000, "states"], // P4 only
  ["sheetPaymentPending", "Sheet · Payment processing", null, 3000, "states"], // P4 only
  ["sheetPaymentHeld", "Sheet · Payment on hold", null, 3000, "states"], // P4 only
  ["emptyNotifications", "Empty · Notifications", null, 3000, "states"], // P4 only
  ["emptyVideos", "Empty · No video today", null, 3000, "states"], // P4 only
  ["modalSubmit", "Dialog · Submit rates", null, 3000, "states"], // P4 only
  ["modalDiscard", "Dialog · Leave form", null, 3000, "states"], // P4 only
  ["sheetDay", "Sheet · Day details", null, 3000, "states"], // P4 only
  ["sheetDayHalf", "Sheet · Half day, why", null, 3000, "states"], // P4 only
  ["sheetDayMissed", "Sheet · No rates day, why", null, 3000, "states"], // P4 only
  ["payslip", "Payslip · September (paid)", null, 5000], // P4 only
  ["payslipOct", "Payslip · October (counting)", null, 5000], // P4 only
  ["sheetPayment", "Sheet · Payment receipt", null, 3000, "states"], // P4 only
  ["modalDeactivate", "Dialog · Deactivate", null, 3000, "states"], // P4 only
  ["toastSent", "Toast · Rates sent", null, 3000, "states"], // P4 only
  ["toastOnline", "Toast · Back online", null, 3000, "states"], // P4 only
  ["toastVideo", "Toast · Video uploaded", null, 3000, "states"], // P4 only
  ["pushReminder", "Push · Reminder", null, 3000, "states"], // P4 only
  ["videosFailed", "Error · Upload failed", null, 3000, "states"], // P4 only
  ["emptyRecords", "Empty · Records", null, 3000, "states"], // P4 only
  ["cnicRetake", "Error · CNIC retake", null, 3000, "states"], // P4 only
  ["toastUrdu", "Toast · Urdu coming soon", null, 3000, "states"], // P4 only
  ["camera", "Camera · Record video", null, 3000, "states"], // P4 only
  ["cameraDoc", "Camera · Document photo", null, 3000, "states"], // P4 only
  ["sheetGallery", "Sheet · Choose video", null, 3000, "states"], // P4 only
  ["brand", "Brand guidelines", "proto=p1&screen=brand", 6000],
  ["videos", "My videos", "seed=1&tab=profile&click=My%20videos", 9000],
  ["edit", "Edit profile", "seed=1&tab=profile&click=Edit%20profile%20and%20photo", 9000],
  ["terms", "Terms & Conditions", "seed=1&tab=profile&click=Terms", 9000],
  ["deactivate", "Deactivate account", "seed=1&tab=profile&click=Deactivate", 9000],
  ["addCommodity", "Add commodity", "seed=1&tab=profile&click=Add%20commodity", 9000],
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = mkdtempSync(join(tmpdir(), "figdump-")); // deleted after the run, so exports do not fill the disk
const chrome = spawn(CHROME, ["--headless=new", "--disable-gpu", `--remote-debugging-port=${PORT}`, "--window-size=500,1000", `--user-data-dir=${profile}`, "about:blank"], { stdio: "ignore" });
let version;
for (let i = 0; i < 50 && !version; i++) { await sleep(200); version = await fetch(`http://127.0.0.1:${PORT}/json/version`).then((r) => r.json()).catch(() => null); }

async function dump(url, wait) {
  const target = await fetch(`http://127.0.0.1:${PORT}/json/new?${encodeURIComponent(url)}`, { method: "PUT" }).then((r) => r.json());
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener("open", r, { once: true }));
  let id = 0;
  const pending = new Map();
  ws.addEventListener("message", (e) => { const m = JSON.parse(e.data); if (pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } });
  const send = (method, params = {}) => new Promise((r) => { const n = ++id; pending.set(n, r); ws.send(JSON.stringify({ id: n, method, params })); setTimeout(() => r({ result: { exceptionDetails: { exception: { description: "timed out" } } } }), 90000); });
  // customer screens animate in (rAF), which only runs in the front tab
  if (/proto=cust/.test(url)) await send("Page.bringToFront");
  // wait until the page has really loaded (several tabs compiling at once can be slow), then let it settle
  for (let i = 0; i < 120; i++) {
    const ready = await send("Runtime.evaluate", { expression: "!!window.__figDump && document.readyState === 'complete' && document.fonts.status === 'loaded'", returnByValue: true });
    if (ready.result?.result?.value) break;
    await sleep(250);
  }
  await sleep(wait);
  const res = await send("Runtime.evaluate", { expression: "window.__figDump ? window.__figDump() : Promise.resolve('')", awaitPromise: true, returnByValue: true });
  ws.close();
  await fetch(`http://127.0.0.1:${PORT}/json/close/${target.id}`).catch(() => {});
  if (res.result?.exceptionDetails) throw new Error(res.result.exceptionDetails.exception?.description ?? "dump failed");
  return res.result?.result?.value ?? "";
}
/** one retry: a page that came back empty usually just needed longer */
const dumpOnce = dump;
async function dumpRetry(url, wait) { return (await dumpOnce(url, wait).catch(() => "")) || dumpOnce(url, wait + 2000); }

// --proto p4 dumps the P4 rep app (src/_protos) into public/_figma/p4/
const args = process.argv.slice(2);
const pi = args.indexOf("--proto");
const proto = pi >= 0 ? args.splice(pi, 2)[1] : "p4"; // P4 is the only rep app now
const want = args;
// canvas row each screen sits in (P4 forms: one labelled row per group); layout only
const SECTION = {};
// boards drawn beside the row at their own size (brand guidelines; P4 also has the expo standee and client mockups)
const BOARDS = new Set(["brand", "standee", "mockups", "mockupHero", "mockupFeatures", "mockupFlow"]);
// P4: the rate form is shown once; each group tile gets its product list, and every product
// gets a "fields check" frame with its item cards (from src/_protos/p4-forms.json)
if (proto === "p4") {
  // P4 has no in-app deactivate/delete screens (the website handles it), and payments live on Records
  for (const k of ["deactivate", "modalDeactivate", "earnings", "obLang", "submitted"]) { const i = SCREENS.findIndex((s) => s[0] === k); if (i >= 0) SCREENS.splice(i, 1); }
  SCREENS.push(["standee", "Standee · Food & Agri Expo · 2 × 5 ft", null, 6000], ["mockups", "Mockups · P4 rep app", null, 6000], ["mockupHero", "Mockup · Hero (dark)", null, 6000], ["mockupFeatures", "Mockup · Feature callouts", null, 6000], ["mockupFlow", "Mockup · The flow", null, 6000]);
  const { tiles } = JSON.parse(readFileSync(new URL("../src/_protos/p4-forms.json", import.meta.url), "utf8"));
  const cards = (f, name) => SCREENS.push(["cards-" + f.key.slice(5), `Form · ${name.replace(/_/g, " ")}`, null, 3000, "cards"], ["values-" + f.key.slice(5), `Dropdown values · ${name.replace(/_/g, " ")}`, null, 3000, "cards"]);
  for (const t of tiles) {
    const section = t.type === "product" ? "Products" : t.name.replace(/_/g, " ");
    if (t.type === "product") { cards(t, t.name); SECTION["cards-" + t.key.slice(5)] = SECTION["values-" + t.key.slice(5)] = section; }
    else {
      SCREENS.push([t.key, `Group · ${section}`, null, 3000, "forms"]); SECTION[t.key] = section;
      for (const f of t.forms) { cards(f, `${t.name} › ${f.name}`); SECTION["cards-" + f.key.slice(5)] = SECTION["values-" + f.key.slice(5)] = section; }
    }
  }
}
// customer app (Mandi App): Home → product → by-products, then a by-product card → its rates (real API data)
if (proto === "cust") SCREENS.splice(0, SCREENS.length, ["combined", "Mandi App · Product → by-products (Wheat)", null, 7000], ["rates", "Mandi App · Rates 1 · Price (Wheat)", null, 9000]);
const DEST = proto ? new URL(proto + "/", OUT) : OUT;
mkdirSync(DEST, { recursive: true });
const indexFile = new URL("index.json", DEST);
const index = existsSync(indexFile) ? JSON.parse(readFileSync(indexFile, "utf8")) : [];
// one screen (plus its full-length copy); several run at once in separate tabs
async function one([key, name, params, wait, group]) {
  const tall = group === "cards" ? "&tall=1" : ""; // fields-check frames are as tall as their cards
  const json = await dumpRetry(proto ? `${PREVIEW}?proto=${proto}&screen=${key}${tall}&dump=1` : `${PREVIEW}?${params}&w=400&h=817&dump=1`, proto === "cust" ? wait : proto ? 900 : wait).catch((e) => (console.log("✗", key, e.message), ""));
  if (!json) { console.log("✗", key, "no dump"); return; }
  writeFileSync(new URL(`${key}.json`, DEST), json);
  const i = index.findIndex((s) => s.key === key);
  // hash = fingerprint of the export: the Rep builder only rebuilds screens whose hash changed
  const meta = (j) => { const t = JSON.parse(j); return { hash: createHash("sha1").update(j).digest("hex").slice(0, 12), w: t.w, h: t.h }; };
  const entry = { ...(BOARDS.has(key) ? { key, name, sheet: true } : group ? { key, name, group } : { key, name }), ...meta(json) };
  if (i >= 0) index[i] = entry; else index.push(entry);
  console.log("✓", key, (json.length / 1024).toFixed(0) + " KB");
  // full-length copy for review on the canvas (scrolling screens only, redesigns only)
  if (proto && (!group || group === "forms") && !BOARDS.has(key) && /"scroll":"VERTICAL"/.test(json)) {
    const full = await dumpRetry(`${PREVIEW}?proto=${proto}&screen=${key}&tall=1&dump=1`, proto === "cust" ? wait : 900).catch(() => "");
    if (full) {
      const fk = key + "-full";
      writeFileSync(new URL(`${fk}.json`, DEST), full);
      fullDone.add(fk);
      const fi = index.findIndex((x) => x.key === fk);
      const fe = { key: fk, name: name + " · full length", group: "full", of: key, ...meta(full) };
      if (fi >= 0) index[fi] = fe; else index.push(fe);
      console.log("  ↳ full length", (full.length / 1024).toFixed(0) + " KB");
    }
  }
}
const fullDone = new Set();
const jobs = SCREENS.filter(([key, , params]) => (!want.length || want.includes(key)) && (proto || params));
const PARALLEL = proto === "cust" ? 1 : proto ? 8 : 1; // app screens use timed clicks, keep those one at a time
try {
  let next = 0;
  await Promise.all(Array.from({ length: PARALLEL }, async () => { while (next < jobs.length) await one(jobs[next++]); }));
} finally {
  chrome.kill();
  for (let i = 0; i < 10; i++) { try { rmSync(profile, { recursive: true, force: true }); break; } catch { await sleep(300); } }
}
// a full run drops screens that no longer exist (e.g. old per-product forms)
if (!want.length) {
  const live = new Set(SCREENS.map((s) => s[0]));
  for (let i = index.length - 1; i >= 0; i--) {
    const k = index[i].key, base = k.replace(/-full$/, "");
    const keepFull = !k.endsWith("-full") || existsSync(new URL(`${k}.json`, DEST)) && fullDone.has(k);
    if (!live.has(base) || !keepFull) { index.splice(i, 1); try { unlinkSync(new URL(`${k}.json`, DEST)); } catch {} }
  }
}
// every entry carries its canvas row (also for screens not re-exported this run)
for (const e of index) { const sec = SECTION[e.of ?? e.key]; if (sec) e.section = sec; else delete e.section; }
const order = (k) => SCREENS.findIndex((s) => s[0] === k.replace(/-full$/, "")) + (k.endsWith("-full") ? 0.5 : 0);
index.sort((a, b) => order(a.key) - order(b.key));
writeFileSync(indexFile, JSON.stringify(index, null, 1));
// a new version stamp tells the Rep builder plugin (Live sync) to rebuild
writeFileSync(new URL("version.json", DEST), JSON.stringify({ version: Date.now(), screens: index.length }));
process.exit(0); // pending 90 s safety timers would otherwise keep the process alive
