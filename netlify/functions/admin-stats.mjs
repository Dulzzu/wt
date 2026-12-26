import { getStore } from "@netlify/blobs";
import { json, isAdmin, allUsers, listAll, isActive, referralRate, getSettings, availableBalance } from "./_shared/lib.mjs";

export default async (req) => {
  if (!isAdmin(req)) return json({ error: "unauthorized" }, 401);
  const s = await getSettings(), us = await allUsers();
  const [payments, referrals, audit] = await Promise.all([listAll(getStore("wt-payments"), "p:", 300, false), listAll(getStore("wt-referrals"), "r:", 300), listAll(getStore("wt-audit"), "a:", 400)]);
  const byPlan = { monthly: 0, yearly: 0, lifetime: 0 }; let active = 0, expired = 0, pendingPay = 0;
  us.forEach((u) => { if (isActive(u)) { active++; byPlan[u.plan] = (byPlan[u.plan] || 0) + 1; } else if (u.plan) expired++; if (u.paymentStatus === "pending_verification") pendingPay++; });
  const wd = us.flatMap((u) => (u.withdrawals || []).map((w) => ({ ...w, email: u.email })));
  const referrers = us.filter((u) => (u.referralSignups || 0) > 0 || (u.referralCount || 0) > 0 || (u.referralEarnings || 0) > 0).map((u) => ({ email: u.email, code: u.referralCode, signups: u.referralSignups || 0, paid: u.referralCount || 0, earnings: u.referralEarnings || 0, available: availableBalance(u), rate: referralRate(u, s), creator: !!u.isContentCreator })).sort((a, b) => b.earnings - a.earnings);
  const revenue = payments.filter((p) => p.amount > 0).reduce((t, p) => t + p.amount, 0);
  return json({
    totals: { users: us.length, active, expired, byPlan, pendingPayments: pendingPay, referrers: referrers.length, referredSignups: us.filter((u) => u.referredBy || u.referrerEmail).length, referredPaid: us.filter((u) => (u.referredBy || u.referrerEmail) && u.referralCredited).length, revenue: Math.round(revenue * 100) / 100, referralEarned: Math.round(us.reduce((t, u) => t + (u.referralEarnings || 0), 0) * 100) / 100, withdrawalsPending: wd.filter((w) => w.status === "pending").length, withdrawalsPendingAmount: wd.filter((w) => w.status === "pending").reduce((t, w) => t + w.amount, 0) },
    payments, referrals, audit, referrers,
    system: { turnstile: !!process.env.TURNSTILE_SECRET_KEY, email: !!process.env.RESEND_API_KEY, nowpayments: !!process.env.NOWPAYMENTS_API_KEY, ipn: !!process.env.NOWPAYMENTS_IPN_SECRET, authSecret: !!process.env.AUTH_SECRET },
  });
};
export const config = { path: "/api/admin-stats" };
