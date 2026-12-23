// The ZM Database on MongoDB: one Mongoose model per collection.
//
// Ids: entities the apps refer to by number (users, commodities, reports, rates, files, …) keep integer
// `_id`s from the `counters` collection, so URLs (/files/12), the apps' stored ids and ids carried over
// from the old Postgres database stay valid. The API shows them as `id`. Link collections (favourites,
// trials, likes, …) use ObjectIds and a unique compound index instead.
//
// Dates: moments (created_at, ends_at, …) are BSON Dates; days (report_date, rate_date, record_date, …)
// are "YYYY-MM-DD" strings, which sort and compare correctly and are what the apps send and show.
import mongoose from "mongoose";

const { Schema } = mongoose;
const Mixed = Schema.Types.Mixed;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

const str = (extra = {}) => ({ type: String, default: null, ...extra });
const num = (extra = {}) => ({ type: Number, default: null, ...extra });
const ref = (extra = {}) => ({ type: Number, default: null, ...extra }); // another collection's integer _id
const oneOf = (values, def) => ({ type: String, enum: values, required: true, ...(def !== undefined && { default: def }) });
const day = (extra = {}) => ({ type: String, match: DAY, ...extra });
const now = () => new Date();
const created = { type: Date, default: now };

function schema(collection, fields, { numericId = false, indexes = [] } = {}) {
  const s = new Schema({ ...(numericId && { _id: Number }), ...fields }, { collection, versionKey: false, minimize: false });
  for (const [keys, opts] of indexes) s.index(keys, opts);
  return s;
}
/** a unique index that ignores documents where the field is null (Postgres UNIQUE allowed many NULLs) */
const uniqueIfSet = (field) => [{ [field]: 1 }, { unique: true, partialFilterExpression: { [field]: { $type: "string" } } }];

const defs = {
  Counter: schema("counters", { _id: String, seq: { type: Number, default: 0 } }),

  Location: schema("locations", {
    name: { type: String, required: true },
    name_ur: str(), district: str(), province: str(),
    kind: oneOf(["city", "mandi", "mill", "station"], "mandi"),
    lat: num(), lng: num(),
  }, { numericId: true, indexes: [[{ name: 1 }]] }),

  User: schema("users", {
    role: oneOf(["customer", "rep", "admin"]),
    name: { type: String, required: true },
    phone: str(), email: str(), google_sub: str(),
    occupation: str(),
    location_id: ref(),
    lang: oneOf(["en", "ur"], "ur"),
    avatar_id: ref(),
    voice: { type: Boolean, default: true },
    notify: { type: Mixed, default: () => ({ reminder: true, payment: true, team: true }) },
    prefs: { type: Mixed, default: () => ({}) },
    trial_ends_at: { type: Date, default: null },
    status: oneOf(["active", "deactivated", "blocked", "deleted"], "active"),
    created_at: created,
  }, { numericId: true, indexes: [uniqueIfSet("phone"), uniqueIfSet("email"), uniqueIfSet("google_sub"), [{ role: 1, status: 1 }]] }),

  File: schema("files", {
    owner_id: ref(),
    kind: oneOf(["cnic", "video", "avatar", "image"]),
    mime: { type: String, required: true },
    size: { type: Number, required: true },
    path: { type: String, required: true },
    is_public: { type: Boolean, default: false },
    created_at: created,
  }, { numericId: true }),

  RepProfile: schema("rep_profiles", {
    user_id: { type: Number, required: true },
    status: oneOf(["pending", "active", "blocked"], "pending"),
    code: str(), whatsapp: str(),
    wallet: { type: String, enum: ["JazzCash", "Easypaisa", "NayaPay", null], default: null },
    wallet_number: str(), account_title: str(),
    cnic_front_id: ref(), cnic_back_id: ref(),
    cnic_status: oneOf(["missing", "review", "ok", "retake"], "missing"),
    cnic_note: str(),
    terms_accepted_at: { type: Date, default: null },
    verified_at: { type: Date, default: null },
  }, { indexes: [[{ user_id: 1 }, { unique: true }], uniqueIfSet("code"), [{ status: 1 }]] }),

  // codes are kept a day after they expire, then MongoDB removes them (TTL index)
  OtpCode: schema("otp_codes", {
    target: { type: String, required: true },
    code_hash: { type: String, required: true },
    attempts: { type: Number, default: 0 },
    expires_at: { type: Date, required: true },
    used_at: { type: Date, default: null },
    created_at: created,
  }, { indexes: [[{ target: 1, created_at: -1 }], [{ expires_at: 1 }, { expireAfterSeconds: 86400 }]] }),

  SignupToken: schema("signup_tokens", {
    token: { type: String, required: true },
    kind: oneOf(["phone", "email", "google"]),
    value: { type: String, required: true },
    email: str(),
    expires_at: { type: Date, required: true },
  }, { indexes: [[{ token: 1 }, { unique: true }], [{ expires_at: 1 }, { expireAfterSeconds: 0 }]] }),

  Session: schema("sessions", {
    token: { type: String, required: true },
    user_id: { type: Number, required: true },
    expires_at: { type: Date, required: true },
    created_at: created,
  }, { indexes: [[{ token: 1 }, { unique: true }], [{ user_id: 1 }], [{ expires_at: 1 }, { expireAfterSeconds: 0 }]] }),

  PushToken: schema("push_tokens", {
    token: { type: String, required: true },
    user_id: { type: Number, required: true },
    platform: str(),
    created_at: created,
  }, { indexes: [[{ token: 1 }, { unique: true }], [{ user_id: 1 }]] }),

  Commodity: schema("commodities", {
    key: str(),
    name: { type: String, required: true },
    name_ur: str(),
    category: { type: String, required: true },
    unit: { type: String, default: "40kg" },
    icon: str(),
    price_month: { type: Number, default: 2000 },
    active: { type: Boolean, default: true },
    by_product_id: ref(), // its catalogue entry (by_products), so an approved rate knows its names in price_records
  }, { numericId: true, indexes: [[{ name: 1 }, { unique: true }], uniqueIfSet("key"), [{ category: 1, name: 1 }]] }),

  RepAssignment: schema("rep_assignments", {
    rep_id: { type: Number, required: true },
    location_id: { type: Number, required: true },
    category: { type: String, required: true },
    pay_full: { type: Number, default: 0 },
    pay_partial: { type: Number, default: 0 },
    active: { type: Boolean, default: true },
  }, { numericId: true, indexes: [[{ rep_id: 1, location_id: 1, category: 1 }, { unique: true }]] }),

  StationRequest: schema("station_requests", {
    rep_id: { type: Number, required: true },
    name: { type: String, required: true },
    categories: { type: [String], required: true },
    status: oneOf(["pending", "approved", "rejected"], "pending"),
    reply: str(),
    created_at: created,
  }, { numericId: true, indexes: [[{ rep_id: 1 }]] }),

  RepCommodity: schema("rep_commodities", {
    rep_id: { type: Number, required: true },
    commodity_id: { type: Number, required: true },
  }, { indexes: [[{ rep_id: 1, commodity_id: 1 }, { unique: true }]] }),

  RateSubmission: schema("rate_submissions", {
    assignment_id: { type: Number, required: true },
    report_date: day({ required: true }),
    status: oneOf(["draft", "sent", "waiting", "ops", "accepted", "rejected"], "sent"),
    completeness: oneOf(["full", "partial"], "full"),
    rate_type: str(), sent_by: str(), note: str(), review_note: str(),
    submitted_at: { type: Date, default: null },
    // the approval bot's verdict on the rates it last checked (src/bot.js): decision, confidence, summary, message for ops
    ai_review: { type: Mixed, default: null },
    updated_at: created,
  }, { numericId: true, indexes: [[{ assignment_id: 1, report_date: 1 }, { unique: true }], [{ status: 1, submitted_at: -1 }], [{ report_date: 1 }]] }),

  Rate: schema("rates", {
    submission_id: ref(),
    commodity_id: { type: Number, required: true },
    location_id: { type: Number, required: true },
    rate_date: day({ required: true }),
    price_min: num(), price_max: num(), price_avg: num(),
    rate_type: str(),
    attributes: { type: Mixed, default: () => ({}) },
    published: { type: Boolean, default: false },
    ai_review: { type: Mixed, default: null }, // the approval bot's check of this rate (src/bot.js)
    created_at: created,
  }, { numericId: true, indexes: [[{ commodity_id: 1, location_id: 1, rate_date: 1 }], [{ submission_id: 1 }], [{ published: 1, _id: -1 }]] }),

  MandiClosedDay: schema("mandi_closed_days", {
    date: day({ required: true }),
    location_id: ref(), // null = every mandi
    reason: str(),
  }, { indexes: [[{ date: 1, location_id: 1 }, { unique: true }]] }),

  RepVideo: schema("rep_videos", {
    rep_id: ref(), author: str(), location_id: ref(), commodity_id: ref(),
    file_id: { type: Number, required: true },
    video_date: day({ required: true }),
    category: oneOf(["products", "general", "baithak"], "products"),
    title: str(), caption: str(),
    tags: { type: [String], default: [] },
    views: { type: Number, default: 0 },
    shares: { type: Number, default: 0 },
    status: oneOf(["uploaded", "approved", "rejected"], "uploaded"),
    created_at: created,
  }, { numericId: true, indexes: [[{ status: 1, _id: -1 }], [{ rep_id: 1, video_date: 1 }]] }),

  RepDayNote: schema("rep_day_notes", {
    rep_id: { type: Number, required: true },
    date: day({ required: true }),
    location_id: ref(),
    reason: { type: String, required: true },
  }, { indexes: [[{ rep_id: 1, date: 1, location_id: 1 }, { unique: true }]] }),

  RepPayout: schema("rep_payouts", {
    rep_id: { type: Number, required: true },
    month: { type: String, required: true, match: /^\d{4}-\d{2}$/ },
    amount: { type: Number, required: true },
    status: oneOf(["pending", "paid", "held"], "pending"),
    hold_reason: str(), reference: str(),
    paid_at: { type: Date, default: null },
  }, { numericId: true, indexes: [[{ rep_id: 1, month: 1 }, { unique: true }]] }),

  Favorite: schema("favorites", {
    user_id: { type: Number, required: true },
    commodity_id: { type: Number, required: true },
    location_id: ref(),
    created_at: created,
  }, { indexes: [[{ user_id: 1, commodity_id: 1 }, { unique: true }], [{ commodity_id: 1 }]] }),

  ProductTrial: schema("product_trials", {
    user_id: { type: Number, required: true },
    commodity_id: { type: Number, required: true },
    starts_at: { type: Date, required: true },
    ends_at: { type: Date, required: true },
  }, { indexes: [[{ user_id: 1, commodity_id: 1 }, { unique: true }], [{ commodity_id: 1, ends_at: 1 }]] }),

  Feedback: schema("feedback", {
    user_id: ref(),
    topic: { type: String, default: "general" },
    message: { type: String, required: true },
    contact: str(),
    status: oneOf(["new", "read", "done"], "new"),
    created_at: created,
  }, { numericId: true }),

  ReelLike: schema("reel_likes", {
    user_id: { type: Number, required: true },
    video_id: { type: Number, required: true },
  }, { indexes: [[{ user_id: 1, video_id: 1 }, { unique: true }], [{ video_id: 1 }]] }),

  ReelSave: schema("reel_saves", {
    user_id: { type: Number, required: true },
    video_id: { type: Number, required: true },
    created_at: created,
  }, { indexes: [[{ user_id: 1, video_id: 1 }, { unique: true }], [{ video_id: 1 }]] }),

  ReelComment: schema("reel_comments", {
    video_id: { type: Number, required: true },
    user_id: ref(),
    text: { type: String, required: true, minlength: 1, maxlength: 1000 },
    status: oneOf(["visible", "hidden"], "visible"),
    created_at: created,
  }, { numericId: true, indexes: [[{ video_id: 1, _id: -1 }]] }),

  AccountExit: schema("account_exits", {
    user_id: { type: Number, required: true },
    action: oneOf(["deactivate", "delete"]),
    reason: str(),
    created_at: created,
  }, { numericId: true }),

  Subscription: schema("subscriptions", {
    user_id: { type: Number, required: true },
    commodity_id: { type: Number, required: true },
    months: { type: Number, required: true },
    starts_at: { type: Date, required: true },
    ends_at: { type: Date, required: true },
    status: oneOf(["active", "expired", "cancelled"], "active"),
    auto_renew: { type: Boolean, default: true },
    renew_attempts: { type: Number, default: 0 },
    next_renew_at: { type: Date, default: null },
    renewed_by: ref(),
  }, { numericId: true, indexes: [[{ user_id: 1, commodity_id: 1, ends_at: 1 }], [{ commodity_id: 1, status: 1, ends_at: 1 }], [{ status: 1, ends_at: 1 }]] }),

  // payment_items live inside their payment (items[])
  Payment: schema("payments", {
    user_id: { type: Number, required: true },
    months: { type: Number, required: true },
    renewal_of: ref(),
    regular_total: { type: Number, required: true },
    discount: { type: Number, default: 0 },
    amount: { type: Number, required: true },
    pay_type: oneOf(["wallet", "card", "direct"]),
    provider: { type: String, required: true },
    wallet_number: str(), card_last4: str(),
    receipt_file_id: ref(),
    status: oneOf(["pending", "review", "paid", "failed"], "pending"),
    reference: str(),
    created_at: created,
    items: {
      type: [new Schema({
        commodity_id: { type: Number, required: true },
        price_month: { type: Number, required: true },
        subscription_id: ref(),
      }, { _id: false })],
      default: [],
    },
  }, { numericId: true, indexes: [[{ user_id: 1, _id: -1 }], [{ status: 1 }], [{ "items.subscription_id": 1 }]] }),

  Notification: schema("notifications", {
    user_id: { type: Number, required: true },
    kind: { type: String, default: "info" },
    title: { type: String, required: true },
    body: str(), link: str(),
    read_at: { type: Date, default: null },
    created_at: created,
  }, { numericId: true, indexes: [[{ user_id: 1, _id: -1 }], [{ user_id: 1, read_at: 1 }]] }),

  AdminCredential: schema("admin_credentials", {
    user_id: { type: Number, required: true },
    password_hash: { type: String, required: true },
  }, { indexes: [[{ user_id: 1 }, { unique: true }]] }),

  // What the admin publishes to the apps: rate updates, announcements, media (GET /updates),
  // Ops' next-week outlook per by-product and mandi (kind "outlook", GET /outlooks),
  // and Ops' mandi news bulletins (kind "bulletin", GET /bulletins, src/bulletins.js)
  Update: schema("updates", {
    audience: oneOf(["all", "customer", "rep"], "all"),
    kind: oneOf(["rate", "announcement", "media", "config", "outlook", "bulletin"], "announcement"),
    title: { type: String, required: true },
    title_ur: str(), body: str(), body_ur: str(),
    commodity_id: ref(), location_id: ref(),
    link: str(),
    data: { type: Mixed, default: () => ({}) },
    created_by: ref(),
    hidden: { type: Boolean, default: false },
    created_at: created,
  }, { numericId: true, indexes: [[{ hidden: 1, _id: -1 }], [{ "data.rate_id": 1 }], [{ kind: 1, "data.by_product_key": 1, _id: -1 }]] }),

  // US dollar exchange rate, one row per day (_id "YYYY-MM-DD"), for showing rates in dollars (GET /fx)
  FxRate: schema("fx_rates", {
    _id: { type: String, match: DAY },
    usd_pkr: { type: Number, required: true },
    source: { type: String, required: true },
    fetched_at: created,
  }),

  // Settings both apps read on start (GET /config)
  AppSetting: schema("app_settings", {
    key: { type: String, required: true },
    value: { type: Mixed, required: true },
    updated_by: ref(),
    updated_at: created,
  }, { indexes: [[{ key: 1 }, { unique: true }]] }),

  AdminLog: schema("admin_log", {
    admin_id: ref(),
    action: { type: String, required: true },
    target: str(),
    detail: { type: Mixed, default: () => ({}) },
    created_at: created,
  }, { numericId: true }),

  // ── the price history the customer app shows (read by the market API, ../api) ──
  ByProduct: schema("by_products", {
    division: { type: String, required: true },
    by_product: { type: String, required: true },
    product: str(), matched_by_product: str(),
    display_name: { type: String, required: true },
    icon_key: str(),
    record_count: { type: Number, default: 0 },
    day_count: { type: Number, default: 0 },
    small_sample: { type: Boolean, default: false },
    has_data: { type: Boolean, default: false },
    moisture_rule_band: str(),
    // how far its prices normally move, learnt from the price history (scripts/calibrate-bot.js), for the approval bot
    volatility: { type: Mixed, default: null },
  }, { numericId: true, indexes: [[{ division: 1, _id: 1 }]] }),

  CatalogEntry: schema("catalog_entries", {
    division: { type: String, required: true },
    by_product: { type: String, required: true },
    normalized_key: { type: String, required: true },
  }, { numericId: true }),

  CatalogAlias: schema("catalog_aliases", {
    catalog_id: { type: Number, required: true },
    raw_product: { type: String, required: true },
    raw_by_product: { type: String, required: true },
  }),

  ByProductAttributeStat: schema("by_product_attribute_stats", {
    by_product_id: { type: Number, required: true },
    attribute_name: { type: String, required: true },
    filled_count: { type: Number, required: true },
    total_count: { type: Number, required: true },
    fill_rate: { type: Number, required: true },
    classification: { type: String, required: true },
  }, { indexes: [[{ by_product_id: 1 }]] }),

  // One quote. Empty fields are left out of the document (400k rows: it keeps the collection small);
  // price_valid / arrival_* are worked out when the row is written (marketRecord below).
  PriceRecord: schema("price_records", {
    row_num: { type: Number, default: 0 },
    record_date: day({ required: true }),
    price_type: String, product: { type: String, required: true }, by_product: { type: String, required: true },
    province: String, district: String, station: String, area: String,
    origin: String, variety: String, color: String,
    minimum: { type: Number, required: true }, maximum: { type: Number, required: true },
    arrivals: Number, arrivals_unit: Number,
    moisture_raw: String, moisture_min: Number, moisture_max: Number,
    new_old: String, specification: String, quality: String,
    source: oneOf(["import", "rep", "admin", "sample"], "import"), // the imported sheets, an approved rep report, the panel, or scripts/fill-sample-prices.js
    rate_id: Number,
    created_at: created,
    price_valid: Boolean, arrival_reported: Boolean, arrival_weight_known: Boolean, arrival_weight_kg: Number,
  }, {
    numericId: true,
    indexes: [
      [{ product: 1, by_product: 1, record_date: 1 }],
      [{ product: 1, by_product: 1, price_type: 1, record_date: 1 }],
      [{ record_date: 1 }],
      [{ rate_id: 1 }, { unique: true, partialFilterExpression: { rate_id: { $type: "number" } } }],
      [{ source: 1, created_at: -1 }],
    ],
  }),
};

export const M = Object.fromEntries(Object.entries(defs).map(([name, s]) => [name, mongoose.models[name] ?? mongoose.model(name, s)]));

/** The stored form of a price record: no empty fields, and the generated columns of the old schema. */
export function marketRecord(r) {
  const doc = {};
  for (const [k, v] of Object.entries(r)) if (v !== null && v !== undefined && v !== "") doc[k] = v;
  const pos = (x) => typeof x === "number" && x > 0;
  doc.price_valid = pos(doc.minimum) && pos(doc.maximum) && doc.minimum <= doc.maximum;
  doc.arrival_reported = pos(doc.arrivals);
  doc.arrival_weight_known = pos(doc.arrivals) && pos(doc.arrivals_unit);
  if (doc.arrival_weight_known) doc.arrival_weight_kg = doc.arrivals * doc.arrivals_unit;
  else delete doc.arrival_weight_kg;
  return doc;
}

/** Default App settings (GET /config), added when missing. */
export const DEFAULT_SETTINGS = {
  banner: { on: false, text: "", text_ur: "", tone: "info" },
  trial: { account_days: 2, product_days: 2, history_days: 7 },
  price_month: 2000,
  features: { tutorial: true, videos: true, voice: true, product_trials: true },
  rep: { video_pay: 50, auto_approve_reps: false },
  // the approval bot (src/bot.js): checks every report as it is sent; auto_approve off = it only advises
  bot: { enabled: true, auto_approve: true, min_confidence: 0.85, ask_rep: true },
};
