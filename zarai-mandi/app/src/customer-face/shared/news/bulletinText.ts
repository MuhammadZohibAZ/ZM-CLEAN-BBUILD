// The mandi news bulletin text in the house style (the WhatsApp "Zarai Mandi New Maize Update, Chishtian"
// message), in English and Urdu, from its figures. Used by the Admin Panel (Mandi news) and by the customer app,
// which writes the same text from the day's mandi updates where Ops has not published one.

export const PROVINCE_UR: Record<string, string> = { Punjab: "پنجاب", Sindh: "سندھ", KPK: "خیبر پختونخوا", "Khyber Pakhtunkhwa": "خیبر پختونخوا", Balochistan: "بلوچستان", "Gilgit-Baltistan": "گلگت بلتستان", AJK: "آزاد کشمیر", Islamabad: "اسلام آباد" }
const MONTH_UR = ["جنوری", "فروری", "مارچ", "اپریل", "مئی", "جون", "جولائی", "اگست", "ستمبر", "اکتوبر", "نومبر", "دسمبر"]
const MONTH_EN = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]
/** Why the rate may move; the Urdu reads after "… کی وجہ سے". */
export const REASONS: [string, string, string][] = [
  ["arrivals-down-demand-up", "lower arrivals and higher demand", "آمد کم اور طلب زیادہ ہونے"],
  ["arrivals-up-demand-down", "higher arrivals and lower demand", "آمد زیادہ اور طلب کم ہونے"],
  ["arrivals-down", "lower arrivals", "آمد کم ہونے"],
  ["arrivals-up", "higher arrivals", "آمد زیادہ ہونے"],
  ["demand-up", "higher demand", "طلب زیادہ ہونے"],
  ["demand-down", "lower demand", "طلب کم ہونے"],
  ["mills-up", "more buying by mills", "ملوں کی زیادہ خریداری"],
  ["export", "export demand", "برآمدی طلب"],
  ["weather", "the weather", "موسم"],
  ["other", "Other (write it)", ""],
]

export const n = (v: string) => (v.trim() === "" || !Number.isFinite(Number(v)) ? null : Number(v))
export const fmt = (v: number) => Math.round(v).toLocaleString("en-US")
const ordinal = (d: number) => `${d}${d % 10 === 1 && d !== 11 ? "st" : d % 10 === 2 && d !== 12 ? "nd" : d % 10 === 3 && d !== 13 ? "rd" : "th"}`
const parts = (iso: string) => { const [y, m, d] = iso.split("-").map(Number); return { y, m, d } }
const dateEn = (iso: string) => { const { y, m, d } = parts(iso); return `${ordinal(d)} ${MONTH_EN[m - 1]} ${y}` }
const dateUr = (iso: string) => { const { y, m, d } = parts(iso); return `${d} ${MONTH_UR[m - 1]} ${y}` }
const range = (s: string) => s.replace(/\s*%\s*/g, "").split(/\s*[-–]\s*/).filter(Boolean)
export const pkToday = () => new Date(Date.now() + 5 * 3600e3).toISOString().slice(0, 10)

/** The figures a bulletin is written from; every field is the text typed in the form ("" = not given). */
export type BulletinForm = {
  by_product: string; name_en: string; name_ur: string; mandi: string; mandi_ur: string; province: string; province_ur: string; date: string
  rate_min: string; rate_max: string; moisture: string; arrivals: string; bag_kg: string; week_arrivals: string
  top_buyer: string; top_buyer_ur: string; top_seller: string; top_seller_ur: string
  change: string; days_from: string; days_to: string; reason: string; reason_en_text: string; reason_ur_text: string
}

/** The bulletin in the house style (the WhatsApp "New Maize Update" message), from the form. */
export function writeBulletin(f: BulletinForm) {
  const lo = n(f.rate_min), hi = n(f.rate_max), arr = n(f.arrivals), bag = n(f.bag_kg), wk = n(f.week_arrivals), ch = n(f.change)
  const df = n(f.days_from), dt = n(f.days_to)
  const name = f.name_en.trim() || f.by_product.trim()
  const nameUr = f.name_ur.trim() || name
  const place = [f.mandi.trim(), f.province.trim()].filter(Boolean).join(", ")
  const placeUr = [f.mandi_ur.trim() || f.mandi.trim(), f.province_ur.trim() || f.province.trim()].filter(Boolean).join("، ")
  const m = range(f.moisture)
  const preset = REASONS.find((r) => r[0] === f.reason)
  const why = f.reason === "other" ? f.reason_en_text.trim() : preset?.[1] ?? ""
  const whyUr = f.reason === "other" ? f.reason_ur_text.trim() : preset?.[2] ?? ""
  const target = ch != null && hi != null ? hi + ch : null
  const bagEn = bag ? ` (${bag} kg)` : "", bagUr = bag ? ` (${bag} کلو)` : ""
  const days = df && dt ? `${df} to ${dt}` : df || dt ? `${df || dt}` : null
  const daysUr = df && dt ? `${df} سے ${dt}` : df || dt ? `${df || dt}` : null

  const en: string[] = []
  const ur: string[] = []
  if (lo != null && hi != null) {
    en.push(`Today, ${dateEn(f.date)}, the ${name.toLowerCase()} rate in ${place} stayed at Rs. ${fmt(lo)} - ${fmt(hi)}/40 kg${m.length ? `, with moisture at ${m.join(" - ")}%` : ""}.`)
    ur.push(`آج، ${dateUr(f.date)} کو ${placeUr} میں ${nameUr} کا ریٹ ${fmt(lo)} سے ${fmt(hi)} روپے فی 40 کلو رہا${m.length ? `، جبکہ نمی کی شرح ${m.join(" سے ")} فیصد رہی` : ""}۔`)
  }
  if (arr) {
    en.push(`Around ${fmt(arr)} bags${bagEn} arrivals were recorded in the market today.`)
    ur.push(`آج منڈی میں تقریباً ${fmt(arr)} بوریاں${bagUr} کی آمد ریکارڈ کی گئی۔`)
  }
  if (wk) {
    en.push(`Last week, around ${fmt(wk)} bags${bagEn} arrived in the market.`)
    ur.push(`گزشتہ ہفتے منڈی میں تقریباً ${fmt(wk)} بوریاں${bagUr} کی آمد ہوئی۔`)
  }
  const buyer = f.top_buyer.trim(), seller = f.top_seller.trim()
  if (buyer || seller) {
    en.push(
      buyer && seller ? `${buyer} were the largest buyers last week while ${seller} was the major seller.`
        : buyer ? `${buyer} were the largest buyers last week.` : `${seller} was the major seller last week.`,
    )
    const bu = f.top_buyer_ur.trim() || buyer, su = f.top_seller_ur.trim() || seller
    ur.push(
      buyer && seller ? `گزشتہ ہفتے کے سب سے زیادہ خریدار ${bu} رہے، جبکہ بڑے فروخت کنندہ ${su} رہے۔`
        : buyer ? `گزشتہ ہفتے کے سب سے زیادہ خریدار ${bu} رہے۔` : `گزشتہ ہفتے کے بڑے فروخت کنندہ ${su} رہے۔`,
    )
  }
  if (ch) {
    const up = ch > 0
    en.push(
      `According to the current market situation, the rate may ${up ? "increase" : "decrease"} by around Rs. ${fmt(Math.abs(ch))}${days ? ` over the next ${days} days` : ""}${why ? ` due to ${why}` : ""}.` +
        (target ? ` The ${name.toLowerCase()} rate may ${up ? "reach" : "fall to"} around Rs. ${fmt(target)}/40 kg.` : ""),
    )
    ur.push(
      `موجودہ صورتحال کے مطابق${daysUr ? ` آئندہ ${daysUr} دن میں` : ""}${whyUr ? ` ${whyUr} کی وجہ سے` : ""} ریٹ میں تقریباً ${fmt(Math.abs(ch))} روپے کا ${up ? "اضافہ" : "کمی"} ہو سکتا ہے` +
        (target ? `، اور ${nameUr} کا ریٹ ${up ? "بڑھ" : "کم ہو"} کر تقریباً ${fmt(target)} روپے فی 40 کلو تک جا سکتا ہے۔` : "۔"),
    )
  }
  const headEn = lo != null && hi != null
    ? `${name} at Rs ${fmt(lo)}–${fmt(hi)} in ${f.mandi.trim()}${target ? `; may ${ch! > 0 ? "reach" : "fall to"} Rs ${fmt(target)}` : ""}`
    : `${name} update, ${f.mandi.trim()}`
  const headUr = lo != null && hi != null
    ? `${f.mandi_ur.trim() || f.mandi.trim()} میں ${nameUr} ${fmt(lo)} سے ${fmt(hi)} روپے${target ? `، ریٹ ${fmt(target)} روپے تک جا سکتا ہے` : ""}`
    : `${nameUr} اپڈیٹ، ${f.mandi_ur.trim() || f.mandi.trim()}`
  return { text_en: en.join(" "), text_ur: ur.join(" "), headline_en: headEn, headline_ur: headUr, why, whyUr, target }
}

