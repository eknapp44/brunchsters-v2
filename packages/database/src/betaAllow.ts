import fs from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline/promises';
import { normalizeEmail } from '@brunchsters/shared';
import { createDb } from './middleware';

// The owner's tool for the private-beta list (spec 0016, ADR 0019).
//
//   pnpm beta:allow friend@gmail.com            (shows what it would do; changes nothing)
//   pnpm beta:allow friend@gmail.com --apply    (adds it)
//   pnpm beta:allow friend@gmail.com --remove [--apply]
//   pnpm beta:allow --list
//
// The database is DATABASE_URL from the shell, else packages/database/.env (the local one). For a
// staging or production database, set DATABASE_URL in the shell for that command only. Before
// changing anything that is not local, it asks you to type the database's name back.

const LOCAL_HOSTS: ReadonlySet<string> = new Set(['127.0.0.1', 'localhost', '[::1]', '::1']);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function databaseUrl(): string | undefined {
  const fromEnv = process.env.DATABASE_URL;
  if (fromEnv !== undefined && fromEnv !== '') return fromEnv;
  try {
    const content = fs.readFileSync(path.resolve(__dirname, '../.env'), 'utf-8');
    const match = /^DATABASE_URL=(.*)$/m.exec(content);
    return match?.[1]?.trim().replace(/^["']|["']$/g, '');
  } catch {
    return undefined;
  }
}

// Every Supabase project is reached through the same few pooler hosts; the user name
// ("role.projectref") is what tells them apart. Never the password.
function describeDatabase(url: URL): string {
  return `${decodeURIComponent(url.username)}@${url.hostname}`;
}

async function confirmed(name: string): Promise<boolean> {
  const input = createInterface({ input: process.stdin, output: process.stdout });
  try {
    // If input ends without an answer the question never settles, and the process would exit
    // successfully having done nothing: treat a closed input as "no".
    const typed = await new Promise<string>((resolve) => {
      input.once('close', () => resolve(''));
      input
        .question(`Type the database name to go ahead (${name}): `)
        .then(resolve, () => resolve(''));
    });
    return typed.trim() === name;
  } finally {
    input.close();
  }
}

function fail(message: string): void {
  console.error(message);
  process.exitCode = 1;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const flags = new Set(args.filter((word) => word.startsWith('--')));
  const unknown = [...flags].filter((flag) => !['--apply', '--remove', '--list'].includes(flag));
  if (unknown.length > 0) return fail(`Unknown option: ${unknown.join(', ')}`);

  const list = flags.has('--list');
  const words = args.filter((word) => !word.startsWith('--'));
  if (!list && (words.length !== 1 || !EMAIL.test(words[0]?.trim() ?? ''))) {
    return fail('Usage: pnpm beta:allow <email> [--remove] [--apply]  |  pnpm beta:allow --list');
  }

  const raw = databaseUrl();
  if (raw === undefined || raw === '') {
    return fail('No DATABASE_URL (set it, or put it in packages/database/.env).');
  }
  const url = new URL(raw);
  const local = LOCAL_HOSTS.has(url.hostname) && !url.searchParams.has('host');
  const name = describeDatabase(url);
  console.log(`Database: ${name}${local ? ' (local)' : ''}`);

  process.env.DATABASE_URL = raw;
  const db = createDb();
  try {
    if (list) {
      const rows = await db.betaAccess.findMany({ orderBy: { addedAt: 'asc' } });
      for (const row of rows) console.log(`  ${row.email}`);
      console.log(`${rows.length} address(es) on the list.`);
      return;
    }

    const email = normalizeEmail(words[0] ?? '');
    const remove = flags.has('--remove');
    const listed = (await db.betaAccess.findUnique({ where: { email } })) !== null;
    if (remove && !listed) return console.log(`${email} is not on the list.`);
    if (!remove && listed) return console.log(`${email} is already on the list.`);

    if (!flags.has('--apply')) {
      console.log(
        `Dry run: ${email} would be ${remove ? 'removed' : 'added'}. Run again with --apply.`,
      );
      return;
    }
    if (!local && !(await confirmed(name))) return fail('Not confirmed: nothing was changed.');

    if (remove) {
      await db.betaAccess.delete({ where: { email } });
      console.log(`Removed ${email}. A session they already have lasts until it expires.`);
    } else {
      await db.betaAccess.create({ data: { email } });
      console.log(`Added ${email}.`);
    }
  } finally {
    await db.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
