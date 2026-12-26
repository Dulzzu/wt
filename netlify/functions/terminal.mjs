import { json, authUser, isActive, signToken, SITE_URL, now } from "./_shared/lib.mjs";
import TERMINAL_HTML from "./_shared/terminal-html.mjs";

// Serves the Whale Target Terminal only to accounts with an active subscription.
export default async (req) => {
  const user = await authUser(req);
  if (!user) return json({ error: "unauthorized" }, 401);
  if (!isActive(user)) return json({ error: "subscription_required" }, 402);
  const token = signToken({ t: "term", email: user.email, v: user.tv || 0, exp: now() + 10 * 60e3 });
  const guard = `<script>window.__WT=${JSON.stringify({ t: token, o: SITE_URL(req), e: user.email })};</script>`;
  const html = TERMINAL_HTML.replace("<!--WT_GUARD-->", guard);
  return new Response(html, { status: 200, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" } });
};
export const config = { path: "/api/terminal", method: "GET" };
