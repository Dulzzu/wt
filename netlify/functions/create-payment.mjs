import { getStore } from "@netlify/blobs";
import crypto from "node:crypto";
import { getCurrentSalePrice } from "./_shared/subscription.mjs";

function verifyToken(token, secret) {
  if (!token) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const expected = crypto.createHmac("sha256", secret).update(body).digest("base64url");
  if (sig !== expected) return null;
  let payload;
  try {
    payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  if (!payload.exp || payload.exp < Date.now()) return null;
  return payload;
}
function json(obj, status) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export default async (req) => {
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const auth = req.headers.get("authorization") || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  const secret = process.env.AUTH_SECRET || "change-me-insecure-default";
  const payload = verifyToken(token, secret);
  if (!payload || !payload.email) return json({ error: "unauthorized" }, 401);

  const apiKey = process.env.NOWPAYMENTS_API_KEY;
  if (!apiKey) return json({ error: "gateway_not_configured" }, 500);

  const users = getStore("wt-users");
  const user = await users.get(`user:${payload.email}`, { type: "json" });
  if (!user) return json({ error: "not_found" }, 404);
  if (user.subscriptionActive) return json({ error: "already_active" }, 400);

  const priceAmount = await getCurrentSalePrice();
  const siteUrl = process.env.URL || process.env.DEPLOY_PRIME_URL || "";
  // order_id encodes the email so the IPN webhook can find the right user,
  // while staying unique per checkout attempt.
  const orderId = `wt_${Date.now()}_${payload.email}`;

  try {
    const res = await fetch("https://api.nowpayments.io/v1/invoice", {
      method: "POST",
      headers: { "x-api-key": apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        price_amount: priceAmount,
        price_currency: "usd",
        order_id: orderId,
        order_description: "Whale Island Package - 12 month subscription",
        ipn_callback_url: `${siteUrl}/api/nowpayments-ipn`,
        success_url: `${siteUrl}/?payment=success`,
        cancel_url: `${siteUrl}/?payment=cancel`,
      }),
    });
    const data = await res.json();
    if (!res.ok || !data.invoice_url) {
      return json({ error: "gateway_error", details: data }, 502);
    }
    return json({ invoiceUrl: data.invoice_url, orderId }, 200);
  } catch (err) {
    return json({ error: "gateway_error" }, 502);
  }
};

export const config = { path: "/api/create-payment", method: "POST" };
