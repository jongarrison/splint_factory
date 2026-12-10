import type { DesignDefinition } from '@/designs/types';

export const outcomeLabels = {
  generationFailure: 'Generation failure',
  printFailure: 'Print failure',
  designRejection: 'Design rejection',
  printRejection: 'Print rejection',
};

export type OutcomeKey = keyof typeof outcomeLabels;
export type Outcome = 'recorded' | 'notRecorded' | 'notApplicable';
type Scalar = number | boolean | string | null;

export const outcomeStates: Record<Outcome, string> = {
  recorded: 'Recorded',
  notRecorded: 'None recorded',
  notApplicable: 'No result',
};

export interface BrowserRow {
  objectId: string;
  values: Record<string, Scalar>;
  structured: string[];
  unreadable: boolean;
  outcomes: Record<OutcomeKey, Outcome>;
}

export interface InputColumn {
  name: string;
  label: string;
}

type InputSchema = {
  properties?: Record<string, InputSchema>;
  items?: InputSchema;
  enum?: unknown[];
};

interface Job {
  objectId: string;
  inputParameters: string;
  processCompletedAt: Date | null;
  isProcessSuccessful: boolean;
  auditEvents: { id: string }[];
  printJobs: {
    printCompletedAt: Date | null;
    outcome: string | null;
    printAcceptance: string | null;
  }[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isInputName(name: string) {
  return /^[a-zA-Z][a-zA-Z0-9_]{0,49}$/.test(name)
    && !/patient|customer|email|phone|address|note|comment|label|password|secret|token|(?:^|_)id$/i.test(name);
}

function asScalar(value: unknown, schema?: InputSchema): Scalar | undefined {
  if (value === null || typeof value === 'boolean' || isNumber(value)) return value;
  if (typeof value === 'string' && schema?.enum?.includes(value)) return value;
}

function flatten(value: unknown, path: string, lines: string[], schema?: InputSchema) {
  if (Array.isArray(value)) {
    if (!value.length) lines.push(`${path}: []`);
    value.forEach((item, index) => flatten(item, `${path}[${index}]`, lines, schema?.items));
  } else if (isRecord(value) && schema?.properties) {
    for (const key of Object.keys(value).sort()) {
      if (isInputName(key) && Object.hasOwn(schema.properties, key)) {
        flatten(value[key], `${path}.${key}`, lines, schema.properties[key]);
      }
    }
  } else {
    const scalar = asScalar(value, schema);
    if (scalar !== undefined) lines.push(`${path}: ${scalar}`);
  }
}

function readInputs(raw: string, schema?: InputSchema) {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
  }
  const values: BrowserRow['values'] = {};
  const structured: string[] = [];
  if (!isRecord(data)) return { values, structured, unreadable: true };

  for (const name of Object.keys(data).sort()) {
    if (!isInputName(name)) continue;
    const value = data[name];
    const fieldSchema = schema?.properties && Object.hasOwn(schema.properties, name)
      ? schema.properties[name]
      : undefined;
    const scalar = asScalar(value, fieldSchema);
    if (scalar !== undefined) {
      Object.defineProperty(values, name, { value: scalar, enumerable: true });
    } else {
      flatten(value, name, structured, fieldSchema);
    }
  }
  return { values, structured, unreadable: false };
}

function outcome(recorded: boolean, hasResult: boolean): Outcome {
  return recorded ? 'recorded' : hasResult ? 'notRecorded' : 'notApplicable';
}

export function buildBrowserData(design: DesignDefinition, jobs: Job[]) {
  const columns = new Map<string, InputColumn>();
  for (const field of design.inputParameters) {
    if (field.InputType === 'Text' || !isInputName(field.InputName)) continue;
    const label = field.InputDescription.replace(/^\d+\.\s*/, '').split(/\s+-\s+|:\s+/)[0];
    columns.set(field.InputName, { name: field.InputName, label });
  }

  const rows: BrowserRow[] = jobs.map(job => {
    const hasPrintResult = job.printJobs.some(print => print.printCompletedAt !== null || print.outcome !== null);
    const hasReview = job.printJobs.some(print => print.printAcceptance !== null && print.printAcceptance !== 'ARCHIVED');
    return {
      objectId: job.objectId,
      ...readInputs(job.inputParameters, design.inputSchema),
      outcomes: {
        generationFailure: outcome(
          job.auditEvents.length > 0 || (job.processCompletedAt !== null && !job.isProcessSuccessful),
          job.processCompletedAt !== null,
        ),
        printFailure: outcome(job.printJobs.some(print => print.outcome === 'FAILED'), hasPrintResult),
        designRejection: outcome(job.printJobs.some(print => print.printAcceptance === 'REJECT_DESIGN'), hasReview),
        printRejection: outcome(job.printJobs.some(print => print.printAcceptance === 'REJECT_PRINT'), hasReview),
      },
    };
  });

  const historicalNames = new Set(rows.flatMap(row => Object.keys(row.values)));
  for (const name of [...historicalNames].sort()) {
    if (!columns.has(name)) columns.set(name, { name, label: name });
  }
  return { columns: [...columns.values()], rows };
}

export type NumericBin = { min: number; max: number; inclusiveMax: boolean; count: number };

export function isInBin(value: Scalar | undefined, bin: NumericBin) {
  return isNumber(value) && value >= bin.min && (value < bin.max || (bin.inclusiveMax && value === bin.max));
}

export function distribution(rows: BrowserRow[], name: string) {
  const values = rows.map(row => row.values[name]).filter(isNumber).sort((a, b) => a - b);
  if (!values.length) return null;

  const min = values[0];
  const max = values[values.length - 1];
  const mid = Math.floor(values.length / 2);
  const median = values.length % 2 ? values[mid] : values[mid - 1] / 2 + values[mid] / 2;
  const binCount = min === max ? 1 : 10;
  const boundaries = [min];
  for (let index = 1; index < binCount; index++) {
    const fraction = index / binCount;
    const boundary = min * (1 - fraction) + max * fraction;
    if (boundary > boundaries[boundaries.length - 1] && boundary < max) boundaries.push(boundary);
  }
  const bins = boundaries.map((start, index, { length }) => ({
    min: start,
    max: boundaries[index + 1] ?? max,
    inclusiveMax: index === length - 1,
    count: 0,
  }));
  for (const value of values) {
    const bin = bins.find(candidate => isInBin(value, candidate));
    if (bin) bin.count += 1;
  }
  return { median, bins, count: values.length };
}

export function filterByOutcomes(rows: BrowserRow[], filters: Partial<Record<OutcomeKey, Outcome>>) {
  return rows.filter(row => (Object.keys(outcomeLabels) as OutcomeKey[])
    .every(key => filters[key] === undefined || filters[key] === row.outcomes[key]));
}

export function filterByRanges(rows: BrowserRow[], ranges: Record<string, NumericBin>) {
  const entries = Object.entries(ranges);
  return rows.filter(row => entries.every(([name, bin]) => isInBin(row.values[name], bin)));
}
