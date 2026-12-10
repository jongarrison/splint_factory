import assert from 'node:assert/strict';
import test from 'node:test';
import { digestBoundary, digestWindowStart, dueDigestBoundary, feedbackArchiveCutoffs, isFeedbackArchiveHour } from './feedback-reminder-schedule';

test('daily digests skip weekends and stay at 4 p.m. Pacific across DST changes', () => {
  for (const [before, after] of [
    ['2027-03-13T00:00:00.000Z', '2027-03-15T23:00:00.000Z'],
    ['2027-11-05T23:00:00.000Z', '2027-11-09T00:00:00.000Z'],
  ]) {
    const monday = digestBoundary(new Date(before), 'DAILY', 1);
    assert.equal(monday.toISOString(), after);
    assert.equal(digestWindowStart(monday, 'DAILY').getTime(), monday.getTime() - 24 * 60 * 60_000);
    assert.equal(digestBoundary(new Date(monday.getTime() - 1), 'DAILY', -1).toISOString(), before);
  }
});

test('weekly digests cover one Friday-afternoon cutoff to the next', () => {
  const end = digestBoundary(new Date('2027-03-13T00:00Z'), 'WEEKLY', 1);
  assert.equal(end.toISOString(), '2027-03-19T23:00:00.000Z');
  assert.equal(digestWindowStart(end, 'WEEKLY').toISOString(), '2027-03-13T00:00:00.000Z');
  assert.equal(digestBoundary(new Date('2027-03-19T23:05Z'), 'WEEKLY', -1).getTime(), end.getTime());
});

test('digest discovery allows one recovery tick and skips stale or off-day windows', () => {
  const friday = '2026-12-12T00:00:00.000Z';
  assert.equal(dueDigestBoundary(new Date(friday), 'WEEKLY')?.toISOString(), friday);
  assert.equal(dueDigestBoundary(new Date('2026-12-12T01:15Z'), 'DAILY')?.toISOString(), friday);
  assert.equal(dueDigestBoundary(new Date('2026-12-12T02:00Z'), 'DAILY'), null);
  assert.equal(dueDigestBoundary(new Date('2026-12-13T00:00Z'), 'DAILY'), null);
  assert.equal(dueDigestBoundary(new Date('2026-12-15T00:00Z'), 'WEEKLY'), null);
});

test('archive preserves the grace period after a digest but not for jobs outside any daily window', () => {
  const saturdaySweep = new Date('2026-12-13T01:00Z');
  assert.ok(isFeedbackArchiveHour(saturdaySweep));
  assert.ok(!isFeedbackArchiveHour(new Date('2026-12-13T00:00Z')));
  const saturday = feedbackArchiveCutoffs(saturdaySweep);
  assert.equal(saturday.weeklyBefore.toISOString(), '2026-12-05T00:00:00.000Z');
  const monday = feedbackArchiveCutoffs(new Date('2026-12-15T01:00Z'));
  assert.equal(monday.weeklyBefore.toISOString(), '2026-12-12T00:00:00.000Z');
  assert.equal(monday.creationCutoff.toISOString(), '2026-12-12T01:00:00.000Z');
  assert.equal(monday.dailyBefore.toISOString(), '2026-12-14T00:00:00.000Z');
});
