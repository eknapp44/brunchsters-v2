import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// `.env.example` is the list of every variable a deployment or a laptop can set (spec 0016). It
// is only useful if it is complete and honest, so this compares it with the code and with the
// table in docs/SETUP.md, and fails naming the variable.

const ROOT = fileURLToPath(new URL('../../../../', import.meta.url));

const SCANNED = [
  'apps/web/src',
  'apps/web/scripts',
  'apps/web/next.config.ts',
  'packages/core/src',
  'packages/database/src',
  'packages/database/prisma/schema.prisma',
  'packages/shared/src',
  'scripts',
];

// Set by Node, Next or the host: read by the code, never set by a person.
const PLATFORM = new Set(['NODE_ENV', 'NEXT_RUNTIME', 'VERCEL_ENV', 'VERCEL_GIT_COMMIT_SHA']);

// In the manifest but read by a library or a build tool, never by this code. Keep it short.
const READ_BY_A_LIBRARY = new Set([
  'INNGEST_SERVE_ORIGIN', // the Inngest SDK
  'ENABLE_EXPERIMENTAL_COREPACK', // Vercel's build
]);

const READS = [
  /(?:process\.env|\benv)\.([A-Z][A-Z0-9_]+)/g,
  /process\.env\[['"]([A-Z][A-Z0-9_]+)['"]\]/g,
  /\benv\("([A-Z][A-Z0-9_]+)"\)/g,
];

function files(entry: string): string[] {
  const full = path.join(ROOT, entry);
  if (/\.[a-z]+$/.test(entry)) return [full];
  return readdirSync(full, { withFileTypes: true }).flatMap((child) => {
    if (child.name === 'node_modules') return [];
    const relative = `${entry}/${child.name}`;
    if (child.isDirectory()) return files(relative);
    return /\.(ts|tsx|mjs)$/.test(child.name) && !/\.test\.tsx?$/.test(child.name)
      ? [path.join(ROOT, relative)]
      : [];
  });
}

const read = new Set(
  SCANNED.flatMap(files).flatMap((file) => {
    const source = readFileSync(file, 'utf8');
    return READS.flatMap((pattern) => [...source.matchAll(pattern)].map((match) => match[1] ?? ''));
  }),
);

const example = readFileSync(path.join(ROOT, '.env.example'), 'utf8');
const entries = [...example.matchAll(/^([A-Z][A-Z0-9_]+)=(.*)$/gm)].map((match) => ({
  name: match[1] ?? '',
  value: (match[2] ?? '').trim(),
}));
const manifest = new Set(entries.map((entry) => entry.name));

const setup = readFileSync(path.join(ROOT, 'docs/SETUP.md'), 'utf8');
const section = setup.slice(setup.indexOf('## 5. Environment Variables'));
const documented = new Set(
  [...section.slice(0, section.indexOf('\n### ')).matchAll(/^\|([^|]*)\|/gm)].flatMap((row) =>
    [...(row[1] ?? '').matchAll(/`([A-Z][A-Z0-9_]+)`/g)].map((match) => match[1] ?? ''),
  ),
);

const sorted = (names: Iterable<string>): string[] => [...names].sort();

describe('the environment manifest', () => {
  it('finds the reads it is meant to check', () => {
    expect(sorted(read)).toEqual(expect.arrayContaining(['AUTH_URL', 'DIRECT_URL', 'SENTRY_DSN']));
  });

  it('lists every variable the code reads', () => {
    expect(sorted(read).filter((name) => !manifest.has(name) && !PLATFORM.has(name))).toEqual([]);
  });

  it('lists nothing that nothing reads', () => {
    expect(
      sorted(manifest).filter((name) => !read.has(name) && !READ_BY_A_LIBRARY.has(name)),
    ).toEqual([]);
  });

  it('keeps the allowance list to names that need it', () => {
    expect(sorted(READ_BY_A_LIBRARY).filter((name) => read.has(name))).toEqual([]);
  });

  it('holds no values: the repository is public', () => {
    expect(entries.filter((entry) => entry.value !== '""').map((entry) => entry.name)).toEqual([]);
  });

  it('matches the table in docs/SETUP.md', () => {
    expect(sorted(documented)).toEqual(sorted(manifest));
  });
});
