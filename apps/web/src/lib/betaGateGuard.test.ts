import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// "Hosts learn nothing about the list" (spec 0016, ADR 0019) holds because only sign-in reads it.
// An invite, a suggestion or a page that consulted it could tell a host whether an address is on
// it. A new reader needs a decision: add it here on purpose.

const ROOT = fileURLToPath(new URL('../../../../', import.meta.url));
const ALLOWED = [
  'apps/web/src/lib/signInGate.ts',
  'packages/core/src/auth/canSignIn.ts',
  'packages/core/src/index.ts',
  'packages/database/src/betaAllow.ts',
];

function sources(dir: string): string[] {
  return readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((entry) => {
    const relative = `${dir}/${entry.name}`;
    if (entry.isDirectory()) return sources(relative);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [relative] : [];
  });
}

describe('the beta list', () => {
  it('is read by sign-in and the owner’s script, and nothing else', () => {
    const readers = ['apps/web/src', 'packages/core/src', 'packages/database/src']
      .flatMap(sources)
      .filter((file) =>
        /\bbetaAccess\b|\bcanSignIn\b/.test(readFileSync(path.join(ROOT, file), 'utf8')),
      )
      .sort();

    expect(readers).toEqual([...ALLOWED].sort());
  });
});
