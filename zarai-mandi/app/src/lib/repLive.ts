// The signed-in rep from the backend, for the P4 rep app (rep.html → _repEntry.ts loads it before P4).
// p4-reps.ts builds REP from it, so every P4 screen shows the real rep: name, phone, wallet, stations.
// Backend not running: the last copy on this phone, else P4's sample reps as before.
import type { Rep } from "../_protos/p4-reps"
import { BackendError, api, startTestRep, token } from "./backend"

const KEY = "zm-rep-live"
type Assignment = { id: number; station: string; category: string }
type Live = { rep: Rep; assignments: Assignment[] }
/** the rep's notifications from the backend: report accepted / sent back, account approved, admin announcements */
export type LiveNote = { id: number; kind: string; title: string; body: string | null; created_at: string; read_at: string | null }
let notes: LiveNote[] = []
export const liveNotes = () => notes

let live: Live | null = null
try {
  live = JSON.parse(localStorage.getItem(KEY) || "null")
} catch {
  /* private window */
}

/** the backend rep, or null (sample reps) */
export const liveRep = () => live?.rep ?? null

// +923017714341 → "0301 7714341" (how P4 writes numbers)
const local = (p?: string | null) => {
  const d = String(p ?? "").replace(/\D/g, "").replace(/^92/, "0")
  return d.length === 11 ? `${d.slice(0, 4)} ${d.slice(4)}` : d
}
const CATS = ["Grain", "Fertilizer", "Kiryana"] as const

/** the account saved on this phone at sign-up (lib/repAccount.ts), read here directly to avoid an import cycle */
function phoneAccount(): { name?: string; city?: string } | null {
  try {
    return JSON.parse(localStorage.getItem("zm-rep-account") || "null")
  } catch {
    return null
  }
}

export async function loadLiveRep() {
  // no account on the server (guest, quick start, or a sign-up that didn't reach it): in test mode the phone gets
  // its own test rep, so the rates it sends reach the admin panel; otherwise the app stays on its sample rep
  if (!token()) {
    const acc = phoneAccount()
    if (!(await startTestRep(acc?.name, acc?.city))) return save(null)
  }
  try {
    type Me = { name: string; phone?: string; location_name?: string; location_province?: string; rep?: { code?: string; wallet?: string; wallet_number?: string; account_title?: string } | null }
    const me = await api<Me>("GET", "/me")
    if (!me) return // backend not running: keep the last copy
    if (!me.rep) return save(null)
    const st = (await api<{ stations: { id: number; location: string; category: string; pay_full: number }[] }>("GET", "/rep/stations"))?.stations ?? []
    const paid = (await api<{ amount: number; status: string }[]>("GET", "/rep/payouts")) ?? []
    const name = me.name || "Representative"
    const words = name.trim().split(/\s+/)
    const city = me.location_name || "My mandi"
    const rep: Rep = {
      code: me.rep.code || "—",
      name,
      first: words.length > 1 && /^muhammad$/i.test(words[0]) ? words[1] : words[0],
      initials: words.slice(0, 2).map((w) => w[0]?.toUpperCase()).join(""),
      phone: local(me.rep.wallet_number || me.phone),
      wallet: (me.rep.wallet as Rep["wallet"]) || "JazzCash",
      title: me.rep.account_title || name,
      province: me.location_province || "Punjab",
      sheet: "", // no sample sheet history for a real rep
      // one P4 line per assignment; a month is about 25 working days, as the payment sheet counts them
      lines: st.length
        ? st.map((s) => ({ station: s.location, cat: (CATS.find((c) => c.toLowerCase() === s.category.toLowerCase()) ?? "Grain") as Rep["lines"][number]["cat"], full: s.pay_full * 25, sep: 0 }))
        : [{ station: city, cat: "Grain", full: 0, sep: 0 }], // pending: no station given yet
      last: paid.find((p) => p.status === "paid")?.amount ?? 0,
      lastWhy: "",
    }
    save({ rep, assignments: st.map((s) => ({ id: s.id, station: s.location, category: s.category })) })
    notes = (await api<LiveNote[]>("GET", "/me/notifications").catch(() => null)) ?? []
    void flushOutbox()
  } catch (e) {
    console.warn("rep account:", e)
  }
}

function save(l: Live | null) {
  live = l
  try {
    if (l) localStorage.setItem(KEY, JSON.stringify(l))
    else localStorage.removeItem(KEY)
  } catch {
    /* private window */
  }
}

const num = (v: string) => (v.trim() ? Number(v.replace(/[^\d.]/g, "")) : null)
/** today in Pakistan (the report's day, kept when a report waits on the phone and goes later) */
const pkToday = () => new Date(Date.now() + 5 * 3_600_000).toISOString().slice(0, 10)

// Reports that couldn't go (no signal, server down, signed out) wait here and go by themselves later.
const OUTBOX = "zm-rep-outbox"
type Report = Record<string, unknown>
const readOutbox = (): Report[] => {
  try {
    return JSON.parse(localStorage.getItem(OUTBOX) || "[]")
  } catch {
    return []
  }
}
const writeOutbox = (list: Report[]) => {
  try {
    if (list.length) localStorage.setItem(OUTBOX, JSON.stringify(list))
    else localStorage.removeItem(OUTBOX)
  } catch {
    /* private window */
  }
}
/** reports still waiting on this phone */
export const waitingReports = () => readOutbox().length

async function deliver(body: Report): Promise<unknown> {
  try {
    const r = await api("PUT", "/rep/submissions", body)
    if (r !== null) return r
  } catch (e) {
    // a report the server turns down (bad value etc.) won't go later either: say so instead of hiding it
    if (e instanceof BackendError && e.status < 500 && e.status !== 401) {
      console.warn("rates not accepted:", e.message)
      throw e
    }
  }
  const key = `${body.assignment_id ?? body.station}/${body.report_date}/${body.product}`
  writeOutbox([...readOutbox().filter((x) => `${x.assignment_id ?? x.station}/${x.report_date}/${x.product}` !== key), body])
  return null
}

/** send the reports waiting on this phone (app start, back online) */
export async function flushOutbox() {
  const list = readOutbox()
  if (!list.length || !token()) return
  writeOutbox([])
  for (const body of list) await deliver(body).catch(() => null)
}
if (typeof window !== "undefined") window.addEventListener("online", () => void flushOutbox())

/** P4 "Send": the typed rates go to the backend as today's report for that station (only for a backend rep).
 * Items go by name with their form's product; the backend links them to the catalogue. Every report then waits
 * in the admin panel and reaches customers once approved. */
export async function sendLiveRates(f: { station: string; fertilizer: boolean; product: string; items: { name: string; min: string; max: string; rateType?: string | null }[] }) {
  if (!live || !token()) await loadLiveRep() // signed out since the app opened, or opened offline: try once more
  if (!live || !token()) return null
  const isFert = (x: Assignment) => (x.category.toLowerCase() === "fertilizer") === f.fertilizer
  // the station picked in the form for this kind of product (pay counts per station and kind); without one the
  // backend adds it at that mandi
  const a = live.assignments.find((x) => x.station === f.station && isFert(x))
  const filled = f.items.filter((it) => it.min.trim() || it.max.trim())
  if (!filled.length) return null
  return deliver({
    ...(a ? { assignment_id: a.id } : { station: f.station, category: f.fertilizer ? "Fertilizer" : "Grain" }),
    product: f.product,
    report_date: pkToday(),
    status: "sent",
    completeness: filled.length === f.items.length ? "full" : "partial",
    items: filled.map((it) => ({ name: it.name, price_min: num(it.min), price_max: num(it.max), rate_type: it.rateType || undefined })),
  })
}
