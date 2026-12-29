import crypto from "node:crypto";
import { json, users, now, saveUser, activateUserSubscription, audit } from "./lib.mjs";

const sortDeep = (o) => Array.isArray(o) ? o.map(sortDeep) : o && typeof o === "object" ? Object.keys(o).sort().reduce((a, k) => (a[k] = sortDeep(o[k]), a), {}) : o;
const OK = ["finished", "confirmed"], PROGRESS = ["waiting", "confirming", "sending", "partially_paid"], FAILED = ["failed", "expired", "refunded"];

export default async (req) => {
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const secret = process.env.NOWPAYMENTS_IPN_SECRET;
  if (!secret) return json({ error: "not_configured" }, 500);
  const sig = req.headers.get("x-nowpayments-sig") || "", raw = await req.text();
  let p; try { p = JSON.parse(raw); } catch { return json({ error: "bad_request" }, 400); }
  const expected = crypto.createHmac("sha512", secret).update(JSON.stringify(sortDeep(p))).digest("hex");
  const a = Buffer.from(sig, "hex"), e = Buffer.from(expected, "hex");
  if (!sig || a.length !== e.length || !crypto.timingSafeEqual(a, e)) return json({ error: "invalid_signature" }, 401);

  const order = String(p.order_id || ""), status = String(p.payment_status || "");
  let m = order.match(/^wtu?_(\d+)_(monthly|yearly|lifetime)_(.+)$/), plan, email;
  if (m) { plan = m[2]; email = m[3].toLowerCase(); }
  else { m = order.match(/^wt_\d+_(.+)$/); if (!m) return json({ ok: true }); plan = "yearly"; email = m[1].toLowerCase(); } // legacy invoices
  const user = await users().get(`user:${email}`, { type: "json" });
  if (!user) return json({ ok: true });

  if (OK.includes(status)) {
    await activateUserSubscription(email, plan, { amount: Number(p.price_amount), paymentId: String(p.payment_id || order), source: "nowpayments", upgrade: order.startsWith("wtu_") });
  } else if (PROGRESS.includes(status)) {
    if (!user.subscriptionActive) { user.paymentStatus = "pending_verification"; user.pendingPlan = plan; user.paymentPendingAt = user.paymentPendingAt || now(); await saveUser(user); }
  } else if (FAILED.includes(status)) {
    if (!user.subscriptionActive) { user.paymentStatus = "none"; user.pendingPlan = null; await saveUser(user); }
    await audit("payment_" + status, { email, plan, paymentId: p.payment_id });
  }
  return json({ ok: true });
};
export const config = { path: "/api/nowpayments-ipn", method: "POST" };
