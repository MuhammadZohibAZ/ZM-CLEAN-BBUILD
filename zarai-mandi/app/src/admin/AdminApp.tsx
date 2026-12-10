// Zarai Mandi admin panel (admin.html). One place to run both apps:
// - Rate approvals: reports reps send wait here; approving one puts its rates in every customer view
//   (cards, mandi tables, trend charts), notifies followers and posts a "New rate" update to both apps.
// - Live rates (take down), Reps & stations, Updates (announcements), Videos, App settings, Users, Payments, Feedback, Activity.
import { useCallback, useEffect, useMemo, useState } from "react"
import { api, ApiError, adminToken, setAdminToken, type Summary } from "./api"
import { ApprovalsPage } from "./pages/Approvals"
import { LiveRatesPage } from "./pages/LiveRates"
import { RepsPage } from "./pages/Reps"
import { UpdatesPage } from "./pages/Updates"
import { OutlookPage } from "./pages/Outlook"
import { NewsPage } from "./pages/News"
import { VideosPage } from "./pages/Videos"
import { SettingsPage } from "./pages/Settings"
import { UsersPage, PaymentsPage, FeedbackPage, ActivityPage } from "./pages/People"
import { Button, Field, Notice, css } from "./ui"

type Page = "dashboard" | "approvals" | "live-rates" | "reps" | "updates" | "outlook" | "news" | "videos" | "settings" | "users" | "payments" | "feedback" | "activity"

const NAV: { id: Page; label: string; badge?: keyof Summary; group?: string }[] = [
  { id: "dashboard", label: "Dashboard" },
  { id: "approvals", label: "Rate approvals", badge: "pending_reports", group: "Rates" },
  { id: "live-rates", label: "Live rates", group: "Rates" },
  { id: "outlook", label: "Mandi outlook", group: "Rates" },
  { id: "news", label: "Mandi news", group: "Rates" },
  { id: "reps", label: "Reps & stations", badge: "pending_reps", group: "Rep app" },
  { id: "videos", label: "Videos", badge: "videos_to_review", group: "Rep app" },
  { id: "updates", label: "Updates & announcements", group: "Both apps" },
  { id: "settings", label: "App settings", group: "Both apps" },
  { id: "users", label: "Users", group: "Customers" },
  { id: "payments", label: "Payments", badge: "payments_to_check", group: "Customers" },
  { id: "feedback", label: "Feedback", badge: "new_feedback", group: "Customers" },
  { id: "activity", label: "Activity log" },
]

export default function AdminApp() {
  const [signedIn, setSignedIn] = useState(!!adminToken())
  useEffect(() => {
    const out = () => setSignedIn(false)
    window.addEventListener("zm-admin-signed-out", out)
    return () => window.removeEventListener("zm-admin-signed-out", out)
  }, [])
  return (
    <>
      <style>{css}</style>
      {signedIn ? <Shell onSignOut={() => { setAdminToken(null); setSignedIn(false) }} /> : <Login onDone={() => setSignedIn(true)} />}
    </>
  )
}

function Login({ onDone }: { onDone: () => void }) {
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError("")
    try {
      const r = await api<{ token: string }>("POST", "/admin/login", { email, password })
      setAdminToken(r.token)
      onDone()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Sign-in failed")
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="zm-login">
      <form onSubmit={submit} className="zm-card zm-login-card">
        <img src="/assets/brand/logo-horizontal.png" alt="Zarai Mandi" style={{ height: 40, marginBottom: 6 }} />
        <h1 style={{ margin: "6px 0 2px", fontSize: 20 }}>Admin panel</h1>
        <p className="zm-muted" style={{ margin: "0 0 18px" }}>Approve rates, run the rep and customer apps.</p>
        <Field label="Email">
          <input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </Field>
        <Field label="Password">
          <input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </Field>
        {error && <Notice tone="bad">{error}</Notice>}
        <Button type="submit" busy={busy} style={{ width: "100%", marginTop: 8 }}>
          Sign in
        </Button>
      </form>
    </div>
  )
}

function Shell({ onSignOut }: { onSignOut: () => void }) {
  const [page, setPage] = useState<Page>(() => (location.hash.slice(1) as Page) || "dashboard")
  const [summary, setSummary] = useState<Summary | null>(null)
  const [me, setMe] = useState<{ name: string; email: string } | null>(null)
  const refresh = useCallback(() => {
    api<Summary>("GET", "/admin/summary").then(setSummary).catch(() => {})
  }, [])
  useEffect(() => {
    refresh()
    api<{ name: string; email: string }>("GET", "/admin/me").then(setMe).catch(() => {})
    const t = window.setInterval(refresh, 30_000) // new reports show up without reloading
    return () => window.clearInterval(t)
  }, [refresh])
  const go = (p: Page) => {
    setPage(p)
    history.replaceState(null, "", `#${p}`)
  }
  let lastGroup: string | undefined
  return (
    <div className="zm-shell">
      <aside className="zm-side">
        <div className="zm-brand">
          <img src="/assets/brand/logo-circle.png" alt="" />
          <div>
            <b>Zarai Mandi</b>
            <span>Admin</span>
          </div>
        </div>
        <nav>
          {NAV.map((n) => {
            const head = n.group && n.group !== lastGroup ? n.group : null
            lastGroup = n.group
            const count = n.badge && summary ? summary[n.badge] : 0
            return (
              <div key={n.id}>
                {head && <div className="zm-nav-group">{head}</div>}
                <button className={`zm-nav${page === n.id ? " on" : ""}`} onClick={() => go(n.id)}>
                  <span>{n.label}</span>
                  {typeof count === "number" && count > 0 && <em>{count}</em>}
                </button>
              </div>
            )
          })}
        </nav>
        <div className="zm-side-foot">
          <div className="zm-muted" style={{ fontSize: 12 }}>{me?.email}</div>
          <button className="zm-link" onClick={onSignOut}>Sign out</button>
        </div>
      </aside>
      <main className="zm-main">
        {page === "dashboard" && <Dashboard summary={summary} go={go} />}
        {page === "approvals" && <ApprovalsPage onChange={refresh} />}
        {page === "live-rates" && <LiveRatesPage onChange={refresh} />}
        {page === "reps" && <RepsPage onChange={refresh} />}
        {page === "updates" && <UpdatesPage />}
        {page === "outlook" && <OutlookPage />}
        {page === "news" && <NewsPage />}
        {page === "videos" && <VideosPage onChange={refresh} />}
        {page === "settings" && <SettingsPage />}
        {page === "users" && <UsersPage />}
        {page === "payments" && <PaymentsPage onChange={refresh} />}
        {page === "feedback" && <FeedbackPage onChange={refresh} />}
        {page === "activity" && <ActivityPage />}
      </main>
    </div>
  )
}

function Dashboard({ summary: s, go }: { summary: Summary | null; go: (p: Page) => void }) {
  const tiles = useMemo(
    () =>
      s
        ? ([
            ["Reports waiting for approval", s.pending_reports, `${s.pending_rates} rates`, "approvals", s.pending_reports > 0],
            ["Reps waiting for approval", s.pending_reps, `${s.reps} active reps`, "reps", s.pending_reps > 0],
            ["Station requests", s.station_requests, "from reps", "reps", s.station_requests > 0],
            ["Videos to review", s.videos_to_review, "from reps", "videos", s.videos_to_review > 0],
            ["Payments to check", s.payments_to_check, "bank transfers", "payments", s.payments_to_check > 0],
            ["New feedback", s.new_feedback, "from both apps", "feedback", s.new_feedback > 0],
            ["Rates published today", s.approved_today, "approved from reps", "live-rates", false],
            ["Customers", s.customers, "accounts", "users", false],
            ["Price records", s.price_records.toLocaleString(), s.latest_day ? `latest day ${s.latest_day}` : "", "live-rates", false],
          ] as const)
        : [],
    [s],
  )
  return (
    <>
      <PageHead title="Dashboard" sub="What needs you now, and what the apps are showing." />
      {!s ? (
        <p className="zm-muted">Loading…</p>
      ) : (
        <div className="zm-tiles">
          {tiles.map(([label, n, sub, page, hot]) => (
            <button key={label} className={`zm-card zm-tile${hot ? " hot" : ""}`} onClick={() => go(page as Page)}>
              <span className="zm-tile-n">{n}</span>
              <span className="zm-tile-l">{label}</span>
              <span className="zm-muted" style={{ fontSize: 12 }}>{sub}</span>
            </button>
          ))}
        </div>
      )}
      <div className="zm-card" style={{ marginTop: 18 }}>
        <h3 style={{ marginTop: 0 }}>How a rate gets to customers</h3>
        <ol className="zm-steps">
          <li>A rep sends today's rates from the rep app. They wait in <b>Rate approvals</b>; customers don't see them yet.</li>
          <li>You check them against the last price at that mandi, correct a price if needed, and approve (or send back with a note).</li>
          <li>Approved rates go into the price history: the customer app's cards, mandi tables and trend charts show them at once.</li>
          <li>Customers who follow, subscribe to or trial that product get a notification; both apps get a "New rate" update; the rep sees "Report accepted".</li>
        </ol>
      </div>
    </>
  )
}

export function PageHead({ title, sub, right }: { title: string; sub?: string; right?: React.ReactNode }) {
  return (
    <div className="zm-head">
      <div>
        <h1>{title}</h1>
        {sub && <p className="zm-muted">{sub}</p>}
      </div>
      {right}
    </div>
  )
}
