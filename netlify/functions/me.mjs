import { getStore } from "@netlify/blobs";
import { json, authUser, getSettings, publicUser, newUniqueCode, saveUser } from "./_shared/lib.mjs";

export default async (req) => {
  const user = await authUser(req);
  if (!user) return json({ error: "unauthorized" }, 401);
  if (!user.referralCode) { user.referralCode = await newUniqueCode(); try { await getStore("wt-refcodes").set(`c:${user.referralCode}`, user.email); } catch {} await saveUser(user); }
  return json({ user: publicUser(user, await getSettings()) });
};
export const config = { path: "/api/me" };
