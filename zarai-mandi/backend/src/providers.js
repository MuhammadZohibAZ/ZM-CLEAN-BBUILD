/** SANDBOX=1 keeps demo behaviour on a hosted server: sign-in codes in the response, test payments. */
export const SANDBOX = process.env.SANDBOX === "1" || process.env.NODE_ENV !== "production";

export async function sendCode(target, code) {
  console.log(`[code] ${target}: ${code}`);
}

export async function sendPush(token, title, body) {
  console.log(`[push] ${token.slice(0, 8)}…: ${title} – ${body ?? ""}`);
}

export async function chargeWallet({ method, walletNumber, amount, mpin }) {
  if (!SANDBOX) return { ok: false, error: `${method} is not connected yet` };
  if (!/^\d{4,6}$/.test(String(mpin))) return { ok: false, error: "wrong MPIN" };
  return { ok: true, reference: `TEST-${method}-${Date.now()}`, walletNumber, amount };
}

export async function chargeSaved({ method, walletNumber, amount }) {
  if (!SANDBOX) return { ok: false, error: `${method} renewals are not connected yet` };
  if (process.env.SANDBOX_RENEWALS === "fail") return { ok: false, error: "not enough balance" };
  return { ok: true, reference: `TEST-RENEW-${method}-${Date.now()}`, walletNumber, amount };
}

export async function verifyGoogle(idToken) {
  const r = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`);
  if (!r.ok) return null;
  const t = await r.json();
  if (process.env.GOOGLE_CLIENT_ID && t.aud !== process.env.GOOGLE_CLIENT_ID) return null;
  return { sub: t.sub, email: t.email, name: t.name };
}
