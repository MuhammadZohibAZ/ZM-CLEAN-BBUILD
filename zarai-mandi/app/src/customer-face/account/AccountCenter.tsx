import React, { useEffect, useRef, useState } from "react";

import { ProductIcon } from "../components/ProductIcon";
import { PRODUCT_DIVISIONS, PRODUCT_PRICE_PER_MONTH, SUBSCRIBED_PRODUCTS } from "../shared/data/catalog";
import { MANDI_DATA } from "../shared/data/mandiLocation";
import { toUrduDigits, URDU_FONT, useLang } from "../shared/i18n/LangProvider";
import { TRIAL_DAYS, TRIAL_HISTORY_DAYS, trialStatus, type Trials } from "../shared/productTrials";
import { speakText } from "../shared/voice";
import { setPriceCurrency, setPriceUnitChoice, usePriceCurrency, usePriceUnitChoice, type PriceUnitChoice } from "../shared/priceUnit";
import { LEGAL, type LegalDoc } from "./legalContent";

// ─── ACCOUNT CENTER ───────────────────────────────────────────────────────────
// Everything behind the profile button on the home screen: the account menu
// and each page it opens (edit profile, subscriptions, voice & language,
// representative, contact us — incl. historical data requests — terms, privacy,
// refunds, deactivate / delete account, log out). Each view is a full page; a
// page opened from the menu goes back to the menu. HomeScreen only holds which
// view is open and the saved profile; all form state lives here.

// Contact details — edit here to change them everywhere in this section.
export const ZM_CONTACT = {
  whatsappIntl: "923048107777",
  whatsappDisplay: "0304-8107777",
  email: "support@zaraimandi.com",
  /** The numbers users call the Zarai Mandi team on (Home's call button, Account → Help), in this order. */
  phones: [
    { label: "Phone 1", labelUr: "فون 1", tel: "03048107777", display: "0304-8107777" },
    { label: "Phone 2", labelUr: "فون 2", tel: "03248107777", display: "0324-8107777" },
    { label: "Phone 3", labelUr: "فون 3", tel: "03268107777", display: "0326-8107777" },
  ],
};

const waLink = (text: string) =>
  `https://wa.me/${ZM_CONTACT.whatsappIntl}?text=${encodeURIComponent(text)}`;

// Palette shared with the rest of the customer app (see shared/theme.ts).
const C = {
  deep: "#064D40",
  primary: "#087F63",
  bright: "#2FAE68",
  mint: "#E8F5EF",
  mintBorder: "#A0CEBC",
  surface: "#F4FAF7",
  card: "#FFFFFF",
  border: "#D5E2DD",
  divider: "#EDF3F0",
  ink: "#183B34",
  muted: "#52635F",
  danger: "#DC2626",
  dangerBg: "#FDECEC",
};

export type AccountView =
  | "menu"
  | "edit"
  | "subs"
  | "voice"
  | "rep"
  | "help"
  | LegalDoc
  | "deactivate"
  | "delete"
  | "logout";

export interface AccountProfile {
  name: string;
  phone: string;
  province: string;
  city: string;
}

// ─── ICONS ────────────────────────────────────────────────────────────────────

const ICON_PATHS: Record<string, React.ReactNode> = {
  user: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 20c0-4 3.6-7 8-7s8 3 8 7" />
    </>
  ),
  edit: (
    <>
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
    </>
  ),
  compass: (
    <>
      <circle cx="12" cy="12" r="10" />
      <polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76" />
    </>
  ),
  briefcase: (
    <>
      <rect x="2" y="7" width="20" height="14" rx="2" />
      <path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" />
    </>
  ),
  globe: (
    <>
      <circle cx="12" cy="12" r="10" />
      <line x1="2" y1="12" x2="22" y2="12" />
      <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
    </>
  ),
  calendar: (
    <>
      <rect x="3" y="4" width="18" height="18" rx="2" />
      <line x1="16" y1="2" x2="16" y2="6" />
      <line x1="8" y1="2" x2="8" y2="6" />
      <line x1="3" y1="10" x2="21" y2="10" />
    </>
  ),
  users: (
    <>
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </>
  ),
  headset: (
    <>
      <path d="M3 18v-6a9 9 0 0 1 18 0v6" />
      <path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z" />
    </>
  ),
  logout: (
    <>
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <polyline points="16 17 21 12 16 7" />
      <line x1="21" y1="12" x2="9" y2="12" />
    </>
  ),
  close: (
    <>
      <line x1="18" y1="6" x2="6" y2="18" />
      <line x1="6" y1="6" x2="18" y2="18" />
    </>
  ),
  chevron: <polyline points="9 18 15 12 9 6" />,
  chevronDown: <polyline points="6 9 12 15 18 9" />,
  check: <polyline points="20 6 9 17 4 12" />,
  phone: (
    <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
  ),
  mail: (
    <>
      <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" />
      <polyline points="22,6 12,13 2,6" />
    </>
  ),
  whatsapp: (
    <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
  ),
  bell: (
    <>
      <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
      <path d="M13.73 21a2 2 0 0 1-3.46 0" />
    </>
  ),
  speaker: (
    <>
      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
      <path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07" />
    </>
  ),
  arrowLeft: (
    <>
      <line x1="19" y1="12" x2="5" y2="12" />
      <polyline points="12 19 5 12 12 5" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="7" />
      <line x1="21" y1="21" x2="16.65" y2="16.65" />
    </>
  ),
  pin: (
    <>
      <path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z" />
      <circle cx="12" cy="9.5" r="2.5" />
    </>
  ),
  locate: (
    <>
      <circle cx="12" cy="12" r="7" />
      <circle cx="12" cy="12" r="2.5" />
      <line x1="12" y1="2" x2="12" y2="5" />
      <line x1="12" y1="19" x2="12" y2="22" />
      <line x1="2" y1="12" x2="5" y2="12" />
      <line x1="19" y1="12" x2="22" y2="12" />
    </>
  ),
  shield: (
    <>
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
      <path d="M9 12l2 2 4-4" />
    </>
  ),
  file: (
    <>
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <polyline points="14 2 14 8 20 8" />
      <line x1="8" y1="13" x2="16" y2="13" />
      <line x1="8" y1="17" x2="13" y2="17" />
    </>
  ),
  receipt: (
    <>
      <path d="M4 2v20l3-2 3 2 2-2 2 2 3-2 3 2V2l-3 2-3-2-2 2-2-2-3 2z" />
      <line x1="8" y1="9" x2="16" y2="9" />
      <line x1="8" y1="13" x2="14" y2="13" />
    </>
  ),
  pause: (
    <>
      <circle cx="12" cy="12" r="10" />
      <line x1="10" y1="9" x2="10" y2="15" />
      <line x1="14" y1="9" x2="14" y2="15" />
    </>
  ),
  trash: (
    <>
      <polyline points="3 6 5 6 21 6" />
      <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
      <path d="M10 11v6 M14 11v6" />
      <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
    </>
  ),
  external: (
    <>
      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
      <polyline points="15 3 21 3 21 9" />
      <line x1="10" y1="14" x2="21" y2="3" />
    </>
  ),
  back: <polyline points="15 18 9 12 15 6" />,
};

// Every city with a mandi, for the profile's location (just cities: no
// province, district or "All Pakistan" choice here).
const PROFILE_CITIES: { city: string; province: string; lat: number; lng: number }[] = (() => {
  const seen = new Map<string, { city: string; province: string; lat: number; lng: number }>();
  for (const m of MANDI_DATA) {
    if (!m.city || seen.has(m.city)) continue;
    seen.set(m.city, { city: m.city, province: m.province, lat: m.latitude, lng: m.longitude });
  }
  return [...seen.values()].sort((a, b) => a.city.localeCompare(b.city));
})();

/** "Pakpattan Mandi" -> "Pakpattan" (profiles saved before this held a mandi name). */
const cityName = (s: string) => (s || "").replace(/\s*mandi\s*$/i, "").trim();

function nearestCity(lat: number, lng: number) {
  let best = PROFILE_CITIES[0];
  let bestD = Infinity;
  for (const c of PROFILE_CITIES) {
    const d = (c.lat - lat) ** 2 + ((c.lng - lng) * Math.cos((lat * Math.PI) / 180)) ** 2;
    if (d < bestD) {
      bestD = d;
      best = c;
    }
  }
  return best;
}

function Icon({
  name,
  size = 18,
  color = "currentColor",
  strokeWidth = 2,
  style,
}: {
  name: keyof typeof ICON_PATHS;
  size?: number;
  color?: string;
  strokeWidth?: number;
  style?: React.CSSProperties;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{ flexShrink: 0, ...style }}
    >
      {ICON_PATHS[name]}
    </svg>
  );
}

// ─── PRIMITIVES ───────────────────────────────────────────────────────────────

/** A full-screen account page: back arrow, title, scrolling body. */
function Page({
  title,
  subtitle,
  onBack,
  zIndex = 350,
  isUr,
  children,
}: {
  title: string;
  subtitle?: string;
  /** Back arrow: to the menu when opened from it, otherwise closes. */
  onBack: () => void;
  zIndex?: number;
  isUr: boolean;
  children: React.ReactNode;
}) {
  return (
    // Keyed by title: a new page gets a fresh scroll area (starts at the top)
    // instead of keeping the previous page's scroll position.
    <div
      key={title}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="zm-page-in"
      dir={isUr ? "rtl" : "ltr"}
      style={{ position: "fixed", inset: 0, zIndex, display: "flex", flexDirection: "column", background: C.surface }}
    >
      <div
        className="flex items-center gap-3 px-4 pb-3 flex-shrink-0"
        // Clears the phone status bar (and the desktop mockup's, via --zm-bleed-top).
        style={{ paddingTop: "max(14px, env(safe-area-inset-top, 0px), calc(var(--zm-bleed-top) + 6px))", borderBottom: `1px solid ${C.border}`, background: C.card }}
      >
        <button
          type="button"
          onClick={onBack}
          aria-label={isUr ? "واپس" : "Back"}
          className="tap-target w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 transition active:scale-95"
          style={{ background: "#EEF3F1", color: C.ink }}
        >
          <Icon name="back" size={20} strokeWidth={2.4} style={{ transform: isUr ? "scaleX(-1)" : undefined }} />
        </button>
        <div className="min-w-0 flex-1">
          <p
            className="font-bold break-words min-w-0"
            style={{ color: C.ink, fontSize: isUr ? 20 : 18, fontFamily: isUr ? URDU_FONT : "inherit", lineHeight: isUr ? 1.7 : 1.25 }}
          >
            {title}
          </p>
          {subtitle && (
            <p className="text-xs mt-0.5 break-words min-w-0" style={{ color: C.muted }}>
              {subtitle}
            </p>
          )}
        </div>
      </div>
      <div className="flex-1 overflow-y-auto p-5 space-y-5" style={{ paddingBottom: "max(24px, env(safe-area-inset-bottom))" }}>
        {children}
      </div>
    </div>
  );
}

/** Centred confirm dialog (log out, deactivate, delete). */
function ConfirmDialog({
  isUr,
  icon,
  title,
  body,
  cancel,
  confirm,
  onCancel,
  onConfirm,
}: {
  isUr: boolean;
  icon: keyof typeof ICON_PATHS;
  title: string;
  body: string;
  cancel: string;
  confirm: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <div
      role="alertdialog"
      aria-modal="true"
      style={{ position: "fixed", inset: 0, zIndex: 400, display: "flex", alignItems: "center", justifyContent: "center", padding: 16, background: "rgba(3, 30, 24, 0.72)" }}
      onClick={onCancel}
    >
      <div
        className="bg-white rounded-3xl p-6 shadow-2xl max-w-sm w-full text-center"
        dir={isUr ? "rtl" : "ltr"}
        style={{ animation: "zmModalIn 0.2s ease-out", border: `1px solid ${C.border}`, fontFamily: isUr ? URDU_FONT : "inherit" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-12 h-12 rounded-2xl flex items-center justify-center mx-auto mb-3" style={{ background: C.dangerBg }}>
          <Icon name={icon} size={22} color={C.danger} />
        </div>
        <h3 className="text-base font-bold mb-1" style={{ color: C.ink }}>
          {title}
        </h3>
        <p className="text-sm mb-5" style={{ color: C.muted, lineHeight: isUr ? 1.9 : 1.5 }}>
          {body}
        </p>
        <div className="flex gap-2.5">
          <PrimaryButton variant="secondary" onClick={onCancel}>
            {cancel}
          </PrimaryButton>
          <PrimaryButton variant="danger" onClick={onConfirm}>
            {confirm}
          </PrimaryButton>
        </div>
      </div>
    </div>
  );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <p
      className="text-[11px] font-bold uppercase tracking-wider mb-2 px-1"
      style={{ color: C.muted }}
    >
      {children}
    </p>
  );
}

function Card({
  children,
  className = "",
  style,
}: {
  children: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
}) {
  return (
    <div
      className={`rounded-2xl overflow-hidden ${className}`}
      style={{ background: C.card, border: `1px solid ${C.border}`, ...style }}
    >
      {children}
    </div>
  );
}

function IconTile({
  name,
  danger,
  tone = "mint",
}: {
  name: keyof typeof ICON_PATHS;
  danger?: boolean;
  tone?: "mint" | "solid";
}) {
  const solid = tone === "solid";
  return (
    <div
      className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0"
      style={{
        background: danger ? C.dangerBg : solid ? C.primary : C.mint,
      }}
    >
      <Icon
        name={name}
        size={18}
        color={danger ? C.danger : solid ? "#fff" : C.primary}
      />
    </div>
  );
}

function Row({
  icon,
  label,
  sub,
  onClick,
  href,
  danger,
  isUr,
  trailing,
  last,
}: {
  icon: keyof typeof ICON_PATHS;
  label: string;
  sub?: React.ReactNode;
  onClick?: () => void;
  href?: string;
  danger?: boolean;
  isUr: boolean;
  trailing?: React.ReactNode;
  last?: boolean;
}) {
  const content = (
    <>
      <IconTile name={icon} danger={danger} />
      <div className="flex-1 min-w-0" style={{ textAlign: isUr ? "right" : "left" }}>
        <p
          className="font-semibold leading-tight"
          style={{
            color: danger ? C.danger : C.ink,
            fontFamily: isUr ? URDU_FONT : "inherit",
            fontSize: isUr ? 15 : 14,
          }}
        >
          {label}
        </p>
        {sub && (
          <p className="text-xs mt-0.5 break-words min-w-0" style={{ color: C.muted }}>
            {sub}
          </p>
        )}
      </div>
      {trailing ?? (
        <Icon
          name="chevron"
          size={16}
          color="#9BB5AC"
          style={{ transform: isUr ? "scaleX(-1)" : undefined }}
        />
      )}
    </>
  );
  const className =
    "tap-target w-full flex items-center gap-3 px-4 py-3 transition active:bg-[#F4FAF7]";
  const style: React.CSSProperties = {
    borderBottom: last ? "none" : `1px solid ${C.divider}`,
    background: C.card,
  };
  return href ? (
    <a
      href={href}
      target={href.startsWith("http") ? "_blank" : undefined}
      rel="noopener noreferrer"
      className={className}
      style={style}
    >
      {content}
    </a>
  ) : (
    <button type="button" onClick={onClick} className={className} style={style}>
      {content}
    </button>
  );
}

function PrimaryButton({
  children,
  onClick,
  variant = "primary",
}: {
  children: React.ReactNode;
  onClick: () => void;
  variant?: "primary" | "secondary" | "danger";
}) {
  const styles = {
    primary: { background: C.primary, color: "#fff" },
    secondary: { background: "#EEF3F1", color: C.muted },
    danger: { background: C.danger, color: "#fff" },
  }[variant];
  return (
    <button
      type="button"
      onClick={onClick}
      className="tap-target w-full py-3 rounded-xl font-bold text-sm transition active:scale-[0.99]"
      style={styles}
    >
      {children}
    </button>
  );
}

function Toggle({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => onChange(!on)}
      className="w-11 h-6 rounded-full transition relative flex-shrink-0"
      style={{ background: on ? C.primary : "#CBD5D1" }}
    >
      <span
        className="w-5 h-5 rounded-full bg-white block absolute top-0.5 transition-all shadow-sm"
        style={{ left: on ? 22 : 2 }}
      />
    </button>
  );
}

function Chip({
  active,
  onClick,
  children,
  style,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
  style?: React.CSSProperties;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="py-2.5 px-3 rounded-xl text-xs font-semibold border transition text-center"
      style={{
        background: active ? C.primary : C.card,
        color: active ? "#fff" : C.ink,
        borderColor: active ? C.primary : C.border,
        ...style,
      }}
    >
      {children}
    </button>
  );
}

const Ltr = ({ children }: { children: React.ReactNode }) => (
  <span dir="ltr" style={{ unicodeBidi: "isolate" }}>
    {children}
  </span>
);

const inputClass =
  "w-full px-3.5 py-3 rounded-xl border border-[#D5E2DD] bg-white text-sm font-medium text-[#183B34] focus:border-[#087F63] outline-none";

// ─── MAIN COMPONENT ───────────────────────────────────────────────────────────

export function AccountCenter({
  view,
  onViewChange,
  profile,
  onProfileSave,
  onToast,
  profileCompleted,
  progressPct,
  currentStep,
  totalSteps,
  userSubscribedList,
  getVerticalForProduct,
  hasRepAccount,
  onSwitchRole,
  onStartRepOnboarding,
  onRestartOnboarding,
  onOpenCompleteProfile,
  onOpenBilling,
  onStartTour,
  trials = {},
  onOpenViewAll,
}: {
  view: AccountView | null;
  /** Free trials of single products, asked for in View All (one per product). */
  trials?: Trials;
  onOpenViewAll?: () => void;
  onViewChange: (v: AccountView | null) => void;
  profile: AccountProfile;
  onProfileSave: (next: AccountProfile) => void;
  onToast: (msg: string) => void;
  profileCompleted: boolean;
  progressPct: number;
  currentStep: number;
  totalSteps: number;
  userSubscribedList: string[];
  getVerticalForProduct: (name: string) => string;
  hasRepAccount: boolean;
  onSwitchRole?: (role: "customer" | "representative") => void;
  /** quick: open the rep app now with this account's details, skipping the rep sign-up */
  onStartRepOnboarding?: (quick?: boolean) => void;
  onRestartOnboarding?: (mode?: "register" | "signin") => void;
  onOpenCompleteProfile: () => void;
  onOpenBilling: (product: string, vertical: string) => void;
  onStartTour?: () => void;
}) {
  const { lang, setLang, tc, tm, tn, voiceEnabled, setVoiceEnabled } = useLang();
  const isUr = lang === "ur";
  const L = (en: string, ur: string) => (isUr ? ur : en);

  const close = () => onViewChange(null);
  // Remember where a page was opened from: pages opened from the menu go back to it.
  const lastView = useRef<AccountView | null>(null);
  const fromMenu = useRef(false);
  if (view !== lastView.current) {
    fromMenu.current = !!view && view !== "menu" && (lastView.current === "menu" || (fromMenu.current && lastView.current !== null));
    lastView.current = view;
  }
  const back = () => (fromMenu.current ? onViewChange("menu") : close());

  // Prices shown per kg / 40 kg / 100 kg / tonne (Preferences)
  const unitChoice = usePriceUnitChoice();
  const [unitOpen, setUnitOpen] = useState(false);
  const UNIT_LABELS: { id: PriceUnitChoice; en: string; ur: string }[] = [
    { id: "std", en: "40 kg (fertilizer: 50 kg bag)", ur: "40 کلو (کھاد: 50 کلو بوری)" },
    { id: "kg", en: "1 kg", ur: "1 کلو" },
    { id: "100kg", en: "100 kg", ur: "100 کلو" },
    { id: "tonne", en: "1 tonne", ur: "1 ٹن" },
    { id: "40kg", en: "40 kg", ur: "40 کلو" },
  ];
  const unitNow = UNIT_LABELS.find((u) => u.id === unitChoice) ?? UNIT_LABELS[0];
  const currency = usePriceCurrency();

  // Deactivate / delete
  const [confirmAction, setConfirmAction] = useState<"deactivate" | "delete" | null>(null);
  const [leaveReason, setLeaveReason] = useState<string | null>(null);
  const [deleteAck, setDeleteAck] = useState(false);
  useEffect(() => {
    setConfirmAction(null);
    setLeaveReason(null);
    setDeleteAck(false);
  }, [view]);

  // Edit-profile form + contact OTP step
  const [editName, setEditName] = useState(profile.name);
  const [nameError, setNameError] = useState(false);
  const [editPhone, setEditPhone] = useState(profile.phone);
  const [editProvince, setEditProvince] = useState(profile.province);
  const [editCity, setEditCity] = useState(cityName(profile.city));
  const [citySearch, setCitySearch] = useState("");
  const [detecting, setDetecting] = useState<"idle" | "busy" | "failed">("idle");
  const [verifyStep, setVerifyStep] = useState(false);
  const [otp, setOtp] = useState(["", "", "", ""]);
  const [otpError, setOtpError] = useState("");
  const [otpSuccess, setOtpSuccess] = useState(false);

  // Contact-us feedback + FAQ
  const [feedback, setFeedback] = useState("");
  const [feedbackSent, setFeedbackSent] = useState(false);
  const [faqOpen, setFaqOpen] = useState<number | null>(null);

  // Reset the edit form from the saved profile each time it opens.
  useEffect(() => {
    if (view !== "edit") return;
    setEditName(profile.name);
    setNameError(false);
    setEditPhone(profile.phone);
    setEditProvince(profile.province);
    setEditCity(cityName(profile.city));
    setCitySearch("");
    setDetecting("idle");
    setVerifyStep(false);
    setOtp(["", "", "", ""]);
    setOtpError("");
    setOtpSuccess(false);
  }, [view]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!view) return null;

  const savedToast = L(
    "Profile & location updated",
    "پروفائل اور مقام کامیابی سے تبدیل ہو گیا",
  );

  const saveProfile = (phone: string) => {
    onProfileSave({
      name: editName.trim(),
      phone,
      province: editProvince,
      city: editCity,
    });
    onViewChange(null);
    onToast(savedToast);
  };

  const planLabel = profileCompleted
    ? L("Zarai Mandi Pro", "زرعی منڈی پرو")
    : L("Free Trial · 2 days left", "مفت ٹرائل · 2 دن باقی");

  const initials =
    profile.name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0])
      .join("")
      .toUpperCase() || "ZM";

  // ── MENU ────────────────────────────────────────────────────────────────────
  if (view === "menu") {
    return (
      <Page
        title={L("Account", "اکاؤنٹ")}
        onBack={close}
        zIndex={310}
        isUr={isUr}
      >
        {/* Profile summary — tap to edit */}
        <button
          type="button"
          data-tour="acc-profile"
          onClick={() => onViewChange("edit")}
          className="tap-target w-full flex items-center gap-3.5 p-4 rounded-2xl transition active:scale-[0.99]"
          style={{
            background: `linear-gradient(135deg, ${C.deep}, ${C.primary})`,
            textAlign: isUr ? "right" : "left",
          }}
        >
          <div
            className="w-14 h-14 rounded-full flex items-center justify-center flex-shrink-0 font-bold text-lg"
            style={{
              background: "rgba(255,255,255,0.16)",
              border: "1.5px solid rgba(255,255,255,0.4)",
              color: "#fff",
            }}
          >
            {/^[A-Za-z]/.test(initials) ? initials : <Icon name="user" size={26} color="#fff" />}
          </div>
          <div className="flex-1 min-w-0">
            <p
              className="font-bold text-white break-words min-w-0"
              style={{ fontSize: isUr ? 18 : 16, fontFamily: isUr ? URDU_FONT : "inherit" }}
            >
              {tn(profile.name)}
            </p>
            <p className="text-xs mt-0.5 break-words min-w-0" style={{ color: "#CDEBDF" }}>
              <Ltr>{profile.phone}</Ltr>
            </p>
            {cityName(profile.city) && (
              <p className="text-xs mt-0.5 flex items-center gap-1 break-words min-w-0" style={{ color: "#CDEBDF", fontFamily: isUr ? URDU_FONT : "inherit" }}>
                <Icon name="pin" size={12} color="#CDEBDF" />
                <span className="break-words min-w-0">{tm(cityName(profile.city))}</span>
              </p>
            )}
            <span
              className="inline-block mt-1.5 text-[10.5px] font-semibold px-2 py-0.5 rounded-full"
              style={{ background: "rgba(255,255,255,0.16)", color: "#E4F2EC" }}
            >
              {planLabel}
            </span>
          </div>
          <div
            className="w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0"
            style={{ background: "rgba(255,255,255,0.16)" }}
          >
            <Icon name="edit" size={14} color="#fff" />
          </div>
        </button>

        {/* Setup progress (only while incomplete) */}
        {!profileCompleted && (
          <div data-tour="acc-setup">
          <Card className="p-4">
            <div className="flex items-center justify-between mb-2">
              <p className="text-sm font-semibold" style={{ color: C.ink }}>
                {L("Complete your profile", "پروفائل مکمل کریں")}
              </p>
              <span className="text-xs font-bold" style={{ color: C.primary }}>
                {progressPct}%
              </span>
            </div>
            <div
              className="w-full h-1.5 rounded-full overflow-hidden mb-3"
              style={{ background: C.mint }}
            >
              <div
                className="h-full rounded-full"
                style={{
                  width: `${progressPct}%`,
                  background: C.bright,
                  transition: "width 0.4s ease",
                }}
              />
            </div>
            <PrimaryButton
              onClick={() => {
                close();
                onOpenCompleteProfile();
              }}
            >
              {L(
                `Continue setup · Step ${currentStep} of ${totalSteps}`,
                `سیٹ اپ جاری رکھیں · مرحلہ ${currentStep}`,
              )}
            </PrimaryButton>
          </Card>
          </div>
        )}

        <div data-tour="acc-account">
          <SectionLabel>{L("Account", "اکاؤنٹ")}</SectionLabel>
          <Card>
            <Row
              isUr={isUr}
              icon="briefcase"
              label={L("My Subscriptions", "میری سبسکرپشنز")}
              sub={planLabel}
              onClick={() => onViewChange("subs")}
            />
            <Row
              isUr={isUr}
              icon="users"
              label={
                hasRepAccount
                  ? L("Switch to Representative", "نمائندہ ڈیش بورڈ پر جائیں")
                  : L("Become a Representative", "نمائندہ بنیں")
              }
              sub={
                hasRepAccount
                  ? L("Open your representative dashboard", "اکاؤنٹ تبدیل کریں")
                  : L("Register for your local mandi", "منڈی کے لیے نمائندہ اکاؤنٹ بنائیں")
              }
              onClick={() => {
                if (hasRepAccount) {
                  close();
                  onSwitchRole?.("representative");
                } else {
                  onViewChange("rep");
                }
              }}
              last
            />
          </Card>
        </div>

        <div data-tour="acc-prefs">
          <SectionLabel>{L("Preferences", "ترجیحات")}</SectionLabel>
          <Card>
            <Row
              isUr={isUr}
              icon="globe"
              label={L("Voice & Language", "آواز اور زبان")}
              sub={`${isUr ? "اردو" : "English"} · ${voiceEnabled ? L("Voice on", "آواز فعال") : L("Voice off", "آواز بند")
                }`}
              onClick={() => onViewChange("voice")}
            />
            <Row
              isUr={isUr}
              icon="receipt"
              label={L("Show prices per", "ریٹ دکھائیں فی")}
              sub={currency === "USD" ? L(`Dollars per ${unitNow.en} (for reference)`, `ڈالر فی ${unitNow.ur} (اندازے کے لیے)`) : L(`Rupees per ${unitNow.en}`, `روپے فی ${unitNow.ur}`)}
              onClick={() => setUnitOpen((o) => !o)}
              last={!unitOpen}
            />
            {unitOpen && (
              <div role="radiogroup" aria-label={L("Currency", "کرنسی")} className="flex flex-wrap gap-2 px-4 pt-1" dir={isUr ? "rtl" : "ltr"}>
                {(["PKR", "USD"] as const).map((c) => {
                  const on = c === currency;
                  return (
                    <button
                      key={c}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => setPriceCurrency(c)}
                      className="rounded-full px-3 py-1.5 text-sm font-semibold"
                      style={{
                        border: `1px solid ${on ? C.primary : C.border}`,
                        background: on ? C.mint : C.card,
                        color: on ? C.deep : C.ink,
                        fontFamily: isUr ? URDU_FONT : "inherit",
                      }}
                    >
                      {c === "PKR" ? L("Rupees (Rs)", "روپے") : L("Dollars ($)", "ڈالر")}
                    </button>
                  );
                })}
              </div>
            )}
            {unitOpen && (
              <div role="radiogroup" aria-label={L("Show prices per", "ریٹ دکھائیں فی")} className="flex flex-wrap gap-2 px-4 pb-4 pt-2" dir={isUr ? "rtl" : "ltr"}>
                {UNIT_LABELS.filter((u) => u.id !== "40kg").map((u) => {
                  const on = u.id === unitChoice;
                  return (
                    <button
                      key={u.id}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      onClick={() => setPriceUnitChoice(u.id)}
                      className="rounded-full px-3 py-1.5 text-sm font-semibold"
                      style={{
                        border: `1px solid ${on ? C.primary : C.border}`,
                        background: on ? C.mint : C.card,
                        color: on ? C.deep : C.ink,
                        fontFamily: isUr ? URDU_FONT : "inherit",
                      }}
                    >
                      {L(u.en, u.ur)}
                    </button>
                  );
                })}
              </div>
            )}
          </Card>
        </div>

        <div data-tour="acc-support">
          <SectionLabel>{L("Support", "مدد")}</SectionLabel>
          <Card>
            <Row
              isUr={isUr}
              icon="headset"
              label={L("Contact Us", "ہم سے رابطہ کریں")}
              sub={L(
                "Call us, trade directory, international rates, historical data & FAQs",
                "کال کریں، تجارتی ڈائریکٹری، بین الاقوامی ریٹس، تاریخی ڈیٹا",
              )}
              onClick={() => onViewChange("help")}
            />
            <Row
              isUr={isUr}
              icon="compass"
              label={L("App Tour", "ایپ کا تعارف")}
              sub={L("A one-minute tour of the main screens", "اہم اسکرینوں کا ایک منٹ کا تعارف")}
              onClick={() => {
                close();
                onStartTour?.();
              }}
              last
            />
          </Card>
        </div>

        <div data-tour="acc-legal">
          <SectionLabel>{L("Legal", "قانونی")}</SectionLabel>
          <Card>
            <Row isUr={isUr} icon="file" label={L("Terms & Conditions", "شرائط و ضوابط")} onClick={() => onViewChange("terms")} />
            <Row isUr={isUr} icon="shield" label={L("Privacy Policy", "رازداری کی پالیسی")} onClick={() => onViewChange("privacy")} />
            <Row isUr={isUr} icon="receipt" label={L("Cancellation & Refunds", "منسوخی اور رقم کی واپسی")} onClick={() => onViewChange("refunds")} last />
          </Card>
        </div>

        <div data-tour="acc-manage">
          <SectionLabel>{L("Manage account", "اکاؤنٹ کا انتظام")}</SectionLabel>
          <Card>
            <Row
              isUr={isUr}
              icon="pause"
              label={L("Deactivate account", "اکاؤنٹ غیر فعال کریں")}
              sub={L("Take a break — sign in again to come back", "وقفہ لیں — واپس آنے کے لیے دوبارہ سائن اِن کریں")}
              onClick={() => onViewChange("deactivate")}
            />
            <Row
              isUr={isUr}
              icon="trash"
              danger
              label={L("Delete account", "اکاؤنٹ حذف کریں")}
              sub={L("Permanently remove your account and data", "اکاؤنٹ اور ڈیٹا مستقل طور پر ختم کریں")}
              onClick={() => onViewChange("delete")}
              last
            />
          </Card>
        </div>

        <div data-tour="acc-logout">
        <Card>
          <Row
            isUr={isUr}
            icon="logout"
            danger
            label={L("Log Out", "لاگ آؤٹ")}
            onClick={() => onViewChange("logout")}
            trailing={<span />}
            last
          />
        </Card>
        </div>
        <div className="h-2" />
      </Page>
    );
  }

  // ── EDIT PROFILE ────────────────────────────────────────────────────────────
  if (view === "edit") {
    return (
      <Page
        title={verifyStep ? L("Verify Contact", "رابطے کی تصدیق") : L("Edit Profile", "پروفائل ترمیم کریں")}
        onBack={verifyStep ? () => setVerifyStep(false) : back}
        isUr={isUr}
      >
        {!verifyStep ? (
          <>
            <div className="space-y-4">
              <div>
                <SectionLabel>{L("Name", "نام")}</SectionLabel>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => {
                    setEditName(e.target.value);
                    if (e.target.value.trim()) setNameError(false);
                  }}
                  className={inputClass}
                  placeholder={L("Your name", "آپ کا نام")}
                />
                {nameError && (
                  <p className="text-xs font-semibold mt-1.5 px-1" style={{ color: C.danger }}>
                    {L("Please enter your name", "براہ کرم اپنا نام درج کریں")}
                  </p>
                )}
              </div>
              <div>
                <SectionLabel>{L("Phone number / Email", "فون نمبر / ای میل")}</SectionLabel>
                <input
                  type="text"
                  dir="ltr"
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                  className={inputClass}
                  placeholder="0300 1234567 or email@domain.com"
                />
                <p className="text-[11px] mt-1.5 px-1" style={{ color: C.muted }}>
                  {L(
                    "Changing your phone or email requires OTP verification.",
                    "فون یا ای میل تبدیل کرنے کی صورت میں OTP تصدیق ضروری ہوگی۔",
                  )}
                </p>
              </div>
              <div>
                <SectionLabel>{L("City", "شہر")}</SectionLabel>
                <button
                  type="button"
                  onClick={() => {
                    if (!("geolocation" in navigator)) return setDetecting("failed");
                    setDetecting("busy");
                    navigator.geolocation.getCurrentPosition(
                      (pos) => {
                        const c = nearestCity(pos.coords.latitude, pos.coords.longitude);
                        setEditCity(c.city);
                        setEditProvince(c.province);
                        setCitySearch("");
                        setDetecting("idle");
                      },
                      () => setDetecting("failed"),
                      { timeout: 10000, maximumAge: 600000 },
                    );
                  }}
                  className="tap-target w-full flex items-center gap-2.5 px-4 py-3 rounded-2xl mb-2 transition active:scale-[0.99]"
                  style={{ background: C.mint, border: `1px solid ${C.divider}`, color: C.primary, fontWeight: 700, fontSize: 14 }}
                >
                  <Icon name="locate" size={18} color={C.primary} strokeWidth={2.2} />
                  <span className="flex-1" style={{ textAlign: isUr ? "right" : "left" }}>
                    {detecting === "busy"
                      ? L("Detecting your location…", "آپ کا مقام معلوم کیا جا رہا ہے…")
                      : L("Detect my location", "میرا مقام معلوم کریں")}
                  </span>
                </button>
                {detecting === "failed" && (
                  <p className="text-[11px] mb-2 px-1" style={{ color: "#B91C1C" }}>
                    {L("Couldn't get your location. Pick your city below.", "مقام معلوم نہیں ہو سکا۔ نیچے سے اپنا شہر چنیں۔")}
                  </p>
                )}
                <div className="relative mb-2">
                  <span className="absolute top-1/2 -translate-y-1/2 pointer-events-none" style={{ [isUr ? "right" : "left"]: 12 }}>
                    <Icon name="search" size={15} color={C.muted} />
                  </span>
                  <input
                    type="text"
                    value={citySearch}
                    onChange={(e) => setCitySearch(e.target.value)}
                    className={inputClass}
                    style={{ [isUr ? "paddingRight" : "paddingLeft"]: 34 }}
                    placeholder={L("Search city", "شہر تلاش کریں")}
                  />
                </div>
                <Card style={{ maxHeight: 208, overflowY: "auto" }}>
                  {(() => {
                    const q = citySearch.trim().toLowerCase();
                    const list = PROFILE_CITIES.filter(
                      (c) => !q || c.city.toLowerCase().includes(q) || tm(c.city).includes(citySearch.trim()),
                    );
                    if (list.length === 0) {
                      return (
                        <p className="px-4 py-3 text-sm" style={{ color: C.muted }}>
                          {L("No city found", "کوئی شہر نہیں ملا")}
                        </p>
                      );
                    }
                    return list.map((c, i) => {
                      const active = editCity === c.city;
                      return (
                        <button
                          key={c.city}
                          type="button"
                          onClick={() => {
                            setEditCity(c.city);
                            setEditProvince(c.province);
                          }}
                          className="w-full flex items-center justify-between px-4 py-2.5"
                          style={{
                            textAlign: isUr ? "right" : "left",
                            background: active ? C.mint : C.card,
                            borderBottom: i === list.length - 1 ? "none" : `1px solid ${C.divider}`,
                          }}
                        >
                          <span className="text-sm" style={{ color: C.ink, fontWeight: active ? 600 : 500, fontFamily: isUr ? URDU_FONT : "inherit" }}>
                            {tm(c.city)}
                          </span>
                          {active && <Icon name="check" size={16} color={C.primary} strokeWidth={2.6} />}
                        </button>
                      );
                    });
                  })()}
                </Card>
              </div>
            </div>
            <PrimaryButton
              onClick={() => {
                if (!editName.trim()) {
                  setNameError(true);
                  return;
                }
                if (editPhone.trim() !== profile.phone.trim()) {
                  setVerifyStep(true);
                  setOtp(["", "", "", ""]);
                  setOtpError("");
                  setOtpSuccess(false);
                } else {
                  saveProfile(profile.phone);
                }
              }}
            >
              {L("Save Changes", "تبدیلیاں محفوظ کریں")}
            </PrimaryButton>
          </>
        ) : (
          <>
            <Card>
              <div
                className="flex justify-between items-center px-4 py-3 text-sm"
                style={{ borderBottom: `1px solid ${C.divider}` }}
              >
                <span style={{ color: C.muted }}>{L("Current", "موجودہ")}</span>
                <span className="font-semibold" style={{ color: C.ink }}>
                  <Ltr>{profile.phone}</Ltr>
                </span>
              </div>
              <div className="flex justify-between items-center px-4 py-3 text-sm">
                <span style={{ color: C.primary }}>{L("New", "نیا")}</span>
                <span className="font-bold" style={{ color: C.primary }}>
                  <Ltr>{editPhone}</Ltr>
                </span>
              </div>
            </Card>

            <div>
              <p className="text-sm font-semibold text-center mb-3" style={{ color: C.ink }}>
                {L("Enter the 4-digit code we sent you", "4 ہندسوں کا OTP کوڈ درج کریں")}
              </p>
              <div className="flex justify-center gap-3" dir="ltr">
                {[0, 1, 2, 3].map((idx) => (
                  <input
                    key={idx}
                    id={`otp-box-${idx}`}
                    type="text"
                    inputMode="numeric"
                    maxLength={1}
                    value={otp[idx] || ""}
                    onChange={(e) => {
                      const val = e.target.value.replace(/[^0-9]/g, "");
                      const next = [...otp];
                      next[idx] = val;
                      setOtp(next);
                      if (val && idx < 3) document.getElementById(`otp-box-${idx + 1}`)?.focus();
                    }}
                    className="w-12 h-12 text-center text-lg font-bold rounded-xl border border-[#D5E2DD] bg-white text-[#183B34] focus:border-[#087F63] outline-none"
                  />
                ))}
              </div>
              {otpError && (
                <p className="text-xs font-semibold text-center mt-2" style={{ color: C.danger }}>
                  {otpError}
                </p>
              )}
              {otpSuccess && (
                <p
                  className="text-xs font-semibold text-center mt-2 flex items-center justify-center gap-1"
                  style={{ color: C.primary }}
                >
                  <Icon name="check" size={14} color={C.primary} strokeWidth={2.6} />
                  {L("Verified", "کامیابی سے تصدیق ہو گئی")}
                </p>
              )}
            </div>

            <div className="space-y-2">
              <PrimaryButton
                onClick={() => {
                  if (otp.join("").length < 4) {
                    setOtpError(
                      L(
                        "Please enter the full 4-digit code",
                        "براہ کرم مکمل 4 ہندسوں کا کوڈ درج کریں",
                      ),
                    );
                    return;
                  }
                  setOtpSuccess(true);
                  setTimeout(() => saveProfile(editPhone), 500);
                }}
              >
                {L("Verify & Save", "تصدیق کریں اور محفوظ کریں")}
              </PrimaryButton>
              <PrimaryButton variant="secondary" onClick={() => setVerifyStep(false)}>
                {L("Back", "واپس جائیں")}
              </PrimaryButton>
            </div>
          </>
        )}
      </Page>
    );
  }

  // ── SUBSCRIPTIONS ───────────────────────────────────────────────────────────
  if (view === "subs") {
    const subscribed = profileCompleted
      ? userSubscribedList
      : Array.from(SUBSCRIBED_PRODUCTS).slice(0, 8);
    const others = PRODUCT_DIVISIONS.filter((d) => !userSubscribedList.includes(d.name));

    return (
      <Page title={L("My Subscriptions", "میری سبسکرپشنز")} onBack={back} isUr={isUr}>
        <div
          data-zm-plan
          className="p-4 rounded-2xl text-white"
          style={{ background: `linear-gradient(135deg, ${C.deep}, ${C.primary})` }}
        >
          <div className="flex justify-between items-center gap-2">
            <span className="text-[10.5px] font-semibold uppercase tracking-wider" style={{ color: "#B4E6D2" }}>
              {profileCompleted ? L("Current plan", "موجودہ پلان") : L("Free trial", "مفت ٹرائل")}
            </span>
            <span
              className="text-[10.5px] font-semibold px-2 py-0.5 rounded-full"
              style={{ background: "rgba(255,255,255,0.18)" }}
            >
              {profileCompleted ? L("Active", "فعال") : L("2 days left", "2 دن باقی")}
            </span>
          </div>
          <p className="text-lg font-bold mt-1.5">
            {profileCompleted ? L("Zarai Mandi Pro", "زرعی منڈی پرو") : L("Trial access", "ٹرائل رسائی")}
          </p>
        </div>

        <div>
          <SectionLabel>{L("Subscribed commodities", "سبسکرائب شدہ اجناس")}</SectionLabel>
          <Card>
            {subscribed.map((p, i) => (
              <div
                key={p}
                className="flex items-center gap-3 px-4 py-3"
                style={{ borderBottom: i === subscribed.length - 1 ? "none" : `1px solid ${C.divider}` }}
              >
                <ProductIcon name={p} vertical={getVerticalForProduct(p)} size={30} />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold break-words min-w-0" style={{ color: C.ink }}>
                    {tc(p)}
                  </p>
                  {profileCompleted && (
                    <p className="text-[11px] mt-0.5" style={{ color: C.muted }}>
                      {L("Renews", "تجدید")} 21 Sep 2026
                    </p>
                  )}
                </div>
                <span
                  className="text-[10.5px] font-semibold px-2 py-0.5 rounded-full"
                  style={{ background: C.mint, color: C.primary }}
                >
                  {profileCompleted ? L("Active", "فعال") : L("Trial", "ٹرائل")}
                </span>
              </div>
            ))}
          </Card>
        </div>

        {profileCompleted && (() => {
          const now = Date.now();
          const D = (n: number) => (isUr ? toUrduDigits(n) : String(n));
          const tried = Object.entries(trials).sort((a, b) => b[1].start - a[1].start);
          const left = PRODUCT_DIVISIONS.filter((d) => !userSubscribedList.includes(d.name) && !trials[d.name]).length;
          const when = (ms: number) =>
            new Date(ms).toLocaleString(isUr ? "ur-PK" : "en-GB", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
          const timeLeft = (end: number) => {
            const h = Math.max(1, Math.ceil((end - now) / 3600000));
            return h > 24 ? L(`${Math.ceil(h / 24)} days left`, `${D(Math.ceil(h / 24))} دن باقی`) : L(`${h} h left`, `${D(h)} گھنٹے باقی`);
          };
          return (
            <div data-tour="acc-trials">
              <SectionLabel>{L("Free trials", "مفت ٹرائلز")}</SectionLabel>
              <Card>
                <div className="px-4 py-3" style={{ borderBottom: `1px solid ${C.divider}` }}>
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="text-sm font-semibold" style={{ color: C.ink }}>
                      {L("Trials left", "باقی ٹرائلز")}
                    </p>
                    <p className="text-lg font-bold" style={{ color: C.primary }}>
                      {D(left)}
                    </p>
                  </div>
                  <p className="text-[11.5px] mt-0.5" style={{ color: C.muted, lineHeight: isUr ? 1.9 : 1.45 }}>
                    {L(
                      `One free trial per product: ${TRIAL_DAYS} days of its rates from the last ${TRIAL_HISTORY_DAYS} days. ${left} product${left === 1 ? "" : "s"} you haven't tried yet.`,
                      `ہر پروڈکٹ کا ایک مفت ٹرائل: ${D(TRIAL_DAYS)} دن تک پچھلے ${D(TRIAL_HISTORY_DAYS)} دن کے ریٹ۔ ${D(left)} مصنوعات ابھی آزمائی نہیں گئیں۔`,
                    )}
                  </p>
                </div>
                {tried.length === 0 ? (
                  <p className="px-4 py-3 text-[12.5px]" style={{ color: C.muted }}>
                    {L("You haven't tried any product yet.", "آپ نے ابھی کوئی پروڈکٹ نہیں آزمائی۔")}
                  </p>
                ) : (
                  tried.map(([name, t], i) => {
                    const active = trialStatus(trials, name, now) === "active";
                    return (
                      <div
                        key={name}
                        className="flex items-center gap-3 px-4 py-3"
                        style={{ borderBottom: i === tried.length - 1 ? "none" : `1px solid ${C.divider}` }}
                      >
                        <ProductIcon name={name} vertical={getVerticalForProduct(name)} size={28} />
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-semibold break-words min-w-0" style={{ color: C.ink }}>
                            {tc(name)}
                          </p>
                          <p className="text-[11px] mt-0.5" style={{ color: C.muted }}>
                            {active ? L(`Ends ${when(t.end)}`, `ختم: ${when(t.end)}`) : L(`Ended ${when(t.end)}`, `ختم ہوا: ${when(t.end)}`)}
                          </p>
                        </div>
                        <span
                          className="text-[10.5px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap"
                          style={active ? { background: "#FDF1D6", color: "#8A5A00" } : { background: "#EEF1F0", color: C.muted }}
                        >
                          {active ? timeLeft(t.end) : L("Used", "استعمال ہو چکا")}
                        </span>
                      </div>
                    );
                  })
                )}
                {left > 0 && onOpenViewAll && (
                  <button
                    type="button"
                    onClick={() => {
                      close();
                      onOpenViewAll();
                    }}
                    className="tap-target w-full px-4 py-3 text-[13px] font-semibold"
                    style={{ color: C.primary, borderTop: `1px solid ${C.divider}`, textAlign: isUr ? "right" : "left" }}
                  >
                    {L("Try a product free → All Products", "کوئی پروڈکٹ مفت آزمائیں ← تمام مصنوعات")}
                  </button>
                )}
              </Card>
            </div>
          );
        })()}

        {profileCompleted && others.length > 0 && (
          <div>
            <SectionLabel>{L("Add commodities", "مزید اجناس")}</SectionLabel>
            <Card>
              {others.map((item, i) => (
                <div
                  key={item.name}
                  className="flex items-center gap-3 px-4 py-3"
                  style={{ borderBottom: i === others.length - 1 ? "none" : `1px solid ${C.divider}` }}
                >
                  <ProductIcon name={item.name} vertical={getVerticalForProduct(item.name)} size={28} />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold break-words min-w-0" style={{ color: C.ink }}>
                      {tc(item.name)}
                    </p>
                    <p className="text-[11px]" style={{ color: C.muted }}>
                      PKR {PRODUCT_PRICE_PER_MONTH.toLocaleString()} / {L("month", "ماہ")}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      close();
                      onOpenBilling(item.name, getVerticalForProduct(item.name));
                    }}
                    className="tap-target px-3 py-1.5 rounded-lg text-xs font-semibold"
                    style={{ background: C.mint, color: C.primary, border: `1px solid ${C.mintBorder}` }}
                  >
                    {L("Unlock", "ان لاک کریں")}
                  </button>
                </div>
              ))}
            </Card>
          </div>
        )}

        <PrimaryButton
          onClick={() => {
            close();
            onOpenCompleteProfile();
          }}
        >
          {profileCompleted
            ? L("Unlock multiple commodities", "ایک ساتھ متعدد اجناس ان لاک کریں")
            : L("Complete profile & subscribe", "پروفائل مکمل کریں اور سبسکرائب کریں")}
        </PrimaryButton>
      </Page>
    );
  }

  // ── VOICE & LANGUAGE ────────────────────────────────────────────────────────
  if (view === "voice") {
    return (
      <Page title={L("Voice & Language", "آواز اور زبان")} onBack={back} isUr={isUr}>
        <div>
          <SectionLabel>{L("App language", "ایپ کی زبان")}</SectionLabel>
          <div className="grid grid-cols-2 gap-2">
            <Chip active={isUr} onClick={() => setLang("ur")} style={{ fontFamily: URDU_FONT, fontSize: 14 }}>
              اردو
            </Chip>
            <Chip active={!isUr} onClick={() => setLang("en")} style={{ fontSize: 13 }}>
              English
            </Chip>
          </div>
        </div>

        <div>
          <SectionLabel>{L("Voice assistance", "آواز کا معاون")}</SectionLabel>
          <Card>
            <div className="flex items-center gap-3 px-4 py-3" style={{ borderBottom: `1px solid ${C.divider}` }}>
              <IconTile name="speaker" />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold" style={{ color: C.ink }}>
                  {L("Read rates aloud", "ریٹس بول کر سنائیں")}
                </p>
                <p className="text-xs" style={{ color: C.muted }}>
                  {L("Speaks when you tap cards", "کارڈ پر کلک کرنے پر بول کر بتائیں")}
                </p>
              </div>
              <Toggle on={voiceEnabled} onChange={setVoiceEnabled} />
            </div>
            <Row
              isUr={isUr}
              icon="speaker"
              label={L("Test voice", "آواز کا نمونہ سنیں")}
              onClick={() =>
                speakText(
                  L(
                    "Welcome to ZaraiMandi. The voice assistance system is functioning properly.",
                    "زرعی منڈی میں خوش آمدید۔ آواز کا نظام بالکل ٹھیک کام کر رہا ہے۔",
                  ),
                )
              }
              last
            />
          </Card>
        </div>

        <PrimaryButton onClick={close}>{L("Done", "ٹھیک ہے")}</PrimaryButton>
      </Page>
    );
  }

  // ── BECOME A REPRESENTATIVE ─────────────────────────────────────────────────
  if (view === "rep") {
    return (
      <Page title={L("Become a Representative", "نمائندہ بنیں")} onBack={back} isUr={isUr}>
        <div className="flex flex-col items-center text-center gap-3 pt-1">
          <div
            className="w-14 h-14 rounded-2xl flex items-center justify-center"
            style={{ background: C.mint, border: `1px solid ${C.mintBorder}` }}
          >
            <Icon name="users" size={26} color={C.primary} />
          </div>
          <p className="text-base font-bold" style={{ color: C.ink }}>
            {L("Mandi Representative Account", "منڈی نمائندہ اکاؤنٹ")}
          </p>
          <p className="text-sm leading-relaxed" style={{ color: C.muted }}>
            {L(
              "Submit daily rates for your mandi. You can switch between customer and representative dashboards from the same account.",
              "اپنی منڈی کے روزانہ ریٹس جمع کروائیں۔ آپ ایک ہی اکاؤنٹ سے کسٹمر اور نمائندہ ڈیش بورڈ کے درمیان تبدیل کر سکتے ہیں۔",
            )}
          </p>
        </div>
        <div className="space-y-2">
          <PrimaryButton
            onClick={() => {
              close();
              onStartRepOnboarding?.();
            }}
          >
            {L("Continue to Registration", "رجسٹریشن شروع کریں")}
          </PrimaryButton>
          <PrimaryButton
            variant="secondary"
            onClick={() => {
              close();
              onStartRepOnboarding?.(true);
            }}
          >
            {L("Open the rep app now · skip sign-up", "ابھی نمائندہ ایپ کھولیں · رجسٹریشن بعد میں")}
          </PrimaryButton>
          <PrimaryButton variant="secondary" onClick={close}>
            {L("Cancel", "منسوخ کریں")}
          </PrimaryButton>
        </div>
      </Page>
    );
  }

  // ── CONTACT US ──────────────────────────────────────────────────────────────
  if (view === "help") {
    // What the team can provide on WhatsApp; one button opens one chat for all of it.
    const whatsappServices: { icon: keyof typeof ICON_PATHS; title: string }[] = [
      { icon: "users", title: L("Trade directory", "تجارتی ڈائریکٹری") },
      { icon: "globe", title: L("International rates", "بین الاقوامی ریٹس") },
      { icon: "calendar", title: L("Historical data", "تاریخی ڈیٹا") },
    ];

    const faqs = [
      {
        q: L("How often are mandi rates updated?", "منڈی کے ریٹس کتنی بار اپ ڈیٹ ہوتے ہیں؟"),
        a: L(
          "Rates are updated every 15 minutes during trading hours (8:00 AM – 6:00 PM).",
          "صبح 8 بجے سے شام 6 بجے تک ہر 15 منٹ بعد ریٹس اپ ڈیٹ کیے جاتے ہیں۔",
        ),
      },
      {
        q: L("Can I change my tracked commodities?", "کیا میں اپنی اجناس تبدیل کر سکتا ہوں؟"),
        a: L(
          "Yes, you can change your commodities and mandis at any time.",
          "جی ہاں، آپ کسی بھی وقت اپنی اجناس اور منڈیاں تبدیل کر سکتے ہیں۔",
        ),
      },
      {
        q: L("How far back does the data in the app go?", "ایپ میں کتنا پرانا ڈیٹا موجود ہے؟"),
        a: L(
          "Rates and analytics are available from your signup date onward. For earlier records, message us on WhatsApp above and our team will prepare a custom export.",
          "ایپ میں آپ کے سائن اپ کی تاریخ کے بعد کا مکمل ڈیٹا دستیاب ہے۔ اس سے پہلے کا ڈیٹا چاہیے تو اوپر واٹس ایپ پر رابطہ کریں، ہماری ٹیم آپ کو فراہم کرے گی۔",
        ),
      },
      {
        q: L("Which payment methods are supported?", "ادائیگی کے کون سے طریقے دستیاب ہیں؟"),
        a: L(
          "JazzCash, EasyPaisa, SadaPay, NayaPay and 1Link bank transfers.",
          "JazzCash، EasyPaisa، SadaPay، NayaPay اور تمام بینک ٹرانسفرز۔",
        ),
      },
    ];

    return (
      <Page title={L("Contact Us", "ہم سے رابطہ کریں")} onBack={back} isUr={isUr}>
        {/* One WhatsApp entry point for everything the team provides */}
        <div
          className="p-4 rounded-2xl"
          style={{ background: `linear-gradient(135deg, ${C.deep}, ${C.primary})` }}
        >
          <p
            className="font-bold text-white"
            style={{ fontSize: isUr ? 16 : 15, fontFamily: isUr ? URDU_FONT : "inherit" }}
          >
            {L("Get more on WhatsApp", "واٹس ایپ پر مزید حاصل کریں")}
          </p>
          <div className="grid grid-cols-2 gap-x-3 gap-y-2 mt-3">
            {whatsappServices.map((item) => (
              <span key={item.icon} className="flex items-center gap-2 min-w-0">
                <span
                  className="w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0"
                  style={{ background: "rgba(255,255,255,0.16)" }}
                >
                  <Icon name={item.icon} size={15} color="#fff" />
                </span>
                <span
                  className="text-[12.5px] font-semibold leading-tight text-white"
                  style={{ fontFamily: isUr ? URDU_FONT : "inherit" }}
                >
                  {item.title}
                </span>
              </span>
            ))}
          </div>
          <a
            href={waLink(
              `Assalam-o-Alaikum Zarai Mandi Team, I would like information on the trade directory, international rates or historical data. Name: ${profile.name}`,
            )}
            target="_blank"
            rel="noopener noreferrer"
            className="tap-target mt-4 w-full py-2.5 rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition active:scale-[0.99]"
            style={{ background: "#fff", color: C.deep }}
          >
            <Icon name="whatsapp" size={16} color={C.primary} />
            {L("Chat on WhatsApp", "واٹس ایپ پر بات کریں")}
            <span className="font-semibold" style={{ color: C.muted }}>
              · <Ltr>{ZM_CONTACT.whatsappDisplay}</Ltr>
            </span>
          </a>
        </div>

        <div>
          <SectionLabel>{L("Talk to us", "ہم سے بات کریں")}</SectionLabel>
          <Card>
            {ZM_CONTACT.phones.map((ph) => (
              <Row
                key={ph.tel}
                isUr={isUr}
                icon="phone"
                label={L(`Call · ${ph.label}`, `کال کریں · ${ph.labelUr}`)}
                sub={<Ltr>{ph.display}</Ltr>}
                href={`tel:${ph.tel}`}
              />
            ))}
            <Row
              isUr={isUr}
              icon="mail"
              label={L("Email", "ای میل")}
              sub={ZM_CONTACT.email}
              href={`mailto:${ZM_CONTACT.email}`}
              last
            />
          </Card>
        </div>

        <div>
          <SectionLabel>{L("Frequently asked", "اکثر پوچھے گئے سوالات")}</SectionLabel>
          <Card>
            {faqs.map((faq, idx) => {
              const open = faqOpen === idx;
              return (
                <div
                  key={idx}
                  style={{ borderBottom: idx === faqs.length - 1 ? "none" : `1px solid ${C.divider}` }}
                >
                  <button
                    type="button"
                    onClick={() => setFaqOpen(open ? null : idx)}
                    className="w-full px-4 py-3 flex items-center justify-between gap-3 text-sm font-semibold"
                    style={{ color: C.ink, textAlign: isUr ? "right" : "left" }}
                  >
                    <span>{faq.q}</span>
                    <Icon
                      name="chevronDown"
                      size={16}
                      color="#9BB5AC"
                      style={{ transform: open ? "rotate(180deg)" : undefined, transition: "transform 0.2s" }}
                    />
                  </button>
                  {open && (
                    <p className="px-4 pb-3 text-xs leading-relaxed" style={{ color: C.muted }}>
                      {faq.a}
                    </p>
                  )}
                </div>
              );
            })}
          </Card>
        </div>

        <div>
          <SectionLabel>{L("Send feedback", "رائے بھیجیں")}</SectionLabel>
          {feedbackSent ? (
            <div
              className="p-3 rounded-xl text-sm font-semibold text-center flex items-center justify-center gap-1.5"
              style={{ background: C.mint, color: C.primary }}
            >
              <Icon name="check" size={16} color={C.primary} strokeWidth={2.6} />
              {L("Thanks — your feedback has been sent.", "شکریہ! آپ کا پیغام موصول ہو گیا ہے۔")}
            </div>
          ) : (
            <div className="space-y-2">
              <textarea
                rows={3}
                value={feedback}
                onChange={(e) => setFeedback(e.target.value)}
                placeholder={L("Type your message or issue...", "اپنا پیغام یہاں لکھیں...")}
                className="w-full p-3 rounded-xl border border-[#D5E2DD] bg-white text-sm text-[#183B34] outline-none resize-none focus:border-[#087F63]"
              />
              <PrimaryButton
                onClick={() => {
                  if (feedback.trim()) {
                    setFeedbackSent(true);
                    setFeedback("");
                  }
                }}
              >
                {L("Send", "پیغام بھیجیں")}
              </PrimaryButton>
            </div>
          )}
        </div>
        <div className="h-2" />
      </Page>
    );
  }

  // ── TERMS / PRIVACY / REFUNDS ───────────────────────────────────────────────
  if (view === "terms" || view === "privacy" || view === "refunds") {
    const doc = LEGAL[view];
    const tx = (b: { en: string; ur: string }) => (isUr ? b.ur : b.en);
    const urText: React.CSSProperties = isUr ? { fontFamily: URDU_FONT, lineHeight: 1.9 } : { lineHeight: 1.55 };
    return (
      <Page title={tx(doc.title)} subtitle={L("Zarai Mandi", "زرعی منڈی")} onBack={back} isUr={isUr}>
        {doc.sections.map((sec, i) => (
          <div key={i}>
            <SectionLabel>{`${i + 1}. ${tx(sec.title)}`}</SectionLabel>
            <Card className="px-4 py-3">
              <ul className="space-y-2.5">
                {sec.points.map((pt, k) => (
                  <li key={k} className="flex gap-2.5 text-sm" style={{ color: C.ink, ...urText }}>
                    <span aria-hidden className="mt-2 w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ background: C.bright }} />
                    <span>{tx(pt)}</span>
                  </li>
                ))}
              </ul>
            </Card>
          </div>
        ))}

        <div>
          <SectionLabel>{L("More", "مزید")}</SectionLabel>
          <Card>
            <Row
              isUr={isUr}
              icon="external"
              label={L("Read the full policy", "مکمل پالیسی پڑھیں")}
              sub={doc.url.replace("https://", "")}
              href={doc.url}
              trailing={<span />}
            />
            <Row isUr={isUr} icon="mail" label={L("Questions? Email us", "سوالات؟ ای میل کریں")} sub={<Ltr>{ZM_CONTACT.email}</Ltr>} href={`mailto:${ZM_CONTACT.email}`} trailing={<span />} />
            <Row isUr={isUr} icon="whatsapp" label={L("WhatsApp", "واٹس ایپ")} sub={<Ltr>{ZM_CONTACT.whatsappDisplay}</Ltr>} href={waLink(L("Hi, I have a question about your policies.", "السلام علیکم، پالیسی کے بارے میں سوال ہے۔"))} trailing={<span />} last />
          </Card>
        </div>
      </Page>
    );
  }

  // ── DEACTIVATE / DELETE ACCOUNT ─────────────────────────────────────────────
  if (view === "deactivate" || view === "delete") {
    const isDelete = view === "delete";
    const urText: React.CSSProperties = isUr ? { fontFamily: URDU_FONT, lineHeight: 1.9 } : { lineHeight: 1.5 };
    const points = isDelete
      ? [
          L("Your profile, favourites, saved reels and settings are erased.", "آپ کی پروفائل، پسندیدہ، محفوظ ریلز اور ترتیبات مٹا دی جائیں گی۔"),
          L("Any active subscription ends and is not refunded.", "کوئی بھی فعال سبسکرپشن ختم ہو جائے گی اور رقم واپس نہیں ہوگی۔"),
          L("Payment records are kept only as long as the law requires.", "ادائیگی کا ریکارڈ صرف قانون کے مطابق مدت تک رکھا جائے گا۔"),
          L("This can't be undone — you would need to sign up again.", "یہ واپس نہیں ہو سکتا — دوبارہ استعمال کے لیے نیا اکاؤنٹ بنانا ہوگا۔"),
        ]
      : [
          L("Your profile is hidden and alerts stop.", "آپ کی پروفائل چھپ جائے گی اور الرٹس بند ہو جائیں گے۔"),
          L("Your data and favourites are kept safe.", "آپ کا ڈیٹا اور پسندیدہ محفوظ رہیں گے۔"),
          L("A running subscription is not paused or refunded.", "جاری سبسکرپشن نہ رُکے گی نہ اس کی رقم واپس ہوگی۔"),
          L("Come back anytime: sign in with your number and everything is restored.", "کسی بھی وقت واپس آئیں: اپنے نمبر سے سائن اِن کریں، سب بحال ہو جائے گا۔"),
        ];
    const reasons = [
      L("Taking a break", "وقفہ لے رہا ہوں"),
      L("Not using it much", "زیادہ استعمال نہیں کرتا"),
      L("Too many alerts", "بہت زیادہ الرٹس"),
      L("Rates not useful", "ریٹس مفید نہیں"),
      L("Other", "کوئی اور وجہ"),
    ];
    const canGo = !isDelete || deleteAck;
    return (
      <Page
        title={isDelete ? L("Delete account", "اکاؤنٹ حذف کریں") : L("Deactivate account", "اکاؤنٹ غیر فعال کریں")}
        subtitle={profile.phone}
        onBack={back}
        isUr={isUr}
      >
        <div
          className="rounded-2xl p-4 flex gap-3"
          style={{ background: isDelete ? C.dangerBg : C.mint, border: `1px solid ${isDelete ? "#F5C2C2" : C.mintBorder}` }}
        >
          <div className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0" style={{ background: "#FFFFFF" }}>
            <Icon name={isDelete ? "trash" : "pause"} size={20} color={isDelete ? C.danger : C.primary} />
          </div>
          <div className="min-w-0">
            <p className="font-bold text-sm" style={{ color: isDelete ? C.danger : C.deep, ...urText }}>
              {isDelete ? L("This is permanent", "یہ مستقل ہے") : L("Your account is paused, not deleted", "اکاؤنٹ رُکے گا، حذف نہیں ہوگا")}
            </p>
            <p className="text-xs mt-0.5" style={{ color: C.muted, ...urText }}>
              {L("What happens:", "کیا ہوگا:")}
            </p>
          </div>
        </div>

        <Card className="px-4 py-3">
          <ul className="space-y-2.5">
            {points.map((pt) => (
              <li key={pt} className="flex gap-2.5 text-sm" style={{ color: C.ink, ...urText }}>
                <span aria-hidden className="mt-2 w-1.5 h-1.5 rounded-full flex-shrink-0" style={{ background: isDelete ? C.danger : C.bright }} />
                <span>{pt}</span>
              </li>
            ))}
          </ul>
        </Card>

        <div>
          <SectionLabel>{L("Why are you leaving? (optional)", "آپ کیوں جا رہے ہیں؟ (اختیاری)")}</SectionLabel>
          <div className="flex flex-wrap gap-2">
            {reasons.map((r) => {
              const on = leaveReason === r;
              return (
                <button
                  key={r}
                  type="button"
                  onClick={() => setLeaveReason(on ? null : r)}
                  className="tap-target px-3.5 py-2 rounded-full text-[13px] font-semibold transition active:scale-95"
                  style={{
                    background: on ? C.primary : C.card,
                    color: on ? "#fff" : C.ink,
                    border: `1px solid ${on ? C.primary : C.border}`,
                    fontFamily: isUr ? URDU_FONT : "inherit",
                  }}
                >
                  {r}
                </button>
              );
            })}
          </div>
        </div>

        {isDelete ? (
          <>
            <Card>
              <Row
                isUr={isUr}
                icon="pause"
                label={L("Just need a break?", "صرف وقفہ چاہیے؟")}
                sub={L("Deactivate instead — keep your data", "اس کے بجائے غیر فعال کریں — ڈیٹا محفوظ رہے گا")}
                onClick={() => onViewChange("deactivate")}
                last
              />
            </Card>
            <label className="flex items-start gap-3 px-1 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={deleteAck}
                onChange={(e) => setDeleteAck(e.target.checked)}
                className="mt-1 w-4 h-4 flex-shrink-0"
                style={{ accentColor: C.danger }}
              />
              <span className="text-sm" style={{ color: C.ink, ...urText }}>
                {L("I understand my account and data will be deleted and this can't be undone.", "میں سمجھتا ہوں کہ میرا اکاؤنٹ اور ڈیٹا حذف ہو جائے گا اور یہ واپس نہیں ہو سکتا۔")}
              </span>
            </label>
          </>
        ) : null}

        <button
          type="button"
          disabled={!canGo}
          onClick={() => setConfirmAction(isDelete ? "delete" : "deactivate")}
          className="tap-target w-full py-3.5 rounded-xl font-bold text-sm transition active:scale-[0.99]"
          style={{
            background: isDelete ? (canGo ? C.danger : "#F1B5B5") : C.card,
            color: isDelete ? "#fff" : C.danger,
            border: isDelete ? "none" : `1.5px solid ${C.danger}`,
            fontFamily: isUr ? URDU_FONT : "inherit",
          }}
        >
          {isDelete ? L("Delete my account", "میرا اکاؤنٹ حذف کریں") : L("Deactivate account", "اکاؤنٹ غیر فعال کریں")}
        </button>
        <p className="text-xs text-center px-2" style={{ color: C.muted, ...urText }}>
          {L("Need help instead? ", "مدد چاہیے؟ ")}
          <a href={waLink(L("Hi, I need help with my account.", "السلام علیکم، اکاؤنٹ کے بارے میں مدد چاہیے۔"))} target="_blank" rel="noopener noreferrer" style={{ color: C.primary, fontWeight: 700 }}>
            {L("Chat with us on WhatsApp", "واٹس ایپ پر بات کریں")}
          </a>
        </p>

        {confirmAction && (
          <ConfirmDialog
            isUr={isUr}
            icon={isDelete ? "trash" : "pause"}
            title={isDelete ? L("Delete your account?", "اکاؤنٹ حذف کریں؟") : L("Deactivate your account?", "اکاؤنٹ غیر فعال کریں؟")}
            body={
              isDelete
                ? L("Your account and data will be removed permanently.", "آپ کا اکاؤنٹ اور ڈیٹا مستقل طور پر ختم ہو جائے گا۔")
                : L("You'll be signed out. Sign in again anytime to reactivate.", "آپ سائن آؤٹ ہو جائیں گے۔ دوبارہ فعال کرنے کے لیے کسی بھی وقت سائن اِن کریں۔")
            }
            cancel={L("Cancel", "منسوخ کریں")}
            confirm={isDelete ? L("Delete", "حذف کریں") : L("Deactivate", "غیر فعال کریں")}
            onCancel={() => setConfirmAction(null)}
            onConfirm={() => {
              close();
              onToast(
                isDelete
                  ? L("Your account has been deleted", "آپ کا اکاؤنٹ حذف کر دیا گیا")
                  : L("Account deactivated — sign in to come back", "اکاؤنٹ غیر فعال — واپسی کے لیے سائن اِن کریں"),
              );
              onRestartOnboarding?.(isDelete ? "register" : "signin");
            }}
          />
        )}
      </Page>
    );
  }

  // ── LOG OUT ─────────────────────────────────────────────────────────────────
  return (
    <ConfirmDialog
      isUr={isUr}
      icon="logout"
      title={L("Log out?", "لاگ آؤٹ کریں؟")}
      body={L("You can sign back in anytime.", "آپ کسی بھی وقت دوبارہ سائن ان کر سکتے ہیں۔")}
      cancel={L("Cancel", "منسوخ کریں")}
      confirm={L("Log Out", "لاگ آؤٹ")}
      onCancel={back}
      onConfirm={() => {
        close();
        onRestartOnboarding?.("signin");
      }}
    />
  );
}
