# Vernor

Renovation marketplace for Armenia. Clients post jobs, verified masters send offers, both sides
**sign** an agreement that can never change, the work is done, both sides confirm the end, and the
client pays — by card (stub for now) or in cash. Armenian, Russian and English.

## Run it

```bash
npm install
npm run db:migrate      # creates tables + the immutability triggers (Neon or any Postgres)
npm run db:seed         # 6 clients, 15 masters, 20 jobs in every stage (only on an empty database)
npm run dev             # http://localhost:3000
```

`.env` needs `DATABASE_URL` (pooled) and `DATABASE_URL_UNPOOLED` (direct) — `neon deploy` writes
both — plus `ADMIN_PASSWORD` and `SESSION_SECRET` (see `.env.example`).

### Trying it

* **Log in** with any seeded phone number. In development the SMS code is shown on the login screen
  (and printed in the server log); no real SMS is sent.
  * Client with jobs in every stage: `091 10 00 01` (Ani)
  * Client using English: `055 10 00 06` (Sarah)
  * Master with signed work: `099 20 00 01` (Aram)
  * Master waiting to confirm a cash payment: `098 20 00 12` (Vardan)
* **Admin:** `/en/admin` with the `ADMIN_PASSWORD` from `.env`. Open a signed job and press
  "Try to change the price" — it is refused with `AGREEMENT_LOCKED`.

## Checks

```bash
npm test          # 171 unit tests: state machine (all 49 state × action pairs), agreement, extras, i18n, formatting, uploads
npm run test:db   # database tests in a separate "vr_test" schema: raw SQL tries to break the locks and must fail
npm run typecheck
npm run lint
npm run build
```

## How "can't change after signing" is enforced

1. `src/domain` — pure rules (`transition()`, `editDraft()`, `signDraft()`, extras), unit-tested.
2. `src/server/services` — every action runs in one transaction with a row lock on the job.
3. Postgres triggers (`prisma/migrations/*_immutability`) — signed snapshot, chat, notes, history and
   reviews are insert-only; decided extras and finished payments are frozen; jobs only move along legal
   transitions; nobody (admins included) can change a signed agreement.

## Layout

| Path | What |
|---|---|
| `src/app/[lang]/…` | Pages (hy / ru / en). `proxy.ts` picks the language. |
| `src/app/actions.ts` | Server actions — the only bridge from the UI to the services. |
| `src/components` | UI (`ui.tsx`, `icons.tsx`) and interactive pieces (`client/`). |
| `src/domain` | Business rules, no database. |
| `src/server` | Prisma, services, queries, auth (SMS code + sessions), ports (SMS, payments, file storage). |
| `src/i18n` | Dictionaries. `en.ts` is the key list; `hy.ts` and `ru.ts` must match it. |
| `prisma` | Schema, migrations, seed. |

Plug-in points for later: `SmsSender` (real SMS provider), `PaymentProvider` (real gateway),
`FileStorage` (S3 / R2 instead of local disk), `canMasterBid()` (paid leads).
