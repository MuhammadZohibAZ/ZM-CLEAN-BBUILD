// Mandi outlook: Ops' expected price for next week, per by-product and mandi, from what the reps
// tell them on the phone. The customer app shows the newest one per mandi in its mandi updates
// (GET /outlooks), with the change against that mandi's latest rate.
import { useMemo, useState } from "react"
import { api } from "../api"
import { PageHead } from "../AdminApp"
import { Button, Field, Notice, Pill, rs, day, when, useAction, useLoad } from "../ui"

type Outlook = {
  id: number
  by_product: string
  mandi: string
  price_min: number
  price_max: number
  rate_type: string | null
  reason: string | null
  reason_ur: string | null
  top_buyer: string | null
  hidden: boolean
  created_at: string
  created_by_name: string | null
}
type MandiOption = { mandi: string; district: string | null; province: string | null; date: string; price_type: string | null; min: number; max: number }

/** Reasons Ops hears most, in both languages, so the customer app can show either. */
const REASONS: [string, string, string][] = [
  ["demand", "Demand is rising", "طلب بڑھ رہی ہے"],
  ["demand-down", "Demand is slowing", "طلب کم ہو رہی ہے"],
  ["arrivals-up", "More crop arriving", "منڈی میں آمد بڑھ رہی ہے"],
  ["arrivals-down", "Less crop arriving", "منڈی میں آمد کم ہو رہی ہے"],
  ["mills", "Mills are buying more", "ملیں زیادہ خرید رہی ہیں"],
  ["mills-down", "Mills are buying less", "ملیں کم خرید رہی ہیں"],
  ["export", "Export demand", "برآمدی طلب"],
  ["weather", "Weather", "موسم"],
  ["other", "Other (write it)", ""],
]

export function OutlookPage() {
  const byProducts = useLoad<string[]>("/admin/outlook-byproducts")
  const [f, setF] = useState({ by_product: "", mandi: "", price_min: "", price_max: "", reason: "", reason_text: "", reason_ur_text: "", top_buyer: "" })
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF((x) => ({ ...x, [k]: e.target.value }))
  const known = (byProducts.data ?? []).find((b) => b.toLowerCase() === f.by_product.trim().toLowerCase()) ?? null
  const mandis = useLoad<MandiOption[]>(known ? `/admin/outlook-mandis?by_product=${encodeURIComponent(known)}` : null)
  const list = useLoad<Outlook[]>("/admin/outlooks")
  const [filter, setFilter] = useState("")
  const act = useAction()
  const [sent, setSent] = useState<Outlook | null>(null)
  const [copied, setCopied] = useState(false)

  const ref = (mandis.data ?? []).find((m) => m.mandi.toLowerCase() === f.mandi.trim().toLowerCase()) ?? null
  const min = Number(f.price_min), max = Number(f.price_max)
  const valid = min > 0 && max >= min
  const change = ref && valid ? Math.round((min + max) / 2 - (ref.min + ref.max) / 2) : null
  const preset = REASONS.find((r) => r[0] === f.reason)
  const reason = f.reason === "other" ? f.reason_text.trim() : preset?.[1] ?? ""
  const reasonUr = f.reason === "other" ? f.reason_ur_text.trim() : preset?.[2] ?? ""

  const publish = async (e: React.FormEvent) => {
    e.preventDefault()
    setSent(null)
    setCopied(false)
    let made: Outlook | null = null
    const ok = await act.run("send", async () => {
      made = await api<Outlook>("POST", "/admin/outlooks", {
        by_product: known ?? f.by_product.trim(), mandi: ref?.mandi ?? f.mandi.trim(),
        price_min: min, price_max: max, rate_type: ref?.price_type ?? null,
        reason: reason || null, reason_ur: reasonUr || null, top_buyer: f.top_buyer.trim() || null,
      })
    })
    if (ok && made) {
      setSent(made)
      setF((x) => ({ ...x, mandi: "", price_min: "", price_max: "", reason: "", reason_text: "", reason_ur_text: "", top_buyer: "" }))
      list.reload()
    }
  }

  const shown = useMemo(
    () => (list.data ?? []).filter((o) => !filter || `${o.by_product} ${o.mandi}`.toLowerCase().includes(filter.toLowerCase())),
    [list.data, filter],
  )

  return (
    <>
      <PageHead
        title="Mandi outlook"
        sub="Next week's expected price for one by-product at one mandi. Customers see it in the mandi updates on the rates screen, with the change from today's rate."
      />
      <form className="zm-card" onSubmit={publish}>
        <div className="zm-grid2">
          <Field label="By-product" hint={f.by_product && !known ? "Not a by-product the app knows. Pick one from the list." : undefined}>
            <input required list="zm-ol-bp" value={f.by_product} onChange={(e) => setF((x) => ({ ...x, by_product: e.target.value, mandi: "" }))} placeholder="e.g. Paddy 1509" />
            <datalist id="zm-ol-bp">{(byProducts.data ?? []).map((b) => <option key={b} value={b} />)}</datalist>
          </Field>
          <Field
            label="Mandi"
            hint={known && mandis.data && mandis.data.length === 0 ? "No mandi reported this by-product in the last 60 days. You can still type one." : known ? `${mandis.data?.length ?? 0} mandis reported it in the last 60 days` : undefined}
          >
            <input required list="zm-ol-mandi" value={f.mandi} onChange={set("mandi")} placeholder="e.g. Narowal" disabled={!f.by_product.trim()} />
            <datalist id="zm-ol-mandi">
              {(mandis.data ?? []).map((m) => <option key={m.mandi} value={m.mandi}>{`${m.district ?? ""} · ${rs(m.min)}–${Math.round(m.max)} · ${m.date}`}</option>)}
            </datalist>
          </Field>
        </div>
        {ref && (
          <Notice>
            Latest at {ref.mandi}: <b>{rs(ref.min)} – {Math.round(ref.max).toLocaleString("en-PK")}</b>{ref.price_type ? ` (${ref.price_type})` : ""} on {day(ref.date)}
          </Notice>
        )}
        <div className="zm-grid2">
          <Field label="Next week: lowest expected (Rs)"><input required type="number" min={1} inputMode="numeric" value={f.price_min} onChange={set("price_min")} placeholder={ref ? String(Math.round(ref.min)) : ""} /></Field>
          <Field label="Next week: highest expected (Rs)" hint={f.price_min && f.price_max && !valid ? "Highest can't be below lowest" : undefined}>
            <input required type="number" min={1} inputMode="numeric" value={f.price_max} onChange={set("price_max")} placeholder={ref ? String(Math.round(ref.max)) : ""} />
          </Field>
        </div>
        {change !== null && (
          <p style={{ margin: "0 0 12px" }}>
            Customers will see:{" "}
            <Pill tone={change > 0 ? "good" : change < 0 ? "bad" : "plain"}>
              {change === 0 ? "about the same as now" : `about Rs ${Math.abs(change).toLocaleString("en-PK")} ${change > 0 ? "higher" : "lower"}`}
            </Pill>
          </p>
        )}
        <div className="zm-grid2">
          <Field label="Why (optional)">
            <select value={f.reason} onChange={set("reason")}>
              <option value="">No reason</option>
              {REASONS.map(([k, en]) => <option key={k} value={k}>{en}</option>)}
            </select>
          </Field>
          <Field label="Top buyer this week (optional)"><input value={f.top_buyer} onChange={set("top_buyer")} placeholder="e.g. Randhawa Rice Mill" /></Field>
        </div>
        {f.reason === "other" && (
          <div className="zm-grid2">
            <Field label="Reason (English)"><input required value={f.reason_text} onChange={set("reason_text")} /></Field>
            <Field label="Reason (Urdu)"><input dir="rtl" value={f.reason_ur_text} onChange={set("reason_ur_text")} /></Field>
          </div>
        )}
        {act.error && <Notice tone="bad">{act.error}</Notice>}
        {sent && <SentNotice o={sent} copied={copied} onCopy={() => setCopied(true)} />}
        <Button type="submit" busy={act.busy === "send"} disabled={!valid || !f.mandi.trim() || !f.by_product.trim()}>Publish to customer app</Button>
      </form>

      <PageHead title="Published" right={<input placeholder="Filter by by-product or mandi" value={filter} onChange={(e) => setFilter(e.target.value)} style={{ width: 240 }} />} />
      <div className="zm-card">
        {shown.length === 0 && <p className="zm-muted" style={{ margin: 0 }}>{list.loading ? "Loading…" : "Nothing yet."}</p>}
        <table>
          <tbody>
            {shown.map((o) => (
              <tr key={o.id} style={{ opacity: o.hidden ? 0.5 : 1 }}>
                <td><b>{o.by_product}</b> · {o.mandi}{o.reason && <div className="zm-muted" style={{ fontSize: 12 }}>{o.reason}{o.top_buyer ? ` · Top buyer: ${o.top_buyer}` : ""}</div>}</td>
                <td style={{ whiteSpace: "nowrap" }}>{rs(o.price_min)} – {Math.round(o.price_max).toLocaleString("en-PK")}</td>
                <td className="zm-muted" style={{ whiteSpace: "nowrap" }}>{when(o.created_at)}{o.created_by_name ? ` · ${o.created_by_name}` : ""}</td>
                <td style={{ width: 90 }}>
                  <Button tone="plain" busy={act.busy === `h${o.id}`} onClick={() => act.run(`h${o.id}`, async () => { await api("PATCH", `/admin/updates/${o.id}`, { hidden: !o.hidden }); list.reload() })}>
                    {o.hidden ? "Show" : "Hide"}
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}

/** After publishing: the same outlook as a WhatsApp message, to paste in the groups. */
function SentNotice({ o, copied, onCopy }: { o: Outlook; copied: boolean; onCopy: () => void }) {
  const text = [
    `${o.by_product} – ${o.mandi}`,
    `Next week expected: Rs ${o.price_min.toLocaleString("en-PK")} – ${o.price_max.toLocaleString("en-PK")}`,
    o.reason ? `Why: ${o.reason}` : null,
    o.top_buyer ? `Top buyer: ${o.top_buyer}` : null,
    "Expected price, not guaranteed. Zarai Mandi",
  ].filter(Boolean).join("\n")
  return (
    <Notice tone="good">
      Published. Customers see it in the {o.by_product} mandi updates.
      <pre style={{ whiteSpace: "pre-wrap", margin: "8px 0", fontFamily: "inherit" }}>{text}</pre>
      <Button type="button" tone="plain" onClick={() => navigator.clipboard?.writeText(text).then(onCopy, () => {})}>{copied ? "Copied" : "Copy for WhatsApp"}</Button>
    </Notice>
  )
}
