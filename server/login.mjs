import { useCode } from "./totp.mjs";
import { json, users, now, clientIp, normEmail, checkPassword, hashPassword, rateLimit, verifyTurnstile, userToken, saveUser, getSettings, publicUser, audit } from "./lib.mjs";

export default async (req) => {
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  let b; try { b = await req.json(); } catch { return json({ error: "bad_request" }, 400); }
  const email = normEmail(b.email), password = String(b.password || "");
  if (!email || !password) return json({ error: "fields_required" }, 400);
  if (!(await rateLimit(`login:${clientIp(req)}:${email}`, 8, 900e3))) return json({ error: "rate_limited" }, 429);
  if (!(await verifyTurnstile(b.cf, req))) return json({ error: "captcha_failed" }, 400);
  const user = await users().get(`user:${email}`, { type: "json" });
  const chk = user ? checkPassword(password, user.passHash) : { ok: false };
  if (!user || !chk.ok) return json({ error: "invalid_credentials" }, 401);
  if (user.totp) {
    if (!b.code) return json({ error: "totp_required" }, 401);
    if (!useCode(user, b.code)) return json({ error: "bad_code" }, 401);
  }
  if (chk.legacy) user.passHash = hashPassword(password); // upgrade old unsalted hashes on first login
  user.lastLoginAt = now(); user.lastLoginIp = clientIp(req);
  await saveUser(user);
  await audit("login", { email, ip: clientIp(req) });
  return json({ token: userToken(user), user: publicUser(user, await getSettings()) });
};
export const config = { path: "/api/login", method: "POST" };
