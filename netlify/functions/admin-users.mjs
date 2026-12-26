import { getStore } from "@netlify/blobs";
import crypto from "node:crypto";
import { json, isAdmin, users, allUsers, now, saveUser, getSettings, isActive, referralRate, availableBalance, activateUserSubscription, deactivateUserSubscription, CODE_RE, findByCode, audit, sendEmail, emailShell, SITE_URL, PLAN_DAYS } from "./_shared/lib.mjs";

export default async (req) => {
  if (!isAdmin(req)) return json({ error: "unauthorized" }, 401);
  const s = await getSettings();
  if (req.method === "GET") {
    const list = (await allUsers()).map((u) => ({ id: u.id, email: u.email, dob: u.dob, country: u.country, city: u.city, phone: u.phone, plan: u.plan || null, subscriptionActive: isActive(u), subscriptionExpiresAt: u.plan === "lifetime" ? null : u.subscriptionExpiresAt || null, subscriptionActivatedAt: u.subscriptionActivatedAt || null, paymentStatus: u.paymentStatus || "none", pendingPlan: u.pendingPlan || null, paymentPendingAt: u.paymentPendingAt || null, paymentClaim: u.paymentClaim || null, referralCode: u.referralCode || null, referredBy: u.referredBy || null, referrerEmail: u.referrerEmail || null, isContentCreator: !!u.isContentCreator, referralSignups: u.referralSignups || 0, referralCount: u.referralCount || 0, referralEarnings: u.referralEarnings || 0, availableBalance: availableBalance(u), referralRate: referralRate(u, s), lastLoginAt: u.lastLoginAt || null, signupIp: u.signupIp || null, createdAt: u.createdAt })).sort((a, b) => b.createdAt - a.createdAt);
    return json({ users: list });
  }
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  let b; try { b = await req.json(); } catch { return json({ error: "bad_request" }, 400); }
  const email = String(b.email || "").trim().toLowerCase(), action = String(b.action || "");
  const u = await users().get(`user:${email}`, { type: "json" });
  if (!u) return json({ error: "not_found" }, 404);

  if (action === "grantPlan") {
    const plan = String(b.plan || u.pendingPlan || "");
    const r = await activateUserSubscription(email, plan, { source: "admin", credit: b.credit !== false, amount: b.credit === false ? 0 : undefined });
    if (!r) return json({ error: "invalid_plan" }, 400);
    return json({ ok: true, plan: r.plan, subscriptionExpiresAt: r.subscriptionExpiresAt });
  }
  if (action === "revoke") { await deactivateUserSubscription(email); return json({ ok: true }); }
  if (action === "extend") {
    const days = Math.max(-3650, Math.min(3650, Math.round(Number(b.days) || 0)));
    if (!days || u.plan === "lifetime") return json({ error: "invalid_days" }, 400);
    const base = isActive(u) ? u.subscriptionExpiresAt : now();
    u.subscriptionExpiresAt = base + days * 864e5; u.subscriptionActive = u.subscriptionExpiresAt > now(); u.plan = u.plan || "monthly";
    await saveUser(u); await audit("admin_extend", { email, days }); return json({ ok: true, subscriptionExpiresAt: u.subscriptionExpiresAt });
  }
  if (action === "toggleContentCreator") { u.isContentCreator = !u.isContentCreator; await saveUser(u); await audit("admin_creator_toggle", { email, value: u.isContentCreator }); return json({ isContentCreator: u.isContentCreator }); }
  if (action === "setReferralCode") {
    const code = String(b.code || "").trim().toUpperCase();
    if (!CODE_RE.test(code)) return json({ error: "invalid_code" }, 400);
    const taken = await findByCode(code);
    if (taken && taken.email !== email) return json({ error: "code_taken" }, 409);
    const old = u.referralCode, idx = getStore("wt-refcodes");
    u.referralCode = code; await saveUser(u);
    await idx.set(`c:${code}`, email); if (old && old !== code) { try { await idx.delete(`c:${old}`); } catch {} }
    // keep referrals attached: users who signed up with the old code now point at the new one
    for (const x of await allUsers()) if (x.referredBy === old) { x.referredBy = code; x.referrerEmail = x.referrerEmail || email; await saveUser(x); }
    await audit("admin_referral_code", { email, from: old, to: code }); return json({ ok: true, referralCode: code });
  }
  if (action === "sendReset") {
    const token = crypto.randomBytes(32).toString("hex");
    await getStore("wt-resets").setJSON(`t:${crypto.createHash("sha256").update(token).digest("hex")}`, { email, exp: now() + 3600e3 });
    const r = await sendEmail({ to: email, subject: "Reset your Whale Target password", html: emailShell("Reset your password", "A password reset was requested for your account by our support team. This link is valid for 60 minutes.", ["Choose a new password", `${SITE_URL(req)}/?reset=${token}`]) });
    await audit("admin_send_reset", { email }); return json({ ok: r.ok, reason: r.reason || null });
  }
  if (action === "delete") { await users().delete(`user:${email}`); await audit("admin_delete_user", { email }); return json({ ok: true }); }
  return json({ error: "unknown_action" }, 400);
};
export const config = { path: "/api/admin-users" };
