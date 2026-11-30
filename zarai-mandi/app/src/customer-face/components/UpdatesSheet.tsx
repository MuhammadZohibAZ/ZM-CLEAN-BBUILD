// The Home bell's list and the drop-down notice: what the admin panel published (lib/adminFeed.ts) —
// new rates the admin approved from reps, announcements and new videos. A new rate opens that
// product's rates screen at that mandi.
import { useCallback, useEffect, useState } from "react"
import { createPortal } from "react-dom"
import { useUpdateDrops, type AppUpdate } from "../../lib/adminFeed"
import { VERTICALS } from "../shared/data/catalog"
import { toUrduDigits, URDU_FONT, useLang } from "../shared/i18n/LangProvider"
import type { Screen } from "../shared/types"

const verticalFor = (product: string) => Object.entries(VERTICALS).find(([, v]) => v.products[product])?.[0] || "Grains"

/** The rates screen a "New rate" update points to (null for announcements). */
export function screenFor(u: AppUpdate): Screen | null {
  if (u.kind !== "rate" || !u.category || !u.commodity) return null
  return {
    id: "product-rates",
    vertical: verticalFor(u.category),
    product: u.category,
    byproduct: u.commodity,
    initialMandi: u.data?.location,
    initialRateType: u.data?.rate_type,
  }
}

function useTexts() {
  const { lang, tc } = useLang()
  const ur = lang === "ur"
  const title = (u: AppUpdate) => (ur ? u.title_ur || (u.kind === "rate" && u.commodity ? `نیا ریٹ: ${tc(u.commodity)}` : u.title) : u.title)
  const body = (u: AppUpdate) => {
    if (ur && u.body_ur) return u.body_ur
    if (ur && u.kind === "rate" && u.data?.location) {
      const p = [u.data.price_min, u.data.price_max].filter((x) => x != null).map((x) => toUrduDigits(Math.round(Number(x)).toLocaleString("en-PK")))
      return `${tc(u.data.location)} · ${[...new Set(p)].join("–")} روپے`
    }
    return u.body ?? ""
  }
  const ago = (iso: string) => {
    const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000))
    const n = (x: number) => (ur ? toUrduDigits(x) : String(x))
    if (m < 1) return ur ? "ابھی" : "just now"
    if (m < 60) return ur ? `${n(m)} منٹ پہلے` : `${m} min ago`
    const h = Math.round(m / 60)
    if (h < 24) return ur ? `${n(h)} گھنٹے پہلے` : `${h} h ago`
    return new Date(iso).toLocaleDateString(ur ? "ur-PK" : "en-GB", { day: "numeric", month: "short" })
  }
  return { ur, title, body, ago, font: ur ? URDU_FONT : "'Inter', sans-serif" }
}

const Icon = ({ kind }: { kind: AppUpdate["kind"] }) => (
  <span
    aria-hidden="true"
    style={{ width: 36, height: 36, borderRadius: 12, flexShrink: 0, display: "grid", placeItems: "center", background: kind === "rate" ? "#E3F6EC" : kind === "media" ? "#EEF0FF" : "#FFF3D6" }}
  >
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={kind === "rate" ? "#087F63" : kind === "media" ? "#4F46E5" : "#B26A00"} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      {kind === "rate" ? <path d="M3 17l6-6 4 4 8-8M15 7h6v6" /> : kind === "media" ? <path d="M8 5v14l11-7z" /> : <path d="M3 11l18-8v18L3 13zM7 13v6" />}
    </svg>
  </span>
)

export function UpdatesSheet({ list, seen, onClose, onOpen }: { list: AppUpdate[]; seen: number; onClose: () => void; onOpen: (u: AppUpdate) => void }) {
  const tx = useTexts()
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={tx.ur ? "اطلاعات" : "Updates"} onClick={onClose} style={{ position: "fixed", inset: 0, zIndex: 12500, background: "rgba(3,30,24,.45)", display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
      <div
        onClick={(e) => e.stopPropagation()}
        dir={tx.ur ? "rtl" : "ltr"}
        style={{ width: "100%", maxWidth: 480, maxHeight: "80%", background: "#fff", borderRadius: "24px 24px 0 0", display: "flex", flexDirection: "column", fontFamily: tx.font, boxShadow: "0 -10px 40px rgba(0,0,0,.2)" }}
      >
        <div style={{ display: "flex", alignItems: "center", padding: "16px 18px 8px" }}>
          <h2 style={{ margin: 0, flex: 1, fontSize: tx.ur ? 19 : 17, fontWeight: 800, color: "#183B34", lineHeight: tx.ur ? 1.8 : 1.3 }}>{tx.ur ? "اطلاعات" : "Updates"}</h2>
          <button onClick={onClose} aria-label={tx.ur ? "بند کریں" : "Close"} style={{ width: 34, height: 34, borderRadius: 999, border: 0, background: "#F1F4F3", cursor: "pointer" }}>✕</button>
        </div>
        <div style={{ overflowY: "auto", padding: "0 10px 18px" }}>
          {list.length === 0 && <p style={{ color: "#52635F", padding: "8px 10px", fontSize: tx.ur ? 15 : 14 }}>{tx.ur ? "ابھی کوئی اطلاع نہیں۔ نئے ریٹ اور خبریں یہاں آئیں گی۔" : "Nothing yet. New rates and news from Zarai Mandi show up here."}</p>}
          {list.map((u) => {
            const go = screenFor(u)
            return (
              <button
                key={u.id}
                onClick={() => go && onOpen(u)}
                style={{ display: "flex", gap: 10, width: "100%", textAlign: tx.ur ? "right" : "left", padding: "10px", border: 0, borderRadius: 14, background: u.id > seen ? "#F2FAF6" : "transparent", cursor: go ? "pointer" : "default", fontFamily: tx.font }}
              >
                <Icon kind={u.kind} />
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: "block", fontWeight: 700, color: "#183B34", fontSize: tx.ur ? 15 : 14, lineHeight: tx.ur ? 1.8 : 1.35 }}>{tx.title(u)}</span>
                  {tx.body(u) && <span style={{ display: "block", color: "#52635F", fontSize: tx.ur ? 13.5 : 12.5, lineHeight: tx.ur ? 1.8 : 1.4 }}>{tx.body(u)}</span>}
                  <span style={{ display: "block", color: "#8A9A95", fontSize: 11.5, marginTop: 2 }}>{tx.ago(u.created_at)}{go ? (tx.ur ? " · دیکھنے کے لیے دبائیں" : " · tap to see") : ""}</span>
                </span>
                {u.id > seen && <span aria-label={tx.ur ? "نیا" : "new"} style={{ width: 8, height: 8, borderRadius: 999, background: "#F97316", marginTop: 6, flexShrink: 0 }} />}
              </button>
            )
          })}
        </div>
      </div>
    </div>,
    document.body,
  )
}

/** A new update while the app is open drops down from the top for a few seconds. */
export function UpdateDrop({ onOpen }: { onOpen: (u: AppUpdate) => void }) {
  const tx = useTexts()
  const [u, setU] = useState<AppUpdate | null>(null)
  useUpdateDrops(useCallback((x: AppUpdate) => setU(x), []))
  useEffect(() => {
    if (!u) return
    const t = window.setTimeout(() => setU(null), 6000)
    return () => window.clearTimeout(t)
  }, [u])
  if (!u) return null
  return createPortal(
    <button
      onClick={() => { const x = u; setU(null); if (screenFor(x)) onOpen(x) }}
      dir={tx.ur ? "rtl" : "ltr"}
      className="zm-update-drop"
      style={{ position: "fixed", top: "max(10px, env(safe-area-inset-top))", left: 10, right: 10, margin: "0 auto", maxWidth: 460, zIndex: 12800, display: "flex", gap: 10, alignItems: "center", padding: "10px 12px", border: 0, borderRadius: 18, background: "#fff", boxShadow: "0 12px 32px rgba(0,0,0,.22)", textAlign: tx.ur ? "right" : "left", fontFamily: tx.font, cursor: "pointer" }}
    >
      <style>{`@keyframes zmDrop{from{transform:translateY(-120%);opacity:0}}.zm-update-drop{animation:zmDrop .35s cubic-bezier(.2,.9,.3,1.1)}@media (prefers-reduced-motion: reduce){.zm-update-drop{animation:none}}`}</style>
      <Icon kind={u.kind} />
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: "block", fontWeight: 800, color: "#183B34", fontSize: tx.ur ? 15 : 14, lineHeight: tx.ur ? 1.8 : 1.3 }}>{tx.title(u)}</span>
        <span style={{ display: "block", color: "#52635F", fontSize: tx.ur ? 13.5 : 12.5, lineHeight: tx.ur ? 1.8 : 1.4 }}>{tx.body(u)}</span>
      </span>
    </button>,
    document.body,
  )
}

/** The admin's banner on Home (App settings → Banner). */
export function AdminBanner({ banner }: { banner?: { on: boolean; text: string; text_ur: string; tone: "info" | "warn" | "good" } }) {
  const { lang } = useLang()
  const ur = lang === "ur"
  if (!banner?.on) return null
  const text = ur ? banner.text_ur || banner.text : banner.text || banner.text_ur
  if (!text) return null
  const c = banner.tone === "warn" ? ["#FFF3D6", "#7A4A00"] : banner.tone === "good" ? ["#DDF5E7", "#0A5A3C"] : ["#E8F5EF", "#0B4A3B"]
  return (
    <div role="status" dir={ur ? "rtl" : "ltr"} style={{ margin: "10px 16px 0", padding: "10px 14px", borderRadius: 14, background: c[0], color: c[1], fontWeight: 600, fontSize: ur ? 15 : 13.5, lineHeight: ur ? 1.9 : 1.45, fontFamily: ur ? URDU_FONT : "inherit" }}>
      {text}
    </div>
  )
}
