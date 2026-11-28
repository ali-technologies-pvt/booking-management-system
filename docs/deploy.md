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

Losing `ENCRYPTION_KEY` means every business has to reconnect WhatsApp and SMS, and every "manage booking" link already sent stops working, so keep a copy in
your password manager.

## 3. Settings to change

- `services/api/wrangler.jsonc`: set `APP_ENV` to `production`, `ROOT_DOMAIN` to `yourdomain.com`
  and `ALLOWED_ORIGINS` to `https://app.yourdomain.com,https://admin.yourdomain.com`. Subdomains of
  `ROOT_DOMAIN` are allowed automatically, which covers every Client Portal. Link names such as
  `admin`, `app` and `api` are reserved, so no business can take them.
- `services/notifications/wrangler.jsonc`: set `EMAIL_FROM` to a sender verified in Resend, and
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

## Each business's WhatsApp and SMS

Businesses connect these themselves in Settings. For WhatsApp they need a Meta WhatsApp Business
account with three approved templates (`appointment_confirmation`, `appointment_reminder`,
`appointment_cancelled`), each taking five values: client, service, staff member, date and time,
business name. For SMS they need a Twilio account and a sender number or approved sender name.
