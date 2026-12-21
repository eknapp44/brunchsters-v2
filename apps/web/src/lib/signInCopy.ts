// Said on the sign-in page to someone who arrived with a place to go back to: a page they opened
// while signed out, or one whose session ended while they were on it (spec 0014). True: the
// callback is what sign-in redirects to, checked by `safeCallbackPath`. No "your session expired":
// a friend would not say it, and it is not always so.
export const SIGN_IN_WAY_BACK = "Sign in and we'll take you right back to where you were headed.";

// What the page says when sign-in sends someone back (spec 0016, ADR 0019). The address bar holds
// a code; only these words are shown, never the code.
//
// Refused by the private beta. No list, owner or address is named, and nothing says whether any
// particular address is on it. The second sentence is for the usual slip: the wrong account.
const SIGN_IN_INVITE_ONLY =
  "We're invite-only for now. Ask the friend who invited you to get you on the list. " +
  'Got more than one Google account? Try the one they know.';
const SIGN_IN_FAILED = "That sign-in didn't go through. Give it another go.";

export function signInProblem(code: string | undefined): string | undefined {
  if (code === undefined || code === '') return undefined;
  return code === 'AccessDenied' ? SIGN_IN_INVITE_ONLY : SIGN_IN_FAILED;
}
