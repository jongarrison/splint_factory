import { Prisma } from '@prisma/client';
import { getActiveDesigns } from '@/designs/registry';
import { feedbackArchiveCutoffs } from './feedback-reminder-schedule';
import { prisma } from './prisma';

const ARCHIVE_BATCH_SIZE = 250;
const MAX_ARCHIVE_BATCHES = 3;

export async function archiveExpiredFeedback(now: Date) {
  const designIds = getActiveDesigns().filter(design => design.category === 'splint').map(design => design.id);
  if (!designIds.length) return 0;
  const { creationCutoff, dailyBefore, weeklyBefore } = feedbackArchiveCutoffs(now);
  let archived = 0;
  for (let batch = 0; batch < MAX_ARCHIVE_BATCHES; batch++) {
    const count = await prisma.$transaction(async tx => {
      await tx.$executeRaw`SET LOCAL statement_timeout = '3s'`;
      return tx.$executeRaw`
        WITH candidates AS (
          SELECT j."id" FROM "GeometryProcessingQueue" j
          JOIN "User" u ON j."creatorId" = u."id" AND j."owningOrganizationId" = u."organizationId"
          JOIN "Organization" o ON o."id" = u."organizationId" AND o."isActive"
          WHERE j."isEnabled" AND NOT j."isDebugRequest"
            AND j."designId" IN (${Prisma.join(designIds)})
            AND EXISTS (SELECT 1 FROM "OrganizationGeometry" od
              WHERE od."organizationId" = o."id" AND od."designId" = j."designId")
            AND j."feedbackArchivedAt" IS NULL AND j."feedbackAnsweredAt" IS NULL
            AND NOT j."feedbackAutoArchiveExempt"
            AND j."createdAt" <= ${creationCutoff}
            AND (
              (u."feedbackEmailFrequency" = 'WEEKLY' AND j."createdAt" < ${weeklyBefore})
              OR (u."feedbackEmailFrequency" = 'DAILY' AND j."createdAt" < ${dailyBefore})
              OR u."feedbackEmailFrequency" IN ('EVERY_JOB', 'NEVER')
            )
          ORDER BY j."createdAt", j."id"
          LIMIT ${ARCHIVE_BATCH_SIZE} FOR UPDATE OF j SKIP LOCKED
        )
        UPDATE "GeometryProcessingQueue" j SET "feedbackArchivedAt" = ${now}
        FROM candidates c WHERE j."id" = c."id"`;
    }, { maxWait: 1000, timeout: 4000 });
    archived += count;
    if (count < ARCHIVE_BATCH_SIZE) break;
  }
  return archived;
}
