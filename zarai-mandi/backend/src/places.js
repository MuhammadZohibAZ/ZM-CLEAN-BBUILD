import { M, insert } from "./db.js";
import { escapeRegex } from "./http.js";

/** The location for a typed city: an existing one by name (a city first), or a new city. */
export async function placeId(city, district, province) {
  const name = String(city ?? "").trim();
  if (!name) return null;
  const found = await M.Location.find({ name: new RegExp(`^${escapeRegex(name)}$`, "i") }, { _id: 1, kind: 1 }).sort({ _id: 1 }).lean();
  const pick = found.find((l) => l.kind === "city") ?? found[0];
  if (pick) return pick._id;
  return (await insert(M.Location, { name, district: district ?? null, province: province ?? null, kind: "city" }))._id;
}
