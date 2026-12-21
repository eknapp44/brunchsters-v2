# Spec 0016 — Deployment: the app in the cloud as a private beta

**Status:** Drafted 2026-12-05 (grilled, spiked; no code yet)  
**Branch:** `feat/0016-deployment`  
**PLANNING.md ref:** §16 roadmap table ("Deployment (last)"), §12 (seed data required on deploy); `docs/BACKLOG.md` "Pre-launch checklist", "Security and session follow-ups", "Feedback-surfaces deferrals" (time to first content), "Product candidates"  
**ADRs:** [0018 — Deployment environments and release flow](../../docs/adrs/0018-deployment-environments-and-release-flow.md), [0019 — Beta allowlist sign-in gate](../../docs/adrs/0019-beta-allowlist-sign-in-gate.md); builds on [0002](../../docs/adrs/0002-hosting-vercel-supabase.md) (hosting), [0009](../../docs/adrs/0009-inngest-event-bus-and-email-delivery.md) (queue and email), [0013](../../docs/adrs/0013-rate-limits-in-postgres.md) (limits), [0014](../../docs/adrs/0014-content-security-policy-with-nonce.md) (CSP), [0015](../../docs/adrs/0015-brunch-lifecycle.md) and [0017](../../docs/adrs/0017-notifications.md)  
**Builds on:** specs 0008, 0012, 0013, 0015; owner deliverables in this folder: [`OWNER-STEPS.md`](./OWNER-STEPS.md) (everything you do, in order), [`MANUAL-TESTING.md`](./MANUAL-TESTING.md), [`docs/ACCOUNTS.md`](../../docs/ACCOUNTS.md)

---

## What

Put the app on the internet for a handful of named friends, safely, cheaply, and in a shape that does not have to be rebuilt if the beta goes well. Most of this is accounts, settings and a pipeline; the code is small and mostly about not leaving the door open.

- **Two environments**, `staging` (`staging.brunchsters.com`) and `production` (`app.brunchsters.com`), each its own Vercel and Supabase project. Staging first: friends use it while the rest is built. Production is set up last and stays empty until the beta opens.
- **A private beta gate in the app** (a sign-in allowlist with an off switch, ADR 0019), because Google's own "Testing" list does not gate this app.
- **A release flow**: a merge deploys staging; production builds are staged and a manual, reviewed workflow migrates the production database and promotes (ADR 0018).
- **Observability that survives an hour**: Sentry on the server, a health route and uptime ping, Inngest and budget alerts (Vercel Hobby keeps logs for one hour).
- **Account data**: a signed-in person can delete their account (anonymize in place), and public terms and privacy pages say plainly what is kept. These are the only visible changes.
- **A checklist of accounts to create or upgrade** (milestone M0) and a step-by-step list of what the owner does (`OWNER-STEPS.md`).

### Grounded in the current code and docs (verified 2026-11-01 to 2026-12-05)

- **Nothing deploys today.** CI runs checks and the Release job only tags (`.github/workflows/ci.yml`). `infrastructure/` does not exist. `docs/SETUP.md` describes local development and the five production variables.
- **The boot check covers five variables** (`AUTH_URL`, `RESEND_API_KEY`, `EMAIL_FROM`, `INNGEST_EVENT_KEY`, `INNGEST_SIGNING_KEY`) and only when `VERCEL_ENV=production`. The app reads about fourteen variables in code; `AUTH_SECRET` (Auth.js reads it) and `DATABASE_URL` are not checked, `GOOGLE_PLACES_API_KEY` throws on first use. `NEXT_PUBLIC_SUPABASE_*`, `SUPABASE_SERVICE_ROLE_KEY`, `TOKEN_ENCRYPTION_KEY` and `APPLE_*` are read nowhere.
- **The build is not deployable as is.** `turbo build` does not run `prisma generate` (CI runs `pnpm db:generate` first); pnpm 11's `allowBuilds` needs Corepack on Vercel.
- **Middleware lets through** `/`, `/sign-in`, `/api/inngest`, `/invite/*`, `/api/auth/*` and the invite-token API; `/api/health`, `/terms` and `/privacy` need adding.
- **Sign-in lets any Google account in** (`auth.ts` checks only that an email exists; `signInWithProvider` creates the user). Google's Testing list does not change that for basic scopes.
- **The session callback never re-reads the user** (a deleted person's cookie would still work for the JWT's life, 30 days by default), `signInWithProvider` looks a person up by email with the soft-delete filter but `User.email` is unique across soft-deleted rows, and no relation has an `onDelete` rule (all restrict), so a hard delete is impossible and account deletion has to anonymize in place and scrub the address.
- **Inngest handlers trust ids only** (events carry an id and the handler re-reads the database), so a forged event can at worst re-send an existing invite.
- **The repository is public.**

### Principles

- **Nothing the app does for people changes.** The 404/403 order, `enforceWriteLimit`, the coded errors and the notification rules stay as they are. Anything new that changes data follows them.
- **No test-only seam in production code.** Deployed checks are an unauthenticated scripted smoke plus the owner's checklist; there is no bypass sign-in.
- **Free until it must not be.** No hosting is paid for before production exists (the only spend until then is the password manager, about $3 to $4 a month); after that about $25 a month (Supabase Pro). Every other upgrade waits for a reason.
- **Every manual setting is written down** (`ACCOUNTS.md`, `OWNER-STEPS.md`) with who did it and what to record; no secret is ever in the repository, which is public.

---

## User flows

1. **The owner stands up staging** (M0, M1, M3): creates the accounts, configures the projects and variables, deploys, runs the smoke script and the checklist.
2. **The owner adds a friend** (M2, M3): `pnpm beta:allow friend@gmail.com` against staging, then invites them to a brunch from the app.
3. **A friend signs in on staging**: Google sign-in; if their address is on the list they land on the dashboard; if not, `/sign-in` says the beta is invite-only.
4. **A merge happens**: staging updates by itself; a staged production build appears but production does not change.
5. **The owner releases** (M6): runs the promote workflow, approves it; it migrates and seeds production, promotes the staged build, syncs Inngest, runs the smoke script.
6. **Something is wrong**: an alert reaches `admin@`; the owner follows the runbook (rollback, rotate, restore, queue paused, database paused).
7. **A person deletes their account** (M4): `/settings/account`, types their email, confirms; blocked while they host an active brunch (told which); then anonymized and signed out.
8. **A person reads the terms** (M5): `/terms` and `/privacy`, linked from sign-in, the invite page and settings, readable signed out.

---

## Acceptance Criteria

### Accounts and setup (M0, M3, M6; owner-run, ticked in `OWNER-STEPS.md`)

- [ ] Every account in `docs/ACCOUNTS.md` marked "now" exists, with two-factor on and recovery codes stored offline
- [ ] The admin aliases (`admin@`, `support@`) forward to the owner; the registrar and Cloudflare keep the Gmail as the recovery address
- [ ] Staging: Vercel project, Supabase project (separate free organization), Inngest environment, Sentry project, uptime monitor, Resend `mail-staging` domain verified, Google OAuth client, DNS record; every variable set from the env matrix
- [ ] Production (M6): Supabase organization on Pro, the same set, created only when M6 begins

### Foundations (M1)

- [ ] The boot check also requires `AUTH_SECRET`, `DATABASE_URL`, `GOOGLE_PLACES_API_KEY` and `SENTRY_DSN` in a deployment, and validates `BETA_ALLOWLIST_ENFORCED` (M2); a unit test per variable
- [ ] `GET /api/health` (public): `SELECT 1`, 200 `{ "ok": true }`, coded 503 `unavailable` on failure; reveals nothing; left out of the middleware altogether (so it sets no cookie); limit decision recorded (see plan)
- [ ] Sentry (server side only) with scrubbing; a test proves an invite token, a query string and a request body never reach the payload
- [ ] `envManifest.test.ts` (code ↔ `.env.example` ↔ `docs/SETUP.md` table) and `migrationSafety.test.ts` (grandfathered by name before 2026-10-27); unused variables removed from `.env.example`
- [ ] The build works on Vercel's settings: Corepack, Node 22, `pnpm db:generate` first, root directory; `apps/web/vercel.json` holds what can live in the repo
- [ ] Inngest is wired by hand with a sync script and a staging sync workflow (ADR 0018); `DIRECT_URL` is never a Vercel variable; HSTS and `upgrade-insecure-requests` are on in a deployment only
- [ ] `scripts/smoke.mjs <baseUrl>`: sign-in page 200; security headers and a nonce'd CSP present; HSTS present on the custom domain; `/api/health` 200; unsigned `/api/inngest` refused; a signed-out API call answers the coded 401; rotating fake `x-forwarded-for` values still trip the invite-token limit; exit code non-zero on any failure
- [ ] A test that nothing in the app writes `User.role`
- [ ] The idle `run-scheduler` run uses fewer steps (target: two), measured before and after

### Beta gate (M2)

- [ ] `BetaAccess` table and migration; `canSignIn` in `packages/core` (Result, normalized address, one reason code for refusal); the `signIn` callback uses it
- [ ] `BETA_ALLOWLIST_ENFORCED` per ADR 0019: unset = enforced in a production deployment, off elsewhere; `false` opens it; any other value in a deployment refuses to start
- [ ] `pnpm beta:allow <email>` with `--remove` and `--list`, dry run by default, names the database and refuses without confirmation
- [ ] `/sign-in?error=AccessDenied` shows the invite-only line; other errors keep their wording; `pages.error` points at `/sign-in`
- [ ] An invite to an address not on the list looks exactly like any other invite for the host (integration test)

### Staging up (M3)

- [ ] Three database roles per project (runtime, migration, `ops_ro`) with default privileges; the app connects as the runtime role and cannot create or drop; `ops_ro` cannot write (checked by a short script that tries)
- [ ] Data API off, SSL required, region US East in both projects' notes
- [ ] The smoke script passes against staging; the manual checklist's staging section passes; Inngest shows `run-scheduler`, `prune-notifications`, `prune-rate-limits` registered and each cron fires once
- [ ] A deliberate failure produces a Sentry event, an Inngest alert and an uptime alert in `admin@`'s inbox
- [ ] Measured: Inngest executions per day (per account or per environment settled), time to first content on a real phone

### Account deletion (M4)

- [ ] ADR 0020 written after the foreign-key spike and before code; the spike also decides where the deleted-user check lives given which runtime the middleware uses
- [ ] `deleteAccount` in `packages/core/src/account/` (Result, `input`/`ctx`): refuses while the person hosts an active brunch (`host_of_active_brunch`, names which); otherwise anonymizes in place: name "Former member", email replaced by a unique valid placeholder, avatar cleared, `deletedAt`/`deletedBy` set, sign-in provider rows, notifications, preferences, favorites and friends rows removed, the person's address on invites and suggestions replaced, attendee and vote rows kept
- [ ] `DELETE /api/v1/account`: session check first, `enforceWriteLimit`, the typed email compared to the session's on the server (`confirm_mismatch`), coded errors, wording in `errorCopy.ts`
- [ ] A person whose account is deleted is signed out on their next request (the session re-reads the user); a fresh sign-in with the same Google account makes a new, empty account
- [ ] `pnpm db:anonymize-user <email>` uses the same service, dry run by default, prints blockers
- [ ] The deletion creates no email and no notification row (checked)
- [ ] `/settings/account` (linked from the bottom of `/settings/notifications`, the only settings page today) with a `ConfirmDialog` that makes the person type their email

### Terms and privacy (M5)

- [ ] `/terms` and `/privacy` are public, plain pages in the app's voice from a tested `lib/legalCopy.ts`; privacy names the services that hold data (Vercel, Supabase, Resend, Inngest, Sentry, Google), says data is hosted in the United States, says backups expire and a deleted person remains in them until they do, and says the operator can read data for support or a bug
- [ ] A line with both links under the Google button on `/sign-in` and on the invite page; links on `/settings/account`
- [ ] CSP clean on both pages (journey S3 extended); axe, layout and keyboard checks cover them

### Pipeline and production (M6)

- [ ] The production Vercel project stages each merge; `.github/workflows/promote.yml` (`workflow_dispatch`, `production` environment, `main` only) applies migrations through the session pooler, runs `db:seed`, promotes the staged deployment, syncs Inngest against `app.brunchsters.com`, runs the smoke script, and fails loudly without promoting if a migration fails
- [ ] `INNGEST_SERVE_ORIGIN` is the production domain; the integration's behavior on a staged deployment is recorded (whether auto-sync can be turned off)
- [ ] Production Supabase organization on Pro, backups visible in the dashboard, one restore drill done into a local Docker Postgres from a manual dump and written down
- [ ] A rollback drill (Instant Rollback) and a rotation drill (staging `AUTH_SECRET`) done and written into `docs/SETUP.md` runbooks
- [ ] CI (the existing workflow) is unchanged for pull requests; the audit gate still runs

### Beta readiness (M7)

- [ ] The beta exit criteria are written down and met (see below); a real-phone pass, a screen-reader pass and a real-mail-client pass done by the owner
- [ ] The friends' note and the support route (`support@`) are in place; the first named friends are on the list in production

### Docs

- [ ] `docs/SETUP.md`: environments, the env matrix, the rotation table, runbooks (rollback, rotate, restore, queue paused, database paused, site down, ops queries), "Adding a tester"
- [ ] `docs/ACCOUNTS.md`, ADR 0018 and 0019 with README rows, ADR 0002's pointer, PLANNING §16 row, BACKLOG entries, the pre-launch checklist ticked in place
- [ ] `SUMMARY.md`, `MANUAL-TESTING.md`, `screenshots.json` and its images (M4 and M5 screens only)

---

## E2E Journeys

Most of this spec cannot be a Playwright journey: it is infrastructure, and a journey against a deployed site would need a bypass sign-in the project forbids. What the suite can prove, it does; the rest is the smoke script and `MANUAL-TESTING.md`.

| ID  | People                     | What is asserted                                                                                                                                                                                                        |
| --- | -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| G1  | signed-out visitor         | `/sign-in?error=AccessDenied` shows the invite-only line and the Google button; another error code keeps the generic line                                                                                               |
| G2  | host, invitee not on list  | a host invites an address that is not on the list and sees the same row and toast as for any other address (no difference observable)                                                                                   |
| G3  | signed-out visitor         | `GET /api/health` answers 200 with no session and no cookie set; a signed-out call to a real API route still answers the coded 401                                                                                      |
| X1  | host with an active brunch | `/settings/account`: typing the email and confirming is refused with the list of brunches that stand in the way; after calling one off and handing the other on, deletion succeeds and the person lands on sign-in      |
| X2  | deleted person, attendee   | after deleting, the former member's old cookie lands on sign-in; the other attendee still sees "Former member" in the roster and the vote counts unchanged                                                              |
| X3  | person                     | the dialog needs the typed email (wrong text keeps **Delete** from doing anything, right text enables it, Esc and **Nope, keep it** leave the account alone); a failed request keeps the text and shows the inline line |
| X4  | two people                 | a deleted account's address on a pending invite and on a suggestion is replaced; the other person's invite list shows a former member, never the address                                                                |
| Q1  | signed-out visitor         | `/terms` and `/privacy` load signed out with no console CSP violation (extends S3); the links on sign-in and the invite page reach them                                                                                 |
| Q2  | person                     | axe (light and dark), layout (no sideways scroll on phone) and keyboard order for `/terms`, `/privacy`, `/settings/account` and the dialog                                                                              |

Existing journeys that change: `session-integrity` and `auth` (a deleted user's session ends), `accessibility` and `responsive-layout` (new screens), `content-security-policy` S3 (new public pages), `api-authorization` (a case for `DELETE /api/v1/account`: the caller's own account only, no id in the request, so there is nothing to tell real from made-up). **Not journeys:** `canSignIn` and the callback (integration and unit tests on real Postgres: minted cookies skip `signIn`), `envManifest`, `migrationSafety`, the Sentry scrubbing test, the role grants script.

### Accessible names this spec changes

None renamed. New: the heading "Delete your account", the dialog's confirm field (labelled with the person's email prompt) and its buttons, the two links under the Google button on `/sign-in` (their own link names, so existing "Continue with Google" lookups are untouched; checked by a grep at M2 and M5). The invite page gets the same line. A `getByRole` that counts links on `/sign-in` or the invite page needs a look at M5 (`docs/accessible-names.md` gets the entries).

### Phone

`/settings/account`, `/terms` and `/privacy` are one narrow column of text with a single action; nothing is dropped from them and nothing is sticky. The sign-in line is two short links on one line that may wrap. `/settings/account` needs a phone board; the legal pages are text and are checked in the layout journey.

---

## What This Spec Does Not Cover

Each has one entry in `docs/BACKLOG.md` (the Deployment deferrals bullet):

- **Client-side Sentry** (CSP change), **bounce and complaint webhooks**, **Apple sign-in**, **next-intl** (ADR 0005), **a landing page** on the apex, **an admin console** (`User.role` stays dormant; the operator uses SQL as `ops_ro`), **the Places type and hours filter**, **a grace period** before account deletion, **ending a session when a person is removed from the allowlist**, **the sign-out race and session lifetime** (BACKLOG security item 8), **real legal review** of the terms and privacy text, **Terraform or another IaC**, **moving to AWS**, and **a paid Vercel, Resend or Sentry plan**.
- **A signed-in smoke test in CI.** It would put `AUTH_SECRET` into CI and write test rows to staging; the checklist covers sign-in by hand.
- **A photo, avatar or profile feature.** Avatars stay initials.

## Open Questions

1. **A removed address and its live session.** Removing someone from the list stops their next sign-in, not a session already issued (up to 30 days). Acceptable for friends; revisit with the session-lifetime item.
2. **Google consent screen status.** Leave it as "Testing" for the beta, or publish ("In production") once `/privacy` exists? Basic scopes need no verification as far as the docs say; confirm what the consent and refusal screens show at M3, decide by M7.
3. **Does Inngest's quota count per account or per environment, and what happens at the cap?** Measured at M3; if tight, the scheduler's step count is the first lever. If Inngest's free tier is not enough, the answer is a decision (pay, or move the cron), not a default.
4. **Does a plain `PUT /api/inngest` from a workflow register the app on Inngest Cloud without a secret?** Verified at M3; if not, the sync step gets a small secret and the OWNER-STEPS say so.
5. **Is a card needed for any free tier** (Google billing account yes; Sentry, uptime monitor, Inngest to see at signup)? Recorded in `ACCOUNTS.md` as found.
6. **Beta exit criteria** (what must be true before production opens to more than the named friends). Proposed in M7; the owner signs it.
7. **Does Hobby allow staged production deployments** (auto-assign off)? Confirmed in M3, before M6 depends on it.
8. **Does the Supabase compute add-on for a second project apply in the free organization?** Verified at project creation (M3), before anything is bought.
