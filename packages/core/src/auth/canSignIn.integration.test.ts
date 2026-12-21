import { createDb } from '@brunchsters/database';
import { normalizeEmail } from '@brunchsters/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { canSignIn } from './canSignIn';

// Requires: supabase start and the beta_access migration.
const RUN_ID = Date.now();
const LISTED = normalizeEmail(`integration-beta-${RUN_ID}@example.com`);
const STRANGER = `integration-beta-stranger-${RUN_ID}@example.com`;
const db = createDb();

beforeAll(async () => {
  await db.betaAccess.create({ data: { email: LISTED } });
});

afterAll(async () => {
  await db.betaAccess.deleteMany({ where: { email: LISTED } });
});

describe('canSignIn (integration — real Postgres)', () => {
  it('lets a listed address in, however the provider capitalizes it', async () => {
    const shouted = ` ${LISTED.toUpperCase()} `;

    expect((await canSignIn({ email: LISTED, enforced: true, db })).isOk()).toBe(true);
    expect((await canSignIn({ email: shouted, enforced: true, db })).isOk()).toBe(true);
  });

  it('refuses an address that is not listed', async () => {
    const result = await canSignIn({ email: STRANGER, enforced: true, db });

    expect(result._unsafeUnwrapErr()).toEqual({ code: 'not_invited' });
  });

  it('lets anyone in when the list is not enforced', async () => {
    expect((await canSignIn({ email: STRANGER, enforced: false, db })).isOk()).toBe(true);
  });

  it('stops the next sign-in of a removed address', async () => {
    await db.betaAccess.deleteMany({ where: { email: LISTED } });

    const result = await canSignIn({ email: LISTED, enforced: true, db });

    expect(result._unsafeUnwrapErr()).toEqual({ code: 'not_invited' });
    await db.betaAccess.create({ data: { email: LISTED } });
  });
});
