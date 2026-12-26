import { json, authUser, getSettings, isActive, SITE_URL, PLAN_LABEL } from "./_shared/lib.mjs";

export default async (req) => {
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const user = await authUser(req);
  if (!user) return json({ error: "unauthorized" }, 401);
  let b; try { b = await req.json(); } catch { return json({ error: "bad_request" }, 400); }
  const plan = String(b.plan || ""), s = await getSettings();
  if (!s.plans[plan] || !s.plans[plan].enabled) return json({ error: "invalid_plan" }, 400);
  if (s.subscriptionsClosed) return json({ error: "subscriptions_closed" }, 403);
  if (user.plan === "lifetime" && isActive(user)) return json({ error: "already_lifetime" }, 400);
  const price = s.plans[plan].price, site = SITE_URL(req), key = process.env.NOWPAYMENTS_API_KEY;
  if (!key) {
    // fallback: a fixed NOWPayments payment link configured per plan in the admin panel (manual verification)
    return s.plans[plan].link ? json({ invoiceUrl: s.plans[plan].link, manual: true, plan, price }) : json({ error: "gateway_not_configured" }, 500);
  }
  const orderId = `wt_${Date.now()}_${plan}_${user.email}`;
  try {
    const r = await fetch("https://api.nowpayments.io/v1/invoice", { method: "POST", headers: { "x-api-key": key, "Content-Type": "application/json" }, body: JSON.stringify({ price_amount: price, price_currency: "usd", order_id: orderId, order_description: `Whale Target Terminal - ${PLAN_LABEL[plan]}`, ipn_callback_url: `${site}/api/nowpayments-ipn`, success_url: `${site}/?payment=success`, cancel_url: `${site}/?payment=cancel` }) });
    const d = await r.json();
    if (!r.ok || !d.invoice_url) return json({ error: "gateway_error" }, 502);
    return json({ invoiceUrl: d.invoice_url, orderId, plan, price });
  } catch { return json({ error: "gateway_error" }, 502); }
};
export const config = { path: "/api/create-payment", method: "POST" };
