'use server';

import { Prisma } from '@prisma/client';
import { revalidatePath } from 'next/cache';
import { getSurveyDesigns, getSurveyUser } from '@/lib/design-survey-access';
import { FEEDBACK_INBOX_PATH } from '@/lib/feedback-inbox';
import { GENERAL_FEEDBACK_VALUE, OBJECT_ID_MAX_LENGTH, readSurveyAnswers } from '@/lib/design-survey';
import { prisma } from '@/lib/prisma';

export type SurveyState = { error?: string; field?: string; saved?: boolean };

export async function submitDesignSurvey(jobId: string | null, _previous: SurveyState, data: FormData): Promise<SurveyState> {
  const submissionKey = data.get('submissionKey');
  const version = data.get('formVersion');
  const rawDesignId = data.get('designId');
  const rawObjectId = data.get('objectId');

  try {
    const user = await getSurveyUser();
    if (!user?.organizationId) return { error: 'Sign in with an organization account to submit feedback.' };
    const organizationId = user.organizationId;
    if (typeof submissionKey !== 'string' || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(submissionKey)) {
      return { error: 'This survey could not be identified. Reopen the survey and try again.' };
    }
    if (typeof rawDesignId !== 'string' || !rawDesignId) {
      return { error: 'Select a splint design or general feedback.', field: 'designId' };
    }
    const designId = rawDesignId === GENERAL_FEEDBACK_VALUE ? null : rawDesignId;
    if (typeof rawObjectId !== 'string' || rawObjectId.trim().length > OBJECT_ID_MAX_LENGTH || rawObjectId.includes('\0')) {
      return { error: `Enter a valid Object ID of at most ${OBJECT_ID_MAX_LENGTH} characters.`, field: 'objectId' };
    }
    const objectId = rawObjectId.trim() || null;
    const formVersion = typeof version === 'string' && /^\d+$/.test(version) ? Number(version) : 0;
    const result = readSurveyAnswers(formVersion, data);
    if ('error' in result) return result;
    const { answers } = result;
    const submittedByUserId = user.id;
    const where = { submittedByUserId_submissionKey: { submittedByUserId, submissionKey } };

    async function checkSaved(): Promise<SurveyState | undefined> {
      const saved = await prisma.designSurveyResponse.findUnique({
        where,
        select: { designId: true, objectId: true, formVersion: true, answers: true, organizationId: true, originatingJobId: true },
      });
      if (!saved) return;
      const previous = saved.answers;
      const sameAnswers = previous && typeof previous === 'object' && !Array.isArray(previous)
        && Object.keys(previous).length === Object.keys(answers).length
        && Object.entries(answers).every(([key, value]) => previous[key] === value);
      if (sameAnswers && saved.organizationId === organizationId && saved.designId === designId
        && saved.objectId === objectId && saved.formVersion === formVersion && saved.originatingJobId === jobId) {
        return { saved: true };
      }
      return { error: 'A different response was already saved from this form. Open a new survey to send more feedback.' };
    }

    const existing = await checkSaved();
    if (existing) return existing;
    if (designId !== null) {
      const designs = await getSurveyDesigns(organizationId);
      if (!designs.some(design => design.id === designId)) {
        return { error: 'That splint design is not available to your organization.', field: 'designId' };
      }
    }
    if (jobId !== null && (typeof jobId !== 'string' || !await prisma.designJob.findFirst({
      where: { id: jobId, owningOrganizationId: organizationId },
      select: { id: true },
    }))) return { error: 'The originating design job is not available.' };

    try {
      await prisma.$transaction(async tx => {
        await tx.designSurveyResponse.create({
          data: { submittedByUserId, organizationId, submissionKey, designId, objectId, formVersion, answers, originatingJobId: jobId },
          select: { id: true },
        });
        if (jobId) {
          await tx.designJob.updateMany({
            where: {
              id: jobId, creatorId: submittedByUserId, owningOrganizationId: organizationId,
              feedbackAnsweredAt: null,
            },
            data: { feedbackAnsweredAt: new Date() },
          });
        }
      });
      revalidatePath(FEEDBACK_INBOX_PATH);
      return { saved: true };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        const saved = await checkSaved();
        if (saved) return saved;
      }
      throw error;
    }
  } catch (error) {
    // Do not log Prisma's message: it can include survey answers.
    console.error('Design survey submission failed', error instanceof Prisma.PrismaClientKnownRequestError ? error.code : '');
    return { error: 'Your feedback could not be saved. Please try again.' };
  }
}
