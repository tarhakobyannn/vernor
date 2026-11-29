# Vernor: build plan

Renovation marketplace for Armenia. Clients post jobs, verified masters bid, both sides **sign** a
deal that then can never change, work is done, both sides confirm the end, the client pays.

Stack: Next.js 16 (App Router) · TypeScript · Tailwind 4 · Postgres via Prisma 6 · Vitest.
Languages: Armenian (default), Russian, English.

---

## 1. Status

| Piece | File | Status |
|---|---|---|
| Database schema | `prisma/schema.prisma` | valid, 19 models |
| Tables migration | `prisma/migrations/20261128120000_init` | generated |
| Lock-down triggers | `prisma/migrations/20261128120100_immutability` | written, **not yet run on a database** |
| State machine (one function) | `src/domain/stateMachine.ts` | tested |
| Agreement rules (edit, sign, lock) | `src/domain/agreement.ts` | tested |
| Extra work, totals, addenda | `src/domain/extras.ts` | tested |
| `canMasterBid()` hook | `src/domain/leads.ts` | always `true` |
| SMS + payment interfaces, stubs | `src/server/ports/` | console SMS, stub gateway |
| Dictionaries hy / ru / en | `src/i18n/` | core keys, tested for equal keys |
| Tests | `npm test` | 151 passing |

## 2. Job state machine

```
            PICK_BID (client)            both signed → LOCK (system)
   OPEN ────────────────────▶ PENDING_AGREEMENT ─────────────────────▶ LOCKED
    │  ▲                            │                                      │
    │  └──── BACK_OUT (either) ─────┤                                      │ MARK_FINISHED (master,
    │                               │                                      │ no pending extras)
    └── CANCEL (client) ──▶ CANCELLED ◀── CANCEL (client)                  ▼
                                                              AWAITING_CONFIRMATION
                                                                           │ CONFIRM_DONE (client)
                                                                           ▼  total is frozen here
                                                                  AWAITING_PAYMENT
                                                                           │ PAYMENT_SETTLED (system:
                                                                           ▼ online success, or cash
                                                                       COMPLETED   marked + confirmed)
```

* All moves go through `transition(facts, action, actor)`; it returns the next state or throws a
  `DomainError` with a code (`INVALID_TRANSITION`, `NOT_ALLOWED`, `NOT_BOTH_APPROVED`,
  `PENDING_EXTRAS`, `NO_PAYMENT`, `AMOUNT_MISMATCH`, …).
* Admins can never move a job and never edit terms (tested for every state).
* Raising an issue sets `flaggedForReview`; it does not change the state.

## 3. How "can't be changed after signing" is enforced (three layers)

1. **Domain functions** (`src/domain`) refuse the change. Pure, fully unit-tested.
2. **Service layer** (`src/server/services`, next phase) runs each action in one DB transaction:
   load facts → call domain → write. Signing writes the draft, inserts the snapshot and sets
   `LOCKED` in the same transaction.
3. **Postgres triggers** (migration `immutability`) make it impossible at the database level:
   * `AgreementSnapshot`, `Addendum`, `ChatMessage`, `JobEvent`, `Review`: insert-only (no UPDATE,
     DELETE or TRUNCATE).
   * Snapshot insert must exactly match a draft signed by both on the same version.
   * Draft can change only while the job is `PENDING_AGREEMENT`; version never goes back.
   * Job: only the legal transitions; `LOCKED` needs a snapshot; parties and the final total never
     change once set; jobs are never deleted (admins hide them).
   * `ExtraItem`: inserted only while `LOCKED`, text and price never change, frozen once decided.
   * `Payment`: amount must equal the frozen total; finished payments are final; never deleted.
   * Bids change only while the job is `OPEN`.

## 4. Routes and pages

Every page lives under a locale segment: `/hy/...`, `/ru/...`, `/en/...`. `middleware.ts`
redirects `/` to the best language from the browser (Armenian by default) and remembers the choice
in a cookie. A language switch is in the header.

| Route | Who | What |
|---|---|---|
| `/[lang]` | everyone | Home: "Post a job" and "I'm a master" |
| `/[lang]/login` | everyone | Phone → SMS code → session |
| `/[lang]/jobs/new` | client | 5-step form (category, area + size, when, photos + description, location), under a minute |
| `/[lang]/jobs` | client | My jobs: "waiting for you", active, finished |
| `/[lang]/jobs/[id]` | client, chosen master, bidders | The job page: next-step box, bids or agreement or signed certificate, extras, notes, payment, review |
| `/[lang]/jobs/[id]/chat` | client + chosen master | Chat (text + photos), "what changed" messages, call / Viber |
| `/[lang]/masters/[id]` | everyone | Master profile: photo, categories, districts, portfolio, rating, reviews |
| `/[lang]/master/onboarding` | user | Become a master (profile form) |
| `/[lang]/master/feed` | master | Open jobs filtered by my categories and districts |
| `/[lang]/master/work` | master | My active jobs and my bids |
| `/[lang]/admin` | admin (env password) | Login, all jobs, flagged jobs, verify masters, hide spam |

Server actions (all in `src/server/actions`, each calling one service):
`requestCode`, `verifyCode`, `logout` · `postJob`, `updateOptionalDetails`, `cancelJob` ·
`placeBid`, `withdrawBid`, `pickBid`, `backOut` · `editAgreement`, `signAgreement` ·
`proposeExtra`, `decideExtra`, `addAddendum` · `sendMessage` · `markFinished`, `confirmDone`,
`raiseIssue` · `payOnline`, `markCashPaid`, `confirmCash` · `leaveReview` · admin: `verifyMaster`,
`setHidden`, `resolveFlag`.

Photos: uploaded to local disk in development (`/public/uploads`), behind a `FileStorage` interface
so S3 / Cloudflare R2 can be added later.

## 5. Friendliness features carried over from the demo

Next-step box on every job · "sign" wording · confirmation sheet before every irreversible step ·
highlighted "what changed" + chat summary · call / Viber buttons after a master is picked ·
bid sorting with Cheapest / Highest rated / Fastest labels · live "80 000" price formatting ·
three-card intro for first visits · language from the phone · premium graphite-and-brass look.

## 6. Seed data

`prisma/seed.ts`: ~15 masters and ~20 jobs in Armenian, with jobs in every state, including a
signed job with notes and approved / pending / rejected extras, a flagged job, and completed jobs
paid by card and in cash with reviews.

## 7. Next phases

1. **Database** — done: Neon, both migrations applied, triggers proven by `npm run test:db`.
2. **Services + auth** — done.
3. **UI** — done: all pages above in hy / ru / en, light + dark, phone-first.
4. **Seed + polish** — done. Next: real SMS provider, real payment gateway, cloud photo storage, notifications, deploy.
