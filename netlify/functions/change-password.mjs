import { json, authUser, checkPassword, hashPassword, strongEnough, saveUser, userToken, audit } from "./_shared/lib.mjs";

export default async (req) => {
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const user = await authUser(req);
  if (!user) return json({ error: "unauthorized" }, 401);
  let b; try { b = await req.json(); } catch { return json({ error: "bad_request" }, 400); }
  const cur = String(b.currentPassword || ""), nw = String(b.newPassword || "");
  if (!cur || !nw) return json({ error: "fields_required" }, 400);
  if (!strongEnough(nw)) return json({ error: "password_short" }, 400);
  if (!checkPassword(cur, user.passHash).ok) return json({ error: "wrong_password" }, 400);
  user.passHash = hashPassword(nw); user.tv = (user.tv || 0) + 1;
  await saveUser(user); await audit("password_changed", { email: user.email });
  return json({ ok: true, token: userToken(user) }); // other devices are signed out, this one stays signed in
};
export const config = { path: "/api/change-password", method: "POST" };
