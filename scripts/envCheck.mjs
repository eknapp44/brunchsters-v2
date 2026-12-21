// Compares the variable NAMES a Vercel project has with the ones the app needs (spec 0016).
// It never sees a value: feed it what `vercel env ls` prints.
//
//   vercel env ls production | node scripts/envCheck.mjs
//
// Exits 1 when a name is missing or one is there that must not be.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// In .env.example but never set in a deployment.
const LOCAL_ONLY = new Set(['EMAIL_OUTBOX_DIR']);
// Allowed in a deployment, normally left unset.
const OPTIONAL = new Set(['BETA_ALLOWLIST_ENFORCED']);
// Setting these in Vercel is a mistake, not an extra: one hands the app the schema-owner
// credentials, the other turns off signature checks on the queue route (ADR 0018).
const FORBIDDEN = new Set(['DIRECT_URL', 'INNGEST_DEV']);

const example = readFileSync(fileURLToPath(new URL('../.env.example', import.meta.url)), 'utf8');
const required = [...example.matchAll(/^([A-Z][A-Z0-9_]+)=/gm)]
  .map((match) => match[1])
  .filter((name) => !LOCAL_ONLY.has(name) && !OPTIONAL.has(name) && !FORBIDDEN.has(name));

const input = readFileSync(0, 'utf8');
// A name is the first word of its line; headings and messages are not in capitals.
const present = new Set(
  input
    .split(/\r?\n/)
    .map((line) => line.trim().split(/\s+/)[0] ?? '')
    .filter((word) => /^[A-Z][A-Z0-9]*(_[A-Z0-9]+)+$/.test(word)),
);

if (present.size === 0) {
  console.error('No variable names found. Pipe the output of `vercel env ls` into this script.');
  process.exit(2);
}

const missing = required.filter((name) => !present.has(name));
const forbidden = [...present].filter((name) => FORBIDDEN.has(name));
const unknown = [...present].filter(
  (name) => !required.includes(name) && !OPTIONAL.has(name) && !FORBIDDEN.has(name),
);

if (missing.length > 0) console.log(`Missing: ${missing.join(', ')}`);
if (forbidden.length > 0) console.log(`Must not be set in Vercel: ${forbidden.join(', ')}`);
if (unknown.length > 0) console.log(`Not in .env.example: ${unknown.join(', ')}`);
if (missing.length + forbidden.length + unknown.length === 0) console.log('All names match.');
process.exit(missing.length + forbidden.length > 0 ? 1 : 0);
