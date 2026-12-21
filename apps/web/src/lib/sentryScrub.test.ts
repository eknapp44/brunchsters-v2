import { describe, expect, it } from 'vitest';
import { scrubEvent } from './sentryScrub';

const TOKEN = '3f2b8c1a-9d4e-4f6a-b7c2-1e5d8a9f0b3c';
const SECRET_QUERY = 'callbackUrl=s3cret-query';
const BODY = 's3cret-body';
const EMAIL = 'friend@example.com';

// Shaped like a real failure on an invite route, with the sensitive values planted in every
// place Sentry might carry them.
const EVENT = {
  transaction: `GET /invite/${TOKEN}`,
  message: `Lookup of ${TOKEN} failed for ${EMAIL}`,
  request: {
    url: `https://staging.example.com/api/v1/invites/token/${TOKEN}/respond?${SECRET_QUERY}`,
    query_string: SECRET_QUERY,
    data: { note: BODY },
    cookies: { session: 's3cret-cookie' },
    headers: {
      referer: `https://staging.example.com/invite/${TOKEN}`,
      authorization: 'Bearer s3cret-header',
    },
  },
  user: { email: EMAIL, ip_address: '203.0.113.9' },
  breadcrumbs: [{ category: 'http', data: { url: `/invite/${TOKEN}` }, message: BODY }],
  contexts: { nextjs: { request_path: `/invite/${TOKEN}?${SECRET_QUERY}` } },
  exception: {
    values: [
      {
        type: 'Error',
        value: `No invite for token ${TOKEN} at /sign-in?${SECRET_QUERY}`,
        stacktrace: { frames: [{ filename: 'app/invite/[token]/page.js', vars: { BODY } }] },
      },
    ],
  },
};

describe('scrubEvent', () => {
  const scrubbed = scrubEvent(EVENT);
  const sent = JSON.stringify(scrubbed);

  it.each([
    ['the invite token', TOKEN],
    ['a query value', 's3cret-query'],
    ['a cookie', 's3cret-cookie'],
    ['an authorization header', 's3cret-header'],
    ['an email address', EMAIL],
    ['an address of the caller', '203.0.113.9'],
  ])('never sends %s', (_name, secret) => {
    expect(sent).not.toContain(secret);
  });

  it('drops request bodies and frame variables', () => {
    expect(scrubbed.request).not.toHaveProperty('data');
    expect(scrubbed.exception.values[0]?.stacktrace.frames[0]).not.toHaveProperty('vars');
  });

  it('redacts a junk path segment without erasing that text everywhere else', () => {
    expect(scrubEvent({ url: '/invite/abc', message: 'abc is not a token' })).toEqual({
      url: '/invite/[redacted]',
      message: 'abc is not a token',
    });
  });

  it('keeps what is needed to find the fault', () => {
    expect(scrubbed.exception.values[0]?.type).toBe('Error');
    expect(scrubbed.exception.values[0]?.stacktrace.frames[0]?.filename).toBe(
      'app/invite/[token]/page.js',
    );
    expect(scrubbed.request.url).toBe(
      'https://staging.example.com/api/v1/invites/token/[redacted]/respond?[redacted]',
    );
  });
});
