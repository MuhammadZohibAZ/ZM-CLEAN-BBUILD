// App settings: what both apps read when they open (GET /config). Saved one group at a time.
import { useEffect, useState } from "react"
import { api } from "../api"
import { PageHead } from "../AdminApp"
import { Button, Field, Notice, useAction, useLoad, when } from "../ui"

type Row = { key: string; value: unknown; updated_at: string }
type Banner = { on: boolean; text: string; text_ur: string; tone: "info" | "warn" | "good" }
type Trial = { account_days: number; product_days: number; history_days: number }
type Features = Record<string, boolean>
type RepSet = { video_pay: number; auto_approve_reps: boolean }
type BotSet = { enabled: boolean; auto_approve: boolean; min_confidence: number; ask_rep: boolean }
const BOT_DEFAULT: BotSet = { enabled: true, auto_approve: true, min_confidence: 0.85, ask_rep: true }

const FEATURE_LABELS: Record<string, string> = {
  tutorial: "First-time tutorial (customer app)",
  videos: "Videos tab (customer app)",
  voice: "Voice read-out",
  product_trials: "Free trial of single products (View All)",
}

export function SettingsPage() {
  const rows = useLoad<Row[]>("/admin/settings")
  const get = <T,>(k: string, d: T) => (rows.data?.find((r) => r.key === k)?.value as T) ?? d
  const at = (k: string) => rows.data?.find((r) => r.key === k)?.updated_at
  if (!rows.data) return <><PageHead title="App settings" />{rows.error ? <Notice tone="bad">{rows.error}</Notice> : <p className="zm-muted">Loading…</p>}</>
  return (
    <>
      <PageHead title="App settings" sub="Both apps read these when they open. Changes reach users within a minute." />
      <div className="zm-list">
        <Group title="Banner on Home" k="banner" at={at("banner")} initial={get<Banner>("banner", { on: false, text: "", text_ur: "", tone: "info" })} onSaved={rows.reload}>
          {(v, set) => (
            <>
              <label className="zm-row" style={{ marginBottom: 10 }}><input type="checkbox" checked={v.on} onChange={(e) => set({ ...v, on: e.target.checked })} style={{ width: 18 }} /> Show the banner</label>
              <div className="zm-grid2">
                <Field label="Text (English)"><input value={v.text} onChange={(e) => set({ ...v, text: e.target.value })} placeholder="e.g. Wheat rates from Okara are late today" /></Field>
                <Field label="Text (Urdu)"><input dir="rtl" value={v.text_ur} onChange={(e) => set({ ...v, text_ur: e.target.value })} /></Field>
              </div>
              <Field label="Colour">
                <select value={v.tone} onChange={(e) => set({ ...v, tone: e.target.value as Banner["tone"] })} style={{ width: 200 }}>
                  <option value="info">Green (information)</option>
                  <option value="warn">Amber (warning)</option>
                  <option value="good">Bright green (good news)</option>
                </select>
              </Field>
            </>
          )}
        </Group>

        <Group title="Free trials" k="trial" at={at("trial")} initial={get<Trial>("trial", { account_days: 2, product_days: 2, history_days: 7 })} onSaved={rows.reload}>
          {(v, set) => (
            <div className="zm-grid3">
              <Field label="New account's trial (days)"><input type="number" min={0} value={v.account_days} onChange={(e) => set({ ...v, account_days: Number(e.target.value) })} /></Field>
              <Field label="One product's trial (days)"><input type="number" min={0} value={v.product_days} onChange={(e) => set({ ...v, product_days: Number(e.target.value) })} /></Field>
              <Field label="History a trial shows (days)"><input type="number" min={1} value={v.history_days} onChange={(e) => set({ ...v, history_days: Number(e.target.value) })} /></Field>
            </div>
          )}
        </Group>

        <Group title="Price" k="price_month" at={at("price_month")} initial={get<number>("price_month", 2000)} onSaved={rows.reload}>
          {(v, set) => <Field label="Rs per product per month"><input type="number" min={0} value={v} onChange={(e) => set(Number(e.target.value))} style={{ width: 200 }} /></Field>}
        </Group>

        <Group title="Features" k="features" at={at("features")} initial={get<Features>("features", {})} onSaved={rows.reload}>
          {(v, set) => (
            <>
              {Object.keys(FEATURE_LABELS).map((f) => (
                <label key={f} className="zm-row" style={{ marginBottom: 8 }}>
                  <input type="checkbox" checked={v[f] !== false} onChange={(e) => set({ ...v, [f]: e.target.checked })} style={{ width: 18 }} />
                  {FEATURE_LABELS[f] ?? f}
                </label>
              ))}
            </>
          )}
        </Group>

        <Group title="Rep app" k="rep" at={at("rep")} initial={get<RepSet>("rep", { video_pay: 50, auto_approve_reps: false })} onSaved={rows.reload}>
          {(v, set) => (
            <>
              <Field label="Pay for a mandi video (Rs per station per day)"><input type="number" min={0} value={v.video_pay} onChange={(e) => set({ ...v, video_pay: Number(e.target.value) })} style={{ width: 200 }} /></Field>
            </>
          )}
        </Group>
        <Group title="Approval bot" k="bot" at={at("bot")} initial={{ ...BOT_DEFAULT, ...get<Partial<BotSet>>("bot", {}) }} onSaved={rows.reload}>
          {(v, set) => (
            <>
              <p className="zm-muted" style={{ marginTop: 0, fontSize: 13 }}>
                Checks every report as a rep sends it, against that mandi's recent rates and the other mandis' rates. Reports in line with the market go live by themselves; the rest wait in Rate approvals with the reason.
              </p>
              <label className="zm-row" style={{ marginBottom: 8 }}>
                <input type="checkbox" checked={v.enabled} onChange={(e) => set({ ...v, enabled: e.target.checked })} style={{ width: 18 }} />
                Check reports as they arrive (off: every report waits for you)
              </label>
              <label className="zm-row" style={{ marginBottom: 8 }}>
                <input type="checkbox" checked={v.auto_approve} disabled={!v.enabled} onChange={(e) => set({ ...v, auto_approve: e.target.checked })} style={{ width: 18 }} />
                Approve by itself (off: it only shows its verdict, you approve)
              </label>
              <label className="zm-row" style={{ marginBottom: 8 }}>
                <input type="checkbox" checked={v.ask_rep} disabled={!v.enabled} onChange={(e) => set({ ...v, ask_rep: e.target.checked })} style={{ width: 18 }} />
                Ask the rep to check a doubtful rate (a note in the rep app)
              </label>
              <Field label="Approve only when it is at least this sure">
                <select value={String(v.min_confidence)} onChange={(e) => set({ ...v, min_confidence: Number(e.target.value) })} style={{ width: 360 }}>
                  <option value="0.85">85% — this mandi or the market agrees (more automatic)</option>
                  <option value="0.88">88% — one agrees and the other has no objection</option>
                  <option value="0.97">97% — both this mandi and the market agree (strictest)</option>
                </select>
              </Field>
            </>
          )}
        </Group>
      </div>
    </>
  )
}

function Group<T>({ title, k, at, initial, onSaved, children }: { title: string; k: string; at?: string; initial: T; onSaved: () => void; children: (v: T, set: (v: T) => void) => React.ReactNode }) {
  const [v, setV] = useState<T>(initial)
  const [saved, setSaved] = useState(false)
  const act = useAction()
  useEffect(() => setV(initial), [JSON.stringify(initial)]) // eslint-disable-line react-hooks/exhaustive-deps
  const dirty = JSON.stringify(v) !== JSON.stringify(initial)
  return (
    <div className="zm-card">
      <div className="zm-row" style={{ justifyContent: "space-between", marginBottom: 10 }}>
        <h3 style={{ margin: 0 }}>{title}</h3>
        <span className="zm-muted" style={{ fontSize: 12 }}>{at ? `changed ${when(at)}` : ""}</span>
      </div>
      {children(v, (x) => { setV(x); setSaved(false) })}
      {act.error && <Notice tone="bad">{act.error}</Notice>}
      <div className="zm-row">
        <Button disabled={!dirty} busy={act.busy === "save"} onClick={async () => { if (await act.run("save", () => api("PUT", `/admin/settings/${k}`, { value: v }))) { setSaved(true); onSaved() } }}>Save</Button>
        {saved && !dirty && <span style={{ color: "#0A6B47", fontWeight: 600 }}>Saved</span>}
      </div>
    </div>
  )
}
