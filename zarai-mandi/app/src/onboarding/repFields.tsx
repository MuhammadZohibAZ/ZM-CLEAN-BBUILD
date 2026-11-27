// Representative-only sign-up fields, shown under the profile fields when the role is Representative.
// Reps are paid into a mobile wallet and the account name must match their CNIC, so sign-up also asks for:
// a WhatsApp number (only when they signed up with email / Google), the wallet, its number and title,
// and a photo of each side of the CNIC. Taken from the P4 rep app's own sign-up, which this replaces.

import { useEffect, useState } from "react";
import { isValidPhone, normalizePhone } from "./data";
import { useObLang } from "./i18n";

export const WALLETS = ["JazzCash", "Easypaisa", "NayaPay"] as const;
export type Wallet = (typeof WALLETS)[number];

export interface RepDetails {
  whatsapp: string; // +923XXXXXXXXX
  wallet: Wallet | "";
  walletNumber: string; // +923XXXXXXXXX
  accountTitle: string;
  cnicFront: File | null;
  cnicBack: File | null;
}

export const EMPTY_REP: RepDetails = { whatsapp: "", wallet: "", walletNumber: "", accountTitle: "", cnicFront: null, cnicBack: null };

/** Every rep field is filled (WhatsApp only counts when it was asked for). */
export function repComplete(d: RepDetails, askWhatsApp: boolean) {
  return (
    (!askWhatsApp || isValidPhone(d.whatsapp, "+92")) &&
    !!d.wallet &&
    isValidPhone(d.walletNumber, "+92") &&
    d.accountTitle.trim().length >= 3 &&
    !!d.cnicFront &&
    !!d.cnicBack
  );
}

/** The +92 number as the rep app stores it (+923001234567). */
export const pkNumber = (v: string) => normalizePhone(v, "+92");

function PkPhone({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <div dir="ltr" style={{ display: "flex", alignItems: "stretch", gap: 8 }}>
      <span className="profile-input ltr" style={{ width: "auto", flex: "none", fontWeight: 700, display: "flex", alignItems: "center" }}>
        +92
      </span>
      <input
        className="profile-input ltr"
        type="tel"
        inputMode="numeric"
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/[^\d ]/g, "").slice(0, 13))}
      />
    </div>
  );
}

function CnicPhoto({ side, file, onPick }: { side: "front" | "back"; file: File | null; onPick: (f: File | null) => void }) {
  const { L } = useObLang();
  const [url, setUrl] = useState("");
  useEffect(() => {
    if (!file) return setUrl("");
    const u = URL.createObjectURL(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  const label = side === "front" ? L("Front", "سامنے کا رخ") : L("Back", "پیچھے کا رخ");
  return (
    <label className={`upload-area${file ? " has-file" : ""}`} style={{ flex: 1, margin: 0, padding: 10, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 6, minHeight: 112 }}>
      <input type="file" accept="image/*" capture="environment" style={{ display: "none" }} onChange={(e) => onPick(e.target.files?.[0] ?? null)} />
      {url ? (
        <img src={url} alt="" style={{ width: "100%", height: 64, objectFit: "cover", borderRadius: 8 }} />
      ) : (
        <span aria-hidden="true" style={{ fontSize: 26, lineHeight: 1 }}>🪪</span>
      )}
      <span style={{ fontSize: 13, fontWeight: 700, color: "var(--zm-text)" }}>{label}</span>
      <span style={{ fontSize: 12, color: file ? "var(--zm-green)" : "var(--zm-muted)", fontWeight: file ? 700 : 400 }}>
        {file ? L("✓ Added · tap to retake", "✓ لگ گئی · دوبارہ لینے کے لیے ٹیپ کریں") : L("Tap to take a photo", "تصویر لینے کے لیے ٹیپ کریں")}
      </span>
    </label>
  );
}

export function RepFields({ value, onChange, askWhatsApp, name }: { value: RepDetails; onChange: (d: RepDetails) => void; askWhatsApp: boolean; name: string }) {
  const { L } = useObLang();
  const set = <K extends keyof RepDetails>(k: K, v: RepDetails[K]) => onChange({ ...value, [k]: v });
  const sub = { fontSize: 12.5, color: "var(--zm-muted)", margin: "-4px 0 10px", lineHeight: 1.5 } as const;
  const head = { fontSize: 15, fontWeight: 800, color: "var(--zm-text)", margin: "18px 0 4px" } as const;

  return (
    <>
      {askWhatsApp && (
        <div className="field">
          <div className="role-sub-label">{L("WhatsApp number *", "واٹس ایپ نمبر *")}</div>
          <p style={sub}>{L("We send your rate reminders and payment updates here.", "ریٹ کی یاد دہانی اور ادائیگی کی اطلاع اسی نمبر پر آئے گی۔")}</p>
          <PkPhone value={value.whatsapp} onChange={(v) => set("whatsapp", v)} placeholder="3XX XXXXXXX" />
        </div>
      )}

      <p style={head}>{L("Where should we pay you?", "ہم آپ کو ادائیگی کہاں کریں؟")}</p>
      <p style={sub}>{L("The account name must match your CNIC.", "اکاؤنٹ کا نام آپ کے شناختی کارڈ والا ہونا چاہیے۔")}</p>
      <div className="field">
        <div className="role-sub-label">{L("Wallet *", "والٹ *")}</div>
        <div style={{ display: "flex", gap: 8 }}>
          {WALLETS.map((w) => (
            <button
              key={w}
              type="button"
              className={`pay-method${value.wallet === w ? " selected" : ""}`}
              aria-pressed={value.wallet === w}
              onClick={() => set("wallet", w)}
              style={{ flex: 1, margin: 0, padding: "12px 6px", justifyContent: "center", fontSize: 13.5, fontWeight: 700, color: value.wallet === w ? "var(--zm-green)" : "var(--zm-text)" }}
            >
              {w}
            </button>
          ))}
        </div>
      </div>
      <div className="field">
        <div className="role-sub-label">{L("Wallet number *", "والٹ نمبر *")}</div>
        <PkPhone value={value.walletNumber} onChange={(v) => set("walletNumber", v)} placeholder="3XX XXXXXXX" />
      </div>
      <div className="field">
        <div className="role-sub-label">{L("Account title (name on the wallet) *", "اکاؤنٹ ٹائٹل (والٹ پر نام) *")}</div>
        <input className="profile-input" type="text" placeholder={L(`e.g. ${name || "Muhammad Arif"}`, `مثلاً ${name || "محمد عارف"}`)} value={value.accountTitle} onChange={(e) => set("accountTitle", e.target.value)} />
      </div>

      <p style={head}>{L("Photo of your CNIC *", "شناختی کارڈ کی تصویر *")}</p>
      <p style={sub}>{L("Needed so we can pay you. Only the Zarai Mandi team can see it.", "ادائیگی کے لیے ضروری ہے۔ اسے صرف زرعی منڈی کی ٹیم دیکھ سکتی ہے۔")}</p>
      <div style={{ display: "flex", gap: 10 }}>
        <CnicPhoto side="front" file={value.cnicFront} onPick={(f) => set("cnicFront", f)} />
        <CnicPhoto side="back" file={value.cnicBack} onPick={(f) => set("cnicBack", f)} />
      </div>
      <p style={{ ...sub, margin: "8px 0 14px" }}>{L("Good light · all four corners showing · no glare", "اچھی روشنی · چاروں کونے نظر آئیں · چمک نہ ہو")}</p>
    </>
  );
}
