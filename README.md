# Booking platform

Online booking for spas, clinics, aesthetic and medical practices in the USA, UK and Pakistan.
Three portals, one platform:

- **Client Portal**: each business's own booking portal, where its clients book and manage their bookings (`glow.yourdomain.com`).
- **Business Portal**: where the owner and staff run the day (`app.yourdomain.com`).
- **Super Admin Portal**: where the platform team sees every business, its numbers, and can suspend or
  reactivate it (`admin.yourdomain.com`).

Each business sends confirmations and reminders from **its own** WhatsApp and SMS numbers, and takes online deposits into **its own** Stripe account. Everything
runs on Cloudflare.

## What is in here

```
apps/                      Frontends (React, installable PWAs)
  client-portal/           Client Portal: each business's clients book here (glow.yourdomain.com)
  business-portal/         Business Portal: today, calendar, services, team, clients, settings
  admin-portal/            Super Admin Portal: every business, platform stats, suspend/reactivate
services/                  Backends (Cloudflare Workers)
  api/                     REST API + realtime (Hono, D1, Durable Objects)
  realtime/                CalendarDO (no double bookings) and TenantEventsDO (live updates)
  notifications/           Queue consumer + reminder cron (WhatsApp, SMS, email)
packages/                  Shared code
  contracts/               Zod schemas and types shared by every app and service
  scheduling/              Pure slot and timezone logic (DST-safe)
  db/                      Drizzle schema and D1 migrations
  secrets/                 AES-256-GCM encryption for tenant credentials
  sdk/                     Typed API clients, money, time and phone helpers for the frontends
  ui/                      Design system: tokens, components, runtime branding
docs/                      Architecture, local setup, deployment
```

Frontends never import backend code, and backends never import UI code. ESLint enforces this.

## Quick start

```bash
pnpm install
cp services/api/.dev.vars.example services/api/.dev.vars
cp services/notifications/.dev.vars.example services/notifications/.dev.vars
pnpm --filter @platform/api db:migrate:local
pnpm dev
```

Then open the Business Portal at http://localhost:5174/signup, create a business, add a team member and a
service, and open your booking link from Settings. Full steps are in [docs/setup.md](docs/setup.md).

## Everyday commands

| Command      | What it does                                              |
| ------------ | --------------------------------------------------------- |
| `pnpm dev`   | Runs the API, notifications worker and all three portals  |
| `pnpm check` | Formatting, lint, typecheck and every test (what CI runs) |
| `pnpm test`  | All tests, including API tests inside the Workers runtime |
| `pnpm build` | Production builds of all three portals                    |

## Look and feel

One palette everywhere: blue `#006AD7`, sky `#9AD9EA`, navy `#21277B`, white `#FFFFFF` and slate
`#5F83B1`, plus soft gradients between them. Light theme by default; every portal has a toggle
for dark. A business can set its own logo and main colour for its Client Portal.

## How the important parts work

- **No double bookings.** Every team member has one Durable Object that decides, one request at a
  time, whether a slot is free. A test fires 20 bookings at the same slot: exactly one wins.
- **Holds.** Picking a time holds it for 10 minutes while the client types their details.
- **Timezones.** Times are stored in UTC and shown in the business's own timezone, including the
  days the clocks change.
- **Money.** Stored as whole minor units (pence, cents, paisa) with the business's currency.
- **Messages.** Confirmation on booking, reminders 24 h and 2 h before. WhatsApp first, SMS if that
  fails or is not connected, email always. Each message is sent once even if the queue retries.
- **Tenant secrets.** WhatsApp and Twilio credentials are encrypted before they are saved and are
  never sent back to the browser.

See [docs/architecture.md](docs/architecture.md) for the decisions behind this and
[docs/deploy.md](docs/deploy.md) to put it live.
