import { extra } from "./wt.mjs";
import { json, authUser, getSettings, availableBalance, now, saveUser, audit } from "./lib.mjs";

export default async (req) => {
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const user = await authUser(req);
  if (!user) return json({ error: "unauthorized" }, 401);
  let b; try { b = await req.json(); } catch { return json({ error: "bad_request" }, 400); }
  if ((user.withdrawals || []).some((w) => w.status === "pending")) return json({ error: "pending_exists" }, 400);
  if (!(await extra()).withdrawOn) return json({ error: "withdraw_disabled" }, 403);
  const s = await getSettings(), address = String(b.address || "").trim().slice(0, 200), network = String(b.network || "").trim().toUpperCase(), amount = Math.round(Number(b.amount) * 100) / 100;
  if (!address) return json({ error: "address_required" }, 400);
  if (!["TRC20", "BEP20"].includes(network)) return json({ error: "invalid_network" }, 400);
  if (!Number.isFinite(amount) || amount <= 0) return json({ error: "invalid_amount" }, 400);
  if (amount < s.referral.minWithdraw) return json({ error: "below_minimum" }, 400);
  if (amount > availableBalance(user)) return json({ error: "insufficient_balance" }, 400);
  const fee = Math.round(amount * s.referral.feePct) / 100, t = now();
  const w = { id: `w_${t}_${Math.random().toString(36).slice(2, 8)}`, amount, fee, net: Math.round((amount - fee) * 100) / 100, address, network, status: "pending", requestedAt: t };
  user.withdrawals = [...(user.withdrawals || []), w];
  await saveUser(user); await audit("withdrawal_requested", { email: user.email, amount, network });
  return json({ withdrawal: w, availableBalance: availableBalance(user), withdrawals: user.withdrawals });
};
export const config = { path: "/api/withdraw", method: "POST" };
