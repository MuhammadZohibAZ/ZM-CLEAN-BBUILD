// Feature pop-ups (meeting of 14 December 2026), shown the way a food app shows its latest deal: each time the
// app opens, on Home only, a card pops up with a picture and one line about something the app can do
// (featureCatalog.ts, FeaturePicture.tsx). Next goes through the rest; the ✕ closes it. A different feature leads
// each time (the next one after the last seen), so users keep being reminded of everything, Trends first.
// "Try Feature Now" closes the card and opens the feature itself (tryFeature.tsx).
//
// The app tour goes first: no pop-up while it asks or runs, nor for the rest of a session it ran in
// (tourBusy()); none over an open sheet either.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { tourBusy } from "../AppTour";
import { useLang } from "../../shared/i18n/LangProvider";
import { makeFmt, type Fmt } from "../../screens/product-rates/format";
import { FEATURES } from "./featureCatalog";
import { FeaturePicture } from "./FeaturePicture";
import { FeatureTry, TRY, startTry, type TryPlace } from "./tryFeature";
import "./features.css";

const NEXT_KEY = "zm.features.next";

function readNext(): number {
  try {
    const n = Number(localStorage.getItem(NEXT_KEY));
    return Number.isInteger(n) && n >= 0 ? n % FEATURES.length : 0;
  } catch {
    return 0;
  }
}
function saveNext(n: number) {
  try {
    localStorage.setItem(NEXT_KEY, String(n % FEATURES.length));
  } catch {
    /* private mode */
  }
}
// Once per app open (a reload or a fresh start of the app), not every time Home comes back.
let shownThisOpen = false;

/** Account → App Tour: the pop-ups start again from the first feature. */
export function resetFeatureIntros() {
  shownThisOpen = false;
  saveNext(0);
}

/** The tour, the "want a tour?" question or a sheet is on screen. */
const somethingOpen = () => !!document.querySelector(".zm-tour, .zm-tour-ask, .zm-tour-pill, .zm-sheet-overlay, [data-zm-feature-modal]");

/**
 * The pop-up, on Home (`screen`: the Screen id on top). `hidden`: something of the shell's own covers the
 * screen (a sheet, the voice overlay), so it waits. `onOpenPlace`: opens the screen of a feature being tried.
 */
export function FeatureIntro({ screen, hidden = false, onOpenPlace }: { screen: string; hidden?: boolean; onOpenPlace: (p: TryPlace) => void }) {
  const { lang } = useLang();
  const f = makeFmt(lang);
  const onTry = (id: string) => {
    onOpenPlace(TRY[id].place);
    startTry(id);
  };
  return (
    <>
      {screen === "home" && <HomePopup f={f} hidden={hidden} onTry={onTry} />}
      <FeatureTry screen={screen} />
    </>
  );
}

function HomePopup({ f, hidden, onTry }: { f: Fmt; hidden: boolean; onTry: (id: string) => void }) {
  const [start, setStart] = useState<number | null>(null);
  const hiddenRef = useRef(hidden);
  hiddenRef.current = hidden;
  // Once Home has settled (data in, animations done) and nothing else is up.
  useEffect(() => {
    if (shownThisOpen) return;
    const t0 = Date.now();
    const id = window.setInterval(() => {
      if (shownThisOpen) return window.clearInterval(id);
      if (Date.now() - t0 < 1200 || document.hidden || hiddenRef.current || tourBusy() || somethingOpen()) return;
      window.clearInterval(id);
      shownThisOpen = true;
      setStart(readNext());
    }, 300);
    return () => window.clearInterval(id);
  }, []);
  if (start === null) return null;
  return (
    <FeatureModal
      f={f}
      start={start}
      onClose={(at) => {
        saveNext(at + 1);
        setStart(null);
      }}
      onTry={(at) => {
        saveNext(at + 1);
        setStart(null);
        onTry(FEATURES[at].id);
      }}
    />
  );
}

/** The card: picture, where it is, title and one line; Next goes on, ✕ closes. `at`: the feature last seen. */
function FeatureModal({ f, start, onClose, onTry }: { f: Fmt; start: number; onClose: (at: number) => void; onTry: (at: number) => void }) {
  const n = FEATURES.length;
  const [k, setK] = useState(0); // how many on from `start`
  const at = (start + k) % n;
  const x = FEATURES[at];
  const last = k === n - 1;
  const close = () => onClose(at);
  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && closeRef.current();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  // Swipe sideways to move between features.
  const touchX = useRef<number | null>(null);
  const go = (d: 1 | -1) => setK((v) => Math.min(n - 1, Math.max(0, v + d)));

  return createPortal(
    <div data-zm-feature-modal className="zm-feat-fade" onClick={close} style={{ position: "fixed", inset: 0, zIndex: 12500, background: "rgba(3,30,24,0.55)", display: "flex", alignItems: "center", justifyContent: "center", padding: 22 }}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={f.tx("App features", "ایپ کی خصوصیات")}
        dir={f.dir}
        className="zm-feat-pop"
        onClick={(e) => e.stopPropagation()}
        onTouchStart={(e) => (touchX.current = e.touches[0].clientX)}
        onTouchEnd={(e) => {
          if (touchX.current === null) return;
          const dx = e.changedTouches[0].clientX - touchX.current;
          touchX.current = null;
          if (Math.abs(dx) < 40) return;
          const forward = f.dir === "rtl" ? dx > 0 : dx < 0;
          go(forward ? 1 : -1);
        }}
        style={{ position: "relative", width: "100%", maxWidth: 360, background: "#fff", borderRadius: 26, padding: 14, boxShadow: "0 24px 60px rgba(0,0,0,0.35)", fontFamily: f.font }}
      >
        <button
          type="button"
          onClick={close}
          aria-label={f.tx("Close", "بند کریں")}
          title={f.tx("Close", "بند کریں")}
          style={{ all: "unset", cursor: "pointer", position: "absolute", top: 22, insetInlineEnd: 22, zIndex: 2, width: 32, height: 32, borderRadius: 16, background: "rgba(255,255,255,0.92)", boxShadow: "0 2px 8px rgba(0,0,0,0.15)", display: "flex", alignItems: "center", justifyContent: "center" }}
        >
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="#183B34" strokeWidth="2.8" strokeLinecap="round" aria-hidden>
            <path d="M18 6 6 18M6 6l12 12" />
          </svg>
        </button>
        <div key={x.id} className="zm-feat-slide">
          <FeaturePicture kind={x.picture} height={168} />
          <div style={{ padding: "14px 6px 4px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
              <span style={{ fontSize: 11, fontWeight: 800, letterSpacing: f.ur ? 0 : 0.5, textTransform: f.ur ? "none" : "uppercase", color: "#fff", background: "#F2A93B", borderRadius: 999, padding: "2px 9px", lineHeight: f.lh }}>
                {f.tx("App features", "ایپ کی خصوصیات")}
              </span>
              <span style={{ fontSize: 11.5, fontWeight: 800, color: "#087F63", lineHeight: f.lh }}>{f.tx(x.where.en, x.where.ur)}</span>
            </div>
            <div style={{ fontFamily: f.display, fontSize: 20, fontWeight: 800, color: "#183B34", marginTop: 4, lineHeight: f.ur ? 1.7 : 1.25 }}>{f.tx(x.title.en, x.title.ur)}</div>
            <div style={{ fontSize: 14.5, color: "#46635A", marginTop: 4, lineHeight: f.ur ? 1.9 : 1.45 }}>{f.tx(x.line.en, x.line.ur)}</div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onTry(at)}
          style={{ all: "unset", boxSizing: "border-box", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 8, width: "calc(100% - 12px)", margin: "12px 6px 0", minHeight: 48, padding: "8px 16px", borderRadius: 14, background: "#087F63", color: "#fff", fontSize: f.ur ? 16 : 15.5, fontWeight: 800, boxShadow: "0 6px 16px rgba(8,127,99,0.3)" }}
        >
          {f.tx("Try Feature Now", "ابھی آزمائیں")}
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden style={{ transform: f.ur ? "scaleX(-1)" : undefined }}>
            <path d="M5 12h14M13 6l6 6-6 6" />
          </svg>
        </button>
        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 6px 2px" }}>
          <div style={{ flex: 1, display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ fontSize: 12, fontWeight: 800, color: "#5E7A70", whiteSpace: "nowrap" }}>{f.tx(`${k + 1} of ${n}`, `${f.digits(n)} میں سے ${f.digits(k + 1)}`)}</span>
            <span style={{ flex: 1, maxWidth: 90, height: 4, borderRadius: 2, background: "#E3F3EC", overflow: "hidden", direction: "ltr", transform: f.ur ? "scaleX(-1)" : undefined }}>
              <span style={{ display: "block", height: "100%", width: `${((k + 1) / n) * 100}%`, background: "#087F63", transition: "width .25s" }} />
            </span>
          </div>
          {k > 0 && (
            <button type="button" onClick={() => go(-1)} style={{ all: "unset", cursor: "pointer", padding: "10px 8px", fontSize: 14, fontWeight: 700, color: "#5E7A70" }}>
              {f.tx("Back", "پیچھے")}
            </button>
          )}
          <button
            type="button"
            onClick={() => (last ? close() : go(1))}
            style={{ all: "unset", cursor: "pointer", padding: "10px 18px", borderRadius: 14, background: "#E3F3EC", color: "#087F63", fontSize: 14.5, fontWeight: 800, whiteSpace: "nowrap" }}
          >
            {last ? f.tx("Got it", "ٹھیک ہے") : f.tx("Next", "اگلا")}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
