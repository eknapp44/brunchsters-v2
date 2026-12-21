import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const queryRaw = vi.fn();
vi.mock('@/lib/db', () => ({ db: { $queryRaw: queryRaw } }));

const { GET } = await import('./route');

describe('GET /api/health', () => {
  beforeEach(() => {
    queryRaw.mockReset();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('answers ok, uncached, when the database answers', async () => {
    queryRaw.mockResolvedValue([{ '?column?': 1 }]);

    const response = await GET();

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(await response.json()).toEqual({ ok: true });
  });

  it('answers a coded 503 that reveals nothing when the database fails', async () => {
    queryRaw.mockRejectedValue(new Error('connect ECONNREFUSED db.internal:5432'));

    const response = await GET();

    expect(response.status).toBe(503);
    const body = await response.text();
    expect(JSON.parse(body)).toMatchObject({ error: { code: 'unavailable' } });
    expect(body).not.toMatch(/db\.internal|ECONNREFUSED/);
  });

  it('gives up after a second when the database hangs', async () => {
    vi.useFakeTimers();
    queryRaw.mockReturnValue(new Promise(() => {}));

    const pending = GET();
    await vi.advanceTimersByTimeAsync(1000);

    expect((await pending).status).toBe(503);
  });
});
