import { getStore } from "@netlify/blobs";

const YEAR_MS = 365 * 24 * 3600 * 1000;
const DEFAULT_SETTINGS = { discountEnabled: true, discountPercent: 75, basePrice: 340 };

export function computeReferralRate(user) {
  if (user.isContentCreator) return 20;
  if ((user.referralCount || 0) >= 200) return 20;
  return 15;
}

export async function getCurrentSalePrice() {
  let settings = DEFAULT_SETTINGS;
  try {
    const store = getStore("wt-settings");
    const saved = await store.get("config", { type: "json" });
    if (saved) settings = { ...DEFAULT_SETTINGS, ...saved };
  } catch {}
  return settings.discountEnabled
    ? Math.round(settings.basePrice * (1 - settings.discountPercent / 100))
    : settings.basePrice;
}

/**
 * Activates a user's subscription for one year and credits their referrer
 * (once). Safe to call multiple times — a no-op if already active.
 * Returns the updated user record, or null if the user doesn't exist.
 */
export async function activateUserSubscription(email) {
  const users = getStore("wt-users");
  const user = await users.get(`user:${email}`, { type: "json" });
  if (!user) return null;
  if (user.subscriptionActive) return user;

  const now = Date.now();
  user.subscriptionActive = true;
  user.subscriptionActivatedAt = now;
  user.subscriptionExpiresAt = now + YEAR_MS;
  user.paymentStatus = "active";
  user.paymentPendingAt = null;

  if (user.referredBy && !user.referralCredited) {
    try {
      const { blobs } = await users.list({ prefix: "user:" });
      const all = await Promise.all(blobs.map((b) => users.get(b.key, { type: "json" })));
      const referrer = all.find((u) => u && u.referralCode === user.referredBy);
      if (referrer) {
        const salePrice = await getCurrentSalePrice();
        const rate = computeReferralRate(referrer);
        const commission = Math.round(salePrice * (rate / 100) * 100) / 100;
        referrer.referralEarnings = (referrer.referralEarnings || 0) + commission;
        referrer.referralCount = (referrer.referralCount || 0) + 1;
        await users.setJSON(`user:${referrer.email}`, referrer);
      }
    } catch {}
    user.referralCredited = true;
  }

  await users.setJSON(`user:${email}`, user);
  return user;
}

/** Deactivates a user's subscription (admin manual override only). */
export async function deactivateUserSubscription(email) {
  const users = getStore("wt-users");
  const user = await users.get(`user:${email}`, { type: "json" });
  if (!user) return null;
  user.subscriptionActive = false;
  user.paymentStatus = "none";
  await users.setJSON(`user:${email}`, user);
  return user;
}
