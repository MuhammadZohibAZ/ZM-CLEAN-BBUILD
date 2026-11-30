// The signed-in rep from the backend, for the P4 rep app (rep.html → _repEntry.ts loads it before P4).
// p4-reps.ts builds REP from it, so every P4 screen shows the real rep: name, phone, wallet, stations.
// Backend not running: the last copy on this phone, else P4's sample reps as before.
import type { Rep } from "../_protos/p4-reps"
import { api, token } from "./backend"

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

export async function loadLiveRep() {
  if (!token()) return save(null)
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
const ids = new Map<string, number | null>()
async function commodityId(name: string) {
  if (!ids.has(name)) {
    const list = await api<{ id: number; name: string }[]>("GET", "/commodities?q=" + encodeURIComponent(name))
    ids.set(name, list?.find((c) => c.name.toLowerCase() === name.toLowerCase())?.id ?? list?.[0]?.id ?? null)
  }
  return ids.get(name) ?? null
}

/** P4 "Send": the typed rates go to the backend as today's report for that station (only for a backend rep). */
export async function sendLiveRates(f: { station: string; fertilizer: boolean; items: { name: string; min: string; max: string; rateType?: string | null }[] }) {
  if (!live || !token()) return null
  const at = live.assignments.filter((a) => a.station === f.station)
  const a = at.find((x) => (x.category.toLowerCase() === "fertilizer") === f.fertilizer) ?? at[0]
  if (!a) return null // no station given yet
  const filled = f.items.filter((it) => it.min.trim() || it.max.trim())
  const items = []
  for (const it of filled) {
    const id = await commodityId(it.name)
    if (id) items.push({ commodity_id: id, price_min: num(it.min), price_max: num(it.max), rate_type: it.rateType ?? undefined })
  }
  if (!items.length) return null
  return api("PUT", "/rep/submissions", {
    assignment_id: a.id,
    status: "sent",
    completeness: filled.length === f.items.length ? "full" : "partial",
    items,
  })
}
