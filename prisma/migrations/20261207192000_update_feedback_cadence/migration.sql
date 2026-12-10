BEGIN;

ALTER TABLE "User" ALTER COLUMN "feedbackEmailFrequency" SET DEFAULT 'DAILY';
UPDATE "User" SET "feedbackEmailFrequency" = 'DAILY', "feedbackEmailChangedAt" = NULL;

-- Retire queued messages from the previous completion-based schedule. An attempted
-- delivery may already have reached the recipient; keep its job links for deduplication.
UPDATE "GeometryProcessingQueue" j SET "feedbackDeliveryId" = NULL
FROM "FeedbackReminderDelivery" d
WHERE j."feedbackDeliveryId" = d."id" AND d."status" = 'PENDING' AND d."firstAttemptAt" IS NULL;
UPDATE "FeedbackReminderDelivery"
SET "status" = CASE WHEN "firstAttemptAt" IS NULL THEN 'CANCELLED'::"FeedbackDeliveryStatus"
                    ELSE 'FAILED'::"FeedbackDeliveryStatus" END,
    "leaseUntil" = NULL, "recipientEmail" = NULL, "subject" = NULL, "html" = NULL
WHERE "status" = 'PENDING';
DELETE FROM "FeedbackReminderSchedule";

DROP INDEX "GeometryProcessingQueue_feedback_inbox_idx";
DROP INDEX "GeometryProcessingQueue_feedback_discovery_idx";
ALTER TABLE "GeometryProcessingQueue" DROP COLUMN "firstSuccessfulCompletionAt",
    ADD COLUMN "feedbackAutoArchiveExempt" BOOLEAN NOT NULL DEFAULT false;
CREATE INDEX "GeometryProcessingQueue_feedback_inbox_idx"
    ON "GeometryProcessingQueue"("creatorId", "owningOrganizationId", "createdAt", "id");
CREATE INDEX "GeometryProcessingQueue_feedback_discovery_idx"
    ON "GeometryProcessingQueue"("feedbackDeliveryId", "createdAt", "id");
CREATE INDEX "GeometryProcessingQueue_feedback_archive_idx"
    ON "GeometryProcessingQueue"("feedbackArchivedAt", "feedbackAnsweredAt", "createdAt");

COMMIT;
