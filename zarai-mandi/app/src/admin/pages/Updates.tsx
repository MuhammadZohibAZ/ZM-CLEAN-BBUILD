// Updates & announcements: what both apps show in their updates feed (GET /updates) and, for signed-in
// users, as notifications. Rate approvals add "New rate" updates here by themselves.
import { useState } from "react"
import { api } from "../api"
import { PageHead } from "../AdminApp"
import { Button, Field, Notice, Pill, Tabs, useAction, useLoad, when } from "../ui"

type Update = {
  id: number
  audience: "all" | "customer" | "rep"
  kind: "rate" | "announcement" | "media" | "config"
  title: string
  title_ur: string | null
  body: string | null
  body_ur: string | null
  commodity: string | null
  hidden: boolean
  created_at: string
  created_by_name: string | null
}
const AUDIENCE = { all: "Both apps", customer: "Customer app", rep: "Rep app" } as const

export function UpdatesPage() {
  const list = useLoad<Update[]>("/admin/updates")
  const [kind, setKind] = useState<"" | Update["kind"]>("")
  const [f, setF] = useState({ audience: "all" as Update["audience"], title: "", title_ur: "", body: "", body_ur: "", notify: true })
  const [sent, setSent] = useState("")
  const act = useAction()
  const send = async (e: React.FormEvent) => {
    e.preventDefault()
    setSent("")
    if (await act.run("send", () => api("POST", "/admin/updates", f))) {
      setSent(`Sent to the ${AUDIENCE[f.audience].toLowerCase()}.`)
      setF((x) => ({ ...x, title: "", title_ur: "", body: "", body_ur: "" }))
      list.reload()
    }
  }
  return (
    <>
      <PageHead title="Updates & announcements" sub="Write once; it shows in the apps you pick. New rates you approve are posted here by themselves." />
      <form className="zm-card" onSubmit={send}>
        <Field label="Send to">
          <Tabs value={f.audience} onChange={(audience) => setF((x) => ({ ...x, audience }))} options={[["all", "Both apps"], ["customer", "Customer app"], ["rep", "Rep app"]]} />
        </Field>
        <div className="zm-grid2">
          <Field label="Title (English)"><input required value={f.title} onChange={(e) => setF((x) => ({ ...x, title: e.target.value }))} placeholder="e.g. Mandis closed on Friday for Eid" /></Field>
          <Field label="Title (Urdu)"><input dir="rtl" value={f.title_ur} onChange={(e) => setF((x) => ({ ...x, title_ur: e.target.value }))} /></Field>
          <Field label="Message (English)"><textarea value={f.body} onChange={(e) => setF((x) => ({ ...x, body: e.target.value }))} /></Field>
          <Field label="Message (Urdu)"><textarea dir="rtl" value={f.body_ur} onChange={(e) => setF((x) => ({ ...x, body_ur: e.target.value }))} /></Field>
        </div>
        <label className="zm-row" style={{ marginBottom: 12 }}>
          <input type="checkbox" checked={f.notify} onChange={(e) => setF((x) => ({ ...x, notify: e.target.checked }))} style={{ width: 18 }} />
          Also put it in each signed-in user's notifications
        </label>
        {act.error && <Notice tone="bad">{act.error}</Notice>}
        {sent && <Notice tone="good">{sent}</Notice>}
        <Button type="submit" busy={act.busy === "send"}>Send</Button>
      </form>

      <PageHead title="Sent" right={<Tabs value={kind} onChange={setKind} options={[["", "All"], ["rate", "New rates"], ["announcement", "Announcements"], ["media", "Videos"]]} />} />
      <div className="zm-card">
        {(list.data ?? []).filter((u) => !kind || u.kind === kind).length === 0 && <p className="zm-muted" style={{ margin: 0 }}>Nothing yet.</p>}
        <table>
          <tbody>
            {(list.data ?? []).filter((u) => !kind || u.kind === kind).map((u) => (
              <tr key={u.id} style={{ opacity: u.hidden ? 0.5 : 1 }}>
                <td style={{ width: 110 }}><Pill tone={u.kind === "rate" ? "good" : "plain"}>{u.kind === "rate" ? "New rate" : u.kind === "media" ? "Video" : "Announcement"}</Pill></td>
                <td><b>{u.title}</b>{u.body && <div className="zm-muted" style={{ fontSize: 12 }}>{u.body}</div>}</td>
                <td className="zm-muted" style={{ whiteSpace: "nowrap" }}>{AUDIENCE[u.audience]}</td>
                <td className="zm-muted" style={{ whiteSpace: "nowrap" }}>{when(u.created_at)}{u.created_by_name ? ` · ${u.created_by_name}` : ""}</td>
                <td style={{ width: 90 }}>
                  <Button tone="plain" busy={act.busy === `h${u.id}`} onClick={() => act.run(`h${u.id}`, async () => { await api("PATCH", `/admin/updates/${u.id}`, { hidden: !u.hidden }); list.reload() })}>
                    {u.hidden ? "Show" : "Hide"}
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
