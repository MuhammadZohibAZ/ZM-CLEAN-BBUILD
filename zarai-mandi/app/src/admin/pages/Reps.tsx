// Reps & stations: approve new reps (CNIC check), give them mandis (stations) to report from, block,
// and answer the stations reps ask for.
import { useMemo, useState } from "react"
import { api, fileUrl, type Place } from "../api"
import { PageHead } from "../AdminApp"
import { Button, Field, Notice, Pill, Tabs, useAction, useLoad, when } from "../ui"

type Station = { id: number; location_id: number; location: string; category: string; pay_full: number; pay_partial: number; active: boolean }
type Rep = {
  user_id: number
  name: string
  phone: string | null
  email: string | null
  created_at: string
  city: string | null
  district: string | null
  province: string | null
  status: "pending" | "active" | "blocked"
  code: string | null
  whatsapp: string | null
  wallet: string | null
  wallet_number: string | null
  account_title: string | null
  cnic_front_id: number | null
  cnic_back_id: number | null
  cnic_status: "missing" | "review" | "ok" | "retake"
  cnic_note: string | null
  terms_accepted_at: string | null
  stations: Station[]
  reports: number
}
type Request = { id: number; rep_name: string; rep_phone: string | null; name: string; categories: string[]; status: string; reply: string | null; created_at: string }
const CATEGORIES = ["Grain", "Fertilizer", "Kiryana"]

export function RepsPage({ onChange }: { onChange: () => void }) {
  const [tab, setTab] = useState<"pending" | "active" | "blocked" | "requests">("pending")
  const reps = useLoad<Rep[]>(tab === "requests" ? null : `/admin/reps?status=${tab}`)
  const requests = useLoad<Request[]>(tab === "requests" ? "/admin/station-requests?status=pending" : null)
  const places = useLoad<Place[]>("/locations?kind=mandi")
  const reload = () => { reps.reload(); requests.reload(); onChange() }
  return (
    <>
      <PageHead title="Reps & stations" sub="A rep can send rates once approved and given at least one station." />
      <Tabs value={tab} onChange={setTab} options={[["pending", "Waiting for approval"], ["active", "Active"], ["blocked", "Blocked"], ["requests", "Station requests"]]} />
      {(reps.error || requests.error) && <Notice tone="bad">{reps.error || requests.error}</Notice>}
      {tab !== "requests" && reps.data?.length === 0 && <div className="zm-card zm-muted">No reps here.</div>}
      <div className="zm-list">
        {tab !== "requests" && (reps.data ?? []).map((r) => <RepCard key={r.user_id} r={r} places={places.data ?? []} onDone={reload} />)}
        {tab === "requests" && requests.data?.length === 0 && <div className="zm-card zm-muted">No station requests waiting.</div>}
        {tab === "requests" && (requests.data ?? []).map((q) => <RequestCard key={q.id} q={q} places={places.data ?? []} onDone={reload} />)}
      </div>
    </>
  )
}

function RepCard({ r, places, onDone }: { r: Rep; places: Place[]; onDone: () => void }) {
  const act = useAction()
  const [cnic, setCnic] = useState<string[] | null>(null)
  const [note, setNote] = useState("")
  const [add, setAdd] = useState({ location_id: "", category: "Grain", q: "" })
  const set = (body: Record<string, unknown>, key: string) => act.run(key, async () => { await api("PATCH", `/admin/reps/${r.user_id}`, body); onDone() })
  const showCnic = async () => {
    const urls = await Promise.all([r.cnic_front_id, r.cnic_back_id].filter(Boolean).map((id) => fileUrl(id!)))
    setCnic(urls.filter(Boolean) as string[])
  }
  const mandis = useMemo(() => {
    const s = add.q.trim().toLowerCase()
    return places.filter((p) => !s || `${p.name} ${p.district ?? ""}`.toLowerCase().includes(s)).slice(0, 100)
  }, [places, add.q])
  const live = r.stations.filter((s) => s.active)
  return (
    <div className="zm-card">
      <div className="zm-row" style={{ justifyContent: "space-between" }}>
        <div>
          <b style={{ fontSize: 15 }}>{r.name}</b> {r.code && <span className="zm-muted">({r.code})</span>}
          <div className="zm-muted" style={{ fontSize: 12 }}>
            {r.phone ?? r.email} · {[r.city, r.district, r.province].filter(Boolean).join(", ") || "no city"} · joined {when(r.created_at)} · {r.reports} reports
          </div>
          <div className="zm-muted" style={{ fontSize: 12 }}>
            Wallet: {r.wallet ? `${r.wallet} ${r.wallet_number ?? ""} (${r.account_title ?? ""})` : "not added"} · WhatsApp {r.whatsapp ?? "—"} · terms {r.terms_accepted_at ? "accepted" : "not accepted"}
          </div>
        </div>
        <div className="zm-row">
          <Pill tone={r.status === "active" ? "good" : r.status === "blocked" ? "bad" : "warn"}>{r.status}</Pill>
          <Pill tone={r.cnic_status === "ok" ? "good" : r.cnic_status === "retake" ? "bad" : "warn"}>CNIC {r.cnic_status}</Pill>
        </div>
      </div>

      <div className="zm-row" style={{ marginTop: 10 }}>
        {(r.cnic_front_id || r.cnic_back_id) && <Button tone="plain" onClick={showCnic}>View CNIC</Button>}
        {r.cnic_status !== "ok" && (r.cnic_front_id || r.cnic_back_id) && <Button tone="good" busy={act.busy === "cnic"} onClick={() => set({ cnic_status: "ok" }, "cnic")}>CNIC is fine</Button>}
        {r.status !== "active" && <Button busy={act.busy === "approve"} onClick={() => set({ status: "active", ...(r.cnic_status === "review" && { cnic_status: "ok" }) }, "approve")}>Approve rep</Button>}
        {r.status !== "blocked" && <Button tone="bad" busy={act.busy === "block"} onClick={() => confirm(`Block ${r.name}? They can't send rates.`) && set({ status: "blocked" }, "block")}>Block</Button>}
        {r.status === "blocked" && <Button tone="plain" busy={act.busy === "unblock"} onClick={() => set({ status: "active" }, "unblock")}>Unblock</Button>}
      </div>
      {cnic && (
        <div className="zm-row" style={{ marginTop: 10, alignItems: "flex-start" }}>
          {cnic.length === 0 && <span className="zm-muted">The photos aren't on this server (uploads on Vercel don't last).</span>}
          {cnic.map((u) => <img key={u} src={u} alt="CNIC" style={{ maxWidth: 320, borderRadius: 10, border: "1px solid var(--line)" }} />)}
          <div style={{ flex: 1, minWidth: 220 }}>
            <input placeholder="What's wrong with the photo? (the rep sees this)" value={note} onChange={(e) => setNote(e.target.value)} />
            <Button tone="bad" style={{ marginTop: 6 }} disabled={!note.trim()} busy={act.busy === "retake"} onClick={() => set({ cnic_status: "retake", cnic_note: note }, "retake")}>Ask for a new photo</Button>
          </div>
        </div>
      )}

      <div style={{ marginTop: 12 }}>
        <b style={{ fontSize: 13 }}>Stations</b>
        {live.length === 0 && <span className="zm-muted"> — none yet: the rep can't send rates until you give one.</span>}
        <div className="zm-row" style={{ marginTop: 6 }}>
          {live.map((s) => (
            <span key={s.id} className="zm-pill" style={{ padding: "4px 6px 4px 10px" }}>
              {s.location} · {s.category} · Rs {s.pay_full}/day{" "}
              <button className="zm-link" style={{ color: "var(--bad)", marginLeft: 4 }} onClick={() => act.run(`rm-${s.id}`, async () => { await api("DELETE", `/admin/stations/${s.id}`); onDone() })} aria-label={`Remove ${s.location}`}>✕</button>
            </span>
          ))}
        </div>
        <div className="zm-row" style={{ marginTop: 8 }}>
          <input placeholder="Find a mandi…" value={add.q} onChange={(e) => setAdd((a) => ({ ...a, q: e.target.value }))} style={{ width: 180 }} />
          <select value={add.location_id} onChange={(e) => setAdd((a) => ({ ...a, location_id: e.target.value }))} style={{ width: 220 }}>
            <option value="">Mandi…</option>
            {mandis.map((p) => <option key={p.id} value={p.id}>{p.name}{p.district && p.district !== p.name ? ` · ${p.district}` : ""}</option>)}
          </select>
          <select value={add.category} onChange={(e) => setAdd((a) => ({ ...a, category: e.target.value }))} style={{ width: 130 }}>
            {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
          </select>
          <Button tone="plain" disabled={!add.location_id} busy={act.busy === "station"} onClick={() => act.run("station", async () => {
            await api("POST", `/admin/reps/${r.user_id}/stations`, { location_id: Number(add.location_id), category: add.category })
            setAdd({ location_id: "", category: add.category, q: "" })
            onDone()
          })}>Give station</Button>
        </div>
      </div>
      {act.error && <Notice tone="bad">{act.error}</Notice>}
    </div>
  )
}

function RequestCard({ q, places, onDone }: { q: Request; places: Place[]; onDone: () => void }) {
  const act = useAction()
  const match = places.find((p) => p.name.toLowerCase() === q.name.toLowerCase())
  const [loc, setLoc] = useState(match ? String(match.id) : "")
  const [reply, setReply] = useState("")
  const answer = (status: "approved" | "rejected") =>
    act.run(status, async () => {
      await api("PATCH", `/admin/station-requests/${q.id}`, { status, reply: reply || undefined, location_id: loc ? Number(loc) : undefined })
      onDone()
    })
  return (
    <div className="zm-card">
      <b>{q.name}</b> <span className="zm-muted">· {q.categories.join(", ")} · asked by {q.rep_name} {q.rep_phone ?? ""} · {when(q.created_at)}</span>
      <div className="zm-row" style={{ marginTop: 10 }}>
        <Field label="Use mandi">
          <select value={loc} onChange={(e) => setLoc(e.target.value)} style={{ width: 260 }}>
            <option value="">Add “{q.name}” as a new mandi</option>
            {places.map((p) => <option key={p.id} value={p.id}>{p.name}{p.district ? ` · ${p.district}` : ""}</option>)}
          </select>
        </Field>
        <Field label="Reply to the rep (optional)">
          <input value={reply} onChange={(e) => setReply(e.target.value)} style={{ width: 280 }} />
        </Field>
      </div>
      <div className="zm-row">
        <Button tone="good" busy={act.busy === "approved"} onClick={() => answer("approved")}>Give this station</Button>
        <Button tone="bad" busy={act.busy === "rejected"} onClick={() => answer("rejected")}>Say no</Button>
      </div>
      {act.error && <Notice tone="bad">{act.error}</Notice>}
    </div>
  )
}
