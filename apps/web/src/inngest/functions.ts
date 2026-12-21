import {
  markCancelNoticeSent,
  notifyBrunchCancelled,
  notifyBrunchConfirmed,
  notifyBrunchReinstated,
  notifyHostOfReply,
  notifyHostOfSuggestion,
  notifyHostOfVote,
  claimDeadlineReminders,
  completePastBrunches,
  notifyInvited,
  pruneNotifications,
  pruneRateLimitBuckets,
  recordInviteEmailFailed,
  resolveBackOnNotice,
  resolveCancelNotice,
  resolveConfirmationRecipients,
  sendBackOnEmail,
  sendCancelledEmail,
  sendConfirmationEmail,
  sendDeadlineReminder,
  sendInviteEmail,
  type ConfirmationRecipient,
  type NoticeBrunchSummary,
} from '@brunchsters/core';
import {
  CANCEL_NOTICE_HOLD_SECONDS,
  type BrunchId,
  type Email,
  type InviteId,
  type UserId,
} from '@brunchsters/shared';
import { NonRetriableError } from 'inngest';
import { z } from 'zod';
import { db } from '@/lib/db';
import { getAppUrl, getEmailService } from '@/lib/services';
import { inngest } from './client';
import {
  BACK_ON_EMAIL_EVENTS,
  CANCELLED_EMAIL_EVENTS,
  CONFIRMED_EMAIL_EVENTS,
  CONFIRMED_NOTIFICATION_EVENTS,
  HOST_NOTIFICATION_EVENTS,
  INVITE_EMAIL_EVENTS,
  INVITED_NOTIFICATION_EVENTS,
  PRUNE_NOTIFICATIONS_CRON,
  PRUNE_RATE_LIMITS_CRON,
  SCHEDULER_CRON,
  SCHEDULER_TICK_EVENT,
} from './events';
import { readTickScope } from './tickScope';
import { unwrapForQueue } from './unwrapForQueue';

const MAX_CONCURRENT_INVITE_EMAILS = 5;

// Event payloads carry ids only. Validating them here means a malformed event fails once,
// permanently, instead of being retried against a handler that can never succeed.
const inviteEventSchema = z.object({ inviteId: z.uuid() });
const brunchEventSchema = z.object({ brunchId: z.uuid() });
const cancelledEventSchema = z.object({ brunchId: z.uuid(), cancelledAt: z.iso.datetime() });
const rsvpEventSchema = z.object({ brunchId: z.uuid(), viewerId: z.uuid() });
const voteEventSchema = z.object({ brunchId: z.uuid(), voterId: z.uuid() });
const suggestionEventSchema = z.object({ suggestionId: z.uuid() });

function parseEventData<T>(params: { readonly schema: z.ZodType<T>; readonly data: unknown }): T {
  const parsed = params.schema.safeParse(params.data);
  if (!parsed.success) {
    throw new NonRetriableError(`Malformed event payload: ${parsed.error.message}`);
  }
  return parsed.data;
}

// The invite email, on first send and on resend. The handler re-reads the invite, so a
// revoked, expired or re-tokened invite is handled there, not here.
export const sendInviteEmailFunction = inngest.createFunction(
  {
    id: 'send-invite-email',
    triggers: INVITE_EMAIL_EVENTS.map((event) => ({ event })),
    // A host can invite 50 people in one request, which queues 50 runs at once. Without a
    // limit they all call back into the app together, each opening a database connection
    // and a request to the email provider; a few at a time is plenty for an email.
    concurrency: MAX_CONCURRENT_INVITE_EMAILS,
    // The email failed for good: the address was refused, or the provider kept failing until the
    // retries ran out. The host is told in their inbox and the invite list says so (spec 0015). A
    // person who switched the email off never gets here: that is a skip, which succeeds.
    onFailure: async ({ event, step }) => {
      const { inviteId } = parseEventData({
        schema: inviteEventSchema,
        data: event.data.event.data,
      });
      await step.run('record-invite-email-failed', async () =>
        unwrapForQueue({
          result: await recordInviteEmailFailed({ inviteId: inviteId as InviteId }, { db }),
          step: 'record-invite-email-failed',
        }),
      );
    },
  },
  async ({ event, step }) => {
    const { inviteId } = parseEventData({ schema: inviteEventSchema, data: event.data });

    return step.run('send-invite-email', async () =>
      unwrapForQueue({
        result: await sendInviteEmail(
          { inviteId: inviteId as InviteId },
          { db, emailService: getEmailService(), appUrl: getAppUrl() },
        ),
        step: 'send-invite-email',
      }),
    );
  },
);

// One email per recipient, each its own step: when the provider fails for one person,
// only that email is retried, and the people already emailed are not emailed again.
export const sendBrunchConfirmedEmailsFunction = inngest.createFunction(
  {
    id: 'send-brunch-confirmed-emails',
    triggers: CONFIRMED_EMAIL_EVENTS.map((event) => ({ event })),
  },
  async ({ event, step }) => {
    const { brunchId } = parseEventData({ schema: brunchEventSchema, data: event.data });

    // Step output is stored by Inngest as JSON, so the time travels as an ISO string, and it holds
    // ids, never an invite token: each recipient's step reads the token itself when it sends.
    const plan = await step.run('resolve-recipients', async () => {
      const { brunch, recipients } = unwrapForQueue({
        result: await resolveConfirmationRecipients({ brunchId: brunchId as BrunchId }, { db }),
        step: 'resolve-recipients',
      });
      return { brunch: { ...brunch, scheduledAt: brunch.scheduledAt.toISOString() }, recipients };
    });

    const brunch = {
      ...plan.brunch,
      brunchId: brunchId as BrunchId,
      scheduledAt: new Date(plan.brunch.scheduledAt),
    };
    const outcomes: Record<string, string> = {};
    for (const recipient of plan.recipients) {
      const stepName = `email-${recipient.key}`;
      outcomes[recipient.key] = await step.run(stepName, async () =>
        unwrapForQueue({
          result: await sendConfirmationEmail(
            {
              brunch,
              recipient: {
                key: recipient.key,
                email: recipient.email as Email,
                name: recipient.name,
                destination:
                  recipient.destination.kind === 'invite'
                    ? { kind: 'invite', inviteId: recipient.destination.inviteId as InviteId }
                    : { kind: 'brunch' },
              },
            },
            { db, emailService: getEmailService(), appUrl: getAppUrl() },
          ),
          step: stepName,
        }),
      );
    }

    return { recipients: plan.recipients.length, outcomes };
  },
);

// Step output is stored by Inngest as JSON, so a time travels as a string and a missing value is a
// missing key (the shapes below are what a step hands back, not what core returns).
type StepNoticeBrunch = {
  readonly brunchId: BrunchId;
  readonly title: string;
  readonly hostName: string;
  readonly plan?: {
    readonly placeName: string;
    readonly scheduledAt: string;
    readonly timezone: string;
  };
};

function toStepBrunch(brunch: NoticeBrunchSummary): StepNoticeBrunch {
  return {
    brunchId: brunch.brunchId,
    title: brunch.title,
    hostName: brunch.hostName,
    ...(brunch.plan === undefined
      ? {}
      : { plan: { ...brunch.plan, scheduledAt: brunch.plan.scheduledAt.toISOString() } }),
  };
}

function fromStepBrunch(brunch: StepNoticeBrunch): NoticeBrunchSummary {
  return {
    brunchId: brunch.brunchId,
    title: brunch.title,
    hostName: brunch.hostName,
    plan:
      brunch.plan === undefined
        ? undefined
        : { ...brunch.plan, scheduledAt: new Date(brunch.plan.scheduledAt) },
  };
}

type StepRecipient = {
  readonly key: string;
  readonly email: string;
  readonly name?: string;
  readonly destination:
    | { readonly kind: 'brunch' }
    | { readonly kind: 'invite'; readonly inviteId: string };
};

// A recipient as the queue stores it: only the invite's id, never a token (ADR 0009).
function toRecipient(recipient: StepRecipient): ConfirmationRecipient {
  return {
    key: recipient.key,
    email: recipient.email as Email,
    name: recipient.name,
    destination:
      recipient.destination.kind === 'invite'
        ? { kind: 'invite', inviteId: recipient.destination.inviteId as InviteId }
        : { kind: 'brunch' },
  };
}

// "Sam called it off" (spec 0013, ADR 0015). The host can change their mind, so nothing is said
// for a hold after the cancellation: the function sleeps until `cancelledAt` plus the hold (a
// moment fixed by the event, so a retry or replay never waits longer), then reads the brunch again
// and speaks only if THIS cancellation still stands. Bringing it back inside the hold, or calling
// it off a second time, ends this run without a word. It claims the notice before sending, so a
// bring-back that arrives while the emails go out still knows people were told. One email per
// recipient, each its own step: a failure retries only that person.
export const sendBrunchCancelledEmailsFunction = inngest.createFunction(
  {
    id: 'send-brunch-cancelled-emails',
    triggers: CANCELLED_EMAIL_EVENTS.map((event) => ({ event })),
  },
  async ({ event, step }) => {
    const data = parseEventData({ schema: cancelledEventSchema, data: event.data });
    const brunchId = data.brunchId as BrunchId;
    const cancelledAt = new Date(data.cancelledAt);

    await step.sleepUntil(
      'hold-for-bring-back',
      new Date(cancelledAt.getTime() + CANCEL_NOTICE_HOLD_SECONDS * 1000),
    );

    const plan = await step.run('resolve-recipients', async () => {
      const resolved = unwrapForQueue({
        result: await resolveCancelNotice({ brunchId, cancelledAt }, { db }),
        step: 'resolve-recipients',
      });
      if (resolved.kind === 'stop') return resolved;
      return {
        kind: 'send' as const,
        brunch: toStepBrunch(resolved.brunch),
        recipients: resolved.recipients,
      };
    });
    if (plan.kind === 'stop') return { recipients: 0, stopped: plan.reason };

    const claimed = await step.run('claim-notice', async () =>
      unwrapForQueue({
        result: await markCancelNoticeSent({ brunchId, cancelledAt }, { db }),
        step: 'claim-notice',
      }),
    );
    if (!claimed.marked) return { recipients: 0, stopped: 'superseded' };

    // The in-app rows for the same people, written once the notice is claimed so a brunch brought
    // back inside the hold writes none (spec 0015). Keyed by the cancellation, so a retry writes
    // each row once. Before the emails: one failing address must not hold the inbox back.
    const inbox = await step.run('write-inbox-rows', async () =>
      unwrapForQueue({
        result: await notifyBrunchCancelled({ brunchId, cancelledAt }, { db }),
        step: 'write-inbox-rows',
      }),
    );

    const brunch = fromStepBrunch(plan.brunch);
    const outcomes: Record<string, string> = {};
    for (const recipient of plan.recipients) {
      const stepName = `email-${recipient.key}`;
      outcomes[recipient.key] = await step.run(stepName, async () =>
        unwrapForQueue({
          result: await sendCancelledEmail(
            { brunch, cancelledAt, recipient: toRecipient(recipient) },
            { db, emailService: getEmailService(), appUrl: getAppUrl() },
          ),
          step: stepName,
        }),
      );
    }

    return { recipients: plan.recipients.length, outcomes, inboxRows: inbox.written };
  },
);

// "It's back on" (spec 0013): sent only to people who were told it was off. The decision is made by
// reading the brunch (`resolveBackOnNotice`), not carried by the event, so a bring-back inside the
// hold, a second cancellation, or a deleted brunch all end here quietly.
export const sendBrunchBackOnEmailsFunction = inngest.createFunction(
  {
    id: 'send-brunch-back-on-emails',
    triggers: BACK_ON_EMAIL_EVENTS.map((event) => ({ event })),
  },
  async ({ event, step }) => {
    const brunchId = parseEventData({ schema: brunchEventSchema, data: event.data })
      .brunchId as BrunchId;

    const plan = await step.run('resolve-recipients', async () => {
      const resolved = unwrapForQueue({
        result: await resolveBackOnNotice({ brunchId }, { db }),
        step: 'resolve-recipients',
      });
      if (resolved.kind === 'stop') return resolved;
      return {
        kind: 'send' as const,
        brunch: toStepBrunch(resolved.brunch),
        cancelledAt: resolved.cancelledAt.toISOString(),
        recipients: resolved.recipients,
      };
    });
    if (plan.kind === 'stop') return { recipients: 0, stopped: plan.reason };

    const brunch = fromStepBrunch(plan.brunch);
    const cancelledAt = new Date(plan.cancelledAt);

    // Only reached when people were told it was off (the stop above covers the rest), so the inbox
    // says the same (spec 0015). Keyed by the cancellation it undoes.
    const inbox = await step.run('write-inbox-rows', async () =>
      unwrapForQueue({
        result: await notifyBrunchReinstated({ brunchId, cancelledAt }, { db }),
        step: 'write-inbox-rows',
      }),
    );

    const outcomes: Record<string, string> = {};
    for (const recipient of plan.recipients) {
      const stepName = `email-${recipient.key}`;
      outcomes[recipient.key] = await step.run(stepName, async () =>
        unwrapForQueue({
          result: await sendBackOnEmail(
            { brunch, cancelledAt, recipient: toRecipient(recipient) },
            { db, emailService: getEmailService(), appUrl: getAppUrl() },
          ),
          step: stepName,
        }),
      );
    }

    return { recipients: plan.recipients.length, outcomes, inboxRows: inbox.written };
  },
);

// The host's inbox (spec 0015, ADR 0017): a reply, a vote or a suggestion becomes a row for the host.
// One function for the family because each case is a few lines over a core function that does the
// work (who, whether, the words); the event name says which. Replies and votes coalesce into one
// row per brunch, so a burst of ten is a count of ten, not ten rows.
export const writeHostNotificationsFunction = inngest.createFunction(
  {
    id: 'write-host-notifications',
    triggers: HOST_NOTIFICATION_EVENTS.map((event) => ({ event })),
  },
  async ({ event, step }) => {
    const run = async (result: () => Promise<{ written: number }>) =>
      step.run('write-notification', result);

    // These functions subscribe by name (events.ts); the client has no per-event types.
    const eventName: string = event.name;
    switch (eventName) {
      case 'attendee/rsvp.received':
      case 'attendee/rsvp.changed': {
        const data = parseEventData({ schema: rsvpEventSchema, data: event.data });
        return run(async () =>
          unwrapForQueue({
            result: await notifyHostOfReply(
              { brunchId: data.brunchId as BrunchId, actorId: data.viewerId as UserId },
              { db },
            ),
            step: 'write-notification',
          }),
        );
      }
      case 'vote/cast':
      case 'vote/changed': {
        const data = parseEventData({ schema: voteEventSchema, data: event.data });
        return run(async () =>
          unwrapForQueue({
            result: await notifyHostOfVote(
              { brunchId: data.brunchId as BrunchId, actorId: data.voterId as UserId },
              { db },
            ),
            step: 'write-notification',
          }),
        );
      }
      case 'suggestion/invite':
      case 'suggestion/location':
      case 'suggestion/time': {
        const data = parseEventData({ schema: suggestionEventSchema, data: event.data });
        const kind =
          eventName === 'suggestion/invite'
            ? 'invite'
            : eventName === 'suggestion/time'
              ? 'time'
              : 'location';
        return run(async () =>
          unwrapForQueue({
            result: await notifyHostOfSuggestion({ kind, suggestionId: data.suggestionId }, { db }),
            step: 'write-notification',
          }),
        );
      }
      default:
        throw new NonRetriableError(`Unexpected event for the host's inbox: ${eventName}`);
    }
  },
);

// "Brunch is on" in the inbox of everyone in the brunch but the host. Its own function, not a step
// of the confirmation email: it needs no hold and no claim, and one failing address must not
// withhold it.
export const writeConfirmedNotificationsFunction = inngest.createFunction(
  {
    id: 'write-confirmed-notifications',
    triggers: CONFIRMED_NOTIFICATION_EVENTS.map((event) => ({ event })),
  },
  async ({ event, step }) => {
    const { brunchId } = parseEventData({ schema: brunchEventSchema, data: event.data });
    return step.run('write-notifications', async () =>
      unwrapForQueue({
        result: await notifyBrunchConfirmed({ brunchId: brunchId as BrunchId }, { db }),
        step: 'write-notifications',
      }),
    );
  },
);

// "{Host} wants you at brunch" for an invited person who already has an account. A first send, a
// resend and an approved suggestion all arrive here; the row is keyed by the invite, so only the
// first writes anything.
export const writeInviteNotificationFunction = inngest.createFunction(
  {
    id: 'write-invite-notification',
    triggers: INVITED_NOTIFICATION_EVENTS.map((event) => ({ event })),
  },
  async ({ event, step }) => {
    const { inviteId } = parseEventData({ schema: inviteEventSchema, data: event.data });
    return step.run('write-notification', async () =>
      unwrapForQueue({
        result: await notifyInvited({ inviteId: inviteId as InviteId }, { db }),
        step: 'write-notification',
      }),
    );
  },
);

// Rate-limit counters are operational data with a two-day retention (ADR 0013). Daily, at an hour
// nobody is planning brunch. A failure throws so Inngest retries it; nothing depends on it running
// at an exact time, because a limiter only ever reads the current window.
export const pruneRateLimitsFunction = inngest.createFunction(
  { id: 'prune-rate-limits', triggers: [{ cron: PRUNE_RATE_LIMITS_CRON }] },
  async ({ step }) =>
    step.run('prune-rate-limit-buckets', async () => {
      const result = await pruneRateLimitBuckets({ now: new Date() }, { db });
      if (result.isErr()) {
        throw new Error('Pruning rate-limit counters failed', { cause: result.error.cause });
      }
      return result.value;
    }),
);

// The clock's work (spec 0015 M7, ADR 0017), every 15 minutes: confirmed brunches six hours past their
// time become completed, then voting deadlines inside the next 24 hours are claimed and each claimed
// brunch gets one reminder. The claim is a conditional update, so a run that overlaps another, or a
// retry, reminds once; each brunch is its own step, so one failing send is retried alone. A tick
// event runs the same work on demand, for one brunch if it says which.
export const runSchedulerFunction = inngest.createFunction(
  {
    id: 'run-scheduler',
    triggers: [{ cron: SCHEDULER_CRON }, { event: SCHEDULER_TICK_EVENT }],
  },
  async ({ event, step }) => {
    // A cron run carries no data; a tick may name a brunch, and one that is not understood is refused.
    const { brunchId } = readTickScope(event.data);
    const scoped = brunchId === undefined ? {} : { brunchId: brunchId as BrunchId };

    // The clock's work is one step: every run costs executions on the queue's free allowance
    // whether or not anything is due, so an idle run is one run and one step (spec 0016). Both
    // jobs are conditional updates, so a retry that runs the step again changes nothing twice.
    // The moment is step output, so the reminders below use the same one across retries.
    const { nowIso, completed, due } = await step.run('run-clock-jobs', async () => {
      const at = new Date();
      const finished = unwrapForQueue({
        result: await completePastBrunches({ now: at, ...scoped }, { db }),
        step: 'complete-past-brunches',
      });
      const claimed = unwrapForQueue({
        result: await claimDeadlineReminders({ now: at, ...scoped }, { db }),
        step: 'claim-deadline-reminders',
      });
      return {
        nowIso: at.toISOString(),
        completed: finished.completed,
        // Step output is JSON: the deadline travels as an ISO string.
        due: claimed.map((reminder) => ({
          brunchId: reminder.brunchId,
          deadline: reminder.deadline.toISOString(),
        })),
      };
    });
    const now = new Date(nowIso);

    for (const reminder of due) {
      await step.run(`remind-${reminder.brunchId}-${reminder.deadline}`, async () =>
        unwrapForQueue({
          result: await sendDeadlineReminder(
            { brunchId: reminder.brunchId, deadline: new Date(reminder.deadline), now },
            { db, emailService: getEmailService(), appUrl: getAppUrl() },
          ),
          step: 'send-deadline-reminder',
        }),
      );
    }

    console.info(
      JSON.stringify({
        job: 'run-scheduler',
        now: nowIso,
        brunchId: brunchId ?? 'all',
        completed,
        reminded: due.length,
      }),
    );
    return { completed, reminded: due.length };
  },
);

// Read notifications are deleted 60 days after they were read, unread ones 90 days after their last
// event (ADR 0017): they are an ephemeral view, not a record.
export const pruneNotificationsFunction = inngest.createFunction(
  { id: 'prune-notifications', triggers: [{ cron: PRUNE_NOTIFICATIONS_CRON }] },
  async ({ step }) =>
    step.run('prune-notifications', async () =>
      unwrapForQueue({
        result: await pruneNotifications({ now: new Date() }, { db }),
        step: 'prune-notifications',
      }),
    ),
);

export const functions = [
  sendInviteEmailFunction,
  sendBrunchConfirmedEmailsFunction,
  sendBrunchCancelledEmailsFunction,
  sendBrunchBackOnEmailsFunction,
  writeHostNotificationsFunction,
  writeConfirmedNotificationsFunction,
  writeInviteNotificationFunction,
  pruneRateLimitsFunction,
  runSchedulerFunction,
  pruneNotificationsFunction,
];
