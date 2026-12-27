import { getSettings } from "./_shared/lib.mjs";

// Serves the logo uploaded in Admin > Settings (falls back to 404 so the page uses the built-in mark).
export default async () => {
  const m = ((await getSettings()).brand.logo || "").match(/^data:(image\/[a-z+]+);base64,(.+)$/);
  if (!m) return new Response("", { status: 404 });
  return new Response(Buffer.from(m[2], "base64"), { status: 200, headers: { "Content-Type": m[1], "Cache-Control": "public, max-age=300", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox", "X-Content-Type-Options": "nosniff" } });
};
export const config = { path: "/api/logo", method: "GET" };
