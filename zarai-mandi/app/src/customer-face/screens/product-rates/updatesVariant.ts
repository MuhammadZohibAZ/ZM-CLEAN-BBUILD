// Demo: alternative places for the mandi updates entry point on the Paddy 1509
// rates screen. Version 1 is the current line under the title; 2–4 are
// alternatives and 5–6 show the updates as news bulletins, picked from a rail beside the phone in the desktop mockup.
// Only the entry point changes: every version reads the same updates and the
// same read/unread state (mandiUpdates.ts).

import { useCallback, useEffect, useState } from "react";

import { onScreenVariantPick, publishScreenVariants } from "../../../lib/device-bridge";

/** Feature flag. Set VITE_SHOW_UPDATES_VARIANT_SWITCHER=false to show only Version 1. */
const FLAG = import.meta.env.VITE_SHOW_UPDATES_VARIANT_SWITCHER;
export const SHOW_UPDATES_VARIANT_SWITCHER = FLAG === undefined || FLAG === "" ? true : FLAG === "true" || FLAG === "1";

/** The only by-product the versions apply to. */
const DEMO_BYPRODUCT = "paddy 1509";

export type UpdatesVariant = 1 | 2 | 3 | 4 | 5 | 6;

export const UPDATES_VARIANTS: { id: UpdatesVariant; label: string; hint: string }[] = [
  { id: 1, label: "Current Design", hint: "Version 1: the updates line under the title (current design)" },
  { id: 2, label: "Floating Updates", hint: "Version 2: a floating updates pill at the bottom of the screen" },
  { id: 3, label: "Updates Tab", hint: "Version 3: an Updates tab with a red badge showing today's updates" },
  { id: 4, label: "Mandi Sheet Updates", hint: "Version 4: an updates pill beside the mandi name in the mandi sheet" },
  { id: 5, label: "News Below Table", hint: "Version 5: each mandi update as a news bulletin, in a news box under the mandi table" },
  { id: 6, label: "News Slider", hint: "Version 6: each mandi update as a news bulletin, in a floating news slider; tap to read" },
];

/** Versions 5 and 6: the updates as news bulletins, and where the news sits. */
export const newsPlacementOf = (v: UpdatesVariant) => (v === 5 ? "below" : v === 6 ? "slider" : null);

const URL_PARAM = "updatesVariant";

function parseVariant(raw: string | null | undefined): UpdatesVariant | null {
  const v = (raw ?? "").trim();
  return /^[1-6]$/.test(v) ? (Number(v) as UpdatesVariant) : null;
}

/** The screen always opens on Version 1 (current design); ?updatesVariant=N opens another (?news=below|slider: 5|6). */
function startingVariant(): UpdatesVariant {
  try {
    const q = new URLSearchParams(window.location.search);
    const news = q.get("news");
    return parseVariant(q.get(URL_PARAM)) ?? (news === "below" ? 5 : news === "slider" ? 6 : 1);
  } catch {
    return 1;
  }
}

/** Whether the versions apply to this by-product (flag on and Paddy 1509). */
export function updatesVariantsEnabled(byproduct: string) {
  return SHOW_UPDATES_VARIANT_SWITCHER && byproduct.trim().toLowerCase() === DEMO_BYPRODUCT;
}

/**
 * The version to show. While enabled, the mockup's rail lists the versions and
 * picking one switches this screen in place (no reload, no navigation).
 * Disabled: always Version 1, and no rail.
 */
export function useUpdatesVariant(enabled: boolean): UpdatesVariant {
  const [variant, setVariant] = useState<UpdatesVariant>(() => (enabled ? startingVariant() : 1));

  const pick = useCallback((v: UpdatesVariant) => setVariant(v), []);

  useEffect(() => {
    if (enabled) setVariant(startingVariant());
  }, [enabled]);

  // Tell the mockup which versions exist and which is showing.
  useEffect(() => {
    if (!enabled) return;
    publishScreenVariants({
      title: "Updates entry point",
      active: String(variant),
      placement: "side",
      options: UPDATES_VARIANTS.map((o) => ({ id: String(o.id), label: o.label, hint: o.hint })),
    });
  }, [enabled, variant]);

  // Picks from the mockup; the rail goes away when this screen closes.
  useEffect(() => {
    if (!enabled) return;
    const off = onScreenVariantPick((id) => {
      const v = parseVariant(id);
      if (v) pick(v);
    });
    return () => {
      off();
      publishScreenVariants(null);
    };
  }, [enabled, pick]);

  return enabled ? variant : 1;
}
