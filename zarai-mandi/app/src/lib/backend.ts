// Client for the accounts backend (zarai-mandi/backend, `npm run dev` there → :8091).
// Sandbox rule: every call is optional. When the backend isn't running, calls return null
// and the app keeps working on this phone as before; when it answers "no" (wrong code etc.)
// they throw BackendError with its message.
import type { OnboardingUserData } from "../onboarding/OnboardingFlow"

const BASE =
  (import.meta.env.VITE_BACKEND_URL as string | undefined)?.replace(/\/$/, "") ||
  (import.meta.env.DEV ? "http://localhost:8091" : "")
const TOKEN = "zm-token"

export class BackendError extends Error {
  constructor(public status: number, message: string) {
    super(message)
  }
}

let signupToken: string | null = null

export function token(): string | null {
  try {
    return localStorage.getItem(TOKEN)
  } catch {
    return null
  }
}
function setToken(t: string | null) {
  try {
    if (t) localStorage.setItem(TOKEN, t)
    else localStorage.removeItem(TOKEN)
  } catch {
    /* private window: signed in for this page only */
  }
}

/** null = backend not reachable (keep the local behaviour) */
export const api = <T,>(method: string, path: string, body?: unknown, type?: string) => call<T>(method, path, body, type)
async function call<T>(method: string, path: string, body?: unknown, type?: string): Promise<T | null> {
  if (!BASE) return null
  const t = token()
  let res: Response
  try {
    res = await fetch(BASE + path, {
      method,
      headers: {
        ...(body !== undefined && { "content-type": type ?? "application/json" }),
        ...(t && { authorization: "Bearer " + t }),
      },
      body: body === undefined ? undefined : type ? (body as BodyInit) : JSON.stringify(body),
    })
  } catch {
    return null
  }
  const data = res.headers.get("content-type")?.includes("json") ? await res.json() : null
  if (res.status === 401 && t && path !== "/auth/verify") setToken(null) // session ended
  if (!res.ok) throw new BackendError(res.status, data?.error || `error ${res.status}`)
  return data as T
}

const contactBody = (contact: string) => (contact.includes("@") ? { email: contact.trim() } : { phone: contact })

/** Ask for a sign-in code. Returns the code itself while the backend runs in sandbox (dev) mode. */
export async function sendCode(contact: string) {
  signupToken = null
  const r = await call<{ ok: true; code?: string }>("POST", "/auth/otp", contactBody(contact))
  return r && { sandboxCode: r.code }
}

/** Check the code. registered: true = signed in to an existing account. */
export async function verifyCode(contact: string, code: string) {
  const r = await call<{ registered: boolean; token?: string; signup_token?: string }>("POST", "/auth/verify", { ...contactBody(contact), code })
  if (!r) return null
  if (r.token) setToken(r.token)
  signupToken = r.signup_token ?? null
  return { registered: r.registered }
}

/** Create the account after onboarding (only after a code was verified for a new number/email). */
export async function registerAccount(d: OnboardingUserData) {
  if (!signupToken) return null
  const rep = d.role === "representative" ? d.rep : undefined
  const r = await call<{ token: string; user: { id: number } }>("POST", "/auth/register", {
    signup_token: signupToken,
    role: rep || d.role === "representative" ? "rep" : "customer",
    name: d.name,
    profession: d.profession,
    phone: d.phone?.includes("@") ? undefined : d.phone,
    city: d.city,
    district: d.district,
    province: d.province,
    products: d.products,
    rep: rep && { wallet: rep.wallet, wallet_number: rep.walletNumber, account_title: rep.accountTitle, whatsapp: rep.whatsapp, terms_accepted: true },
  })
  if (!r) return null
  signupToken = null
  setToken(r.token)
  // CNIC photos go up once the account exists (private: only the rep and the team see them)
  if (rep?.cnicFront && rep?.cnicBack) {
    try {
      const up = (f: File) => call<{ id: number }>("POST", "/files?kind=cnic", f, f.type || "image/jpeg")
      const [front, back] = [await up(rep.cnicFront), await up(rep.cnicBack)]
      if (front && back) await call("PUT", "/rep/cnic", { front_id: front.id, back_id: back.id })
    } catch (e) {
      console.warn("CNIC upload:", e) // the rep app asks for a retake
    }
  }
  return r.user
}

/** "Become a Representative" from a signed-in customer account (wallet and CNIC can come later). */
export async function becomeRep() {
  if (!token()) return null
  return call("POST", "/me/rep", {}).catch((e) => (e instanceof BackendError && e.status === 409 ? true : Promise.reject(e)))
}

/** Test mode (backend SANDBOX): a rep app opened without an account signs in as this phone's test rep, so its
 * rates go to the admin panel for approval and on to the customer app. The same phone keeps the same test rep.
 * Returns false when the backend isn't reachable or refuses (not in sandbox). */
export async function startTestRep(name?: string | null, city?: string | null) {
  let device = ""
  try {
    device = localStorage.getItem("zm-device") || ""
    if (!device) {
      device = (crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`).replace(/[^A-Za-z0-9-]/g, "")
      localStorage.setItem("zm-device", device)
    }
  } catch {
    device = `tmp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
  }
  try {
    const r = await call<{ token: string }>("POST", "/auth/test-rep", { device_id: device, name: name || undefined, city: city || undefined })
    if (r?.token) setToken(r.token)
    return !!r?.token
  } catch (e) {
    console.warn("test rep:", e)
    return false
  }
}

export async function signOut() {
  if (token()) await call("POST", "/auth/logout", {}).catch(() => null)
  setToken(null)
  try {
    localStorage.removeItem("zm-rep-live") // lib/repLive.ts copy of the rep account
  } catch {
    /* private window */
  }
}

export const me = () => (token() ? call<Record<string, unknown>>("GET", "/me") : Promise.resolve(null))

// ── product trials (customer-face/shared/productTrials.ts keeps the local copy) ──
async function commodityId(name: string) {
  const list = await call<{ id: number; name: string }[]>("GET", "/commodities?q=" + encodeURIComponent(name))
  return list?.find((c) => c.name.toLowerCase() === name.toLowerCase())?.id ?? list?.[0]?.id ?? null
}
export async function startProductTrial(product: string) {
  if (!token()) return null
  const id = await commodityId(product)
  return id ? call("POST", "/trials", { commodity_id: id }) : null
}
export async function productTrials() {
  if (!token()) return null
  return call<{ trials: { product: string; starts_at: string; ends_at: string }[] }>("GET", "/trials")
}
