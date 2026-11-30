// The representative's account on this phone. Reps sign up in the customer app's onboarding
// (onboarding/repFields.tsx adds the wallet and CNIC); the rep app itself is the P4 app at /rep.html
// (src/_protos/p4.tsx). Until there is a rep API, the account lives in localStorage.
import type { OnboardingUserData } from "../onboarding/OnboardingFlow"
import { repByPhone } from "../_protos/p4-reps"
import { signOut } from "./backend"

const ACCOUNT = "zm-rep-account"
const P4_REP = "zm-rep" // which rep the P4 app shows (p4-reps.ts)
const SESSION = "zm-rep-session" // signed in; /rep.html checks it (rep.html)

export type RepAccount = {
  name: string
  whatsapp: string
  city: string
  district: string
  province: string
  wallet: string
  walletNumber: string
  accountTitle: string
  // photos go to the team once there is an upload API; for now only whether both were taken
  cnicPhotos: boolean
  at: number
}

export function hasRepAccountOnPhone() {
  try {
    return !!localStorage.getItem(ACCOUNT)
  } catch {
    return false
  }
}

export function saveRepAccount(d: OnboardingUserData) {
  const prev = readRepAccount()
  const r = d.rep
  const acc: RepAccount = {
    name: d.name,
    whatsapp: r?.whatsapp || prev?.whatsapp || d.contact || d.phone,
    city: d.city,
    district: d.district,
    province: d.province,
    wallet: r?.wallet || prev?.wallet || "",
    walletNumber: r?.walletNumber || prev?.walletNumber || "",
    accountTitle: r?.accountTitle || prev?.accountTitle || "",
    cnicPhotos: !!(r?.cnicFront && r?.cnicBack) || !!prev?.cnicPhotos,
    at: Date.now(),
  }
  try {
    localStorage.setItem(ACCOUNT, JSON.stringify(acc))
    localStorage.setItem(SESSION, "1")
    // a known rep's number opens the app with their own forms and pay
    const known = repByPhone(acc.whatsapp)
    if (known) localStorage.setItem(P4_REP, known.code)
  } catch {
    /* private window: the rep app opens on its demo rep */
  }
}

export function readRepAccount(): RepAccount | null {
  try {
    return JSON.parse(localStorage.getItem(ACCOUNT) || "null")
  } catch {
    return null
  }
}

/** Log out of the rep app: the account stays on the phone, the next open asks to sign in again. */
export async function signOutRep() {
  await signOut()
  try {
    localStorage.removeItem(SESSION)
  } catch {
    /* nothing saved */
  }
  window.location.assign("/?as=rep-signin")
}

export function openRepApp() {
  window.location.assign("/rep.html")
}
