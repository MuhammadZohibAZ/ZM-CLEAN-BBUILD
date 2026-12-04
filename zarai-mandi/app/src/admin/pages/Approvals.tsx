// Rate approvals: reports reps sent. The approval bot (backend src/bot.js) checks each one as it arrives and
// approves the ones in line with the market by itself; the rest wait here "With ops", with the bot's reasons.
// Each rate shows the last price at that mandi so a wrong number stands out; prices can be corrected first.
import { useMemo, useState } from "react"
import { api, type Item, type Submission } from "../api"
import { PageHead } from "../AdminApp"
import { Button, Notice, Pill, Tabs, day, rs, useAction, useLoad, when } from "../ui"

type Filter = "pending" | "accepted" | "rejected" | "all"
const STATUS: Record<Submission["status"], [string, "plain" | "good" | "bad" | "warn"]> = {
  sent: ["Waiting", "warn"],
  waiting: ["On hold", "warn"],
  ops: ["With ops", "warn"],
  accepted: ["Approved", "good"],
  rejected: ["Sent back", "bad"],
}

export function ApprovalsPage({ onChange }: { onChange: () => void }) {
  const [filter, setFilter] = useState<Filter>("pending")
  const { data, error, loading, reload } = useLoad<Submission[]>(`/admin/submissions?status=${filter}`)
  const [picked, setPicked] = useState<Set<number>>(new Set())
  const act = useAction()
  const pending = (data ?? []).filter((s) => ["sent", "waiting", "ops"].includes(s.status))
  const bot = useLoad<{ settings: { enabled: boolean; auto_approve: boolean; min_confidence: number }; today: { accepted: number; to_ops: number } }>("/admin/bot/summary")
  const [ran, setRan] = useState<string | null>(null)
  const recheck = async () => {
    const ok = await act.run("bot", async () => {
      const r = await api<{ checked: number; accepted: number; to_ops: number }>("POST", "/admin/bot/run", {})
      setRan(`Checked ${r.checked} report${r.checked === 1 ? "" : "s"}: ${r.accepted} approved, ${r.to_ops} need a check.`)
    })
    if (ok) {
      reload()
      bot.reload()
      onChange()
    }
  }

  const bulk = async () => {
    const ok = await act.run("bulk", () => api("POST", "/admin/submissions/bulk", { ids: [...picked], status: "accepted" }))
    if (ok) {
      setPicked(new Set())
      reload()
      onChange()
    }
  }
  return (
    <>
      <PageHead
        title="Rate approvals"
        sub="Rates from reps reach customers once approved. The approval bot approves the ones in line with the market by itself; the rest wait here."
        right={
          filter === "pending" && pending.length > 0 ? (
            <div className="zm-row">
              <Button tone="plain" busy={act.busy === "bot"} onClick={recheck}>Check all with the bot</Button>
              <Button tone="plain" onClick={() => setPicked(picked.size === pending.length ? new Set() : new Set(pending.map((s) => s.id)))}>
                {picked.size === pending.length ? "Clear selection" : "Select all"}
              </Button>
              <Button disabled={!picked.size} busy={act.busy === "bulk"} onClick={bulk}>
                Approve {picked.size || ""} selected
              </Button>
            </div>
          ) : null
        }
      />
      {bot.data && (
        <div className="zm-muted" style={{ fontSize: 13, margin: "-4px 0 10px" }}>
          {!bot.data.settings.enabled
            ? "Approval bot is off (App settings → Approval bot)."
            : `Approval bot ${bot.data.settings.auto_approve ? "approves by itself" : "advises only"} · today: ${bot.data.today.accepted} approved by the bot, ${bot.data.today.to_ops} sent to ops`}
        </div>
      )}
      {ran && <Notice tone="good">{ran}</Notice>}
      <Tabs value={filter} onChange={(f) => { setFilter(f); setPicked(new Set()) }} options={[["pending", "Waiting"], ["accepted", "Approved"], ["rejected", "Sent back"], ["all", "All"]]} />
      {act.error && <Notice tone="bad">{act.error}</Notice>}
      {error && <Notice tone="bad">{error}</Notice>}
      {loading && !data && <p className="zm-muted">Loading…</p>}
      {data && data.length === 0 && <div className="zm-card zm-muted">{filter === "pending" ? "Nothing waiting. New reports appear here as reps send them." : "No reports here."}</div>}
      <div className="zm-list">
        {(data ?? []).map((s) => (
          <Report
            key={s.id}
            s={s}
            picked={picked.has(s.id)}
            onPick={(on) => setPicked((p) => { const n = new Set(p); if (on) n.add(s.id); else n.delete(s.id); return n })}
            onDone={() => { reload(); onChange() }}
          />
        ))}
      </div>
    </>
  )
}

function Report({ s, picked, onPick, onDone }: { s: Submission; picked: boolean; onPick: (on: boolean) => void; onDone: () => void }) {
  const [edits, setEdits] = useState<Record<number, { price_min: string; price_max: string }>>({})
  const [note, setNote] = useState("")
  const [asking, setAsking] = useState(false)
  const act = useAction()
  const open = ["sent", "waiting", "ops"].includes(s.status)
  const [label, tone] = STATUS[s.status]

  const items = useMemo(
    () =>
      s.items.map((it) => {
        const e = edits[it.id]
        const min = e ? Number(e.price_min) || null : it.price_min
        const max = e ? Number(e.price_max) || null : it.price_max
        const mid = ((min ?? max ?? 0) + (max ?? min ?? 0)) / 2
        const lastMid = it.last ? (it.last.min + it.last.max) / 2 : null
        const change = lastMid ? ((mid - lastMid) / lastMid) * 100 : null
        return { it, min, max, change, edited: !!e }
      }),
    [s.items, edits],
  )

  const review = (status: "accepted" | "rejected" | "waiting") =>
    act.run(status, async () => {
      const changed = items.filter((x) => x.edited).map((x) => ({ id: x.it.id, price_min: x.min, price_max: x.max }))
      await api("PATCH", `/admin/submissions/${s.id}`, { status, review_note: note || undefined, items: changed })
      onDone()
    })

  return (
    <div className="zm-card">
      <div className="zm-row" style={{ justifyContent: "space-between" }}>
        <div className="zm-row">
          {open && <input type="checkbox" checked={picked} onChange={(e) => onPick(e.target.checked)} style={{ width: 18, height: 18 }} aria-label="Select report" />}
          <div>
            <b style={{ fontSize: 15 }}>{s.location}</b> <span className="zm-muted">· {[s.district, s.province].filter(Boolean).join(", ")} · {s.category}</span>
            <div className="zm-muted" style={{ fontSize: 12 }}>
              {day(s.report_date)} · {s.rep_name} {s.rep_code ? `(${s.rep_code})` : ""} {s.rep_phone ?? ""} · sent {when(s.submitted_at)} · {s.completeness === "full" ? "all items" : "some items"}
            </div>
          </div>
        </div>
        <div className="zm-row">
          {s.ai_review && <BotBadge r={s.ai_review} />}
          <Pill tone={tone}>{label}</Pill>
        </div>
      </div>
      {s.ai_review?.decision === "hold" && open && (
        <div className="zm-notice info" style={{ marginTop: 8 }}>
          <b>Bot:</b> {s.ai_review.summary}
          {s.ai_review.ops_message && (
            <div className="zm-row" style={{ marginTop: 6 }}>
              <Button tone="plain" onClick={() => navigator.clipboard?.writeText(`${s.ai_review!.ops_message}\n\n${s.ai_review!.ops_message_ur ?? ""}`)}>Copy message for the rep</Button>
              <span className="zm-muted" style={{ fontSize: 12 }}>The rep was also sent a note in the app.</span>
            </div>
          )}
        </div>
      )}
      {s.note && <Notice>Rep's note: {s.note}</Notice>}
      {s.review_note && !open && <div className="zm-muted" style={{ fontSize: 12, marginTop: 6 }}>Your note: {s.review_note}</div>}
      <table style={{ marginTop: 10 }}>
        <thead>
          <tr>
            <th>Product</th>
            <th>Rate type</th>
            <th style={{ textAlign: "right" }}>Min</th>
            <th style={{ textAlign: "right" }}>Max</th>
            <th>Last at this mandi</th>
            <th>Change</th>
            <th>Bot</th>
          </tr>
        </thead>
        <tbody>
          {items.map(({ it, min, max, change }) => (
            <tr key={it.id}>
              <td>
                <b>{it.commodity}</b> <span className="zm-muted" style={{ fontSize: 12 }}>{it.category}</span>
                {it.in_catalogue === false && <span title="Approving keeps it in the rep's record, but customers have no screen for this product yet" style={{ marginLeft: 6, fontSize: 11, fontWeight: 700, color: "#B45309", background: "#FEF3C7", borderRadius: 6, padding: "1px 6px" }}>Not in customer catalogue</span>}
                {Object.keys(it.attributes ?? {}).length > 0 && (
                  <div className="zm-muted" style={{ fontSize: 12 }}>{Object.entries(it.attributes).map(([k, v]) => `${k}: ${v}`).join(" · ")}</div>
                )}
              </td>
              <td>{it.rate_type ?? "—"}</td>
              {open ? (
                <>
                  <td style={{ textAlign: "right" }}>
                    <input className="zm-num" type="number" value={edits[it.id]?.price_min ?? it.price_min ?? ""} onChange={(e) => setEdits((x) => ({ ...x, [it.id]: { price_min: e.target.value, price_max: x[it.id]?.price_max ?? String(it.price_max ?? "") } }))} aria-label={`${it.commodity} minimum`} />
                  </td>
                  <td style={{ textAlign: "right" }}>
                    <input className="zm-num" type="number" value={edits[it.id]?.price_max ?? it.price_max ?? ""} onChange={(e) => setEdits((x) => ({ ...x, [it.id]: { price_max: e.target.value, price_min: x[it.id]?.price_min ?? String(it.price_min ?? "") } }))} aria-label={`${it.commodity} maximum`} />
                  </td>
                </>
              ) : (
                <>
                  <td style={{ textAlign: "right" }}>{rs(min)}</td>
                  <td style={{ textAlign: "right" }}>{rs(max)}</td>
                </>
              )}
              <td className="zm-muted">{it.last ? `${rs(it.last.min)}–${rs(it.last.max).replace("Rs ", "")} on ${it.last.date}` : "no earlier rate"}</td>
              <td>{change == null ? "—" : <Pill tone={Math.abs(change) > 20 ? "bad" : Math.abs(change) > 8 ? "warn" : "plain"}>{change > 0 ? "+" : ""}{change.toFixed(1)}%</Pill>}</td>
              <td style={{ maxWidth: 320 }}>
                <RateVerdict
                  it={it}
                  onUse={open ? (sg) => setEdits((x) => ({ ...x, [it.id]: { price_min: String(sg.min), price_max: String(sg.max) } })) : undefined}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {act.error && <Notice tone="bad">{act.error}</Notice>}
      {open && (
        <div className="zm-row" style={{ marginTop: 12 }}>
          <Button tone="good" busy={act.busy === "accepted"} onClick={() => review("accepted")}>
            Approve{items.some((x) => x.edited) ? " with corrections" : ""}
          </Button>
          {asking ? (
            <>
              <input placeholder="What should the rep fix? (they see this)" value={note} onChange={(e) => setNote(e.target.value)} style={{ flex: 1, minWidth: 240 }} autoFocus />
              <Button tone="bad" disabled={!note.trim()} busy={act.busy === "rejected"} onClick={() => review("rejected")}>Send back</Button>
              <Button tone="plain" busy={act.busy === "waiting"} onClick={() => review("waiting")}>Hold</Button>
              <Button tone="plain" onClick={() => setAsking(false)}>Cancel</Button>
            </>
          ) : (
            <Button tone="plain" onClick={() => setAsking(true)}>Send back or hold…</Button>
          )}
        </div>
      )}
      {s.status === "accepted" && (
        <div className="zm-row" style={{ marginTop: 10 }}>
          <Button tone="plain" busy={act.busy === "waiting"} onClick={() => review("waiting")}>Take off the apps (back to waiting)</Button>
        </div>
      )}
    </div>
  )
}

const pctText = (x?: number) => (x == null ? "" : `${x > 0 ? "+" : ""}${(x * 100).toFixed(1)}%`)

function BotBadge({ r }: { r: NonNullable<Submission["ai_review"]> }) {
  const conf = `${Math.round(r.confidence * 100)}%`
  if (r.applied === "accepted") return <Pill tone="good">Approved by bot · {conf}</Pill>
  if (r.decision === "hold") return <Pill tone="bad">Bot: {r.held} to check</Pill>
  return <Pill tone="plain">Bot: looks right · {conf}</Pill>
}

/** The bot's verdict on one rate: ✓ with how it compares, or the reasons it was held (and a suggested fix). */
function RateVerdict({ it, onUse }: { it: Item; onUse?: (sg: { min: number; max: number }) => void }) {
  const r = it.ai_review
  if (!r) return <span className="zm-muted">—</span>
  const st = r.stats ?? {}
  const vs = [
    st.station_delta != null && `${pctText(st.station_delta)} vs this mandi`,
    st.peer_dev != null && `${pctText(st.peer_dev)} vs ${st.peer_scope === "province" ? "province" : "Pakistan"} (${st.peer_count})`,
  ].filter(Boolean).join(" · ")
  if (r.decision === "approve")
    return (
      <span style={{ fontSize: 12 }}>
        <Pill tone="good">✓ {Math.round(r.confidence * 100)}%</Pill> <span className="zm-muted">{vs}</span>
      </span>
    )
  return (
    <div style={{ fontSize: 12 }}>
      <Pill tone="bad">Check</Pill> {r.reasons.join(" ")}
      {st.suggested && onUse && (
        <div style={{ marginTop: 4 }}>
          <Button tone="plain" onClick={() => onUse(st.suggested!)}>Use Rs {st.suggested.min.toLocaleString()}–{st.suggested.max.toLocaleString()}</Button>
        </div>
      )}
    </div>
  )
}
