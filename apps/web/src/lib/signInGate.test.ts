import { err, ok } from 'neverthrow';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const canSignIn = vi.fn();
vi.mock('@brunchsters/core', () => ({ canSignIn }));

const { decideSignIn, SIGN_IN_UNAVAILABLE_PATH } = await import('./signInGate');

const db = {} as never;
const person = { email: 'friend@example.com', emailVerified: true, env: {}, db };

describe('decideSignIn', () => {
  beforeEach(() => {
    canSignIn.mockReset();
    canSignIn.mockResolvedValue(ok(undefined));
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('lets an allowed person in, asking with the environment’s switch', async () => {
    expect(await decideSignIn({ ...person, env: { VERCEL_ENV: 'production' } })).toBe(true);
    expect(canSignIn).toHaveBeenCalledWith({ email: person.email, enforced: true, db });
  });

  it.each([
    ['no address', { email: undefined }],
    ['an unverified address', { emailVerified: false }],
    ['no word on verification', { emailVerified: undefined }],
  ])('refuses %s without looking it up', async (_name, change) => {
    expect(await decideSignIn({ ...person, ...change })).toBe(false);
    expect(canSignIn).not.toHaveBeenCalled();
  });

  it('refuses a person who is not on the list', async () => {
    canSignIn.mockResolvedValue(err({ code: 'not_invited' }));

    expect(await decideSignIn(person)).toBe(false);
  });

  it('does not tell a person they are uninvited when the list cannot be read', async () => {
    canSignIn.mockResolvedValue(err({ code: 'db_error', cause: new Error('down') }));

    expect(await decideSignIn(person)).toBe(SIGN_IN_UNAVAILABLE_PATH);
  });
});
