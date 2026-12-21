// Runs the smoke script against the production build on this machine (`CI=true pnpm build`
// first; local Supabase running). Starts the server, checks it, stops it.
//
//   pnpm smoke:local
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const PORT = 3199;
const url = `http://localhost:${PORT}`;
const web = fileURLToPath(new URL('../apps/web/', import.meta.url));

if (!existsSync(`${web}.next/BUILD_ID`)) {
  console.error('No production build. Run `CI=true pnpm build` first.');
  process.exit(2);
}

const next = createRequire(`${web}package.json`).resolve('next/dist/bin/next');
const server = spawn(process.execPath, [next, 'start', '-p', String(PORT)], {
  cwd: web,
  stdio: ['ignore', 'ignore', 'inherit'],
  // Over .env.local: nothing is emailed or queued, and a signing key makes the queue route
  // behave as a deployed one does.
  env: {
    ...process.env,
    AUTH_URL: url,
    RESEND_API_KEY: '',
    INNGEST_DEV: '',
    INNGEST_EVENT_KEY: '',
    INNGEST_SIGNING_KEY: 'signkey-test-0000',
  },
});

async function waitForServer() {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (server.exitCode !== null) throw new Error('The server stopped while starting.');
    try {
      await fetch(`${url}/sign-in`, { signal: AbortSignal.timeout(2000) });
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }
  throw new Error('The server did not answer in 30 seconds.');
}

let code = 1;
try {
  await waitForServer();
  const smoke = spawn(
    process.execPath,
    [fileURLToPath(new URL('smoke.mjs', import.meta.url)), url],
    {
      stdio: 'inherit',
    },
  );
  code = await new Promise((resolve) => smoke.on('close', resolve));
} catch (error) {
  console.error(error.message);
} finally {
  server.kill();
}
process.exit(code ?? 1);
