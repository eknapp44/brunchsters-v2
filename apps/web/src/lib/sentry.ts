import * as Sentry from '@sentry/node';
import { scrubEvent } from './sentryScrub';

// Server-side error tracking (spec 0016, ADR 0018). Imported only in the Node runtime, from
// instrumentation.ts. There is no browser SDK, so the Content-Security-Policy is unchanged.
// Without SENTRY_DSN (local, CI) nothing is set up and nothing is sent.

const FLUSH_TIMEOUT_MS = 2000;

export function initSentry(env: Readonly<Record<string, string | undefined>>): void {
  const dsn = env.SENTRY_DSN?.trim();
  if (dsn === undefined || dsn === '') return;

  Sentry.init({
    dsn,
    environment: env.VERCEL_ENV ?? 'local',
    release: env.VERCEL_GIT_COMMIT_SHA,
    // Errors only: a trace carries addresses and costs quota.
    tracesSampleRate: 0,
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      databaseQueryData: false,
      stackFrameVariables: false,
    },
    // The second line of defense, over whatever the settings above let through.
    beforeSend: (event) => scrubEvent(event),
    // Console lines can hold anything that was logged.
    beforeBreadcrumb: (breadcrumb) =>
      breadcrumb.category === 'console' ? null : scrubEvent(breadcrumb),
  });
}

// An error nothing handled while answering a request. Awaited, because a serverless function is
// frozen once it has answered and an unsent event would be lost.
export async function reportError(error: unknown): Promise<void> {
  if (!Sentry.isInitialized()) return;
  Sentry.captureException(error);
  await Sentry.flush(FLUSH_TIMEOUT_MS);
}
