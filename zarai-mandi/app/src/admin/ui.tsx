// Small building blocks and the stylesheet for the admin panel.
import { useCallback, useEffect, useState } from "react"
import { api, ApiError } from "./api"

export function Button({
  tone = "primary",
  busy,
  children,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { tone?: "primary" | "plain" | "bad" | "good"; busy?: boolean }) {
  return (
    <button {...rest} disabled={busy || rest.disabled} className={`zm-btn ${tone} ${rest.className ?? ""}`}>
      {busy ? "…" : children}
    </button>
  )
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="zm-field">
      <span>{label}</span>
      {children}
      {hint && <small className="zm-muted">{hint}</small>}
    </label>
  )
}

export function Notice({ tone = "info", children }: { tone?: "info" | "bad" | "good"; children: React.ReactNode }) {
  return <div className={`zm-notice ${tone}`}>{children}</div>
}

export function Tabs<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="zm-tabs">
      {options.map(([v, l]) => (
        <button key={v} className={v === value ? "on" : ""} onClick={() => onChange(v)}>
          {l}
        </button>
      ))}
    </div>
  )
}

export function Pill({ tone = "plain", children }: { tone?: "plain" | "good" | "bad" | "warn"; children: React.ReactNode }) {
  return <span className={`zm-pill ${tone}`}>{children}</span>
}

/** GET a list, with loading / error / reload. */
export function useLoad<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(false)
  const reload = useCallback(async () => {
    if (!path) return
    setLoading(true)
    setError("")
    try {
      setData(await api<T>("GET", path))
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Couldn't load")
    } finally {
      setLoading(false)
    }
  }, [path])
  useEffect(() => {
    reload()
  }, [reload])
  return { data, error, loading, reload, setData }
}

/** Run an action with a busy flag and a message on failure. */
export function useAction() {
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState("")
  const run = async (key: string, fn: () => Promise<unknown>) => {
    setBusy(key)
    setError("")
    try {
      await fn()
      return true
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Something went wrong")
      return false
    } finally {
      setBusy(null)
    }
  }
  return { busy, error, run, setError }
}

export const rs = (n: number | null | undefined) => (n == null ? "—" : `Rs ${Math.round(n).toLocaleString("en-PK")}`)
export const when = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "—"
export const day = (iso: string | null | undefined) =>
  iso ? new Date(`${iso.slice(0, 10)}T00:00:00`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" }) : "—"

export const css = `
:root { --deep:#064D40; --brand:#087F63; --bright:#2FAE68; --mint:#E8F5EF; --ink:#183B34; --muted:#5C6E69; --line:#DCE7E2; --bg:#F3F7F5; --bad:#B42318; --warn:#B26A00; }
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--ink); font: 14px/1.45 Inter, system-ui, -apple-system, sans-serif; }
h1 { font-size: 22px; margin: 0; } h3 { font-size: 15px; }
input, select, textarea { font: inherit; color: inherit; border: 1px solid var(--line); border-radius: 10px; padding: 8px 10px; background: #fff; width: 100%; }
input:focus, select:focus, textarea:focus { outline: 2px solid #9BE7C0; border-color: var(--brand); }
textarea { min-height: 70px; resize: vertical; }
table { border-collapse: collapse; width: 100%; }
th { text-align: left; font-size: 12px; color: var(--muted); font-weight: 600; padding: 6px 8px; border-bottom: 1px solid var(--line); white-space: nowrap; }
td { padding: 8px; border-bottom: 1px solid #EEF3F1; vertical-align: middle; }
.zm-muted { color: var(--muted); }
.zm-shell { display: grid; grid-template-columns: 240px 1fr; min-height: 100vh; }
.zm-side { background: #fff; border-right: 1px solid var(--line); display: flex; flex-direction: column; position: sticky; top: 0; height: 100vh; }
.zm-brand { display: flex; gap: 10px; align-items: center; padding: 18px 16px 12px; }
.zm-brand img { width: 36px; height: 36px; }
.zm-brand b { display: block; font-size: 15px; } .zm-brand span { font-size: 12px; color: var(--muted); }
.zm-side nav { flex: 1; overflow-y: auto; padding: 4px 10px; }
.zm-nav-group { font-size: 11px; text-transform: uppercase; letter-spacing: .06em; color: var(--muted); padding: 12px 8px 4px; }
.zm-nav { display: flex; justify-content: space-between; align-items: center; width: 100%; border: 0; background: none; padding: 8px 10px; border-radius: 10px; cursor: pointer; color: var(--ink); font: inherit; text-align: left; }
.zm-nav:hover { background: var(--mint); } .zm-nav.on { background: var(--brand); color: #fff; font-weight: 600; }
.zm-nav em { font-style: normal; background: #F5B83D; color: #3D2A00; border-radius: 999px; padding: 0 7px; font-size: 12px; font-weight: 700; }
.zm-side-foot { border-top: 1px solid var(--line); padding: 12px 16px; display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.zm-main { padding: 24px 28px 60px; max-width: 1200px; width: 100%; }
.zm-head { display: flex; justify-content: space-between; align-items: flex-end; gap: 16px; margin-bottom: 16px; flex-wrap: wrap; }
.zm-head p { margin: 4px 0 0; }
.zm-card { background: #fff; border: 1px solid var(--line); border-radius: 16px; padding: 16px; }
.zm-tiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 12px; }
.zm-tile { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; text-align: left; cursor: pointer; font: inherit; color: inherit; }
.zm-tile:hover { border-color: var(--brand); } .zm-tile.hot { border-color: #F5B83D; background: #FFFBF0; }
.zm-tile-n { font-size: 28px; font-weight: 800; color: var(--deep); } .zm-tile-l { font-weight: 600; }
.zm-steps { margin: 0; padding-left: 20px; } .zm-steps li { margin: 6px 0; }
.zm-btn { border: 0; border-radius: 10px; padding: 8px 14px; font: inherit; font-weight: 600; cursor: pointer; white-space: nowrap; }
.zm-btn.primary { background: var(--brand); color: #fff; } .zm-btn.primary:hover { background: var(--deep); }
.zm-btn.good { background: #E3F6EC; color: #0A6B47; } .zm-btn.bad { background: #FDECEA; color: var(--bad); }
.zm-btn.plain { background: #EEF3F1; color: var(--ink); }
.zm-btn:disabled { opacity: .55; cursor: default; }
.zm-link { border: 0; background: none; color: var(--brand); font: inherit; font-weight: 600; cursor: pointer; padding: 0; }
.zm-field { display: flex; flex-direction: column; gap: 4px; margin-bottom: 12px; } .zm-field > span { font-size: 12px; font-weight: 600; color: var(--muted); }
.zm-notice { border-radius: 10px; padding: 8px 12px; margin: 8px 0; } .zm-notice.info { background: var(--mint); } .zm-notice.bad { background: #FDECEA; color: var(--bad); } .zm-notice.good { background: #E3F6EC; color: #0A6B47; }
.zm-tabs { display: inline-flex; background: #E6EEEA; border-radius: 12px; padding: 3px; gap: 2px; margin-bottom: 14px; flex-wrap: wrap; }
.zm-tabs button { border: 0; background: none; padding: 6px 12px; border-radius: 9px; font: inherit; cursor: pointer; color: var(--ink); }
.zm-tabs button.on { background: #fff; font-weight: 600; box-shadow: 0 1px 3px rgba(0,0,0,.08); }
.zm-pill { display: inline-block; font-size: 12px; font-weight: 600; border-radius: 999px; padding: 1px 8px; background: #EEF3F1; }
.zm-pill.good { background: #E3F6EC; color: #0A6B47; } .zm-pill.bad { background: #FDECEA; color: var(--bad); } .zm-pill.warn { background: #FFF3D6; color: var(--warn); }
.zm-grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 0 14px; } .zm-grid3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 0 14px; }
.zm-row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.zm-list { display: flex; flex-direction: column; gap: 12px; }
.zm-num { width: 110px; text-align: right; }
.zm-login { min-height: 100vh; display: grid; place-items: center; padding: 16px; }
.zm-login-card { width: 100%; max-width: 380px; padding: 28px; }
@media (max-width: 800px) { .zm-shell { grid-template-columns: 1fr; } .zm-side { position: static; height: auto; } .zm-grid2, .zm-grid3 { grid-template-columns: 1fr; } .zm-main { padding: 16px; } }
`
