// Customer app (Mandi App) screens for the Figma export: Home → tap a product → its by-products (combined),
// then tap a by-product card → its rates page. Rendered with the real customer-app components.
import { useEffect, type ReactElement } from "react";
import { ByProductCombinedScreen } from "../customer-face/screens/byproducts/ByProductCombinedScreen";
import { ProductRatesScreen } from "../customer-face/screens/product-rates/ProductRatesScreen";
import { getProductSelectionsForDivision } from "../customer-face/shared/data/catalog";

const PRODUCT = new URLSearchParams(location.search).get("product") ?? "Wheat";
const BYPRODUCT = new URLSearchParams(location.search).get("bp") ?? "Wheat";
const noop = () => {};
// the rate cards measure their height once; ask again after the rates and charts have loaded
function Frame({ children, cardsTo }: { children: ReactElement; cardsTo?: string }) {
  // by-product cards are plain divs with a click handler: mark them so the export makes them taps
  useEffect(() => { if (!cardsTo) return; const t = setInterval(() => document.querySelectorAll(".grid.grid-cols-2 > *").forEach((el) => el.setAttribute("data-to", cardsTo)), 500); return () => clearInterval(t); }, [cardsTo]);
  // the 3D swiper peeks at the slides either side; on a flat Figma frame those slivers read as overflow, so hide them
  useEffect(() => {
    const t = setInterval(() => document.querySelectorAll<HTMLElement>('[aria-roledescription="slide"]').forEach((el) => { const r = el.getBoundingClientRect(); el.style.visibility = Math.abs(r.left + r.width / 2 - 200) > 100 ? "hidden" : "visible"; }), 400);
    return () => clearInterval(t);
  }, []);
  useEffect(() => { const t = [1500, 3000, 4500].map((ms) => setTimeout(() => window.dispatchEvent(new Event("resize")), ms)); return () => t.forEach(clearTimeout); }, []);
  return (
  <div data-screen style={{ height: "100%", display: "flex", flexDirection: "column", overflow: "hidden", background: "#F1F7F4", fontFamily: "'Inter', sans-serif" }}>{children}</div>
  );
}

export const CUST: Record<string, () => ReactElement> = {
  combined: () => (
    <Frame cardsTo="rates">
      <ByProductCombinedScreen products={getProductSelectionsForDivision(PRODUCT)} active={0} push={noop} replace={noop} onBack={noop} />
    </Frame>
  ),
  rates: () => <Rates />,
};
function Rates() {
  return (
    <Frame>
      <ProductRatesScreen vertical="Grains" product={PRODUCT} byproduct={BYPRODUCT} onBack={noop} push={noop} replace={noop} />
    </Frame>
  );
}
