const pacificDate = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Los_Angeles', year: 'numeric', month: 'numeric', day: 'numeric',
});
const pacificHour = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Los_Angeles', hour: 'numeric', hourCycle: 'h23',
});

export type DigestFrequency = 'DAILY' | 'WEEKLY';
const DAY_MS = 24 * 60 * 60_000;
const DIGEST_DISCOVERY_MS = 2 * 60 * 60_000;
export const FEEDBACK_ARCHIVE_GRACE_DAYS = 3;
const DIGEST_HOUR = 16;

function localDate(instant: Date) {
  const parts = pacificDate.formatToParts(instant);
  const part = (name: string) => Number(parts.find(entry => entry.type === name)?.value);
  return new Date(Date.UTC(part('year'), part('month') - 1, part('day')));
}

function atPacificDigestHour(day: Date) {
  // Start at 4 p.m. PST and adjust by one hour when daylight time applies.
  const candidate = new Date(day);
  candidate.setUTCDate(day.getUTCDate() + 1);
  candidate.setUTCHours(0);
  candidate.setUTCHours(DIGEST_HOUR - Number(pacificHour.format(candidate)));
  return candidate;
}

function isDigestDay(day: Date, frequency: DigestFrequency) {
  const weekday = day.getUTCDay();
  return frequency === 'WEEKLY' ? weekday === 5 : weekday >= 1 && weekday <= 5;
}

export function digestBoundary(instant: Date, frequency: DigestFrequency, direction: 1 | -1): Date {
  const day = localDate(instant);
  while (true) {
    const boundary = atPacificDigestHour(day);
    if (isDigestDay(day, frequency) && (direction === 1 ? boundary > instant : boundary <= instant)) return boundary;
    day.setUTCDate(day.getUTCDate() + direction);
  }
}

export function digestWindowStart(end: Date, frequency: DigestFrequency): Date {
  return frequency === 'DAILY'
    ? new Date(end.getTime() - DAY_MS)
    : digestBoundary(new Date(end.getTime() - 1), 'WEEKLY', -1);
}

export function dueDigestBoundary(now: Date, frequency: DigestFrequency): Date | null {
  const end = digestBoundary(now, frequency, -1);
  // Allow the next hourly tick to recover or resume discovery, but not a stale digest.
  return now.getTime() - end.getTime() < DIGEST_DISCOVERY_MS ? end : null;
}

export function feedbackArchiveCutoffs(now: Date) {
  const creationCutoff = new Date(now.getTime() - FEEDBACK_ARCHIVE_GRACE_DAYS * DAY_MS);
  // A daily job may fall between Friday's digest and the start of Monday's 24-hour window.
  // Jobs in that gap have no digest to wait for.
  return {
    creationCutoff,
    dailyBefore: digestWindowStart(digestBoundary(creationCutoff, 'DAILY', 1), 'DAILY'),
    weeklyBefore: digestBoundary(creationCutoff, 'WEEKLY', -1),
  };
}

export function isFeedbackArchiveHour(now: Date) {
  return Number(pacificHour.format(now)) === DIGEST_HOUR + 1;
}
