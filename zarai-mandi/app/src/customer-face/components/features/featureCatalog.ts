// Everything the app can do, one line each, with a picture of it in use (FeaturePicture.tsx). FeatureIntro.tsx
// shows them on Home as a pop-up each time the app opens, the way a food app shows its latest deal: a different
// feature leads each time, so users keep being reminded of what they can do (meeting of 14 December 2026:
// "pop-up messages, pictorial representations of use cases"). Trends come first.

export type Bi = { en: string; ur: string };

/** The kind of picture drawn for a feature (FeaturePicture.tsx). */
export type PictureKind =
  | "search" | "products" | "star" | "news" | "voice" | "cards" | "filter" | "table" | "chart"
  | "forecast" | "listen" | "video" | "mini" | "pay" | "trial" | "place" | "call"
  | "period" | "arrivals" | "candles" | "best";

/** `where`: the screen it lives on, shown above the title. */
export type Feature = { id: string; where: Bi; title: Bi; line: Bi; picture: PictureKind };

const HOME: Bi = { en: "Home", ur: "ہوم" };
const BYPRODUCTS: Bi = { en: "By-products", ur: "ضمنی مصنوعات" };
const RATES: Bi = { en: "Rates", ur: "ریٹس" };
const TRENDS: Bi = { en: "Trends", ur: "رجحانات" };
const UPDATES: Bi = { en: "Market Updates", ur: "غلہ منڈی اپڈیٹس" };
const VIDEOS: Bi = { en: "Entertainment", ur: "تفریح" };
const ACCOUNT: Bi = { en: "Subscription", ur: "سبسکرپشن" };

export const FEATURES: Feature[] = [
  // Trends
  {
    id: "trends",
    where: TRENDS,
    title: { en: "See the trend", ur: "رجحان دیکھیں" },
    line: { en: "Open any rate, tap Trends, and see how it moved over weeks and months on one chart.", ur: "کوئی بھی ریٹ کھولیں، رجحانات دبائیں، اور دیکھیں کہ ریٹ ہفتوں اور مہینوں میں کیسے بدلا۔" },
    picture: "chart",
  },
  {
    id: "period",
    where: TRENDS,
    title: { en: "Any period you like", ur: "جو مدت چاہیں" },
    line: { en: "One day, a week, a month, a year, or pick your own dates.", ur: "ایک دن، ایک ہفتہ، ایک مہینہ، ایک سال، یا اپنی تاریخیں چنیں۔" },
    picture: "period",
  },
  {
    id: "arrivals",
    where: TRENDS,
    title: { en: "Arrivals in the mandi", ur: "منڈی میں آمد" },
    line: { en: "Tap Arrivals to see how many bags reached the mandis each day.", ur: "آمد دبائیں اور دیکھیں ہر دن منڈیوں میں کتنی بوریاں آئیں۔" },
    picture: "arrivals",
  },
  {
    id: "candles",
    where: TRENDS,
    title: { en: "Daily high and low", ur: "روزانہ زیادہ اور کم ریٹ" },
    line: { en: "Switch the chart to candles to see each day's lowest and highest rate.", ur: "چارٹ کو موم بتی والے انداز میں بدلیں اور ہر دن کا کم اور زیادہ ریٹ دیکھیں۔" },
    picture: "candles",
  },
  // Rates
  {
    id: "next-week",
    where: RATES,
    title: { en: "Next week's price", ur: "اگلے ہفتے کا ریٹ" },
    line: { en: "The Zarai Mandi team's expected price for next week, mandi by mandi.", ur: "ہر منڈی کے لیے زرعی منڈی ٹیم کا اگلے ہفتے کا متوقع ریٹ۔" },
    picture: "forecast",
  },
  {
    id: "best",
    where: RATES,
    title: { en: "Where to sell today", ur: "آج کہاں بیچیں" },
    line: { en: "Swipe the rate card to see the best-paying mandis and the map.", ur: "ریٹ کارڈ کو سوائپ کریں اور سب سے اچھا ریٹ دینے والی منڈیاں اور نقشہ دیکھیں۔" },
    picture: "best",
  },
  {
    id: "table",
    where: RATES,
    title: { en: "Every mandi's rate", ur: "ہر منڈی کا ریٹ" },
    line: { en: "Lowest and highest rate per 40 kg in each mandi. Tap a mandi for its history.", ur: "ہر منڈی کا فی 40 کلو کم سے کم اور زیادہ سے زیادہ ریٹ۔ تاریخ کے لیے منڈی پر دبائیں۔" },
    picture: "table",
  },
  {
    id: "place",
    where: RATES,
    title: { en: "Your place, your day", ur: "اپنی جگہ، اپنا دن" },
    line: { en: "All Pakistan, a district or one mandi; today or an earlier day.", ur: "پورا پاکستان، ایک ضلع یا ایک منڈی؛ آج یا کوئی پچھلا دن۔" },
    picture: "place",
  },
  // Home
  {
    id: "favourites",
    where: HOME,
    title: { en: "Favourites first", ur: "پسندیدہ ریٹ سب سے پہلے" },
    line: { en: "Star ☆ any rate and it waits for you here on Home.", ur: "کسی بھی ریٹ پر ☆ لگائیں، وہ یہاں ہوم پر آپ کا انتظار کرے گا۔" },
    picture: "star",
  },
  {
    id: "market-updates",
    where: UPDATES,
    title: { en: "Market Updates", ur: "غلہ منڈی اپڈیٹس" },
    line: { en: "The newest news from the mandis, with next week's expected price. Tap Updates below.", ur: "منڈیوں کی تازہ خبریں، اگلے ہفتے کے متوقع ریٹ کے ساتھ۔ نیچے اپڈیٹس دبائیں۔" },
    picture: "news",
  },
  {
    id: "listen-update",
    where: UPDATES,
    title: { en: "Listen to an update", ur: "اپڈیٹ سنیں" },
    line: { en: "Open an update and hear it read aloud, then see that mandi's rates.", ur: "اپڈیٹ کھولیں اور سن لیں، پھر اس منڈی کے ریٹ دیکھیں۔" },
    picture: "listen",
  },
  {
    id: "search",
    where: HOME,
    title: { en: "Search any crop", ur: "کوئی بھی فصل تلاش کریں" },
    line: { en: "Type a crop or by-product and go straight to its rates.", ur: "فصل یا ضمنی مصنوع کا نام لکھیں اور سیدھا اس کے ریٹ پر جائیں۔" },
    picture: "search",
  },
  {
    id: "products",
    where: HOME,
    title: { en: "Your products", ur: "آپ کی اجناس" },
    line: { en: "Tap a product circle to see today's rates in every mandi.", ur: "کسی بھی جنس کے دائرے پر دبائیں اور ہر منڈی کا آج کا ریٹ دیکھیں۔" },
    picture: "products",
  },
  {
    id: "cards",
    where: BYPRODUCTS,
    title: { en: "One card per by-product", ur: "ہر ضمنی مصنوع کا ایک کارڈ" },
    line: { en: "Flour, bran, maida…: today's average rate for each, side by side.", ur: "آٹا، چوکر، میدہ…: ہر ایک کا آج کا اوسط ریٹ، ایک ساتھ۔" },
    picture: "cards",
  },
  {
    id: "filters",
    where: BYPRODUCTS,
    title: { en: "Pick the rate type", ur: "ریٹ کی قسم چنیں" },
    line: { en: "Mandi, Wholesale or Stock rate: every card follows your pick.", ur: "منڈی، ہول سیل یا اسٹاک ریٹ: ہر کارڈ آپ کے انتخاب کے مطابق بدلے گا۔" },
    picture: "filter",
  },
  {
    id: "call",
    where: HOME,
    title: { en: "Call us", ur: "ہمیں کال کریں" },
    line: { en: "A question, or no rate for your mandi? Tap the phone at the top and call our team on any of three numbers.", ur: "کوئی سوال ہو یا اپنی منڈی کا ریٹ نہ ملے؟ اوپر فون کا نشان دبائیں اور تین میں سے کسی بھی نمبر پر ہماری ٹیم کو کال کریں۔" },
    picture: "call",
  },
  {
    id: "voice",
    where: HOME,
    title: { en: "Listen in your language", ur: "اپنی زبان میں سنیں" },
    line: { en: "Turn Voice on and the app reads rates and screens aloud.", ur: "آواز آن کریں، ایپ ریٹ اور اسکرین پڑھ کر سنائے گی۔" },
    picture: "voice",
  },
  {
    id: "videos",
    where: VIDEOS,
    title: { en: "Short videos", ur: "مختصر ویڈیوز" },
    line: { en: "Farming tips and mandi stories; swipe up for the next one.", ur: "کاشتکاری کے مشورے اور منڈی کی کہانیاں؛ اگلی کے لیے اوپر سوائپ کریں۔" },
    picture: "video",
  },
  {
    id: "mini-player",
    where: VIDEOS,
    title: { en: "Keep watching", ur: "دیکھتے رہیں" },
    line: { en: "Leave the videos and the one playing carries on in a small window.", ur: "ویڈیوز سے نکلیں، چلتی ویڈیو ایک چھوٹی کھڑکی میں چلتی رہے گی۔" },
    picture: "mini",
  },
  {
    id: "trial",
    where: ACCOUNT,
    title: { en: "Try it free first", ur: "پہلے مفت آزمائیں" },
    line: { en: "Every product starts with a free trial; pay only if it helps.", ur: "ہر جنس مفت آزمائش سے شروع ہوتی ہے؛ فائدہ ہو تو ہی ادائیگی کریں۔" },
    picture: "trial",
  },
  {
    id: "pay",
    where: ACCOUNT,
    title: { en: "Pay your way", ur: "اپنے طریقے سے ادائیگی" },
    line: { en: "JazzCash, Easypaisa or a bank card, from your phone.", ur: "جاز کیش، ایزی پیسہ یا بینک کارڈ، اپنے فون سے۔" },
    picture: "pay",
  },
];
