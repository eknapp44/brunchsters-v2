// What leaves the app for Sentry (spec 0016). An invite token is a bearer credential that sits in
// a path, query strings carry callback addresses, and a database error can repeat what a person
// typed, so the whole event is walked rather than a list of fields: a field nobody thought of is
// scrubbed too. Pure, so the tests need no Sentry.

const REDACTED = '[redacted]';

// The segment after these is an invite token.
const TOKEN_PATHS = /(\/invite\/|\/invites\/token\/)([^/?#\s"'\\]+)/g;
// A query string on anything that looks like a path or a URL.
const QUERY_STRING = /(\/[^\s?"']*)\?[^\s"'#]+/g;
const EMAIL_ADDRESS = /[^\s"'<>()/\\,;:=]+@[^\s"'<>()/\\,;:=]+\.[A-Za-z]{2,}/g;

// Keys whose values are dropped whole, wherever they appear.
const DROPPED_KEYS = new Set([
  'cookies',
  'cookie',
  'set-cookie',
  'authorization',
  'headers',
  'data',
  'query_string',
  'query',
  'user',
  'vars',
]);

// Tokens found in a path are removed everywhere else too, where no path gives them away. Only
// segments long enough to be a real token: anyone can request /invite/a, and erasing every "a"
// would leave an unreadable report.
const MIN_TOKEN_LENGTH = 8;

function collectTokens(value: unknown, found: Set<string>): void {
  if (typeof value === 'string') {
    for (const match of value.matchAll(TOKEN_PATHS)) {
      // A route pattern such as /invite/[token] is not a token.
      const token = match[2];
      if (token !== undefined && token.length >= MIN_TOKEN_LENGTH && !token.startsWith('[')) {
        found.add(token);
      }
    }
  } else if (typeof value === 'object' && value !== null) {
    for (const item of Object.values(value)) collectTokens(item, found);
  }
}

function scrubString(value: string, tokens: ReadonlySet<string>): string {
  let out = value
    .replace(TOKEN_PATHS, (match, prefix: string, token: string) =>
      token.startsWith('[') ? match : `${prefix}${REDACTED}`,
    )
    .replace(QUERY_STRING, `$1?${REDACTED}`)
    .replace(EMAIL_ADDRESS, REDACTED);
  for (const token of tokens) out = out.replaceAll(token, REDACTED);
  return out;
}

function walk(value: unknown, tokens: ReadonlySet<string>): unknown {
  if (typeof value === 'string') return scrubString(value, tokens);
  if (Array.isArray(value)) return value.map((item) => walk(item, tokens));
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !DROPPED_KEYS.has(key.toLowerCase()))
      .map(([key, item]) => [key, walk(item, tokens)]),
  );
}

export function scrubEvent<T extends object>(event: T): T {
  const tokens = new Set<string>();
  collectTokens(event, tokens);
  // Same shape as it came in, minus the dropped keys (all of them optional on a Sentry event).
  return walk(event, tokens) as T;
}
