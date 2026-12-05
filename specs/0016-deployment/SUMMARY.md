# Summary, spec 0016 — Deployment

_Skeleton drafted 2026-12-05 with the spec; written properly at the end (the pre-merge review fixes it up). The working documents are `spec.md`, `plan.md` and `tasks.md`; your own lists are `OWNER-STEPS.md` and `MANUAL-TESTING.md`._

## What it does, in plain words

_(to write)_ The app runs in the cloud for a few named friends: a staging site first, a production site later, a gate that only lets listed Google accounts in, account deletion, terms and privacy pages, and a reviewed way to release.

## Decisions and why

- Two environments, each its own Vercel and Supabase project; staging first ([ADR 0018](../../docs/adrs/0018-deployment-environments-and-release-flow.md)).
- The beta gate is in the app because Google's Testing list does not gate a basic-scope app ([ADR 0019](../../docs/adrs/0019-beta-allowlist-sign-in-gate.md)).
- Production builds are staged and promoted by a workflow after a migration; Supabase Pro on production only (about $25 a month); no DIY backups.
- Account deletion anonymizes in place (ADR 0020, written at M4).

## What changed from the plan

_(to write)_

## What is not done, and why

_(to write; the list is "What This Spec Does Not Cover" and the BACKLOG "Deployment deferrals")_

## How it was checked

_(to write: the smoke script and your checklist, per environment, with dates)_

## Where to look

_(to write)_
