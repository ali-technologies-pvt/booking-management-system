# Environment variables, secrets and connections

Every setting the platform reads, where it lives, and what it is in production on
`booking.quickslogix.com`. The `.env` and `.dev.vars` files in the repo only hold **local**
values (`localhost`). Production values are written by `pnpm deploy:cloudflare` straight into
Cloudflare; you do not keep a production `.env` file.

There is **no database connection string**. The database is Cloudflare D1, reached through a
binding (`DB`) that Cloudflare connects inside the worker. The only "connection" values are the
D1 database id and the KV namespace id in `wrangler.jsonc`, and the deploy script fills those in.

Secret values never go in this file, in git, or in chat. They live in Cloudflare (as worker
secrets) and in `.secrets/production.txt` on the machine that deploys (never committed).

## Where each kind of setting lives

| Kind                      | Local development                       | Production                                                   |
| ------------------------- | --------------------------------------- | ------------------------------------------------------------ |
| Worker secrets            | `services/*/.dev.vars`                  | Cloudflare worker secrets, copy in `.secrets/production.txt` |
| Worker settings (vars)    | `vars` in `services/*/wrangler.jsonc`   | `wrangler.production.jsonc`, made by the deploy script       |
| Bindings (DB, KV, ...)    | Local simulators made by `wrangler dev` | Created once by the deploy script, ids in the config         |
| Portal settings (`VITE_`) | `apps/*/.env`                           | Passed at build time by the deploy script                    |
| Each business's keys      | Business Portal / Super Admin           | Encrypted in D1 with `ENCRYPTION_KEY`, never in env          |

## API worker (`services/api`, worker `booking-api`)

### Bindings

| Name            | What it is                                     | Production                                         |
| --------------- | ---------------------------------------------- | -------------------------------------------------- |
| `DB`            | D1 database `booking-db`                       | `database_id` filled in by the deploy script       |
| `MEDIA`         | KV namespace for service and business photos   | `booking-media`, id filled in by the deploy script |
| `CALENDAR`      | Durable Object `CalendarDO` (slot holds)       | Same code, no setting                              |
| `EVENTS`        | Durable Object `TenantEventsDO` (live updates) | Same code, no setting                              |
| `NOTIFICATIONS` | Queue producer `booking-notifications`         | Created by the deploy script                       |

### Secrets

| Name                    | Required | What it does                                                                                                                                               | How it is made                               |
| ----------------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| `JWT_SECRET`            | Yes      | Signs sign-in tokens. Changing it signs everyone out.                                                                                                      | Deploy script: 48 random bytes               |
| `ENCRYPTION_KEY`        | Yes      | Encrypts each business's WhatsApp, SMS and payment keys in D1. **Losing it means every business reconnects them.** Same value in the notifications worker. | Deploy script: 32 random bytes               |
| `BREVO_API_KEY`         | No       | Sends client emails through Brevo (free, 300 a day). Used when set.                                                                                        | You add it to `.secrets/production.txt`      |
| `RESEND_API_KEY`        | No       | Sends client emails through Resend, when Brevo is not set.                                                                                                 | You add it to `.secrets/production.txt`      |
| `RESEND_WEBHOOK_SECRET` | No       | Checks Resend's bounce and spam-report webhook.                                                                                                            | Deploy script, with a Full access Resend key |

### Settings (vars)

| Name                | Local                                  | Production (`booking.quickslogix.com`)                             |
| ------------------- | -------------------------------------- | ------------------------------------------------------------------ |
| `APP_ENV`           | `development`                          | `production`                                                       |
| `ROOT_DOMAIN`       | `localhost`                            | `booking.quickslogix.com`                                          |
| `CLIENT_PORTAL_URL` | `http://localhost:5173`                | `https://booking.quickslogix.com/b`                                |
| `ALLOWED_ORIGINS`   | The three local portal addresses       | `https://booking.quickslogix.com`                                  |
| `API_PUBLIC_URL`    | empty (uses the request's own address) | `https://booking.quickslogix.com/api`                              |
| `EMAIL_FROM`        | empty                                  | `Bookings <bookings@quickslogix.com>` (change with `--email-from`) |
| `VAPID_PUBLIC_KEY`  | empty (browser notifications off)      | Made by the deploy script (public half of the VAPID pair)          |

## Notifications worker (`services/notifications`, worker `booking-notifications`)

Sends WhatsApp, SMS, email and phone notifications from the queue, and runs reminders every
15 minutes (cron `*/15 * * * *`).

| Name                  | Kind    | What it does                                                                                                                    |
| --------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `DB`                  | Binding | The same D1 database as the API                                                                                                 |
| `NOTIFICATIONS`       | Binding | Consumes `booking-notifications`; failures go to `booking-notifications-dlq` after 6 tries                                      |
| `ENCRYPTION_KEY`      | Secret  | **Must equal the API's**, to read each business's WhatsApp and SMS keys                                                         |
| `BREVO_API_KEY`       | Secret  | Optional, as in the API                                                                                                         |
| `RESEND_API_KEY`      | Secret  | Optional, as in the API                                                                                                         |
| `VAPID_PRIVATE_KEY`   | Secret  | Optional. Signs phone and computer notifications for the team                                                                   |
| `EMAIL_FROM`          | Var     | Same sender as the API                                                                                                          |
| `VAPID_PUBLIC_KEY`    | Var     | Public half of the VAPID pair                                                                                                   |
| `VAPID_SUBJECT`       | Var     | Contact address push services see. Still `mailto:support@example.com` in `wrangler.jsonc`: change it to a real address of yours |
| `CLIENT_PORTAL_URL`   | Var     | For "manage booking" links: `https://booking.quickslogix.com/b`                                                                 |
| `BUSINESS_PORTAL_URL` | Var     | For "Open calendar" buttons: `https://booking.quickslogix.com`                                                                  |
| `API_PUBLIC_URL`      | Var     | For "stop these emails" links: `https://booking.quickslogix.com/api`                                                            |

## Gateway worker (`services/gateway`, worker `booking-web`)

Serves every portal and the marketing website from one worker.

| Name           | Kind    | Production                                                         |
| -------------- | ------- | ------------------------------------------------------------------ |
| `APP_HOST`     | Var     | `booking.quickslogix.com`                                          |
| `WEBSITE_HOST` | Var     | `website.quickslogix.com` (empty: no website)                      |
| `ASSETS`       | Binding | The built portals and website                                      |
| `API`          | Binding | Service binding to `booking-api`, so `/api` needs no second domain |

## Portals (Vite, read at build time)

These are public: they end up in the browser, so never put a secret in a `VITE_` variable.

| App             | Variable                   | Local                                 | Production                            |
| --------------- | -------------------------- | ------------------------------------- | ------------------------------------- |
| Client portal   | `VITE_API_URL`             | `http://localhost:8787`               | `https://booking.quickslogix.com/api` |
| Client portal   | `VITE_ROOT_DOMAIN`         | `localhost`                           | `booking.quickslogix.com`             |
| Client portal   | `VITE_DEFAULT_TENANT`      | a business's link name, handy locally | not set                               |
| Business portal | `VITE_API_URL`             | `http://localhost:8787`               | `https://booking.quickslogix.com/api` |
| Business portal | `VITE_BOOKING_URL`         | `http://localhost:5173`               | `https://booking.quickslogix.com/b`   |
| Super Admin     | `VITE_API_URL`             | `http://localhost:8787`               | `https://booking.quickslogix.com/api` |
| Super Admin     | `VITE_CLIENT_PORTAL_URL`   | `http://localhost:5173`               | `https://booking.quickslogix.com/b`   |
| Super Admin     | `VITE_BUSINESS_PORTAL_URL` | `http://localhost:5174` (default)     | the page's own address (default)      |

Build-only: `PORTAL_BASE` sets the path a portal is served from (`/`, `/admin/`, `/b/`); the
deploy script sets it.

## `.secrets/production.txt`

Made and kept by `pnpm deploy:cloudflare` on the computer that deploys. Keep a copy in a
password manager.

| Line                    | Who writes it                                     |
| ----------------------- | ------------------------------------------------- |
| `JWT_SECRET`            | Deploy script                                     |
| `ENCRYPTION_KEY`        | Deploy script                                     |
| `VAPID_PUBLIC_KEY`      | Deploy script                                     |
| `VAPID_PRIVATE_KEY`     | Deploy script                                     |
| `EMAIL_FROM`            | Deploy script                                     |
| `BREVO_API_KEY`         | **You**, after verifying quickslogix.com in Brevo |
| `RESEND_API_KEY`        | You, only if using Resend instead                 |
| `RESEND_WEBHOOK_SECRET` | Deploy script, with Resend                        |

Running the deploy again reuses every line, so keys never change by accident.

## Each business's own keys (not environment variables)

Stripe (USA, UK), PayFast (Pakistan), WhatsApp Cloud API and Twilio SMS keys belong to each
business. They are entered in the Business Portal or by Super Admin, encrypted with
`ENCRYPTION_KEY` and stored in D1. A branch can use its own WhatsApp number id and SMS sender
(Business Portal, Branches); without them it uses the business's.

## Scripts and tests

| Name              | Used by                                  | What it is                                        |
| ----------------- | ---------------------------------------- | ------------------------------------------------- |
| `API_HEALTH_URL`  | `services/notifications/scripts/dev.mjs` | Where local dev waits for the API (default local) |
| `TEST_MIGRATIONS` | API and notifications tests              | Set by `vitest.config.ts`; nothing to fill in     |
| `npm_execpath`    | Deploy script                            | Set by pnpm itself                                |

## Local development

```bash
cp services/api/.dev.vars.example services/api/.dev.vars
cp services/notifications/.dev.vars.example services/notifications/.dev.vars
cp apps/client-portal/.env.example apps/client-portal/.env
cp apps/business-portal/.env.example apps/business-portal/.env
cp apps/admin-portal/.env.example apps/admin-portal/.env
```

Fill `JWT_SECRET` and `ENCRYPTION_KEY` (`openssl rand -base64 32`), with the same
`ENCRYPTION_KEY` in both `.dev.vars` files. The other values work as they are for localhost.
