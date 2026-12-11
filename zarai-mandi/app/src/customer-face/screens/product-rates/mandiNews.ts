// Mandi news: Ops' bulletins on this by-product, one mandi each (Admin Panel → Mandi news, GET /bulletins),
// the "Zarai Mandi New Maize Update, Chishtian" message as an article. The reader gets the text in the app's
// language (the other one when Ops wrote only one).
//
// Testing: where the news sits on the rates screen, picked beside the phone in the desktop mockup
// ("News bulletin": below the table, or a floating slider), or with ?news=below|slider.
import { useCallback, useEffect, useState } from "react";

import { api as backendApi } from "../../../lib/backend";
import { onScreenVariantPick, publishScreenVariants } from "../../../lib/device-bridge";
import { DATA_NAMES_URDU } from "../../shared/i18n/dataNamesUrdu";
import { englishName, urduName } from "../../shared/i18n/LangProvider";
import { AUTO_URDU_DICT } from "../../shared/i18n/urduDictionary";
import { PROVINCE_UR, writeBulletin } from "../../shared/news/bulletinText";
import { normLoc } from "./format";
import type { MandiUpdate } from "./mandiUpdates";

export type Bulletin = {
  id: number;
  by_product: string;
  by_product_ur: string | null;
  mandi: string;
  mandi_ur: string | null;
  province: string | null;
  province_ur: string | null;
  /** The mandi's district, when known (updates the app writes from reports). */
  district?: string | null;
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
  /** Written by the app from the day's mandi update (not published by Ops). */
  auto?: boolean;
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

// ─── The day's mandi updates as bulletins ─────────────────────────────────────

// Urdu names from the same dictionaries the rest of the app uses ("" when there is none, so the text falls back).
const urName = (s: string) => {
  const bare = s.replace(/\s*mandi$/i, "").trim();
  return DATA_NAMES_URDU[s] || DATA_NAMES_URDU[bare] || AUTO_URDU_DICT[s] || AUTO_URDU_DICT[bare] || "";
};
const urByproduct = (s: string) => DATA_NAMES_URDU[s] || (urduName(s) !== s ? urduName(s) : "");
const lowerFirst = (s: string) => (s ? s[0].toLowerCase() + s.slice(1) : s);

/**
 * Each mandi update (the figures from the approved reports, the buyer and the next-week price) written as a
 * bulletin in the house style, in English and Urdu: the same text Ops gets from Admin Panel → Mandi news.
 */
export function bulletinsFromUpdates(updates: MandiUpdate[], byproduct: string): Bulletin[] {
  const nameUr = urByproduct(byproduct);
  return updates.map((u, i) => {
    const mandi = u.mandiName.replace(/\s*mandi$/i, "").trim() || u.mandiName;
    const bag = Number((u.arrivalUnit.match(/\d+/) || [""])[0]) || null;
    const fc = u.forecast;
    const ol = u.outlook;
    // Next week's price (Ops or the estimate) wins over the sample outlook.
    const change = fc ? fc.max - u.max : ol ? ol.change : 0;
    const days: [number | null, number | null] = fc ? [null, 7] : ol ? [ol.daysFrom, ol.daysTo] : [null, null];
    const why = fc?.reason ?? (ol ? { en: ol.condition.en, ur: ol.condition.ur } : null);
    const w = writeBulletin({
      // The name as the app shows it ("Phutti Grade A" reads "Seed Cotton Grade A").
      by_product: byproduct, name_en: englishName(byproduct), name_ur: nameUr,
      mandi, mandi_ur: urName(mandi), province: u.province || "", province_ur: PROVINCE_UR[u.province] || "",
      date: u.date, rate_min: String(u.min), rate_max: String(u.max), moisture: u.moisture || "",
      arrivals: u.arrival ? String(u.arrival) : "", bag_kg: bag ? String(bag) : "", week_arrivals: u.week ? String(u.week.arrival) : "",
      top_buyer: u.topBuyer?.en ?? "", top_buyer_ur: u.topBuyer?.ur ?? "", top_seller: "", top_seller_ur: "",
      change: change ? String(change) : "", days_from: days[0] ? String(days[0]) : "", days_to: days[1] ? String(days[1]) : "",
      reason: "", reason_en_text: "", reason_ur_text: "",
    });
    // The reason reads as its own sentence ("Prices have been rising for two weeks", "If arrivals keep rising").
    let en = w.text_en;
    let ur = w.text_ur;
    if (change && why) {
      if (fc) {
        en += ` ${why.en.replace(/\.$/, "")}.`;
        ur += ` ${why.ur.replace(/۔$/, "")}۔`;
      } else {
        en += ` This depends on one condition: ${lowerFirst(why.en.replace(/\.$/, ""))}.`;
        ur += ` یہ اس شرط پر ہے: ${why.ur.replace(/۔$/, "")}۔`;
      }
    }
    return {
      id: -(i + 1),
      by_product: byproduct,
      by_product_ur: nameUr || null,
      mandi,
      mandi_ur: urName(mandi) || null,
      province: u.province || null,
      province_ur: PROVINCE_UR[u.province] || null,
      district: u.district || null,
      date: u.date,
      headline_en: w.headline_en,
      headline_ur: w.headline_ur,
      text_en: en,
      text_ur: ur,
      facts: {
        rate_min: u.min,
        rate_max: u.max,
        unit_kg: 40,
        moisture: u.moisture ? u.moisture.replace(/%/g, "") : null,
        arrivals: u.arrival || null,
        bag_kg: bag,
        week_arrivals: u.week?.arrival ?? null,
        top_buyer: u.topBuyer?.en ?? null,
        top_buyer_ur: u.topBuyer?.ur ?? null,
        outlook: change ? { change, days_from: days[0], days_to: days[1], target: w.target, reason: why?.en ?? null, reason_ur: why?.ur ?? null } : null,
      },
      created_at: `${u.date}T00:00:00Z`,
      auto: true,
    };
  });
}

/** Ops' bulletins first, then the day's updates for mandis Ops has not written about. */
export function withUpdateNews(ops: Bulletin[], fromUpdates: Bulletin[]): Bulletin[] {
  const covered = new Set(ops.map((b) => normLoc(b.mandi)));
  return [...ops, ...fromUpdates.filter((b) => !covered.has(normLoc(b.mandi)))];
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
