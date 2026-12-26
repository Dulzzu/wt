import crypto from "node:crypto";
import { getStore } from "@netlify/blobs";
import { json, users, now, clientIp, normEmail, rateLimit, verifyTurnstile, sendEmail, emailShell, SITE_URL, audit } from "./_shared/lib.mjs";

export default async (req) => {
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  let b; try { b = await req.json(); } catch { return json({ error: "bad_request" }, 400); }
  const email = normEmail(b.email);
  if (!email) return json({ error: "fields_required" }, 400);
  if (!(await rateLimit(`forgot-ip:${clientIp(req)}`, 6, 3600e3)) || !(await rateLimit(`forgot:${email}`, 3, 3600e3))) return json({ error: "rate_limited" }, 429);
  if (!(await verifyTurnstile(b.cf, req))) return json({ error: "captcha_failed" }, 400);
  const user = await users().get(`user:${email}`, { type: "json" });
  if (user) {
    const token = crypto.randomBytes(32).toString("hex"), hash = crypto.createHash("sha256").update(token).digest("hex");
    await getStore("wt-resets").setJSON(`t:${hash}`, { email, exp: now() + 3600e3 });
    const link = `${SITE_URL(req)}/?reset=${token}`;
    await sendEmail({ to: email, subject: "Reset your Whale Target password", html: emailShell("Reset your password", "We received a request to reset the password for your account. This link is valid for 60 minutes and can be used once.", ["Choose a new password", link]) });
    await audit("password_reset_requested", { email, ip: clientIp(req) });
  }
  return json({ ok: true }); // identical response whether or not the account exists
};
export const config = { path: "/api/forgot-password", method: "POST" };
