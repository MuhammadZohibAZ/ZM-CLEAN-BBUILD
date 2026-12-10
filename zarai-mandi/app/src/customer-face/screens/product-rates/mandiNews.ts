// Mandi news: Ops' bulletins on this by-product, one mandi each (Admin Panel → Mandi news, GET /bulletins),
// the "Zarai Mandi New Maize Update, Chishtian" message as an article. The reader gets the text in the app's
// language (the other one when Ops wrote only one).
//
// Testing: where the news sits on the rates screen, picked beside the phone in the desktop mockup
// ("News bulletin": below the table, or a floating slider), or with ?news=below|slider.
import { useCallback, useEffect, useState } from "react";

import { api as backendApi } from "../../../lib/backend";
import { onScreenVariantPick, publishScreenVariants } from "../../../lib/device-bridge";

export type Bulletin = {
  id: number;
  by_product: string;
  by_product_ur: string | null;
  mandi: string;
  mandi_ur: string | null;
  province: string | null;
  province_ur: string | null;
  date: string;
  headline_en: string | null;
  headline_ur: string | null;
  text_en: string | null;
  text_ur: string | null;
  facts: {
    rate_min?: number | null;
    rate_max?: number | null;
    unit_kg?: number | null;
    moisture?: string | null;
    arrivals?: number | null;
    bag_kg?: number | null;
    week_arrivals?: number | null;
    top_buyer?: string | null;
    top_buyer_ur?: string | null;
    top_seller?: string | null;
    top_seller_ur?: string | null;
    outlook?: { change: number; days_from: number | null; days_to: number | null; target: number | null; reason: string | null; reason_ur: string | null } | null;
  };
  created_at: string;
};

/** The bulletin in the reader's language: its text, headline and the direction to set them in. */
export function readIn(b: Bulletin, ur: boolean) {
  const useUr = ur ? !!b.text_ur || !b.text_en : !b.text_en && !!b.text_ur;
  return {
    ur: useUr,
    text: (useUr ? b.text_ur : b.text_en) ?? "",
    headline: (useUr ? b.headline_ur || b.headline_en : b.headline_en || b.headline_ur) ?? "",
    /** Written only in the other language. */
    otherLanguage: useUr !== ur,
  };
}

/** This by-product's bulletins, newest first ([] while loading or when there are none). */
export function useMandiNews(byproduct: string): Bulletin[] {
  const [list, setList] = useState<Bulletin[]>([]);
  useEffect(() => {
    let live = true;
    setList([]);
    backendApi<Bulletin[]>("GET", `/bulletins?by_product=${encodeURIComponent(byproduct)}&limit=20`).then(
      (x) => live && setList(Array.isArray(x) ? x : []),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [byproduct]);
  return list;
}

// ─── Testing: where the news sits ─────────────────────────────────────────────

export type NewsPlacement = "below" | "slider";
export const NEWS_PLACEMENTS: { id: NewsPlacement; label: string; hint: string }[] = [
  { id: "below", label: "Below the table", hint: "A news box at the end of the screen, under the mandi table" },
  { id: "slider", label: "Floating slider", hint: "A floating news slider over the screen; tap it to read" },
];
const KEY = "news";

function fromUrl(): NewsPlacement | null {
  try {
    const v = new URLSearchParams(window.location.search).get("news");
    return v === "below" || v === "slider" ? v : null;
  } catch {
    return null;
  }
}

/** The placement to show; while the screen has news, the mockup lists both to pick from. */
export function useNewsPlacement(hasNews: boolean): NewsPlacement {
  const [placement, setPlacement] = useState<NewsPlacement>(() => fromUrl() ?? "below");
  const pick = useCallback((id: string) => {
    if (id === "below" || id === "slider") setPlacement(id);
  }, []);

  useEffect(() => {
    if (!hasNews) return;
    publishScreenVariants({
      key: KEY,
      title: "News bulletin",
      active: placement,
      options: NEWS_PLACEMENTS.map((o) => ({ id: o.id, label: o.label, hint: o.hint })),
    });
  }, [hasNews, placement]);

  useEffect(() => {
    if (!hasNews) return;
    const off = onScreenVariantPick(pick, KEY);
    return () => {
      off();
      publishScreenVariants(null, KEY);
    };
  }, [hasNews, pick]);

  return placement;
}
