// Home · "Market Updates" (under Favorites): the three newest market updates (one per product where it can),
// each as the Updates page's card. One opens as the article the Updates page shows; "See all" opens the Updates page.
// Data: updates/updatesFeed.ts (the same lists and cache as the Updates page).
import { useMemo, useState } from "react";

import { URDU_FONT, useLang } from "../../../shared/i18n/LangProvider";
import type { RateItem, Screen } from "../../../shared/types";
import { speakText } from "../../../shared/voice";
import { makeFmt } from "../../product-rates/format";
import { NewsArticleSheet } from "../../product-rates/NewsBulletins";
import "../../product-rates/productRates.css";
import { SkeletonCard, UpdateCard, ratesOpener, useJoinedDay } from "../../updates/UpdatesScreen";
import { feedKey, latestUpdates, marketFeedItems, useMarketUpdates } from "../../updates/updatesFeed";

const INK = "#183B34";
const BRAND = "#087F63";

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
      {/* Heading, as Favorites above it */}
      <div className="flex items-center justify-between mb-2.5">
        <p style={{ fontSize: "clamp(18px, 2.5vh, 22px)", fontWeight: 800, color: INK, lineHeight: ur ? 1.7 : 1.2, fontFamily: font }}>
          {f.tx("Market Updates", "غلہ منڈی اپڈیٹس")}
        </p>
        <button
          type="button"
          onClick={() => push({ id: "updates" })}
          className="tap-target zm-beam-border flex items-center justify-center rounded-full px-3 py-1 transition active:scale-95"
          style={{
            background: "rgba(255, 255, 255, 0.65)",
            border: "1.2px solid rgba(16, 185, 129, 0.35)",
            backdropFilter: "blur(8px)",
            WebkitBackdropFilter: "blur(8px)",
            color: "#087F63",
            fontSize: "12px",
            fontWeight: 700,
            gap: "4px",
            fontFamily: lang === "ur" ? URDU_FONT : "inherit",
          }}
        >
          {/* Same as Products' "View All" (HomeProductsSection) */}
          <span>{lang === "ur" ? "سب دیکھیں" : "View All"}</span>
          <span style={{ fontSize: "12px", fontWeight: 800 }}>{lang === "ur" ? "←" : "›"}</span>
        </button>
      </div>

      {/* Each update as the Updates page's card */}
      <div className="zm-product-rates" style={{ background: "transparent", fontFamily: f.font }}>
        {top.length === 0
          ? [0, 1, 2].map((n) => <SkeletonCard key={n} />)
          : top.map((b, i) => <UpdateCard key={`${feedKey(b)}|${b.mandi}|${b.date}`} f={f} b={b} name={tc(b.by_product)} onOpen={() => setOpen(i)} />)}
      </div>

      {open !== null && top[open] && (
        <NewsArticleSheet f={f} news={top} startIndex={open} onClose={() => setOpen(null)} onListen={(t) => speakText(t)} onOpenRates={ratesOpener(market, push, () => setOpen(null))} onViewAll={() => { setOpen(null); push({ id: "updates" }); }} nameOf={tc} />
      )}
    </section>
  );
}
