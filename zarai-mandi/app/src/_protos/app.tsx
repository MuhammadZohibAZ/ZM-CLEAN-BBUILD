// Live prototype: runs a design's screens as a real app — history, native-feeling transitions,
// sheets/dialogs/toasts that behave, a phone frame on desktop and full screen on a phone.
// Taps are resolved with the same public/_figma/links.json the Figma plugin and the tap audit use,
// so a change in one place reaches the app, Figma and the audit together.
// Open: /_rep-preview.html?app=p4
import { AnimatePresence, motion } from "framer-motion";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type React from "react";
import { enLabel, startUrdu } from "./urdu";
import { layoutAudit } from "./layoutAudit";

type Links = { auto?: Record<string, [string, number]>; base: Record<string, Record<string, string | string[]>>; extra: Record<string, Record<string, Record<string, string | string[]>>>; sub: string[] };
type Screens = Record<string, () => React.ReactElement>;

// where a tap goes: same rules as the plugin (label contains a key → destination; a list = first that exists)
function resolve(links: Links, variant: string, from: string, label: string, screens: Screens) {
  const rule = /^form-/.test(from) ? "form" : /^group-/.test(from) ? "forms" : from;
  const map = { ...(links.base[rule] || {}), ...((links.extra[variant] || {})[rule] || {}) };
  const hit = Object.keys(map).find((k) => label.includes(k));
  if (!hit) return null;
  const want = ([] as string[]).concat(map[hit]);
  if (want[0] === "@back") return "@back"; // back to wherever you came from (Figma: Back action)
  const to = want.find((k) => screens[k]);
  return to && to !== from ? to : null;
}
// the name a tappable element exports with (mirrors _figmaDump.ts nameOf)
function labelOf(el: HTMLElement, ur = false) {
  const aria = el.getAttribute("aria-label");
  if (aria) return aria;
  const txt = ur ? enLabel(el) : el.innerText?.trim().split("\n")[0]?.slice(0, 32);
  return txt ? `button · ${txt}` : "button";
}

type Motion = "push" | "pop" | "fade" | "tab";
function motionFor(sub: Set<string>, from: string, to: string): Motion {
  const rk = (k: string) => (/^form-/.test(k) ? "form" : /^group-/.test(k) ? "forms" : k);
  from = rk(from); to = rk(to);
  const overlay = /^(sheet|modal|toast|push)/;
  if (overlay.test(to) || overlay.test(from)) return "fade";
  if (to === "submitted" || (sub.has(to) && !sub.has(from))) return "push";
  if (sub.has(from) && !sub.has(to)) return "pop";
  return "tab";
}
const VARIANTS = {
  push: { initial: { x: "100%", boxShadow: "-20px 0 40px rgba(0,0,0,0.18)" }, animate: { x: 0 }, exit: { x: "-28%", opacity: 0.6 } },
  pop: { initial: { x: "-28%", opacity: 0.6 }, animate: { x: 0, opacity: 1 }, exit: { x: "100%" } },
  fade: { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } },
  tab: { initial: { opacity: 0, scale: 0.985 }, animate: { opacity: 1, scale: 1 }, exit: { opacity: 0 } },
};
// toasts and push banners go away by themselves, back to the screen underneath
// Urdu: Noto Sans Arabic for the words and its sister Noto Sans for the digits (same height and baseline, so numbers and words line up) (Inter keeps the English digits), lines tall enough that the script never clips,
// alignment is written as start/end in the screens, so it mirrors by itself; back/forward arrows point the Urdu way
const URDU_CSS = [
  "[data-app][data-lang=ur],[data-app][data-lang=ur] *{font-family:'Noto Sans Arabic','Noto Sans',sans-serif!important;letter-spacing:0!important;text-transform:none!important}",
  "[data-app][data-lang=ur] *{line-height:1.5!important}",
  "[data-app][data-lang=ur] select{direction:rtl}[data-app][data-lang=ur] input[dir=ltr]{text-align:right}", // inputs get their direction from urdu.ts
  "[data-app][data-lang=ur] [data-cur]{display:none}", // big Urdu amounts show the number alone; the unit sits in the label above (Urdu letters drop below a Latin baseline)
].join("");
// desktop phone frame: status bar + app (817) + home bar + bezel
const BAR_H = 47, HOME_H = 30, FRAME_H = BAR_H + 817 + HOME_H + 24;
const AUTO: Record<string, [string, number]> ={ toastSent: ["home", 2800], toastOnline: ["home", 2800], toastVideo: ["videos", 2800], pushReminder: ["home", 5000] };

// the opening moment: a line drawing of a mandi, the logo landing, the mandi's commodities rising around it, a loading line
const CROPS = ["wheat", "rice", "maize", "cotton", "chillies"];
// rich = the first time the app opens on this phone; after that a quick, plain start (logo + name, under a second)
function Splash({ rich }: { rich: boolean }) {
  const ease = [0.2, 0.8, 0.2, 1] as const;
  return (
    <motion.div initial={{ opacity: 1 }} exit={{ opacity: 0, scale: 1.03 }} transition={{ duration: 0.4 }}
      style={{ position: "absolute", inset: 0, zIndex: 60, pointerEvents: "none", overflow: "hidden", background: "linear-gradient(160deg, #0E645C 0%, #08443E 100%)", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
      <style>{"@keyframes zm-pop{from{opacity:0;transform:translateY(30px) scale(.4)}to{opacity:1;transform:none}}@keyframes zm-rise{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}@keyframes zm-float{from{transform:translateY(0) rotate(-4deg)}to{transform:translateY(-8px) rotate(4deg)}}"}</style>
      {/* the same soft wheat photo as the banners, in the brand green */}
      <motion.span aria-hidden="true" initial={{ opacity: 0, scale: 1.06 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 1.4, ease }}
        style={{ position: "absolute", inset: 0, background: "url(/assets/backgrounds/wheat-banner.jpg) center 45% / cover no-repeat", mixBlendMode: "overlay", opacity: 0.75 }} />
      <span aria-hidden="true" style={{ position: "absolute", inset: 0, background: "radial-gradient(circle at 50% 44%, rgba(8,68,62,0.15), rgba(8,68,62,0.7) 75%)" }} />
      <div style={{ position: "relative", width: 280, height: rich ? 230 : 130, marginTop: rich ? -40 : 0 }}>
        {rich && CROPS.map((c, i) => {
          const a = Math.PI * (1 - i / (CROPS.length - 1)); // left to right along a half circle
          const x = 140 + Math.cos(a) * 118 - 26, y = 150 - Math.sin(a) * 118 - 26;
          return (
            <span key={c}
              style={{ animation: `zm-pop .5s cubic-bezier(.2,.8,.2,1) ${0.35 + i * 0.09}s both, zm-float 1.6s ease-in-out ${0.85 + i * 0.09}s infinite alternate`, position: "absolute", left: x, top: y, width: 52, height: 52, borderRadius: 999, background: "#FFFFFF", boxShadow: "0 10px 20px -10px rgba(8,68,62,0.45)", display: "flex", alignItems: "center", justifyContent: "center" }}>
              <img src={`/src/icons/products/${c}200.png`} alt="" style={{ width: 36, height: 36, objectFit: "contain" }} />
            </span>
          );
        })}
        <span style={{ position: "absolute", left: 140 - 56, top: rich ? 150 - 56 : 10, width: 112, height: 112 }}>
          <motion.img src="/assets/brand/logo-circle.png" alt="" initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 220, damping: 16 }}
            style={{ position: "relative", width: 112, height: 112, borderRadius: 999, objectFit: "cover", objectPosition: "top", background: "#FFFFFF", boxShadow: "0 0 0 4px #FFFFFF, 0 8px 20px -12px rgba(8,68,62,0.35)" }} />
        </span>
      </div>
      <div style={{ animation: `zm-rise .5s cubic-bezier(.2,.8,.2,1) ${rich ? 0.55 : 0.15}s both`, position: "relative", textAlign: "center" }}>
        <span style={{ display: "block", font: "800 28px 'Montserrat', sans-serif", color: "#FFFFFF", letterSpacing: 0.2 }}>Zarai Mandi</span>
        <span style={{ display: "block", font: "600 22px/1.6 'Noto Nastaliq Urdu', serif", color: "#FECD85" }}>زرعی منڈی</span>
      </div>
    </motion.div>
  );
}

// the Urdu face is fetched as the app starts: a browser downloads a font only once some text needs it, so the first Urdu
// screen (or switching to Urdu) used to draw in a fallback face and then jump to the real one
const UR_FACE = new URLSearchParams(location.search).get("urfont") || "Noto Sans Arabic";
const loadUrFace = () => { for (const w of [400, 700]) document.fonts.load(`${w} 16px "${UR_FACE}"`, "ابت").catch(() => {}); };
if (UR_FACE !== "Noto Sans Arabic") { const l = document.createElement("link"); l.rel = "stylesheet"; l.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(UR_FACE)}:wght@400;500;600;700&display=swap`; l.onload = loadUrFace; document.head.appendChild(l); }
else loadUrFace();

// onSignOut: the real rep app (rep.html) has no sign-up screens of its own; going to one (log out) signs out instead
export function LiveApp({ variant, screens, start = "obLang", onSignOut }: { variant: string; screens: Screens; start?: string; onSignOut?: () => void }) {
  const [links, setLinks] = useState<Links | null>(null);
  const [stack, setStack] = useState<string[]>([start]);
  const [mode, setMode] = useState<Motion>("tab");
  const [scale, setScale] = useState(1);
  const [phone, setPhone] = useState(false);
  const [vh, setVh] = useState(817); // the app's height: the whole phone screen on a phone, 817 in the desktop frame
  const [richSplash] = useState(() => { try { const first = !localStorage.getItem("zm-opened"); localStorage.setItem("zm-opened", "1"); return first; } catch { return true; } });
  const [splash, setSplash] = useState(!new URLSearchParams(location.search).get("nosplash"));
  const swipe = useRef<number | null>(null);
  // English or Urdu (اردو): ?lang=ur, else the last choice on this phone
  const [lang, setLang] = useState<"en" | "ur">(() => { const q = new URLSearchParams(location.search).get("lang"); if (q === "ur" || q === "en") return q; try { return localStorage.getItem("zm-lang") === "ur" ? "ur" : "en"; } catch { return "en"; } });
  const ur = lang === "ur";
  // ?urfont=Name: preview another Urdu font (loaded from Google Fonts) to choose the best fit
  const urFont = new URLSearchParams(location.search).get("urfont");
  // how much bigger each previewed face needs to be to read like Noto Sans Arabic
  const FONT_GROW: Record<string, number> = { Lateef: 1.4, "Noto Naskh Arabic": 1.15, "Noto Nastaliq Urdu": 1.0, Gulzar: 1.05 };
  if (urFont) (window as unknown as { __urGrow?: number }).__urGrow = FONT_GROW[urFont] ?? 1.06;
  const appRef = useRef<HTMLDivElement>(null);
  useEffect(() => { try { localStorage.setItem("zm-lang", lang); } catch { /* private mode */ } if (!ur || !appRef.current) return; return startUrdu(appRef.current); }, [lang, ur, phone]); // phone: the app box is rebuilt when the layout switches
  const [flash, setFlash] = useState<{ n: number; text: string } | null>(null);
  const nudge = (text: string) => setFlash((f) => ({ n: (f?.n ?? 0) + 1, text }));
  const here = stack[stack.length - 1];
  const sub = useMemo(() => new Set(links?.sub ?? []), [links]);

  useEffect(() => { fetch("/_figma/links.json").then((r) => r.json()).then(setLinks).catch(() => setLinks({ base: {}, extra: {}, sub: [] })); }, []);
  useEffect(() => {
    const fit = () => {
      const small = window.innerWidth < 600;
      setPhone(small);
      // a phone: 400 wide scaled to the screen width, and as tall as the screen (no bars above or below)
      const s = small ? window.innerWidth / 400 : Math.min(1, (window.innerHeight - 110) / FRAME_H);
      setScale(s);
      setVh(small ? Math.round(window.innerHeight / s) : 817);
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);

  const popOne = useCallback(() => { setMode("pop"); setStack((s) => (s.length > 1 ? s.slice(0, -1) : s)); }, []);
  // every screen is a browser history entry: the phone's back button / back swipe goes back, like a real app
  useEffect(() => { window.addEventListener("popstate", popOne); return () => window.removeEventListener("popstate", popOne); }, [popOne]);
  const go = useCallback((to: string) => {
    if (onSignOut && /^ob[A-Z]/.test(to)) { onSignOut(); return; }
    if (to === "@back") { if ((window.history.state as { live?: number } | null)?.live) window.history.back(); else popOne(); return; }
    setStack((s) => {
      const from = s[s.length - 1];
      setMode(motionFor(sub, from, to));
      const back = s.lastIndexOf(to);
      return back >= 0 ? s.slice(0, back + 1) : [...s, to];
    });
    window.history.pushState({ live: 1 }, "");
  }, [sub, popOne, onSignOut]);

  // ?audit=1 (scripts/layout-audit.mjs): once the screen has settled, list cut-off / overflowing / overlapping text
  useEffect(() => { if (!new URLSearchParams(location.search).get("audit")) return; const t = setTimeout(() => { if (appRef.current) document.body.setAttribute("data-audit", JSON.stringify(layoutAudit(appRef.current))); }, 3500); return () => clearTimeout(t); }, []);

  // a short splash with the logo, as an installed app opens
  useEffect(() => { if (!splash) return; const t = setTimeout(() => setSplash(false), richSplash ? 2200 : 900); return () => clearTimeout(t); }, [splash]);

  // expose where we are, for scripts/proto-flow.mjs
  useEffect(() => { (window as unknown as { __liveHere?: string }).__liveHere = here; }, [here]);

  // timed screens
  useEffect(() => {
    const a = links?.auto?.[here] ? ([links.auto[here][0], links.auto[here][1] * 1000] as [string, number]) : AUTO[here];
    if (!a) return;
    const t = setTimeout(() => go(a[0]), a[1]);
    return () => clearTimeout(t);
  }, [here, go, links]);

  // "the form" means the product form you came from (Wheat stays Wheat); leaving a form returns to where you opened it
  const fit = (to: string) => {
    const formAt = stack.map((k) => /^form-/.test(k)).lastIndexOf(true);
    if (/^(form|formOpen|formCheck|formErrors)$/.test(to) && formAt >= 0) return stack[formAt];
    if (here === "modalDiscard" && to === "home" && formAt > 0) return stack[formAt - 1];
    const dirty = (window as unknown as { __p4Dirty?: () => boolean }).__p4Dirty;
    if (to === "modalDiscard" && dirty && !dirty()) return "@back";
    return to;
  };
  // ?deadtaps=1 (scripts/dead-taps.mjs): list every tappable thing on this screen that would do nothing
  useEffect(() => {
    if (!links || !new URLSearchParams(location.search).get("deadtaps")) return;
    const t = setTimeout(() => {
      const dead: string[] = [];
      for (const el of Array.from(appRef.current?.querySelectorAll<HTMLElement>("button, a") ?? [])) {
        if (el.closest("[data-nolinks]") || el.hasAttribute("data-local") || el.hasAttribute("disabled") || el.closest("[data-unit]") || el.getBoundingClientRect().width === 0) continue;
        if (el.tagName === "A" && /^https?:/.test(el.getAttribute("href") ?? "")) continue;
        const props = (el as unknown as Record<string, { onClick?: unknown } | undefined>)[Object.keys(el).find((k) => k.startsWith("__reactProps$")) ?? ""];
        if (typeof props?.onClick === "function") continue;
        const target = el.closest("[data-to]")?.getAttribute("data-to");
        if (target && screens[target]) continue;
        if (target && /^form-/.test(here) && /^(form|formOpen|formCheck|formErrors)$/.test(target)) continue;
        const label = labelOf(el, ur);
        if (label.includes("اردو") || resolve(links, variant, here, label, screens) || ["Today", "Forms", "Records", "Profile"].includes(label)) continue;
        dead.push(label);
      }
      document.body.setAttribute("data-dead", JSON.stringify([...new Set(dead)]));
    }, 2500);
    return () => clearTimeout(t);
  }, [links, here]); // eslint-disable-line react-hooks/exhaustive-deps

  const onClick = (e: React.MouseEvent) => {
    if (!links) return;
    const el = (e.target as HTMLElement).closest("button, a") as HTMLElement | null;
    if (el && phone && "vibrate" in navigator) navigator.vibrate(8); // a light tap feel (Android)
    // the English | اردو switch on the first screen picks that language
    if (el && el.closest("[data-unit]")) { const t = labelOf(el, ur); if (t.endsWith("English")) setLang("en"); else if (t.includes("اردو")) setLang("ur"); }
    if (!el || el.closest("[data-nolinks]") || el.hasAttribute("data-local")) return; // on-screen controls handle themselves
    if (el.tagName === "A" && /^https?:/.test(el.getAttribute("href") ?? "")) return; // website links open in the browser
    // which form the Rate form should show (P4: data-product="Vertical/Product")
    const prod = el.closest("[data-product]")?.getAttribute("data-product");
    if (prod) (window as unknown as { __p4Product?: string }).__p4Product = prod;
    // a button with its own handler (Edit, Same as yesterday, Fix it…) works on the screen itself
    const reactProps = (el as unknown as Record<string, { onClick?: unknown } | undefined>)[Object.keys(el).find((k) => k.startsWith("__reactProps$")) ?? ""];
    const ownHandler = typeof reactProps?.onClick === "function";
    // inside a product's form, its variants (all open / typo check / mistakes) are the same form: stay, let the screen react
    const inForm = /^form-/.test(here);
    // an explicit target (data-to) wins
    const target = el.closest("[data-to]")?.getAttribute("data-to");
    if (target && inForm && /^(form|formOpen|formCheck|formErrors)$/.test(target)) return;
    if (target && screens[target]) return go(fit(target));
    const label = labelOf(el, ur);
    // the language button on Today switches the whole app
    if (label.includes("اردو")) { setLang(ur ? "en" : "ur"); return; }
    const to = resolve(links, variant, here, label, screens);
    if (to) return go(fit(to));
    if (ownHandler) return;
    // the tab you are on: back to the top, like real apps
    if (["Today", "Forms", "Records", "Payments", "Profile", "Earnings"].includes(label)) {
      (e.currentTarget as HTMLElement).querySelectorAll("[data-body]").forEach((b) => b.scrollTo({ top: 0, behavior: "smooth" }));
      return;
    }
    nudge(label.includes("اردو") ? "The Urdu version isn't part of this prototype yet" : "No screen for this in the prototype yet");
  };

  const Screen = screens[here];
  const v = VARIANTS[mode];
  const device = (
    <div data-app ref={appRef} dir={ur ? "rtl" : "ltr"} data-lang={lang} style={{ width: 400, height: vh, position: "relative", overflow: "hidden", background: "#F4F8F6" }} onClickCapture={onClick}
      // swipe in from the left edge to go back (sub-pages)
      onPointerDown={(e) => { const x = e.clientX - e.currentTarget.getBoundingClientRect().left; swipe.current = x < 24 * scale && stack.length > 1 ? e.clientX : null; }}
      onPointerUp={(e) => { if (swipe.current !== null && e.clientX - swipe.current > 70) go("@back"); swipe.current = null; }}>
      {urFont && <style>{`html [data-app][data-lang=ur],html [data-app][data-lang=ur] *{font-family:'${urFont}','Noto Sans',sans-serif!important}`}</style>}
      <style>{"[data-app] [data-screen]{height:100%!important}[data-app] button{cursor:pointer;-webkit-tap-highlight-color:transparent;user-select:none;-webkit-user-select:none;transition:transform .12s ease,filter .12s ease}[data-app] button:active{transform:scale(.97);filter:brightness(.96)}[data-app] *::-webkit-scrollbar{display:none}[data-app] *{scrollbar-width:none}[data-app] [data-body]{overscroll-behavior:contain;-webkit-overflow-scrolling:touch}" + URDU_CSS + ""}</style>
      <AnimatePresence initial={false} mode="popLayout">
        <motion.div key={here} style={{ position: "absolute", inset: 0 }} initial={v.initial} animate={v.animate} exit={v.exit} transition={{ type: "tween", ease: [0.2, 0.8, 0.2, 1], duration: mode === "fade" ? 0.18 : 0.32 }}>
          {Screen ? <Screen /> : <p style={{ padding: 24 }}>Missing screen “{here}”</p>}
        </motion.div>
      </AnimatePresence>
      <AnimatePresence>
        {flash && (
          <motion.div key={flash.n} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} onAnimationComplete={() => setTimeout(() => setFlash(null), 1400)}
            style={{ position: "absolute", left: "50%", top: 14, transform: "translateX(-50%)", padding: "6px 12px", borderRadius: 999, background: "rgba(15,42,35,0.88)", color: "#fff", fontSize: 12, fontWeight: 700, zIndex: 50, whiteSpace: "nowrap", pointerEvents: "none" }}>
            {flash.text}
          </motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {splash && <Splash key="splash" rich={richSplash} />}
      </AnimatePresence>
    </div>
  );

  // desktop: a phone with a status bar, the camera island and the home bar
  const statusBar = (
    <div style={{ height: BAR_H, background: "#FFFFFF", display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 26px 0 30px", position: "relative", font: "700 15px 'Montserrat', sans-serif", color: "#12302C" }}>
      <span>9:41</span>
      <span style={{ position: "absolute", left: "50%", top: 9, transform: "translateX(-50%)", width: 118, height: 32, borderRadius: 20, background: "#000" }} />
      <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
        <svg width="18" height="12" viewBox="0 0 18 12"><rect x="0" y="8" width="3" height="4" rx="1" fill="#12302C" /><rect x="5" y="5.5" width="3" height="6.5" rx="1" fill="#12302C" /><rect x="10" y="3" width="3" height="9" rx="1" fill="#12302C" /><rect x="15" y="0" width="3" height="12" rx="1" fill="#12302C" /></svg>
        <svg width="16" height="12" viewBox="0 0 16 12"><path d="M8 11.5 5.6 9a3.4 3.4 0 0 1 4.8 0L8 11.5Zm-4.2-4.3L2.2 5.6a8.2 8.2 0 0 1 11.6 0l-1.6 1.6a5.9 5.9 0 0 0-8.4 0ZM.6 4 0 3.4a11.3 11.3 0 0 1 16 0l-.6.6-1 1a9.9 9.9 0 0 0-12.8 0L.6 4Z" fill="#12302C" /></svg>
        <svg width="27" height="13" viewBox="0 0 27 13"><rect x="0.5" y="0.5" width="23" height="12" rx="3.5" fill="none" stroke="#12302C" opacity="0.4" /><rect x="2" y="2" width="17" height="9" rx="2" fill="#12302C" /><rect x="24.5" y="4" width="2" height="5" rx="1" fill="#12302C" opacity="0.4" /></svg>
      </span>
    </div>
  );
  const homeBar = <div style={{ height: HOME_H, background: "#FFFFFF", display: "flex", alignItems: "center", justifyContent: "center" }}><span style={{ width: 134, height: 5, borderRadius: 3, background: "#12302C" }} /></div>;

  // a phone: the app fills the whole screen
  if (phone) return <div style={{ width: "100vw", height: "100dvh", overflow: "hidden", background: "#F4F8F6" }}><div style={{ width: 400, height: vh, transform: `scale(${scale})`, transformOrigin: "top left" }}>{device}</div></div>;
  return (
    <div style={{ minHeight: "100vh", background: "radial-gradient(circle at 50% 0%, #E6F2EC, #CFE3DA)", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 14, fontFamily: "Inter, sans-serif" }}>
      <div style={{ transform: `scale(${scale})`, transformOrigin: "top center", height: FRAME_H * scale }}>
        <div style={{ padding: 12, borderRadius: 62, background: "#0F1F1B", boxShadow: "0 40px 80px -30px rgba(4,54,44,0.6), inset 0 0 0 2px #2A3A36" }}>
          <div style={{ borderRadius: 50, overflow: "hidden", isolation: "isolate" }}>{statusBar}{device}{homeBar}</div>
        </div>
      </div>
      <div style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13, color: "#14302A" }}>
        <b>{variant.replace("/", "").toUpperCase()} live</b>
        <select value={here} onChange={(e) => { setMode("fade"); setStack([e.target.value]); }} style={{ padding: "6px 8px", borderRadius: 8, border: "1px solid #CFE3DA" }}>
          {Object.keys(screens).filter((k) => k !== "brand").map((k) => <option key={k} value={k}>{k}</option>)}
        </select>
        <button type="button" onClick={() => setLang(ur ? "en" : "ur")} style={{ padding: "6px 12px", borderRadius: 8, border: "1px solid #CFE3DA", background: "#fff", fontWeight: 700 }}>{ur ? "English" : "اردو"}</button>
        <button type="button" onClick={() => { setMode("fade"); setStack([start]); }} style={{ padding: "6px 12px", borderRadius: 8, border: 0, background: "#087F63", color: "#fff", fontWeight: 700 }}>Restart</button>
        <button type="button" disabled={stack.length < 2} onClick={() => go("@back")} style={{ padding: "6px 12px", borderRadius: 8, border: "1px solid #CFE3DA", background: "#fff", fontWeight: 700 }}>‹ Back</button>
      </div>
    </div>
  );
}
