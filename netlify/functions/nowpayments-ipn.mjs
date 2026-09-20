import crypto from "node:crypto";
import { getStore } from "@netlify/blobs";
import { activateUserSubscription } from "./_shared/subscription.mjs";

function sortObjectDeep(obj) {
  if (Array.isArray(obj)) return obj.map(sortObjectDeep);
  if (obj && typeof obj === "object") {
    return Object.keys(obj)
      .sort()
      .reduce((acc, key) => {
        acc[key] = sortObjectDeep(obj[key]);
        return acc;
      }, {});
  }
  return obj;
}
function json(obj, status) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const SUCCESS_STATUSES = ["finished", "confirmed"];
const IN_PROGRESS_STATUSES = ["waiting", "confirming", "sending", "partially_paid"];
const FAILED_STATUSES = ["failed", "expired", "refunded"];

export default async (req) => {
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const ipnSecret = process.env.NOWPAYMENTS_IPN_SECRET;
  if (!ipnSecret) return json({ error: "not_configured" }, 500);

  const sig = req.headers.get("x-nowpayments-sig") || "";
  const rawBody = await req.text();

  let payload;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return json({ error: "bad_request" }, 400);
  }

  // NOWPayments signs the alphabetically (deep-)sorted JSON of the body with
  // HMAC-SHA512 using the IPN secret. Reject anything that doesn't match —
  // this is the only thing standing between this endpoint and forged
  // "payment confirmed" requests.
  const sortedJson = JSON.stringify(sortObjectDeep(payload));
  const expected = crypto.createHmac("sha512", ipnSecret).update(sortedJson).digest("hex");
  const sigBuf = Buffer.from(sig, "hex");
  const expBuf = Buffer.from(expected, "hex");
  const validSig =
    sig.length > 0 &&
    sigBuf.length === expBuf.length &&
    crypto.timingSafeEqual(sigBuf, expBuf);
  if (!validSig) return json({ error: "invalid_signature" }, 401);

  const orderId = String(payload.order_id || "");
  const status = String(payload.payment_status || "");
  const email = orderId.replace(/^wt_\d+_/, "").toLowerCase();
  if (!email) return json({ ok: true }, 200);

  const users = getStore("wt-users");
  const user = await users.get(`user:${email}`, { type: "json" });
  if (!user) return json({ ok: true }, 200); // unknown user — ack so NOWPayments stops retrying

  if (SUCCESS_STATUSES.includes(status)) {
    await activateUserSubscription(email);
  } else if (IN_PROGRESS_STATUSES.includes(status)) {
    if (!user.subscriptionActive) {
      user.paymentStatus = "pending_verification";
      user.paymentPendingAt = user.paymentPendingAt || Date.now();
      await users.setJSON(`user:${email}`, user);
    }
  } else if (FAILED_STATUSES.includes(status)) {
    if (!user.subscriptionActive) {
      user.paymentStatus = "none";
      await users.setJSON(`user:${email}`, user);
    }
  }

  return json({ ok: true }, 200);
};

export const config = { path: "/api/nowpayments-ipn", method: "POST" };
