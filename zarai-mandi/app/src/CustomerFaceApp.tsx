import { UpdateDrop, screenFor } from "./customer-face/components/UpdatesSheet";
import { useAppConfig } from "./lib/adminFeed";
import { useState, useRef, useEffect } from "react";

import { FloatingMiniPlayer } from "./customer-face/components/FloatingMiniPlayer";
import { BottomNav } from "./customer-face/navigation/BottomNav";
import { VoiceQueryOverlay } from "./customer-face/navigation/VoiceQueryOverlay";
import { BillingScreen } from "./customer-face/screens/billing/BillingScreen";
import { ByProductCombinedScreen } from "./customer-face/screens/byproducts/ByProductCombinedScreen";
import { walletNumberFrom } from "./customer-face/shared/data/billing";
import { HomeScreen } from "./customer-face/screens/home/original/HomeScreen";
import { ProductRatesScreen } from "./customer-face/screens/product-rates/ProductRatesScreen";
import { NewsVideosScreen } from "./customer-face/screens/ZaraiReelsScreen";
import { UpdatesScreen } from "./customer-face/screens/updates/UpdatesScreen";
import {
  PRODUCT_ID_TO_NAME,
  SUBSCRIBED_PRODUCTS,
  TODAY_ONLY_PRODUCTS,
  getProductSelectionsForDivision,
  getVerticalForProduct,
} from "./customer-face/shared/data/catalog";
import { ZARAI_REELS, type ZaraiReel } from "./customer-face/shared/data/reels";
import { useLang } from "./customer-face/shared/i18n/LangProvider";
import { ZM_THEME_CSS } from "./customer-face/shared/theme";
import {
  type AppProps,
  type FeedFilter,
  type LocationScope,
  type NavTab,
  type ProfileSetupData,
  type RateItem,
  type Screen,
} from "./customer-face/shared/types";
import { speakText } from "./customer-face/shared/voice";
import { setFullBleed } from "./lib/device-bridge";
import { CompleteProfileModal } from "./customer-face/sheets/complete-profile/CompleteProfileModal";
import { FeedModal } from "./customer-face/sheets/FeedModal";
import { LocationScopeSheet } from "./customer-face/sheets/LocationScopeSheet";
import { ScreenTips, resetScreenTips, type TourScreen } from "./customer-face/components/AppTour";
import { FeatureIntro, resetFeatureIntros } from "./customer-face/components/features/FeatureIntro";
import type { TryPlace } from "./customer-face/components/features/tryFeature";

// Compare (with its live-data adapter) is split out of the main bundle.

function AppInner({
  initialUserData,
  activeRole = "customer",
  hasRepAccount = false,
  onSwitchRole,
  onStartRepOnboarding,
  onRestartOnboarding,
}: AppProps) {
  useEffect(() => {
    if (initialUserData?.products && Array.isArray(initialUserData.products)) {
      initialUserData.products.forEach((p) => {
        const mapped = PRODUCT_ID_TO_NAME[p.toLowerCase()] || p;
        SUBSCRIBED_PRODUCTS.add(mapped);
      });
    }
  }, [initialUserData]);

  const { lang, voiceEnabled } = useLang();
  const [stack, setStack] = useState<Screen[]>([{ id: "home" }]);
  const [activeNav, setActiveNav] = useState<NavTab>("home");
  // Set by the Settings tab: Home opens its account pages once, then clears it
  // (Home is re-created on every tab switch and would otherwise open them again).
  const [accountRequest, setAccountRequest] = useState(0);
  const [feedOpen, setFeedOpen] = useState(false);
  const [feedFilter, setFeedFilter] = useState<FeedFilter>({
    products: [],
    byproducts: [],
    stations: [],
    rateTypes: [],
  });

  // Lifted Profile & Subscription state shared across screens
  const [profileCompleted, setProfileCompleted] = useState(false);
  const [completeProfileOpen, setCompleteProfileOpen] = useState(false);
  const [userSubscribedList, setUserSubscribedList] = useState<string[]>(() => {
    const raw = initialUserData?.products;
    if (raw && raw.length > 0) {
      return raw.map((p) => PRODUCT_ID_TO_NAME[p.toLowerCase()] || p);
    }
    return ["Wheat"];
  });

  const [profileSetupData, setProfileSetupData] = useState<ProfileSetupData>(
    () => ({
      step: 1,
      furthestStep: 1,
      province: initialUserData?.province || "Punjab",
      district:
        initialUserData?.district || initialUserData?.city || "Pakpattan",
      city: initialUserData?.city || "Pakpattan Mandi",
      selectedMandis: [initialUserData?.city || "Pakpattan Mandi"],
      selectedProds: ["Wheat"],
      dur: 0,
      customMode: false,
      customMonths: 3,
      paymentType: "wallet",
      walletProvider: "jazzcash",
      walletNumber: walletNumberFrom(initialUserData?.phone),
      walletCnic: "",
      walletPromptSent: false,
      directMethod: "jazzcash",
      hasReceipt: false,
      cardNumber: "",
      cardExpiry: "",
      cardCvv: "",
      cardHolder: initialUserData?.name || "Muhammad Arif",
    }),
  );

  const updateProfileSetupData = (partial: Partial<ProfileSetupData>) => {
    setProfileSetupData((prev) => ({ ...prev, ...partial }));
  };

  const handleCompleteProfileSubmit = (
    selected: string[],
    locationData?: { province: string; district: string; city: string },
  ) => {
    const mapped = selected.map((p) => PRODUCT_ID_TO_NAME[p.toLowerCase()] || p);
    const incoming = mapped.length > 0 ? mapped : ["Wheat"];
    const merged = profileCompleted
      ? Array.from(new Set([...userSubscribedList, ...incoming]))
      : incoming;
    merged.forEach((p) => {
      SUBSCRIBED_PRODUCTS.add(p);
      TODAY_ONLY_PRODUCTS.add(p);
    });
    setUserSubscribedList(merged);
    updateProfileSetupData({ selectedProds: merged });
    if (locationData && initialUserData) {
      initialUserData.province = locationData.province;
      initialUserData.district = locationData.district;
      initialUserData.city = locationData.city;
    }
    setProfileCompleted(true);
    setCompleteProfileOpen(false);
  };

  const handleSubscribeProduct = (productName: string) => {
    const mapped = PRODUCT_ID_TO_NAME[productName.toLowerCase()] || productName;
    SUBSCRIBED_PRODUCTS.add(mapped);
    TODAY_ONLY_PRODUCTS.add(mapped);
    setUserSubscribedList((prev) => {
      if (prev.includes(mapped)) return prev;
      return [...prev, mapped];
    });
    updateProfileSetupData({
      selectedProds: Array.from(new Set([...profileSetupData.selectedProds, mapped])),
    });
    setProfileCompleted(true);
  };

  // Your Picks — user-favourited byproducts, shared app-wide
  const [pickedByproducts, setPickedByproducts] = useState<RateItem[]>([]);
  const togglePickBP = (item: RateItem) =>
    setPickedByproducts((prev) => {
      const key = `${item.vertical}|${item.product}|${item.byproduct}`;
      const exists = prev.some(
        (p) => `${p.vertical}|${p.product}|${p.byproduct}` === key,
      );
      return exists
        ? prev.filter(
          (p) => `${p.vertical}|${p.product}|${p.byproduct}` !== key,
        )
        : [...prev, { ...item, location: item.location ?? locationScope }];
    });
  const isPickedBP = (item: RateItem) =>
    pickedByproducts.some(
      (p) =>
        p.vertical === item.vertical &&
        p.product === item.product &&
        p.byproduct === item.byproduct,
    );

  // Contextual location scope, shared across the product/detail flow
  const [locationScope, setLocationScope] = useState<LocationScope>({
    kind: "pakistan",
    label: "All Pakistan",
  });
  const [locSheet, setLocSheet] = useState(false);

  // Floating mini-player state (YouTube style when navigating away from video feed)
  const [floatingVideo, setFloatingVideo] = useState<{
    reel: ZaraiReel;
    isPlaying: boolean;
    isMuted: boolean;
  } | null>(null);
  const currentVideoStateRef = useRef<{
    reel: ZaraiReel;
    isPlaying: boolean;
    isMuted: boolean;
  }>({
    reel: ZARAI_REELS[0],
    isPlaying: true,
    isMuted: false,
  });

  const current = stack[stack.length - 1];
  // settings from the admin panel (feature switches, banner); refreshed every minute
  const appConfig = useAppConfig();

  // Screen tips: each screen's own short tour, the first time it is opened
  // (see components/AppTour.tsx). Settings → App Tour shows them all again.
  // "Continue tour": back to the screen the tour is on (its product: the first one, Wheat).
  const tourNavigate = (s: TourScreen) => {
    const products = getProductSelectionsForDivision("Wheat");
    const bp: Screen = { id: "byproduct-combined", products, active: 0 };
    if (s === "home") {
      setActiveNav("home");
      setStack([{ id: "home" }]);
    } else if (s === "product") {
      setActiveNav("home");
      setStack([{ id: "home" }, bp]);
    } else if (s === "rates") {
      setActiveNav("home");
      setStack([{ id: "home" }, bp, { id: "product-rates", vertical: getVerticalForProduct("Wheat"), product: "Wheat", byproduct: "Wheat" }]);
    } else if (s === "updates" || s === "news") {
      setActiveNav(s);
      setStack([{ id: s }]);
    }
  };
  // "Try Feature Now" on a feature pop-up: the screen that feature is on (components/features/tryFeature.tsx).
  const openFeatureScreen = (p: TryPlace) => {
    if (p === "account") setAccountRequest((n) => n + 1);
    else if (p === "billing") setStack([{ id: "home" }, { id: "billing", product: "Wheat", vertical: getVerticalForProduct("Wheat") }]);
    else if (p !== "home") {
      if (p === "news") setFloatingVideo(null);
      tourNavigate(p);
    }
  };
  const startTour = () => {
    resetScreenTips();
    resetFeatureIntros();
  };

  // Home's photo hero and Reels' video run under the status bar in the
  // desktop phone mockup.
  const fullBleed = current.id === "home" || current.id === "news";
  useEffect(() => {
    setFullBleed(fullBleed);
    return () => setFullBleed(false);
  }, [fullBleed]);
  const push = (s: Screen) => {
    if (activeNav === "news" || current.id === "news") {
      setFloatingVideo({ ...currentVideoStateRef.current });
    }
    setStack((p) => [...p, s]);
  };
  const pop = () => {
    const doPop = () => setStack((p) => (p.length > 1 ? p.slice(0, -1) : p));
    if (voiceEnabled) {
      speakText(lang === "ur" ? "واپس" : "Back");
      setTimeout(doPop, 850);
      return;
    }
    doPop();
  };
  const replace = (s: Screen) => setStack((p) => [...p.slice(0, -1), s]);

  const handleNav = (tab: NavTab) => {
    setVoicePhase("idle");
    const doNav = () => {
      if (activeNav === "news" && tab !== "news") {
        // User navigated away from video section -> minimize to floating mini player
        setFloatingVideo({ ...currentVideoStateRef.current });
      } else if (tab === "news") {
        // User entered video section -> clear floating mini player
        setFloatingVideo(null);
      }
      if (tab === "settings") {
        // Settings = the account pages, opened over Home.
        setActiveNav("home");
        setStack([{ id: "home" }]);
        setAccountRequest((n) => n + 1);
        return;
      }
      setActiveNav(tab);
      if (tab === "home" || tab === "news" || tab === "updates") {
        setStack([{ id: tab }]);
      }
    };

    if (voiceEnabled) {
      let speech = "";
      if (tab === "home") speech = lang === "ur" ? "مرکزی صفحہ" : "Home";
      else if (tab === "news") speech = lang === "ur" ? "تفریح" : "Entertainment";
      else if (tab === "updates") speech = lang === "ur" ? "غلہ منڈی اپڈیٹس" : "Market Updates";
      else if (tab === "settings") speech = lang === "ur" ? "ترتیبات" : "Settings";
      if (speech) speakText(speech);
      setTimeout(doNav, 850);
      return;
    }
    doNav();
  };

  const openFeed = (filter?: Partial<FeedFilter>) => {
    setFeedFilter({
      products: [],
      byproducts: [],
      stations: [],
      rateTypes: [],
      ...filter,
    });
    setFeedOpen(true);
  };

  type ComRatesScr = Extract<Screen, { id: "product-rates" }>;
  type CombinedScr = Extract<Screen, { id: "byproduct-combined" }>;
  type BillingScr = Extract<Screen, { id: "billing" }>;
  type UpdatesScr = Extract<Screen, { id: "updates" }>;

  const [voicePhase, setVoicePhase] = useState<
    "idle" | "orientation" | "query"
  >("idle");

  const handleVoiceTap = () => {
    if (voicePhase !== "idle") {
      setVoicePhase("idle");
      return;
    }
    // Orientation guide only makes sense on home screen
    if (current.id === "home") setVoicePhase("orientation");
  };
  const handleVoiceHold = () => {
    setVoicePhase("query");
  };

  // The Updates page lights its tab whether opened from the nav or from a rates screen's "View all".
  const navActive: NavTab =
    current.id === "updates"
      ? "updates"
      : (["news"] as NavTab[]).includes(activeNav) && stack.length === 1
        ? activeNav
        : "home";

  return (
    <div
      className={`zm-shell relative flex flex-col w-full h-full overflow-hidden ${lang === "ur" ? "lang-ur" : ""}`}
      dir={lang === "ur" ? "rtl" : "ltr"}
      style={{
        height: "100%",
        background: "#F1F7F4",
        fontFamily:
          lang === "ur"
            ? "'Jameel Noori Nastaleeq', 'Noto Nastaliq Urdu', -apple-system, sans-serif"
            : "'Inter', 'Poppins', sans-serif",
      }}
    >
      <div
        className="relative flex-1 overflow-hidden flex flex-col"
        style={{ minHeight: 0 }}
      >
        {current.id === "home" && (
            <HomeScreen
              push={push}
              reopenViewAll={(current as { viewAll?: boolean }).viewAll}
              onOpenFromViewAll={(s) => setStack((p) => [...p.slice(0, -1), { id: "home", viewAll: true }, s])}
              onViewAllClosed={() => replace({ id: "home" })}
              openAccountRequest={accountRequest}
              onStartTour={startTour}
              onAccountRequestHandled={() => setAccountRequest(0)}
              setFeedOpen={(v) => {
                if (v) openFeed({});
                else setFeedOpen(false);
              }}
              pickedByproducts={pickedByproducts}
              togglePickBP={togglePickBP}
              isPickedBP={isPickedBP}
              setPickedByproducts={setPickedByproducts}
              voiceGuideActive={voicePhase === "orientation"}
              onVoiceGuideClose={() => setVoicePhase("idle")}
              initialUserData={initialUserData}
              activeRole={activeRole}
              hasRepAccount={hasRepAccount}
              onSwitchRole={onSwitchRole}
              onStartRepOnboarding={onStartRepOnboarding}
              onRestartOnboarding={onRestartOnboarding}
              profileCompleted={profileCompleted}
              setProfileCompleted={setProfileCompleted}
              completeProfileOpen={completeProfileOpen}
              setCompleteProfileOpen={setCompleteProfileOpen}
              profileSetupData={profileSetupData}
              updateProfileSetupData={updateProfileSetupData}
              onCompleteProfileSubmit={handleCompleteProfileSubmit}
              userSubscribedList={userSubscribedList}
              setUserSubscribedList={setUserSubscribedList}
            />
        )}
        {current.id === "byproduct-combined" && (
          <ByProductCombinedScreen
            products={(current as CombinedScr).products}
            active={(current as CombinedScr).active}
            push={push}
            replace={replace}
            onBack={pop}
            isPickedBP={isPickedBP}
            togglePickBP={togglePickBP}
            locationScope={locationScope}
            onOpenLocation={() => setLocSheet(true)}
            onSelectLocation={(s) => setLocationScope(s)}
            profileCompleted={profileCompleted}
            onOpenSubscribe={() => setCompleteProfileOpen(true)}
          />
        )}
        {current.id === "product-rates" && (
          <ProductRatesScreen
            key={`${(current as ComRatesScr).product}|${(current as ComRatesScr).byproduct}`}
            replace={replace}
            vertical={(current as ComRatesScr).vertical}
            product={(current as ComRatesScr).product}
            byproduct={(current as ComRatesScr).byproduct}
            onBack={pop}
            push={push}
            isPickedBP={isPickedBP}
            togglePickBP={togglePickBP}
            locationScope={locationScope}
            onOpenLocation={() => setLocSheet(true)}
            initialRateType={(current as ComRatesScr).initialRateType}
            initialMandi={(current as ComRatesScr).initialMandi}
            initialScope={(current as ComRatesScr).initialScope}
            initialVariety={(current as ComRatesScr).initialVariety}
            initialNewOld={(current as ComRatesScr).initialNewOld}
            initialColor={(current as ComRatesScr).initialColor}
            initialSpec={(current as ComRatesScr).initialSpec}
            initialCondition={(current as ComRatesScr).initialCondition}
            initialOrigin={(current as ComRatesScr).initialOrigin}
            initialMoisture={(current as ComRatesScr).initialMoisture}
            initialStatDate={(current as ComRatesScr).initialStatDate}
            initialAvgMin={(current as ComRatesScr).initialAvgMin}
            initialAvgMax={(current as ComRatesScr).initialAvgMax}
            initialTotalArrival={(current as ComRatesScr).initialTotalArrival}
            initialMarkets={(current as ComRatesScr).initialMarkets}
          />
        )}
        {current.id === "news" && (
          <NewsVideosScreen
            profileCompleted={profileCompleted}
            onOpenCompleteProfile={() => setCompleteProfileOpen(true)}
            onActiveReelChange={(reel, isPlaying, isMuted) => {
              currentVideoStateRef.current = { reel, isPlaying, isMuted };
            }}
            onMinimize={(reel, isPlaying, isMuted) => {
              setFloatingVideo({ reel, isPlaying, isMuted });
              handleNav("home");
            }}
          />
        )}
        {current.id === "updates" && (
          <UpdatesScreen
            key={(current as UpdatesScr).focus?.byproduct ?? "all"}
            focus={(current as UpdatesScr).focus}
            seed={(current as UpdatesScr).seed}
            favourites={pickedByproducts}
            onBack={stack.length > 1 ? pop : undefined}
            push={push}
          />
        )}
        {current.id === "billing" && (
          <BillingScreen
            product={(current as BillingScr).product}
            vertical={(current as BillingScr).vertical}
            onBack={pop}
            push={push}
            onSubscribeSuccess={handleSubscribeProduct}
          />
        )}
      </div>
      {floatingVideo && current.id !== "news" && (
        <FloatingMiniPlayer
          video={floatingVideo}
          onExpand={() => {
            handleNav("news");
            setFloatingVideo(null);
          }}
          onClose={() => setFloatingVideo(null)}
          onTogglePlay={() => {
            setFloatingVideo((prev) =>
              prev ? { ...prev, isPlaying: !prev.isPlaying } : null,
            );
          }}
        />
      )}
      <BottomNav
        active={navActive}
        onNav={handleNav}
        onVoiceTap={handleVoiceTap}
        onVoiceHold={handleVoiceHold}
        voiceActive={voicePhase !== "idle"}
      />
      {voicePhase === "query" && (
        <VoiceQueryOverlay
          onClose={() => setVoicePhase("idle")}
          onNavigate={(s) => {
            setVoicePhase("idle");
            setActiveNav("home");
            setStack([{ id: "home" }, s]);
          }}
        />
      )}
      {feedOpen && (
        <FeedModal
          initialFilter={feedFilter}
          onClose={() => setFeedOpen(false)}
        />
      )}
      {locSheet && (
        <LocationScopeSheet
          scope={locationScope}
          onSelect={(s) => {
            setLocationScope(s);
            setLocSheet(false);
          }}
          onClose={() => setLocSheet(false)}
        />
      )}
      <ScreenTips enabled={activeRole === "customer" && appConfig.features?.tutorial !== false} navigate={tourNavigate} />
      {/* App features: a pop-up on Home each time the app opens, with "Try Feature Now" */}
      {activeRole === "customer" && (
        <FeatureIntro screen={current.id} hidden={completeProfileOpen || voicePhase !== "idle" || feedOpen || locSheet} onOpenPlace={openFeatureScreen} />
      )}
      {/* a rate the admin approves (or an announcement) drops down while the app is open */}
      {activeRole === "customer" && <UpdateDrop onOpen={(u) => { const s = screenFor(u); if (s) push(s); }} />}
      {completeProfileOpen && (
        <CompleteProfileModal
          data={profileSetupData}
          onUpdateData={updateProfileSetupData}
          onClose={() => setCompleteProfileOpen(false)}
          onComplete={handleCompleteProfileSubmit}
          initialUserData={initialUserData}
        />
      )}
    </div>
  );
}

// Language state comes from the LangProvider in App.tsx (shared with onboarding);
// the customer app adds its own theme CSS.
export default function CustomerFaceApp(props: AppProps) {
  return (
    <>
      <style>{ZM_THEME_CSS}</style>
      <AppInner {...props} />
    </>
  );
}