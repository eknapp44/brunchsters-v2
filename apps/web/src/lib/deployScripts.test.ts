import { spawn } from 'node:child_process';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

// The two deployment scripts (spec 0016), run as they are run by hand. The smoke script is also
// run against the real production build by the gate (`pnpm smoke:local`); here a stand-in server
// shows that each check can fail.

const script = (name: string): string =>
  fileURLToPath(new URL(`../../../../scripts/${name}`, import.meta.url));

function run(args: readonly string[], input = ''): Promise<{ code: number; out: string }> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [...args]);
    let out = '';
    child.stdout.on('data', (chunk: Buffer) => (out += chunk.toString()));
    child.stderr.on('data', (chunk: Buffer) => (out += chunk.toString()));
    child.on('close', (code) => resolve({ code: code ?? 1, out }));
    child.stdin.end(input);
  });
}

const GOOD_HEADERS: Readonly<Record<string, string>> = {
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'permissions-policy': 'camera=()',
  'content-security-policy': "script-src 'nonce-abc'",
};

type Fault = 'none' | 'no-frame-header' | 'health-down' | 'queue-open' | 'api-open';

let server: Server | undefined;

function fakeApp(fault: Fault): Promise<string> {
  server = createServer((request, response) => {
    const url = request.url ?? '';
    if (url === '/sign-in') {
      const headers = { ...GOOD_HEADERS };
      if (fault === 'no-frame-header') delete headers['x-frame-options'];
      response.writeHead(200, headers).end('<html></html>');
    } else if (url === '/api/health') {
      response.writeHead(fault === 'health-down' ? 503 : 200).end('{"ok":true}');
    } else if (url.startsWith('/api/inngest')) {
      response.writeHead(fault === 'queue-open' ? 200 : 401).end('{}');
    } else if (url === '/api/v1/brunches') {
      response.writeHead(fault === 'api-open' ? 200 : 401).end('{"error":{"code":"signed_out"}}');
    } else {
      // The invite lookup, never limited: what a server that trusts the caller looks like.
      response.writeHead(404).end('{}');
    }
  });
  return new Promise((resolve) => {
    server?.listen(0, '127.0.0.1', () => {
      resolve(`http://127.0.0.1:${(server?.address() as AddressInfo).port}`);
    });
  });
}

afterEach(() => {
  server?.close();
});

describe('scripts/smoke.mjs', () => {
  it('passes a healthy deployment', async () => {
    const { code, out } = await run([script('smoke.mjs'), await fakeApp('none')]);
    expect(out).toContain('Smoke passed.');
    expect(code).toBe(0);
  });

  it.each([
    ['no-frame-header', 'no X-Frame-Options'],
    ['health-down', 'status 503'],
    ['queue-open', 'FAIL unsigned queue call'],
    ['api-open', 'FAIL signed-out API call'],
  ] as const)('fails with %s', async (fault, message) => {
    const { code, out } = await run([script('smoke.mjs'), await fakeApp(fault)]);
    expect(out).toContain(message);
    expect(code).toBe(1);
  });

  it('fails the limit probe when a made-up address gets a fresh budget', async () => {
    const { code, out } = await run([script('smoke.mjs'), await fakeApp('none'), '--probe-limits']);
    expect(out).toContain('never refused');
    expect(code).toBe(1);
  });
});

describe('scripts/envCheck.mjs', () => {
  const REQUIRED = [
    'DATABASE_URL',
    'AUTH_SECRET',
    'AUTH_URL',
    'GOOGLE_CLIENT_ID',
    'GOOGLE_CLIENT_SECRET',
    'RESEND_API_KEY',
    'EMAIL_FROM',
    'GOOGLE_PLACES_API_KEY',
    'INNGEST_EVENT_KEY',
    'INNGEST_SIGNING_KEY',
    'INNGEST_SERVE_ORIGIN',
    'SENTRY_DSN',
    'ENABLE_EXPERIMENTAL_COREPACK',
  ];
  // What `vercel env ls` prints around the names.
  const listing = (names: readonly string[]): string =>
    `Vercel CLI 1.0.0\n> Environment Variables found\n\n name   value   environments\n` +
    names.map((name) => ` ${name}   Encrypted   Production   1d ago`).join('\n');

  it('accepts a complete project', async () => {
    const { code, out } = await run([script('envCheck.mjs')], listing(REQUIRED));
    expect(out).toContain('All names match.');
    expect(code).toBe(0);
  });

  it('names a missing variable and one that must not be there', async () => {
    const names = [...REQUIRED.filter((name) => name !== 'SENTRY_DSN'), 'DIRECT_URL'];
    const { code, out } = await run([script('envCheck.mjs')], listing(names));
    expect(out).toContain('Missing: SENTRY_DSN');
    expect(out).toContain('Must not be set in Vercel: DIRECT_URL');
    expect(code).toBe(1);
  });
});
