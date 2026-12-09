// Mandi updates: Zarai Mandi's short daily note on one by-product at one mandi
// (today sent as a WhatsApp message, e.g. "New Paddy 1509 Update, Narowal").
//
// Only the editorial part lives here: who bought and the analyst's outlook.
// The rate, arrivals, moisture, change and last week's arrivals are never typed
// in: the app reads them from the approved reports for that mandi and day, so
// the update can never disagree with the rate table.
//
// Sample entries for the prototype. In production Ops publishes these from the
// Admin Panel, one per mandi and day.

export type Bilingual = { en: string; ur: string };

export type MandiUpdateEntry = {
  /** By-product name as in the catalogue ("Paddy 1509"). */
  byproduct: string;
  /** Mandi name without "Mandi" ("Narowal"). */
  mandi: string;
  /** Rate type the numbers come from; default: the mandi's first report that day. */
  rateType?: string;
  /** Only show the update when the mandi reported this rateType that day (no fallback). */
  onlyRateType?: boolean;
  /** Major buyer over the last week. */
  topBuyer?: Bilingual;
  /** Analyst outlook. The target price is worked out from today's maximum + change. */
  outlook?: {
    daysFrom: number;
    daysTo: number;
    /** Rupees per unit (40 kg): +200 or -100. */
    change: number;
    /** The condition it depends on ("if paddy demand rises"). */
    condition: Bilingual;
  };
};

export const MANDI_UPDATES: MandiUpdateEntry[] = [
  {
    byproduct: "Paddy 1509",
    mandi: "Narowal",
    topBuyer: { en: "Randhawa Rice Mill", ur: "رندھاوا رائس مل" },
    outlook: {
      daysFrom: 10,
      daysTo: 15,
      change: 200,
      condition: { en: "If paddy demand increases", ur: "اگر دھان کی طلب میں اضافہ ہوا" },
    },
  },
  {
    byproduct: "Paddy 1509",
    mandi: "Pasrur",
    outlook: {
      daysFrom: 7,
      daysTo: 10,
      change: -100,
      condition: { en: "If arrivals keep rising", ur: "اگر آمد اسی طرح بڑھتی رہی" },
    },
  },
  {
    byproduct: "Paddy 1509",
    mandi: "Gujranwala",
  },
  {
    byproduct: "Paddy 1509",
    mandi: "Sialkot",
    rateType: "Mandi Rate",
    onlyRateType: true,
  },
];
