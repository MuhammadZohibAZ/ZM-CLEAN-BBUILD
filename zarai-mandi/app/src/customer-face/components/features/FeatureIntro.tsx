// Feature pop-ups (meeting of 14 December 2026): what each screen can do, with a picture of each use case and
// one line of text (featureCatalog.ts, FeaturePicture.tsx). The first time a screen opens, a card shows its
// features one by one (Next / Skip / Got it); once per screen. Every screen in the catalogue has them.
//
// The app tour goes first: no pop-up while it asks or runs, nor for the rest of a session it ran in
// (tourBusy()); none over an open sheet either. Account → App Tour shows the pop-ups again too.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { tourBusy } from "../AppTour";
import { useLang } from "../../shared/i18n/LangProvider";
import { makeFmt, type Fmt } from "../../screens/product-rates/format";
import { FEATURES, SCREEN_NAMES, isFeatureScreen, type Feature, type FeatureScreen } from "./featureCatalog";
import { FeaturePicture } from "./FeaturePicture";
import "./features.css";

const SEEN_KEY = "zm.features.popups";

function readSeen(): Record<string, true> {
  try {
    return JSON.parse(localStorage.getItem(SEEN_KEY) || "{}");
  } catch {
    return {};
  }
}
// Kept in memory too, so a blocked storage doesn't show them on every visit.
const seenNow = new Set<string>();
const isSeen = (s: FeatureScreen) => seenNow.has(s) || !!readSeen()[s];
function markSeen(s: FeatureScreen) {
  seenNow.add(s);
  const all = readSeen();
  all[s] = true;
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify(all));
  } catch {
    /* private mode */
  }
}
/** Account → App Tour: every screen's pop-up again. */
export function resetFeatureIntros() {
  seenNow.clear();
  try {
    localStorage.removeItem(SEEN_KEY);
  } catch {
    /* private mode */
  }
}

/** The tour, the "want a tour?" question or a sheet is on screen. */
const somethingOpen = () => !!document.querySelector(".zm-tour, .zm-tour-ask, .zm-tour-pill, .zm-sheet-overlay, [data-zm-feature-modal]");

/**
 * The pop-up for the screen on top (`screen`: its Screen id). `hidden`: something of the shell's own covers the
 * screen (a sheet, the voice overlay), so it waits.
 */
export function FeatureIntro({ screen, hidden = false }: { screen: string; hidden?: boolean }) {
  const { lang } = useLang();
  const f = makeFmt(lang);
  if (!isFeatureScreen(screen)) return null;
  return <PopupCards key={screen} f={f} screen={screen} list={FEATURES[screen]} hidden={hidden} />;
}

function PopupCards({ f, screen, list, hidden }: { f: Fmt; screen: FeatureScreen; list: Feature[]; hidden: boolean }) {
  const [open, setOpen] = useState(false);
  const hiddenRef = useRef(hidden);
  hiddenRef.current = hidden;
  // Once the screen has settled (data in, animations done) and nothing else is up: the first time only.
  useEffect(() => {
    if (isSeen(screen)) return;
    const t0 = Date.now();
    const id = window.setInterval(() => {
      if (Date.now() - t0 < 1200 || hiddenRef.current || tourBusy() || somethingOpen()) return;
      window.clearInterval(id);
      setOpen(true);
    }, 300);
    return () => window.clearInterval(id);
  }, [screen]);
  if (!open) return null;
  return (
    <FeatureModal
      f={f}
      screen={screen}
      list={list}
      start={0}
      onClose={() => {
        markSeen(screen);
        setOpen(false);
      }}
    />
  );
}

/** The card: picture, title and one line per feature, with dots and Next / Got it. */
function FeatureModal({ f, screen, list, start, onClose }: { f: Fmt; screen: FeatureScreen; list: Feature[]; start: number; onClose: () => void }) {
  const [i, setI] = useState(start);
  const x = list[i];
  const last = i === list.length - 1;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return createPortal(
    <div data-zm-feature-modal className="zm-feat-fade" onClick={onClose} style={{ position: "fixed", inset: 0, zIndex: 12500, background: "rgba(3,30,24,0.55)", display: "flex", alignItems: "center", justifyContent: "center", padding: 22 }}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={f.tx(`What you can do: ${SCREEN_NAMES[screen].en}`, `آپ کیا کر سکتے ہیں: ${SCREEN_NAMES[screen].ur}`)}
        dir={f.dir}
        className="zm-feat-pop"
        onClick={(e) => e.stopPropagation()}
        style={{ width: "100%", maxWidth: 360, background: "#fff", borderRadius: 26, padding: 14, boxShadow: "0 24px 60px rgba(0,0,0,0.35)", fontFamily: f.font }}
      >
        <div key={x.id} className="zm-feat-slide">
          <FeaturePicture kind={x.picture} height={168} />
          <div style={{ padding: "14px 6px 4px" }}>
            <div style={{ fontSize: 11.5, fontWeight: 800, letterSpacing: f.ur ? 0 : 0.6, textTransform: f.ur ? "none" : "uppercase", color: "#087F63", lineHeight: f.lh }}>
              {f.tx(`New on ${SCREEN_NAMES[screen].en}`, `${SCREEN_NAMES[screen].ur} پر نیا`)}
            </div>
            <div style={{ fontFamily: f.display, fontSize: 20, fontWeight: 800, color: "#183B34", marginTop: 2, lineHeight: f.ur ? 1.7 : 1.25 }}>{f.tx(x.title.en, x.title.ur)}</div>
            <div style={{ fontSize: 14.5, color: "#46635A", marginTop: 4, lineHeight: f.ur ? 1.9 : 1.45 }}>{f.tx(x.line.en, x.line.ur)}</div>
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "12px 6px 2px" }}>
          <div style={{ display: "flex", gap: 5, flex: 1 }} aria-label={f.tx(`${i + 1} of ${list.length}`, `${f.digits(list.length)} میں سے ${f.digits(i + 1)}`)}>
            {list.map((y, k) => (
              <button key={y.id} type="button" onClick={() => setI(k)} aria-label={f.tx(y.title.en, y.title.ur)} style={{ all: "unset", cursor: "pointer", width: k === i ? 18 : 7, height: 7, borderRadius: 4, background: k === i ? "#087F63" : "#CFE3DA", transition: "width .25s" }} />
            ))}
          </div>
          {!last && (
            <button type="button" onClick={onClose} style={{ all: "unset", cursor: "pointer", padding: "10px 10px", fontSize: 14, fontWeight: 700, color: "#5E7A70" }}>
              {f.tx("Skip", "چھوڑیں")}
            </button>
          )}
          <button
            type="button"
            onClick={() => (last ? onClose() : setI(i + 1))}
            style={{ all: "unset", cursor: "pointer", padding: "11px 20px", borderRadius: 14, background: "#087F63", color: "#fff", fontSize: 14.5, fontWeight: 800, whiteSpace: "nowrap" }}
          >
            {last ? f.tx("Got it", "ٹھیک ہے") : f.tx("Next", "اگلا")}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
