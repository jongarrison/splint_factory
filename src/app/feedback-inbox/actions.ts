'use server';

import { revalidatePath } from 'next/cache';
import { getSurveyDesigns, getSurveyUser } from '@/lib/design-survey-access';
import { FEEDBACK_INBOX_PAGE_SIZE, FEEDBACK_INBOX_PATH, feedbackJobScope, isFeedbackFrequency } from '@/lib/feedback-inbox';
import { prisma } from '@/lib/prisma';

export type InboxActionState = { error?: string; saved?: boolean };

export async function saveFeedbackFrequency(_: InboxActionState, frequency: string): Promise<InboxActionState> {
  if (!isFeedbackFrequency(frequency)) return { error: 'Select a valid email frequency.' };
  try {
    const user = await getSurveyUser();
    if (!user?.organizationId) return { error: 'Sign in with an organization account to change reminders.' };
    await prisma.user.updateMany({
      where: { id: user.id, organizationId: user.organizationId, feedbackEmailFrequency: { not: frequency } },
      data: { feedbackEmailFrequency: frequency, feedbackEmailChangedAt: new Date() },
    });
    revalidatePath(FEEDBACK_INBOX_PATH);
    return { saved: true };
  } catch {
    console.error('[FeedbackInbox] Could not update reminder frequency');
    return { error: 'The email frequency could not be saved. Try again.' };
  }
}

async function updateArchive(target: { jobId: string; archived: boolean } | { pageJobIds: string[] }): Promise<InboxActionState> {
  try {
    const user = await getSurveyUser();
    if (!user?.organizationId) return { error: 'Sign in with an organization account.' };
    const designs = await getSurveyDesigns(user.organizationId);
    const isPage = 'pageJobIds' in target;
    const result = await prisma.designJob.updateMany({
      where: {
        ...feedbackJobScope(designs.map(design => design.id)),
        creatorId: user.id,
        owningOrganizationId: user.organizationId,
        ...(isPage ? { id: { in: target.pageJobIds }, feedbackArchivedAt: null } : { id: target.jobId }),
      },
      data: isPage || target.archived
        ? { feedbackArchivedAt: new Date() }
        : { feedbackArchivedAt: null, feedbackAutoArchiveExempt: true },
    });
    if (!isPage && !result.count) return { error: 'This job is no longer available for feedback.' };
    revalidatePath(FEEDBACK_INBOX_PATH);
    return { saved: true };
  } catch {
    console.error('[FeedbackInbox] Could not change archive state');
    return { error: 'The inbox item could not be updated. Try again.' };
  }
}

export async function setFeedbackArchived(jobId: string, archived: boolean): Promise<InboxActionState> {
  if (typeof jobId !== 'string' || !jobId || typeof archived !== 'boolean') {
    return { error: 'Invalid inbox item.' };
  }
  return updateArchive({ jobId, archived });
}

export async function archiveFeedbackPage(jobIds: string[]): Promise<InboxActionState> {
  if (!Array.isArray(jobIds) || !jobIds.length || jobIds.length > FEEDBACK_INBOX_PAGE_SIZE
    || jobIds.some(id => typeof id !== 'string' || !id)) {
    return { error: 'This inbox page could not be archived. Refresh and try again.' };
  }
  return updateArchive({ pageJobIds: jobIds });
}
