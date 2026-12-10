import { render } from '@react-email/components';
import type { FeedbackReminderDelivery } from '@prisma/client';
import { setTimeout as delay } from 'node:timers/promises';
import { getActiveDesigns } from '@/designs/registry';
import FeedbackReminderEmail from '@/emails/feedback-reminder';
import { getSurveyDesigns } from './design-survey-access';
import { sendEmail } from './email';
import { FEEDBACK_INBOX_PATH, feedbackJobScope } from './feedback-inbox';
import { discoverFeedbackReminders } from './feedback-reminder-discovery';
import { prisma } from './prisma';

const LEASE_MS = 3 * 60_000;
const RETRY_LIMIT_MS = 20 * 60 * 60_000;
const UNSENT_DIGEST_LIMIT_MS = 12 * 60 * 60_000;
const MIN_SEND_INTERVAL_MS = 600;
const MAX_ATTEMPTS = 5;

async function deliver(reminder: FeedbackReminderDelivery, clock: () => Date, inboxUrl: string, send: typeof sendEmail) {
  const now = clock();
  const leaseUntil = new Date(now.getTime() + LEASE_MS);
  const claim = await prisma.feedbackReminderDelivery.updateMany({
    where: {
      id: reminder.id, status: 'PENDING', attempts: reminder.attempts, nextAttemptAt: { lte: now },
      OR: [{ leaseUntil: null }, { leaseUntil: { lte: now } }],
    },
    data: { leaseUntil },
  });
  if (!claim.count) return 'unclaimed';

  const where = { id: reminder.id, leaseUntil };
  const attempted = reminder.firstAttemptAt !== null;
  async function finish(status: 'SENT' | 'FAILED' | 'CANCELLED', releaseJobs = false, expired = false) {
    await prisma.$transaction(async tx => {
      const result = await tx.feedbackReminderDelivery.updateMany({
        where, data: { status, leaseUntil: null, recipientEmail: null, html: null, subject: null },
      });
      if (result.count && releaseJobs) {
        await tx.designJob.updateMany({ where: { feedbackDeliveryId: reminder.id }, data: { feedbackDeliveryId: null } });
      }
    });
    if (status === 'FAILED') console.error('[FeedbackReminders] Delivery needs review', reminder.id);
    return expired ? 'expired' : status;
  }
  // Before the first attempt, nextAttemptAt is the original queue time.
  if (!attempted && reminder.frequency !== 'EVERY_JOB' && now.getTime() - reminder.nextAttemptAt.getTime() >= UNSENT_DIGEST_LIMIT_MS) {
    return finish('CANCELLED', false, true);
  }
  if (reminder.attempts >= MAX_ATTEMPTS || (reminder.firstAttemptAt && now.getTime() - reminder.firstAttemptAt.getTime() >= RETRY_LIMIT_MS)) {
    return finish('FAILED');
  }

  const user = await prisma.user.findUnique({
    where: { id: reminder.recipientId },
    select: {
      email: true, emailVerified: true, organizationId: true, feedbackEmailFrequency: true,
      organization: { select: { isActive: true } },
    },
  });
  if (!user?.emailVerified || !user.organizationId || !user.organization?.isActive || user.feedbackEmailFrequency !== reminder.frequency) {
    return attempted ? finish('FAILED') : finish('CANCELLED', true);
  }

  const designs = await getSurveyDesigns(user.organizationId);
  const names = new Map(designs.map(design => [design.id, design.name]));
  const eligible = {
    ...feedbackJobScope([...names.keys()]),
    feedbackDeliveryId: reminder.id, feedbackArchivedAt: null,
    owningOrganizationId: user.organizationId, creatorId: reminder.recipientId,
  };
  const count = await prisma.designJob.count({ where: eligible });
  const total = await prisma.designJob.count({ where: { feedbackDeliveryId: reminder.id } });
  if (attempted && (count !== total || !count || user.email !== reminder.recipientEmail)) return finish('FAILED');
  if (!count) return finish('CANCELLED', true);

  const subject = reminder.subject ?? (count === 1 ? 'Feedback on a recent splint design' : `Feedback on ${count} recent splint designs`);
  let html = reminder.html;
  if (!html) {
    const jobs = await prisma.designJob.findMany({
      where: eligible,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 20,
      select: { id: true, designId: true, objectId: true, createdAt: true },
    });
    html = await render(FeedbackReminderEmail({
      inboxUrl, count, subject,
      jobs: jobs.flatMap(job => {
        const name = names.get(job.designId);
        return name
          ? [{ id: job.id, objectId: job.objectId, designName: name, createdAt: job.createdAt }]
          : [];
      }),
    }));
  }

  const prepared = await prisma.$transaction(async tx => {
    // Freeze the payload before calling Resend so a retry uses the same body and key.
    const result = await tx.feedbackReminderDelivery.updateMany({
      where,
      data: { attempts: { increment: 1 }, firstAttemptAt: reminder.firstAttemptAt ?? now, recipientEmail: user.email, subject, html },
    });
    if (result.count && !attempted && count !== total) {
      await tx.designJob.updateMany({
        where: { feedbackDeliveryId: reminder.id, NOT: eligible },
        data: { feedbackDeliveryId: null },
      });
    }
    return result.count > 0;
  });
  if (!prepared) return 'unclaimed';

  try {
    const result = await send({
      to: user.email, subject, html, idempotencyKey: `splint-feedback/${reminder.id}`,
      auditContext: { targetUserId: reminder.recipientId, organizationId: user.organizationId },
    });
    if (!result?.id) throw new Error('Email provider did not accept the message');
  } catch {
    if (reminder.attempts + 1 >= MAX_ATTEMPTS) return finish('FAILED');
    await prisma.feedbackReminderDelivery.updateMany({
      where, data: { leaseUntil: null, nextAttemptAt: new Date(clock().getTime() + 5 * 60_000 * 3 ** reminder.attempts) },
    });
    return 'retry';
  }
  return finish('SENT');
}

export async function runFeedbackReminders({
  launch, baseUrl, clock = () => new Date(), now = clock(), send = sendEmail,
}: {
  launch: Date; baseUrl: string; clock?: () => Date; now?: Date; send?: typeof sendEmail;
}) {
  if (now < launch) return { enabled: true, processed: 0 };
  const inboxUrl = new URL(FEEDBACK_INBOX_PATH, baseUrl).toString();
  const designIds = getActiveDesigns().filter(design => design.category === 'splint').map(design => design.id);
  await discoverFeedbackReminders(now, launch, designIds);
  const pending = await prisma.feedbackReminderDelivery.findMany({
    where: { status: 'PENDING', nextAttemptAt: { lte: now }, OR: [{ leaseUntil: null }, { leaseUntil: { lte: now } }] },
    orderBy: [{ nextAttemptAt: 'asc' }, { id: 'asc' }],
    take: 20,
  });
  let lastSendAt = -Infinity;
  const pacedSend: typeof sendEmail = async message => {
    const wait = lastSendAt + MIN_SEND_INTERVAL_MS - performance.now();
    if (wait > 0) await delay(wait);
    lastSendAt = performance.now();
    return send(message);
  };
  const results: Record<string, number> = {};
  for (const reminder of pending) {
    if (clock().getTime() - now.getTime() >= 35_000) break;
    try {
      const result = await deliver(reminder, clock, inboxUrl, pacedSend);
      results[result] = (results[result] ?? 0) + 1;
    } catch {
      console.error('[FeedbackReminders] Could not advance delivery', reminder.id);
      results.error = (results.error ?? 0) + 1;
    }
  }
  return { enabled: true, results, oldestDueAt: pending[0]?.nextAttemptAt ?? null, elapsedMs: clock().getTime() - now.getTime() };
}
