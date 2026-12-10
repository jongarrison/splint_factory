CREATE TYPE "FeedbackEmailFrequency" AS ENUM ('WEEKLY', 'DAILY', 'EVERY_JOB', 'NEVER');
CREATE TYPE "FeedbackDeliveryStatus" AS ENUM ('PENDING', 'SENT', 'CANCELLED', 'FAILED');

ALTER TABLE "User"
    ADD COLUMN "feedbackEmailFrequency" "FeedbackEmailFrequency" NOT NULL DEFAULT 'WEEKLY',
    ADD COLUMN "feedbackEmailChangedAt" TIMESTAMP(3);

CREATE TABLE "FeedbackReminderSchedule" (
    "frequency" "FeedbackEmailFrequency" NOT NULL PRIMARY KEY,
    "nextWindowEnd" TIMESTAMP(3) NOT NULL
);

CREATE TABLE "FeedbackReminderDelivery" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "recipientId" TEXT NOT NULL,
    "frequency" "FeedbackEmailFrequency" NOT NULL,
    "status" "FeedbackDeliveryStatus" NOT NULL DEFAULT 'PENDING',
    "nextAttemptAt" TIMESTAMP(3) NOT NULL,
    "leaseUntil" TIMESTAMP(3),
    "firstAttemptAt" TIMESTAMP(3),
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "recipientEmail" TEXT,
    "subject" TEXT,
    "html" TEXT
);
CREATE INDEX "FeedbackReminderDelivery_status_nextAttemptAt_idx" ON "FeedbackReminderDelivery"("status", "nextAttemptAt");
CREATE INDEX "FeedbackReminderDelivery_recipientId_idx" ON "FeedbackReminderDelivery"("recipientId");
ALTER TABLE "FeedbackReminderDelivery" ADD CONSTRAINT "FeedbackReminderDelivery_recipientId_fkey"
    FOREIGN KEY ("recipientId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "GeometryProcessingQueue"
    ADD COLUMN "firstSuccessfulCompletionAt" TIMESTAMP(3),
    ADD COLUMN "feedbackArchivedAt" TIMESTAMP(3),
    ADD COLUMN "feedbackAnsweredAt" TIMESTAMP(3),
    ADD COLUMN "feedbackDeliveryId" TEXT;

-- Use retained processing history before falling back to the current completion.
UPDATE "GeometryProcessingQueue" AS job
SET "firstSuccessfulCompletionAt" = history.first_success
FROM (
    SELECT "designJobId", MIN("timestamp") AS first_success
    FROM "AuditEvent"
    WHERE "eventType" = 'DESIGN_PROCESSING_SUCCEEDED' AND "designJobId" IS NOT NULL
    GROUP BY "designJobId"
) AS history
WHERE job."id" = history."designJobId";

UPDATE "GeometryProcessingQueue"
SET "firstSuccessfulCompletionAt" = "processCompletedAt"
WHERE "isProcessSuccessful" AND "firstSuccessfulCompletionAt" IS NULL;

CREATE INDEX "GeometryProcessingQueue_feedback_inbox_idx"
    ON "GeometryProcessingQueue"("creatorId", "owningOrganizationId", "firstSuccessfulCompletionAt", "id");
CREATE INDEX "GeometryProcessingQueue_feedback_discovery_idx"
    ON "GeometryProcessingQueue"("feedbackDeliveryId", "firstSuccessfulCompletionAt", "id");
ALTER TABLE "GeometryProcessingQueue" ADD CONSTRAINT "GeometryProcessingQueue_feedbackDeliveryId_fkey"
    FOREIGN KEY ("feedbackDeliveryId") REFERENCES "FeedbackReminderDelivery"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "DesignSurveyResponse" ADD COLUMN "originatingJobId" TEXT;
CREATE INDEX "DesignSurveyResponse_originatingJobId_idx" ON "DesignSurveyResponse"("originatingJobId");
ALTER TABLE "DesignSurveyResponse" ADD CONSTRAINT "DesignSurveyResponse_originatingJobId_fkey"
    FOREIGN KEY ("originatingJobId") REFERENCES "GeometryProcessingQueue"("id") ON DELETE SET NULL ON UPDATE CASCADE;
