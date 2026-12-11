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
          className="tap-target active:scale-95 transition"
          style={{ all: "unset", cursor: "pointer", fontSize: 13, fontWeight: 750, color: BRAND, fontFamily: font, padding: "4px 2px" }}
        >
          {f.tx("See all ›", "سب دیکھیں ←")}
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
