import { extra } from "./wt.mjs";
import { json, authUser, getSettings, isActive, SITE_URL, PLAN_LABEL, upgradePrice, isActive as active, RANK } from "./lib.mjs";

export default async (req) => {
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const user = await authUser(req);
  if (!user) return json({ error: "unauthorized" }, 401);
  let b; try { b = await req.json(); } catch { return json({ error: "bad_request" }, 400); }
  const plan = String(b.plan || ""), s = await getSettings();
  if (!s.plans[plan] || !s.plans[plan].enabled) return json({ error: "invalid_plan" }, 400);
  if (s.subscriptionsClosed) return json({ error: "subscriptions_closed" }, 403);
  if (user.plan === "lifetime" && isActive(user)) return json({ error: "already_lifetime" }, 400);
  if (active(user) && RANK[plan] < RANK[user.plan]) return json({ error: "downgrade_not_allowed" }, 400);
  const d0 = (await extra()).discount, off = d0.until > Date.now() ? d0.percent : 0;
  const upg = upgradePrice(user, plan, s, off), price = upg ?? Math.round(s.plans[plan].price * (100 - off)) / 100, site = SITE_URL(req), key = (process.env.NOWPAYMENTS_API_KEY || "").trim();
  if (!key && upg !== null) return json({ error: "upgrade_needs_api_key" }, 500);
  if (!key && off) return json({ error: "discount_needs_api_key" }, 500);
  if (!key || (s.plans[plan].link && !off && upg === null)) {
    // fallback: a fixed NOWPayments payment link configured per plan in the admin panel (manual verification)
    return s.plans[plan].link ? json({ invoiceUrl: s.plans[plan].link, manual: true, plan, price }) : json({ error: "gateway_not_configured" }, 500);
  }
  const orderId = `${upg === null ? "wt" : "wtu"}_${Date.now()}_${plan}_${user.email}`;
  try {
    const r = await fetch("https://api.nowpayments.io/v1/invoice", { method: "POST", headers: { "x-api-key": key, "Content-Type": "application/json" }, body: JSON.stringify({ price_amount: price, price_currency: "usd", order_id: orderId, order_description: `Whale Target Terminal - ${PLAN_LABEL[plan]}`, ipn_callback_url: `${site}/api/nowpayments-ipn`, success_url: `${site}/?payment=success`, cancel_url: `${site}/?payment=cancel` }) });
    const d = await r.json();
    if (!r.ok || !d.invoice_url) { console.error("nowpayments", r.status, d.message); return json({ error: "gateway_error", detail: `${r.status}: ${String(d.message || "").slice(0, 160)}` }, 502); }
    return json({ invoiceUrl: d.invoice_url, orderId, plan, price });
  } catch (e) { console.error("nowpayments", e); return json({ error: "gateway_error", detail: "no response" }, 502); }
};
export const config = { path: "/api/create-payment", method: "POST" };
