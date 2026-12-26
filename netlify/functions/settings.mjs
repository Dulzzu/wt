import { getStore } from "@netlify/blobs";
import { json, isAdmin, getSettings, audit } from "./_shared/lib.mjs";

const num = (v, min, max, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d; };
export default async (req) => {
  if (req.method === "GET") {
    const s = await getSettings(), admin = isAdmin(req);
    const plans = Object.fromEntries(Object.entries(s.plans).map(([k, p]) => [k, { enabled: p.enabled, price: p.price, ...(admin ? { link: p.link } : { hasLink: !!p.link }) }]));
    return json({ plans, subscriptionsClosed: s.subscriptionsClosed, telegramUrl: s.telegramUrl, referral: s.referral, turnstileSiteKey: process.env.TURNSTILE_SITE_KEY || "" });
  }
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  if (!isAdmin(req)) return json({ error: "unauthorized" }, 401);
  let b; try { b = await req.json(); } catch { return json({ error: "bad_request" }, 400); }
  const cur = await getSettings(), next = JSON.parse(JSON.stringify(cur));
  if (typeof b.subscriptionsClosed === "boolean") next.subscriptionsClosed = b.subscriptionsClosed;
  if (typeof b.telegramUrl === "string") next.telegramUrl = b.telegramUrl.slice(0, 300);
  for (const k of Object.keys(next.plans)) if (b.plans && b.plans[k]) { const p = b.plans[k]; next.plans[k].price = num(p.price, 1, 100000, cur.plans[k].price); if (typeof p.enabled === "boolean") next.plans[k].enabled = p.enabled; if (typeof p.link === "string") next.plans[k].link = p.link.trim().slice(0, 500); }
  if (b.referral) { const r = b.referral; next.referral = { rate: num(r.rate, 0, 80, cur.referral.rate), creatorRate: num(r.creatorRate, 0, 80, cur.referral.creatorRate), milestone: num(r.milestone, 1, 100000, cur.referral.milestone), minWithdraw: num(r.minWithdraw, 1, 100000, cur.referral.minWithdraw), feePct: num(r.feePct, 0, 50, cur.referral.feePct) }; }
  await getStore("wt-settings").setJSON("config", next); await audit("settings_updated", {});
  return json({ ok: true, settings: next });
};
export const config = { path: "/api/settings" };
