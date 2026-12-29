import crypto from "node:crypto";
import { json, users, authUser, normEmail, clientIp, rateLimit, hashPassword, checkPassword, strongEnough, saveUser, audit } from "./lib.mjs";

const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const newSecret = () => Array.from(crypto.randomBytes(32), (x) => A[x & 31]).join("");
const key = (s) => Buffer.from([...s].map((c) => A.indexOf(c).toString(2).padStart(5, "0")).join("").match(/.{8}/g).map((b) => parseInt(b, 2)));
function hotp(secret, step) {
  const m = Buffer.alloc(8); m.writeBigUInt64BE(BigInt(step));
  const h = crypto.createHmac("sha1", key(secret)).update(m).digest();
  return String((h.readUInt32BE(h[19] & 15) & 0x7fffffff) % 1e6).padStart(6, "0");
}
// accepts the previous, current and next 30s window; each code works once
export function useCode(u, code, secret = u.totp) {
  const now = Math.floor(Date.now() / 30000);
  for (const step of [now - 1, now, now + 1]) {
    if (secret && step > (u.totpLast || 0) && hotp(secret, step) === String(code).trim()) { u.totpLast = step; return true; }
  }
  return false;
}

export default async (req) => {
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const b = await req.json().catch(() => ({}));
  const me = b.action === "recover" ? null : await authUser(req);
  const email = me ? me.email : normEmail(b.email);
  if (!(await rateLimit(`totp-ip:${clientIp(req)}`, 15, 900e3)) || !(await rateLimit(`totp:${email}`, 6, 900e3))) return json({ error: "rate_limited" }, 429);

  if (b.action === "recover") {
    if (!strongEnough(b.password)) return json({ error: "password_short" }, 400);
    const u = await users().get(`user:${email}`, { type: "json" });
    if (!u || !u.totp || !useCode(u, b.code)) return json({ error: "bad_code" }, 400);
    u.passHash = hashPassword(b.password); u.tv = (u.tv || 0) + 1;
    await saveUser(u); await audit("password_recovered_totp", { email, ip: clientIp(req) });
    return json({ ok: true });
  }
  if (!me) return json({ error: "unauthorized" }, 401);
  if (b.action === "setup") {
    if (me.totp) return json({ error: "bad_request" }, 400);
    if (!checkPassword(String(b.password || ""), me.passHash).ok) return json({ error: "wrong_password" }, 400);
    me.totpNew = newSecret(); await saveUser(me);
    return json({ secret: me.totpNew, uri: `otpauth://totp/WhaleTarget:${encodeURIComponent(email)}?secret=${me.totpNew}&issuer=WhaleTarget` });
  }
  if (b.action === "enable") {
    if (!useCode(me, b.code, me.totpNew)) return json({ error: "bad_code" }, 400);
    me.totp = me.totpNew; delete me.totpNew;
  } else if (b.action === "disable") {
    if (!useCode(me, b.code)) return json({ error: "bad_code" }, 400);
    delete me.totp;
  } else return json({ error: "bad_request" }, 400);
  await saveUser(me); await audit("totp_" + b.action, { email });
  return json({ ok: true });
};
export const config = { path: "/api/totp" };
