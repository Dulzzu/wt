# Whale Target: setup guide

Static site + Netlify Functions + Netlify Blobs. No database to install.

## 1. Project layout
```
public/                  the ONLY folder that is served publicly (index.html, assets/)
terminal/terminal.html   the subscriber-only terminal (NOT public, embedded server-side)
netlify/functions/       API: auth, payments, subscriptions, referrals, admin
scripts/build-terminal.mjs   re-embeds the terminal after you edit it
```
After editing `terminal/terminal.html` run `node scripts/build-terminal.mjs` and commit the regenerated
`netlify/functions/_shared/terminal-html.mjs`.

## 2. Environment variables (Netlify > Site settings > Environment variables)
| Variable | Required | Purpose |
|---|---|---|
| `AUTH_SECRET` | yes | long random string, signs sessions. Generate: `openssl rand -hex 32` |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | yes | admin panel login (`yoursite.com/#admin`) |
| `SITE_URL` | recommended | e.g. `https://whaletarget.com` (used in emails and payment callbacks) |
| `NOWPAYMENTS_API_KEY` | for automatic checkout | creates a unique invoice per payment |
| `NOWPAYMENTS_IPN_SECRET` | with the API key | verifies payment confirmations |
| `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | recommended | Cloudflare bot protection on sign-up, login and reset |
| `RESEND_API_KEY`, `MAIL_FROM` | for password reset emails | e.g. `Whale Target <no-reply@yourdomain.com>` |

The admin Dashboard shows which of these are connected.

## 3. Cloudflare Turnstile (sign-up protection)
Cloudflare dashboard > Turnstile > Add site > your domain > copy the **Site key** and **Secret key** into the two variables above.
Until the keys are set the forms work without the CAPTCHA.

## 4. Password reset emails
Create a free Resend account, verify your sending domain, create an API key, set `RESEND_API_KEY` and `MAIL_FROM`.
Reset links are valid for 60 minutes and single use; changing a password signs out every other device.

## 5. NOWPayments
1. Create API key: NOWPayments > Store Settings > API keys.
2. Create an IPN secret and set the IPN callback URL to `https://YOURSITE/api/nowpayments-ipn`.
3. Set `NOWPAYMENTS_API_KEY` and `NOWPAYMENTS_IPN_SECRET`.
Plans activate automatically when a payment is `finished`/`confirmed`. Monthly = 30 days, yearly = 365 days, lifetime = no expiry.
Paying again before expiry extends the current period.
**Payment-link mode:** without an API key, paste a NOWPayments payment link per plan in Admin > Settings. Customers pay, press
"I already paid", and you approve them in Admin > Payments (the activation then behaves identically).

## 6. How the subscription lock works
* The terminal is never a public file. `/api/terminal` returns it only to a signed-in user with an active plan.
* The terminal pings `/api/terminal-ping` about every 45 seconds. When the plan expires the API answers 402 and the terminal locks itself and stops auto-trading.
* A saved copy of the page cannot renew its 10-minute session token, so it locks as well.
* Limitation: the terminal runs in the customer's browser, so a determined technical user could copy what is displayed.
  Moving the strategy engine to the server is the only complete protection.

## 7. Referrals
* Commission (default 15%, creators or 200+ paid referrals 20%) is paid once, on the referred customer's first paid activation.
* Admin > Referrals / Users: rename a referral code at the user's request; existing referrals stay attached.
* Withdrawals: users request USDT (TRC20/BEP20); Admin > Withdrawals: Approve, Mark paid (with transaction hash) or Reject (balance returns automatically).

## 8. Migrating from the previous version
* Existing accounts keep working. Old unsalted password hashes are upgraded to scrypt the first time each user logs in.
* The publish directory changed from `.` to `public`. Static files now live in `public/`, so function source code is no longer exposed.
* Old yearly NOWPayments invoices (order id `wt_<time>_<email>`) are still recognised and activate the yearly plan.
* Plan prices in Admin > Settings are placeholders ($29 / $249 / $599). Set your own before launch.
* Legal pages (Terms, Privacy, Risk) are generic drafts. Have a lawyer review them for your jurisdiction.

## 9. Front-end notes (v2.1 redesign)
* `public/index.html` is a single self-contained file: logo and all icons are inline SVG, so it renders correctly even when opened as a plain file
  (only the fonts load from Google Fonts, with safe fallbacks). Account and admin features need the Netlify Functions, so test those on the deployed site.
* Language switch (EN / عربي): English is the default. Arabic switches the page to RTL with an animated "reopen" transition and is remembered in `localStorage`.
  Translations live in the `AR` object inside the page script (key = the exact English text). To translate a new string, add `"English text": "النص العربي"`.
  Legal pages and the admin panel stay English by design.
* Every number and market tile on the landing page is an illustrative sample and is labelled as such. Real data only appears inside the terminal.
* Layout is verified at 320, 390, 768 and 1280 px widths with no horizontal overflow.
