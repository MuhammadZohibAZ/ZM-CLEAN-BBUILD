import { useEffect, useRef, useState } from "react"
import { TEST_MODE } from "./lib/testMode"
import { preloadFonts } from "./lib/fonts"
import { onDevCommand, publishDevControls } from "./lib/device-bridge"
import OnboardingFlow, { type OnboardingUserData } from "./onboarding/OnboardingFlow"
import CustomerFaceApp from "./CustomerFaceApp"
import { LangProvider } from "./customer-face/shared/i18n/LangProvider"
import { hasRepAccountOnPhone, openRepApp, saveRepAccount } from "./lib/repAccount"
import { becomeRep, registerAccount, signOut } from "./lib/backend"

// /?as=rep opens rep sign-up, /?as=rep-signin rep sign-in (the rep app at /rep.html sends people here)
const AS = new URLSearchParams(window.location.search).get("as")

export default function App() {
  // The test link (?test=1) opens straight into the app, skipping sign-up.
  const [stage, setStage] = useState<"onboarding" | "customer_face">(() =>
    new URLSearchParams(window.location.search).get("test") === "1" ? "customer_face" : "onboarding",
  )
  const [authMode, setAuthMode] = useState<"register" | "signin">(AS === "rep-signin" ? "signin" : "register")
  const [initialRole, setInitialRole] = useState<"customer" | "representative">(AS === "rep" || AS === "rep-signin" ? "representative" : "customer")
  const [activeRole, setActiveRole] = useState<"customer" | "representative">("customer")
  const [hasRepAccount, setHasRepAccount] = useState(hasRepAccountOnPhone)
  const [userData, setUserData] = useState<OnboardingUserData | null>(null)

  const handleOnboardingComplete = async (data: OnboardingUserData) => {
    setUserData(data)
    // backend running: create the account (no-op for sign-in or when it isn't running)
    try {
      await registerAccount(data)
    } catch (e) {
      console.warn("register:", e)
    }
    if (data.role === "representative") {
      // the rep app (P4) is its own installable page: save the account on this phone, then open it
      saveRepAccount(data)
      setHasRepAccount(true)
      openRepApp()
      return
    } else {
      setActiveRole("customer")
    }
    setStage("customer_face")
  }

  const handleRestartOnboarding = (mode: "register" | "signin" = "signin") => {
    void signOut()
    setAuthMode(mode)
    setInitialRole("customer")
    setStage("onboarding")
  }

  const handleStartRepOnboarding = async (quick?: boolean) => {
    if (quick) {
      await becomeRep().catch((e) => console.warn("become rep:", e))
      // straight into the rep app with the customer's own details; wallet and CNIC can come later
      const u = userData
      saveRepAccount({
        name: u?.name || "Muhammad Arif",
        phone: u?.phone || u?.contact || "03001234567",
        contact: u?.contact || u?.phone || "03001234567",
        profession: u?.profession || "",
        role: "representative",
        products: u?.products?.length ? u.products : ["wheat"],
        city: u?.city || "Pakpattan",
        district: u?.district || u?.city || "Pakpattan",
        province: u?.province || "Punjab",
      })
      setHasRepAccount(true)
      openRepApp()
      return
    }
    setAuthMode("register")
    setInitialRole("representative")
    setStage("onboarding")
  }

  const handleSwitchRole = (newRole: "customer" | "representative") => {
    if (newRole === "representative") openRepApp()
    else setActiveRole(newRole)
  }

  // Testing pill: label + Skip/Reset, in test mode only and only beside the
  // desktop phone mockup (DevicePreview). On a phone it covered the app's own
  // buttons; the test link skips sign-up instead.
  const devLabel =
    stage === "onboarding"
      ? initialRole === "representative"
        ? "Rep Onboarding"
        : authMode === "signin"
          ? "Sign In"
          : "Onboarding"
      : activeRole === "representative"
        ? "Rep Dashboard"
        : "Customer App"
  const devAction = stage === "onboarding" ? "Skip ➔" : "↺ Reset"
  const devTitle = stage === "onboarding" ? "Skip to Customer App" : "Restart Onboarding"
  const handleDevAction = () => {
    if (stage === "onboarding") {
      setStage("customer_face")
    } else {
      setAuthMode("register")
      setInitialRole("customer")
      setStage("onboarding")
    }
  }
  const devActionRef = useRef(handleDevAction)
  devActionRef.current = handleDevAction

  useEffect(() => {
    if (TEST_MODE) publishDevControls({ label: devLabel, action: devAction, title: devTitle })
  }, [devLabel, devAction, devTitle])
  useEffect(() => (TEST_MODE ? onDevCommand(() => devActionRef.current()) : undefined), [])

  // Once this first screen is up, fetch the other screens' fonts, so none of them
  // first draws in a fallback font (and they don't slow this screen's start).
  useEffect(() => {
    const t = window.setTimeout(preloadFonts, 0)
    return () => window.clearTimeout(t)
  }, [])

  return (
    // One language for onboarding and the app (theme CSS comes with CustomerFaceApp).
    <LangProvider injectTheme={false}>
      <main
        className="w-full h-full min-h-screen flex justify-center bg-[#F1F7F4] overflow-hidden"
        style={{
          width: "100vw",
          height: "100dvh",
          margin: 0,
          padding: 0,
          background: "#F1F7F4",
        }}
      >

        {/* Responsive Mobile Container — fits any screen width/height */}
        <div
          className="zm-shell w-full h-full flex flex-col mx-auto relative overflow-hidden"
          style={{
            width: "100%",
            maxWidth: "480px",
            height: "100dvh",
            background: "#F1F7F4",
          }}
        >
          {stage === "onboarding" ? (
            <OnboardingFlow
              initialMode={authMode}
              initialRole={initialRole}
              onComplete={handleOnboardingComplete}
            />
          ) : (
            <CustomerFaceApp
              initialUserData={userData || undefined}
              activeRole={activeRole}
              hasRepAccount={hasRepAccount}
              onSwitchRole={handleSwitchRole}
              onStartRepOnboarding={handleStartRepOnboarding}
              onRestartOnboarding={handleRestartOnboarding}
            />
          )}
        </div>
      </main>
    </LangProvider>
  )
}