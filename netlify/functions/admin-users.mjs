import { getStore } from "@netlify/blobs";
import crypto from "node:crypto";

const YEAR_MS = 365 * 24 * 3600 * 1000;
const DEFAULT_SETTINGS = { discountEnabled: true, discountPercent: 75, basePrice: 340 };

function verifyAdmin(req, secret) {
  const auth = req.headers.get("authorization") || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  const [body, sig] = token.split(".");
  if (!body || !sig) return false;
  const expected = crypto.createHmac("sha256", secret).update(body).digest("base64url");
  if (sig !== expected) return false;
  let payload;
  try {
    payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  } catch {
    return false;
  }
  return !!(payload.admin && payload.exp > Date.now());
}
function json(obj, status) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}
function computeRate(user) {
  if (user.isContentCreator) return 20;
  if ((user.referralCount || 0) >= 200) return 20;
  return 15;
}

export default async (req) => {
  const secret = process.env.AUTH_SECRET || "change-me-insecure-default";
  if (!verifyAdmin(req, secret)) return json({ error: "unauthorized" }, 401);

  const users = getStore("wt-users");

  if (req.method === "GET") {
    const { blobs } = await users.list({ prefix: "user:" });
    const all = await Promise.all(blobs.map((b) => users.get(b.key, { type: "json" })));
    const safe = all
      .filter(Boolean)
      .map((u) => ({
        id: u.id,
        email: u.email,
        dob: u.dob,
        country: u.country,
        city: u.city,
        phone: u.phone,
        subscriptionActive: u.subscriptionActive,
        subscriptionActivatedAt: u.subscriptionActivatedAt || null,
        subscriptionExpiresAt: u.subscriptionExpiresAt || null,
        paymentStatus: u.paymentStatus || "none",
        paymentPendingAt: u.paymentPendingAt || null,
        referralCode: u.referralCode || null,
        referredBy: u.referredBy || null,
        isContentCreator: !!u.isContentCreator,
        referralCount: u.referralCount || 0,
        referralEarnings: u.referralEarnings || 0,
        createdAt: u.createdAt,
      }))
      .sort((a, b) => b.createdAt - a.createdAt);
    return json({ users: safe }, 200);
  }

  if (req.method === "POST") {
    let body;
    try {
      body = await req.json();
    } catch {
      return json({ error: "bad_request" }, 400);
    }
    const email = String(body.email || "").trim().toLowerCase();
    if (!email) return json({ error: "email_required" }, 400);
    const user = await users.get(`user:${email}`, { type: "json" });
    if (!user) return json({ error: "not_found" }, 404);

    const action = String(body.action || "toggleSubscription");

    if (action === "toggleContentCreator") {
      user.isContentCreator = !user.isContentCreator;
      await users.setJSON(`user:${email}`, user);
      return json({ isContentCreator: user.isContentCreator }, 200);
    }

    if (action === "toggleSubscription") {
      const now = Date.now();
      const newActive = !user.subscriptionActive;

      if (newActive) {
        user.subscriptionActive = true;
        user.subscriptionActivatedAt = now;
        user.subscriptionExpiresAt = now + YEAR_MS;
        user.paymentStatus = "active";
        user.paymentPendingAt = null;

        // credit referral commission once per user, on first activation
        if (user.referredBy && !user.referralCredited) {
          try {
            const { blobs } = await users.list({ prefix: "user:" });
            const all = await Promise.all(blobs.map((b) => users.get(b.key, { type: "json" })));
            const referrer = all.find((u) => u && u.referralCode === user.referredBy);
            if (referrer) {
              let settings = DEFAULT_SETTINGS;
              try {
                const store = getStore("wt-settings");
                const saved = await store.get("config", { type: "json" });
                if (saved) settings = { ...DEFAULT_SETTINGS, ...saved };
              } catch {}
              const salePrice = settings.discountEnabled
                ? Math.round(settings.basePrice * (1 - settings.discountPercent / 100))
                : settings.basePrice;
              const rate = computeRate(referrer);
              const commission = Math.round(salePrice * (rate / 100) * 100) / 100;
              referrer.referralEarnings = (referrer.referralEarnings || 0) + commission;
              referrer.referralCount = (referrer.referralCount || 0) + 1;
              await users.setJSON(`user:${referrer.email}`, referrer);
            }
          } catch {}
          user.referralCredited = true;
        }
      } else {
        user.subscriptionActive = false;
        user.paymentStatus = "none";
      }

      await users.setJSON(`user:${email}`, user);
      return json(
        {
          subscriptionActive: user.subscriptionActive,
          subscriptionActivatedAt: user.subscriptionActivatedAt,
          subscriptionExpiresAt: user.subscriptionExpiresAt,
        },
        200
      );
    }

    return json({ error: "unknown_action" }, 400);
  }

  return json({ error: "method_not_allowed" }, 405);
};

export const config = { path: "/api/admin-users" };
