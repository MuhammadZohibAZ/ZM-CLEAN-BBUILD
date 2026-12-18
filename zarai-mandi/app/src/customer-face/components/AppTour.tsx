import React, { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { URDU_FONT, useLang } from "../shared/i18n/LangProvider";
import { speakText, stopSpeaking } from "../shared/voice";

// ─── APP TOUR ─────────────────────────────────────────────────────────────────
// The first time Home opens, the app asks whether the user wants a tour. Yes: one walk through the whole app,
// start to end, with one step counter: Home (products, search, call, favourites, Market Updates, menu bar) →
// a product's by-product cards → a by-product's rates (rate, filters, mandis, its market update, ☆) → Trends →
// Market Updates → Entertainment → back Home, "You're all set" (the video's small window closes). Moving on to the next screen is a "Try it"
// step: the user taps the lit part; "Do it for me" taps it for them. If the user leaves the path, a small
// "Continue tour" pill brings them back to where the tour is (or ends it). No: nothing is shown.
// Account → App Tour starts it again. The test link takes ?tour=0 (no tour) or ?tour=1 (ask again, fresh).
// Feature pop-ups (features/FeatureIntro.tsx) wait while the tour is asking or running (tourBusy()).

const STORE_KEY = "zm_tutorial_v3";

export type TourScreen = "home" | "profile" | "viewall" | "account" | "product" | "rates" | "trends" | "updates" | "news";
type Mode = "ask" | "on" | "off" | "done";
type Store = { mode: Mode; stage: number };

function readStore(): Store {
  try {
    const s = JSON.parse(window.localStorage.getItem(STORE_KEY) || "null");
    if (s && ["ask", "on", "off", "done"].includes(s.mode)) return { mode: s.mode, stage: Number.isInteger(s.stage) ? s.stage : 0 };
  } catch {
    /* blocked storage: ask */
  }
  return { mode: "ask", stage: 0 };
}
// Kept in memory too, so nothing repeats in a session where storage is blocked.
let store: Store | null = null;
const getStore = () => (store ??= readStore());
function saveStore(next: Partial<Store>) {
  store = { ...getStore(), ...next };
  try {
    window.localStorage.setItem(STORE_KEY, JSON.stringify(store));
  } catch {
    /* private mode */
  }
  tourListeners.forEach((l) => l());
}
const tourListeners = new Set<() => void>();
/** Account → App Tour: the whole tour again, from Home. */
export function resetScreenTips() {
  saveStore({ mode: "on", stage: 0 });
}
let tourOn = false; // the host is mounted and allowed to run (admin switch, ?tour=0)
let ranThisSession = false;
/** The tour is under way (between screens too): a screen's own pop-ups stay down so they don't cover its steps. */
export function useTourActive() {
  return useSyncExternalStore(
    (l) => {
      tourListeners.add(l);
      return () => tourListeners.delete(l);
    },
    () => tourOn && getStore().mode === "on",
  );
}
/** The tour is asking, running, or ran in this session: other pop-ups keep out of its way. */
export function tourBusy() {
  const m = getStore().mode;
  return ranThisSession || (tourOn && (m === "ask" || m === "on"));
}

type Txt = { en: string; ur: string };
type Step = {
  /** data-tour name or a CSS selector; none = a card in the middle */
  target?: string;
  title: Txt;
  body: Txt;
  /** "Try it": the user taps the lit part themselves (no Next button) */
  act?: Txt;
  /** the "Try it" step is done when this is true … */
  until?: () => boolean;
  /** … or when this value changes from what it was when the step began */
  watch?: () => string;
  /** the part closed without the change (e.g. a picker shut): go one step back */
  backIfGone?: boolean;
  /** this step leaves the screen: the walkthrough ends here */
  leaves?: boolean;
  /** run as the step starts (e.g. scroll Home back up so the product circles are open) */
  prepare?: () => void;
};

const t = (en: string, ur: string): Txt => ({ en, ur });
const sel = (s: string) => (/^[a-z][\w-]*$/.test(s) ? `[data-tour="${s}"]` : s);

/** On screen and not hidden (closed drawers keep their size but are hidden or moved off). */
export function visibleEl(s: string): HTMLElement | null {
  const el = document.querySelector<HTMLElement>(sel(s));
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return null;
  if (r.right <= 1 || r.left >= window.innerWidth - 1) return null;
  if (getComputedStyle(el).visibility === "hidden") return null;
  return el;
}
/** Something else (a sticky header, the bottom bar) sits over the middle of its top or bottom edge. */
function covered(el: HTMLElement, r: DOMRect): boolean {
  const x = Math.min(Math.max(r.left + r.width / 2, 1), window.innerWidth - 1);
  for (const y of [r.top + Math.min(8, r.height / 2), r.bottom - Math.min(8, r.height / 2)]) {
    if (y < 0 || y > window.innerHeight) return true;
    const hit = document.elementsFromPoint(x, y).find((n) => !n.closest(".zm-tour"));
    if (hit && hit !== el && !el.contains(hit) && !hit.contains(el)) return true;
  }
  return false;
}

const FIRST_CARD = '[data-tour="bp-cards"] > :first-child';

// Which screen is on top, checked in this order (sheets and pages sit over Home).
const DETECT: [TourScreen, string][] = [
  ["profile", "profile-sheet"],
  ["account", "acc-profile"],
  ["viewall", "viewall-group"],
  ["trends", "rates-trends"],
  ["rates", "rates-hero"],
  ["product", FIRST_CARD],
  ["news", "reels-tabs"],
  ["updates", "updates-list"],
  ["home", "products"],
];
function topScreen(): TourScreen | null {
  for (const [s, q] of DETECT) if (visibleEl(q)) return s;
  return null;
}

// ─── THE STAGES: ONE PER SCREEN, IN ORDER ──────────────────────────────────────

/** Home's content back at the top, so the product circles are open (they fold while it scrolls). */
const homeTop = () => document.querySelector<HTMLElement>("[data-zm-home-scroll]")?.scrollTo({ top: 0 });
/** The video's small window (it opens when the user leaves Entertainment) closes at the end of the tour. */
const closeMini = () => document.querySelector<HTMLElement>("[data-zm-mini-close]")?.click();

/** The nearest part that scrolls (the screen's own list), else the page. */
export function scroller(el: HTMLElement): HTMLElement | null {
  for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) {
    const oy = getComputedStyle(n).overflowY;
    if ((oy === "auto" || oy === "scroll") && n.scrollHeight > n.clientHeight + 1) return n;
  }
  return null;
}
/**
 * Bring a part into view: a short part to the middle of the room above the menu bar; a tall one (a chart, the
 * updates box) with its top just under the screen's header, so its top half shows and the card sits over the rest.
 */
function bringIntoView(el: HTMLElement) {
  const r = el.getBoundingClientRect();
  const room = window.innerHeight - NAV_H;
  const want = r.height < room * 0.7 ? Math.max(8, (room - r.height) / 2) : Math.min(140, window.innerHeight * 0.18);
  const dy = r.top - want;
  if (Math.abs(dy) < 4) return;
  const sc = scroller(el);
  if (sc) sc.scrollBy({ top: dy, behavior: "smooth" });
  else window.scrollBy({ top: dy, behavior: "smooth" });
}

type Stage = { screen: TourScreen; steps: Step[] };

const STAGES: Stage[] = [
  {
    screen: "home",
    steps: [
      {
        target: "products-row",
        prepare: homeTop,
        title: t("Your products", "آپ کی اجناس"),
        body: t("Each circle is a crop you follow. Tap one to see today's rates in every mandi. Swipe sideways for more.", "ہر دائرہ ایک جنس ہے۔ ہر منڈی کا آج کا ریٹ دیکھنے کے لیے اس پر دبائیں۔ مزید کے لیے دائیں بائیں سوائپ کریں۔"),
      },
      {
        target: "search",
        title: t("Search", "تلاش"),
        body: t("Type any crop or by-product to go straight to its rates.", "کسی بھی فصل یا ضمنی مصنوع کا نام لکھیں اور سیدھا اس کے ریٹ پر جائیں۔"),
      },
      {
        target: "call",
        title: t("Call us", "ہمیں کال کریں"),
        body: t("A question, or no rate for your mandi? Tap here to see the Zarai Mandi team's three numbers and call one.", "کوئی سوال ہو یا آپ کی منڈی کا ریٹ نہ ملے؟ یہاں دبائیں، زرعی منڈی ٹیم کے تین نمبر آئیں گے، کسی پر بھی کال کریں۔"),
      },
      {
        target: "favorites",
        title: t("Favourites", "پسندیدہ"),
        body: t("Rates you save with the ☆ star show up here, so you see them first.", "جن ریٹس پر آپ ☆ ستارہ لگائیں وہ یہاں سب سے پہلے نظر آتے ہیں۔"),
      },
      {
        target: "market-updates",
        title: t("Market Updates", "غلہ منڈی اپڈیٹس"),
        body: t("The newest news from the mandis, with next week's expected price. Tap one to read it.", "منڈیوں کی تازہ خبریں، اگلے ہفتے کے متوقع ریٹ کے ساتھ۔ پڑھنے کے لیے کسی پر دبائیں۔"),
      },
      {
        target: "navbar",
        title: t("Menu bar", "مینو بار"),
        body: t("Home brings you back here, Entertainment has short videos and Updates has every market update. We'll visit each.", "ہوم سے یہاں واپس آئیں، تفریح میں مختصر ویڈیوز ہیں اور اپڈیٹس میں تمام غلہ منڈی اپڈیٹس۔ ہم ہر ایک دیکھیں گے۔"),
      },
      {
        target: '[data-tour="products-row"] [data-home-product]',
        prepare: homeTop,
        title: t("Open a product", "ایک جنس کھولیں"),
        body: t("Let's see its rates. We'll carry on there.", "آئیں اس کے ریٹ دیکھیں۔ رہنمائی وہیں جاری رہے گی۔"),
        act: t("Tap this product", "اس جنس پر دبائیں"),
        until: () => !!visibleEl(FIRST_CARD) || !!visibleEl("bp-filters"),
        leaves: true,
      },
    ],
  },
  {
    screen: "product",
    steps: [
      {
        target: FIRST_CARD,
        title: t("One card per by-product", "ہر ضمنی مصنوع کا ایک کارڈ"),
        body: t("E.g. Wheat → Flour, Bran, Maida. Each card shows today's average low and high rate per 40 kg, and how many mandis reported it.", "جیسے گندم ← آٹا، چوکر، میدہ۔ ہر کارڈ پر آج کا اوسط کم اور زیادہ ریٹ فی 40 کلو، اور کتنی منڈیوں نے ریٹ دیا۔"),
      },
      {
        target: "bp-filters",
        title: t("Filters", "فلٹر"),
        body: t("Pick a rate type (Mandi, Wholesale, Stock…) or quality, and every card changes to match.", "ریٹ کی قسم (منڈی، ہول سیل، اسٹاک…) یا معیار چنیں، اور ہر کارڈ اسی کے مطابق بدل جاتا ہے۔"),
      },
      {
        target: FIRST_CARD,
        title: t("Every mandi's rate", "ہر منڈی کا ریٹ"),
        body: t("A card opens its rate in every mandi. We'll carry on there.", "کارڈ کھولنے پر ہر منڈی کا ریٹ آتا ہے۔ رہنمائی وہیں جاری رہے گی۔"),
        act: t("Tap the card", "کارڈ پر دبائیں"),
        until: () => !!visibleEl("rates-hero"),
        leaves: true,
      },
    ],
  },
  {
    screen: "rates",
    steps: [
      {
        target: "rates-hero",
        title: t("Today's rate", "آج کا ریٹ"),
        body: t("The average rate per 40 kg, the change since the last report, and a 30-day line.", "فی 40 کلو اوسط ریٹ، پچھلی رپورٹ سے فرق، اور 30 دن کی لکیر۔"),
      },
      {
        target: "rates-filters",
        title: t("Filters", "فلٹر"),
        body: t("Change the place (all Pakistan, a district or one mandi), the day, the rate type or quality. The rate and the list below follow.", "مقام (پورا پاکستان، ضلع یا ایک منڈی)، دن، ریٹ کی قسم یا معیار بدلیں۔ ریٹ اور نیچے کی فہرست اسی کے مطابق بدلتی ہے۔"),
      },
      {
        target: '[data-tour="mandi-table"] tbody tr',
        title: t("Every mandi", "ہر منڈی"),
        body: t("Each row is one mandi's rate. Tap a row for its history.", "ہر قطار ایک منڈی کا ریٹ ہے۔ اس کی تاریخ دیکھنے کے لیے دبائیں۔"),
      },
      {
        target: "[data-zm-updates-box]",
        title: t("This crop's market updates", "اس جنس کی غلہ منڈی اپڈیٹس"),
        body: t("News from its mandis and next week's expected price, under the table.", "اس کی منڈیوں کی خبریں اور اگلے ہفتے کا متوقع ریٹ، جدول کے نیچے۔"),
      },
      {
        target: "rates-star",
        title: t("Save it", "محفوظ کریں"),
        body: t("Tap ☆ to keep this rate on Home, under Favourites.", "یہ ریٹ ہوم پر پسندیدہ میں رکھنے کے لیے ☆ دبائیں۔"),
      },
      {
        target: '[data-tour="rates-tabs"] [data-tab="trends"]',
        title: t("Trends", "رجحانات"),
        body: t("How this rate moved over weeks and months.", "یہ ریٹ ہفتوں اور مہینوں میں کیسے بدلا۔"),
        act: t("Tap Trends", "رجحانات پر دبائیں"),
        until: () => !!visibleEl("rates-trends"),
        leaves: true,
      },
    ],
  },
  {
    screen: "trends",
    steps: [
      {
        target: "tr-chart",
        title: t("The rate over time", "وقت کے ساتھ ریٹ"),
        body: t("The line shows the rate day by day. Touch it to read any day.", "لکیر دن بہ دن ریٹ دکھاتی ہے۔ کسی بھی دن کا ریٹ دیکھنے کے لیے اسے چھوئیں۔"),
      },
      {
        target: "tr-period",
        title: t("Pick the period", "مدت چنیں"),
        body: t("A week, a month, a year, or your own dates.", "ایک ہفتہ، ایک مہینہ، ایک سال، یا اپنی تاریخیں۔"),
      },
      {
        target: "nav-updates",
        title: t("Market Updates", "غلہ منڈی اپڈیٹس"),
        body: t("Every product's news in one place.", "تمام اجناس کی خبریں ایک جگہ۔"),
        act: t("Tap Updates", "اپڈیٹس پر دبائیں"),
        until: () => topScreen() === "updates",
        leaves: true,
      },
    ],
  },
  {
    screen: "updates",
    steps: [
      {
        target: "nav-news",
        title: t("Entertainment", "تفریح"),
        body: t("Every product's market updates are here, newest first: tap one to read it. Next, short videos on farming and the mandis.", "یہاں تمام اجناس کی غلہ منڈی اپڈیٹس ہیں، تازہ ترین پہلے: پڑھنے کے لیے کسی پر دبائیں۔ اب کاشتکاری اور منڈیوں پر مختصر ویڈیوز۔"),
        act: t("Tap Entertainment", "تفریح پر دبائیں"),
        until: () => topScreen() === "news",
        leaves: true,
      },
    ],
  },
  {
    screen: "news",
    steps: [
      {
        target: "reels-tabs",
        title: t("Pick a topic", "موضوع چنیں"),
        body: t("Choose what to watch, then swipe up for the next video.", "دیکھنے کے لیے موضوع چنیں، پھر اگلی ویڈیو کے لیے اوپر سوائپ کریں۔"),
      },
      {
        target: "nav-home",
        title: t("Back to Home", "واپس ہوم"),
        body: t("One last stop.", "آخری مرحلہ۔"),
        act: t("Tap Home", "ہوم پر دبائیں"),
        until: () => topScreen() === "home",
        leaves: true,
      },
    ],
  },
  {
    screen: "home",
    steps: [
      {
        prepare: () => {
          closeMini();
          window.setTimeout(closeMini, 700); // in case it opens just after Home does
          homeTop();
        },
        title: t("You're all set!", "آپ تیار ہیں!"),
        body: t("That's the whole app. Call us any time from Home, and Account → App Tour shows this tour again.", "یہ تھی پوری ایپ۔ ہوم سے کبھی بھی ہمیں کال کریں، اور اکاؤنٹ ← ایپ کا تعارف سے یہ رہنمائی دوبارہ دیکھیں۔"),
      },
    ],
  },
];
const TOTAL = STAGES.reduce((n, s) => n + s.steps.length, 0);
const OFFSET = STAGES.map((_, i) => STAGES.slice(0, i).reduce((n, s) => n + s.steps.length, 0));

const C = {
  deep: "#064D40",
  primary: "#087F63",
  bright: "#2FAE68",
  mint: "#E8F5EF",
  ink: "#183B34",
  muted: "#52635F",
  glow: "#9BE7C0",
};

// ─── HOST: asks once, then walks the stages in order ──────────────────────────

/**
 * Runs the tour. `navigate`: brings the user to a stage's screen when they have wandered off the path
 * ("Continue tour"): the shell knows how to open Home, a product, its rates, Updates and Entertainment.
 */
export function ScreenTips({ enabled, navigate }: { enabled: boolean; navigate?: (screen: TourScreen) => void }) {
  const [running, setRunning] = useState<number | null>(null); // stage on screen
  const [asking, setAsking] = useState(false);
  const [lost, setLost] = useState(false); // on another screen than the tour's: "Continue tour"
  const busy = useRef(false);
  busy.current = running !== null || asking;

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("tour") === "1") saveStore({ mode: "ask", stage: 0 });
  }, []);

  useEffect(() => {
    const off = new URLSearchParams(window.location.search).get("tour") === "0";
    tourOn = enabled && !off;
    tourListeners.forEach((l) => l());
    if (!tourOn) return;
    let last: TourScreen | null = null;
    let since = 0;
    const id = window.setInterval(() => {
      if (busy.current) return;
      const s = topScreen();
      if (s !== last) {
        last = s;
        since = Date.now();
        return;
      }
      if (!s || Date.now() - since < 700) return;
      const { mode, stage } = getStore();
      if (mode === "ask") {
        setLost(false);
        if (s === "home") setAsking(true);
        return;
      }
      if (mode !== "on") return setLost(false);
      const want = STAGES[stage];
      if (!want) return saveStore({ mode: "done" });
      // Trends is a tab of the rates screen: on the rates screen, open it for the user.
      if (want.screen === "trends" && s === "rates") {
        document.querySelector<HTMLElement>('[data-tour="rates-tabs"] [data-tab="trends"]')?.click();
        return;
      }
      if (s === want.screen) {
        setLost(false);
        ranThisSession = true;
        setRunning(stage);
      } else setLost(Date.now() - since > 1500);
    }, 250);
    return () => {
      window.clearInterval(id);
      tourOn = false;
      tourListeners.forEach((l) => l());
    };
  }, [enabled]);

  if (asking)
    return (
      <AskTutorial
        onAnswer={(yes) => {
          saveStore({ mode: yes ? "on" : "off", stage: 0 });
          if (yes) ranThisSession = true;
          setAsking(false);
        }}
      />
    );
  if (running !== null) {
    const stage = STAGES[running];
    return (
      <Walkthrough
        key={running}
        screen={stage.screen}
        steps={stage.steps}
        offset={OFFSET[running]}
        total={TOTAL}
        onDone={(how) => {
          if (how === "stop") saveStore({ mode: "off" });
          else if (how === "next") saveStore(running + 1 >= STAGES.length ? { mode: "done", stage: 0 } : { stage: running + 1 });
          setRunning(null);
        }}
      />
    );
  }
  if (lost && navigate) {
    const want = STAGES[getStore().stage];
    return (
      <ContinuePill
        onContinue={() => {
          setLost(false);
          if (want) navigate(want.screen === "trends" ? "rates" : want.screen);
        }}
        onEnd={() => {
          saveStore({ mode: "off" });
          setLost(false);
        }}
      />
    );
  }
  return null;
}

/** The user left the tour's path: bring them back, or end the tour. */
function ContinuePill({ onContinue, onEnd }: { onContinue: () => void; onEnd: () => void }) {
  const { isUr, font } = useTourLang();
  return createPortal(
    <div
      className="zm-tour-pill"
      dir={isUr ? "rtl" : "ltr"}
      style={{ position: "fixed", left: "50%", top: "calc(env(safe-area-inset-top, 0px) + 12px)", transform: "translateX(-50%)", zIndex: 12900, display: "flex", alignItems: "center", gap: 6, padding: 5, paddingInlineStart: 14, borderRadius: 999, background: C.deep, boxShadow: "0 10px 26px rgba(6,77,64,0.35)", fontFamily: font, whiteSpace: "nowrap" }}
    >
      <style>{TOUR_CSS}</style>
      <span style={{ color: "#CDEFE0", fontSize: isUr ? 13.5 : 12.5, fontWeight: 700 }}>{isUr ? "رہنمائی رکی ہوئی ہے" : "Tour paused"}</span>
      <button onClick={onContinue} style={{ border: "none", cursor: "pointer", height: 34, padding: "0 14px", borderRadius: 999, background: C.bright, color: "#fff", fontWeight: 800, fontSize: isUr ? 14 : 13, fontFamily: font }}>
        {isUr ? "جاری رکھیں" : "Continue tour"}
      </button>
      <button onClick={onEnd} aria-label={isUr ? "رہنمائی ختم کریں" : "End tour"} style={{ border: "none", cursor: "pointer", width: 34, height: 34, borderRadius: 999, background: "rgba(255,255,255,0.12)", display: "grid", placeItems: "center" }}>
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#CDEFE0" strokeWidth="2.8" strokeLinecap="round"><path d="M18 6 6 18M6 6l12 12" /></svg>
      </button>
    </div>,
    document.body,
  );
}

// ─── "Would you like a tutorial?" ────────────────────────────────────────────

function useTourLang() {
  const { lang, setLang } = useLang();
  const isUr = lang === "ur";
  return { lang, setLang, isUr, L: (x: Txt) => (isUr ? x.ur : x.en), font: isUr ? URDU_FONT : "'Inter', 'Poppins', sans-serif" };
}

function LangSwitch({ small }: { small?: boolean }) {
  const { lang, setLang } = useLang();
  return (
    <div style={{ display: "flex", background: C.mint, borderRadius: 999, padding: 2, direction: "ltr", flexShrink: 0 }}>
      {(["en", "ur"] as const).map((l) => (
        <button
          key={l}
          onClick={() => {
            stopSpeaking();
            setLang(l);
          }}
          aria-pressed={lang === l}
          style={{
            height: small ? 26 : 30,
            padding: small ? "0 9px" : "0 12px",
            borderRadius: 999,
            fontSize: l === "ur" ? 13 : 11.5,
            fontWeight: 700,
            fontFamily: l === "ur" ? URDU_FONT : "'Inter', sans-serif",
            background: lang === l ? C.primary : "transparent",
            color: lang === l ? "#fff" : C.primary,
          }}
        >
          {l === "en" ? "EN" : "اردو"}
        </button>
      ))}
    </div>
  );
}

function SpeakerButton({ say, label }: { say: string; label: string }) {
  return (
    <button
      onClick={() => speakText(say)}
      aria-label={label}
      title={label}
      style={{ width: 30, height: 30, borderRadius: 999, background: C.mint, display: "grid", placeItems: "center", flexShrink: 0 }}
    >
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke={C.primary} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M11 5 6 9H2v6h4l5 4V5z" />
        <path d="M15.5 8.5a5 5 0 0 1 0 7" />
        <path d="M19 5a10 10 0 0 1 0 14" />
      </svg>
    </button>
  );
}

function Layer({ children, label }: { children: React.ReactNode; label: string }) {
  if (typeof document === "undefined") return null;
  // On <body>, above the app's bottom sheets (z 12000), so pickers can be part of a step.
  return createPortal(
    <div className="zm-tour" role="dialog" aria-modal="true" aria-label={label} style={{ position: "fixed", inset: 0, zIndex: 13000, pointerEvents: "none" }}>
      <style>{TOUR_CSS}</style>
      {children}
    </div>,
    document.body,
  );
}

function AskTutorial({ onAnswer }: { onAnswer: (yes: boolean) => void }) {
  const { isUr, L, font } = useTourLang();
  const title = t("Welcome to Zarai Mandi", "زرعی منڈی میں خوش آمدید");
  const body = t(
    "Want a tour? In about two minutes we'll walk you through the whole app: your products and their rates, Market Updates, videos, and how to reach us.",
    "کیا آپ تعارف چاہتے ہیں؟ تقریباً دو منٹ میں ہم پوری ایپ دکھائیں گے: آپ کی اجناس اور ان کے ریٹ، غلہ منڈی اپڈیٹس، ویڈیوز، اور ہم سے رابطہ۔",
  );
  useEffect(() => () => stopSpeaking(), []);
  return (
    <Layer label={L(title)}>
      <div className="zm-tour-ask" style={{ position: "absolute", inset: 0, background: "rgba(3, 30, 24, 0.82)" }} />
      <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", padding: 18, fontFamily: font }}>
        <div className="zm-tour-card" dir={isUr ? "rtl" : "ltr"} style={{ width: "100%", maxWidth: 380, background: "#fff", borderRadius: 24, padding: "18px 18px 16px", boxShadow: "0 24px 60px rgba(0,0,0,0.4)" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
            <div style={{ width: 44, height: 44, borderRadius: 14, background: `linear-gradient(135deg, ${C.bright}, ${C.primary})`, display: "grid", placeItems: "center", flexShrink: 0 }}>
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="10" />
                <path d="m16.2 7.8-2.1 6.3-6.3 2.1 2.1-6.3z" />
              </svg>
            </div>
            <div style={{ flex: 1 }} />
            <LangSwitch />
            <SpeakerButton say={`${L(title)}. ${L(body)}`} label={isUr ? "سنیں" : "Listen"} />
          </div>
          <h2 style={{ margin: 0, fontSize: isUr ? 21 : 19.5, lineHeight: isUr ? 1.7 : 1.3, fontWeight: 800, color: C.ink }}>{L(title)}</h2>
          <p style={{ margin: "6px 0 16px", fontSize: isUr ? 15 : 14, lineHeight: isUr ? 1.9 : 1.55, color: C.muted }}>{L(body)}</p>
          <button
            onClick={() => {
              stopSpeaking();
              onAnswer(true);
            }}
            style={{ width: "100%", height: 48, borderRadius: 999, fontWeight: 800, fontSize: isUr ? 16.5 : 15.5, fontFamily: font, background: `linear-gradient(135deg, ${C.bright}, ${C.primary})`, color: "#fff", boxShadow: "0 6px 16px rgba(8,127,99,0.35)" }}
          >
            {isUr ? "جی ہاں، دکھائیں" : "Yes, show me"}
          </button>
          <button
            onClick={() => {
              stopSpeaking();
              onAnswer(false);
            }}
            style={{ width: "100%", height: 44, marginTop: 6, borderRadius: 999, fontWeight: 700, fontSize: isUr ? 15 : 14, fontFamily: font, background: "transparent", color: C.primary }}
          >
            {isUr ? "ابھی نہیں" : "No, thanks"}
          </button>
          <p style={{ margin: "6px 0 0", textAlign: "center", fontSize: isUr ? 12.5 : 11.5, lineHeight: isUr ? 1.8 : 1.4, color: C.muted }}>
            {isUr ? "بعد میں: اکاؤنٹ ← ایپ کا تعارف" : "Any time later: Account → App Tour"}
          </p>
        </div>
      </div>
    </Layer>
  );
}

// ─── ONE SCREEN'S WALKTHROUGH ────────────────────────────────────────────────

type Box = { x: number; y: number; w: number; h: number };
const PAD = 6; // light around the part
const EDGE = 4; // keep the ring inside the screen
const NAV_H = 96; // bottom nav: scroll parts clear of it

type DoneHow = "next" | "stop" | "away";

function Walkthrough({ screen, steps, offset, total, onDone }: { screen: TourScreen; steps: Step[]; offset: number; total: number; onDone: (how: DoneHow) => void }) {
  const { isUr, L, font, lang } = useTourLang();
  const [idx, setIdx] = useState(0);
  const dirRef = useRef<1 | -1>(1);
  const [box, setBox] = useState<Box | null>(null);
  const [size, setSize] = useState({ w: window.innerWidth, h: window.innerHeight });
  const [ready, setReady] = useState(false);
  // The part isn't there yet (the screen is still loading): the card waits in the middle, saying so.
  const [waiting, setWaiting] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const [cardPos, setCardPos] = useState<{ left: number; top: number; arrow: number | null; below: boolean } | null>(null);
  const step = steps[idx];

  const finish = useCallback(
    (how: DoneHow = "next") => {
      stopSpeaking();
      onDone(how);
    },
    [onDone],
  );

  const idxRef = useRef(0);
  idxRef.current = idx;
  const go = useCallback(
    (d: 1 | -1) => {
      stopSpeaking();
      dirRef.current = d;
      const n = idxRef.current + d;
      if (n >= steps.length) finish();
      else setIdx(Math.max(0, n));
    },
    [steps.length, finish],
  );

  // Find the part, bring it into view, follow it while it moves; finish "Try it" steps.
  useEffect(() => {
    setReady(false);
    setWaiting(false);
    setBox(null);
    const started = Date.now();
    step.prepare?.();
    const startValue = step.watch?.();
    let found = false;
    let scrolled = false;
    let done = false;
    let away = 0;

    const tick = () => {
      if (done) return;
      // Left this screen some other way: stop here.
      const top = topScreen();
      if (top && top !== screen && !step.leaves) {
        away ||= Date.now();
        if (Date.now() - away > 1200) {
          done = true;
          finish("away");
          return;
        }
      } else away = 0;

      // "Try it" finished?
      if ((step.until && step.until()) || (step.watch && step.watch() !== startValue)) {
        done = true;
        if (step.leaves) finish();
        else window.setTimeout(() => go(1), 450);
        return;
      }

      if (!step.target) {
        setBox(null);
        setReady(true);
        return;
      }
      const el = visibleEl(step.target);
      if (!el) {
        if (found && step.backIfGone) {
          done = true;
          go(-1);
        } else if (!found && Date.now() - started > 700 && Date.now() - started <= 10000) {
          setWaiting(true);
          setBox(null);
          setReady(true);
        }
        if (!found && Date.now() - started > 10000) {
          // Not on this screen (e.g. no updates box for this crop), or still loading after 10 s: skip it.
          done = true;
          if (dirRef.current === -1 && idx === 0) go(1);
          else go(dirRef.current);
        }
        return;
      }
      found = true;
      setWaiting(false);
      const root = rootRef.current;
      if (!root) return;
      const rr = root.getBoundingClientRect();
      const scale = root.offsetWidth ? rr.width / root.offsetWidth : 1;
      const W = root.offsetWidth;
      const H = root.offsetHeight;
      let r = el.getBoundingClientRect();
      if (!scrolled) {
        scrolled = true;
        const fixedNav = !!el.closest("nav") || step.target.startsWith("nav-");
        // Out of view, under the menu bar or a sticky header, or too tall to fit: scroll it into place. (Tall
        // parts were left where they were, so on small phones the chart or the updates box sat off the screen.)
        const room = window.innerHeight - NAV_H;
        const outside = r.top < 0 || r.bottom > room || covered(el, r);
        const tallOff = r.height >= room * 0.7 && (r.top < 0 || r.top > window.innerHeight * 0.3);
        if (!fixedNav && (outside || tallOff)) {
          bringIntoView(el);
          return; // measure once it has moved
        }
      }
      r = el.getBoundingClientRect();
      let x = (r.left - rr.left) / scale;
      let y = (r.top - rr.top) / scale;
      let w = r.width / scale;
      let h = r.height / scale;
      // Keep the light inside the screen (full-width parts were cut at the edges).
      const x2 = Math.min(W - EDGE - PAD, x + w);
      const y2 = Math.min(H - EDGE - PAD, y + h);
      x = Math.max(EDGE + PAD, x);
      y = Math.max(EDGE + PAD, y);
      w = Math.max(8, x2 - x);
      h = Math.max(8, y2 - y);
      setSize({ w: W, h: H });
      setBox((b) => (b && Math.abs(b.x - x) < 0.5 && Math.abs(b.y - y) < 0.5 && Math.abs(b.w - w) < 0.5 && Math.abs(b.h - h) < 0.5 ? b : { x, y, w, h }));
      setReady(true);
    };
    tick();
    const id = window.setInterval(tick, 140);
    return () => {
      done = true;
      window.clearInterval(id);
    };
  }, [idx, step, screen, go, finish]);

  // Card: next to the lit part, on the side with room; never over it when it fits.
  useLayoutEffect(() => {
    const card = cardRef.current;
    if (!card || !ready) return;
    const cw = card.offsetWidth;
    const ch = card.offsetHeight;
    const { w: W, h: H } = size;
    if (!box) {
      setCardPos({ left: (W - cw) / 2, top: Math.max(12, (H - ch) / 2), arrow: null, below: true });
      return;
    }
    const gap = 14;
    const top0 = box.y - PAD;
    const bot0 = box.y + box.h + PAD;
    const roomBelow = H - bot0 - gap - 8;
    const roomAbove = top0 - gap - 8;
    let below: boolean;
    let top: number;
    if (roomBelow >= ch) {
      below = true;
      top = bot0 + gap;
    } else if (roomAbove >= ch) {
      below = false;
      top = top0 - gap - ch;
    } else {
      // A tall part: the card sits over its bottom edge, still inside the screen.
      below = roomBelow >= roomAbove;
      top = below ? H - ch - 10 : 10;
    }
    const cx = box.x + box.w / 2;
    const left = Math.min(Math.max(10, cx - cw / 2), W - cw - 10);
    const fits = below ? top >= bot0 : top + ch <= top0;
    setCardPos({ left, top, arrow: fits ? Math.min(Math.max(22, cx - left), cw - 22) : null, below });
  }, [box, size, ready, idx, lang]);

  useEffect(() => () => stopSpeaking(), []);

  const isAct = !!step.act;
  const last = idx === steps.length - 1;
  const spoken = `${L(step.title)}. ${L(step.body)} ${step.act ? L(step.act) : ""}`;
  const hole = box ? { x: box.x - PAD, y: box.y - PAD, w: box.w + PAD * 2, h: box.h + PAD * 2 } : null;
  const radius = hole ? Math.min(18, hole.h / 2) : 0;

  return (
    <Layer label={L(step.title)}>
      <div ref={rootRef} style={{ position: "absolute", inset: 0, fontFamily: font, pointerEvents: "none" }}>
        {/* Dim everything except the lit part */}
        <svg width="100%" height="100%" style={{ position: "absolute", inset: 0, pointerEvents: "none" }} aria-hidden="true">
          <defs>
            <mask id="zm-tour-hole">
              <rect width="100%" height="100%" fill="#fff" />
              {hole && <rect x={hole.x} y={hole.y} width={hole.w} height={hole.h} rx={radius} fill="#000" />}
            </mask>
          </defs>
          <rect width="100%" height="100%" fill="rgba(3, 30, 24, 0.78)" mask="url(#zm-tour-hole)" />
        </svg>

        {/* Taps: blocked everywhere, except on the lit part during "Try it" */}
        {isAct && hole ? (
          <>
            <div className="zm-tour-block" style={{ position: "absolute", left: 0, top: 0, right: 0, height: Math.max(0, hole.y) }} />
            <div className="zm-tour-block" style={{ position: "absolute", left: 0, top: hole.y + hole.h, right: 0, bottom: 0 }} />
            <div className="zm-tour-block" style={{ position: "absolute", left: 0, top: hole.y, width: Math.max(0, hole.x), height: hole.h }} />
            <div className="zm-tour-block" style={{ position: "absolute", left: hole.x + hole.w, top: hole.y, right: 0, height: hole.h }} />
          </>
        ) : (
          <div className="zm-tour-block" style={{ position: "absolute", inset: 0 }} />
        )}

        {hole && (
          <div
            key={`ring-${idx}`}
            className={`zm-tour-ring${isAct ? " zm-tour-ring-act" : ""}`}
            style={{ left: hole.x, top: hole.y, width: hole.w, height: hole.h, borderRadius: radius }}
          />
        )}

        {ready && (
          <div
            key={`card-${idx}`}
            ref={cardRef}
            className="zm-tour-card"
            dir={isUr ? "rtl" : "ltr"}
            style={{
              position: "absolute",
              width: Math.min(360, size.w - 20),
              left: cardPos?.left ?? 10,
              top: cardPos?.top ?? 0,
              visibility: cardPos ? "visible" : "hidden",
            }}
          >
            {cardPos?.arrow != null && (
              <div
                aria-hidden="true"
                style={{
                  position: "absolute",
                  left: cardPos.arrow - 9,
                  [cardPos.below ? "top" : "bottom"]: -8,
                  width: 18,
                  height: 18,
                  background: "#fff",
                  transform: "rotate(45deg)",
                  borderRadius: 3,
                }}
              />
            )}
            <div style={{ position: "relative", background: "#fff", borderRadius: 20, padding: "12px 14px 12px", boxShadow: "0 18px 50px rgba(0,0,0,0.38)" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <span style={{ fontSize: isUr ? 12.5 : 11.5, fontWeight: 700, color: C.primary, whiteSpace: "nowrap" }}>
                  {isUr ? `${offset + idx + 1} / ${total}` : `Step ${offset + idx + 1} of ${total}`}
                </span>
                <div style={{ flex: 1, height: 4, borderRadius: 2, background: C.mint, overflow: "hidden", direction: "ltr", transform: isUr ? "scaleX(-1)" : undefined }}>
                  <div style={{ width: `${((offset + idx + 1) / total) * 100}%`, height: "100%", background: C.bright, transition: "width .3s" }} />
                </div>
                <LangSwitch small />
                <SpeakerButton say={spoken} label={isUr ? "سنیں" : "Listen"} />
                <button
                  onClick={() => finish("stop")}
                  aria-label={isUr ? "رہنمائی بند کریں" : "End tutorial"}
                  title={isUr ? "رہنمائی بند کریں" : "End tutorial"}
                  style={{ width: 30, height: 30, borderRadius: 999, background: "#F1F4F3", display: "grid", placeItems: "center", flexShrink: 0 }}
                >
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke={C.muted} strokeWidth="2.8" strokeLinecap="round">
                    <path d="M18 6 6 18M6 6l12 12" />
                  </svg>
                </button>
              </div>
              <h2 style={{ margin: "8px 0 0", fontSize: isUr ? 18 : 16.5, lineHeight: isUr ? 1.7 : 1.3, fontWeight: 800, color: C.ink }}>{L(step.title)}</h2>
              <p style={{ margin: "2px 0 0", fontSize: isUr ? 14.5 : 13.5, lineHeight: isUr ? 1.9 : 1.5, color: C.muted }}>{L(step.body)}</p>
              {waiting && (
                <div style={{ marginTop: 8, display: "flex", alignItems: "center", gap: 8, fontSize: isUr ? 13.5 : 12.5, fontWeight: 700, color: C.primary }}>
                  <span className="zm-tour-spin" aria-hidden="true" />
                  {isUr ? "لوڈ ہو رہا ہے…" : "Loading…"}
                </div>
              )}

              {isAct && (
                <div className="zm-tour-act" style={{ marginTop: 10, display: "flex", alignItems: "center", gap: 8, padding: "8px 12px", borderRadius: 14, background: C.mint, color: C.deep, fontWeight: 800, fontSize: isUr ? 15 : 14 }}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={C.primary} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
                    <path d="M9 11V5a2 2 0 0 1 4 0v6" />
                    <path d="M13 10a2 2 0 0 1 4 0v2" />
                    <path d="M17 11a2 2 0 0 1 4 0v4a7 7 0 0 1-7 7h-1a7 7 0 0 1-5.6-2.8L4.2 15.6a2 2 0 0 1 3.1-2.5L9 15" />
                  </svg>
                  <span>{isUr ? `آزمائیں: ${L(step.act!)}` : `Try it: ${L(step.act!)}`}</span>
                </div>
              )}

              <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 12 }}>
                {idx > 0 && !isAct && (
                  <button
                    onClick={() => go(-1)}
                    style={{ height: 40, padding: "0 16px", borderRadius: 999, fontWeight: 700, fontSize: isUr ? 14.5 : 13.5, fontFamily: font, background: "#F1F4F3", color: C.ink }}
                  >
                    {isUr ? "پیچھے" : "Back"}
                  </button>
                )}
                <div style={{ flex: 1 }} />
                {isAct ? (
                  <button
                    onClick={() => {
                      // Skip: tap the lit part for the user, so the tour still goes on to the next screen.
                      const el = step.target ? visibleEl(step.target) : null;
                      if (el) el.click();
                      else if (step.leaves) finish();
                      else go(1);
                    }}
                    style={{ height: 40, padding: "0 14px", borderRadius: 999, fontWeight: 700, fontSize: isUr ? 14 : 13, fontFamily: font, background: "transparent", color: C.primary }}
                  >
                    {isUr ? "میرے لیے کریں" : "Do it for me"}
                  </button>
                ) : (
                  <button
                    onClick={() => go(1)}
                    style={{ height: 40, padding: "0 22px", borderRadius: 999, fontWeight: 800, fontSize: isUr ? 15 : 14, fontFamily: font, background: `linear-gradient(135deg, ${C.bright}, ${C.primary})`, color: "#fff", boxShadow: "0 6px 16px rgba(8,127,99,0.3)" }}
                  >
                    {last ? (isUr ? "ختم" : "Done") : isUr ? "اگلا" : "Next"}
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </Layer>
  );
}

const TOUR_CSS = `
.zm-tour button { cursor: pointer; border: none; }
.zm-tour-block, .zm-tour-card, .zm-tour-ask { pointer-events: auto; }
.zm-tour-spin { width: 14px; height: 14px; border-radius: 50%; border: 2.5px solid ${C.mint}; border-top-color: ${C.primary}; animation: zmTourSpin .8s linear infinite; }
@keyframes zmTourSpin { to { transform: rotate(360deg); } }
.zm-tour-pill { animation: zmTourIn .3s cubic-bezier(.2,.9,.3,1.2) both; }
.zm-tour-ring {
  position: absolute;
  border: 2.5px solid ${C.glow};
  pointer-events: none;
  transition: left .25s ease, top .25s ease, width .25s ease, height .25s ease;
  animation: zmTourRingIn .35s ease-out both;
}
.zm-tour-ring::after {
  content: "";
  position: absolute;
  inset: -3px;
  border-radius: inherit;
  border: 2.5px solid ${C.glow};
  animation: zmTourPulse 1.8s ease-out infinite;
}
.zm-tour-ring-act { border-color: #FFD66B; }
.zm-tour-ring-act::after { border-color: #FFD66B; animation-duration: 1.2s; }
@keyframes zmTourRingIn { from { opacity: 0; transform: scale(1.08); } }
@keyframes zmTourPulse { 0% { opacity: .9; transform: scale(1); } 100% { opacity: 0; transform: scale(1.12); } }
.zm-tour-card { animation: zmTourIn .3s cubic-bezier(.2,.9,.3,1.2) both; }
@keyframes zmTourIn { from { opacity: 0; transform: translateY(10px) scale(.97); } }
.zm-tour-act { animation: zmTourNudge 1.6s ease-in-out infinite; }
@keyframes zmTourNudge { 0%, 100% { transform: none; } 50% { transform: translateY(-2px); } }
@media (prefers-reduced-motion: reduce) {
  .zm-tour *, .zm-tour-ring::after { animation: none !important; transition: none !important; }
}
`;
