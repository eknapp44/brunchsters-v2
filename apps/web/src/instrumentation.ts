// Runs once when the server starts. Resolving the config here makes a misconfigured
// production deployment fail at startup, with the missing variable named, instead of
// quietly sending no email until the first invite (ADR 0009).
export async function register(): Promise<void> {
  // Written as a positive check so the Edge build leaves the Node-only imports out.
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { resolveServerConfig } = await import('@/lib/serverConfig');
    resolveServerConfig(process.env);
    const { initSentry } = await import('@/lib/sentry');
    initSentry(process.env);
  }
}

// Next calls this for every error a page, route or action did not handle.
export async function onRequestError(error: unknown): Promise<void> {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { reportError } = await import('@/lib/sentry');
    await reportError(error);
  }
}
