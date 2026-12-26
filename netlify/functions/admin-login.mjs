import crypto from "node:crypto";
import { json, signToken, rateLimit, clientIp, audit } from "./_shared/lib.mjs";

const safeEq = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
export default async (req) => {
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  let b; try { b = await req.json(); } catch { return json({ error: "bad_request" }, 400); }
  const AE = (process.env.ADMIN_EMAIL || "").trim().toLowerCase(), AP = process.env.ADMIN_PASSWORD || "";
  if (!AE || !AP) return json({ error: "admin_not_configured" }, 500);
  if (!(await rateLimit(`admin:${clientIp(req)}`, 6, 900e3))) return json({ error: "rate_limited" }, 429);
  const okE = safeEq(String(b.email || "").trim().toLowerCase(), AE), okP = safeEq(b.password || "", AP);
  if (!okE || !okP) { await audit("admin_login_failed", { ip: clientIp(req) }); return json({ error: "invalid_credentials" }, 401); }
  await audit("admin_login", { ip: clientIp(req) });
  return json({ token: signToken({ admin: true, exp: Date.now() + 12 * 3600e3 }) });
};
export const config = { path: "/api/admin-login", method: "POST" };
