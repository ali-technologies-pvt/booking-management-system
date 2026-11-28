# Architecture and decisions

## Shape

```
 Client phone ──> Client Portal (PWA) ─┐
                                      ├──> API worker (Hono) ──> D1 (all business data)
 Staff phone  ──> Business Portal (PWA)  ───┘        │   │
                                               │   └──> CalendarDO, one per team member
                                               │         (decides every booking, one at a time)
                                               ├──> TenantEventsDO (WebSocket push to screens)
                                               └──> Queue ──> Notifications worker
                                                              ├─ WhatsApp (business's own number)
                                                              ├─ SMS via Twilio (fallback)
                                                              └─ Email via Resend
                                       Cron every 15 min ──> reminders 24 h and 2 h before
```

## Decisions

These were open in the plan; these are the defaults the code uses. Each can change later.

| Decision           | Choice                                                                              | Why                                                                               |
| ------------------ | ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Tenancy            | One D1 database, `tenant_id` on every row, every query scoped                       | Simple to run and migrate; split per region later if needed                       |
| Tenant address     | Subdomain (`glow.yourdomain.com`); `?tenant=` locally                               | Clean links to share on Instagram and WhatsApp                                    |
| Double bookings    | One Durable Object per team member serialises bookings                              | Strong guarantee without database locks; proven by a 20-way race test             |
| Holds              | 10 minutes, released by an alarm                                                    | Enough time to type details, short enough not to block others                     |
| Auth               | Email and password, PBKDF2 (100k), 12-hour signed token                             | Works everywhere with no extra service; SSO can come later                        |
| Roles              | Owner, manager, receptionist, practitioner                                          | Matches how clinics actually split work                                           |
| Tenant credentials | AES-256-GCM, key held as a Worker secret                                            | Never stored or returned in plain text                                            |
| Messages           | WhatsApp first, SMS fallback, email always; one send per channel per event          | Clients in PK and UK expect WhatsApp; US clients often prefer SMS                 |
| Payments           | Hosted checkout only (Stripe for US/UK, local gateways for PK), no card data stored | Keeps the platform out of PCI scope. Deposits are modelled; collection is Phase 2 |
| Medical data       | No clinical notes in Phase 1; only booking notes                                    | Keeps HIPAA and UK GDPR scope small until signed agreements are in place          |
| Money              | Integer minor units plus currency per business                                      | No rounding errors                                                                |
| Time               | UTC in storage, business timezone for display and rules                             | Correct across DST changes in the US and UK                                       |

## Code rules

- `packages/contracts` is the single source of truth for every request and response shape.
- Apps call the API only through `packages/sdk`. Services never import from apps or `packages/ui`.
- Each API module keeps routes, business rules and database queries in separate files
  (`*.routes.ts`, `*.service.ts`, `*.repository.ts`).
- Errors have stable codes (`SLOT_TAKEN`, `HOLD_EXPIRED`, ...) and messages written for people.

## Phase 2 and later

Payments and deposits collection, client self-service cancel and reschedule, promotions and
marketing messages with consent, web push, reports, multi-branch, and the platform super-admin
console.
