// Checks a running deployment from the outside, signed out (spec 0016). It signs nobody in and,
// without --probe-limits, writes nothing.
//
//   node scripts/smoke.mjs https://staging.brunchsters.com
//   node scripts/smoke.mjs https://staging.brunchsters.com --probe-limits   (staging only)
//
// --probe-limits sends many invite-token lookups, each claiming a different address, and expects
// to be refused anyway: proof that the host overwrites a caller's `x-forwarded-for` (ADR 0013).
// It writes rate-limit rows, and fails against a local server, which trusts the header.
const args = process.argv.slice(2);
const probeLimits = args.includes('--probe-limits');
const given = args.find((arg) => !arg.startsWith('--'));

if (given === undefined) {
  console.error('Usage: node scripts/smoke.mjs <baseUrl> [--probe-limits]');
  process.exit(2);
}

const base = new URL(given);
const isLocal = ['localhost', '127.0.0.1'].includes(base.hostname);

function call(path, init) {
  return fetch(new URL(path, base), {
    redirect: 'manual',
    signal: AbortSignal.timeout(15_000),
    ...init,
  });
}

async function errorCode(response) {
  const body = await response.json().catch(() => undefined);
  return body?.error?.code;
}

// Each returns the problems it found, or nothing.
const checks = {
  'sign-in page and security headers': async () => {
    const response = await call('/sign-in');
    const header = (name) => response.headers.get(name) ?? '';
    const problems = [];
    if (response.status !== 200) problems.push(`status ${response.status}`);
    if (header('x-content-type-options') !== 'nosniff') problems.push('no nosniff');
    if (header('x-frame-options') !== 'DENY') problems.push('no X-Frame-Options: DENY');
    if (header('referrer-policy') === '') problems.push('no Referrer-Policy');
    if (header('permissions-policy') === '') problems.push('no Permissions-Policy');
    if (!header('content-security-policy').includes("'nonce-")) problems.push('no nonce in CSP');
    if (base.protocol === 'https:' && !isLocal && header('strict-transport-security') === '') {
      problems.push('no Strict-Transport-Security');
    }
    return problems;
  },
  'health route': async () => {
    const response = await call('/api/health');
    const body = await response.text();
    const problems = [];
    if (response.status !== 200) problems.push(`status ${response.status}`);
    if (body !== '{"ok":true}') problems.push('unexpected body');
    if (response.headers.get('set-cookie') !== null) problems.push('sets a cookie');
    return problems;
  },
  'unsigned queue call is refused': async () => {
    const response = await call('/api/inngest?fnId=brunchsters-run-scheduler&stepId=step', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    });
    return response.status === 401 || response.status === 403 ? [] : [`status ${response.status}`];
  },
  'signed-out API call gets the coded 401': async () => {
    const response = await call('/api/v1/brunches');
    const code = await errorCode(response);
    return response.status === 401 && code === 'signed_out'
      ? []
      : [`status ${response.status}, code ${code}`];
  },
};

if (probeLimits) {
  // Twice the per-minute budget and some: whichever window it straddles, one of them overflows.
  checks['rotating addresses are still limited'] = async () => {
    for (let i = 0; i < 65; i += 1) {
      const response = await call(`/api/v1/invites/token/${crypto.randomUUID()}`, {
        headers: { 'x-forwarded-for': `198.51.100.${i}` },
      });
      if (response.status === 429) return [];
    }
    return ['never refused: the server believes the address the caller sends'];
  };
}

let failed = 0;
for (const [name, check] of Object.entries(checks)) {
  let problems;
  try {
    problems = await check();
  } catch (error) {
    problems = [`request failed: ${error.cause?.code ?? error.message}`];
  }
  if (problems.length > 0) failed += 1;
  console.log(
    `${problems.length === 0 ? 'ok  ' : 'FAIL'} ${name}${problems.length > 0 ? `: ${problems.join(', ')}` : ''}`,
  );
}
console.log(failed === 0 ? 'Smoke passed.' : `Smoke FAILED: ${failed} check(s).`);
process.exitCode = failed === 0 ? 0 : 1;
