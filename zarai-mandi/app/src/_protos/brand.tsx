// Brand-guidelines board shown beside each prototype row in Figma (dev-only, rendered by ?proto=pN&screen=brand).
// One layout for every prototype; each passes its own tokens and live component samples.
import type { CSSProperties, ReactNode } from "react";
import { Ic, Img, PHOTO } from "./kit";

export type BrandSpec = {
  name: string;
  tagline: string;
  principles: [string, string][];
  colors: { name: string; hex: string; role: string }[];
  type: { label: string; family: string; size: number; weight: number; sample: string }[];
  radii: [string, number][];
  shadows: [string, string][];
  spacing: number[];
  ink: string;
  muted: string;
  accent: string;
  panel: string;
  line: string;
  components: ReactNode;
  nav: ReactNode;
  /** real brand logos (optional; boards without them show the placeholder mark) */
  logo?: string;
  mark?: string;
};

const H = "'Montserrat', sans-serif";
const ICONS = Object.entries(Ic);
const COMMODITIES = ["wheat", "rice", "maize", "chillies", "cotton", "sugarcane", "fruits", "vegetables", "paddy", "dairy"];

// the three typefaces every prototype uses (all free on Google Fonts, Open Font License)
const FONTS = [
  { family: "Montserrat", css: "'Montserrat', sans-serif", role: "Primary · headings, screen titles, big numbers and button labels", weights: [[600, "SemiBold"], [700, "Bold"], [800, "ExtraBold"]], sample: "Pakpattan Mandi · Rs 200", rtl: false },
  { family: "Inter", css: "Inter, sans-serif", role: "Secondary · body text, list rows, labels, captions and inputs", weights: [[400, "Regular"], [500, "Medium"], [600, "SemiBold"], [700, "Bold"], [800, "ExtraBold"]], sample: "Send 1 more commodity to earn Rs 50 today", rtl: false },
  { family: "Noto Sans Arabic", css: "'Noto Sans Arabic', sans-serif", role: "Every Urdu string (right-to-left), with 1.6+ line height", weights: [[400, "Regular"], [600, "SemiBold"], [700, "Bold"]], sample: "آج کے ریٹ · زرعی منڈی", rtl: true },
] as const;

export function BrandSheet({ s }: { s: BrandSpec }) {
  const panel: CSSProperties = { background: s.panel, border: `1px solid ${s.line}`, borderRadius: 24, padding: 28 };
  const h3: CSSProperties = { font: `700 13px ${H}`, letterSpacing: 1.6, textTransform: "uppercase", color: s.muted, margin: "0 0 18px" };
  const small: CSSProperties = { fontSize: 12.5, color: s.muted, margin: 0 };
  return (
    <div style={{ width: 1280, background: "#FFFFFF", padding: 56, boxSizing: "border-box", fontFamily: "Inter, sans-serif", color: s.ink }}>
      {/* header */}
      {s.logo ? (
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          <img src={s.logo} alt="Zarai Mandi" data-hires style={{ height: 60, width: "auto" }} />
          <span style={{ ...small, fontSize: 14, borderLeft: `1px solid ${s.line}`, paddingLeft: 18 }}>Rep app · Brand guidelines & assets</span>
        </div>
      ) : (
      <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
        <span style={{ width: 52, height: 52, borderRadius: 16, background: s.accent, color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", font: `800 19px ${H}` }}>ZM</span>
        <span>
          <span style={{ display: "block", font: `800 20px ${H}` }}>Zarai Mandi · Rep app</span>
          <span style={{ display: "block", ...small, fontSize: 14 }}>Brand guidelines & assets</span>
        </span>
      </div>
      )}
      <p style={{ font: `800 56px/1.1 ${H}`, margin: "34px 0 0", letterSpacing: -1 }}>{s.name}</p>
      <p style={{ fontSize: 19, lineHeight: 1.5, color: s.muted, margin: "12px 0 0", maxWidth: 820 }}>{s.tagline}</p>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 16, marginTop: 30 }}>
        {s.principles.map(([t, d], i) => (
          <div key={t} style={panel}>
            <span style={{ font: `800 15px ${H}`, color: s.accent }}>0{i + 1}</span>
            <p style={{ font: `700 18px ${H}`, margin: "8px 0 6px" }}>{t}</p>
            <p style={{ ...small, fontSize: 14, lineHeight: 1.55 }}>{d}</p>
          </div>
        ))}
      </div>

      {/* fonts */}
      <div style={{ ...panel, marginTop: 16 }}>
        <p style={h3}>Fonts</p>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 16 }}>
          {FONTS.map((f) => (
            <div key={f.family} style={{ background: "#FFFFFF", border: `1px solid ${s.line}`, borderRadius: 18, padding: 22 }}>
              <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between" }}>
                <span style={{ fontFamily: f.css, fontSize: 76, fontWeight: 700, lineHeight: 1, color: s.ink }}>{f.rtl ? "اب" : "Aa"}</span>
                <span style={{ fontSize: 11.5, fontWeight: 700, color: s.accent, background: "rgba(8,127,99,0.08)", padding: "4px 8px", borderRadius: 8 }}>Google Fonts · OFL</span>
              </div>
              <p style={{ font: `800 22px ${H}`, margin: "16px 0 0", color: s.ink }}>{f.family}</p>
              <p style={{ ...small, fontSize: 13.5, lineHeight: 1.5, marginTop: 4 }}>{f.role}</p>
              <div style={{ marginTop: 14, borderTop: `1px solid ${s.line}` }}>
                {f.weights.map(([w, n]) => (
                  <div key={w} style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", padding: "7px 0", borderBottom: `1px solid ${s.line}` }}>
                    <span style={{ fontFamily: f.css, fontWeight: w, fontSize: 17, color: s.ink, direction: f.rtl ? "rtl" : "ltr" }}>{f.rtl ? "زرعی منڈی" : n}</span>
                    <span style={{ ...small, fontSize: 12, fontFamily: "monospace" }}>{n} · {w}</span>
                  </div>
                ))}
              </div>
              <p style={{ fontFamily: f.css, fontSize: 14, fontWeight: 500, lineHeight: f.rtl ? 1.8 : 1.5, color: s.muted, margin: "12px 0 0", direction: f.rtl ? "rtl" : "ltr", textAlign: f.rtl ? "right" : "left" }}>
                {f.rtl ? "ا ب پ ت ٹ ث ج چ ح خ د ڈ ذ ر ڑ ز ژ س ش ۰۱۲۳۴۵۶۷۸۹" : <>ABCDEFGHIJKLMNOPQRSTUVWXYZ<br />abcdefghijklmnopqrstuvwxyz<br />0123456789 Rs – · %</>}
              </p>
              <p style={{ fontFamily: f.css, fontSize: 17, fontWeight: 600, color: s.ink, margin: "12px 0 0", direction: f.rtl ? "rtl" : "ltr", textAlign: f.rtl ? "right" : "left" }}>{f.sample}</p>
            </div>
          ))}
        </div>
        <p style={{ ...small, marginTop: 14 }}>Montserrat is the primary typeface and Inter the secondary; Poppins is not used. Rates use Inter tabular figures. Urdu screens switch every text style to Noto Sans Arabic and keep the same sizes, raising line height to at least 1.6.</p>
      </div>

      {/* colour + type */}
      <div style={{ display: "grid", gridTemplateColumns: "1.15fr 1fr", gap: 16, marginTop: 16 }}>
        <div style={panel}>
          <p style={h3}>Colour</p>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 12 }}>
            {s.colors.map((c) => (
              <div key={c.name}>
                <div style={{ height: 76, borderRadius: 14, background: c.hex, border: `1px solid ${s.line}` }} />
                <p style={{ fontSize: 13.5, fontWeight: 700, margin: "8px 0 0" }}>{c.name}</p>
                <p style={{ ...small, fontFamily: "monospace", fontSize: 12 }}>{c.hex.toUpperCase()}</p>
                <p style={{ ...small, fontSize: 12 }}>{c.role}</p>
              </div>
            ))}
          </div>
        </div>
        <div style={panel}>
          <p style={h3}>Typography</p>
          {s.type.map((t) => (
            <div key={t.label} style={{ display: "flex", alignItems: "baseline", gap: 14, padding: "10px 0", borderBottom: `1px solid ${s.line}` }}>
              <span style={{ width: 92, flex: "none", ...small, fontSize: 12 }}>{t.label}<br />{t.size}/{t.weight}</span>
              <span style={{ fontFamily: t.family, fontSize: t.size, fontWeight: t.weight, lineHeight: 1.2, whiteSpace: "nowrap" }}>{t.sample}</span>
            </div>
          ))}
          <p style={{ ...small, marginTop: 14 }}>Primary: Montserrat · Secondary: Inter · Urdu: Noto Sans Arabic</p>
        </div>
      </div>

      {/* components */}
      <div style={{ ...panel, marginTop: 16 }}>
        <p style={h3}>Components</p>
        {s.components}
        <p style={{ ...h3, margin: "28px 0 14px" }}>Navigation</p>
        <div style={{ width: 400 }}>{s.nav}</div>
      </div>

      {/* tokens, icons, imagery */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 16, marginTop: 16 }}>
        <div style={panel}>
          <p style={h3}>Radius</p>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            {s.radii.map(([n, r]) => (
              <div key={n} style={{ textAlign: "center" }}>
                <div style={{ width: 62, height: 62, borderRadius: r, border: `2px solid ${s.accent}`, background: "rgba(8,127,99,0.06)" }} />
                <p style={{ ...small, fontSize: 12, marginTop: 6 }}>{n} · {r === 999 ? "full" : r}</p>
              </div>
            ))}
          </div>
          <p style={{ ...h3, margin: "24px 0 12px" }}>Spacing</p>
          <div style={{ display: "flex", alignItems: "flex-end", gap: 10 }}>
            {s.spacing.map((n) => (
              <div key={n} style={{ textAlign: "center" }}>
                <div style={{ width: n, height: n, background: s.accent, borderRadius: 3, opacity: 0.85 }} />
                <p style={{ ...small, fontSize: 11.5, marginTop: 4 }}>{n}</p>
              </div>
            ))}
          </div>
          <p style={{ ...h3, margin: "24px 0 12px" }}>Elevation</p>
          <div style={{ display: "flex", gap: 14 }}>
            {s.shadows.map(([n, css]) => (
              <div key={n} style={{ flex: 1, height: 64, borderRadius: 16, background: "#fff", boxShadow: css, border: css === "none" ? `1px solid ${s.line}` : 0, display: "flex", alignItems: "flex-end", padding: 8, fontSize: 12, color: s.muted }}>{n}</div>
            ))}
          </div>
        </div>
        <div style={panel}>
          <p style={h3}>Icons · 24 grid, 1.9 stroke</p>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(6, 1fr)", gap: 10 }}>
            {ICONS.map(([n, I]) => (
              <div key={n} style={{ textAlign: "center" }}>
                <span style={{ width: 44, height: 44, margin: "0 auto", borderRadius: 12, background: "rgba(8,127,99,0.07)", color: s.accent, display: "flex", alignItems: "center", justifyContent: "center" }}><I size={21} /></span>
                <p style={{ ...small, fontSize: 11, marginTop: 4 }}>{n}</p>
              </div>
            ))}
          </div>
        </div>
        <div style={panel}>
          <p style={h3}>Imagery</p>
          <div style={{ height: 150, borderRadius: 16, background: `url(${PHOTO}) center 60% / cover`, border: `1px solid ${s.line}` }} />
          <p style={{ ...small, marginTop: 8 }}>Punjab skyline watercolour · one per province (Punjab, Sindh, KPK, Balochistan)</p>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 8, marginTop: 16 }}>
            {COMMODITIES.map((c) => (
              <span key={c} style={{ height: 58, borderRadius: 14, background: "rgba(8,127,99,0.06)", display: "flex", alignItems: "center", justifyContent: "center" }}><Img slug={c} size={42} /></span>
            ))}
          </div>
          <p style={{ ...small, marginTop: 8 }}>Commodity cut-outs on a soft tint tile; never cropped</p>
          <p style={{ ...h3, margin: "22px 0 10px" }}>Logo</p>
          {s.logo && s.mark ? (
            <div style={{ display: "flex", gap: 10, alignItems: "stretch" }}>
              <div style={{ flex: 1.6, height: 92, borderRadius: 14, background: "#FFFFFF", border: `1px solid ${s.line}`, display: "flex", alignItems: "center", justifyContent: "center" }}><img src={s.logo} alt="" data-hires style={{ height: 56, width: "auto" }} /></div>
              <div style={{ flex: 1, height: 92, borderRadius: 14, background: "#FFFFFF", border: `1px solid ${s.line}`, display: "flex", alignItems: "center", justifyContent: "center" }}><img src={s.mark} alt="" data-hires style={{ height: 76, width: "auto" }} /></div>
            </div>
          ) : (
          <div style={{ display: "flex", gap: 10 }}>
            {[["#FFFFFF", s.ink, s.accent], [s.accent, "#FFFFFF", "#FFFFFF"]].map(([bg, fg, mark], i) => (
              <div key={i} style={{ flex: 1, height: 64, borderRadius: 14, background: bg, border: `1px solid ${s.line}`, display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
                <span style={{ width: 30, height: 30, borderRadius: 9, background: mark, color: i ? s.accent : "#fff", display: "flex", alignItems: "center", justifyContent: "center", font: `800 11px ${H}` }}>ZM</span>
                <span style={{ font: `800 14px ${H}`, color: fg }}>Zarai Mandi</span>
              </div>
            ))}
          </div>
          )}
        </div>
      </div>
    </div>
  );
}

// shared type scale (all three prototypes use Montserrat + Inter)
export const TYPE = (display: number) => [
  { label: "Display", family: H, size: display, weight: 800, sample: "Rs 200" },
  { label: "Title", family: H, size: 28, weight: 800, sample: "Rate forms" },
  { label: "Heading", family: H, size: 18, weight: 700, sample: "Today's rates" },
  { label: "Body", family: "Inter", size: 15, weight: 600, sample: "Wheat · 8 items" },
  { label: "Caption", family: "Inter", size: 13, weight: 400, sample: "Last 4000 – 4080" },
  { label: "Overline", family: "Inter", size: 11.5, weight: 800, sample: "TODAY'S CHECKLIST" },
];

// ── Prototype 1 · current app ────────────────────────────────────────────────
const P1 = { ink: "#183B34", muted: "#52635F", brand: "#087F63", line: "#D5E2DD" };
export function P1Brand() {
  const btn: CSSProperties = { height: 48, padding: "0 22px", borderRadius: 14, border: 0, background: "linear-gradient(180deg, #0A8C6D 0%, #087F63 100%)", color: "#fff", font: `700 15px ${H}`, boxShadow: "0 1px 2px rgba(4,54,44,0.18), 0 4px 12px -6px rgba(8,127,99,0.45)" };
  return (
    <BrandSheet s={{
      name: "Prototype 1 · Current app",
      tagline: "The live rep app: a deep emerald banner that anchors each tab, a mandi rate board, white hairline cards and one solid green action per page.",
      principles: [["Rates first", "The rate board is the page — commodity, last, today — with the next Enter pulsing."], ["Earnings in view", "Attendance bars and money stay pinned in the banner while the page scrolls."], ["One action per page", "A single solid green button; everything else is a light outline."]],
      colors: [
        { name: "Emerald", hex: "#087F63", role: "Primary actions" }, { name: "Deep", hex: "#03261F", role: "Banner start" }, { name: "Banner", hex: "#064D40", role: "Banner middle" }, { name: "Mint", hex: "#7CF0C5", role: "Highlights on dark" },
        { name: "Ink", hex: "#183B34", role: "Text" }, { name: "Muted", hex: "#52635F", role: "Secondary text" }, { name: "Ground", hex: "#F1F7F4", role: "Page" }, { name: "Border", hex: "#D5E2DD", role: "Card hairline" },
      ],
      type: TYPE(36), radii: [["Chip", 8], ["Button", 14], ["Card", 20], ["Banner", 28], ["Pill", 999]],
      shadows: [["Card", "0 1px 2px rgba(24,59,52,0.05)"], ["Banner", "0 10px 26px -14px rgba(4,54,44,0.55)"]], spacing: [4, 8, 12, 16, 20, 24],
      ink: P1.ink, muted: P1.muted, accent: P1.brand, panel: "#F7FAF8", line: P1.line,
      components: (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 16, alignItems: "center" }}>
          <button type="button" style={btn}>Submit rates</button>
          <button type="button" style={{ ...btn, background: "transparent", color: P1.brand, border: "1px solid rgba(8,127,99,0.35)", boxShadow: "none" }}>Rates for another commodity</button>
          <span style={{ height: 32, padding: "0 12px", borderRadius: 8, display: "inline-flex", alignItems: "center", background: "#E4F2EC", color: P1.brand, fontWeight: 800, fontSize: 12.5 }}>Enter →</span>
          <div style={{ width: 360, borderRadius: 20, background: "#fff", border: `1px solid ${P1.line}`, display: "flex", alignItems: "center", gap: 12, padding: "12px 14px" }}>
            <Img slug="rice" size={40} /><span style={{ flex: 1 }}><b style={{ display: "block", fontSize: 15 }}>Rice</b><span style={{ fontSize: 12.5, color: P1.muted }}>80 items</span></span><span style={{ fontSize: 14, fontWeight: 600 }}>9300 – 9500</span>
          </div>
          <div style={{ width: 380, height: 120, borderRadius: "0 0 28px 28px", background: "linear-gradient(160deg, #04362C 0%, #064D40 60%, #087F63 100%)", padding: 16, color: "#fff", boxSizing: "border-box" }}>
            <p style={{ font: `800 22px ${H}`, margin: 0 }}>Pakpattan Mandi</p>
            <div style={{ display: "flex", gap: 6, marginTop: 14, width: 200 }}>{[1, 1, 0].map((on, i) => <span key={i} style={{ flex: 1, height: 6, borderRadius: 6, background: on ? "#7CF0C5" : "rgba(255,255,255,0.18)" }} />)}</div>
          </div>
        </div>
      ),
      nav: (
        <div style={{ height: 64, borderRadius: 999, background: "#fff", border: `1px solid ${P1.line}`, boxShadow: "0 8px 24px -14px rgba(4,54,44,0.4)", display: "flex", alignItems: "center", justifyContent: "space-around", color: P1.muted, fontSize: 12, fontWeight: 600 }}>
          {([["Today", Ic.home], ["Forms", Ic.grid], ["Earnings", Ic.wallet], ["Profile", Ic.user]] as const).map(([n, I], i) => <span key={n} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 3, color: i === 0 ? P1.brand : P1.muted }}><I size={21} />{n}</span>)}
        </div>
      ),
    }} />
  );
}
