// Feature pop-ups (meeting of 14 December 2026): telling customers what each screen can do, with a picture of
// each use case and one line of text (featureCatalog.ts, FeaturePicture.tsx). Three ways to test, picked in the
// desktop mockup's top-left box (per screen), or with ?features=1|2|3:
//
//   1. Pop-up cards: the first time a screen opens, a card with the picture and one line per feature
//      (Next / Got it), once per screen.
//   2. One-line banner: a slim banner above the menu bar slides through the screen's features; tap it for the
//      card, × hides it on that screen.
//   3. Features section: a "Features" button above the menu bar opens a page of picture cards: this screen's
//      features first, then everything else in the app.
//
// The app tour (AppTour.tsx) and open sheets go first: a pop-up waits until neither is on screen.
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";

import { onScreenVariantPick, publishScreenVariants } from "../../../lib/device-bridge";
import { useLang } from "../../shared/i18n/LangProvider";
import { makeFmt, type Fmt } from "../../screens/product-rates/format";
import { BottomSheet } from "../../screens/product-rates/ui";
import "../../screens/product-rates/productRates.css";
import { FEATURES, SCREEN_NAMES, isFeatureScreen, type Feature, type FeatureScreen } from "./featureCatalog";
import { FeaturePicture, FeatureThumb } from "./FeaturePicture";
import "./features.css";

// ─── Which way (testing) ──────────────────────────────────────────────────────

export type FeatureVariant = 1 | 2 | 3;
const VARIANTS: { id: FeatureVariant; label: string; hint: string }[] = [
  { id: 1, label: "Pop-up Cards", hint: "Option 1: a pop-up card with a picture and one line per feature, the first time each screen opens" },
  { id: 2, label: "One-line Banner", hint: "Option 2: a slim banner above the menu bar slides through the screen's features; tap it for the picture" },
  { id: 3, label: "Features Section", hint: "Option 3: a Features button opens a page of picture cards, this screen's first" },
];
const VARIANT_KEY = "zm.features.variant";
const SEEN_KEY = "zm.features.seen";
const RAIL = "features";

const parse = (v: string | null | undefined): FeatureVariant | null => (v === "1" || v === "2" || v === "3" ? (Number(v) as FeatureVariant) : null);

let variant: FeatureVariant = (() => {
  try {
    return parse(new URLSearchParams(window.location.search).get("features")) ?? parse(localStorage.getItem(VARIANT_KEY)) ?? 1;
  } catch {
    return 1;
  }
})();
const listeners = new Set<() => void>();
function setVariant(v: FeatureVariant) {
  variant = v;
  try {
    localStorage.setItem(VARIANT_KEY, String(v));
  } catch {
    /* private mode */
  }
  listeners.forEach((l) => l());
}
const useVariant = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => variant,
  );

// What the reader has already seen: the pop-up per screen (1), a banner hidden per screen (2), the section's
// new-features dot (3).
function readSeen(): Record<string, true> {
  try {
    return JSON.parse(localStorage.getItem(SEEN_KEY) || "{}");
  } catch {
    return {};
  }
}
const seenKey = (v: FeatureVariant, s: FeatureScreen) => `${v}:${s}`;
const isSeen = (v: FeatureVariant, s: FeatureScreen) => !!readSeen()[seenKey(v, s)];
function markSeen(v: FeatureVariant, s: FeatureScreen, on = true) {
  const all = readSeen();
  if (on) all[seenKey(v, s)] = true;
  else delete all[seenKey(v, s)];
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify(all));
  } catch {
    /* private mode */
  }
}
/** Settings → App Tour can call this to show every screen's features again. */
export function resetFeatureIntros() {
  try {
    localStorage.removeItem(SEEN_KEY);
  } catch {
    /* private mode */
  }
}

/** The tour, the "show tutorial?" question or a sheet is on screen. */
const somethingOpen = () => !!document.querySelector(".zm-tour, .zm-tour-ask, .zm-sheet-overlay, [data-zm-feature-modal]");

/** Above the menu bar. */
const ABOVE_NAV = "calc(env(safe-area-inset-bottom, 0px) + 96px)";

// ─── The shell piece ──────────────────────────────────────────────────────────

/**
 * Draws the picked way for the screen on top (`screen`: its Screen id). `hidden`: something of the shell's own
 * covers the screen (a sheet, the voice overlay), so nothing new opens.
 */
export function FeatureIntro({ screen, hidden = false }: { screen: string; hidden?: boolean }) {
  const { lang } = useLang();
  const f = makeFmt(lang);
  const v = useVariant();
  const s = isFeatureScreen(screen) ? screen : null;
  const [replay, setReplay] = useState(0);

  // The mockup's top-left box: the three ways, for the screen on top.
  useEffect(() => {
    if (!s) {
      publishScreenVariants(null, RAIL);
      return;
    }
    publishScreenVariants({
      key: RAIL,
      placement: "left",
      title: `Feature pop-ups · ${SCREEN_NAMES[s].en}`,
      active: String(v),
      options: VARIANTS.map((o) => ({ id: String(o.id), label: o.label, hint: o.hint })),
    });
  }, [s, v]);
  useEffect(() => () => publishScreenVariants(null, RAIL), []);
  // Picking a way (even the same one again) shows it afresh on this screen.
  const screenRef = useRef(s);
  screenRef.current = s;
  useEffect(
    () =>
      onScreenVariantPick((id) => {
        const next = parse(id);
        if (!next) return;
        const cur = screenRef.current;
        if (cur) markSeen(next, cur, false);
        setVariant(next);
        setReplay((n) => n + 1);
      }, RAIL),
    [],
  );

  if (!s) return null;
  const list = FEATURES[s];
  if (v === 1) return <PopupCards key={`${s}|${replay}`} f={f} screen={s} list={list} hidden={hidden} />;
  if (v === 2) return <OneLineBanner key={`${s}|${replay}`} f={f} screen={s} list={list} hidden={hidden} />;
  return <FeaturesSection key={`${s}|${replay}`} f={f} screen={s} hidden={hidden} />;
}

// ─── 1. Pop-up cards ──────────────────────────────────────────────────────────

function PopupCards({ f, screen, list, hidden }: { f: Fmt; screen: FeatureScreen; list: Feature[]; hidden: boolean }) {
  const [open, setOpen] = useState(false);
  const hiddenRef = useRef(hidden);
  hiddenRef.current = hidden;
  // Once the screen has settled (data in, animations done) and nothing else is up: the first time only.
  useEffect(() => {
    if (isSeen(1, screen)) return;
    const t0 = Date.now();
    const id = window.setInterval(() => {
      if (Date.now() - t0 < 1200 || hiddenRef.current || somethingOpen()) return;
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
        markSeen(1, screen);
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

// ─── 2. One-line banner ───────────────────────────────────────────────────────

function OneLineBanner({ f, screen, list, hidden }: { f: Fmt; screen: FeatureScreen; list: Feature[]; hidden: boolean }) {
  const [gone, setGone] = useState(() => isSeen(2, screen));
  const [i, setI] = useState(0);
  const [open, setOpen] = useState<number | null>(null);
  useEffect(() => {
    if (gone || open !== null || list.length < 2) return;
    const id = window.setInterval(() => setI((n) => (n + 1) % list.length), 4500);
    return () => window.clearInterval(id);
  }, [gone, open, list.length]);
  if (gone) return null;
  const x = list[i];
  return (
    <>
      {!hidden && (
        <div className="zm-feat-rise" dir={f.dir} style={{ position: "absolute", left: 12, right: 12, bottom: ABOVE_NAV, zIndex: 60, fontFamily: f.font }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, background: "#fff", borderRadius: 18, padding: "7px 8px", border: "1px solid rgba(8,127,99,0.18)", boxShadow: "0 10px 26px rgba(18,65,48,0.18)" }}>
            <button
              type="button"
              onClick={() => setOpen(i)}
              aria-label={f.tx(`${x.title.en}: ${x.line.en} Tap to see how.`, `${x.title.ur}: ${x.line.ur} دیکھنے کے لیے دبائیں۔`)}
              style={{ all: "unset", cursor: "pointer", flex: 1, minWidth: 0, display: "flex", alignItems: "center", gap: 10 }}
            >
              <FeatureThumb kind={x.picture} size={40} />
              <span key={x.id} className="zm-feat-slide" style={{ flex: 1, minWidth: 0, fontSize: 13.5, lineHeight: f.ur ? 1.9 : 1.3, color: "#183B34", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                <b style={{ fontWeight: 800, color: "#087F63" }}>{f.tx(x.title.en, x.title.ur)}</b>
                <span style={{ color: "#46635A" }}> · {f.tx(x.line.en, x.line.ur)}</span>
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                markSeen(2, screen);
                setGone(true);
              }}
              aria-label={f.tx("Hide tips on this screen", "اس اسکرین پر مشورے چھپائیں")}
              style={{ all: "unset", cursor: "pointer", width: 28, height: 28, borderRadius: 14, display: "flex", alignItems: "center", justifyContent: "center", color: "#5E7A70", fontSize: 16, flexShrink: 0 }}
            >
              ×
            </button>
          </div>
        </div>
      )}
      {open !== null && <FeatureModal f={f} screen={screen} list={list} start={open} onClose={() => setOpen(null)} />}
    </>
  );
}

// ─── 3. Features section ──────────────────────────────────────────────────────

function FeaturesSection({ f, screen, hidden }: { f: Fmt; screen: FeatureScreen; hidden: boolean }) {
  const [open, setOpen] = useState(false);
  const [fresh, setFresh] = useState(() => !isSeen(3, screen));
  return (
    <>
      {!hidden && (
        <button
          type="button"
          className="zm-feat-rise"
          onClick={() => {
            markSeen(3, screen);
            setFresh(false);
            setOpen(true);
          }}
          aria-label={f.tx("Features: what you can do here", "خصوصیات: آپ یہاں کیا کر سکتے ہیں")}
          style={{
            all: "unset", cursor: "pointer", position: "absolute", bottom: ABOVE_NAV, insetInlineEnd: 14, zIndex: 60,
            display: "flex", alignItems: "center", gap: 7, padding: "9px 14px 9px 11px", borderRadius: 999,
            background: "#0B5D49", color: "#fff", fontSize: 13.5, fontWeight: 800, fontFamily: f.font,
            boxShadow: "0 10px 24px rgba(11,93,73,0.35)", direction: f.dir,
          }}
        >
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" aria-hidden>
            <path d="M12 3l1.8 4.6L18.5 9l-4.7 1.6L12 15l-1.8-4.4L5.5 9l4.7-1.4z" fill="#FFD27A" />
            <path d="M18.5 14.5l.8 2 2 .8-2 .7-.8 2-.8-2-2-.7 2-.8z" fill="#fff" />
          </svg>
          {f.tx("Features", "خصوصیات")}
          {fresh && <span aria-hidden style={{ width: 8, height: 8, borderRadius: 4, background: "#F2A93B", boxShadow: "0 0 0 3px rgba(242,169,59,0.3)" }} />}
        </button>
      )}
      {open && <FeaturesSheet f={f} screen={screen} onClose={() => setOpen(false)} />}
    </>
  );
}

/** Every feature in the app, as picture cards: this screen's first, then the others screen by screen. */
function FeaturesSheet({ f, screen, onClose }: { f: Fmt; screen: FeatureScreen; onClose: () => void }) {
  const order = useMemo(() => [screen, ...(Object.keys(FEATURES) as FeatureScreen[]).filter((s) => s !== screen)], [screen]);
  return (
    <BottomSheet onClose={onClose} title={f.tx("Features", "خصوصیات")} subtitle={f.tx("What you can do in Zarai Mandi", "زرعی منڈی میں آپ کیا کر سکتے ہیں")} dir={f.dir} font={f.font} display={f.display}>
      {order.map((s, gi) => (
        <section key={s} style={{ marginTop: gi ? 18 : 2 }}>
          <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: f.ur ? 0 : 0.6, textTransform: f.ur ? "none" : "uppercase", color: gi ? "#5E7A70" : "#087F63", marginBottom: 8, lineHeight: f.lh }}>
            {gi ? f.tx(SCREEN_NAMES[s].en, SCREEN_NAMES[s].ur) : f.tx(`On this screen · ${SCREEN_NAMES[s].en}`, `اس اسکرین پر · ${SCREEN_NAMES[s].ur}`)}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: gi ? "1fr 1fr" : "1fr", gap: 10 }}>
            {FEATURES[s].map((x) => (
              <article key={x.id} style={{ background: "#fff", border: "1px solid #DCEBE4", borderRadius: 18, padding: 8, boxShadow: "0 2px 8px rgba(18,65,48,0.05)" }}>
                <FeaturePicture kind={x.picture} height={gi ? 92 : 140} radius={13} />
                <div style={{ padding: "8px 4px 2px" }}>
                  <div style={{ fontSize: gi ? 13.5 : 15.5, fontWeight: 800, color: "#183B34", lineHeight: f.ur ? 1.7 : 1.25 }}>{f.tx(x.title.en, x.title.ur)}</div>
                  <div style={{ fontSize: gi ? 12 : 13.5, color: "#46635A", marginTop: 2, lineHeight: f.ur ? 1.8 : 1.4 }}>{f.tx(x.line.en, x.line.ur)}</div>
                </div>
              </article>
            ))}
          </div>
        </section>
      ))}
    </BottomSheet>
  );
}
