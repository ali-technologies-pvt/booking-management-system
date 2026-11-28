# Local setup

You need Node 22 or newer and pnpm 10 (`corepack enable` gives you pnpm).

## 1. Install and configure

```bash
pnpm install
cp services/api/.dev.vars.example services/api/.dev.vars
cp services/notifications/.dev.vars.example services/notifications/.dev.vars
cp apps/client-portal/.env.example apps/client-portal/.env
cp apps/business-portal/.env.example apps/business-portal/.env
cp apps/admin-portal/.env.example apps/admin-portal/.env
```

Fill in `JWT_SECRET` and `ENCRYPTION_KEY` in both `.dev.vars` files. Make each with
`openssl rand -base64 32`, and use the same `ENCRYPTION_KEY` in both workers.

## 2. Create the local database

```bash
pnpm --filter @platform/api db:migrate:local
```

## 3. Run everything

```bash
pnpm dev
```

| What                 | Where                                   |
| -------------------- | --------------------------------------- |
| API                  | http://localhost:8787                   |
| Notifications worker | http://localhost:8788                   |
| Client Portal        | http://localhost:5173/?tenant=your-link |
| Business Portal      | http://localhost:5174                   |
| Super Admin Portal   | http://localhost:5175                   |

Locally there is no wildcard subdomain, so the Client Portal reads the business from `?tenant=`.
In production it reads it from the subdomain (`glow.yourdomain.com`).

## 4. Try it

1. Open http://localhost:5174/signup and create a business.
2. Team: add yourself and set working hours.
3. Services: add a service.
4. Settings: copy your booking link, open it and book.
5. Watch the booking appear on the Business Portal straight away (no refresh needed).

## 5. Client self-service (My bookings)

Clients have no accounts. After booking, each client gets a private link (in the confirmation and
reminder messages, and on the confirmation screen) that opens only their booking, where they can
change the time or cancel. The Client Portal also remembers bookings made on that device under
**My bookings**. Changes are open until the business's cancellation window (24 hours by default,
set in Settings) before the visit; after that the client is asked to call.

For the links in messages, the notifications worker needs `CLIENT_PORTAL_URL`
(`services/notifications/wrangler.jsonc`, `http://localhost:5173` locally).

## 6. Super Admin Portal

Super admins are separate from business accounts and nobody can sign up as one. Create yours from
the terminal (it asks for the password, so it never lands in your shell history):

```bash
pnpm --filter @platform/api admin:create --email you@company.com --name "Your Name"
```

Then sign in at http://localhost:5175. Running the same command again resets that admin's password.

## Checks

```bash
pnpm check   # formatting, lint, typecheck, all tests
```

API tests run inside the real Workers runtime with a fresh D1 database per run, so they need no
setup.
