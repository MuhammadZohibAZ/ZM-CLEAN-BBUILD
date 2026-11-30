// Add a rate straight from the panel (published at once), and every rate that reached customers
// from reps and admins, with "Take down".
import { useMemo, useState } from "react"
import { api, type Commodity, type Place } from "../api"
import { PageHead } from "../AdminApp"
import { Button, Field, Notice, Pill, Tabs, rs, useAction, useLoad, when } from "../ui"

export const RATE_TYPES = ["Mandi Rate", "Wholesale Rate", "Dealer Rate", "Broker Rate", "Retail Rate", "Ex-Mill Rate", "Stock Rate", "Export Rate", "Farm Rate"]
const today = () => new Date(Date.now() + 5 * 3600e3).toISOString().slice(0, 10)

type Published = {
  record_id: number
  rate_id: number
  source: "rep" | "admin"
  record_date: string
  price_type: string
  product: string
  by_product: string
  station: string
  district: string | null
  minimum: number
  maximum: number
  created_at: string
  rep_name: string | null
}

export function AddRatePage({ onChange }: { onChange: () => void }) {
  const commodities = useLoad<Commodity[]>("/commodities")
  const places = useLoad<Place[]>("/locations?kind=mandi")
  const [source, setSource] = useState<"" | "rep" | "admin">("")
  const published = useLoad<Published[]>(`/admin/rates${source ? `?source=${source}` : ""}`)
  const [q, setQ] = useState("")
  const [placeQ, setPlaceQ] = useState("")
  const [form, setForm] = useState({ commodity_id: "", location_id: "", rate_date: today(), rate_type: "Mandi Rate", price_min: "", price_max: "", announce: true })
  const [done, setDone] = useState("")
  const act = useAction()
  const set = (k: keyof typeof form, v: string | boolean) => setForm((f) => ({ ...f, [k]: v }))

  const products = useMemo(() => {
    const s = q.trim().toLowerCase()
    return (commodities.data ?? []).filter((c) => !s || c.name.toLowerCase().includes(s) || c.category.toLowerCase().includes(s)).slice(0, 200)
  }, [commodities.data, q])
  const mandis = useMemo(() => {
    const s = placeQ.trim().toLowerCase()
    return (places.data ?? []).filter((p) => !s || `${p.name} ${p.district ?? ""} ${p.province ?? ""}`.toLowerCase().includes(s))
  }, [places.data, placeQ])

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setDone("")
    const ok = await act.run("add", () =>
      api("POST", "/admin/rates", {
        commodity_id: Number(form.commodity_id),
        location_id: Number(form.location_id),
        rate_date: form.rate_date,
        rate_type: form.rate_type,
        price_min: form.price_min ? Number(form.price_min) : null,
        price_max: form.price_max ? Number(form.price_max) : null,
        announce: form.announce,
      }),
    )
    if (ok) {
      const c = commodities.data?.find((x) => String(x.id) === form.commodity_id)
      const p = places.data?.find((x) => String(x.id) === form.location_id)
      setDone(`${c?.name} at ${p?.name} is live in the customer app.`)
      setForm((f) => ({ ...f, price_min: "", price_max: "" }))
      published.reload()
      onChange()
    }
  }

  const takeDown = (r: Published) =>
    act.run(`down-${r.rate_id}`, async () => {
      if (!confirm(`Take ${r.by_product} at ${r.station} (${r.record_date}) off the apps?`)) return
      await api("DELETE", `/admin/rates/${r.rate_id}`, { reason: "Taken down by the team" })
      published.reload()
      onChange()
    })

  return (
    <>
      <PageHead title="Add a rate" sub="Published at once: customer cards, mandi tables and trend charts show it, and followers are told." />
      <form className="zm-card" onSubmit={submit}>
        <div className="zm-grid2">
          <Field label="Product" hint={`${commodities.data?.length ?? "…"} products`}>
            <input placeholder="Search products…" value={q} onChange={(e) => setQ(e.target.value)} style={{ marginBottom: 6 }} />
            <select required value={form.commodity_id} onChange={(e) => set("commodity_id", e.target.value)} size={6}>
              {products.map((c) => (
                <option key={c.id} value={c.id}>{c.name} · {c.category}</option>
              ))}
            </select>
          </Field>
          <Field label="Mandi" hint={`${places.data?.length ?? "…"} mandis`}>
            <input placeholder="Search mandis, districts…" value={placeQ} onChange={(e) => setPlaceQ(e.target.value)} style={{ marginBottom: 6 }} />
            <select required value={form.location_id} onChange={(e) => set("location_id", e.target.value)} size={6}>
              {mandis.map((p) => (
                <option key={p.id} value={p.id}>{p.name}{p.district && p.district !== p.name ? ` · ${p.district}` : ""}{p.province ? ` · ${p.province}` : ""}</option>
              ))}
            </select>
          </Field>
        </div>
        <div className="zm-grid3">
          <Field label="Date"><input type="date" required value={form.rate_date} max={today()} onChange={(e) => set("rate_date", e.target.value)} /></Field>
          <Field label="Rate type">
            <select value={form.rate_type} onChange={(e) => set("rate_type", e.target.value)}>
              {RATE_TYPES.map((t) => <option key={t}>{t}</option>)}
            </select>
          </Field>
          <div />
          <Field label="Minimum (Rs per 40 kg)"><input type="number" min={1} value={form.price_min} onChange={(e) => set("price_min", e.target.value)} /></Field>
          <Field label="Maximum (Rs per 40 kg)"><input type="number" min={1} value={form.price_max} onChange={(e) => set("price_max", e.target.value)} /></Field>
        </div>
        <label className="zm-row" style={{ marginBottom: 12 }}>
          <input type="checkbox" checked={form.announce} onChange={(e) => set("announce", e.target.checked)} style={{ width: 18 }} />
          Tell customers (notification and "New rate" update in both apps)
        </label>
        {act.error && <Notice tone="bad">{act.error}</Notice>}
        {done && <Notice tone="good">{done}</Notice>}
        <Button type="submit" busy={act.busy === "add"} disabled={!form.commodity_id || !form.location_id || (!form.price_min && !form.price_max)}>Publish rate</Button>
      </form>

      <PageHead title="Rates on the apps from reps and admins" right={<Tabs value={source} onChange={setSource} options={[["", "All"], ["rep", "From reps"], ["admin", "Added here"]]} />} />
      <div className="zm-card" style={{ overflowX: "auto" }}>
        {published.data?.length === 0 && <p className="zm-muted" style={{ margin: 0 }}>None yet.</p>}
        {!!published.data?.length && (
          <table>
            <thead>
              <tr><th>Day</th><th>Product</th><th>Mandi</th><th>Rate type</th><th style={{ textAlign: "right" }}>Price</th><th>From</th><th>Published</th><th /></tr>
            </thead>
            <tbody>
              {published.data.map((r) => (
                <tr key={r.record_id}>
                  <td>{r.record_date}</td>
                  <td><b>{r.by_product}</b> <span className="zm-muted" style={{ fontSize: 12 }}>{r.product}</span></td>
                  <td>{r.station}</td>
                  <td>{r.price_type}</td>
                  <td style={{ textAlign: "right" }}>{rs(r.minimum)}–{Math.round(r.maximum).toLocaleString("en-PK")}</td>
                  <td>{r.source === "rep" ? <Pill>{r.rep_name ?? "Rep"}</Pill> : <Pill tone="good">Admin</Pill>}</td>
                  <td className="zm-muted">{when(r.created_at)}</td>
                  <td><Button tone="bad" busy={act.busy === `down-${r.rate_id}`} onClick={() => takeDown(r)}>Take down</Button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  )
}
