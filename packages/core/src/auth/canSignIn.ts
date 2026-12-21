import type { DbClient } from '@brunchsters/database';
import { normalizeEmail } from '@brunchsters/shared';
import { err, ok, type Result } from 'neverthrow';

// The private-beta gate (spec 0016, ADR 0019): with the list enforced, a person may sign in only
// if their address is on it. Hosts never consult it, so inviting someone who is not listed looks
// like any other invite, and they meet the refusal at sign-in.

export type CanSignInError =
  | { readonly code: 'not_invited' }
  | { readonly code: 'db_error'; readonly cause: unknown };

export async function canSignIn(input: {
  // As the identity provider reports it; matched in its canonical form (ADR 0008).
  readonly email: string;
  readonly enforced: boolean;
  readonly db: DbClient;
}): Promise<Result<void, CanSignInError>> {
  if (!input.enforced) return ok(undefined);
  try {
    const listed = await input.db.betaAccess.findUnique({
      where: { email: normalizeEmail(input.email) },
      select: { id: true },
    });
    return listed === null ? err({ code: 'not_invited' }) : ok(undefined);
  } catch (cause) {
    return err({ code: 'db_error', cause });
  }
}
