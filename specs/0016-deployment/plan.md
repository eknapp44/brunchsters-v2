# Plan 0016 — Deployment

Why the shape is what it is: [ADR 0018](../../docs/adrs/0018-deployment-environments-and-release-flow.md) and [ADR 0019](../../docs/adrs/0019-beta-allowlist-sign-in-gate.md). This file is the files, the design details, the risks and the test strategy. Milestones are in `tasks.md`.

## Environments at a glance

| Thing               | Staging                                                                                                                      | Production                                     |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| URL                 | `staging.brunchsters.com` (DNS-only)                                                                                         | `app.brunchsters.com` (DNS-only, from M6)      |
| Vercel project      | tracks `main`, assigns domain on merge                                                                                       | tracks `main`, **auto-assign off** (staged)    |
| Supabase            | free, own organization                                                                                                       | Pro organization, created at M6 (~$25 a month) |
| Inngest environment | `staging`                                                                                                                    | `production`                                   |
| Sender              | `mail-staging.brunchsters.com`, labelled                                                                                     | `mail.brunchsters.com`                         |
| Google              | one project, two OAuth clients (redirect URI each); one Places key per environment, same project, so the quota cap is shared |                                                |
| Sentry / uptime     | one project per environment, same alert address                                                                              | same                                           |
| Beta gate           | enforced, own list (own database)                                                                                            | enforced, own list                             |
| Who is on it        | you and named friends                                                                                                        | nobody until M7                                |

## Env matrix (the manifest `envManifest.test.ts` enforces)

Variables the app or its tools read, and where each environment gets them. A value is never in the repository.

| Variable                                                                                                                                                              | Local `.env.local`    | Staging / production (Vercel project variables)                                                        | Notes                                                      |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- | ------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------- |
| `DATABASE_URL`                                                                                                                                                        | local Supabase        | transaction pooler (6543, `pgbouncer=true`), **runtime role**                                          | boot check                                                 |
| `DIRECT_URL`                                                                                                                                                          | local Supabase        | session pooler (5432), **migration role**; also the GitHub environment secret for the promote workflow | not read at runtime                                        |
| `AUTH_SECRET`, `AUTH_URL`                                                                                                                                             | generated / localhost | **different per environment**; `AUTH_URL` is the domain                                                | boot check; rotating `AUTH_SECRET` signs everyone out      |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`                                                                                                                            | a dev client          | the environment's own OAuth client                                                                     | `auth.ts` throws at import without them                    |
| `GOOGLE_PLACES_API_KEY`                                                                                                                                               | a dev key or mock     | the environment's own restricted key                                                                   | boot check (new)                                           |
| `RESEND_API_KEY`, `EMAIL_FROM`                                                                                                                                        | blank (file outbox)   | sending-only key; staging's sender is on `mail-staging`                                                | boot check                                                 |
| `INNGEST_EVENT_KEY`, `INNGEST_SIGNING_KEY`                                                                                                                            | blank                 | the environment's keys; `INNGEST_DEV` never set                                                        | boot check                                                 |
| `INNGEST_SERVE_ORIGIN`                                                                                                                                                | unset                 | the environment's domain (so syncs never use a generated URL)                                          | new                                                        |
| `SENTRY_DSN`                                                                                                                                                          | blank                 | the environment's project                                                                              | boot check (new)                                           |
| `BETA_ALLOWLIST_ENFORCED`                                                                                                                                             | unset (off)           | unset (enforced) or `false`                                                                            | ADR 0019                                                   |
| `EMAIL_OUTBOX_DIR`, `NODE_ENV`, `NEXT_RUNTIME`, `VERCEL_ENV`                                                                                                          | as today              | set by the platform                                                                                    |                                                            |
| `ENABLE_EXPERIMENTAL_COREPACK`                                                                                                                                        | n/a                   | `1` in both projects (build setting)                                                                   | pnpm 11                                                    |
| _removed:_ `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `TOKEN_ENCRYPTION_KEY`, `APPLE_CLIENT_ID`, `APPLE_CLIENT_SECRET` |                       |                                                                                                        | read nowhere; `.env.example` and the SETUP table lose them |

## Files introduced or changed

**M1:** `apps/web/src/lib/serverConfig.ts` (+test, more variables), `apps/web/src/app/api/health/route.ts` (+test), `apps/web/src/middleware.ts` (`/api/health`), `apps/web/src/instrumentation.ts` (Sentry `onRequestError`), `apps/web/src/lib/sentryScrub.ts` (+test), `apps/web/vercel.json`, `scripts/smoke.mjs` (+ a test that runs it against a local production server), `scripts/envCheck.mjs` (compares the variable _names_ from `vercel env ls` with the manifest; never reads a value), `apps/web/src/lib/envManifest.test.ts`, `packages/database/prisma/migrationSafety.test.ts`, `.env.example`, `docs/SETUP.md` (env matrix), `apps/web/src/inngest/functions.ts` (idle scheduler steps), a test that no code writes `User.role`.

**M2:** `packages/database/prisma/schema.prisma` + migration (`BetaAccess`), `packages/core/src/auth/canSignIn.ts` (+tests), `apps/web/src/auth.ts` (callback, `pages.error`), `apps/web/src/lib/serverConfig.ts` (`BETA_ALLOWLIST_ENFORCED`), `apps/web/src/lib/signInCopy.ts`, `/sign-in` page (one line), `packages/database/src/betaAllow.ts` (script), root `package.json` (`beta:allow`), journeys G1 to G3.

**M3:** mostly outside the repo (OWNER-STEPS); in the repo: `packages/database/prisma/roles.sql` (a reviewed script the owner runs per project; creates the three roles and default privileges, no passwords inside), `scripts/roleCheck.mjs` (tries a forbidden write as each role), `docs/SETUP.md` (staging setup, "Adding a tester", ops queries), `docs/ACCOUNTS.md` filled in as found.

**M4:** `packages/core/src/account/deleteAccount.ts` (+ `deleteAccount.test.ts`, integration), `apps/web/src/app/api/v1/account/route.ts`, `apps/web/src/app/(authenticated)/settings/account/page.tsx` and its control, `packages/shared/src/apiError.ts` (`host_of_active_brunch`, `confirm_mismatch`), `apps/web/src/lib/errorCopy.ts`, `lib/accountCopy.ts`, `packages/database/src/anonymizeUser.ts` (script), `apps/web/src/auth.ts` (session re-reads the user), journeys X1 to X4.

**M5:** `apps/web/src/app/terms/page.tsx`, `apps/web/src/app/privacy/page.tsx`, `lib/legalCopy.ts` (+ voice test), `middleware.ts` (public routes), the sign-in and invite pages (the line), journeys Q1, Q2.

**M6:** `.github/workflows/promote.yml`, `docs/SETUP.md` runbooks, `apps/web/vercel.json` (if the staged setting can be stated there), `scripts/syncInngest.mjs` (explicit sync against the production domain).

## Design details

### Boot check (M1)

`resolveServerConfig` keeps its shape: pure, takes the environment, fails fast only when `VERCEL_ENV=production`, names every missing variable at once. Added: `AUTH_SECRET`, `DATABASE_URL`, `GOOGLE_PLACES_API_KEY`, `SENTRY_DSN`; `BETA_ALLOWLIST_ENFORCED` validated (M2). The default for a missing value is never silent in a deployment.

### Health route (M1)

Public `GET`, `SELECT 1` through the existing `db`, a one-second timeout. No version, no host name, no table names. A failure answers `apiError({ code: 'unavailable', status: 503 })`. It changes nothing so it does not spend the write budget; because it touches the database for a signed-out caller, M1 decides with `/limited-surface` between `peek`-only address limiting and a tiny fixed answer for repeated hits, and records it (the uptime monitor calls it every five minutes, about 9,000 calls a month).

### Sentry (M1)

Server side only (`@sentry/nextjs` server config via `instrumentation.ts`; no client SDK, so no CSP change and no `sentry.client` file). `sendDefaultPii: false`; a `beforeSend` removes the request URL's query string and path segments after `/invite/` and `/api/v1/invites/token/`, request bodies, cookies and the `authorization` header; breadcrumbs from the console are limited. The test feeds an event shaped like a real failure on an invite route and asserts none of the token, a query value or a body field survives. A release tag carries `VERCEL_GIT_COMMIT_SHA` so an event names the build.

### Vercel build (M1, proved at M3)

Root directory `apps/web` with "include source files outside the root directory" on; install `pnpm install` from the repository root; build command runs `pnpm db:generate` then the app build (written so it works from `apps/web`); Corepack on; Node 22. The first real build settles the exact command, and `vercel.json` plus the OWNER-STEPS record what ended up in the dashboard. `next build` imports `auth.ts`, so the Google variables must exist at build time in both projects.

### Beta gate (M2)

`canSignIn({ email, enforced, db })` in `packages/core/src/auth/`, `Result<void, { code: 'not_invited' }>`. Not enforced returns Ok without a query. Enforced does one indexed lookup on the normalized address. The `signIn` callback keeps its email check, then calls it; on `not_invited` it returns `false`. `pages.error` is `/sign-in` so Auth.js lands there with `?error=AccessDenied`; the page words known codes from `signInCopy.ts` and a default for the rest. `BetaAccess` is its own table, not a flag on `User`, so a friend can be added before they exist. The operator script reads `DIRECT_URL`-style credentials from the environment of the shell it is run in, prints the host it will touch and waits for a typed confirmation before `--apply`.

### Database roles (M3)

`roles.sql` creates `brunchsters_app` (usage on the schema; select, insert, update, delete on all tables; usage on sequences; execute where needed), `brunchsters_migrate` (owns the schema objects; used for `DIRECT_URL`), and `brunchsters_ops_ro` (select only). `ALTER DEFAULT PRIVILEGES FOR ROLE brunchsters_migrate` grants the app and ops roles what later migrations create. Passwords are set by the owner in the dashboard and stored in the password manager; the file has none. `scripts/roleCheck.mjs <url> <role>` attempts a create, an insert and a drop as the given role and reports what was refused, so a role that is too wide fails the checklist. Supabase's own pooler user naming (`role.projectref`) goes in the connection strings.

### Staged production and promote (M6)

Production project: Production branch `main`, "Auto-assign Custom Production Domains" off. The workflow: (1) wait for the production project's staged deployment of the chosen commit; (2) `prisma migrate deploy` then `db:seed` using the migration role through the session pooler (an IPv4 runner cannot use the direct connection); (3) on failure stop, with the previous deployment still serving; (4) `vercel promote <deployment>` with a Vercel token held as a GitHub environment secret; (5) sync Inngest against `https://app.brunchsters.com/api/inngest`; (6) run the smoke script against the domain. The release job in CI (tag and release notes) is untouched. Rollback is Instant Rollback in Vercel or `vercel rollback`; because migrations are expand-then-contract, the old code runs on the new schema.

### Account deletion (M4)

`deleteAccount({ userId, confirmEmail }, { db })` runs in one transaction: (a) read the user (the guard is "this is the caller"; there is no id the caller names); (b) `hostedActiveBrunches` (brunches with `hostId = userId`, status active/draft/confirmed and not past) non-empty means `host_of_active_brunch` with their ids, titles included for the caller's own brunches only; (c) compare `confirmEmail` normalized to the session's address (`confirm_mismatch`); (d) update the `User` row (name, a unique placeholder email `deleted+<userId>@deleted.invalid` that passes the lowercase CHECK, `avatarUrl` null, `deletedAt`, `deletedBy`); (e) delete `UserAuthProvider`, `Notification`, `UserNotificationPreference`, favorites, dish and ingredient preferences, friendship and friend-group rows, feature flags; (f) replace the address on `BrunchInvite.invitedEmail` and `BrunchInviteSuggestion.suggestedEmail` with a per-row placeholder where it equals the person's address (the unique `(brunchId, email)` keeps holding); (g) leave attendee, ballot and proposal rows. **M4 starts with a spike over the foreign-key map** (the 30 relations on `User`, `Message` bodies and anything not named above) and the spec's list is corrected to what it finds. Session re-read: the Auth.js `session` callback (Node runtime) looks up the user by id and, when the soft-delete filter returns none, ends the session; the middleware stays a cheap token check, and the first server read after deletion signs the person out. Where exactly the read goes (callback or a helper `requireUser`) is decided in the spike so no page can skip it.

### Terms and privacy pages (M5)

Two Server Components with static copy from `lib/legalCopy.ts` (a `voiceCopy`-style test fails the corporate words and a processor named in the privacy copy that is not in `docs/ACCOUNTS.md`). Public routes in the middleware, no store, no mutations. The draft text is written by Claude and reviewed by the owner at M5; it states it is a private-beta text that has not been reviewed by a lawyer (a BACKLOG entry holds the real review).

## Decisions already made (so they are not reopened)

Hosting stays Vercel and Supabase; two environments, separate projects, staging first; DNS-only app domains; the gate is in the app and is a switch; production is staged and promoted by a reviewed workflow; Supabase Pro on production only, staging in a separate free organization; no DIY backups; Sentry on the server only; no Dynatrace; previews off; roles split three ways; no admin console; the three features (gate, account data, legal pages) stay in this spec in the order M2, M4, M5; terms text drafted by Claude and reviewed by the owner; no signed-in smoke in CI.

## Risks and mitigations

| Risk                                                                          | Mitigation                                                                                                                                                                         |
| ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The Inngest free quota (50,000) runs out and the queue stops, so email stops  | Measure at M3; cut the idle scheduler to two steps in M1; alert on quota; the decision to pay is the owner's and is written down                                                   |
| Auth.js does not land on `/sign-in?error=AccessDenied` with `pages.error` set | Checked on a real sign-in at M3; fall back to a custom error route that redirects                                                                                                  |
| The Vercel build fails on pnpm 11, `db:generate` or the monorepo root         | M1 prepares, M3's first build settles it; the OWNER-STEPS record the final settings                                                                                                |
| A migration locks or fails halfway on production                              | Staging runs the same commit first; the workflow stops before promoting; the runbook covers `migrate resolve`                                                                      |
| A leaked secret in a public repository                                        | Push protection on (owner step), no values in docs, `envManifest` keeps `.env.example` empty-valued, a rotation table                                                              |
| Supabase compute charge for a second paid project                             | Two organizations; verify the price at project creation, before buying                                                                                                             |
| Account deletion misses a table that holds the person's address or name       | M4's foreign-key spike, a test that lists every column named `email` or `name` reachable from `User` and fails for one the service does not handle                                 |
| A deleted person's session keeps working                                      | The session re-reads the user; journey X2 proves it fails with the re-read removed                                                                                                 |
| The scheduler or a cron is silently not registered                            | The smoke and the M3 checklist confirm each function and a firing; the uptime monitor is also a heartbeat for the app, not the queue, so Inngest's failed-run alert is the queue's |
| Friends cannot sign in because they are not on the list                       | The friends' note says "send me your Google address first"; `OWNER-STEPS` "Adding a tester" is the order (add, then invite)                                                        |

## Test strategy

Unit tests for the boot check, `canSignIn`, the Sentry scrubber, `deleteAccount`'s pure rules; integration tests on real Postgres for `canSignIn`, `deleteAccount` (every table in the foreign-key spike), the invite-looks-the-same rule and the role grants (the script); route tests for `/api/health` and `DELETE /api/v1/account`; guard tests (`envManifest`, `migrationSafety`, no writer of `User.role`, the privacy processors list); journeys G, X and Q. **Proving a test can fail** is part of each milestone's close: remove the scrubber's token rule and the Sentry test fails; make `canSignIn` return Ok when enforced and G-level integration tests fail; drop the session re-read and X2 fails; add `DROP COLUMN` to a new migration and `migrationSafety` fails; add `process.env.NEW_THING` and `envManifest` fails. Infrastructure milestones (M0, M3, M6, M7) are proved by the smoke script and the owner's checklist, run against the real URL; their "tests" are those two, stated per milestone in `tasks.md`.
