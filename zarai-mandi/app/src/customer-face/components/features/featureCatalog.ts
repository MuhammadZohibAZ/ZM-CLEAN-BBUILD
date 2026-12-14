// What each screen can do, in one line each, with a picture of it in use (FeaturePicture.tsx). Shown by
// FeatureIntro.tsx as pop-up cards, the first time each screen opens (meeting of 14 December 2026: "pop-up
// messages, pictorial representations of use cases").

export type Bi = { en: string; ur: string };

/** The kind of picture drawn for a feature (FeaturePicture.tsx). */
export type PictureKind =
  | "search" | "products" | "star" | "news" | "voice" | "cards" | "filter" | "table" | "chart"
  | "forecast" | "share" | "video" | "mini" | "pay" | "trial" | "place" | "call";

export type Feature = { id: string; title: Bi; line: Bi; picture: PictureKind };

/** The screens that have features to show (Screen ids in shared/types.ts). */
export type FeatureScreen = "home" | "byproduct-combined" | "product-rates" | "updates" | "news" | "billing";

export const SCREEN_NAMES: Record<FeatureScreen, Bi> = {
  home: { en: "Home", ur: "ہوم" },
  "byproduct-combined": { en: "By-products", ur: "ضمنی مصنوعات" },
  "product-rates": { en: "Rates", ur: "ریٹس" },
  updates: { en: "Market Updates", ur: "غلہ منڈی اپڈیٹس" },
  news: { en: "Entertainment", ur: "تفریح" },
  billing: { en: "Subscription", ur: "سبسکرپشن" },
};

export const FEATURES: Record<FeatureScreen, Feature[]> = {
  home: [
    {
      id: "products",
      title: { en: "Your products", ur: "آپ کی اجناس" },
      line: { en: "Tap a product circle to see today's rates in every mandi.", ur: "کسی بھی جنس کے دائرے پر دبائیں اور ہر منڈی کا آج کا ریٹ دیکھیں۔" },
      picture: "products",
    },
    {
      id: "search",
      title: { en: "Search any crop", ur: "کوئی بھی فصل تلاش کریں" },
      line: { en: "Type a crop or by-product and go straight to its rates.", ur: "فصل یا ضمنی مصنوع کا نام لکھیں اور سیدھا اس کے ریٹ پر جائیں۔" },
      picture: "search",
    },
    {
      id: "call",
      title: { en: "Call us", ur: "ہمیں کال کریں" },
      line: { en: "A question, or no rate for your mandi? Tap the phone at the top to call us.", ur: "کوئی سوال ہو یا اپنی منڈی کا ریٹ نہ ملے؟ اوپر فون کا نشان دبا کر ہمیں کال کریں۔" },
      picture: "call",
    },
    {
      id: "favourites",
      title: { en: "Favourites first", ur: "پسندیدہ ریٹ سب سے پہلے" },
      line: { en: "Star ☆ any rate and it waits for you here on Home.", ur: "کسی بھی ریٹ پر ☆ لگائیں، وہ یہاں ہوم پر آپ کا انتظار کرے گا۔" },
      picture: "star",
    },
    {
      id: "market-updates",
      title: { en: "Market Updates", ur: "غلہ منڈی اپڈیٹس" },
      line: { en: "The newest news from the mandis, with next week's expected price.", ur: "منڈیوں کی تازہ خبریں، اگلے ہفتے کے متوقع ریٹ کے ساتھ۔" },
      picture: "news",
    },
    {
      id: "voice",
      title: { en: "Listen in your language", ur: "اپنی زبان میں سنیں" },
      line: { en: "Turn Voice on and the app reads rates and screens aloud.", ur: "آواز آن کریں، ایپ ریٹ اور اسکرین پڑھ کر سنائے گی۔" },
      picture: "voice",
    },
  ],
  "byproduct-combined": [
    {
      id: "cards",
      title: { en: "One card per by-product", ur: "ہر ضمنی مصنوع کا ایک کارڈ" },
      line: { en: "Today's average rate for each by-product, side by side.", ur: "ہر ضمنی مصنوع کا آج کا اوسط ریٹ، ایک ساتھ۔" },
      picture: "cards",
    },
    {
      id: "filters",
      title: { en: "Pick the rate type", ur: "ریٹ کی قسم چنیں" },
      line: { en: "Mandi, Wholesale or Stock rate: every card follows your pick.", ur: "منڈی، ہول سیل یا اسٹاک ریٹ: ہر کارڈ آپ کے انتخاب کے مطابق بدلے گا۔" },
      picture: "filter",
    },
  ],
  "product-rates": [
    {
      id: "table",
      title: { en: "Every mandi's rate", ur: "ہر منڈی کا ریٹ" },
      line: { en: "Lowest and highest rate per 40 kg in each mandi, for any day.", ur: "ہر منڈی کا فی 40 کلو کم سے کم اور زیادہ سے زیادہ ریٹ، کسی بھی دن کا۔" },
      picture: "table",
    },
    {
      id: "place",
      title: { en: "Your place, your day", ur: "اپنی جگہ، اپنا دن" },
      line: { en: "All Pakistan, a district or one mandi; today or an earlier day.", ur: "پورا پاکستان، ایک ضلع یا ایک منڈی؛ آج یا کوئی پچھلا دن۔" },
      picture: "place",
    },
    {
      id: "trends",
      title: { en: "See the trend", ur: "رجحان دیکھیں" },
      line: { en: "How the rate moved over weeks and months, on one chart.", ur: "ریٹ ہفتوں اور مہینوں میں کیسے بدلا، ایک چارٹ پر۔" },
      picture: "chart",
    },
    {
      id: "next-week",
      title: { en: "Next week's price", ur: "اگلے ہفتے کا ریٹ" },
      line: { en: "The Zarai Mandi team's expected price for next week, per mandi.", ur: "ہر منڈی کے لیے زرعی منڈی ٹیم کا اگلے ہفتے کا متوقع ریٹ۔" },
      picture: "forecast",
    },
    {
      id: "favourite",
      title: { en: "Save as favourite", ur: "پسندیدہ میں رکھیں" },
      line: { en: "Tap ☆ at the top to keep this rate on your Home screen.", ur: "اوپر ☆ دبائیں اور یہ ریٹ ہوم اسکرین پر رکھیں۔" },
      picture: "star",
    },
  ],
  updates: [
    {
      id: "news",
      title: { en: "News from the mandis", ur: "منڈیوں کی خبریں" },
      line: { en: "Every product's updates in one place, newest first.", ur: "تمام اجناس کی اپڈیٹس ایک جگہ، تازہ ترین پہلے۔" },
      picture: "news",
    },
    {
      id: "listen-share",
      title: { en: "Listen or share", ur: "سنیں یا شیئر کریں" },
      line: { en: "Hear an update read aloud, or send it on WhatsApp.", ur: "اپڈیٹ سن لیں، یا واٹس ایپ پر بھیج دیں۔" },
      picture: "share",
    },
    {
      id: "see-rates",
      title: { en: "From news to rates", ur: "خبر سے ریٹ تک" },
      line: { en: "Open an update, then See rates for that mandi.", ur: "اپڈیٹ کھولیں، پھر اس منڈی کے ریٹ دیکھیں۔" },
      picture: "table",
    },
  ],
  news: [
    {
      id: "videos",
      title: { en: "Short videos", ur: "مختصر ویڈیوز" },
      line: { en: "Farming tips and mandi stories; swipe up for the next one.", ur: "کاشتکاری کے مشورے اور منڈی کی کہانیاں؛ اگلی کے لیے اوپر سوائپ کریں۔" },
      picture: "video",
    },
    {
      id: "mini-player",
      title: { en: "Keep watching", ur: "دیکھتے رہیں" },
      line: { en: "Leave this screen and the video keeps playing in a small window.", ur: "اسکرین چھوڑیں، ویڈیو ایک چھوٹی کھڑکی میں چلتی رہے گی۔" },
      picture: "mini",
    },
  ],
  billing: [
    {
      id: "trial",
      title: { en: "Try it free first", ur: "پہلے مفت آزمائیں" },
      line: { en: "Every product starts with a free trial; pay only if it helps.", ur: "ہر جنس مفت آزمائش سے شروع ہوتی ہے؛ فائدہ ہو تو ہی ادائیگی کریں۔" },
      picture: "trial",
    },
    {
      id: "pay",
      title: { en: "Pay your way", ur: "اپنے طریقے سے ادائیگی" },
      line: { en: "JazzCash, Easypaisa or a bank card, from your phone.", ur: "جاز کیش، ایزی پیسہ یا بینک کارڈ، اپنے فون سے۔" },
      picture: "pay",
    },
  ],
};

export const isFeatureScreen = (id: string): id is FeatureScreen => id in FEATURES;
