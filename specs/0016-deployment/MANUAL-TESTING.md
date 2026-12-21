# Manual testing, spec 0016 — Deployment

For your own sign-off, in your own time. The scripts and tests prove the code; this list is for what only a person can judge: that the **real sites** behave, that **alerts really arrive**, that a **real phone, screen reader and mail client** are fine, and that **drills** work. Each item is a few minutes. Tick it or write what you saw. `scripts/smoke.mjs <url>` runs first on every environment; if it fails, stop and tell Claude.

**Setup:** staging at `https://staging.brunchsters.com`, production at `https://app.brunchsters.com`. Two Google accounts you control (a host and a second person) and one address that is **not** on the allowlist. A phone. For anything with two people use a second browser profile. See `OWNER-STEPS.md` for how each environment was made.

## A. Staging basics and alerts (M3)

- [ ] **A1. It loads.** `staging.brunchsters.com` shows the sign-in page, padlock valid, no browser warning; the address stays on `staging.` after sign-in.
- [ ] **A2. Smoke.** `node scripts/smoke.mjs https://staging.brunchsters.com --probe-limits` ends with every check passing, including HSTS and the spoofed-address check.
- [ ] **A3. No console noise.** DevTools console open on the sign-in page, the dashboard, a brunch page and the manage page: no CSP violation and no red errors.
- [ ] **A4. Crons.** Inngest (staging) lists `run-scheduler`, `prune-notifications` and `prune-rate-limits`; within 15 minutes `run-scheduler` shows a run. Note the executions used per day: **\_\_** (per account or per environment? **\_\_**).
- [ ] **A5. Alerts arrive.** A deliberate Sentry error, a failing Inngest run and a stopped health check each send an email to `admin@` (and it reaches your inbox, not spam): Sentry ☐ Inngest ☐ uptime ☐. For the Sentry one: give staging a wrong `DATABASE_URL`, redeploy, open any `/invite/…` link, then put it back.
- [ ] **A6. Sentry is clean.** The deliberate Sentry event shows no invite token, no query string and no email address.
- [ ] **A7. Roles.** `scripts/roleCheck.mjs` reports the app role cannot create or drop, and `ops_ro` cannot write.
- [ ] **A8. Time to first content.** On a real phone on mobile data, open the dashboard signed in, three times: **\_\_** s, **\_\_** s, **\_\_** s (a cold one first). Write what you felt: does anything need a loading state?

## B. The gate and the friends (M2, M3)

- [ ] **B1. In.** An address you added with `beta:allow` signs in with Google and reaches the dashboard.
- [ ] **B2. Out.** (Afterwards, as `ops_ro`, no `User` row exists for the refused address.) An address not on the list is refused: it ends on `/sign-in` with the invite-only line, in the app's voice, nothing about a list or an owner; you can read it aloud without wincing.
- [ ] **B3. The host cannot tell.** As the host, invite the refused address and a listed address. The two rows and the toasts look identical.
- [ ] **B4. Add then invite.** Add a real friend, then invite them: the email arrives, the link lands them on sign-in, then on the invite. Reverse the order once with your second address and see the dead end the note warns about.
- [ ] **B5. Remove.** `beta:allow <address> --remove --apply`: that address cannot sign in again (an open session still works: expected, see Open Question 1).
- [ ] **B6. Off switch.** Set `BETA_ALLOWLIST_ENFORCED=false` on staging, redeploy: the refused address now signs in. Remove it again and redeploy.
- [ ] **B7. Wrong value.** Set `BETA_ALLOWLIST_ENFORCED=maybe` on staging: the deployment refuses to start and the log names the variable. Fix it.

## C. Email on staging (M3)

- [ ] **C1. Invite, confirmed, called off, back on** all arrive from the labelled staging sender; "show original" shows SPF, DKIM and DMARC passing.
- [ ] **C2. Gmail and a non-Gmail inbox** both receive them, not in spam.
- [ ] **C3. A refused address.** Invite an address Resend rejects: the host sees the "didn't go out" row; nothing else breaks.
- [ ] **C4. The queue.** Call a brunch off, wait out the five-minute hold, and the notice arrives once; bring it back inside the hold on another brunch and nothing arrives.

## D. Release, production and rollback (M6)

- [ ] **D1. A merge changes only staging.** After a merge, staging shows the new build and `app.brunchsters.com` is unchanged.
- [ ] **D2. Promote.** Run the workflow, approve it: it migrates, promotes, syncs Inngest and runs the smoke script green. The deployment you promoted is the staged one you looked at.
- [ ] **D3. A bad migration.** The deliberately failing migration drill stops before promoting; production still serves the old build.
- [ ] **D4. Rollback.** Instant Rollback to the previous deployment: the site answers the old build within a minute; roll forward again.
- [ ] **D5. Inngest on production.** Production's Inngest environment shows the three crons and a run; the integration did not sync a staged deployment (or you noted what it did): **\_\_**.
- [ ] **D6. Production is yours alone.** The production allowlist lists only you (`beta:allow --list` against production).

## E. Drills (M6)

- [ ] **E1. Rotate.** Change staging's `AUTH_SECRET`, redeploy: everyone is signed out and can sign in again.
- [ ] **E2. Restore.** Make a manual dump of staging with Docker (`postgres:17`), restore it into a local container, and see your brunches. Write the commands you used into `docs/SETUP.md`.
- [ ] **E3. Backups.** In the production Supabase dashboard the daily backups are listed.
- [ ] **E4. Queue paused / database paused / site down.** Read the runbook for each and confirm you could follow it half-asleep. Fix what is unclear.
- [ ] **E5. Ops queries.** As `ops_ro` run the runbook's counts (users, brunches, failed invites); a write is refused.

## F. A real phone (M7)

- [ ] **F1. iOS Safari and Android Chrome:** sign in, create a brunch, invite, accept, vote, confirm. Nothing scrolls sideways; every button is easy to hit with a thumb.
- [ ] **F2. Sign-in page** with the new line, `/settings/account`, `/terms` and `/privacy` on the phone: readable, one column, nothing cut off, in light and dark.

## G. A screen reader (M7)

- [ ] **G1. NVDA with Chrome or Edge, and TalkBack or VoiceOver on a phone:** the sign-in page (the refusal line is announced), the account page and its dialog (the typed-email field is named and the result is spoken), `/terms` and `/privacy` (headings navigate).

## H. A real mail client (M7)

- [ ] **H1. `/real-send-check`** to a Gmail and a non-Gmail inbox from staging and from production, light and dark, on a phone: subjects, the emoji, links and footers right.

## I. Account deletion (M4)

- [ ] **I1. Blocked.** As a host with an active brunch, press **Delete** on `/settings/account`: you are told which brunches stand in the way, in the app's voice.
- [ ] **I2. Done.** After calling one off and handing the other on, type the wrong email (nothing happens), then the right one: you land on sign-in; the other person still sees "Former member" and the same counts.
- [ ] **I3. Old tab.** A tab left open on the old account asks you to sign in on its next action.
- [ ] **I4. Fresh start.** Sign in again with the same Google account (on the list): an empty account.
- [ ] **I5. Your own script.** `pnpm db:anonymize-user <test address>` as a dry run prints what it would do; `--apply` does it on staging only.
- [ ] **I6. No mail.** Deleting an account sent nobody an email.

## J. Terms and privacy (M5)

- [ ] **J1. Read them.** `/terms` and `/privacy` signed out: friendly, accurate (names the services, says data is in the United States, says backups expire and a deleted person stays in them until then, says you can read data for support), and not scary. Mark any sentence you would change.
- [ ] **J2. Links.** Both are reachable from `/sign-in`, the invite page and `/settings/account`.

## Sign-off

| Section                     | Who ran it | Date | Result | Notes |
| --------------------------- | ---------- | ---- | ------ | ----- |
| A staging basics and alerts |            |      |        |       |
| B the gate and friends      |            |      |        |       |
| C email on staging          |            |      |        |       |
| D release and rollback      |            |      |        |       |
| E drills                    |            |      |        |       |
| F real phone                |            |      |        |       |
| G screen reader             |            |      |        |       |
| H real mail client          |            |      |        |       |
| I account deletion          |            |      |        |       |
| J terms and privacy         |            |      |        |       |
