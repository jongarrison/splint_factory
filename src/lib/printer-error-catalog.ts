export type PrinterAlertKind =
  | 'hms'
  | 'print_error'
  | 'print_failed'
  | 'filename_mismatch'
  | 'ambiguous_stop';

export interface PrinterAlert {
  id: string;
  kind: PrinterAlertKind;
  blocking: boolean;
  raw: Record<string, unknown>;
  printJobId: string | null;
  firstSeenAt: number;
  lastSeenAt: number;
  count: number;
  temps?: {
    nozzle?: { actual?: number | null; target?: number | null };
    bed?: { actual?: number | null; target?: number | null };
  };
}

export interface PrinterErrorCatalogEntry {
  id: string;
  hmsCodes?: string[];
  title: string;
  explanation: string;
  immediateSteps: string[];
  articlePath: string;
  videoUrl?: string;
}

const AMS_SLOT_1_FEED_CODES = ['0700-2000-0002-0012', '0700-2000-0002-0003'];

export const AMS_SLOT_1_FEED: PrinterErrorCatalogEntry = {
  id: 'ams-slot-1-feed',
  hmsCodes: AMS_SLOT_1_FEED_CODES,
  title: 'Check the filament in slot 1',
  explanation: "The AMS filament feeding system couldn't pull filament from the spool in slot 1.",
  immediateSteps: [
    "Find the loose end of the filament. If it's not in the feeder, check the feed hole for a broken piece.",
    'Push and hold the gray plastic tab toward the back of the unit while feeding about 3 inches of filament into the hole.',
    'Release the tab and make sure the feeder pulls the filament in.',
    'Restart the printer before retrying. Mark the print as failed in Splint Queue. When the queue confirms the printer has stopped and prompts you to restart, turn it off with its power switch. Wait for the display and fans to stop, then turn it back on. Wait for Ready for printing before trying again.',
  ],
  articlePath: '/support/printer-errors/ams-slot-1-feed',
};

const CATALOG: PrinterErrorCatalogEntry[] = [
  AMS_SLOT_1_FEED,
  {
    id: 'heatbed-homing',
    hmsCodes: ['0300-0D00-0002-0001'],
    title: 'Heatbed Homing Problem',
    explanation: 'The printer could not reliably measure nozzle contact while homing the bed.',
    immediateSteps: [
      'Do not start another print.',
      'Reseat the build plate flat against its alignment points.',
      'Check the plate, heatbed, and nozzle tip for debris.',
      'Let the nozzle cool before removing stuck filament.',
    ],
    articlePath: '/support/printer-errors/heatbed-homing',
  },
  {
    id: 'build-plate-placement',
    hmsCodes: ['0300-0D00-0002-0005'],
    title: 'Build Plate Placement Problem',
    explanation: 'The printer detected that the build plate may be missing, raised, or incorrectly seated.',
    immediateSteps: [
      'Do not start another print.',
      'Remove and reinstall the build plate.',
      'Confirm the plate lies flat and does not overlap an alignment point.',
      'Remove debris between the plate and heatbed.',
    ],
    articlePath: '/support/printer-errors/build-plate-placement',
  },
  {
    id: 'developer-mode',
    hmsCodes: ['0700-7000-0000-0007'],
    title: 'Printer Network Settings Required',
    explanation: 'A firmware or settings change may have disabled LAN Only Mode or Developer Mode.',
    immediateSteps: [
      'Open WLAN settings on the printer display.',
      'Confirm LAN Only Mode is enabled.',
      'Confirm Developer Mode is enabled.',
      'Return here after the printer reconnects.',
    ],
    articlePath: '/support/printer-errors/developer-mode',
  },
];

const GENERIC_HMS: PrinterErrorCatalogEntry = {
  id: 'unknown-hms',
  title: 'Printer Error Needs Attention',
  explanation: 'Splint Queue does not yet recognize this printer condition. The raw code has been retained for support.',
  immediateSteps: [
    'Do not start another print.',
    'Remove the stopped print and clean all loose material from the build plate.',
    'Confirm the build plate is properly positioned and flat.',
    'Power-cycle the printer before attempting a replacement print.',
  ],
  articlePath: '/support/printer-errors/unknown',
};

const GENERIC_PRINT_ERROR: PrinterErrorCatalogEntry = {
  id: 'unknown-print-error',
  title: 'Print Interrupted by Printer Error',
  explanation: 'The printer reported a nonzero internal error value without recognized recovery guidance.',
  immediateSteps: GENERIC_HMS.immediateSteps,
  articlePath: '/support/printer-errors/unknown',
};

const PRINT_FAILED: PrinterErrorCatalogEntry = {
  id: 'print-failed',
  title: 'Printer Confirmed Print Failure',
  explanation: 'The printer reported that the active print ended in a failed state.',
  immediateSteps: GENERIC_HMS.immediateSteps,
  articlePath: '/support/printer-errors/power-cycle',
};

const FILENAME_MISMATCH: PrinterErrorCatalogEntry = {
  id: 'filename-mismatch',
  title: 'Unexpected Print File Detected',
  explanation: 'The file active on the printer does not identify the print attempt owned by this Splintbot.',
  immediateSteps: [
    'Do not start another print.',
    'Check the printer display for the file currently running.',
    'Contact support before deleting files or retrying the queue entry.',
  ],
  articlePath: '/support/printer-errors/unknown',
};

const AMBIGUOUS_STOP: PrinterErrorCatalogEntry = {
  id: 'ambiguous-stop',
  title: 'Print Stopped Unexpectedly',
  explanation: 'The printer changed directly from running to idle. Splint Queue retained the final state but has not classified the print as failed.',
  immediateSteps: [
    'Do not start another print.',
    'Inspect the printer and the partial print.',
    'Follow the standard power-cycle procedure.',
  ],
  articlePath: '/support/printer-errors/power-cycle',
};

/**
 * Resolve raw Electron facts to Factory-owned wording without making safety decisions.
 */
export function resolvePrinterError(alert: PrinterAlert): PrinterErrorCatalogEntry {
  if (alert.kind === 'filename_mismatch') return FILENAME_MISMATCH;
  if (alert.kind === 'ambiguous_stop') return AMBIGUOUS_STOP;
  if (alert.kind === 'print_failed') {
    const evidence = alert.raw.evidence;
    const intervals = evidence && typeof evidence === 'object' && 'intervals' in evidence
      ? evidence.intervals
      : null;
    const hms = intervals && typeof intervals === 'object' && 'hms' in intervals
      ? intervals.hms
      : null;
    const printJobId = alert.printJobId;
    if (printJobId && Array.isArray(hms) && hms.some((interval: unknown) =>
      interval && typeof interval === 'object' &&
      'printJobId' in interval && interval.printJobId === printJobId &&
      'code' in interval && typeof interval.code === 'string' && AMS_SLOT_1_FEED_CODES.includes(interval.code)
    )) {
      return AMS_SLOT_1_FEED;
    }
    return PRINT_FAILED;
  }
  if (alert.kind === 'print_error') return GENERIC_PRINT_ERROR;

  const catalogId = typeof alert.raw.catalogId === 'string' ? alert.raw.catalogId : null;
  if (catalogId) {
    const catalogMatch = CATALOG.find((entry) => entry.id === catalogId);
    if (catalogMatch) return catalogMatch;
  }

  const code = typeof alert.raw.code === 'string' ? alert.raw.code : null;
  return CATALOG.find((entry) => code && entry.hmsCodes?.includes(code)) || GENERIC_HMS;
}

export function selectPrinterAlert(alerts: readonly PrinterAlert[]): PrinterAlert | null {
  const first = alerts[0];
  if (first?.kind === 'print_error' && first.blocking) {
    // A generic printer-level error can arrive alongside the job's failure alert.
    return alerts.find((alert) => alert.blocking && alert.printJobId &&
      (!first.printJobId || first.printJobId === alert.printJobId) &&
      resolvePrinterError(alert) === AMS_SLOT_1_FEED
    ) ?? first;
  }
  return first ?? null;
}

export function getPrinterErrorCatalog(): readonly PrinterErrorCatalogEntry[] {
  return CATALOG;
}
