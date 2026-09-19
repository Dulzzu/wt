import { getStore } from "@netlify/blobs";
import crypto from "node:crypto";

const MIN_WITHDRAW = 100;
const FEE_RATE = 0.05;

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
function withdrawnTotal(user) {
  return (user.withdrawals || []).reduce((sum, w) => sum + (w.amount || 0), 0);
}

export default async (req) => {
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  const auth = req.headers.get("authorization") || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  const secret = process.env.AUTH_SECRET || "change-me-insecure-default";
  const payload = verifyToken(token, secret);
  if (!payload || !payload.email) return json({ error: "unauthorized" }, 401);

  let body;
  try {
    body = await req.json();
  } catch {
    return json({ error: "bad_request" }, 400);
  }

  const address = String(body.address || "").trim().slice(0, 200);
  const network = String(body.network || "").trim().toUpperCase();
  const amount = Number(body.amount);

  if (!address) return json({ error: "address_required" }, 400);
  if (!["TRC20", "BEP20"].includes(network)) return json({ error: "invalid_network" }, 400);
  if (!Number.isFinite(amount) || amount <= 0) return json({ error: "invalid_amount" }, 400);
  if (amount < MIN_WITHDRAW) return json({ error: "below_minimum" }, 400);

  const users = getStore("wt-users");
  const user = await users.get(`user:${payload.email}`, { type: "json" });
  if (!user) return json({ error: "not_found" }, 404);

  const available = Math.max(0, (user.referralEarnings || 0) - withdrawnTotal(user));
  if (amount > available) return json({ error: "insufficient_balance" }, 400);

  const fee = Math.round(amount * FEE_RATE * 100) / 100;
  const net = Math.round((amount - fee) * 100) / 100;
  const now = Date.now();

  const withdrawal = {
    id: `w_${now}_${Math.random().toString(36).slice(2, 8)}`,
    amount,
    fee,
    net,
    address,
    network,
    status: "pending",
    requestedAt: now,
  };

  user.withdrawals = user.withdrawals || [];
  user.withdrawals.push(withdrawal);
  await users.setJSON(`user:${payload.email}`, user);

  const newAvailable = Math.max(0, (user.referralEarnings || 0) - withdrawnTotal(user));

  return json({ withdrawal, availableBalance: newAvailable, withdrawals: user.withdrawals }, 200);
};

export const config = { path: "/api/withdraw", method: "POST" };
