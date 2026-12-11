// Home · "Market Updates": the three newest market updates (one per product where it can), numbered like a
// news site's trending box. One opens as the article the Updates page shows; "See all" opens the Updates page.
// Data: updates/updatesFeed.ts (the same lists and cache as the Updates page).
import { useMemo, useState } from "react";

import { URDU_FONT, useLang } from "../../../shared/i18n/LangProvider";
import type { RateItem, Screen } from "../../../shared/types";
import { speakText } from "../../../shared/voice";
import { makeFmt } from "../../product-rates/format";
import { readIn } from "../../product-rates/mandiNews";
import { NewsArticleSheet } from "../../product-rates/NewsBulletins";
import "../../product-rates/productRates.css";
import { ratesOpener, useJoinedDay } from "../../updates/UpdatesScreen";
import { feedKey, latestUpdates, marketFeedItems, useMarketUpdates } from "../../updates/updatesFeed";

const INK = "#183B34";
const BRAND = "#087F63";
const MUTED = "#5E7A70";

export function HomeMarketUpdates({ favourites, push }: { favourites: RateItem[]; push: (s: Screen) => void }) {
  const { lang, tc } = useLang();
  const f = makeFmt(lang);
  const ur = lang === "ur";
  const floor = useJoinedDay();
  const items = useMemo(() => marketFeedItems(favourites), [favourites]);
  const market = useMarketUpdates(items, floor);
  const top = useMemo(() => latestUpdates(market.list, 3), [market.list]);
  const [open, setOpen] = useState<number | null>(null);

  if (!market.loading && !top.length) return null;
  const font = ur ? URDU_FONT : "inherit";

  return (
    <section data-tour="market-updates" aria-label={f.tx("Market Updates", "غلہ منڈی اپڈیٹس")} className="px-4" style={{ direction: f.dir }}>
      <div
        style={{
          background: "rgba(255,255,255,0.92)", borderRadius: 22, border: "1px solid rgba(8,127,99,0.14)",
          boxShadow: "0 6px 20px rgba(18,65,48,0.08)", overflow: "hidden",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "14px 16px 6px" }}>
          <span aria-hidden style={{ width: 8, height: 8, borderRadius: 4, background: "#E5484D", boxShadow: "0 0 0 4px rgba(229,72,77,0.16)" }} />
          <span style={{ flex: 1, fontSize: 18, fontWeight: 800, color: INK, fontFamily: font, lineHeight: ur ? 1.7 : 1.25 }}>
            {f.tx("Market Updates", "غلہ منڈی اپڈیٹس")}
          </span>
          <button
            type="button"
            onClick={() => push({ id: "updates" })}
            className="tap-target active:scale-95 transition"
            style={{ all: "unset", cursor: "pointer", fontSize: 13, fontWeight: 750, color: BRAND, fontFamily: font, padding: "4px 2px" }}
          >
            {f.tx("See all ›", "سب دیکھیں ←")}
          </button>
        </div>

        {top.length === 0
          ? [0, 1, 2].map((n) => <Skeleton key={n} first={n === 0} />)
          : top.map((b, i) => {
              const r = readIn(b, ur);
              return (
                <button
                  key={`${feedKey(b)}|${b.mandi}|${b.date}`}
                  type="button"
                  onClick={() => setOpen(i)}
                  style={{
                    all: "unset", boxSizing: "border-box", cursor: "pointer", width: "100%", display: "flex", alignItems: "flex-start", gap: 12,
                    padding: "12px 16px", borderTop: i ? "1px solid rgba(8,127,99,0.10)" : "none",
                  }}
                >
                  <span aria-hidden style={{ width: 22, flexShrink: 0, fontSize: 26, fontWeight: 800, color: "rgba(8,127,99,0.28)", lineHeight: 1, fontFamily: "inherit", paddingTop: 2 }}>
                    {i + 1}
                  </span>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: "block", fontSize: 11, fontWeight: 800, letterSpacing: ur ? 0 : 0.5, textTransform: ur ? "none" : "uppercase", color: BRAND, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", fontFamily: font, lineHeight: ur ? 1.7 : 1.3 }}>
                      {tc(b.by_product)} · {ur ? b.mandi_ur || b.mandi : b.mandi}
                    </span>
                    <span
                      style={{
                        direction: r.ur ? "rtl" : "ltr", textAlign: r.ur ? "right" : "left", fontFamily: r.ur ? URDU_FONT : "inherit",
                        fontSize: 14.5, fontWeight: 750, color: INK, lineHeight: r.ur ? 1.8 : 1.3, marginTop: 2,
                        display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden",
                      }}
                    >
                      {r.headline}
                    </span>
                    <span style={{ display: "block", fontSize: 11.5, color: MUTED, marginTop: 3, fontFamily: font }}>{f.day(b.date)}</span>
                  </span>
                </button>
              );
            })}
      </div>

      {open !== null && top[open] && (
        <NewsArticleSheet f={f} news={top} startIndex={open} onClose={() => setOpen(null)} onListen={(t) => speakText(t)} onOpenRates={ratesOpener(market, push, () => setOpen(null))} onViewAll={() => { setOpen(null); push({ id: "updates" }); }} nameOf={tc} />
      )}
    </section>
  );
}

function Skeleton({ first }: { first: boolean }) {
  const bar = (w: string, h: number, mt = 6) => <span style={{ display: "block", width: w, height: h, borderRadius: 6, background: "#E4EFE9", marginTop: mt }} />;
  return (
    <div aria-hidden style={{ display: "flex", gap: 12, padding: "12px 16px", borderTop: first ? "none" : "1px solid rgba(8,127,99,0.10)" }}>
      <span style={{ width: 22, height: 24, borderRadius: 6, background: "#EEF5F1" }} />
      <span style={{ flex: 1 }}>
        {bar("40%", 10, 0)}
        {bar("90%", 14)}
        {bar("25%", 10)}
      </span>
    </div>
  );
}
