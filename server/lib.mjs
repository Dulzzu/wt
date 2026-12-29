import crypto from "node:crypto";
import { getStore } from "./blobs.mjs";

export const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
export const SECRET = () => process.env.AUTH_SECRET || "change-me-insecure-default";
export const SITE_URL = (req) => process.env.SITE_URL || process.env.URL || (req ? new URL(req.url).origin : "");
export const users = () => getStore("wt-users");
export const now = () => Date.now();
export const clientIp = (req) => req.headers.get("cf-connecting-ip") || (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "unknown";
export const isEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && e.length <= 160;
export const normEmail = (e) => String(e || "").trim().toLowerCase();

// ---------- tokens ----------
export function signToken(payload) {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${body}.${crypto.createHmac("sha256", SECRET()).update(body).digest("base64url")}`;
}
export function verifyToken(token) {
  if (!token || typeof token !== "string") return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const exp = crypto.createHmac("sha256", SECRET()).update(body).digest("base64url");
  const a = Buffer.from(sig), b = Buffer.from(exp);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    return p.exp && p.exp > Date.now() ? p : null;
  } catch { return null; }
}
export const userToken = (u, days = 30) => signToken({ t: "user", email: u.email, v: u.tv || 0, exp: Date.now() + days * 864e5 });
export const bearer = (req) => { const a = req.headers.get("authorization") || ""; return a.startsWith("Bearer ") ? a.slice(7) : ""; };
export async function authUser(req) {
  const p = verifyToken(bearer(req));
  if (!p || p.t !== "user" || !p.email) return null;
  const u = await users().get(`user:${p.email}`, { type: "json" });
  if (!u || (u.tv || 0) !== (p.v || 0)) return null;
  return u;
}
export const isAdmin = (req) => { const p = verifyToken(bearer(req)); return !!(p && p.admin); };

// ---------- passwords (scrypt, with automatic upgrade of legacy SHA-256 hashes) ----------
export function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString("hex");
  return `scrypt$${salt}$${crypto.scryptSync(pw, salt, 64).toString("hex")}`;
}
export function checkPassword(pw, stored) {
  if (!stored) return { ok: false };
  if (stored.startsWith("scrypt$")) {
    const [, salt, h] = stored.split("$");
    const a = Buffer.from(crypto.scryptSync(pw, salt, 64).toString("hex")), b = Buffer.from(h);
    return { ok: a.length === b.length && crypto.timingSafeEqual(a, b), legacy: false };
  }
  const legacy = crypto.createHash("sha256").update(pw).digest("hex");
  return { ok: legacy === stored, legacy: true };
}
export const strongEnough = (pw) => typeof pw === "string" && pw.length >= 8 && pw.length <= 128;

// ---------- rate limit ----------
export async function rateLimit(key, max, windowMs) {
  const s = getStore("wt-ratelimit"), t = now();
  let arr = [];
  try { const raw = await s.get(key, { type: "json" }); if (Array.isArray(raw)) arr = raw.filter((x) => t - x < windowMs); } catch {}
  if (arr.length >= max) return false;
  arr.push(t);
  try { await s.setJSON(key, arr); } catch {}
  return true;
}

// ---------- Cloudflare Turnstile ----------
export async function verifyTurnstile(token, req) {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) return true; // not configured: allow (shown as "off" in admin)
  if (!token) return false;
  try {
    const r = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ secret, response: token, remoteip: clientIp(req) }),
    });
    return !!(await r.json()).success;
  } catch { return false; }
}

// ---------- email (Resend) ----------
export async function sendEmail({ to, subject, html }) {
  const key = process.env.RESEND_API_KEY, from = process.env.MAIL_FROM || "Whale Target <no-reply@whaletarget.com>";
  if (!key) return { ok: false, reason: "email_not_configured" };
  try {
    const r = await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: JSON.stringify({ from, to, subject, html }) });
    return { ok: r.ok };
  } catch { return { ok: false }; }
}
export const emailShell = (title, body, btn) => `<div style="background:#070b14;padding:32px 12px;font-family:Inter,Segoe UI,Arial,sans-serif"><div style="max-width:520px;margin:auto;background:#0e1524;border:1px solid #1c2740;border-radius:14px;padding:32px;color:#d1d4dc"><div style="font-size:20px;font-weight:800;color:#fff;letter-spacing:.3px">WHALE<span style="color:#22d3ee">TARGET</span></div><h2 style="color:#fff;margin:22px 0 10px;font-size:20px">${title}</h2><div style="font-size:14px;line-height:1.7;color:#aab3c5">${body}</div>${btn ? `<p style="margin:26px 0"><a href="${btn[1]}" style="background:#2563eb;color:#fff;text-decoration:none;padding:12px 22px;border-radius:8px;font-weight:700;display:inline-block">${btn[0]}</a></p>` : ""}<p style="font-size:12px;color:#6b7385;margin-top:24px">If you did not request this, you can safely ignore this email.</p></div></div>`;

// ---------- audit ----------
export async function audit(type, data = {}) {
  try { await getStore("wt-audit").setJSON(`a:${String(now()).padStart(15, "0")}:${crypto.randomBytes(3).toString("hex")}`, { type, at: now(), ...data }); } catch {}
}
export async function listAll(store, prefix, limit = 1000, newestFirst = true) {
  const { blobs } = await store.list({ prefix });
  let keys = blobs.map((b) => b.key).sort();
  if (newestFirst) keys.reverse();
  keys = keys.slice(0, limit);
  return (await Promise.all(keys.map((k) => store.get(k, { type: "json" })))).filter(Boolean);
}
export const allUsers = async () => (await Promise.all((await users().list({ prefix: "user:" })).blobs.map((b) => users().get(b.key, { type: "json" })))).filter(Boolean);

// ---------- settings & plans ----------
export const DEFAULT_SETTINGS = {
  subscriptionsClosed: false,
  telegramUrl: "https://t.me/whaletargetbot",
  plans: {
    monthly: { enabled: true, price: 29, link: "" },
    yearly: { enabled: true, price: 249, link: "" },
    lifetime: { enabled: true, price: 599, link: "" },
  },
  referral: { rate: 20, creatorRate: 20, milestone: 200, minWithdraw: 100, feePct: 5 },
};
export const PLAN_DAYS = { monthly: 30, yearly: 365 };
export const PLAN_LABEL = { monthly: "Monthly", yearly: "Yearly", lifetime: "Lifetime" };
export async function getSettings() {
  let saved = null;
  try { saved = await getStore("wt-settings").get("config", { type: "json" }); } catch {}
  const s = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
  if (saved) {
    for (const k of ["subscriptionsClosed", "telegramUrl"]) if (saved[k] !== undefined) s[k] = saved[k];
    for (const p of Object.keys(s.plans)) if (saved.plans && saved.plans[p]) Object.assign(s.plans[p], saved.plans[p]);
    if (saved.referral) Object.assign(s.referral, saved.referral);
  }
  return s;
}

// ---------- subscription helpers ----------
export const isActive = (u) => !!(u && u.subscriptionActive && (u.plan === "lifetime" || !u.subscriptionExpiresAt || u.subscriptionExpiresAt > now()));
export function referralRate(u, s) {
  const r = s.referral;
  let n = 0, last = Date.now();
  for (const t of [...(u.refTimes || [])].reverse()) { if (last - t > 10 * 864e5 || Date.now() - t > 30 * 864e5) break; n++; last = t; }
  const tier = n >= 100 ? 40 : n >= 50 ? 30 : 20;
  return u.isContentCreator ? Math.max(r.creatorRate, tier) : tier;
}
export const withdrawnTotal = (u) => (u.withdrawals || []).filter((w) => w.status !== "rejected").reduce((t, w) => t + (w.amount || 0), 0);
export const availableBalance = (u) => Math.max(0, Math.round(((u.referralEarnings || 0) - withdrawnTotal(u)) * 100) / 100);

// ---------- referral codes (indexed so they can be renamed safely) ----------
export const CODE_RE = /^[A-Z0-9_-]{3,20}$/;
export async function findByCode(code) {
  code = String(code || "").trim().toUpperCase();
  if (!CODE_RE.test(code)) return null;
  const idx = getStore("wt-refcodes");
  try { const email = await idx.get(`c:${code}`, { type: "text" }); if (email) { const u = await users().get(`user:${email}`, { type: "json" }); if (u && u.referralCode === code) return u; } } catch {}
  const u = (await allUsers()).find((x) => x.referralCode === code); // legacy fallback + backfill
  if (u) { try { await idx.set(`c:${code}`, u.email); } catch {} }
  return u || null;
}
export async function newUniqueCode() {
  for (let i = 0; i < 8; i++) { const c = crypto.randomBytes(5).toString("hex").toUpperCase(); if (!(await findByCode(c))) return c; }
  return crypto.randomBytes(8).toString("hex").toUpperCase();
}
export async function saveUser(u) { await users().setJSON(`user:${u.email}`, u); }

export async function activateUserSubscription(email, plan, meta = {}) {
  const U = users(), user = await U.get(`user:${email}`, { type: "json" });
  if (!user) return null;
  if (!["monthly", "yearly", "lifetime"].includes(plan)) return null;
  const s = await getSettings(), t = now(), pay = getStore("wt-payments");
  if (meta.paymentId) { const seen = await pay.get(`p:${meta.paymentId}`, { type: "json" }); if (seen) return user; }
  const amount = meta.amount != null ? Number(meta.amount) : s.plans[plan].price;
  const up = !!meta.upgrade && RANK[plan] > RANK[user.plan];
  if (up) {
    // upgrade: the current period is counted inside the new plan
    if (plan === "yearly") user.subscriptionExpiresAt = (user.subscriptionExpiresAt || t) + (PLAN_DAYS.yearly - PLAN_DAYS.monthly) * 864e5;
    else user.subscriptionExpiresAt = null;
    user.planPaid = (user.planPaid || s.plans[user.plan].price) + amount; user.plan = plan;
  }
  else if (user.plan === "lifetime" && isActive(user)) { /* already lifetime: nothing to extend */ }
  else if (plan === "lifetime") { user.plan = "lifetime"; user.subscriptionExpiresAt = null; }
  else {
    const base = isActive(user) && user.subscriptionExpiresAt > t ? user.subscriptionExpiresAt : t;
    user.plan = plan; user.subscriptionExpiresAt = base + PLAN_DAYS[plan] * 864e5;
  }
  if (!up) user.planPaid = amount;
  user.subscriptionActive = true; user.subscriptionActivatedAt = t; user.paymentStatus = "active"; user.paymentPendingAt = null; user.pendingPlan = null;
  // referral commission: once per referred user, on their first paid activation
  if (meta.credit !== false && !user.referralCredited && (user.referrerEmail || user.referredBy)) {
    const ref = user.referrerEmail ? await U.get(`user:${user.referrerEmail}`, { type: "json" }) : await findByCode(user.referredBy);
    if (ref && ref.email !== user.email && amount > 0) {
      const rate = referralRate(ref, s), commission = Math.round(amount * rate) / 100;
      ref.referralEarnings = (ref.referralEarnings || 0) + commission; ref.wtPoints = (ref.wtPoints || 0) + { monthly: 5000, yearly: 20000, lifetime: 50000 }[plan]; ref.referralCount = (ref.referralCount || 0) + 1; ref.refTimes = [...(ref.refTimes || []), t].slice(-500);
      ref.referralList = (ref.referralList || []).map((r) => r.email === user.email ? { ...r, subscribed: true, plan, commission, paidAt: t } : r);
      await saveUser(ref);
      try { await getStore("wt-referrals").setJSON(`r:${String(t).padStart(15, "0")}:${crypto.randomBytes(3).toString("hex")}`, { referrer: ref.email, referred: user.email, plan, amount, rate, commission, at: t }); } catch {}
    }
    user.referralCredited = true;
  }
  await saveUser(user);
  try { await pay.setJSON(meta.paymentId ? `p:${meta.paymentId}` : `p:m_${t}_${crypto.randomBytes(3).toString("hex")}`, { email, plan, amount, source: meta.source || "nowpayments", paymentId: meta.paymentId || null, at: t }); } catch {}
  await audit("subscription_activated", { email, plan, amount, source: meta.source || "nowpayments" });
  return user;
}
export async function deactivateUserSubscription(email) {
  const u = await users().get(`user:${email}`, { type: "json" });
  if (!u) return null;
  u.subscriptionActive = false; u.paymentStatus = "none"; u.pendingPlan = null;
  await saveUser(u); await audit("subscription_revoked", { email });
  return u;
}
export const RANK = { monthly: 1, yearly: 2, lifetime: 3 };
export const MINE_X = { monthly: 1, yearly: 5, lifetime: 20 };
export const mineX = (u) => (isActive(u) && MINE_X[u.plan]) || 1;
export function upgradePrice(u, plan, s, off = 0) {
  if (!isActive(u) || !(RANK[plan] > RANK[u.plan])) return null;
  const paid = u.planPaid || s.plans[u.plan].price;
  return Math.max(1, Math.round(s.plans[plan].price * (100 - off) - paid * 100) / 100);
}
export function publicUser(u, s) {
  return {
    email: u.email, dob: u.dob, country: u.country, city: u.city, phone: u.phone,
    plan: u.plan || null, subscriptionActive: isActive(u), subscriptionExpiresAt: u.plan === "lifetime" ? null : u.subscriptionExpiresAt || null,
    lifetime: u.plan === "lifetime" && isActive(u), paymentStatus: u.paymentStatus || "none", pendingPlan: u.pendingPlan || null,
    referralCode: u.referralCode, referralRate: referralRate(u, s), isContentCreator: !!u.isContentCreator,
    referralSignups: u.referralSignups || 0, referralCount: u.referralCount || 0, referralEarnings: u.referralEarnings || 0, availableBalance: availableBalance(u),
    withdrawals: u.withdrawals || [], referralList: (u.referralList || []).slice(-200).reverse().map((r) => ({ email: mask(r.email), at: r.at, subscribed: !!r.subscribed, plan: r.plan || null, commission: r.commission || 0 })),
    createdAt: u.createdAt, totp: !!u.totp, mineX: mineX(u),
    upgrades: { yearly: upgradePrice(u, "yearly", s), lifetime: upgradePrice(u, "lifetime", s) },
  };
}
export const mask = (e) => { const [a, b] = String(e).split("@"); return `${a.slice(0, 2)}${"*".repeat(Math.max(2, a.length - 2))}@${b || ""}`; };
