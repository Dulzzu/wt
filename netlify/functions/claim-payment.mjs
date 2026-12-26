import { json, authUser, now, rateLimit, saveUser, audit, getSettings } from "./_shared/lib.mjs";

// "I already paid" - flags the account for manual review in the admin panel.
export default async (req) => {
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const user = await authUser(req);
  if (!user) return json({ error: "unauthorized" }, 401);
  let b; try { b = await req.json(); } catch { return json({ error: "bad_request" }, 400); }
  const plan = String(b.plan || ""), s = await getSettings();
  if (!s.plans[plan]) return json({ error: "invalid_plan" }, 400);
  if (!(await rateLimit(`claim:${user.email}`, 5, 3600e3))) return json({ error: "rate_limited" }, 429);
  user.paymentStatus = "pending_verification"; user.pendingPlan = plan; user.paymentPendingAt = now();
  user.paymentClaim = { txid: String(b.txid || "").slice(0, 200), note: String(b.note || "").slice(0, 300), at: now() };
  await saveUser(user); await audit("payment_claimed", { email: user.email, plan, txid: user.paymentClaim.txid });
  return json({ ok: true });
};
export const config = { path: "/api/claim-payment", method: "POST" };
