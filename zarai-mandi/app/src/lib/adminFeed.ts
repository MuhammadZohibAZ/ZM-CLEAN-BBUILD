// What the admin panel publishes, read by the apps (backend: GET /config, GET /updates):
// - config: banner, feature switches, trial lengths, price — the admin's App settings
// - updates: new rates the admin approved, announcements, videos — the bell list and the drop-down notice
// Both are polled every minute and kept on the phone, so the apps open with the last copy when offline.
// No backend (VITE_BACKEND_URL unset): defaults, and no updates.
import { useEffect, useState } from "react"
import { api } from "./backend"

export type AppConfig = {
  banner?: { on: boolean; text: string; text_ur: string; tone: "info" | "warn" | "good" }
  trial?: { account_days: number; product_days: number; history_days: number }
  price_month?: number
  features?: Partial<Record<"tutorial" | "videos" | "voice" | "product_trials" | "live_rep_rates", boolean>>
}
export type AppUpdate = {
  id: number
  audience: "all" | "customer" | "rep"
  kind: "rate" | "announcement" | "media" | "config"
  title: string
  title_ur: string | null
  body: string | null
  body_ur: string | null
  commodity_id: number | null
  commodity: string | null
  category: string | null
  link: string | null
  data: { rate_date?: string; price_min?: number; price_max?: number; rate_type?: string; commodity?: string; location?: string }
  created_at: string
}

const read = <T,>(k: string, d: T): T => {
  try {
    const v = localStorage.getItem(k)
    return v ? (JSON.parse(v) as T) : d
  } catch {
    return d
  }
}
const write = (k: string, v: unknown) => {
  try {
    localStorage.setItem(k, JSON.stringify(v))
  } catch {
    /* private window */
  }
}

// ── config ──
let config: AppConfig = read("zm-config", {})
const configListeners = new Set<(c: AppConfig) => void>()
let configTimer = 0
async function loadConfig() {
  const c = await api<AppConfig>("GET", "/config").catch(() => null)
  if (!c) return
  config = c
  write("zm-config", c)
  configListeners.forEach((f) => f(c))
}
export const appConfig = () => config
/** A feature switch from the admin panel (on unless the admin turned it off). */
export const featureOn = (f: keyof NonNullable<AppConfig["features"]>) => config.features?.[f] !== false

export function useAppConfig() {
  const [c, setC] = useState(config)
  useEffect(() => {
    configListeners.add(setC)
    if (!configTimer) {
      loadConfig()
      configTimer = window.setInterval(loadConfig, 60_000)
    }
    return () => {
      configListeners.delete(setC)
    }
  }, [])
  return c
}

// ── updates ──
type Feed = { list: AppUpdate[]; seen: number }
const SEEN = "zm-updates-seen"
let feed: Feed = { list: read<AppUpdate[]>("zm-updates", []), seen: read<number>(SEEN, 0) }
const feedListeners = new Set<(f: Feed) => void>()
const dropListeners = new Set<(u: AppUpdate) => void>()
let feedTimer = 0
let first = true
async function loadUpdates(audience: "customer" | "rep") {
  const list = await api<AppUpdate[]>("GET", `/updates?audience=${audience}&limit=40`).catch(() => null)
  if (!list) return
  const newest = feed.list[0]?.id ?? 0
  // a new one while the app is open drops down from the top (not on the first load: that's old news)
  if (!first) list.filter((u) => u.id > newest).slice(0, 2).reverse().forEach((u) => dropListeners.forEach((f) => f(u)))
  if (first && !feed.seen && list.length) feed.seen = list[0].id // first ever open: nothing counts as unread
  first = false
  feed = { ...feed, list }
  write("zm-updates", list)
  write(SEEN, feed.seen)
  feedListeners.forEach((f) => f(feed))
}

export function useUpdates(audience: "customer" | "rep" = "customer") {
  const [f, setF] = useState(feed)
  useEffect(() => {
    feedListeners.add(setF)
    if (!feedTimer) {
      loadUpdates(audience)
      feedTimer = window.setInterval(() => loadUpdates(audience), 60_000)
    }
    return () => {
      feedListeners.delete(setF)
    }
  }, [audience])
  const unread = f.list.filter((u) => u.id > f.seen).length
  const markSeen = () => {
    feed = { ...feed, seen: feed.list[0]?.id ?? feed.seen }
    write(SEEN, feed.seen)
    feedListeners.forEach((g) => g(feed))
  }
  return { list: f.list, unread, seen: f.seen, markSeen }
}

/** Calls back with each update that arrives while the app is open. */
export function useUpdateDrops(on: (u: AppUpdate) => void) {
  useEffect(() => {
    dropListeners.add(on)
    return () => {
      dropListeners.delete(on)
    }
  }, [on])
}
