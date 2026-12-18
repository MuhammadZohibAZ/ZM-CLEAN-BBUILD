// A small picture of a feature in use: a drawn piece of the app (a product circle, a rate table, a chart …)
// on a mint card, with the real product pictures where it helps. Drawn in code, so it stays sharp, loads with
// the app and needs no translation (the few words in it are numbers and crop names).
import type { CSSProperties, ReactNode } from "react";

import { getVerticalForProduct } from "../../shared/data/catalog";
import { getproductIconSrc } from "../../shared/data/icons";
import { getProductPngIcon } from "../../shared/data/productPngIcons";
import { TRIAL_DAYS } from "../../shared/productTrials";
import type { PictureKind } from "./featureCatalog";

const BRAND = "#087F63";
const DEEP = "#0B5D49";
const MINT = "#E3F3EC";
const INK = "#183B34";
const GOLD = "#F2A93B";
const LINE = "#D5E7DF";

const card: CSSProperties = { background: "#fff", borderRadius: 12, boxShadow: "0 4px 14px rgba(18,65,48,0.12)" };
const bar = (w: number | string, h = 7, bg = LINE, extra: CSSProperties = {}): ReactNode => (
  <span style={{ display: "block", width: w, height: h, borderRadius: h, background: bg, ...extra }} />
);

function Crop({ name, size, ring = true }: { name: string; size: number; ring?: boolean }) {
  // As Home's product row: the product picture, else the crop icon.
  const src = getProductPngIcon(name) ?? getproductIconSrc(name, getVerticalForProduct(name));
  return (
    <span style={{ width: size, height: size, borderRadius: "50%", background: "#F4FAF7", border: ring ? `2.5px solid ${BRAND}` : "none", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, boxShadow: "0 3px 10px rgba(8,127,99,0.18)", overflow: "hidden" }}>
      {src ? <img src={src} alt="" style={{ width: "76%", height: "76%", objectFit: "contain" }} /> : null}
    </span>
  );
}

function Svg({ children, w = 24, color = BRAND }: { children: ReactNode; w?: number; color?: string }) {
  return (
    <svg width={w} height={w} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {children}
    </svg>
  );
}

function Scene({ kind }: { kind: PictureKind }) {
  switch (kind) {
    case "products":
      return (
        <div style={{ display: "flex", gap: 14, alignItems: "center" }}>
          {["Wheat", "Maize", "Paddy"].map((p, i) => (
            <div key={p} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 5, transform: i === 1 ? "translateY(-6px) scale(1.08)" : "none" }}>
              <Crop name={p} size={58} />
              <span style={{ fontSize: 10, fontWeight: 800, color: "#fff", background: BRAND, borderRadius: 9, padding: "2px 8px" }}>{p}</span>
            </div>
          ))}
          <Hand style={{ left: "52%", top: "52%" }} />
        </div>
      );
    case "search":
      return (
        <div style={{ width: "82%" }}>
          <div style={{ ...card, display: "flex", alignItems: "center", gap: 8, padding: "8px 10px", borderRadius: 999 }}>
            <span style={{ width: 26, height: 26, borderRadius: 13, background: BRAND, display: "flex", alignItems: "center", justifyContent: "center" }}>
              <Svg w={14} color="#fff"><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></Svg>
            </span>
            <span style={{ fontSize: 13, fontWeight: 700, color: INK }}>Basmati</span>
            <span style={{ width: 1.5, height: 16, background: BRAND, animation: "zmBlink 1s steps(1) infinite" }} />
          </div>
          <div style={{ ...card, marginTop: 6, padding: "6px 10px", display: "flex", alignItems: "center", gap: 8 }}>
            <Crop name="Rice" size={26} ring={false} />
            <span style={{ fontSize: 12, fontWeight: 700, color: INK }}>1121 Basmati</span>
            <span style={{ marginInlineStart: "auto", fontSize: 11, color: BRAND, fontWeight: 800 }}>›</span>
          </div>
        </div>
      );
    case "star":
      return (
        <div style={{ ...card, width: "70%", padding: 10, display: "flex", alignItems: "center", gap: 10, position: "relative" }}>
          <Crop name="Wheat" size={38} ring={false} />
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 12, fontWeight: 800, color: INK }}>Wheat</div>
            <div style={{ fontSize: 13, fontWeight: 800, color: BRAND }}>Rs 4,850</div>
          </div>
          <span style={{ width: 34, height: 34, borderRadius: 17, background: "#FFF4DF", display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 0 0 6px rgba(242,169,59,0.18)" }}>
            <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden><path d="M12 2.8l2.8 5.8 6.3.9-4.6 4.4 1.1 6.3L12 17.2l-5.6 3 1.1-6.3L2.9 9.5l6.3-.9z" fill={GOLD} /></svg>
          </span>
        </div>
      );
    case "news":
      return (
        <div style={{ width: "80%", display: "flex", flexDirection: "column", gap: 6 }}>
          {[["WHEAT · SUKKUR", "Wheat at Rs 4,500–5,200"], ["PADDY · PASRUR", "May reach Rs 6,400"]].map(([k, h], i) => (
            <div key={k} style={{ ...card, padding: "7px 10px", opacity: i ? 0.8 : 1 }}>
              <div style={{ fontSize: 8.5, fontWeight: 800, letterSpacing: 0.6, color: BRAND }}>{k}</div>
              <div style={{ fontSize: 11.5, fontWeight: 800, color: INK, marginTop: 2 }}>{h}</div>
            </div>
          ))}
        </div>
      );
    case "voice":
      return (
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span style={{ width: 54, height: 54, borderRadius: 27, background: BRAND, display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 6px 16px rgba(8,127,99,0.35)" }}>
            <Svg w={26} color="#fff"><path d="M11 5L6 9H3v6h3l5 4z" /><path d="M15.5 8.5a5 5 0 010 7" /><path d="M18.5 5.5a9 9 0 010 13" /></Svg>
          </span>
          <div style={{ display: "flex", alignItems: "center", gap: 3 }}>
            {[10, 22, 14, 30, 18, 26, 12, 20, 8].map((h, i) => (
              <span key={i} style={{ width: 4, height: h, borderRadius: 2, background: i % 2 ? BRAND : "#5FB898", animation: `zmWave 1s ease-in-out ${i * 0.08}s infinite alternate` }} />
            ))}
          </div>
        </div>
      );
    case "cards":
      return (
        <div style={{ display: "flex", gap: 8 }}>
          {[["Wheat", "Flour", "4,850"], ["Wheat", "Bran", "3,120"], ["Wheat", "Maida", "5,400"]].map(([p, n, r], i) => (
            <div key={n} style={{ ...card, width: 74, padding: 8, transform: `rotate(${(i - 1) * 3}deg)` }}>
              <Crop name={p} size={28} ring={false} />
              <div style={{ fontSize: 10.5, fontWeight: 800, color: INK, marginTop: 4 }}>{n}</div>
              <div style={{ fontSize: 11, fontWeight: 800, color: BRAND }}>{r}</div>
              {bar("80%", 4, LINE, { marginTop: 4 })}
            </div>
          ))}
        </div>
      );
    case "filter":
      return (
        <div style={{ width: "84%" }}>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "center" }}>
            {["Mandi", "Wholesale", "Stock"].map((c, i) => (
              <span key={c} style={{ fontSize: 11.5, fontWeight: 800, padding: "5px 11px", borderRadius: 999, background: i === 0 ? BRAND : "#fff", color: i === 0 ? "#fff" : INK, border: `1px solid ${i === 0 ? BRAND : LINE}` }}>{c}</span>
            ))}
          </div>
          <div style={{ display: "flex", gap: 6, marginTop: 8, justifyContent: "center" }}>
            {[0, 1, 2].map((i) => (
              <div key={i} style={{ ...card, width: 58, padding: 7 }}>
                {bar("60%", 5)}
                {bar("85%", 7, BRAND, { marginTop: 5, opacity: 0.85 })}
              </div>
            ))}
          </div>
        </div>
      );
    case "table":
      return (
        <div style={{ ...card, width: "82%", padding: "6px 10px" }}>
          {[["Pakpattan", "4,600 – 4,890"], ["Sargodha", "4,700 – 4,950"], ["Okara", "4,550 – 4,800"]].map(([m, r], i) => (
            <div key={m} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "5px 0", borderTop: i ? `1px solid ${LINE}` : "none" }}>
              <span style={{ fontSize: 11.5, fontWeight: 800, color: INK }}>{m}</span>
              <span style={{ fontSize: 11.5, fontWeight: 800, color: BRAND }}>{r}</span>
            </div>
          ))}
        </div>
      );
    case "place":
      return (
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{ position: "relative", width: 86, height: 86, borderRadius: 16, background: "#CFE9DD", overflow: "hidden" }}>
            <svg viewBox="0 0 86 86" width="86" height="86" aria-hidden>
              <path d="M10 70 C 20 40, 40 55, 50 30 S 75 15, 80 10" stroke="#fff" strokeWidth="4" fill="none" />
              <path d="M0 50 C 25 45, 45 70, 86 60" stroke="#B5DCCB" strokeWidth="3" fill="none" />
            </svg>
            <span style={{ position: "absolute", left: 34, top: 18 }}>
              <svg width="22" height="28" viewBox="0 0 24 30" aria-hidden><path d="M12 29s10-10 10-17A10 10 0 002 12c0 7 10 17 10 17z" fill="#E5484D" /><circle cx="12" cy="12" r="4" fill="#fff" /></svg>
            </span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
            {["All Pakistan", "Punjab", "Pakpattan"].map((x, i) => (
              <span key={x} style={{ fontSize: 11, fontWeight: 800, padding: "4px 10px", borderRadius: 999, background: i === 2 ? BRAND : "#fff", color: i === 2 ? "#fff" : INK, border: `1px solid ${i === 2 ? BRAND : LINE}` }}>{x}</span>
            ))}
          </div>
        </div>
      );
    case "chart":
      return (
        <div style={{ ...card, width: "82%", padding: "8px 10px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
            <span style={{ fontSize: 13, fontWeight: 800, color: INK }}>Rs 5,028</span>
            <span style={{ fontSize: 10.5, fontWeight: 800, color: BRAND }}>▲ 6.4%</span>
          </div>
          <svg viewBox="0 0 200 56" width="100%" height="56" aria-hidden>
            <defs>
              <linearGradient id="zmFeatFill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={BRAND} stopOpacity="0.25" /><stop offset="1" stopColor={BRAND} stopOpacity="0" /></linearGradient>
            </defs>
            <path d="M0 40 L20 36 L40 42 L60 34 L80 38 L100 28 L120 31 L140 20 L160 24 L180 12 L200 8 L200 56 L0 56Z" fill="url(#zmFeatFill)" />
            <path d="M0 40 L20 36 L40 42 L60 34 L80 38 L100 28 L120 31 L140 20 L160 24 L180 12 L200 8" stroke={BRAND} strokeWidth="2.5" fill="none" strokeLinejoin="round" />
            <circle cx="200" cy="8" r="4" fill={BRAND} />
          </svg>
        </div>
      );
    case "forecast":
      return (
        <div style={{ ...card, width: "82%", padding: "8px 10px" }}>
          {[["Now", "4,600–4,890", 18, 42, "#B9C9C2"], ["Next week", "4,850–5,140", 40, 40, BRAND]].map(([l, r, x, w, c]) => (
            <div key={l as string} style={{ marginTop: 4 }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10.5, fontWeight: 800, color: l === "Now" ? INK : BRAND }}>
                <span>{l}</span>
                <span>{r}</span>
              </div>
              <div style={{ position: "relative", height: 7, borderRadius: 4, background: "#EEF3F1", marginTop: 3 }}>
                <span style={{ position: "absolute", left: `${x}%`, width: `${w}%`, top: 0, bottom: 0, borderRadius: 4, background: c as string }} />
              </div>
            </div>
          ))}
          <div style={{ marginTop: 6, fontSize: 10.5, fontWeight: 800, color: BRAND, background: MINT, borderRadius: 8, padding: "3px 7px", display: "inline-block" }}>▲ Rs 250 higher</div>
        </div>
      );
    case "listen":
      return (
        <div style={{ ...card, width: "80%", padding: "9px 11px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: 8.5, fontWeight: 800, color: BRAND, letterSpacing: 0.6 }}>MAIZE · CHISHTIAN</div>
              <div style={{ fontSize: 11.5, fontWeight: 800, color: INK, marginTop: 2 }}>Maize at Rs 2,450–2,600</div>
            </div>
            <span style={{ width: 34, height: 34, borderRadius: 17, background: BRAND, display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 0 0 6px rgba(8,127,99,0.14)", flexShrink: 0 }}>
              <Svg w={17} color="#fff"><path d="M11 5L6 9H3v6h3l5 4z" /><path d="M15.5 8.5a5 5 0 010 7" /></Svg>
            </span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 3, marginTop: 7 }}>
            {[6, 12, 8, 16, 10, 14, 7, 11, 5, 9, 13, 6].map((h, i) => (
              <span key={i} style={{ width: 3, height: h, borderRadius: 2, background: "#5FB898", animation: `zmWave 1s ease-in-out ${i * 0.07}s infinite alternate` }} />
            ))}
            <span style={{ marginInlineStart: "auto", fontSize: 10.5, fontWeight: 800, color: "#fff", background: BRAND, borderRadius: 999, padding: "3px 9px" }}>See rates ›</span>
          </div>
        </div>
      );
    case "period":
      return (
        <div style={{ ...card, width: "84%", padding: "9px 10px" }}>
          <div style={{ display: "flex", gap: 4, justifyContent: "space-between" }}>
            {["1D", "1W", "1M", "6M", "1Y"].map((x) => (
              <span key={x} style={{ fontSize: 11, fontWeight: 800, padding: "4px 8px", borderRadius: 999, background: x === "1M" ? INK : "transparent", color: x === "1M" ? "#fff" : "#5E7A70" }}>{x}</span>
            ))}
            <span style={{ width: 24, height: 24, borderRadius: 8, background: MINT, display: "flex", alignItems: "center", justifyContent: "center" }}>
              <Svg w={13}><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></Svg>
            </span>
          </div>
          <svg viewBox="0 0 200 40" width="100%" height="40" aria-hidden style={{ marginTop: 6 }}>
            <path d="M0 30 L25 26 L50 31 L75 22 L100 25 L125 15 L150 19 L175 10 L200 12" stroke={BRAND} strokeWidth="2.5" fill="none" strokeLinejoin="round" />
          </svg>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9.5, fontWeight: 700, color: "#5E7A70" }}>
            <span>14 Nov</span>
            <span>14 Dec</span>
          </div>
        </div>
      );
    case "arrivals":
      return (
        <div style={{ ...card, width: "82%", padding: "8px 10px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
            <span style={{ fontSize: 10.5, fontWeight: 800, color: "#5E7A70" }}>Arrivals</span>
            <span style={{ fontSize: 13, fontWeight: 800, color: INK }}>23,480 bags</span>
          </div>
          <div style={{ display: "flex", alignItems: "flex-end", gap: 5, height: 54, marginTop: 6 }}>
            {[22, 30, 18, 36, 28, 44, 34, 40, 26, 50].map((h, i) => (
              <span key={i} style={{ flex: 1, height: h, borderRadius: "3px 3px 0 0", background: i === 9 ? BRAND : "#BFE0D2" }} />
            ))}
          </div>
        </div>
      );
    case "candles":
      return (
        <div style={{ ...card, width: "82%", padding: "8px 10px" }}>
          <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", height: 74 }}>
            {[[18, 34, 22, 30, 1], [26, 44, 28, 40, 1], [30, 46, 34, 38, 0], [22, 40, 26, 36, 0], [28, 52, 32, 48, 1], [36, 60, 40, 56, 1], [40, 62, 44, 50, 0], [38, 66, 42, 62, 1]].map(([lo, hi, o, c, up], i) => {
              const color = up ? "#2FAE68" : "#E5484D";
              const top = Math.max(o, c);
              const bot = Math.min(o, c);
              return (
                <span key={i} style={{ position: "relative", width: 12, height: 74 }}>
                  <span style={{ position: "absolute", left: 5.5, width: 1.5, bottom: lo, height: hi - lo, background: color }} />
                  <span style={{ position: "absolute", left: 1, width: 10, bottom: bot, height: Math.max(3, top - bot), borderRadius: 2, background: color }} />
                </span>
              );
            })}
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 9.5, fontWeight: 800, marginTop: 4 }}>
            <span style={{ color: "#E5484D" }}>Low 4,822</span>
            <span style={{ color: "#2FAE68" }}>High 4,985</span>
          </div>
        </div>
      );
    case "best":
      return (
        <div style={{ ...card, width: "82%", padding: "8px 10px" }}>
          <div style={{ fontSize: 9, fontWeight: 800, color: BRAND, letterSpacing: 0.6 }}>BEST TO SELL TODAY</div>
          {[["Hasilpur", "5,670", "+4%"], ["Haroonabad", "5,650", "+3%"], ["Minchinabad", "5,640", "+3%"]].map(([m, r, d], i) => (
            <div key={m} style={{ display: "flex", alignItems: "center", gap: 7, padding: "5px 0", borderTop: i ? `1px solid ${LINE}` : "none" }}>
              <span style={{ width: 18, height: 18, borderRadius: 9, background: i === 0 ? GOLD : MINT, color: i === 0 ? "#fff" : BRAND, fontSize: 10, fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center" }}>{i + 1}</span>
              <span style={{ fontSize: 11.5, fontWeight: 800, color: INK, flex: 1 }}>{m}</span>
              <span style={{ fontSize: 11.5, fontWeight: 800, color: INK }}>{r}</span>
              <span style={{ fontSize: 10, fontWeight: 800, color: "#2FAE68" }}>{d}</span>
            </div>
          ))}
        </div>
      );
    case "video":
      return (
        <div style={{ width: 92, height: 120, borderRadius: 14, background: "linear-gradient(160deg, #2E6B4F, #0B3B2C)", position: "relative", boxShadow: "0 8px 20px rgba(11,59,44,0.35)", display: "flex", alignItems: "center", justifyContent: "center" }}>
          <span style={{ width: 36, height: 36, borderRadius: 18, background: "rgba(255,255,255,0.92)", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden><path d="M7 4l13 8-13 8z" fill={DEEP} /></svg>
          </span>
          <span style={{ position: "absolute", bottom: 10, left: 10, right: 10 }}>{bar("80%", 5, "rgba(255,255,255,0.7)")}{bar("55%", 5, "rgba(255,255,255,0.45)", { marginTop: 4 })}</span>
          <span style={{ position: "absolute", right: -18, top: 40, fontSize: 16, color: DEEP }}>↑</span>
        </div>
      );
    case "mini":
      return (
        <div style={{ ...card, width: 150, height: 104, position: "relative", padding: 10 }}>
          {bar("60%", 7)}
          {bar("85%", 7, LINE, { marginTop: 6 })}
          {bar("70%", 7, LINE, { marginTop: 6 })}
          <span style={{ position: "absolute", right: 8, bottom: 8, width: 62, height: 40, borderRadius: 8, background: "linear-gradient(160deg, #2E6B4F, #0B3B2C)", display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 4px 12px rgba(11,59,44,0.35)" }}>
            <svg width="12" height="12" viewBox="0 0 24 24" aria-hidden><path d="M7 4l13 8-13 8z" fill="#fff" /></svg>
          </span>
        </div>
      );
    case "pay":
      return (
        <div style={{ display: "flex", gap: 8 }}>
          {[["JazzCash", "#E4202E"], ["Easypaisa", "#3BB54A"], ["Card", DEEP]].map(([n, c]) => (
            <div key={n} style={{ ...card, width: 70, padding: "10px 6px", display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
              <span style={{ width: 30, height: 30, borderRadius: 10, background: c, display: "flex", alignItems: "center", justifyContent: "center" }}>
                <Svg w={16} color="#fff"><rect x="3" y="6" width="18" height="12" rx="2" /><path d="M3 10h18" /></Svg>
              </span>
              <span style={{ fontSize: 10, fontWeight: 800, color: INK }}>{n}</span>
            </div>
          ))}
        </div>
      );
    case "call":
      return (
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <span style={{ width: 60, height: 60, borderRadius: 30, background: BRAND, display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 0 0 10px rgba(8,127,99,0.12), 0 8px 20px rgba(8,127,99,0.35)", animation: "zmTap 1.6s ease-in-out infinite" }}>
            <Svg w={28} color="#fff"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z" /></Svg>
          </span>
          <div style={{ ...card, padding: "8px 12px" }}>
            <div style={{ fontSize: 10, fontWeight: 800, color: BRAND, letterSpacing: 0.6 }}>ZARAI MANDI</div>
            <div style={{ fontSize: 14, fontWeight: 800, color: INK }}>0304-8107777</div>
          </div>
        </div>
      );
    case "trial":
      return (
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <Crop name="Maize" size={64} />
          <div style={{ ...card, padding: "8px 12px" }}>
            <div style={{ fontSize: 10, fontWeight: 800, color: GOLD, letterSpacing: 0.6 }}>FREE TRIAL</div>
            <div style={{ fontSize: 14, fontWeight: 800, color: INK }}>{TRIAL_DAYS} days</div>
            {bar(70, 6, MINT, { marginTop: 5 })}
          </div>
        </div>
      );
  }
}

/** A tap, drawn on the products picture. */
function Hand({ style }: { style: CSSProperties }) {
  return (
    <span aria-hidden style={{ position: "absolute", width: 26, height: 26, borderRadius: 13, background: "rgba(255,255,255,0.65)", border: `2px solid ${BRAND}`, animation: "zmTap 1.6s ease-in-out infinite", ...style }} />
  );
}

/** The picture for a feature: a mint card `height` px tall, full width. */
export function FeaturePicture({ kind, height = 150, radius = 18 }: { kind: PictureKind; height?: number; radius?: number }) {
  return (
    <div
      aria-hidden
      style={{
        position: "relative", height, borderRadius: radius, overflow: "hidden", direction: "ltr",
        background: `radial-gradient(circle at 20% 15%, #F4FBF7 0%, ${MINT} 55%, #D3ECE0 100%)`,
        display: "flex", alignItems: "center", justifyContent: "center",
        fontFamily: "'Inter', system-ui, sans-serif",
      }}
    >
      <span style={{ position: "absolute", width: 160, height: 160, borderRadius: "50%", background: "rgba(255,255,255,0.35)", right: -50, top: -60 }} />
      <span style={{ position: "absolute", width: 90, height: 90, borderRadius: "50%", background: "rgba(8,127,99,0.06)", left: -20, bottom: -30 }} />
      <div style={{ position: "relative", width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <Scene kind={kind} />
      </div>
    </div>
  );
}
