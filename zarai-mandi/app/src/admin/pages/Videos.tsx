// Videos reps upload: watch, fix the title, approve (they go to the customer app's video feed) or reject.
import { useState } from "react"
import { api, fileUrl } from "../api"
import { PageHead } from "../AdminApp"
import { Button, Notice, Pill, Tabs, day, useAction, useLoad } from "../ui"

type Video = {
  id: number
  file_id: number
  rep_name: string | null
  author: string | null
  commodity: string | null
  location: string | null
  video_date: string
  category: "products" | "general" | "baithak"
  title: string | null
  caption: string | null
  views: number
  status: "uploaded" | "approved" | "rejected"
}

export function VideosPage({ onChange }: { onChange: () => void }) {
  const [status, setStatus] = useState<Video["status"]>("uploaded")
  const list = useLoad<Video[]>(`/admin/videos?status=${status}`)
  return (
    <>
      <PageHead title="Videos" sub="Approved videos show in the customer app's video feed." />
      <Tabs value={status} onChange={setStatus} options={[["uploaded", "To review"], ["approved", "Approved"], ["rejected", "Rejected"]]} />
      {list.error && <Notice tone="bad">{list.error}</Notice>}
      {list.data?.length === 0 && <div className="zm-card zm-muted">No videos here.</div>}
      <div className="zm-list">
        {(list.data ?? []).map((v) => <VideoCard key={v.id} v={v} onDone={() => { list.reload(); onChange() }} />)}
      </div>
    </>
  )
}

function VideoCard({ v, onDone }: { v: Video; onDone: () => void }) {
  const act = useAction()
  const [src, setSrc] = useState<string | null | undefined>(undefined)
  const [title, setTitle] = useState(v.title ?? "")
  const set = (status: Video["status"]) => act.run(status, async () => { await api("PATCH", `/admin/videos/${v.id}`, { status, title: title || undefined }); onDone() })
  return (
    <div className="zm-card">
      <div className="zm-row" style={{ justifyContent: "space-between" }}>
        <div>
          <b>{v.title || v.caption || `Video ${v.id}`}</b>
          <div className="zm-muted" style={{ fontSize: 12 }}>
            {v.rep_name ?? v.author ?? "—"} · {v.location ?? "—"} · {v.commodity ?? v.category} · {day(v.video_date)} · {v.views} views
          </div>
        </div>
        <Pill tone={v.status === "approved" ? "good" : v.status === "rejected" ? "bad" : "warn"}>{v.status === "uploaded" ? "to review" : v.status}</Pill>
      </div>
      {src === undefined && <Button tone="plain" style={{ marginTop: 8 }} onClick={async () => setSrc(await fileUrl(v.file_id))}>Play</Button>}
      {src === null && <Notice>The video file isn't on this server (uploads on Vercel don't last; object storage is needed for real use).</Notice>}
      {src && <video src={src} controls style={{ maxWidth: 360, maxHeight: 420, marginTop: 8, borderRadius: 12, background: "#000" }} />}
      <div className="zm-row" style={{ marginTop: 10 }}>
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title customers see" style={{ maxWidth: 360 }} />
        {v.status !== "approved" && <Button tone="good" busy={act.busy === "approved"} onClick={() => set("approved")}>Approve</Button>}
        {v.status !== "rejected" && <Button tone="bad" busy={act.busy === "rejected"} onClick={() => set("rejected")}>Reject</Button>}
      </div>
      {act.error && <Notice tone="bad">{act.error}</Notice>}
    </div>
  )
}
