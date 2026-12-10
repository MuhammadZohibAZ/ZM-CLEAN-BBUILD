// Mandi news: Ops' bulletin on one by-product at one mandi (about every second week), the "Zarai Mandi New
// Maize Update, Chishtian" message. The figures come from the approved reports (Fill from reports); the English
// and Urdu texts are written from them in the house style and can be edited before publishing. Customers read
// the text in their app language, as an article on that by-product's rates screen (GET /bulletins).
import { useEffect, useMemo, useState } from "react"
import { api } from "../api"
import { PageHead } from "../AdminApp"
import { Button, Field, Notice, Pill, day, rs, useAction, useLoad, when } from "../ui"
import { DATA_NAMES_URDU } from "../../customer-face/shared/i18n/dataNamesUrdu"

type Facts = {
  rate_min: number | null; rate_max: number | null; rate_type?: string | null; unit_kg?: number | null; moisture: string | null
  arrivals: number | null; bag_kg: number | null; week_arrivals: number | null
  top_buyer: string | null; top_buyer_ur: string | null; top_seller: string | null; top_seller_ur: string | null
  outlook: { change: number; days_from: number | null; days_to: number | null; target: number | null; reason: string | null; reason_ur: string | null } | null
}
type Bulletin = {
  id: number; by_product: string; by_product_ur: string | null; mandi: string; mandi_ur: string | null; province: string | null; province_ur: string | null
  date: string; headline_en: string | null; headline_ur: string | null; text_en: string | null; text_ur: string | null; facts: Facts
  hidden: boolean; created_at: string; created_by_name?: string | null
}
type Prefill = { mandi: string; province: string | null; date: string; rate_type: string | null; rate_min: number; rate_max: number; moisture: string | null; arrivals: number | null; bag_kg: number | null; week_arrivals: number | null } | null
type MandiOption = { mandi: string; district: string | null; province: string | null; date: string; min: number; max: number }

const PROVINCE_UR: Record<string, string> = { Punjab: "پنجاب", Sindh: "سندھ", KPK: "خیبر پختونخوا", "Khyber Pakhtunkhwa": "خیبر پختونخوا", Balochistan: "بلوچستان", "Gilgit-Baltistan": "گلگت بلتستان", AJK: "آزاد کشمیر", Islamabad: "اسلام آباد" }
const MONTH_UR = ["جنوری", "فروری", "مارچ", "اپریل", "مئی", "جون", "جولائی", "اگست", "ستمبر", "اکتوبر", "نومبر", "دسمبر"]
const MONTH_EN = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]
/** Why the rate may move; the Urdu reads after "… کی وجہ سے". */
const REASONS: [string, string, string][] = [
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

const n = (v: string) => (v.trim() === "" || !Number.isFinite(Number(v)) ? null : Number(v))
const fmt = (v: number) => Math.round(v).toLocaleString("en-US")
const ordinal = (d: number) => `${d}${d % 10 === 1 && d !== 11 ? "st" : d % 10 === 2 && d !== 12 ? "nd" : d % 10 === 3 && d !== 13 ? "rd" : "th"}`
const parts = (iso: string) => { const [y, m, d] = iso.split("-").map(Number); return { y, m, d } }
const dateEn = (iso: string) => { const { y, m, d } = parts(iso); return `${ordinal(d)} ${MONTH_EN[m - 1]} ${y}` }
const dateUr = (iso: string) => { const { y, m, d } = parts(iso); return `${d} ${MONTH_UR[m - 1]} ${y}` }
const range = (s: string) => s.replace(/\s*%\s*/g, "").split(/\s*[-–]\s*/).filter(Boolean)
const pkToday = () => new Date(Date.now() + 5 * 3600e3).toISOString().slice(0, 10)

const EMPTY = {
  by_product: "", name_en: "", name_ur: "", mandi: "", mandi_ur: "", province: "", province_ur: "", date: pkToday(),
  rate_min: "", rate_max: "", moisture: "", arrivals: "", bag_kg: "", week_arrivals: "",
  top_buyer: "", top_buyer_ur: "", top_seller: "", top_seller_ur: "",
  change: "", days_from: "", days_to: "", reason: "", reason_en_text: "", reason_ur_text: "",
}
type Form = typeof EMPTY

/** The bulletin in the house style (the WhatsApp "New Maize Update" message), from the form. */
function write(f: Form) {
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

export function NewsPage() {
  const byProducts = useLoad<string[]>("/admin/outlook-byproducts")
  const [f, setF] = useState<Form>(EMPTY)
  const [editing, setEditing] = useState<number | null>(null)
  // Texts the editor changed by hand are no longer rewritten from the fields.
  const [own, setOwn] = useState<{ text_en?: string; text_ur?: string; headline_en?: string; headline_ur?: string }>({})
  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF((x) => ({ ...x, [k]: e.target.value }))
  const known = (byProducts.data ?? []).find((b) => b.toLowerCase() === f.by_product.trim().toLowerCase()) ?? null
  const mandis = useLoad<MandiOption[]>(known ? `/admin/outlook-mandis?by_product=${encodeURIComponent(known)}` : null)
  const list = useLoad<Bulletin[]>("/admin/bulletins")
  const act = useAction()
  const [done, setDone] = useState<string | null>(null)
  const [filter, setFilter] = useState("")

  // a by-product picked: its names in the text, in both languages
  useEffect(() => {
    if (!known || editing) return
    setF((x) => ({ ...x, name_en: x.name_en || known, name_ur: x.name_ur || DATA_NAMES_URDU[known] || "" }))
  }, [known, editing])

  const fill = async () => {
    if (!known || !f.mandi.trim()) return
    await act.run("fill", async () => {
      const p = await api<Prefill>("GET", `/admin/bulletin-prefill?by_product=${encodeURIComponent(known)}&mandi=${encodeURIComponent(f.mandi.trim())}`)
      if (!p) throw new Error(`No reports for ${known} at ${f.mandi.trim()} in the last 4 months: type the figures.`)
      setF((x) => ({
        ...x, mandi: p.mandi, mandi_ur: x.mandi_ur || DATA_NAMES_URDU[p.mandi] || DATA_NAMES_URDU[p.mandi.replace(/\s*mandi$/i, "")] || "",
        province: p.province ?? x.province, province_ur: x.province_ur || PROVINCE_UR[p.province ?? ""] || "",
        date: p.date, rate_min: String(Math.round(p.rate_min)), rate_max: String(Math.round(p.rate_max)), moisture: p.moisture ?? "",
        arrivals: p.arrivals ? String(p.arrivals) : "", bag_kg: p.bag_kg ? String(p.bag_kg) : "", week_arrivals: p.week_arrivals ? String(p.week_arrivals) : "",
      }))
    })
  }

  const gen = useMemo(() => write(f), [f])
  const texts = {
    text_en: own.text_en ?? gen.text_en, text_ur: own.text_ur ?? gen.text_ur,
    headline_en: own.headline_en ?? gen.headline_en, headline_ur: own.headline_ur ?? gen.headline_ur,
  }
  const lo = n(f.rate_min), hi = n(f.rate_max)
  const valid = !!f.by_product.trim() && !!f.mandi.trim() && /^\d{4}-\d{2}-\d{2}$/.test(f.date) && !!(texts.text_en || texts.text_ur) && !(lo != null && hi != null && hi < lo)

  const body = () => ({
    by_product: known ?? f.by_product.trim(), by_product_ur: f.name_ur.trim() || null,
    mandi: f.mandi.trim(), mandi_ur: f.mandi_ur.trim() || null, province: f.province.trim() || null, province_ur: f.province_ur.trim() || null,
    date: f.date, ...texts,
    facts: {
      rate_min: lo, rate_max: hi, unit_kg: 40, moisture: f.moisture.trim() || null,
      arrivals: n(f.arrivals), bag_kg: n(f.bag_kg), week_arrivals: n(f.week_arrivals),
      top_buyer: f.top_buyer.trim() || null, top_buyer_ur: f.top_buyer_ur.trim() || null,
      top_seller: f.top_seller.trim() || null, top_seller_ur: f.top_seller_ur.trim() || null,
      outlook: n(f.change) ? { change: n(f.change), days_from: n(f.days_from), days_to: n(f.days_to), target: gen.target, reason: gen.why || null, reason_ur: gen.whyUr || null } : null,
    },
  })

  const publish = async (e: React.FormEvent) => {
    e.preventDefault()
    setDone(null)
    const ok = await act.run("send", async () => {
      if (editing) await api("PUT", `/admin/bulletins/${editing}`, body())
      else await api("POST", "/admin/bulletins", body())
    })
    if (ok) {
      setDone(editing ? "Saved. Customers see the corrected bulletin." : `Published. Customers see it on the ${known ?? f.by_product} rates screen, in their app language.`)
      setF({ ...EMPTY, by_product: f.by_product, name_en: f.name_en, name_ur: f.name_ur })
      setOwn({})
      setEditing(null)
      list.reload()
    }
  }

  const edit = (b: Bulletin) => {
    const x = b.facts ?? ({} as Facts)
    const o = x.outlook
    const preset = o?.reason ? REASONS.find((r) => r[1] === o.reason) : null
    setEditing(b.id)
    setDone(null)
    setF({
      by_product: b.by_product, name_en: b.by_product, name_ur: b.by_product_ur ?? "", mandi: b.mandi, mandi_ur: b.mandi_ur ?? "",
      province: b.province ?? "", province_ur: b.province_ur ?? "", date: b.date,
      rate_min: x.rate_min != null ? String(x.rate_min) : "", rate_max: x.rate_max != null ? String(x.rate_max) : "", moisture: x.moisture ?? "",
      arrivals: x.arrivals != null ? String(x.arrivals) : "", bag_kg: x.bag_kg != null ? String(x.bag_kg) : "", week_arrivals: x.week_arrivals != null ? String(x.week_arrivals) : "",
      top_buyer: x.top_buyer ?? "", top_buyer_ur: x.top_buyer_ur ?? "", top_seller: x.top_seller ?? "", top_seller_ur: x.top_seller_ur ?? "",
      change: o?.change != null ? String(o.change) : "", days_from: o?.days_from != null ? String(o.days_from) : "", days_to: o?.days_to != null ? String(o.days_to) : "",
      reason: o?.reason ? (preset ? preset[0] : "other") : "", reason_en_text: preset ? "" : o?.reason ?? "", reason_ur_text: preset ? "" : o?.reason_ur ?? "",
    })
    // the published texts stay as they are unless the editor writes them again
    setOwn({ text_en: b.text_en ?? "", text_ur: b.text_ur ?? "", headline_en: b.headline_en ?? "", headline_ur: b.headline_ur ?? "" })
    window.scrollTo({ top: 0, behavior: "smooth" })
  }

  const shown = (list.data ?? []).filter((b) => !filter || `${b.by_product} ${b.mandi}`.toLowerCase().includes(filter.toLowerCase()))

  return (
    <>
      <PageHead
        title="Mandi news"
        sub="A bulletin on one by-product at one mandi (about every second week). Customers read it in their app language, as news on that by-product's rates screen."
      />
      <form className="zm-card" onSubmit={publish}>
        {editing && <Notice>Editing bulletin #{editing}. <Button type="button" tone="plain" onClick={() => { setEditing(null); setF(EMPTY); setOwn({}) }}>Cancel</Button></Notice>}
        <div className="zm-grid2">
          <Field label="By-product" hint={f.by_product && !known ? "Not a by-product the app knows. Pick one from the list." : undefined}>
            <input required list="zm-nw-bp" value={f.by_product} onChange={(e) => setF((x) => ({ ...x, by_product: e.target.value, name_en: "", name_ur: "", mandi: "" }))} placeholder="e.g. Maize - Grade A" />
            <datalist id="zm-nw-bp">{(byProducts.data ?? []).map((b) => <option key={b} value={b} />)}</datalist>
          </Field>
          <Field label="Mandi" hint={known ? `${mandis.data?.length ?? 0} mandis reported it in the last 60 days` : undefined}>
            <div className="zm-row">
              <input required list="zm-nw-mandi" value={f.mandi} onChange={set("mandi")} placeholder="e.g. Chishtian" disabled={!f.by_product.trim()} style={{ flex: 1 }} />
              <Button type="button" tone="plain" busy={act.busy === "fill"} disabled={!known || !f.mandi.trim()} onClick={fill}>Fill from reports</Button>
            </div>
            <datalist id="zm-nw-mandi">{(mandis.data ?? []).map((m) => <option key={m.mandi} value={m.mandi}>{`${m.district ?? ""} · ${rs(m.min)}–${Math.round(m.max)} · ${m.date}`}</option>)}</datalist>
          </Field>
        </div>
        <div className="zm-grid2">
          <Field label="Name in the text (English)" hint="As readers say it, e.g. New Maize"><input value={f.name_en} onChange={set("name_en")} /></Field>
          <Field label="Name in the text (Urdu)" hint="e.g. نئی مکئی"><input dir="rtl" value={f.name_ur} onChange={set("name_ur")} /></Field>
          <Field label="Mandi (Urdu)"><input dir="rtl" value={f.mandi_ur} onChange={set("mandi_ur")} placeholder="چشتیاں" /></Field>
          <Field label="Province"><div className="zm-row"><input value={f.province} onChange={(e) => setF((x) => ({ ...x, province: e.target.value, province_ur: PROVINCE_UR[e.target.value] ?? x.province_ur }))} placeholder="Punjab" style={{ flex: 1 }} /><input dir="rtl" value={f.province_ur} onChange={set("province_ur")} placeholder="پنجاب" style={{ flex: 1 }} /></div></Field>
        </div>

        <h3 style={{ margin: "14px 0 8px" }}>The figures</h3>
        <div className="zm-grid2">
          <Field label="Day"><input required type="date" value={f.date} onChange={set("date")} /></Field>
          <Field label="Rate per 40 kg: lowest – highest (Rs)" hint={lo != null && hi != null && hi < lo ? "Highest can't be below lowest" : undefined}>
            <div className="zm-row"><input type="number" min={0} value={f.rate_min} onChange={set("rate_min")} placeholder="2400" style={{ flex: 1 }} /><input type="number" min={0} value={f.rate_max} onChange={set("rate_max")} placeholder="2650" style={{ flex: 1 }} /></div>
          </Field>
          <Field label="Moisture % (optional)"><input value={f.moisture} onChange={set("moisture")} placeholder="12-16" /></Field>
          <Field label="Arrivals today: bags, bag size kg (optional)">
            <div className="zm-row"><input type="number" min={0} value={f.arrivals} onChange={set("arrivals")} placeholder="250" style={{ flex: 1 }} /><input type="number" min={0} value={f.bag_kg} onChange={set("bag_kg")} placeholder="50" style={{ flex: 1 }} /></div>
          </Field>
          <Field label="Arrivals last week: bags (optional)"><input type="number" min={0} value={f.week_arrivals} onChange={set("week_arrivals")} placeholder="1000" /></Field>
        </div>
        <div className="zm-grid2">
          <Field label="Largest buyer last week (optional)"><div className="zm-row"><input value={f.top_buyer} onChange={set("top_buyer")} placeholder="Khaleel ur Rehman & Co." style={{ flex: 1 }} /><input dir="rtl" value={f.top_buyer_ur} onChange={set("top_buyer_ur")} placeholder="خلیل الرحمن اینڈ کو" style={{ flex: 1 }} /></div></Field>
          <Field label="Major seller (optional)"><div className="zm-row"><input value={f.top_seller} onChange={set("top_seller")} placeholder="Mian Al Habib Corporation" style={{ flex: 1 }} /><input dir="rtl" value={f.top_seller_ur} onChange={set("top_seller_ur")} placeholder="میاں الحبیب کارپوریشن" style={{ flex: 1 }} /></div></Field>
        </div>

        <h3 style={{ margin: "14px 0 8px" }}>Outlook (optional)</h3>
        <div className="zm-grid2">
          <Field label="Rate may change by (Rs per 40 kg, minus for a fall)" hint={gen.target ? `Customers read: may ${Number(f.change) > 0 ? "reach" : "fall to"} about Rs ${fmt(gen.target)}` : undefined}>
            <input type="number" value={f.change} onChange={set("change")} placeholder="200" />
          </Field>
          <Field label="Over the next … days"><div className="zm-row"><input type="number" min={1} value={f.days_from} onChange={set("days_from")} placeholder="10" style={{ flex: 1 }} /><span>to</span><input type="number" min={1} value={f.days_to} onChange={set("days_to")} placeholder="15" style={{ flex: 1 }} /></div></Field>
          <Field label="Because of">
            <select value={f.reason} onChange={set("reason")}>
              <option value="">No reason</option>
              {REASONS.map(([k, en]) => <option key={k} value={k}>{en}</option>)}
            </select>
          </Field>
        </div>
        {f.reason === "other" && (
          <div className="zm-grid2">
            <Field label="Reason (English), reads after “due to”"><input value={f.reason_en_text} onChange={set("reason_en_text")} /></Field>
            <Field label="Reason (Urdu), reads before “کی وجہ سے”"><input dir="rtl" value={f.reason_ur_text} onChange={set("reason_ur_text")} /></Field>
          </div>
        )}

        <h3 style={{ margin: "14px 0 4px" }}>The bulletin</h3>
        <p className="zm-muted" style={{ margin: "0 0 8px", fontSize: 13 }}>
          Written from the figures above. Edit freely: an edited text is kept as you wrote it.{" "}
          {Object.keys(own).length > 0 && <Button type="button" tone="plain" onClick={() => setOwn({})}>Write again from the figures</Button>}
        </p>
        <div className="zm-grid2">
          <Field label="Headline (English)"><input value={texts.headline_en} onChange={(e) => setOwn((o) => ({ ...o, headline_en: e.target.value }))} /></Field>
          <Field label="Headline (Urdu)"><input dir="rtl" value={texts.headline_ur} onChange={(e) => setOwn((o) => ({ ...o, headline_ur: e.target.value }))} /></Field>
          <Field label="English (customers using the app in English)"><textarea rows={8} value={texts.text_en} onChange={(e) => setOwn((o) => ({ ...o, text_en: e.target.value }))} /></Field>
          <Field label="Urdu (customers using the app in Urdu)"><textarea rows={8} dir="rtl" style={{ fontFamily: "'Noto Nastaliq Urdu', serif", lineHeight: 2 }} value={texts.text_ur} onChange={(e) => setOwn((o) => ({ ...o, text_ur: e.target.value }))} /></Field>
        </div>
        {act.error && <Notice tone="bad">{act.error}</Notice>}
        {done && <Notice tone="good">{done}</Notice>}
        <div className="zm-row">
          <Button type="submit" busy={act.busy === "send"} disabled={!valid}>{editing ? "Save changes" : "Publish to customer app"}</Button>
          <Button type="button" tone="plain" disabled={!texts.text_en && !texts.text_ur} onClick={() => navigator.clipboard?.writeText(`${texts.text_ur}\n\n${texts.text_en}`)}>Copy for WhatsApp</Button>
        </div>
      </form>

      <PageHead title="Published" right={<input placeholder="Filter by by-product or mandi" value={filter} onChange={(e) => setFilter(e.target.value)} style={{ width: 240 }} />} />
      <div className="zm-card">
        {shown.length === 0 && <p className="zm-muted" style={{ margin: 0 }}>{list.loading ? "Loading…" : "Nothing yet."}</p>}
        <table>
          <tbody>
            {shown.map((b) => (
              <tr key={b.id} style={{ opacity: b.hidden ? 0.5 : 1 }}>
                <td>
                  <b>{b.by_product}</b> · {b.mandi} <span className="zm-muted">· {day(b.date)}</span>
                  <div style={{ fontSize: 13 }}>{b.headline_en ?? b.headline_ur}</div>
                  <div className="zm-row" style={{ gap: 6, marginTop: 4 }}>
                    {b.text_en && <Pill tone="plain">English</Pill>}
                    {b.text_ur && <Pill tone="plain">اردو</Pill>}
                    {b.hidden && <Pill tone="warn">Hidden</Pill>}
                  </div>
                </td>
                <td className="zm-muted" style={{ whiteSpace: "nowrap" }}>{when(b.created_at)}{b.created_by_name ? ` · ${b.created_by_name}` : ""}</td>
                <td style={{ width: 150 }}>
                  <div className="zm-row">
                    <Button tone="plain" onClick={() => edit(b)}>Edit</Button>
                    <Button tone="plain" busy={act.busy === `h${b.id}`} onClick={() => act.run(`h${b.id}`, async () => { await api("PATCH", `/admin/updates/${b.id}`, { hidden: !b.hidden }); list.reload() })}>
                      {b.hidden ? "Show" : "Hide"}
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}
