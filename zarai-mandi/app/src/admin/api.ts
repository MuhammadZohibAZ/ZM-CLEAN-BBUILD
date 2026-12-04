// The admin panel's client for the backend's /admin routes (zarai-mandi/backend/src/routes/admin.js).
// Same backend as the apps: VITE_BACKEND_URL (e.g. /api on Vercel), or localhost:8091 in development.
const BASE =
  (import.meta.env.VITE_BACKEND_URL as string | undefined)?.replace(/\/$/, "") ||
  (import.meta.env.DEV ? "http://localhost:8091" : "/api")
const KEY = "zm-admin-token"

export const adminToken = () => {
  try {
    return localStorage.getItem(KEY)
  } catch {
    return null
  }
}
export const setAdminToken = (t: string | null) => {
  try {
    if (t) localStorage.setItem(KEY, t)
    else localStorage.removeItem(KEY)
  } catch {
    /* private window */
  }
}

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message)
  }
}

export async function api<T = unknown>(method: string, path: string, body?: unknown): Promise<T> {
  const t = adminToken()
  let res: Response
  try {
    res = await fetch(BASE + path, {
      method,
      headers: { ...(body !== undefined && { "content-type": "application/json" }), ...(t && { authorization: `Bearer ${t}` }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch {
    throw new ApiError(0, "Can't reach the server. Check the connection and try again.")
  }
  const data = await res.json().catch(() => null)
  if (res.status === 401 && path !== "/admin/login") {
    setAdminToken(null)
    window.dispatchEvent(new Event("zm-admin-signed-out"))
  }
  if (!res.ok) throw new ApiError(res.status, (data && (data.error as string)) || `Error ${res.status}`)
  return data as T
}

/** A private file (CNIC photo, rep video) as a local URL: <img>/<video> can't send the sign-in header. */
export async function fileUrl(fileId: number): Promise<string | null> {
  const t = adminToken()
  const res = await fetch(`${BASE}/files/${fileId}`, { headers: t ? { authorization: `Bearer ${t}` } : {} }).catch(() => null)
  if (!res || !res.ok) return null
  return URL.createObjectURL(await res.blob())
}

// ── Shapes the panel uses ──
export type Summary = {
  pending_reports: number
  pending_rates: number
  pending_reps: number
  station_requests: number
  videos_to_review: number
  payments_to_check: number
  new_feedback: number
  customers: number
  reps: number
  approved_today: number
  price_records: number
  latest_day: string | null
}
export type Item = {
  id: number
  commodity_id: number
  commodity: string
  category: string
  price_min: number | null
  price_max: number | null
  rate_type: string | null
  attributes: Record<string, string>
  published: boolean
  /** false: the product isn't in the customer catalogue, so approving it won't show it to customers */
  in_catalogue?: boolean
  last: { min: number; max: number; date: string } | null
  /** the approval bot's check of this rate (backend src/bot.js) */
  ai_review?: RateReview | null
}
export type RateReview = {
  decision: "approve" | "hold"
  confidence: number
  flags: string[]
  reasons: string[]
  stats: {
    price_type?: string
    station_ref?: number; station_delta?: number; station_allowed?: number
    peer_scope?: "province" | "pakistan"; peer_count?: number; peer_median?: number; peer_dev?: number; peer_z?: number
    suggested?: { min: number; max: number }
  }
}
export type ReportReview = {
  decision: "approve" | "hold"
  confidence: number
  checked: number
  held: number
  summary: string
  ops_message?: string
  ops_message_ur?: string
  mode: "auto" | "advise"
  applied?: "accepted" | "ops" | null
  reviewed_at: string
}
export type Submission = {
  id: number
  report_date: string
  status: "sent" | "waiting" | "ops" | "accepted" | "rejected"
  completeness: "full" | "partial"
  note: string | null
  review_note: string | null
  submitted_at: string | null
  category: string
  location: string
  district: string | null
  province: string | null
  rep_id: number
  rep_name: string
  rep_phone: string | null
  rep_code: string | null
  items: Item[]
  ai_review?: ReportReview | null
}
export type Commodity = { id: number; name: string; name_ur: string | null; category: string }
export type Place = { id: number; name: string; district: string | null; province: string | null }
