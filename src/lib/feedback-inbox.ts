import type { FeedbackEmailFrequency, Prisma } from '@prisma/client';

export const FEEDBACK_INBOX_PATH = '/feedback-inbox';
export const FEEDBACK_INBOX_PAGE_SIZE = 30;

export const feedbackFrequencies = {
  WEEKLY: 'Weekly',
  DAILY: 'Daily',
  EVERY_JOB: 'Every job',
  NEVER: 'Never email',
} satisfies Record<FeedbackEmailFrequency, string>;

export function isFeedbackFrequency(value: unknown): value is FeedbackEmailFrequency {
  return typeof value === 'string' && Object.hasOwn(feedbackFrequencies, value);
}

export function feedbackJobScope(designIds: string[]): Prisma.DesignJobWhereInput {
  return {
    designId: { in: designIds },
    isEnabled: true,
    isDebugRequest: false,
    feedbackAnsweredAt: null,
  };
}
