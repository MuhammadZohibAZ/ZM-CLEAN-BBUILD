// Urdu screenshots of P4 screens for visual review, side by side with English.
// Usage: node scripts/ur-shots.mjs <outDir> key [key ...]   (env EN=1 adds the English shot, FONT overrides the Urdu font, H=2400 a taller window to see whole screens)
import { execFile } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const [out, ...keys] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const font = process.env.FONT ?? "Noto Naskh Arabic";
const shot = (key, lang) => new Promise((res) => execFile(CHROME, ["--headless=new", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=1", `--window-size=500,${process.env.H ?? 900}`, "--virtual-time-budget=7000",
  `--screenshot=${join(out, `${key}-${lang}.png`)}`, `http://localhost:8445/rep.html?app=p4&start=${key}&nosplash=1&lang=${lang}${process.env.REP ? "&rep=" + process.env.REP : ""}${lang === "ur" && font ? "&urfont=" + encodeURIComponent(font) : ""}`], { timeout: 60000 }, () => res()));
const jobs = keys.flatMap((k) => [...(process.env.ONLY_EN ? [] : [[k, "ur"]]), ...(process.env.EN || process.env.ONLY_EN ? [[k, "en"]] : [])]);
await Promise.all(Array.from({ length: 3 }, async () => { while (jobs.length) await shot(...jobs.shift()); }));
console.log("ok", keys.length);
