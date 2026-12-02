// Rates on the apps from reps: every rate the admin approved, newest first, with "Take down".
// Rates are not added here. They come only from the rep app, whose forms ask for each product's own fields
// (variety, moisture, quality, arrivals...); the admin approves, edits or sends them back under Rate approvals.
import { api } from "../api"
import { PageHead } from "../AdminApp"
import { Button, Notice, Pill, rs, useAction, useLoad, when } from "../ui"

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

export function LiveRatesPage({ onChange }: { onChange: () => void }) {
  const published = useLoad<Published[]>("/admin/rates")
  const act = useAction()

  const takeDown = (r: Published) =>
    act.run(`down-${r.rate_id}`, async () => {
      if (!confirm(`Take ${r.by_product} at ${r.station} (${r.record_date}) off the apps? The rep's report goes back to "waiting".`)) return
      await api("DELETE", `/admin/rates/${r.rate_id}`, { reason: "Taken down by the team" })
      published.reload()
      onChange()
    })

  return (
    <>
      <PageHead
        title="Live rates"
        sub="Rates from reps that you approved and customers can see now. New rates come only from the rep app; approve them under Rate approvals."
      />
      {act.error && <Notice tone="bad">{act.error}</Notice>}
      <div className="zm-card" style={{ overflowX: "auto" }}>
        {published.data?.length === 0 && <p className="zm-muted" style={{ margin: 0 }}>No approved rep rates yet.</p>}
        {!!published.data?.length && (
          <table>
            <thead>
              <tr><th>Day</th><th>Product</th><th>Mandi</th><th>Rate type</th><th style={{ textAlign: "right" }}>Price</th><th>Rep</th><th>Approved</th><th /></tr>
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
