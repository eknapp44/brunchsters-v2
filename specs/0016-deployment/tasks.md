# Tasks 0016 — Deployment

Eight milestones: **M0 is a pre-milestone that is only accounts** (you, with no code), then seven that each end green and in a commit. Branch `feat/0016-deployment`, cut from `main`. Close each coded milestone with `/milestone-done`, then **stop for the owner's review** before the next. Every coded milestone runs `pnpm typecheck && pnpm lint && pnpm test`, and `CI=true pnpm build && CI=true pnpm test:e2e` whenever it touches anything a person sees or does (stop your own `pnpm dev` first; `pnpm gate` runs the whole close-out). Use `/ui-screen` for M2 (the sign-in line), M4 and M5, and `/limited-surface` at M1 (the health route) and M4 (the account route). Re-verify each milestone's "journeys that change" list with a grep at its start; the grep wins over the list.

**What "tests" means here.** M0, M3, M6 and M7 are infrastructure: their tests are the smoke script (`scripts/smoke.mjs <url>`) and the owner's checklist (`MANUAL-TESTING.md`, `OWNER-STEPS.md`), run against the real URL, with the result written in the milestone's testing note. M1, M2, M4 and M5 are code and have unit, integration and journey tests, each proved able to fail. Never a test-only production seam.

**Order.** M0 accounts, then M1 foundations (so a first deploy can pass the checks), M2 the gate (nothing is reachable by friends until it exists), M3 staging up (friends start), M4 account deletion, M5 terms and privacy, M6 pipeline and production, M7 readiness. Friends may use staging from the end of M3 (disposable data, a note from you); **nobody outside that named group, and nobody on production, before M4 and M5 are done** (see `OWNER-STEPS.md`).

Process: the folder also has `SUMMARY.md` (written at the end), `MANUAL-TESTING.md`, `OWNER-STEPS.md` and `screenshots.json` (kept true by each milestone; finished in the pre-merge review). **At the pre-merge review ask whether the manual list was run and drop what was not** (`docs/BACKLOG.md`, "Long-tail questions"). Testing notes stay short: what and how, fixed on the way, deferred, run.

---

## M0 — Accounts and prerequisites (you; no code)

The full, ordered, step-by-step version with links and what to record is `OWNER-STEPS.md` Part 1; the register is `docs/ACCOUNTS.md`.

- [x] Commit this spec folder, ADRs 0018 and 0019 (with the README index rows), `docs/ACCOUNTS.md`, the PLANNING and BACKLOG edits and the ADR 0002 pointer as one docs-only commit, before any code
- [x] **Step 0 (today; the only paid item):** 1Password (a new account; see `OWNER-STEPS.md`); two-factor and a passkey on GitHub, Google and Cloudflare; recovery codes printed or stored offline; the Gmail kept as recovery on the registrar and Cloudflare
- [x] Cloudflare: Email Routing on, `admin@` and `support@` forwarding to you; send a test to each; DNSSEC on; the domain's lock and auto-renew checked, expiry date in your calendar
- [x] **Check at Inngest signup that the free plan allows a named `staging` environment.** If it does not, stop and tell Claude: ADR 0018 changes before any other account work
- [x] Create: **Vercel** (sign in with GitHub, Hobby), **Supabase** (a _free_ organization for staging), **Inngest**, **Sentry** (free), an **uptime monitor** (free), a **Google Cloud project** (billing account attached, because the Places key needs one), and add the **`mail-staging` domain** in your existing Resend account
- [x] Turn on GitHub secret scanning and push protection if not already on (free on a public repository; you apply it, nothing writes repo settings)
- [x] `npm i -g vercel` and `! vercel login` (read-only commands only, see `OWNER-STEPS.md`)
- [x] Fill in the "plan, login, 2FA, recovery, key location" columns of `docs/ACCOUNTS.md` (no secret values; it is a public file)
- [ ] **Not yet:** the production Supabase Pro organization, the production Vercel project and domain record (M6); `age` and R2 are not needed
- [x] Commit: `docs: record the accounts that exist (M0)` (only the register's non-secret facts)

**Journeys that change:** none. **Deployable:** n/a (nothing is deployed).

**Tests:** each account: you can sign in with the password manager and the second factor, and a recovery path exists. `admin@` and `support@` each deliver a test mail.

**Testing notes (M0, 2026-12-19):** _What was checked:_ `admin@` and `support@` each delivered a test mail (sent through Resend, received in the owner's inbox); the `mail-staging` domain shows Verified in Resend with records DNS-only; the Google Cloud project exists with billing attached (read-only `gcloud`; the budget alert was reported set up by the owner, not verified from the CLI); Inngest allows a custom environment named `staging` on the free plan; `vercel whoami` works. _Not verified from here:_ 2FA and passkeys, GitHub secret scanning, DNSSEC, registrar lock and auto-renew, the Inngest custom environment being saved without an upgrade prompt (owner reported it done), the Supabase and Sentry and uptime-monitor sign-ups (owner reported done). _Deferred:_ the test Gmail accounts (needed at M3). _Run:_ nothing to run; `vercel whoami`, `gcloud projects list`.

---

## M1 — Foundations: boot check, health route, Sentry, smoke script, guards

- [x] Boot check adds `AUTH_SECRET`, `DATABASE_URL`, `GOOGLE_PLACES_API_KEY`, `SENTRY_DSN` (unit test per variable); `.env.example` and the SETUP variable table lose the unused variables and gain the new ones
- [x] `GET /api/health` (+ route test, out of the middleware matcher, limit decision recorded via `/limited-surface`)
- [x] Sentry server side with scrubbing; the scrubbing test fails when a token rule is removed
- [x] `envManifest.test.ts`, `migrationSafety.test.ts` (grandfather list by migration name), and the test that nothing writes `User.role`
- [x] `scripts/smoke.mjs` (`--probe-limits` adds the spoofed-address check; staging only) with a test that runs it against a local production server and passes; deliberately break one header and see it fail
- [x] `envManifest` keeps a short commented allowance list for names only a library reads (plan, "Variables only libraries read")
- [x] `scripts/envCheck.mjs`: given the names `vercel env ls` prints (a pasted list or stdin), reports missing and extra names against the manifest; a unit test with a fixture
- [x] Idle `run-scheduler` run reduced toward two steps; the scheduler journey and the integration tests still pass; executions per idle run counted before and after
- [x] `apps/web/vercel.json` and a written build recipe (Corepack, Node 22, `db:generate`, root directory) tried with `vercel build` locally if the CLI is installed, else left to M3
- [x] **Prove the tests can fail:** remove a scrubber rule (token leaks, test fails); add `DROP COLUMN` in a scratch migration (`migrationSafety` fails); add a `process.env.NEW_VAR` read (`envManifest` fails); delete the health route's 503 branch (route test fails)
- [x] Commit: `feat: add the deployment foundations (M1)`

**Journeys that change:** `smoke` (the health route answers signed out, journey G3 lands in M2 with the gate). **Deployable:** yes (changes nothing a person sees).

**Testing notes:**

- **What and how:** unit tests for the boot check (one per variable), health route (200, coded 503, hang), scrubber, scheduler step count, and the guards (`envManifest`, `migrationSafety`, no writer of `User.role`, `smoke` and `envCheck` run as scripts against stand-ins); `smoke` journey extended with the health route; `pnpm gate` gained a `smoke` stage against the real production build. By hand: a real database failure reached a stand-in Sentry with no token, query value or cookie; the health route answered 503 with the database stopped; a deployment with a bad variable served nothing; the `vercel.json` build ran from a clean copy without `DIRECT_URL`. Mutations that failed their tests: token path rule, token collector, a new `process.env` read, the 503 branch, a missing boot variable, a scratch `DROP COLUMN`, and the health route put back in the middleware (the `smoke` journey fails on the cookies).
- **Corrections to the task list:** `@sentry/node`, not `@sentry/nextjs`; the idle scheduler run is one step (before: 3 steps, 4 executions; after: 1 step, 2; the execution counts follow from how Inngest counts and are measured against real Inngest at M3); no `vercel build` (it links a project and pulls values); a misconfigured server does not exit, it answers 500 to everything with the reason logged.
- **Fixed on the way:** the smoke script found Auth.js setting cookies on the health route; a mutation found the scrubber could erase ordinary text given a junk invite path; the audit gate was already failing on two older advisories (own `fix(deps):` commit).
- **Deferred:** Sentry delivery, the real Vercel build, HSTS and the deployed smoke run are M3. Node 22 has not run yet (this machine is on 24; CI runs on the pull request).

---

## M2 — The beta gate

- [x] Migration and seed for `BetaAccess`; generated and committed with the schema change
- [x] `canSignIn` in `packages/core` (pure branch plus the lookup); integration tests on real Postgres: enforced and listed, enforced and not listed, not enforced, mixed-case address, a removed address; the callback test with a fake
- [x] `BETA_ALLOWLIST_ENFORCED` in the boot check (unset means enforced in a deployment; `false` opens it; anything else refuses to start); `pages.error` to `/sign-in`; `signInCopy.ts` and the line on `/sign-in` (via `/ui-screen`: phone, voice, names)
- [x] `pnpm beta:allow` with `--remove`, `--list`, dry run by default, database named and confirmed (`--apply`)
- [x] Journeys G1, G2, G3; `api-authorization` and `session-integrity` re-run
- [x] **Prove the tests can fail:** make `canSignIn` always Ok when enforced (the integration test fails); drop the `pages.error` setting (G1 fails)
- [x] `docs/SETUP.md` "Adding a tester" and the ADR 0019 pointer in `docs/accessible-names.md` if any name changed
- [x] Commit: `feat: gate sign-in to an allowlist with an off switch (M2)`

**Journeys that change:** `auth` and `front-door` (the sign-in page has a new line; names unchanged, grep first), new G1 to G3. **Deployable:** yes (locally and in CI the gate is off by default).

**Testing notes:**

- **What and how:** `canSignIn` and the `beta:allow` script run as a person runs it (integration, real Postgres: listed, unlisted, not enforced, capitals, removed, dry run, bad input); the gate glue and the switch (unit); journeys G1 (starts at Auth.js's error address, so it proves `pages.error`), G2 (the e2e server now enforces the list) and G3 (the M1 health journey, plus the closed API); axe and layout on the refused page. Mutations that failed their tests: always allow, skip the verified check, another reader of the list, no `pages.error`, invites skipping unlisted addresses.
- **Corrections to the task list:** no seed rows (the repository is public and the seed runs on deploy); an unverified Google address is refused, and an unreadable list shows a generic line (neither was listed). The design review skills were not available; the copy was checked against `docs/voice-and-copy.md` and the screenshots.
- **Checked by the owner, locally (2026-12-21):** real Google sign-in with the gate on was refused while unlisted and reached the dashboard after `beta:allow`.
- **Deferred:** the same through the deployed gate is M3, where `MANUAL-TESTING.md` B covers it; an open session outlives a removal (spec, Open Question 1).

---

## M3 — Staging up (friends can start)

You do most of this; `OWNER-STEPS.md` Part 2 has every click. I run the checks and write what we learn into the docs.

- [ ] Supabase staging project (US East, free organization): Data API off, SSL required; run `roles.sql`; set the three role passwords; build the two connection strings; `scripts/roleCheck.mjs` shows `brunchsters_app` cannot create or drop and `brunchsters_ops_ro` cannot write; **note the compute price shown at creation before accepting anything**
- [ ] `prisma migrate deploy` then `db:seed` against staging through the session pooler from your machine; record that the IPv6-only direct connection indeed fails from there if it does
- [ ] **Open the staging project's Environments settings and confirm "Auto-assign Custom Production Domains" can be switched off on Hobby** (the release flow in M6 depends on it; if it cannot, tell Claude and ADR 0018 changes)
- [ ] Inngest is wired by hand (no Vercel integration): `scripts/syncInngest.mjs`, `.github/workflows/sync-staging.yml`; confirm a staging deploy re-registers the app; the smoke script lists the registered functions
- [ ] HSTS: `curl -I` the custom domain; if Vercel sends no `Strict-Transport-Security`, add it (and `upgrade-insecure-requests`) only when `VERCEL_ENV=production`, per ADR 0014; `DIRECT_URL` stays out of Vercel (placeholder only if a build needs one)
- [ ] Vercel staging project from the repo (Production Branch: `feat/0016-deployment` until the spec merges, then `main`), preview builds off for other branches, Corepack and Node settings, all variables from the env matrix, domain `staging.brunchsters.com` added and the Cloudflare record set DNS-only; the first deploy works (fix the build recipe in the repo if not)
- [ ] Inngest staging environment: keys set, `INNGEST_SERVE_ORIGIN` set, app synced; the three crons visible and firing once; **record whether the 50,000 quota is per account or environment, and the cap's behavior**
- [ ] Resend: `mail-staging` verified (SPF, DKIM, DMARC pass in "show original"); `EMAIL_FROM` labelled "Brunchsters Staging"
- [ ] Google: the staging OAuth client with its redirect URI; **confirm on a real sign-in** what an address that is not on the list sees (and that Auth.js lands on `/sign-in?error=AccessDenied`), and what the consent screen looks like
- [ ] `pnpm beta:allow` your own address; sign in; create a brunch, invite your second test address, accept, vote, confirm: the invite email arrives (Gmail and a non-Gmail inbox)
- [ ] Sentry staging project: a deliberate error shows up with no token or address in it; uptime monitor on `/api/health`; Inngest failed-run alert; **a deliberate failure for each reaches `admin@`**
- [ ] `scripts/smoke.mjs https://staging.brunchsters.com` passes, including the spoofed `x-forwarded-for` check and HSTS; CSP: journey S3's check by hand in DevTools, no console violation on any screen
- [ ] Measure: time to first content on a real phone (record numbers; decides whether loading skeletons come back); Inngest executions after a day
- [ ] Write what you found into `docs/SETUP.md` and `docs/ACCOUNTS.md`; correct the spec's Open Questions
- [ ] Commit: `docs: stand up staging and record what it taught us (M3)` (plus any build-recipe fixes as their own `fix:` commits)

**Journeys that change:** none. **Deployable:** this is the deployment.

**Tests:** `scripts/smoke.mjs` against staging, `roleCheck`, the MANUAL-TESTING staging sections A, B and C, the alert drills.

**Testing notes:** _(fill on completion)_

---

## M4 — Account deletion

- [ ] **Spike first (read-only, written into `plan.md`):** which runtime `middleware.ts` runs on (it sets none, so Edge by default) and what that means for a deleted-user check on each request; the foreign-key map from `User` (every relation, `Message` bodies, anything holding an address or a name); decide where the session re-read goes so no page can skip it; correct the spec's list to what it finds
- [ ] **ADR 0020 (account deletion: anonymize in place, hard-deleted personal rows, the session re-read), written after the spike and before any code,** with its README row
- [ ] `deleteAccount` in `packages/core/src/account/` (Result, `input`/`ctx`, one transaction); unit tests for the rules and integration tests on real Postgres for every table in the spike; `host_of_active_brunch` and `confirm_mismatch` codes in `packages/shared/src/apiError.ts` and wording in `errorCopy.ts` (voice rules apply)
- [ ] `DELETE /api/v1/account`: session check, `enforceWriteLimit`, coded errors; route tests; `routeLimits.test.ts` and `apiErrors.test.ts` pass; a case in `api-authorization.spec.ts`
- [ ] The session re-reads the user and ends the session when the soft-delete filter finds none; a fresh sign-in with the same Google account makes a new account (integration test of `signInWithProvider`)
- [ ] `/settings/account` page and control through `/ui-screen`: `useMutation('deleteAccount')`, `ConfirmDialog` with a typed-email field (the typed text is `useState`, the request is the mutation), the failure inline in the dialog, phone and voice, names logged in `docs/accessible-names.md`; the link at the bottom of `/settings/notifications`
- [ ] `pnpm db:anonymize-user <email>`: dry run by default, prints blockers
- [ ] Check: the deletion sends no email and writes no notification row (a test; no `emailBudgets.test.ts` entry needed)
- [ ] Journeys X1 to X4, with `accessibility`, `responsive-layout`, `session-integrity`, `auth` updated; `screenshots.json` gets the account page and the dialog
- [ ] **Prove the tests can fail:** drop the session re-read (X2 fails); skip the address replacement on invites (X4 fails); remove the active-brunch check (X1 fails)
- [ ] Commit: `feat: let a person delete their account (M4)`

**Journeys that change:** `session-integrity`, `auth`, `accessibility`, `responsive-layout`, `api-authorization`; new X1 to X4. **Deployable:** yes.

**Testing notes:** _(fill on completion)_

---

## M5 — Terms and privacy

- [ ] `lib/legalCopy.ts` and the two pages (Claude drafts, you review the wording at this milestone); a test fails the corporate words and a processor in the privacy text that is not in `docs/ACCOUNTS.md`
- [ ] Public routes in the middleware; the line with both links under the Google button on `/sign-in` and on the invite page; links on `/settings/account`; names logged
- [ ] Journeys Q1, Q2; S3 extended to the new pages; `accessibility`, `responsive-layout` and `keyboard-and-motion` updated; `screenshots.json` gets `/terms` and the sign-in line; `pnpm --filter @brunchsters/web shots:spec 0016`
- [ ] **Prove the tests can fail:** remove a processor from the copy while it stays in the register (the test fails); add an inline style or script to a page (S3 fails)
- [ ] BACKLOG: the real legal-review entry is real (written in M0's docs commit); mark it "wanted before public launch"
- [ ] Commit: `feat: add public terms and privacy pages (M5)`

**Journeys that change:** `front-door`/`auth`/`invitations-invitee` (a link line is added; names unchanged, grep first), `content-security-policy`, `accessibility`, `responsive-layout`; new Q1 and Q2. **Deployable:** yes.

**Testing notes:** _(fill on completion)_

---

## M6 — Pipeline and production

You do the account parts (`OWNER-STEPS.md` Part 3); I write the workflow and the runbooks.

- [ ] Spec merged to `main`; the staging Vercel project's Production Branch switched to `main` (you)
- [ ] Production Supabase **organization on Pro** created, project in US East; roles, Data API off, SSL; `migrate deploy` and `db:seed` from your machine once through the session pooler to prove it; compute price checked before accepting
- [ ] Production Vercel project: auto-assign custom domains **off**, previews off, Corepack and Node, all variables (own `AUTH_SECRET`, OAuth client, Places key, Resend key, Inngest and Sentry projects, `INNGEST_SERVE_ORIGIN`); first merge produces a staged deployment that production traffic does not see
- [ ] `.github/workflows/promote.yml` (using `scripts/syncInngest.mjs` from M3); GitHub `production` environment with you as required reviewer and its secrets (steps for you to apply); a dry run on a harmless commit; a deliberately failing migration leaves production untouched
- [ ] DNS record for `app.brunchsters.com` (DNS-only); the first promote; the smoke script against it
- [ ] Inngest stays wired by hand (no integration): the promote workflow's sync registers the production app against the production domain, and the functions list matches staging's
- [ ] Drills, written into `docs/SETUP.md` runbooks: **rollback** (Instant Rollback to the previous deployment and forward again), **rotation** (staging `AUTH_SECRET`, everyone signed out, then back in), **restore** (a manual dump to a local Postgres 17 container, and the Supabase dashboard's backup list), **queue paused**, **database paused**, **site down**, **ops queries** as `ops_ro`
- [ ] Production's allowlist contains only you; nothing else is on it
- [ ] Commit: `feat: add the promote workflow and the runbooks (M6)`

**Journeys that change:** none. **Deployable:** this is production going live, for you alone.

**Tests:** the smoke script against production, the failing-migration drill, the rollback and rotation drills, MANUAL-TESTING sections D and E.

**Testing notes:** _(fill on completion)_

---

## M7 — Beta readiness

- [ ] Beta exit criteria written and signed (proposed: smoke green on both environments; two promotes and one rollback done; alerts proved; a real-phone, a screen-reader and a real-mail-client pass; time to first content recorded; the friends' note ready; `support@` answers; the pre-launch checklist in `docs/BACKLOG.md` ticked or each item deferred with a reason)
- [ ] Real passes by you: phone (iOS Safari and Android Chrome), a screen reader (NVDA with Chrome or Edge, and TalkBack or VoiceOver), and `/real-send-check` to a Gmail and a non-Gmail inbox, light and dark (MANUAL-TESTING F, G, H)
- [ ] The decisions the spikes left open are settled and written: consent screen status, the Inngest plan, whether skeletons come back
- [ ] The first named friends added to production's list (`beta:allow`), the friends' note sent
- [ ] `SUMMARY.md`; the pre-merge review (`/pre-merge-review`) with the docs-drift pass; `PLANNING.md` row and BACKLOG pre-launch checklist ticked in place
- [ ] Commit: `docs: close out the deployment spec (M7)`

**Journeys that change:** none. **Deployable:** already is.

**Testing notes:** _(fill on completion)_
