# 0019 — Beta allowlist: a sign-in gate in the app, one list per environment, with an off switch

**Date:** 2026-12-05  
**Status:** Accepted  
**Deciders:** Evan Knapp

## Context

The beta is for a handful of named friends. The plan was to use the Google OAuth app's "Testing" status and its test-user list as the allowlist, because that costs no code. The deployment spikes (2026-12-04) found it does not work for this app: Google's pages say that an app that requests only basic scopes (`openid`, `email`, `profile`, which Auth.js's Google provider requests) skips the test-user list, so **any Google account could sign in**. `auth.ts`'s `signIn` callback today only checks that Google sent an email, and `signInWithProvider` creates a user for any address. Hosts can invite any address, and an invite link sends the invitee to Google sign-in.

Two things the design has to respect: the invite flow (an invitee with no account must be able to sign in once allowed) and the 404 rule (an outsider learns nothing about what exists). The e2e suite signs in with minted cookies, so it never runs the `signIn` callback.

## Decision

**A person may sign in only if their address is on a list the owner keeps, and a setting says whether the list is enforced.**

- **The list is a lookup-style table, `BetaAccess`** (normalized `email`, unique; `addedAt`), one per environment because each environment has its own database. It holds addresses, not users: a friend is added before they ever sign in.
- **The owner manages it with an operator script**, `pnpm beta:allow <email>` (and `--remove`, `--list`). Like `db:clear-brunches` it names the database it is pointed at and refuses to run until that is confirmed; adding is a dry run unless `--apply` is given.
- **The rule is one pure function in `packages/core`**, `canSignIn({ email, enforced, db })`, returning a `Result`. The `signIn` callback calls it after the existing email check, using the address normalized by `normalizeEmail` (ADR 0008). Before the list is consulted, Google must report the address as verified (`email_verified`), since the account and the list are both keyed by it. Auth.js asks this before it creates anything, so a refused person leaves no row; if the list cannot be read they get a generic "try again" line, never the invite-only one. It runs on every sign-in, not only the first, so removing an address stops the next sign-in. A session already issued keeps working until it ends (an open question in the spec).
- **The switch is `BETA_ALLOWLIST_ENFORCED`.** Unset means _enforced in a production deployment_ (`VERCEL_ENV=production`, which both environments are, each in its own project) and _not enforced_ everywhere else (local development, e2e). `false` in a deployment opens it; leaving the beta is that one setting, with no code removed. The boot check reads it and a deployment that sets it to anything but `true` or `false` refuses to start.
- **A refused person sees one new line on `/sign-in`.** Auth.js is told to send errors to `/sign-in` (`pages.error`), and the page words `?error=AccessDenied` as an invite-only note in the app's voice (`lib/signInCopy.ts`). The note says the beta is invite-only and to ask the person who invited them; it names no list, no owner address and no way to tell whether any particular address is on it. A failed Google sign-in for another reason keeps its generic wording.
- **Hosts learn nothing about the list.** An invite to an address that is not on the list is sent and shown exactly like any other. The invitee meets the refusal at sign-in. Nothing a host can see differs, so the list cannot be probed through the invite panel, and a person can only test an address they can sign in to Google with. This is another "does it exist" fact like a made-up brunch id.
- **No change to the notification rules.** The gate sends no email and writes no row.

## Consequences

- **Easier:** the beta is private with no per-environment Google setup; staging's list and production's list are independent; opening up later is a setting.
- **Harder:** adding a friend is a command (or two, with the invite) rather than a click in a console; a refused friend who was invited sees a dead end until the owner adds them. The spec's manual checklist and `OWNER-STEPS.md` say so, and the friends' note says "tell me your Google address first".
- **Not covered by a journey of the real callback:** minted cookies skip `signIn`. `canSignIn` is proved by integration tests on real Postgres; the callback's use of it is a few lines, also unit tested with a fake; and the refused-person copy is proved by loading `/sign-in?error=AccessDenied`, the real URL Auth.js sends. Whether Auth.js lands there with `pages.error` set is checked against a real sign-in on staging in M3.
- **Deferred** (in `docs/BACKLOG.md`): ending an already-issued session when an address is removed (it shares the sign-out race and session-lifetime items), and a self-serve "request access" form.

## Alternatives considered

- **Google "Testing" mode with its test-user list.** Does not gate this app (see Context).
- **Request a non-basic scope to force the list.** Hacky, adds a consent step for a scope the app does not use, and the seven-day expiry would then apply.
- **Invite implies access** (sign in only if you are a user or hold an invite). No list to keep, but any host could widen the circle, and the owner's own first sign-in needs a special case.
- **An environment-variable list.** No schema or script, but each new friend is an edit and a redeploy.
- **Google "Internal" user type.** Needs a Google Workspace organization.
