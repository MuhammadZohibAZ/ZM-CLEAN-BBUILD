// "Try Feature Now" on a feature pop-up (FeatureIntro.tsx): opens the screen the feature lives on, does the taps
// that lead to it (the Trends tab, a filter drawer …), then lights it for a few seconds so the user sees where it
// is. Nothing is blocked while it is lit. Rates features open on Wheat, as the app tour does.
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";

import { scroller, visibleEl } from "../AppTour";

/** Where a feature lives, for the shell to open (CustomerFaceApp's openFeatureScreen). */
export type TryPlace = "home" | "product" | "rates" | "updates" | "news" | "account" | "billing";

type Recipe = {
  place: TryPlace;
  /** Tapped in order, each as soon as it is on screen. */
  taps?: string[];
  /** Lit at the end: the first of these that is on screen. None: the last tap shows the feature itself. */
  show?: string[];
  /** Put the cursor in it. */
  focus?: string;
  /** The screen the taps end on, when it isn't `place`. */
  endsOn?: TryPlace;
};

const TRENDS_TAB = '[data-tour="rates-tabs"] [data-tab="trends"]';

/** By feature id (featureCatalog.ts). */
export const TRY: Record<string, Recipe> = {
  trends: { place: "rates", taps: [TRENDS_TAB], show: ["tr-chart"] },
  period: { place: "rates", taps: [TRENDS_TAB], show: ["tr-period"] },
  arrivals: { place: "rates", taps: [TRENDS_TAB, '[data-tour="tr-mode"] button:nth-child(2)'], show: ["tr-chart"] },
  candles: { place: "rates", taps: [TRENDS_TAB, '[data-tour="tr-type"] button:nth-child(2)'], show: ["tr-chart"] },
  "next-week": { place: "rates", show: ["[data-zm-updates-box]"] },
  best: { place: "rates", taps: ["rates-next"], show: ["rates-hero"] },
  table: { place: "rates", show: ['[data-tour="mandi-table"] tbody tr', "rates-mandis"] },
  place: { place: "rates", show: ["rates-filters"] },
  favourites: { place: "rates", show: ["rates-star"] },
  "market-updates": { place: "updates", show: ['[data-tour="updates-list"] button'] },
  "listen-update": { place: "updates", taps: ['[data-tour="updates-list"]:not([data-zm-loading]) button'], show: ["[data-zm-update-actions] button"] },
  search: { place: "home", focus: '[data-tour="search"] input', show: ["search"] },
  products: { place: "home", show: ["products-row"] },
  cards: { place: "product", show: ['[data-tour="bp-cards"] > :first-child'] },
  filters: { place: "product", taps: ["bp-filters"], show: ["bp-rate-types"] },
  call: { place: "home", taps: ["call"] },
  voice: { place: "home", show: ["voice"] },
  videos: { place: "news", show: ["reels-tabs"] },
  "mini-player": { place: "news", taps: ["reels-min"], show: ["[data-zm-mini]"], endsOn: "home" },
  trial: { place: "account", taps: ['[data-tour="acc-account"] button'], show: ["acc-trials", "[data-zm-plan]"] },
  pay: { place: "billing", taps: ["[data-zm-to-payment]"], show: ["[data-zm-pay-ways]"] },
};

/** Screen ids (shared/types.ts) → places. Account pages open over Home. */
const PLACE_OF: Record<string, TryPlace> = { home: "home", "byproduct-combined": "product", "product-rates": "rates", updates: "updates", news: "news", billing: "billing" };
const screenOf = (p: TryPlace): TryPlace => (p === "account" ? "home" : p);

let trying: string | null = null;
const listeners = new Set<() => void>();
function setTrying(id: string | null) {
  trying = id;
  listeners.forEach((l) => l());
}
const useTrying = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => trying,
  );
/** A feature is being tried on this screen: its own pop-ups stay down, so they don't cover it. */
export const useFeatureTryActive = () => useTrying() !== null;
export const startTry = (id: string) => setTrying(id);

const WAIT_MS = 25000; // for a part to load (mobile data can be slow)
const LIT_MS = 4500;
const PAD = 5;

/** Runs the feature being tried. `screen`: the Screen id on top. */
export function FeatureTry({ screen }: { screen: string }) {
  const id = useTrying();
  return id && TRY[id] ? <Runner key={id} recipe={TRY[id]} here={PLACE_OF[screen]} /> : null;
}

type Box = { left: number; top: number; width: number; height: number };

function Runner({ recipe, here }: { recipe: Recipe; here?: TryPlace }) {
  const [box, setBox] = useState<Box | null>(null);
  const hereRef = useRef(here);
  hereRef.current = here;

  useEffect(() => {
    const taps = [...(recipe.taps ?? [])];
    const start = screenOf(recipe.place);
    const end = screenOf(recipe.endsOn ?? recipe.place);
    let since = Date.now(); // of the part being waited for
    let arrived = false;
    let scrolled = false;
    let litAt = 0;
    let over = false; // shown (or given up): only waiting for the user to leave the screen

    const tick = () => {
      const at = hereRef.current;
      if (!arrived) {
        if (at !== start) return;
        arrived = true;
        since = Date.now();
      } else if (at !== end && (at !== start || !taps.length)) {
        // Left the screen: done. (Between the two screens of a recipe, the last tap is still taking effect.)
        if (over || litAt || Date.now() - since > 1500) setTrying(null);
        return;
      }
      if (over) return;
      if (!litAt && Date.now() - since > WAIT_MS) {
        over = true; // not there (no data for it today): the user is on the right screen anyway
        return;
      }
      // The rates are still loading: lit now, it would be over before there is anything to see.
      if (!litAt && document.querySelector("[data-zm-busy]")) return;
      if (taps.length) {
        const el = visibleEl(taps[0]);
        if (!el) return;
        taps.shift();
        since = Date.now();
        el.click();
        return;
      }
      if (recipe.focus) document.querySelector<HTMLElement>(recipe.focus)?.focus();
      if (!recipe.show) {
        over = true;
        return;
      }
      let el: HTMLElement | null = null;
      for (const s of recipe.show) if ((el = visibleEl(s))) break;
      if (!el) return setBox(null);
      let r = el.getBoundingClientRect();
      if (!scrolled) {
        scrolled = true;
        const room = window.innerHeight - 96; // above the menu bar
        const sc = scroller(el);
        if (sc && (r.top < 0 || r.bottom > room)) {
          const top = r.height < room * 0.7 ? (room - r.height) / 2 : Math.min(140, window.innerHeight * 0.18);
          sc.scrollBy({ top: r.top - top, behavior: "smooth" });
          r = el.getBoundingClientRect();
        }
      }
      litAt ||= Date.now();
      if (Date.now() - litAt > LIT_MS) {
        over = true;
        setBox(null);
        return;
      }
      const left = Math.max(3, r.left - PAD);
      const top = Math.max(3, r.top - PAD);
      const next = { left, top, width: Math.min(window.innerWidth - 3, r.right + PAD) - left, height: Math.min(window.innerHeight - 3, r.bottom + PAD) - top };
      setBox(next.height > 8 ? next : null);
    };
    tick();
    const timer = window.setInterval(tick, 120);
    // A tap anywhere: the user has it from here.
    const onTap = (e: PointerEvent) => {
      if (!e.isTrusted || !litAt) return;
      over = true;
      setBox(null);
    };
    window.addEventListener("pointerdown", onTap, true);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("pointerdown", onTap, true);
    };
  }, [recipe]);

  if (!box) return null;
  // Above the app's sheets (z 12000); taps go through it.
  return createPortal(<div className="zm-try-ring" aria-hidden style={{ ...box, borderRadius: Math.min(18, box.height / 2) }} />, document.body);
}
