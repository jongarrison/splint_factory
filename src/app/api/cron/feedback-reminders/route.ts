import { NextResponse } from 'next/server';
import { getCronAuthorizationFailure } from '@/lib/cron-auth';
import { archiveExpiredFeedback } from '@/lib/feedback-auto-archive';
import { isFeedbackArchiveHour } from '@/lib/feedback-reminder-schedule';
import { runFeedbackReminders } from '@/lib/feedback-reminder-task';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

async function runReminderTick(now: Date) {
  try {
    const start = process.env.FEEDBACK_REMINDERS_START_AT;
    if (!start) return { status: 200, body: { enabled: false } };
    const launch = new Date(start);
    const baseUrl = process.env.NEXTAUTH_URL;
    if (!Number.isFinite(launch.getTime()) || !baseUrl || !process.env.RESEND_API_KEY) {
      console.error('[FeedbackReminders] Reminder launch, app URL, or email provider is not configured');
      return { status: 503, body: { error: 'Reminder delivery is not configured' } };
    }
    return { status: 200, body: await runFeedbackReminders({ launch, baseUrl, now }) };
  } catch {
    console.error('[FeedbackReminders] Cron run failed');
    return { status: 500, body: { error: 'Feedback reminders failed' } };
  }
}

export async function GET(request: Request) {
  const authFailure = getCronAuthorizationFailure(request);
  if (authFailure === 'unauthorized') return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  if (authFailure === 'missing-secret') {
    console.error('[FeedbackReminders] CRON_SECRET is not configured');
    return NextResponse.json({ error: 'Cron authentication is not configured' }, { status: 503 });
  }

  const now = new Date();
  const reminders = await runReminderTick(now);
  let archived = 0;
  if (isFeedbackArchiveHour(now)) {
    try {
      archived = await archiveExpiredFeedback(now);
    } catch {
      console.error('[FeedbackReminders] Auto-archive sweep failed');
      return NextResponse.json({ ...reminders.body, archiveError: 'Auto-archive sweep failed' }, { status: 500 });
    }
  }
  return NextResponse.json({ ...reminders.body, archived }, { status: reminders.status });
}
