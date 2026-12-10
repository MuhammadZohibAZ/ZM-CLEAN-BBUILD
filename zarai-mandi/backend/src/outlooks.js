// Next-week outlook: Ops' expected price range for one by-product at one mandi, from what
// the reps tell them on the phone. Stored as an update (kind "outlook") so the panel can
// hide it like any other; the customer app reads the newest one per mandi (GET /outlooks).

/** Matching key for by-product and mandi names: "Paddy 1509" → "paddy1509", "Narowal Mandi" → "narowal". */
export const nameKey = (s) =>
  String(s ?? "")
    .toLowerCase()
    .replace(/\bmandi\b/g, "")
    .replace(/[^a-z0-9]/g, "");

/** What the apps get for one outlook. */
export const outlookOut = (u) => ({
  id: u._id,
  by_product: u.data?.by_product ?? null,
  mandi: u.data?.mandi ?? null,
  location_id: u.location_id ?? null,
  price_min: u.data?.price_min ?? null,
  price_max: u.data?.price_max ?? null,
  /** Rate type the range is for, when Ops picked one ("Mandi Rate"). */
  rate_type: u.data?.rate_type ?? null,
  reason: u.data?.reason ?? null,
  reason_ur: u.data?.reason_ur ?? null,
  top_buyer: u.data?.top_buyer ?? null,
  top_buyer_ur: u.data?.top_buyer_ur ?? null,
  hidden: !!u.hidden,
  created_at: u.created_at,
});
