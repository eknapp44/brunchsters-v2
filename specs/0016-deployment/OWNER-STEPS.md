# Owner steps, spec 0016 — Deployment

Everything **you** do, in order. Claude does the code and the docs; this list is the part only the account owner can do. It is a public file: **never write a key, password, project id or personal address in it or in `docs/ACCOUNTS.md`.** Secrets go in your password manager, and into Vercel or GitHub as the steps say.

How to read a step: **Where** (the site), **Do** (what to do), **Record** (what to write down, and where), **Time** (a rough guess). Dashboards rename menus; if a name here is gone, look for the nearest one and tell Claude so the doc is fixed. `Claude:` lines say what happens alongside.

**Rules that hold throughout**

- Claude never writes GitHub repository settings or Vercel/Supabase/Cloudflare settings. You apply every setting below.
- Claude runs only read-only commands with the CLIs you install (`vercel ls`, `inspect`, `logs`, `env ls` which prints names, not values), each through the permission prompt. Claude does not run `vercel env pull` and is not given database passwords for production.
- Do not use a card until a step says so. Nothing costs money before M6 except the domain you already own and 1Password (about $3 to $4 a month, billed yearly).

---

## Part 1 — M0: accounts and prerequisites (about 2 hours; only 1Password costs anything)

### 1.0 Your own safety first

1. **Password manager.** Where: 1Password (an individual plan: $3.99 a month billed yearly, $2.99 for the first year; the 14-day trial needs no card). Do: create a **new** account (not your old LastPass vault, and do not import it wholesale: move things over one at a time, changing each high-value password as you do); a long master password; its own two-factor; **print the Emergency Kit** (it holds your Secret Key); make a vault named for development and infrastructure, apart from personal logins; nothing from your employer goes in it. Record: where the printed kit is kept (paper, in a drawer). Time: 20 min.
2. **Two-factor and a passkey on GitHub, Google and Cloudflare.** Do: turn on an authenticator app or a passkey on each; download the recovery codes; store them in the manager _and_ print one copy. Record: for each, "2FA on, recovery stored" in your own notes. Time: 30 min.
3. **Recovery addresses.** Where: Cloudflare account and your domain registrar settings. Do: make sure the recovery email is your Gmail, **not** an alias on the domain itself (if email routing ever breaks you could not recover the account). Time: 5 min.

### 1.1 The domain and aliases (Cloudflare)

4. **Domain basics.** Where: Cloudflare → the domain → Registrar/Overview. Do: check auto-renew is on and the registrar lock is on; turn on DNSSEC; put the expiry date in your calendar with a one-month reminder. Time: 10 min.
5. **Email Routing.** Where: Cloudflare → Email → Email Routing. Do: enable it; create `admin@` and `support@` forwarding to your Gmail; confirm the verification mail; send a test to each from another account. Record: nothing secret; tick "aliases work" in `docs/ACCOUNTS.md`. Note: this is inbound only; replies come from your Gmail. Time: 15 min.
6. **Check the existing mail DNS.** Do: leave `mail.brunchsters.com` and its records alone. Claude: will not touch DNS.

### 1.2 Accounts to create now (all free; Google is the only one that needs a card)

7. **Vercel.** Where: vercel.com → sign up with GitHub, Hobby plan. Do: do not import a project yet. Record: plan, login method, 2FA. Time: 5 min.
8. **Supabase (staging organization).** Where: supabase.com → sign up with GitHub. Do: create an **organization** named for staging and keep it on the **Free** plan; **do not create a project yet** (M3). Record: org plan. Time: 5 min.
9. **Inngest.** Where: inngest.com → sign up. Do: **check that the free plan lets you create a named environment (`staging`)** and tell Claude if it does not (the two-environment plan changes). Do **not** install its Vercel integration (ADR 0018). M3 creates the `staging` environment. Record: plan (free), whether a card was asked for. Time: 5 min.
10. **Sentry.** Where: sentry.io → sign up (free Developer plan). Do: create an organization; do not create projects yet. Record: plan, card asked or not. Time: 5 min.
11. **An uptime monitor.** Where: UptimeRobot or Better Stack (either; free). Do: sign up; make no monitors yet (they need the staging URL). Record: which one, whether a card was asked for. Time: 5 min.
12. **Google Cloud.** Where: console.cloud.google.com. Do: create **one project** for Brunchsters, attach a **billing account** (a card is required for the Places key; this is the one place you give a card in M0); do not enable APIs yet. Also, in Billing → Budgets & alerts, create a **small monthly budget with email alerts to `admin@`** (a budget alert is not a cap; the quota in M3 is the cap). Record: project exists, billing attached, budget set. Time: 20 min.
13. **Resend.** Where: your existing account. Do: Domains → Add `mail-staging.brunchsters.com` and add the records Resend shows in Cloudflare (**DNS-only**), exactly as for the existing `mail` subdomain; wait for **Verified**. (Resend's free plan allows 3 domains; this is the second.) Record: domain verified. Time: 15 min.
14. **GitHub.** Where: the repository → Settings → Code security. Do: confirm **secret scanning** and **push protection** are on (free for a public repository). Claude: does not write these. Time: 5 min.

### 1.3 Tools on your machine

15. **Vercel CLI.** Do: `npm i -g vercel`, then type `! vercel login` here so the login happens in this session (or run it in your own terminal). Claude only reads (see Rules). Time: 5 min.
16. **Already installed and fine:** `gh` (logged in), `supabase`, `docker`, Node, pnpm, `curl`, `openssl`. **Not needed:** `age`, R2, `psql` (Docker's `postgres:17` image does the dumps and restores).

### 1.4 Record the accounts

17. Fill `docs/ACCOUNTS.md` (plan, login method, whether 2FA is on, where recovery codes are, whether a card is on file). Claude commits it. Time: 10 min.

**M0 is done when** every "now" row in `docs/ACCOUNTS.md` is ticked and `admin@`/`support@` deliver. Nothing is deployed yet.

---

## Part 2 — M3: staging up (about half a day, spread out; free)

Claude has written M1 (checks, health route) and M2 (the gate) by now. You and Claude go through this in order; Claude runs the checks after each step.

### 2.1 Database

1. **Create the staging project.** Where: Supabase staging organization → New project. Do: name `brunchsters-staging`; region **US East (N. Virginia)**; a long generated database password into your manager. **Before you confirm, read the price shown for the project (compute) and stop if it is not $0**; tell Claude what it says. Record: region, monthly price shown. Time: 10 min.
2. **Turn the Data API off, require SSL.** Where: project → Settings → API / Database. Do: disable the Data API (REST/GraphQL); ensure SSL enforcement is on. Time: 5 min.
3. **Create the three roles.** Where: SQL editor. Do: run `packages/database/prisma/roles.sql` from the repo (Claude has reviewed it), then set a **different long password for each of the three roles** (`brunchsters_app`, `brunchsters_migrate`, `brunchsters_ops_ro`) in your manager. Time: 15 min.
4. **Build the connection strings.** Where: project → Connect. Do: copy the pooler host. Runtime `DATABASE_URL` = transaction pooler (port 6543), user `brunchsters_app.<project ref>`, end with `?pgbouncer=true&connection_limit=1&sslmode=require`. `DIRECT_URL` = session pooler (port 5432), user `brunchsters_migrate.<project ref>`. Store both in your manager. Claude: never sees them; you paste them into Vercel.
5. **Migrate and seed once from your machine.** Do: in a terminal, set `DATABASE_URL` and `DIRECT_URL` for staging only in that shell, run `pnpm --filter @brunchsters/database exec prisma migrate deploy` then `pnpm db:seed`. Tell Claude if the direct connection (port 5432 on the `db.` host) refuses, as expected from IPv6-only. Time: 10 min.
6. **Check the roles.** Do: `node scripts/roleCheck.mjs "<app url>" app` and the same for `ops_ro`, pasting the URL only into your shell. Both must report refusals for create and drop; `ops_ro` for inserts too.

### 2.2 The app

7. **Create the staging Vercel project.** Where: Vercel → Add New Project → import the GitHub repository. Do: Framework Next.js; **Root Directory `apps/web`** with "Include source files outside of the Root Directory" **on**; Production Branch `feat/0016-deployment` (it moves to `main` at M6); **open Settings → Environments → Production → Branch Tracking and confirm the "Auto-assign Custom Production Domains" toggle exists on your plan (tell Claude; do not switch it off for staging)**; **turn preview deployments off for other branches** (Settings → Git → Ignored Build Step or the branch-deploy toggle; Claude gives the exact setting from the first build); Node 22; add environment variable `ENABLE_EXPERIMENTAL_COREPACK=1`; build command as `apps/web/vercel.json` and the plan say. Do not deploy yet. Time: 20 min.
8. **Variables.** Where: project → Settings → Environment Variables → Production only (leave Preview and Development empty). Do: add every row of the env matrix in `plan.md` (the list of names is `.env.example`), **marking secrets Sensitive**: `DATABASE_URL` (the runtime role only; **`DIRECT_URL` is not set in Vercel**: it stays in your password manager and shell, and in the GitHub `production` environment at M6), `AUTH_SECRET` (new: `openssl rand -base64 32`), `AUTH_URL=https://staging.brunchsters.com`, the Google OAuth client id and secret (step 11), `GOOGLE_PLACES_API_KEY` (step 12), `RESEND_API_KEY` (step 13), `EMAIL_FROM` (a labelled sender on `mail-staging`), the Inngest keys (step 9), `INNGEST_SERVE_ORIGIN`, `SENTRY_DSN` (step 10). **Never set `INNGEST_DEV`.** Claude then runs `vercel env ls` (names only) and compares it to the manifest with `scripts/envCheck`. Time: 30 min.
9. **Inngest staging environment.** Where: Inngest → create an environment `staging`; copy its event key and signing key into step 8. After the first deploy: Apps → Sync new app → `https://staging.brunchsters.com/api/inngest` (later syncs are done by `scripts/syncInngest.mjs` from the staging workflow; there is no Vercel integration). Record: whether the 50,000 executions figure is shown per environment or per account, and any card prompt. Claude: checks the three crons are listed and fire once.
10. **Sentry staging project.** Where: Sentry → create a Next.js project `brunchsters-staging`; copy the DSN into step 8. Alerts: Alerts → send new-issue emails to `admin@`.
11. **Google OAuth client for staging.** Where: Google Cloud → APIs & Services → Credentials → Create OAuth client (Web). Authorized redirect URI: `https://staging.brunchsters.com/api/auth/callback/google`. Consent screen: External, app name, support email = your own address (Google may require your own or a group), developer contact `admin@`; scopes: only the defaults (email, profile, openid). Leave the status as it is. Record: nothing secret; the status shown. Time: 20 min.
12. **Places key.** Where: Google Cloud → APIs & Services → enable Places API (New) and the Time Zone API; Credentials → create an API key; restrict it to **those two APIs only**; Quotas → set a **low daily limit** on Places Autocomplete and Place Details (the quota is the cap; the budget only emails). Record: the daily limits you chose.
13. **Resend staging key.** Where: Resend → API Keys. Do: create a key with **sending access** only; put it in step 8.
14. **Domain.** Where: Vercel → project → Domains → add `staging.brunchsters.com`; then Cloudflare DNS → add the record Vercel shows, **DNS-only (grey cloud)**. Wait for Vercel to show valid. Time: 10 min + propagation.
15. **Deploy.** Do: push or redeploy; read the build log; tell Claude about any failure (the build recipe is fixed in the repo, not by hand in the dashboard).
16. **Uptime monitor and alerts.** Where: the monitor you chose. Do: an HTTPS check on `https://staging.brunchsters.com/api/health` every 5 minutes, alert to `admin@`. In Inngest, alerts for failed runs to `admin@`; in Supabase and Google, budget and usage emails to `admin@`.
17. **Prove the alerts.** Do: with Claude, trigger a deliberate failure for each (a test event to Sentry, a failing test function in Inngest, stop the health check by pausing the project or pointing the monitor at a bad path) and confirm each reaches `admin@`. Tick them in `MANUAL-TESTING.md` A.

### 2.3 Adding a tester (the routine you will repeat)

1. Ask for the person's **Google address** (the account they will sign in with).
2. In PowerShell, point this one window at staging: `$env:DATABASE_URL = "<the staging app connection string from 1Password>"`. Then `pnpm beta:allow <address>` (a dry run), and check the database it names is the **staging** project; then `pnpm beta:allow <address> --apply`, typing the name back when asked. Close the window when done. The name looks like `role.projectref@pooler-host`, and only the project ref tells staging from production, so save each project's ref beside its connection string in 1Password (not in the repository). **The first address you add is your own**, or the gate locks you out of your own site.
3. Invite them to a brunch from the app, or just send the link to `https://staging.brunchsters.com`.
4. Send the friends' note (below) the first time.

**Friends' note (draft):** "I'm testing a thing called Brunchsters on a test site (staging.brunchsters.com). It's early and may be wiped at any time; don't put anything real in it. Sign in with the Google account you gave me. It keeps your Google name and email and what you add to brunches. Tell me if anything looks wrong at support@brunchsters.com. To get out, tell me and I'll delete your account."

**M3 is done when** `MANUAL-TESTING.md` A to C pass, the smoke script is green, and you can invite a friend end to end.

---

## Part 3 — M6: pipeline and production (about half a day; about $25 a month starts here)

1. **Merge the spec and move staging.** After M5 is reviewed: Claude opens the PR (you merge it). Then Vercel → staging project → Settings → Git → Production Branch → `main`.
2. **Production Supabase organization on Pro.** Where: Supabase → New organization → **Pro** (about $25 a month; first charge is here). New project `brunchsters-production`, US East, a long generated password. Read the price the project shows and tell Claude before confirming. Repeat steps 2.1.2 to 2.1.6 (Data API off, roles, connection strings, one migrate and seed, role check) for production, **with its own role passwords**.
3. **Production Vercel project.** Same as 2.2.7 and 2.2.8, with: Production Branch `main`; **Settings → Environments → Production → Branch Tracking → turn off "Auto-assign Custom Production Domains"**; preview builds off; `AUTH_URL=https://app.brunchsters.com`; `INNGEST_SERVE_ORIGIN` the same; **its own** `AUTH_SECRET`, OAuth client (a second client in the same Google project, redirect `https://app.brunchsters.com/api/auth/callback/google`), Places key (restricted, with its own daily limit), Resend key, Inngest `production` environment, Sentry `brunchsters-production`.
4. **GitHub environment (a repository setting: you apply it).** Where: repository → Settings → Environments → New environment `production`. Add **required reviewers: you**; restrict deployment branches to `main`; add secrets: `DIRECT_URL` (production, migration role, session pooler), `VERCEL_TOKEN` (create one at vercel.com/account/tokens, scope it to the team, name it "promote workflow"), and the Vercel project and team ids Claude names. Claude gives you the exact secret names when the workflow is written.
5. **Domain.** Add `app.brunchsters.com` to the production project, then the Cloudflare record **DNS-only**. It serves nothing until the first promote.
6. **First promote.** Run the "Promote to production" workflow from the Actions tab, approve it, watch it migrate, promote, sync Inngest and smoke-test. Tell Claude what happened.
7. **Drills.** Rollback, rotation and restore, with Claude walking you through each (`MANUAL-TESTING.md` D and E). Production's allowlist stays **you only**.

---

## Part 4 — M7: readiness (a few hours, then ongoing)

1. **Your own passes:** a real phone (iOS Safari, Android Chrome), a screen reader (NVDA with Chrome or Edge, and TalkBack or VoiceOver), and a real mail client via `/real-send-check` to a Gmail and a non-Gmail address, light and dark.
2. **Sign the exit criteria** Claude writes (in `SUMMARY.md`).
3. **Open to friends on production:** `beta:allow` against production, one address at a time; send the note.
4. **Later, when a reason appears** (not part of this spec): Vercel Pro (money changes hands), Resend Pro (more than 100 mails a day), Sentry Team, a landing page on the apex, Apple Developer ($99 a year) for Apple sign-in, an admin console, real legal review before any public launch.

## Cost summary

| When                | What                                                                                       | Cost                                                                                   |
| ------------------- | ------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------- |
| Now                 | 1Password, individual plan                                                                 | about $3 to $4 a month, billed yearly                                                  |
| M0 to M5            | Vercel Hobby, Supabase free (staging), Inngest, Sentry, Resend, Cloudflare, uptime monitor | $0 (Google needs a card on file; Places use is pay-as-you-go and capped by your quota) |
| M6 onward           | Supabase Pro organization for production                                                   | about $25 a month                                                                      |
| Whenever you choose | the domain you already own                                                                 | about $10 to $12 a year                                                                |
| Not needed          | Vercel Pro, Resend Pro, Sentry Team, R2, `age`                                             | $0                                                                                     |
