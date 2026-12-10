import assert from 'node:assert/strict';
import test from 'node:test';
import { getDesignBySlug } from '@/designs/registry';
import { buildBrowserData, distribution, filterByOutcomes, filterByRanges } from './browser-data';

function job(objectId: string, inputParameters: string) {
  return {
    objectId, inputParameters, processCompletedAt: null, isProcessSuccessful: false,
    auditEvents: [], printJobs: [],
  };
}

test('uses definition order, keeps historical scalars, and does not confuse zero with missing', () => {
  const design = getDesignBySlug('infinity-extend')!;
  const { columns, rows } = buildBrowserData(design, [
    job('a', '{"flexion_degrees":0,"old_width":42,"old_radius":31,"notes":"private"}'),
    job('b', '{bad json}'),
  ]);
  assert.deepEqual(columns.map(column => column.name), [
    ...design.inputParameters.map(field => field.InputName), 'old_radius', 'old_width',
  ]);
  assert.deepEqual(rows[0].values, { flexion_degrees: 0, old_radius: 31, old_width: 42 });
  assert.equal(rows[1].values.flexion_degrees, undefined);
  assert.equal(rows[1].unreadable, true);
});

test('flattens structured inputs in stable key and array order without exposing arbitrary text', () => {
  const { columns, rows } = buildBrowserData(getDesignBySlug('relative-motion')!, [
    job('a', JSON.stringify({
      relative_motion_data: {
        is_right_hand: false,
        finger_data: [
          { p1_mid_circ: 52, finger_abbr: 'rf', patient_name: 'private' },
          { p1_mid_circ: null, finger_abbr: 'if' },
        ],
      },
      historical_series: [0, 12],
      patient_id: 123,
    })),
  ]);
  assert.deepEqual(columns, []);
  assert.deepEqual(rows[0].structured, [
    'historical_series[0]: 0',
    'historical_series[1]: 12',
    'relative_motion_data.finger_data[0].finger_abbr: rf',
    'relative_motion_data.finger_data[0].p1_mid_circ: 52',
    'relative_motion_data.finger_data[1].finger_abbr: if',
    'relative_motion_data.finger_data[1].p1_mid_circ: null',
    'relative_motion_data.is_right_hand: false',
  ]);
});

test('retains recorded failures after success and separates failures, rejections, and missing results', () => {
  const completed = new Date('2026-01-01');
  const { rows } = buildBrowserData(getDesignBySlug('infinity-extend')!, [
    {
      ...job('a', '{}'), processCompletedAt: completed, isProcessSuccessful: true,
      auditEvents: [{ id: 'historical-failure' }],
      printJobs: [
        { outcome: 'FAILED', printCompletedAt: completed, printAcceptance: null },
        { outcome: 'SUCCEEDED', printCompletedAt: completed, printAcceptance: 'REJECT_DESIGN' },
      ],
    },
    {
      ...job('b', '{}'),
      printJobs: [{ outcome: 'OPERATOR_CANCELLED', printCompletedAt: completed, printAcceptance: 'ARCHIVED' }],
    },
    job('c', '{}'),
  ]);
  assert.deepEqual(rows.map(row => row.outcomes), [
    { generationFailure: 'recorded', printFailure: 'recorded', designRejection: 'recorded', printRejection: 'notRecorded' },
    { generationFailure: 'notApplicable', printFailure: 'notRecorded', designRejection: 'notApplicable', printRejection: 'notApplicable' },
    { generationFailure: 'notApplicable', printFailure: 'notApplicable', designRejection: 'notApplicable', printRejection: 'notApplicable' },
  ]);
  assert.deepEqual(filterByOutcomes(rows, { printFailure: 'recorded', designRejection: 'recorded' }).map(row => row.objectId), ['a']);
});

test('numeric bins partition scalar values and combine across fields', () => {
  const { rows } = buildBrowserData(getDesignBySlug('infinity-extend')!, [
    job('a', '{"flexion_degrees":0,"root_circumference_mm":50}'),
    job('b', '{"flexion_degrees":9,"root_circumference_mm":50}'),
    job('c', '{"flexion_degrees":10,"root_circumference_mm":25}'),
    job('d', '{"flexion_degrees":null}'),
  ]);
  const angle = distribution(rows, 'flexion_degrees')!;
  const circumference = distribution(rows, 'root_circumference_mm')!;
  assert.equal(angle.median, 9);
  assert.equal(angle.count, 3);
  assert.equal(angle.bins[8].count, 0);
  assert.equal(angle.bins[9].count, 2);
  assert.deepEqual(filterByRanges(rows, {
    flexion_degrees: angle.bins[9], root_circumference_mm: circumference.bins[9],
  }).map(row => row.objectId), ['b']);
  assert.deepEqual(distribution(rows.slice(0, 2), 'root_circumference_mm')?.bins, [
    { min: 50, max: 50, inclusiveMax: true, count: 2 },
  ]);
});
