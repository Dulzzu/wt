import { getStore } from "@netlify/blobs";
import { json, isAdmin, getSettings, audit } from "./_shared/lib.mjs";

const num = (v, min, max, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d; };
const url = (v, d) => { const t = String(v == null ? d : v).trim().slice(0, 300); return t === "" || /^https?:\/\//i.test(t) ? t : d; };
const LOGO_RE = /^data:image\/(png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/;
const publicView = (s, admin) => {
  const plans = Object.fromEntries(Object.entries(s.plans).map(([k, p]) => [k, { enabled: p.enabled, price: p.price, ...(admin ? { link: p.link } : { hasLink: !!p.link }) }]));
  return { plans, subscriptionsClosed: s.subscriptionsClosed, telegramUrl: s.socials.telegram || s.telegramUrl, referral: s.referral, socials: s.socials, supportEmail: s.supportEmail, announcement: s.announcement, logo: s.brand.logo ? `/api/logo?v=${s.brand.logo.length}` : "", turnstileSiteKey: process.env.TURNSTILE_SITE_KEY || "" };
};
export default async (req) => {
  if (req.method === "GET") return json(publicView(await getSettings(), isAdmin(req)));
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  if (!isAdmin(req)) return json({ error: "unauthorized" }, 401);
  let b; try { b = await req.json(); } catch { return json({ error: "bad_request" }, 400); }
  const cur = await getSettings(), next = JSON.parse(JSON.stringify(cur));
  if (typeof b.subscriptionsClosed === "boolean") next.subscriptionsClosed = b.subscriptionsClosed;
  for (const k of Object.keys(next.plans)) if (b.plans && b.plans[k]) { const p = b.plans[k]; next.plans[k].price = num(p.price, 1, 100000, cur.plans[k].price); if (typeof p.enabled === "boolean") next.plans[k].enabled = p.enabled; if (typeof p.link === "string") next.plans[k].link = url(p.link, cur.plans[k].link); }
  if (b.referral) { const r = b.referral; next.referral = { rate: num(r.rate, 0, 80, cur.referral.rate), creatorRate: num(r.creatorRate, 0, 80, cur.referral.creatorRate), milestone: num(r.milestone, 1, 100000, cur.referral.milestone), minWithdraw: num(r.minWithdraw, 1, 100000, cur.referral.minWithdraw), feePct: num(r.feePct, 0, 50, cur.referral.feePct) }; }
  if (b.socials) for (const k of Object.keys(next.socials)) if (typeof b.socials[k] === "string") next.socials[k] = url(b.socials[k], cur.socials[k]);
  next.telegramUrl = next.socials.telegram;
  if (typeof b.supportEmail === "string") next.supportEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.supportEmail.trim()) || b.supportEmail.trim() === "" ? b.supportEmail.trim().slice(0, 160) : cur.supportEmail;
  if (b.announcement) next.announcement = { enabled: !!b.announcement.enabled, text: String(b.announcement.text || "").slice(0, 200) };
  if (b.brand && typeof b.brand.logo === "string") { if (b.brand.logo === "") next.brand.logo = ""; else if (b.brand.logo.length <= 420000 && LOGO_RE.test(b.brand.logo)) next.brand.logo = b.brand.logo; else return json({ error: "invalid_logo" }, 400); }
  await getStore("wt-settings").setJSON("config", next); await audit("settings_updated", {});
  return json({ ok: true, settings: publicView(next, true) });
};
export const config = { path: "/api/settings" };
