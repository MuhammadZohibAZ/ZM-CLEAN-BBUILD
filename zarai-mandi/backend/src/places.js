import { one, run } from "./db.js";

export async function placeId(city, district, province) {
  const name = String(city ?? "").trim();
  if (!name) return null;
  const found = await one("SELECT id FROM locations WHERE lower(name)=lower($1) ORDER BY kind='city' DESC LIMIT 1", name);
  if (found) return found.id;
  return (await run("INSERT INTO locations (name,district,province,kind) VALUES ($1,$2,$3,'city') RETURNING id", name, district ?? null, province ?? null)).id;
}
