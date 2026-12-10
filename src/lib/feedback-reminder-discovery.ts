import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { digestBoundary, digestWindowStart, dueDigestBoundary, type DigestFrequency } from './feedback-reminder-schedule';

const EVERY_JOB_BATCH_SIZE = 10;

export async function discoverFeedbackReminders(now: Date, launch: Date, designIds: string[]) {
  if (!designIds.length) return;
  await prisma.$transaction(async tx => {
    // Serialize discovery so overlapping ticks cannot split a recipient's digest.
    const [lock] = await tx.$queryRaw<{ acquired: boolean }[]>`
      SELECT pg_try_advisory_xact_lock(74092317) AS acquired`;
    if (!lock.acquired) return;

    function candidates(frequency: DigestFrequency | 'EVERY_JOB', start: Date, end: Date) {
      return Prisma.sql`
        FROM "GeometryProcessingQueue" j
        JOIN "User" u ON u."id" = j."creatorId" AND u."organizationId" = j."owningOrganizationId"
        JOIN "Organization" o ON o."id" = u."organizationId" AND o."isActive"
        JOIN "OrganizationGeometry" od ON od."organizationId" = o."id" AND od."designId" = j."designId"
        WHERE j."feedbackDeliveryId" IS NULL
          AND j."feedbackArchivedAt" IS NULL AND j."feedbackAnsweredAt" IS NULL
          AND j."isEnabled" AND NOT j."isDebugRequest"
          AND j."createdAt" >= ${start} AND j."createdAt" < ${end}
          AND j."designId" IN (${Prisma.join(designIds)})
          AND u."emailVerified" IS NOT NULL AND u."feedbackEmailFrequency" = ${frequency}::"FeedbackEmailFrequency"
          ${frequency === 'EVERY_JOB'
            ? Prisma.sql`AND (u."feedbackEmailChangedAt" IS NULL OR j."createdAt" >= u."feedbackEmailChangedAt")`
            : Prisma.empty}`;
    }

    const individual = await tx.$queryRaw<{ id: string; creatorId: string }[]>`
      SELECT j."id", j."creatorId" ${candidates('EVERY_JOB', launch, now)}
      ORDER BY j."createdAt", j."id" LIMIT ${EVERY_JOB_BATCH_SIZE}`;
    for (const job of individual) {
      await tx.feedbackReminderDelivery.create({
        data: {
          recipientId: job.creatorId, frequency: 'EVERY_JOB', nextAttemptAt: now,
          jobs: { connect: { id: job.id } },
        },
      });
    }

    const due = (['DAILY', 'WEEKLY'] as const).flatMap(frequency => {
      const end = dueDigestBoundary(now, frequency);
      return end && end > launch ? [{ frequency, end }] : [];
    });
    if (!due.length) return;

    const schedules = await tx.feedbackReminderSchedule.findMany({ where: { frequency: { in: due.map(slot => slot.frequency) } } });
    for (const { frequency, end } of due) {
      const schedule = schedules.find(entry => entry.frequency === frequency);
      if (schedule && schedule.nextWindowEnd > end) continue;
      const previousBoundary = digestWindowStart(end, frequency);
      const start = previousBoundary < launch ? launch : previousBoundary;
      const scope = candidates(frequency, start, end);
      // Queue the whole window atomically; only delivery to the provider is batched.
      await tx.$executeRaw`
        WITH candidates AS (
          SELECT j."id", j."creatorId" ${scope}
        ), deliveries AS (
          INSERT INTO "FeedbackReminderDelivery" ("id", "recipientId", "frequency", "nextAttemptAt")
          SELECT gen_random_uuid()::text, r."creatorId", ${frequency}::"FeedbackEmailFrequency", ${now}
          FROM (SELECT DISTINCT "creatorId" FROM candidates) r
          RETURNING "id", "recipientId"
        )
        UPDATE "GeometryProcessingQueue" j
        SET "feedbackDeliveryId" = d."id"
        FROM candidates c JOIN deliveries d ON d."recipientId" = c."creatorId"
        WHERE j."id" = c."id" AND j."feedbackDeliveryId" IS NULL
          AND j."feedbackArchivedAt" IS NULL AND j."feedbackAnsweredAt" IS NULL`;

      const nextWindowEnd = digestBoundary(end, frequency, 1);
      await tx.feedbackReminderSchedule.upsert({
        where: { frequency }, create: { frequency, nextWindowEnd }, update: { nextWindowEnd },
      });
    }
  });
}
