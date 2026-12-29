import crypto from "node:crypto";
import { getStore } from "./blobs.mjs";
import { json, users, now, clientIp, rateLimit, hashPassword, strongEnough, saveUser, audit, sendEmail, emailShell } from "./lib.mjs";

export default async (req) => {
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  let b; try { b = await req.json(); } catch { return json({ error: "bad_request" }, 400); }
  const token = String(b.token || ""), password = String(b.password || "");
  if (!/^[a-f0-9]{64}$/.test(token)) return json({ error: "invalid_token" }, 400);
  if (!strongEnough(password)) return json({ error: "password_short" }, 400);
  if (!(await rateLimit(`reset:${clientIp(req)}`, 10, 3600e3))) return json({ error: "rate_limited" }, 429);
  const store = getStore("wt-resets"), key = `t:${crypto.createHash("sha256").update(token).digest("hex")}`;
  const rec = await store.get(key, { type: "json" });
  if (!rec || rec.exp < now()) return json({ error: "invalid_token" }, 400);
  const user = await users().get(`user:${rec.email}`, { type: "json" });
  if (!user) return json({ error: "invalid_token" }, 400);
  user.passHash = hashPassword(password); user.tv = (user.tv || 0) + 1; delete user.totp; delete user.totpNew; // email reset also recovers a lost phone // invalidates every existing session
  await saveUser(user); await store.delete(key);
  await audit("password_reset_done", { email: user.email, ip: clientIp(req) });
  await sendEmail({ to: user.email, subject: "Your Whale Target password was changed", html: emailShell("Password changed", "Your password was just changed and all active sessions were signed out. If this was not you, contact support immediately.") });
  return json({ ok: true });
};
export const config = { path: "/api/reset-password", method: "POST" };
