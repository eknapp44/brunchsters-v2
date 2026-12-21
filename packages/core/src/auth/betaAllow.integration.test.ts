import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDb } from '@brunchsters/database';
import { afterAll, describe, expect, it } from 'vitest';
import { canSignIn } from './canSignIn';

// The owner's script (`pnpm beta:allow`), run as it is run by hand, against the local database:
// what it adds is what sign-in accepts.
const RUN_ID = Date.now();
const EMAIL = `integration-allow-${RUN_ID}@example.com`;
const database = fileURLToPath(new URL('../../../database', import.meta.url));
const tsx = createRequire(path.join(database, 'package.json')).resolve('tsx/cli');
const db = createDb();

function run(args: readonly string[]): Promise<{ code: number; out: string }> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [tsx, 'src/betaAllow.ts', ...args], { cwd: database });
    let out = '';
    child.stdout.on('data', (chunk: Buffer) => (out += chunk.toString()));
    child.stderr.on('data', (chunk: Buffer) => (out += chunk.toString()));
    child.on('close', (code) => resolve({ code: code ?? 1, out }));
  });
}

const allowed = async (): Promise<boolean> =>
  (await canSignIn({ email: EMAIL, enforced: true, db })).isOk();

afterAll(async () => {
  await db.betaAccess.deleteMany({ where: { email: EMAIL } });
});

describe('pnpm beta:allow (integration — real Postgres)', () => {
  it('changes nothing without --apply', async () => {
    const { code, out } = await run([EMAIL]);

    expect(out).toContain('Dry run');
    expect(code).toBe(0);
    expect(await allowed()).toBe(false);
  });

  it('adds, lists and removes an address, normalized, naming the database', async () => {
    const added = await run([EMAIL.toUpperCase(), '--apply']);
    expect(added.out).toMatch(/Database: .+@.+ \(local\)/);
    expect(added.out).toContain(`Added ${EMAIL}`);
    expect(await allowed()).toBe(true);

    expect((await run(['--list'])).out).toContain(EMAIL);

    await run([EMAIL, '--remove', '--apply']);
    expect(await allowed()).toBe(false);
  }, 30_000);

  it.each([[[]], [['not-an-address']], [[EMAIL, '--aply']]])('refuses %j', async (args) => {
    expect((await run(args)).code).toBe(1);
  });
});
