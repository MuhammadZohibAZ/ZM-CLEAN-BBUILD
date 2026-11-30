// Rates sent today by mandi representatives (zarai-mandi/backend). A rate a rep sends from the
// rep app is published at once, so it shows here within a minute. When the backend isn't
// connected or nothing has been sent for this by-product, nothing is shown.
import { useEffect, useState } from "react";
import { api } from "../../../lib/backend";
import { type Fmt } from "./format";
import { C } from "./theme";

type FeedRow = {
  id: number;
  commodity: string;
  location: string;
  location_ur: string | null;
  district: string | null;
  rate_date: string;
  rate_type: string | null;
  price_min: number | null;
  price_max: number | null;
  submitted_at: string | null;
};

const REFRESH_MS = 60_000;
const MAX_ROWS = 6;

async function loadFeed(name: string): Promise<FeedRow[] | null> {
  const list = await api<{ id: number; name: string }[]>("GET", "/commodities?q=" + encodeURIComponent(name));
  if (!list?.length) return list ? [] : null;
  const exact = list.filter((c) => c.name.toLowerCase() === name.toLowerCase());
  const ids = (exact.length ? exact : list).slice(0, 10).map((c) => c.id);
  return api<FeedRow[]>("GET", "/rates/feed?commodity_id=" + ids.join(","));
}

export function LiveRepRates({ name, f }: { name: string; f: Fmt }) {
  const [rows, setRows] = useState<FeedRow[]>([]);

  useEffect(() => {
    let alive = true;
    const load = () =>
      loadFeed(name)
        .then((r) => alive && r && setRows(r.slice(0, MAX_ROWS)))
        .catch(() => {});
    load();
    const t = setInterval(load, REFRESH_MS);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [name]);

  if (!rows.length) return null;

  const when = (r: FeedRow) => {
    const d = r.submitted_at ? new Date(r.submitted_at) : null;
    const time = d ? d.toLocaleTimeString("en-PK", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Karachi" }) : "";
    return `${f.day(r.rate_date)}${time ? " · " + f.digits(time) : ""}`;
  };
  const price = (r: FeedRow) =>
    r.price_min != null && r.price_max != null && r.price_min !== r.price_max
      ? `${f.rs(r.price_min)} – ${f.rs(r.price_max)}`
      : f.rs((r.price_max ?? r.price_min) as number);

  return (
    <section
      aria-label={f.tx("Live rates from mandi representatives", "منڈی نمائندوں کے تازہ ریٹس")}
      style={{ margin: "0 16px 12px", padding: "12px 14px", borderRadius: 16, background: C.surface, border: `1px solid ${C.brandBorder}` }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
        <span style={{ width: 8, height: 8, borderRadius: 999, background: C.up, boxShadow: `0 0 0 4px ${C.upTint}` }} />
        <span style={{ fontSize: 13.5, fontWeight: 800, color: C.ink }}>{f.tx("Live from mandi representatives", "منڈی نمائندوں سے تازہ ریٹس")}</span>
      </div>
      {rows.map((r) => (
        <div key={r.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 0", borderTop: `1px solid ${C.lineSoft}` }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 14, fontWeight: 700, color: C.ink, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {f.tx(r.location, r.location_ur || r.location)}
              {r.commodity.toLowerCase() !== name.toLowerCase() && <span style={{ fontWeight: 500, color: C.muted }}> · {r.commodity}</span>}
            </div>
            <div style={{ fontSize: 12, color: C.muted }}>
              {[r.rate_type, when(r)].filter(Boolean).join(" · ")}
            </div>
          </div>
          <div style={{ fontSize: 14, fontWeight: 800, color: C.brandDeep, whiteSpace: "nowrap" }}>{price(r)}</div>
        </div>
      ))}
    </section>
  );
}
