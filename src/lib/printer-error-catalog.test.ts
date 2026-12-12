import assert from 'node:assert/strict';
import test from 'node:test';
import { getPrinterErrorArticle } from './printer-error-articles';
import { resolvePrinterError, selectPrinterAlert, type PrinterAlert } from './printer-error-catalog';

const code = '0700-2000-0002-0012';

function alert(kind: PrinterAlert['kind'], raw: PrinterAlert['raw'], printJobId = 'job-1'): PrinterAlert {
  return { id: kind, kind, raw, printJobId, blocking: true, firstSeenAt: 1, lastSeenAt: 1, count: 1 };
}

test('shows filament loading and restart guidance for the AMS slot 1 stall', () => {
  const entry = resolvePrinterError(alert('hms', { code }));
  assert.equal(entry.title, 'Check the filament in slot 1');
  assert.match(entry.explanation, /AMS filament feeding system/);
  assert.equal(entry.immediateSteps.length, 4);
  assert.match(entry.immediateSteps[1], /gray plastic tab.*3 inches/);
  assert.match(entry.immediateSteps[3], /Restart the printer.*Ready for printing/);
  assert.deepEqual(getPrinterErrorArticle(entry.id)?.steps, entry.immediateSteps);
});

test('keeps filament guidance after failure even when a generic printer error arrives first', () => {
  const generic = { ...alert('print_error', {}), printJobId: null };
  for (const hmsCode of [code, '0700-2000-0002-0003']) {
    const active = alert('hms', { code: hmsCode });
    const failed = alert('print_failed', {
      evidence: { activeHms: [], intervals: { hms: [{ code: hmsCode, printJobId: 'job-1', closedAt: 2 }] } },
    });
    assert.equal(selectPrinterAlert([generic, active]), active);
    assert.equal(selectPrinterAlert([generic, failed]), failed);
    assert.equal(resolvePrinterError(active).id, 'ams-slot-1-feed');
    assert.equal(resolvePrinterError(failed).id, 'ams-slot-1-feed');
  }
});

test('keeps generic failure guidance for missing, unrelated, or unrecognized HMS evidence', () => {
  for (const raw of [
    {},
    { evidence: { intervals: { hms: [{ code, printJobId: 'another-job' }] } } },
    { evidence: { intervals: { hms: [{ code: '0700-2000-0002-0016', printJobId: 'job-1' }] } } },
  ]) {
    const failed = alert('print_failed', raw);
    const generic = alert('print_error', {});
    assert.equal(resolvePrinterError(failed).id, 'print-failed');
    assert.equal(selectPrinterAlert([generic, failed]), generic);
  }
});
