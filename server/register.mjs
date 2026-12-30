import { json, users, now, clientIp, isEmail, normEmail, hashPassword, strongEnough, rateLimit, verifyTurnstile, userToken, findByCode, newUniqueCode, saveUser, getSettings, publicUser, sendEmail, emailShell, SITE_URL, audit } from "./lib.mjs";
import { getStore } from "./blobs.mjs";

const calcAge = (d) => { const b = new Date(d); if (isNaN(b)) return -1; const t = new Date(); let a = t.getFullYear() - b.getFullYear(); const m = t.getMonth() - b.getMonth(); if (m < 0 || (m === 0 && t.getDate() < b.getDate())) a--; return a; };

export default async (req) => {
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  let b; try { b = await req.json(); } catch { return json({ error: "bad_request" }, 400); }
  const email = normEmail(b.email), password = String(b.password || ""), dob = String(b.dob || ""), country = String(b.country || "").trim().slice(0, 100), city = String(b.city || "").trim().slice(0, 100), phone = String(b.phone || "").trim().slice(0, 30), refCode = String(b.ref || "").trim().toUpperCase().slice(0, 20);
  if (!email || !password || !dob || !country || !phone) return json({ error: "fields_required" }, 400);
  if (!isEmail(email)) return json({ error: "invalid_email" }, 400);
  if (!strongEnough(password)) return json({ error: "password_short" }, 400);
  if (!/^[+]?[0-9\s\-]{7,18}$/.test(phone)) return json({ error: "invalid_phone" }, 400);
  if (calcAge(dob) < 18) return json({ error: "underage" }, 400);
  if (b.terms !== true) return json({ error: "terms_required" }, 400);
  if (!(await rateLimit(`register:${clientIp(req)}`, 5, 3600e3))) return json({ error: "rate_limited" }, 429);
  if (!(await verifyTurnstile(b.cf, req))) return json({ error: "captcha_failed" }, 400);
  if (await users().get(`user:${email}`, { type: "json" })) return json({ error: "email_exists" }, 409);

  let referrer = null;
  if (refCode) { referrer = await findByCode(refCode); if (referrer && referrer.email === email) referrer = null; }
  const code = await newUniqueCode(), t = now();
  const user = { id: `u_${t}_${Math.random().toString(36).slice(2, 8)}`, email, passHash: hashPassword(password), tv: 0, dob, country, city, phone, plan: null, subscriptionActive: false, subscriptionActivatedAt: null, subscriptionExpiresAt: null, paymentStatus: "none", paymentPendingAt: null, pendingPlan: null, referralCode: code, referredBy: referrer ? referrer.referralCode : null, referrerEmail: referrer ? referrer.email : null, referralCredited: false, isContentCreator: false, wtPoints: 1000, referralSignups: 0, referralCount: 0, referralEarnings: 0, referralList: [], withdrawals: [], createdAt: t, signupIp: clientIp(req) };
  await saveUser(user);
  try { await getStore("wt-refcodes").set(`c:${code}`, email); } catch {}
  if (referrer) { referrer.referralSignups = (referrer.referralSignups || 0) + 1; referrer.referralList = [...(referrer.referralList || []), { email, at: t, subscribed: false }]; await saveUser(referrer); }
  await audit("register", { email, ref: referrer ? referrer.email : null, ip: clientIp(req), country });
  const site = SITE_URL(req);
  await sendEmail({ to: email, subject: "Welcome to Whale Target", html: emailShell("Welcome aboard", "Your account is ready. Choose a plan to unlock the Whale Target Terminal: multi-timeframe analysis, 58 strategies, order-flow heatmap and live risk management.", ["Open your account", `${site}/#account`]) });
  return json({ token: userToken(user), user: publicUser(user, await getSettings()) });
};
export const config = { path: "/api/register", method: "POST" };
