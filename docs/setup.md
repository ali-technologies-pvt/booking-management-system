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
Every variable, secret and binding is listed in [ENVIRONMENT.md](ENVIRONMENT.md).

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

## 6. Online payments (Stripe, USA and UK)

Each business connects its own Stripe account in the Business Portal under Settings, Online
payments, so money goes straight to the business. Clients then see "Pay now by card" when they
book. They pay on Stripe's own page; card details never reach this platform.

- The amount is the service's deposit (set per service), or the full price when there is none.
- The booking waits as "Awaiting payment" and is confirmed when Stripe tells us the payment went
  through. An unpaid booking gives its time back after about 35 minutes.
- Locally, Stripe cannot call `localhost`. Use the Stripe CLI to try it:
  `stripe listen --forward-to localhost:8787/v1/webhooks/stripe/<business id>` and paste the
  `whsec_` secret it prints, with a `sk_test_` key, into the Business Portal.
- Refunds are made from the Stripe dashboard.

### Online payments in Pakistan (PayFast)

Pakistan businesses connect their own PayFast merchant account under Settings, Online payments:
Merchant ID, merchant name and Secured Key from the PayFast merchant portal. Clients then see
"Pay now online" and pay on PayFast's page by card, bank account, JazzCash or Easypaisa.

- The booking waits as "Awaiting payment". PayFast sends the client back to the API
  (`/v1/payfast/return/<business id>`) and also notifies it (`/v1/webhooks/payfast/<business id>`).
  Both carry a `validation_hash` made with the Secured Key, which is checked before anything is
  trusted.
- To try it locally, tick "test (UAT) details" and use PayFast's public demo merchant
  (Merchant ID `102`, Secured Key `zWHjBp2AlttNu1sK`). The browser returns to `localhost` fine;
  PayFast's server notification cannot reach `localhost`, so the return page confirms it.
- Refunds are made from the PayFast merchant portal. Clients can always choose to pay at the clinic.

## 7. Super Admin Portal

Super admins are separate from business accounts and nobody can sign up as one. Create yours from
the terminal (it asks for the password, so it never lands in your shell history):

```bash
pnpm --filter @platform/api admin:create --email you@company.com --name "Your Name"
```

Then sign in at http://localhost:5175. Running the same command again resets that admin's password.

## 8. Promo codes

In the Business Portal open Promo codes and add a code such as WELCOME10: a percent or fixed amount
off, optional start and end day, and an optional limit on uses. Clients type it on the booking form
and see the new price before confirming. A card deposit is worked out from the discounted price.

## 9. Reports

Owners and managers see Reports in the Business Portal: bookings, money from visits already done and
from confirmed visits still to come, missed and cancelled visits, the share booked online, new
clients, the busiest services and team members, and promo code use. Days are the business's own
days (its time zone), and a report covers up to a year. Cancelled, missed and unpaid-card bookings
never count as bookings or money.

## Checks

```bash
pnpm check   # formatting, lint, typecheck, all tests
```

API tests run inside the real Workers runtime with a fresh D1 database per run, so they need no
setup.
