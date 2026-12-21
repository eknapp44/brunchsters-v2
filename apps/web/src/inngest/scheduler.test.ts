import { ok } from 'neverthrow';
import { describe, expect, it, vi } from 'vitest';

// What one scheduler run costs on the queue (spec 0016): Inngest counts the run and each step,
// and the cron fires every 15 minutes in every environment whether or not anything is due.

const completePastBrunches = vi.fn();
const claimDeadlineReminders = vi.fn();
const sendDeadlineReminder = vi.fn();

vi.mock('@brunchsters/core', () => ({
  completePastBrunches,
  claimDeadlineReminders,
  sendDeadlineReminder,
}));
vi.mock('@/lib/db', () => ({ db: {} }));
vi.mock('@/lib/services', () => ({ getAppUrl: () => '', getEmailService: () => ({}) }));
vi.mock('./client', () => ({
  inngest: { createFunction: (options: unknown, handler: unknown) => ({ options, handler }) },
}));

const { runSchedulerFunction } = await import('./functions');

type Handler = (input: {
  event: { data: unknown };
  step: { run: (name: string, work: () => unknown) => Promise<unknown> };
}) => Promise<unknown>;

async function runScheduler(): Promise<{ steps: string[]; result: unknown }> {
  const steps: string[] = [];
  const { handler } = runSchedulerFunction as unknown as { handler: Handler };
  const result = await handler({
    event: { data: {} },
    step: {
      run: async (name, work) => {
        steps.push(name);
        // As Inngest does: step output is stored as JSON.
        return JSON.parse(JSON.stringify(await work())) as unknown;
      },
    },
  });
  return { steps, result };
}

describe('run-scheduler', () => {
  it('costs one step when nothing is due', async () => {
    completePastBrunches.mockResolvedValue(ok({ completed: 0 }));
    claimDeadlineReminders.mockResolvedValue(ok([]));
    vi.spyOn(console, 'info').mockImplementation(() => {});

    const { steps, result } = await runScheduler();

    expect(steps).toEqual(['run-clock-jobs']);
    expect(result).toEqual({ completed: 0, reminded: 0 });
  });

  it('sends each due reminder in its own step, with the moment the claim used', async () => {
    completePastBrunches.mockResolvedValue(ok({ completed: 1 }));
    const deadline = new Date('2027-01-02T10:00:00.000Z');
    claimDeadlineReminders.mockResolvedValue(ok([{ brunchId: 'b1', deadline }]));
    sendDeadlineReminder.mockResolvedValue(ok({}));
    vi.spyOn(console, 'info').mockImplementation(() => {});

    const { steps, result } = await runScheduler();

    expect(steps).toEqual(['run-clock-jobs', `remind-b1-${deadline.toISOString()}`]);
    expect(result).toEqual({ completed: 1, reminded: 1 });
    const claimedAt = claimDeadlineReminders.mock.calls.at(-1)?.[0].now as Date;
    expect(sendDeadlineReminder.mock.calls[0]?.[0]).toMatchObject({ deadline, now: claimedAt });
  });
});
