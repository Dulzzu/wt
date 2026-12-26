import { json, verifyToken, bearer, users, isActive, signToken, now } from "./_shared/lib.mjs";

// Called every ~45s by the terminal. Renews a short-lived session token while the subscription is active;
// returns 402 the moment it expires, which locks the terminal.
export default async (req) => {
  const p = verifyToken(bearer(req));
  if (!p || (p.t !== "term" && p.t !== "user") || !p.email) return json({ error: "unauthorized" }, 401);
  const u = await users().get(`user:${p.email}`, { type: "json" });
  if (!u || (u.tv || 0) !== (p.v || 0)) return json({ error: "unauthorized" }, 401);
  if (!isActive(u)) return json({ error: "subscription_required", plan: u.plan || null }, 402);
  return json({ ok: true, token: signToken({ t: "term", email: u.email, v: u.tv || 0, exp: now() + 10 * 60e3 }), expiresAt: u.plan === "lifetime" ? null : u.subscriptionExpiresAt });
};
export const config = { path: "/api/terminal-ping", method: "POST" };
