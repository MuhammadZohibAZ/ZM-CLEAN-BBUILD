import { useEffect, useRef, useState, type MutableRefObject } from "react";

import { LockIconSVG } from "../../../components/icons";
import { getProductSelectionsForDivision, PRODUCT_DIVISIONS } from "../../../shared/data/catalog";
import { getproductIconSrc } from "../../../shared/data/icons";
import { getProductPngIcon } from "../../../shared/data/productPngIcons";
import { URDU_FONT, useLang } from "../../../shared/i18n/LangProvider";
import type { Screen } from "../../../shared/types";

type Division = (typeof PRODUCT_DIVISIONS)[number];

// ─── The fold (as WhatsApp's status row) ─────────────────────────────────────
// It follows the scroll: --fold goes 0 → 1 over one row's height of scrolling. First (0 → 1/3) the names,
// badges and side circles fade; then (0.15 → 1) the first three circles glide into the middle of the title
// row, shrinking and overlapping, while the row's height closes. Scrolling back plays it in reverse.
/** Fades: names, badges, side circles and the title, gone by a third of the way. */
const FADE = "clamp(0, calc(1 - var(--fold, 0) * 3), 1)";
/** Glide: how far the three circles have moved toward the cluster (0 at the start, 1 folded). */
const GLIDE = "clamp(0, calc((var(--fold, 0) - 0.15) / 0.85), 1)";
/** Hidden as soon as the fold starts (the gliding copies take the first three circles' place). */
const HIDE_ON_FOLD = "clamp(0, calc(1 - var(--fold, 0) * 1000), 1)";
const SHOW_ON_FOLD = "clamp(0, calc(var(--fold, 0) * 1000), 1)";
/** Smooths the steps between scroll events. */
const FOLLOW = "90ms linear";
/** The folded cluster: circle size and how much each overlaps the one before. */
const CLUSTER_SIZE = 40;
const CLUSTER_OVERLAP = 12;
const lerp = (a: string, b: string) => `calc(var(${a}) + (var(${b}) - var(${a})) * ${GLIDE})`;

/** Icons drawn edge to edge in a square (no empty margin): shown smaller so
 * the whole square fits inside the round frame (a circle's inner square is ~70%). */
const FULL_BLEED_ICONS = new Set(["Edible Oil"]);

/**
 * Original Home · "Products": the user's active products (green ring, tap to
 * open the by-product screen) followed by locked ones (tap to subscribe), with
 * a "View All" button for the full category grid.
 */
export function HomeProductsSection({
  activeProducts,
  lockedProducts,
  getVerticalForProduct,
  handleOrientationTap,
  handleLockedProductClick,
  onViewAll,
  push,
  voiceGuideActive,
  highlight,
  foldControl,
  onUnfold,
}: {
  activeProducts: Division[];
  lockedProducts: Division[];
  getVerticalForProduct: (name: string) => string;
  handleOrientationTap: (key: string, speakMsg: string, navigateFn: () => void) => void;
  handleLockedProductClick: (divName: string, verticalFor?: string) => void;
  /** Opens the full product-category grid. */
  onViewAll: () => void;
  push: (s: Screen) => void;
  voiceGuideActive?: boolean;
  /** Product just found by search: ringed for a moment. */
  highlight?: string | null;
  /** Home sets the fold here as its content scrolls (0 open → 1 folded); no re-render per scroll step. */
  foldControl?: MutableRefObject<((p: number) => void) | null>;
  /** The cluster was tapped: scroll back up, which opens the circles again. */
  onUnfold?: () => void;
}) {
  const { lang, t, tc } = useLang();
  const sectionRef = useRef<HTMLElement | null>(null);
  const titleRowRef = useRef<HTMLDivElement | null>(null);
  const rowRef = useRef<HTMLDivElement | null>(null);
  const circleRefs = useRef<(HTMLDivElement | null)[]>([]);
  const ghostRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const last = useRef(0);
  const [folded, setFolded] = useState(false);
  const firstThree = activeProducts.slice(0, 3);

  useEffect(() => {
    if (!foldControl) return;
    foldControl.current = (p: number) => {
      const sec = sectionRef.current;
      if (!sec || p === last.current) return;
      // Leaving the open state: measure where the first three circles are now and where the cluster goes.
      if (last.current === 0 && p > 0) {
        const box = sec.getBoundingClientRect();
        const title = titleRowRef.current?.getBoundingClientRect();
        const cy = title ? title.top - box.top + title.height / 2 : 20;
        const step = CLUSTER_SIZE - CLUSTER_OVERLAP;
        const left = box.width / 2 - (CLUSTER_SIZE + step * (firstThree.length - 1)) / 2;
        firstThree.forEach((_, i) => {
          const c = circleRefs.current[i]?.getBoundingClientRect();
          const g = ghostRefs.current[i];
          if (!c || !g) return;
          g.style.setProperty("--x0", `${c.left - box.left}px`);
          g.style.setProperty("--y0", `${c.top - box.top}px`);
          g.style.setProperty("--s0", `${c.width}px`);
          g.style.setProperty("--x1", `${left + step * i}px`);
          g.style.setProperty("--y1", `${cy - CLUSTER_SIZE / 2}px`);
          g.style.setProperty("--s1", `${CLUSTER_SIZE}px`);
        });
        sec.style.setProperty("--row-h", `${rowRef.current?.offsetHeight ?? 200}px`);
      }
      last.current = p;
      sec.style.setProperty("--fold", String(p));
      setFolded(p >= 1);
    };
    return () => {
      foldControl.current = null;
    };
  }, [foldControl, firstThree]);

  return (
    <section
      ref={sectionRef}
      data-tour="products"
      style={{
        position: "relative",
        flexShrink: 0,
        // Clears the search bar, which hangs below the header photo: the same when folded, or the title and
        // circles would slide up behind it.
        paddingTop: "clamp(30px, 4.2vh, 48px)",
        paddingBottom: 0,
      }}
    >
      {/* The first three circles while folding: copies that glide from the row into the title row and shrink
          into an overlapping cluster. Folded, the cluster is a button that opens the row again. */}
      <button
        type="button"
        tabIndex={folded ? 0 : -1}
        aria-hidden={!folded}
        aria-label={lang === "ur" ? "اجناس دکھائیں" : "Show products"}
        onClick={onUnfold}
        style={{ all: "unset", position: "absolute", inset: 0, zIndex: 3, pointerEvents: "none", opacity: SHOW_ON_FOLD as unknown as number }}
      >
        {firstThree.map((div, i) => (
          <span
            key={div.name}
            ref={(el) => {
              ghostRefs.current[i] = el;
            }}
            style={{
              position: "absolute", left: 0, top: 0, zIndex: 3 - i, boxSizing: "border-box", borderRadius: "50%",
              width: lerp("--s0", "--s1"), height: lerp("--s0", "--s1"),
              transform: `translate(${lerp("--x0", "--x1")}, ${lerp("--y0", "--y1")})`,
              display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden", cursor: "pointer",
              pointerEvents: folded ? "auto" : "none",
              background: "#F4FAF7", border: "2.5px solid #087F63", boxShadow: "0 0 0 2px #fff, 0 6px 18px rgba(8,127,99,0.18)",
              transition: `transform ${FOLLOW}, width ${FOLLOW}, height ${FOLLOW}`,
            }}
          >
            <img src={getProductPngIcon(div.name) ?? getproductIconSrc(div.name, getVerticalForProduct(div.name))} alt="" style={{ width: "78%", height: "78%", objectFit: "contain" }} />
          </span>
        ))}
      </button>

      <div ref={titleRowRef} className="px-4 flex items-center justify-between mb-2.5" style={{ position: "relative" }}>
        <div className="flex items-center gap-1.5" style={{ opacity: FADE as unknown as number, transition: `opacity ${FOLLOW}` }}>

          <p
            style={{
              fontSize: 20,
              fontWeight: 800,
              color: "#183B34",
              letterSpacing: lang === "ur" ? "0" : "0.02em",
              fontFamily:
                lang === "ur"
                  ? URDU_FONT
                  : "inherit",
            }}
          >
            {t("Products")}
          </p>
        </div>

        {/* View All Button -- opens the full category grid (all ~20
            products, active + locked), not a jump into Wheat */}
        <button
          data-tour="viewall"
          onClick={() =>
            handleOrientationTap(
              "all-products",
              lang === "ur" ? "تمام مصنوعات" : "All Products",
              () => onViewAll(),
            )
          }
          className="tap-target zm-beam-border flex items-center justify-center rounded-full px-3 py-1 transition active:scale-95"
          style={{
            background: "rgba(255, 255, 255, 0.65)",
            border: "1.2px solid rgba(16, 185, 129, 0.35)",
            backdropFilter: "blur(8px)",
            WebkitBackdropFilter: "blur(8px)",
            color: "#087F63",
            fontSize: "12px",
            fontWeight: 700,
            gap: "4px",
            fontFamily: lang === "ur" ? URDU_FONT : "inherit",
          }}
        >
          <span>{lang === "ur" ? "سب دیکھیں" : "View All"}</span>
          <span style={{ fontSize: "12px", fontWeight: 800 }}>
            {lang === "ur" ? "←" : "›"}
          </span>
        </button>
      </div>

      {/* The row: its height closes as the fold goes on (side circles, names and badges fade first). */}
      <div style={{ overflow: "hidden", maxHeight: "calc(var(--row-h, 2000px) * (1 - var(--fold, 0)))", transition: `max-height ${FOLLOW}` }}>
      <div
        ref={rowRef}
        data-tour="products-row"
        aria-hidden={folded}
        className="flex items-start overflow-x-auto px-4 pb-1.5"
        style={{
          scrollbarWidth: "none",
          gap: "clamp(16px, 4.5vw, 22px)",
        }}
      >
        {activeProducts.map((div, idx) => {
          const lead = idx < 3;
          const verticalFor = getVerticalForProduct(div.name);

          return (
            <button
              key={div.name}
              data-home-product={div.name}
              onClick={() =>
                handleOrientationTap("product", tc(div.name), () => {
                  const selProducts = getProductSelectionsForDivision(div.name);
                  push({
                    id: "byproduct-combined",
                    products: selProducts,
                    active: 0,
                  });
                })
              }
              className="flex-shrink-0 flex flex-col items-center tap-target"
              style={{
                // At least the usual width; a long name ("Indian Sherbet Berry")
                // widens its own item so it stays one line at full size.
                minWidth: "clamp(102px, 26vw, 122px)",
                zIndex: voiceGuideActive ? 45 : undefined,
              }}
            >
              {/* Active Circle - Grown to fill space luxuriously */}
              <div
                ref={(el) => {
                  if (lead) circleRefs.current[idx] = el;
                }}
                className="zm-beam-border zm-beam-border-white"
                style={{
                  // The first three hand over to their gliding copies; the rest fade with the names.
                  opacity: (lead ? HIDE_ON_FOLD : FADE) as unknown as number,
                  width: "clamp(68px, calc(15vh - 28px), 116px)",
                  height: "clamp(68px, calc(15vh - 28px), 116px)",
                  borderRadius: "50%",
                  border: "3px solid #087F63",
                  background: "#F4FAF7",
                  outline: highlight === div.name ? "4px solid rgba(245, 158, 11, 0.75)" : "none",
                  outlineOffset: 3,
                  transform: highlight === div.name ? "scale(1.06)" : "none",
                  transition: `transform 250ms ease, outline-color 250ms ease, opacity ${FOLLOW}`,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  position: "relative",
                  boxShadow: "0 6px 18px rgba(8,127,99,0.22)",
                }}
              >
                <img
                  src={getProductPngIcon(div.name) ?? getproductIconSrc(div.name, verticalFor)}
                  alt={div.name}
                  style={{
                    width: FULL_BLEED_ICONS.has(div.name) ? "66%" : "80%",
                    height: FULL_BLEED_ICONS.has(div.name) ? "66%" : "80%",
                    objectFit: "contain",
                  }}
                />

              </div>

              {/* Name: one line at full size, so every ACTIVE badge sits at one height */}
              <span
                style={{
                  opacity: FADE as unknown as number,
                  marginTop: 6,
                  fontSize: 15,
                  fontWeight: 800,
                  color: "#183B34",
                  fontFamily:
                    lang === "ur"
                      ? URDU_FONT
                      : "inherit",
                  lineHeight: 1.15,
                  whiteSpace: "nowrap",
                }}
              >
                {tc(div.name)}
              </span>

              {/* Active Badge */}
              <span
                className="zm-beam-border zm-beam-border-white [@media(max-height:700px)]:hidden"
                style={{
                  opacity: FADE as unknown as number,
                  marginTop: 3,
                  padding: "2.5px 11px",
                  borderRadius: 9999,
                  background: "linear-gradient(135deg, rgba(8, 127, 99, 0.95), rgba(5, 150, 105, 0.9))",
                  border: "1px solid rgba(255, 255, 255, 0.5)",
                  backdropFilter: "blur(6px)",
                  WebkitBackdropFilter: "blur(6px)",
                  boxShadow: "0 2px 8px rgba(8, 127, 99, 0.25)",
                  color: "#fff",
                  fontSize: 9.5,
                  fontWeight: 800,
                  letterSpacing: "0.04em",
                  fontFamily:
                    lang === "ur"
                      ? URDU_FONT
                      : "inherit",
                }}
              >
                {t("ACTIVE")}
              </span>
            </button>
          );
        })}

        {/* Locked Products */}
        {lockedProducts.map((div) => {
          const verticalFor = getVerticalForProduct(div.name);
          const iconSrc = getProductPngIcon(div.name) ?? getproductIconSrc(div.name, verticalFor);

          return (
            <button
              key={div.name}
              data-home-product={div.name}
              onClick={() =>
                handleLockedProductClick(div.name, verticalFor)
              }
              className="flex-shrink-0 flex flex-col items-center tap-target"
              style={{
                width: "clamp(74px, 18vw, 86px)",
                opacity: FADE as unknown as number,
                transition: `opacity ${FOLLOW}`,
              }}
            >
              {/* Locked circle */}
              <div
                className="zm-beam-border zm-beam-border-green"
                style={{
                  width: "clamp(56px, calc(10vh - 6px), 80px)",
                  height: "clamp(56px, calc(10vh - 6px), 80px)",
                  outline: highlight === div.name ? "4px solid rgba(245, 158, 11, 0.75)" : "none",
                  outlineOffset: 3,
                  marginTop: "max(0px, calc(2.5vh - 11px))",
                  borderRadius: "50%",
                  background: "#E4EFE9",
                  border: "1.5px solid #BDD9CD",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  position: "relative",
                  overflow: "hidden",
                  boxShadow: "0 2px 6px rgba(18,65,48,0.06)",
                }}
              >
                <img
                  src={iconSrc}
                  alt={div.name}
                  style={{
                    width: "75%",
                    height: "75%",
                    objectFit: "contain",
                    filter: "blur(2px) grayscale(20%)",
                    opacity: 0.55,
                    position: "absolute",
                  }}
                />

                <div
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: "50%",
                    background: "rgba(255, 255, 255, 0.85)",
                    backdropFilter: "blur(2px)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    position: "relative",
                    zIndex: 2,
                    border: "1px solid rgba(255, 255, 255, 0.9)",
                  }}
                >
                  <LockIconSVG
                    size={12}
                    color="#2A483E"
                  />
                </div>
              </div>

              <span
                style={{
                  marginTop: 4,
                  fontSize: 13,
                  color: "#475F57",
                  fontWeight: 700,
                  textAlign: "center",
                  lineHeight: 1.15,
                  maxWidth: 76,
                  fontFamily:
                    lang === "ur"
                      ? URDU_FONT
                      : "inherit",
                }}
              >
                {tc(div.name)}
              </span>

              <span
                className="zm-beam-border zm-beam-border-green"
                style={{
                  marginTop: 2,
                  padding: "2px 8px",
                  borderRadius: 9999,
                  background: "rgba(228, 240, 234, 0.75)",
                  border: "1px solid rgba(16, 185, 129, 0.35)",
                  backdropFilter: "blur(6px)",
                  WebkitBackdropFilter: "blur(6px)",
                  boxShadow: "0 1.5px 4px rgba(8, 127, 99, 0.08)",
                  color: "#35594C",
                  fontSize: 9,
                  fontWeight: 700,
                  whiteSpace: "nowrap",
                  fontFamily:
                    lang === "ur"
                      ? URDU_FONT
                      : "inherit",
                }}
              >
                {t("Subscribe")}
              </span>
            </button>
          );
        })}
      </div>
      </div>
    </section>

  );
}
