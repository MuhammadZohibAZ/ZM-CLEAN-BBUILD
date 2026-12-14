import { useEffect } from "react";
import { createPortal } from "react-dom";

import { ZM_CONTACT } from "../account/AccountCenter";
import { URDU_FONT, useLang } from "../shared/i18n/LangProvider";

/** Home's call button: the Zarai Mandi team's three numbers (ZM_CONTACT.phones); tap one to call it. */
export function CallSheet({ onClose }: { onClose: () => void }) {
  const { lang } = useLang();
  const ur = lang === "ur";
  const font = ur ? URDU_FONT : "'Inter', 'Poppins', sans-serif";
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return createPortal(
    <div className="zm-sheet-overlay" style={{ zIndex: 12000 }} onClick={onClose}>
      <div
        className="zm-sheet-high"
        role="dialog"
        aria-modal="true"
        aria-label={ur ? "زرعی منڈی ٹیم کو کال کریں" : "Call the Zarai Mandi team"}
        dir={ur ? "rtl" : "ltr"}
        onClick={(e) => e.stopPropagation()}
        style={{ fontFamily: font, paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 18px)" }}
      >
        <div className="px-5 pt-4 pb-2">
          <div className="zm-drag-handle" />
          <p style={{ margin: 0, fontWeight: 800, fontSize: ur ? 19 : 18, color: "#183B34", lineHeight: ur ? 1.8 : 1.3 }}>
            {ur ? "زرعی منڈی ٹیم کو کال کریں" : "Call the Zarai Mandi team"}
          </p>
          <p style={{ margin: "2px 0 0", fontSize: ur ? 14 : 13, color: "#52635F", lineHeight: ur ? 1.9 : 1.45 }}>
            {ur ? "کسی بھی نمبر پر دبائیں اور کال کریں۔" : "Tap any number to call."}
          </p>
        </div>
        <div className="px-4 pt-2 flex flex-col gap-2">
          {ZM_CONTACT.phones.map((ph) => (
            <a
              key={ph.tel}
              href={`tel:${ph.tel}`}
              onClick={() => window.setTimeout(onClose, 300)}
              className="tap-target flex items-center gap-3 rounded-2xl px-4 py-3 transition active:scale-[0.99]"
              style={{ background: "#F1F7F4", border: "1.5px solid #D5E2DD", textDecoration: "none" }}
            >
              <span style={{ width: 40, height: 40, borderRadius: 20, background: "#087F63", display: "grid", placeItems: "center", flexShrink: 0 }}>
                <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z" />
                </svg>
              </span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: "block", fontSize: ur ? 13.5 : 12, fontWeight: 700, color: "#52635F", lineHeight: ur ? 1.8 : 1.3 }}>{ur ? ph.labelUr : ph.label}</span>
                <span dir="ltr" style={{ display: "block", fontSize: 17, fontWeight: 800, color: "#183B34", fontFamily: "'Inter', sans-serif", letterSpacing: 0.3, textAlign: ur ? "right" : "left" }}>
                  {ph.display}
                </span>
              </span>
              <span style={{ fontSize: ur ? 14 : 13, fontWeight: 800, color: "#087F63", whiteSpace: "nowrap" }}>{ur ? "کال" : "Call"}</span>
            </a>
          ))}
        </div>
      </div>
    </div>,
    document.body,
  );
}
