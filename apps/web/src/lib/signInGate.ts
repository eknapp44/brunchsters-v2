import { canSignIn } from '@brunchsters/core';
import type { DbClient } from '@brunchsters/database';
import { isAllowlistEnforced } from './serverConfig';

// What Auth.js's `signIn` callback answers (spec 0016, ADR 0019). Kept out of auth.ts, which
// cannot be imported without Google credentials.
//
//   true       go ahead
//   false      refused: Auth.js sends the person to /sign-in?error=AccessDenied
//   a path     go there instead: the list could not be read, which must not be worded as
//              "you are not invited" to someone who is
//
// Auth.js asks this before it creates anything, so a refused person leaves no row behind.

export const SIGN_IN_UNAVAILABLE_PATH = '/sign-in?error=Unavailable';

export async function decideSignIn(input: {
  readonly email: string | null | undefined;
  readonly emailVerified: unknown;
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly db: DbClient;
}): Promise<boolean | typeof SIGN_IN_UNAVAILABLE_PATH> {
  // The account and the list are both keyed by address, so an address Google has not verified
  // would let its claimant take someone else's place.
  if (input.email === null || input.email === undefined || input.emailVerified !== true) {
    return false;
  }

  const allowed = await canSignIn({
    email: input.email,
    enforced: isAllowlistEnforced(input.env),
    db: input.db,
  });
  if (allowed.isOk()) return true;
  if (allowed.error.code === 'not_invited') return false;
  console.error('sign-in: the beta list could not be read', allowed.error.cause);
  return SIGN_IN_UNAVAILABLE_PATH;
}
