import { NextResponse } from 'next/server';
import { apiError } from '@/lib/apiErrorResponse';
import { db } from '@/lib/db';

// What the uptime monitor and the smoke script call (spec 0016): can this deployment reach its
// database. Public, so it says nothing else: no version, host, table or error text.
//
// No rate limit, on purpose (ADR 0013 limits writes, mail and paid calls): the limiter's counters
// live in this same database, so limiting would cost as much as the one query it protects, and
// would fail exactly when the answer matters.
export const dynamic = 'force-dynamic';

const TIMEOUT_MS = 1000;

async function pingDatabase(): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error('The database did not answer in time')), TIMEOUT_MS);
  });
  try {
    await Promise.race([db.$queryRaw`SELECT 1`, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

export async function GET(): Promise<NextResponse> {
  try {
    await pingDatabase();
  } catch (cause) {
    console.error('health: the database is unreachable', cause);
    return apiError({ code: 'unavailable', status: 503, message: 'Temporarily unavailable' });
  }
  return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } });
}
