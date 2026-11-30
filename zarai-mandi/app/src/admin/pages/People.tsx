// Users, payments to check, feedback, and the admins' activity log.
import { useState } from "react"
import { api } from "../api"
import { PageHead } from "../AdminApp"
import { Button, Notice, Pill, Tabs, rs, useAction, useLoad, when } from "../ui"

type User = { id: number; role: "customer" | "rep"; name: string; phone: string | null; email: string | null; status: string; created_at: string; trial_ends_at: string | null; city: string | null; subscribed: string | null }

export function UsersPage() {
  const [role, setRole] = useState<"" | "customer" | "rep">("")
  const [q, setQ] = useState("")
  const [search, setSearch] = useState("")
  const list = useLoad<User[]>(`/admin/users?${new URLSearchParams({ ...(role && { role }), ...(search && { q: search }) })}`)
  const act = useAction()
  return (
    <>
      <PageHead title="Users" sub="Customers and reps. Blocking signs them out of every phone." />
      <div className="zm-row" style={{ marginBottom: 12 }}>
        <Tabs value={role} onChange={setRole} options={[["", "Everyone"], ["customer", "Customers"], ["rep", "Reps"]]} />
        <form onSubmit={(e) => { e.preventDefault(); setSearch(q) }} className="zm-row" style={{ marginBottom: 14 }}>
          <input placeholder="Name, phone or email" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 240 }} />
          <Button tone="plain" type="submit">Search</Button>
        </form>
      </div>
      {act.error && <Notice tone="bad">{act.error}</Notice>}
      <div className="zm-card" style={{ overflowX: "auto" }}>
        {list.data?.length === 0 && <p className="zm-muted" style={{ margin: 0 }}>No one found.</p>}
        {!!list.data?.length && (
          <table>
            <thead><tr><th>Name</th><th>Role</th><th>Contact</th><th>City</th><th>Subscribed</th><th>Joined</th><th>Status</th><th /></tr></thead>
            <tbody>
              {list.data.map((u) => (
                <tr key={u.id}>
                  <td><b>{u.name}</b></td>
                  <td>{u.role}</td>
                  <td className="zm-muted">{u.phone ?? u.email}</td>
                  <td>{u.city ?? "—"}</td>
                  <td>{u.subscribed ?? (u.trial_ends_at && new Date(u.trial_ends_at) > new Date() ? <Pill tone="warn">trial</Pill> : "—")}</td>
                  <td className="zm-muted">{when(u.created_at)}</td>
                  <td><Pill tone={u.status === "active" ? "good" : u.status === "blocked" ? "bad" : "plain"}>{u.status}</Pill></td>
                  <td>
                    {u.status === "active" && <Button tone="bad" busy={act.busy === `b${u.id}`} onClick={() => confirm(`Block ${u.name}?`) && act.run(`b${u.id}`, async () => { await api("PATCH", `/admin/users/${u.id}`, { status: "blocked" }); list.reload() })}>Block</Button>}
                    {u.status === "blocked" && <Button tone="plain" busy={act.busy === `b${u.id}`} onClick={() => act.run(`b${u.id}`, async () => { await api("PATCH", `/admin/users/${u.id}`, { status: "active" }); list.reload() })}>Unblock</Button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  )
}

type Payment = { id: number; user_name: string; user_phone: string | null; amount: number; months: number; pay_type: string; provider: string; status: string; reference: string | null; products: string | null; receipt_file_id: number | null; created_at: string }

export function PaymentsPage({ onChange }: { onChange: () => void }) {
  const [status, setStatus] = useState<"review" | "paid" | "failed" | "">("review")
  const list = useLoad<Payment[]>(`/admin/payments${status ? `?status=${status}` : ""}`)
  const act = useAction()
  const mark = (p: Payment, s: "paid" | "failed") => act.run(`${s}${p.id}`, async () => { await api("PATCH", `/admin/payments/${p.id}`, { status: s }); list.reload(); onChange() })
  return (
    <>
      <PageHead title="Payments" sub="Bank transfers wait here until you check the money arrived; marking one paid starts the subscription." />
      <Tabs value={status} onChange={setStatus} options={[["review", "To check"], ["paid", "Paid"], ["failed", "Failed"], ["", "All"]]} />
      {act.error && <Notice tone="bad">{act.error}</Notice>}
      <div className="zm-card" style={{ overflowX: "auto" }}>
        {list.data?.length === 0 && <p className="zm-muted" style={{ margin: 0 }}>Nothing here.</p>}
        {!!list.data?.length && (
          <table>
            <thead><tr><th>Customer</th><th>Products</th><th style={{ textAlign: "right" }}>Amount</th><th>How</th><th>Reference</th><th>When</th><th>Status</th><th /></tr></thead>
            <tbody>
              {list.data.map((p) => (
                <tr key={p.id}>
                  <td><b>{p.user_name}</b><div className="zm-muted" style={{ fontSize: 12 }}>{p.user_phone}</div></td>
                  <td>{p.products} · {p.months} mo</td>
                  <td style={{ textAlign: "right" }}>{rs(p.amount)}</td>
                  <td>{p.provider}</td>
                  <td className="zm-muted">{p.reference ?? "—"}</td>
                  <td className="zm-muted">{when(p.created_at)}</td>
                  <td><Pill tone={p.status === "paid" ? "good" : p.status === "failed" ? "bad" : "warn"}>{p.status}</Pill></td>
                  <td>
                    {p.status === "review" && (
                      <div className="zm-row">
                        <Button tone="good" busy={act.busy === `paid${p.id}`} onClick={() => mark(p, "paid")}>Money arrived</Button>
                        <Button tone="bad" busy={act.busy === `failed${p.id}`} onClick={() => mark(p, "failed")}>Not received</Button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  )
}

type Feedback = { id: number; user_name: string | null; user_role: string | null; topic: string; message: string; contact: string | null; status: "new" | "read" | "done"; created_at: string }

export function FeedbackPage({ onChange }: { onChange: () => void }) {
  const list = useLoad<Feedback[]>("/admin/feedback")
  const act = useAction()
  const set = (f: Feedback, status: Feedback["status"]) => act.run(`${status}${f.id}`, async () => { await api("PATCH", `/admin/feedback/${f.id}`, { status }); list.reload(); onChange() })
  return (
    <>
      <PageHead title="Feedback" sub="Messages from the customer and rep apps." />
      {act.error && <Notice tone="bad">{act.error}</Notice>}
      {list.data?.length === 0 && <div className="zm-card zm-muted">No messages yet.</div>}
      <div className="zm-list">
        {(list.data ?? []).map((f) => (
          <div key={f.id} className="zm-card" style={{ opacity: f.status === "done" ? 0.6 : 1 }}>
            <div className="zm-row" style={{ justifyContent: "space-between" }}>
              <span className="zm-muted" style={{ fontSize: 12 }}>{f.user_name ?? "Someone"} {f.user_role ? `(${f.user_role})` : ""} · {f.topic} · {when(f.created_at)} {f.contact ? `· ${f.contact}` : ""}</span>
              <Pill tone={f.status === "new" ? "warn" : f.status === "done" ? "good" : "plain"}>{f.status}</Pill>
            </div>
            <p style={{ margin: "6px 0 8px" }}>{f.message}</p>
            <div className="zm-row">
              {f.status === "new" && <Button tone="plain" onClick={() => set(f, "read")}>Mark read</Button>}
              {f.status !== "done" && <Button tone="good" onClick={() => set(f, "done")}>Done</Button>}
            </div>
          </div>
        ))}
      </div>
    </>
  )
}

type Log = { id: number; admin_name: string | null; action: string; target: string | null; detail: Record<string, unknown>; created_at: string }

export function ActivityPage() {
  const list = useLoad<Log[]>("/admin/log")
  return (
    <>
      <PageHead title="Activity log" sub="Every change made from this panel." />
      <div className="zm-card">
        {list.data?.length === 0 && <p className="zm-muted" style={{ margin: 0 }}>Nothing yet.</p>}
        <table>
          <tbody>
            {(list.data ?? []).map((g) => (
              <tr key={g.id}>
                <td className="zm-muted" style={{ whiteSpace: "nowrap", width: 150 }}>{when(g.created_at)}</td>
                <td style={{ width: 140 }}>{g.admin_name ?? "—"}</td>
                <td><b>{g.action}</b> <span className="zm-muted">{g.target}</span></td>
                <td className="zm-muted" style={{ fontSize: 12 }}>{Object.keys(g.detail ?? {}).length ? JSON.stringify(g.detail).slice(0, 120) : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}
