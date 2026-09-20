# Environment Variables Setup

This site needs the following environment variables set in your Netlify
dashboard (Site configuration → Environment variables) for everything to
work correctly.

## Required for the site to function at all

- **AUTH_SECRET** — any long random string (e.g. generate one with
  `openssl rand -hex 32`). Used to sign login/session tokens and the admin
  panel token. If you don't set this, a weak default is used — set a real
  value before going live.

## Required for automatic payment activation (NOWPayments)

- **NOWPAYMENTS_API_KEY** — from your NOWPayments dashboard → Store
  Settings → API keys. Used to create a unique payment invoice for each
  user when they click "Pay Now".
- **NOWPAYMENTS_IPN_SECRET** — from your NOWPayments dashboard → Store
  Settings → Instant Payment Notifications (IPN). Used to verify that
  payment-confirmation webhooks really came from NOWPayments and not
  someone else pretending to be them.

### How the automatic activation works

1. A logged-in user clicks **"Pay Now"** in the payment modal.
2. Our `/api/create-payment` function calls the NOWPayments API to create
   a unique invoice tied to that user's email, and opens it in a new tab.
3. NOWPayments sends a webhook to `/api/nowpayments-ipn` every time the
   payment's status changes.
4. Once the payment is confirmed ("finished" or "confirmed"), that
   function automatically activates the user's subscription for 12
   months and credits their referrer's commission — no manual step
   needed.
5. The payment modal polls in the background and switches to "Subscription
   Active" on its own once this happens.

### Fallbacks (still available even with automatic activation on)

- The **"I already paid (manual review)"** button is still shown, in case
  a user's payment doesn't get picked up automatically for any reason
  (e.g. IPN misconfigured, unusual payment flow). This flags their account
  as "pending verification" so it's visible in the admin dashboard for a
  staff member to check and activate manually.
- The admin dashboard's **Activate/Deactivate** button always works
  regardless of the automatic system, and behaves identically (same
  12-month expiry, same one-time referral credit).

If `NOWPAYMENTS_API_KEY` isn't set, the "Pay Now" button will show an
error asking the user to contact you — the manual "I already paid" button
and the admin panel still work normally either way.

## Where to set these

Netlify dashboard → your site → **Site configuration** → **Environment
variables** → **Add a variable**. After adding/changing them, redeploy
the site for the change to take effect.
