# Deploying to Cloudflare

Everything runs on one Cloudflare account. You need a domain on Cloudflare, for example
`yourdomain.com`.

| Piece                | Cloudflare product             | Address              |
| -------------------- | ------------------------------ | -------------------- |
| API worker           | Workers                        | `api.yourdomain.com` |
| Notifications worker | Workers + Queues + Cron        | no public address    |
| Client Portal        | Workers static assets or Pages | `*.yourdomain.com`   |
| Business Portal      | Workers static assets or Pages | `app.yourdomain.com` |
| Database             | D1                             |                      |

## 1. Create the resources (once)

```bash
cd services/api
npx wrangler d1 create booking-db            # copy the id into both wrangler.jsonc files
npx wrangler queues create booking-notifications
npx wrangler queues create booking-notifications-dlq
pnpm db:migrate:remote
```

## 2. Secrets (once per environment)

```bash
cd services/api
npx wrangler secret put JWT_SECRET          # long random string
npx wrangler secret put ENCRYPTION_KEY      # openssl rand -base64 32

cd ../notifications
npx wrangler secret put ENCRYPTION_KEY      # the SAME value as the API
npx wrangler secret put RESEND_API_KEY      # for email; optional
```

The API worker takes the same `RESEND_API_KEY` too (only for the test email in Super Admin).
With `pnpm deploy:cloudflare`, just add `RESEND_API_KEY=re_...` to `.secrets/production.txt`
and run it again: both workers get the key, and the sender becomes `bookings@<your domain>`
(override with `--email-from "Bookings <bookings@example.com>"`).

Brevo instead of Resend (free, 300 emails a day): add `BREVO_API_KEY=xkeysib-...` to
`.secrets/production.txt`. When it is present it is used instead of Resend. Authenticate the
domain in Brevo (Senders, Domains & Dedicated IPs); the deploy script checks it. Brevo blocks hard
bounces and spam reports by itself, so no webhook is needed.

Resend domain: in Resend, add the domain (e.g. `quickslogix.com`) and use "Auto configure" with
Cloudflare. It adds a DKIM record (`resend._domainkey`) and an MX + SPF record on the `send`
subdomain only, so existing mail on the root domain (e.g. Hostinger MX and SPF) is untouched.

Bounce protection: with a **Full access** key, the deploy script checks the domain is verified and
creates a Resend webhook to `<API>/v1/webhooks/resend` for `email.bounced` and `email.complained`,
saving its signing secret as `RESEND_WEBHOOK_SECRET`. Hard bounces and spam reports are then never
emailed again (Super Admin > Settings shows them, with Unblock), and a spam report also turns off
that person's offers. A "Sending access" key still sends email, with this protection off.

Losing `ENCRYPTION_KEY` means every business has to reconnect WhatsApp and SMS, and every "manage booking" link already sent stops working, so keep a copy in
your password manager.

## 3. Settings to change

- `services/api/wrangler.jsonc`: set `APP_ENV` to `production`, `ROOT_DOMAIN` to `yourdomain.com`
  and `ALLOWED_ORIGINS` to `https://app.yourdomain.com,https://admin.yourdomain.com`. Subdomains of
  `ROOT_DOMAIN` are allowed automatically, which covers every Client Portal. Link names such as
  `admin`, `app` and `api` are reserved, so no business can take them.
- `services/api/wrangler.jsonc`: also set `CLIENT_PORTAL_URL` to `https://yourdomain.com` (used for the
  return links after paying).
- `services/notifications/wrangler.jsonc`: set `EMAIL_FROM` to a sender verified in Resend (each
  email shows the business's name in front of it, and replies go to the business's profile email),
  `BUSINESS_PORTAL_URL` for the "Open calendar" button in new-booking emails, and
  `CLIENT_PORTAL_URL` to `https://yourdomain.com` (each business's link is `<slug>.yourdomain.com`).
  Without it, messages go out without the "manage booking" link.
- `apps/client-portal/.env.production`: `VITE_API_URL=https://api.yourdomain.com`,
  `VITE_ROOT_DOMAIN=yourdomain.com`.
- `apps/business-portal/.env.production`: `VITE_API_URL=https://api.yourdomain.com`,
  `VITE_BOOKING_URL=https://yourdomain.com`.
- `apps/admin-portal/.env.production`: `VITE_API_URL=https://api.yourdomain.com`,
  `VITE_CLIENT_PORTAL_URL=https://yourdomain.com`.

## 4. Deploy

```bash
pnpm check
pnpm --filter @platform/api deploy
pnpm --filter @platform/notifications deploy
pnpm build
```

Upload `apps/client-portal/dist` to the wildcard route `*.yourdomain.com` and `apps/business-portal/dist` to
`app.yourdomain.com`, and `apps/admin-portal/dist` to `admin.yourdomain.com` (Pages projects or
Workers with static assets). Add a custom domain `api.yourdomain.com` to the API worker.

Create the first super admin against the production database:

```bash
pnpm --filter @platform/api admin:create --email you@company.com --name "Your Name" --remote
```

Consider putting `admin.yourdomain.com` behind Cloudflare Access as a second lock.

Run `pnpm db:migrate:remote` before deploying any change that adds a migration.

Every variable, secret and binding, with its production value, is listed in
[ENVIRONMENT.md](ENVIRONMENT.md).

## Branches (clinics with several locations)

Migration `0016_multi_branch` adds branch address, country, currency, opening hours, rooms, tax,
privacy rules and senders, per-branch prices, and which branches each team login may see. It
fills every existing business's main branch from its current profile, so nothing changes until a
business adds a second branch (Business Portal, Branches). Plans limit the number of branches
(`max_branches`: Starter 1, Growth 3, others unlimited); change it in Super Admin, Plans.

## Each business's WhatsApp and SMS

Businesses connect these themselves in Settings. For WhatsApp they need a Meta WhatsApp Business
account with three approved templates (`appointment_confirmation`, `appointment_reminder`,
`appointment_cancelled`), each taking five values: client, service, staff member, date and time,
business name. For SMS they need a Twilio account and a sender number or approved sender name.

## Online payments (Stripe)

Nothing to configure for the platform itself. Each business adds its own Stripe keys and webhook
in the Business Portal (Settings, Online payments); the screen shows the exact webhook address,
`https://api.yourdomain.com/v1/webhooks/stripe/<business id>`, and the two events to send
(`checkout.session.completed`, `checkout.session.expired`). Run `pnpm db:migrate:remote` first: the
payments table is a migration. Start every business on a Stripe test key and make one test booking
(card `4242 4242 4242 4242`) before switching to the live key.

## Promo codes

Businesses create codes under Promo codes in the Business Portal. Clients check a code through
`GET /v1/public/promotions/check`, which answers the same way for every invalid code so codes cannot
be guessed from the response. Still, add a Cloudflare rate limiting rule on that path (for example
20 requests a minute per IP) to slow down guessing. Redeeming a code is atomic, so a limited code can
never be used more times than its limit, even when many clients book at once.

## Notifications for the team (phones and computers)

New and cancelled online bookings can pop up on the front desk's and the practitioner's own devices.
Make the key pair once and keep it (a new pair stops every device that already turned notifications on):

```sh
pnpm --filter @platform/api vapid:generate
```

Put `VAPID_PUBLIC_KEY` in the `vars` of both `services/api/wrangler.jsonc` and
`services/notifications/wrangler.jsonc`, set `VAPID_SUBJECT` to a contact such as
`mailto:support@yourdomain.com`, and store the private key as a secret on the notifications worker:
`wrangler secret put VAPID_PRIVATE_KEY`. Without the keys the bell is hidden and nothing is sent.
Each person turns it on with the bell in the Business Portal. On iPhone the portal must first be added
to the Home Screen. Notifications show only the time and who the booking is with, never the client's
name or the treatment, because lock screens can be seen by others.
