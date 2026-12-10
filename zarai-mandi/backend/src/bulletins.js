// Mandi news bulletins: Ops' written update on one by-product at one mandi (about every second week), the
// "Zarai Mandi New Maize Update, Chishtian" message as an article. Each has an English and an Urdu text; the
// customer app shows the one in the reader's language. The figures it quotes (rate, moisture, arrivals, last
// week's arrivals, buyers, outlook) are kept too, so the app can show them as facts beside the text.
// Stored as an update (kind "bulletin") so the panel can hide it like any other; never in the updates feed.
import { nameKey } from "./outlooks.js";

const numOrNull = (v) => (v === "" || v == null || !Number.isFinite(Number(v)) ? null : Number(v));
const text = (v, max = 4000) => (v == null ? null : String(v).trim().slice(0, max) || null);

/** The stored data of a bulletin from what the panel sends (throws a message for a bad one). */
export function bulletinData(b) {
  const byProduct = text(b.by_product, 120), mandi = text(b.mandi, 120);
  if (!nameKey(byProduct) || !nameKey(mandi)) throw new Error("by-product and mandi are needed");
  const textEn = text(b.text_en), textUr = text(b.text_ur);
  if (!textEn && !textUr) throw new Error("write the bulletin in English or Urdu (or both)");
  const date = /^\d{4}-\d{2}-\d{2}$/.test(String(b.date ?? "")) ? String(b.date) : null;
  if (!date) throw new Error("date is needed (YYYY-MM-DD)");
  const f = b.facts ?? {};
  const rateMin = numOrNull(f.rate_min), rateMax = numOrNull(f.rate_max);
  if (rateMin != null && rateMax != null && rateMax < rateMin) throw new Error("rate: max is lower than min");
  const o = f.outlook ?? null;
  return {
    by_product: byProduct, by_product_key: nameKey(byProduct), by_product_ur: text(b.by_product_ur, 120),
    mandi, mandi_key: nameKey(mandi), mandi_ur: text(b.mandi_ur, 120),
    province: text(b.province, 60), province_ur: text(b.province_ur, 60),
    date,
    headline_en: text(b.headline_en, 200), headline_ur: text(b.headline_ur, 200),
    text_en: textEn, text_ur: textUr,
    facts: {
      rate_min: rateMin, rate_max: rateMax, rate_type: text(f.rate_type, 60), unit_kg: numOrNull(f.unit_kg) ?? 40,
      moisture: text(f.moisture, 40),
      arrivals: numOrNull(f.arrivals), bag_kg: numOrNull(f.bag_kg), week_arrivals: numOrNull(f.week_arrivals),
      top_buyer: text(f.top_buyer, 120), top_buyer_ur: text(f.top_buyer_ur, 120),
      top_seller: text(f.top_seller, 120), top_seller_ur: text(f.top_seller_ur, 120),
      outlook: o && numOrNull(o.change) != null
        ? {
            change: numOrNull(o.change), days_from: numOrNull(o.days_from), days_to: numOrNull(o.days_to), target: numOrNull(o.target),
            reason: text(o.reason, 300), reason_ur: text(o.reason_ur, 300),
          }
        : null,
    },
  };
}

/** What the apps get for one bulletin. */
export const bulletinOut = (u) => {
  const d = u.data ?? {};
  return {
    id: u._id,
    by_product: d.by_product ?? null, by_product_ur: d.by_product_ur ?? null,
    mandi: d.mandi ?? null, mandi_ur: d.mandi_ur ?? null,
    province: d.province ?? null, province_ur: d.province_ur ?? null,
    date: d.date ?? null,
    headline_en: d.headline_en ?? null, headline_ur: d.headline_ur ?? null,
    text_en: d.text_en ?? null, text_ur: d.text_ur ?? null,
    facts: d.facts ?? {},
    hidden: !!u.hidden,
    created_at: u.created_at,
  };
};
