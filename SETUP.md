# النشر على Cloudflare
1. npx wrangler login
2. npx wrangler d1 create whale-target  ثم ضع database_id في wrangler.toml
3. npx wrangler d1 execute whale-target --remote --file=schema.sql
4. npx wrangler secret put AUTH_SECRET  (وكرر لبقية المفاتيح: ADMIN_*, NOWPAYMENTS_*, RESEND_API_KEY, MAIL_FROM, SITE_URL, TURNSTILE_*)
5. npx wrangler deploy  ثم اربط الدومين من Workers > Domains
ملاحظات: استعمل خطة Workers المدفوعة (تشفير كلمات السر يتجاوز حد المجانية). بيانات الاستضافة القديمة لا تنتقل تلقائياً. لوحة الإضافات: /control.html
