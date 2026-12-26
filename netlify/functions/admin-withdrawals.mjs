import { json, isAdmin, users, allUsers, saveUser, now, audit, sendEmail, emailShell } from "./_shared/lib.mjs";

export default async (req) => {
  if (!isAdmin(req)) return json({ error: "unauthorized" }, 401);
  if (req.method === "GET") {
    const rows = [];
    for (const u of await allUsers()) for (const w of u.withdrawals || []) rows.push({ ...w, email: u.email, referralCode: u.referralCode });
    return json({ withdrawals: rows.sort((a, b) => b.requestedAt - a.requestedAt) });
  }
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  let b; try { b = await req.json(); } catch { return json({ error: "bad_request" }, 400); }
  const email = String(b.email || "").toLowerCase(), u = await users().get(`user:${email}`, { type: "json" });
  const w = u && (u.withdrawals || []).find((x) => x.id === b.id);
  if (!w) return json({ error: "not_found" }, 404);
  const action = String(b.action || "");
  if (action === "approve" && w.status === "pending") w.status = "approved";
  else if (action === "paid" && ["pending", "approved"].includes(w.status)) { w.status = "paid"; w.txid = String(b.txid || "").slice(0, 200); w.paidAt = now(); }
  else if (action === "reject" && ["pending", "approved"].includes(w.status)) { w.status = "rejected"; w.note = String(b.note || "").slice(0, 300); w.rejectedAt = now(); } // rejected amounts return to the balance automatically
  else return json({ error: "invalid_transition" }, 400);
  await saveUser(u); await audit("withdrawal_" + w.status, { email, id: w.id, amount: w.amount, txid: w.txid || null });
  if (w.status === "paid") sendEmail({ to: email, subject: "Your referral withdrawal was sent", html: emailShell("Withdrawal sent", `We sent <b>$${w.net}</b> (${w.network}) to <code>${w.address}</code>.${w.txid ? `<br>Transaction: <code>${w.txid}</code>` : ""}`) });
  return json({ ok: true, withdrawal: w });
};
export const config = { path: "/api/admin-withdrawals" };
