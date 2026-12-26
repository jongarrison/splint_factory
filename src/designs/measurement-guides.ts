import { matchesCheckbox, type CheckboxCondition } from '@/types/design-input-parameter';

export interface MeasurementGuide {
  id: string;
  alt: string;
  when?: CheckboxCondition;
}

export type MeasurementGuides = Record<string, MeasurementGuide[]>;

export function resolveMeasurementGuide(
  choices: MeasurementGuide[] | undefined,
  values: Record<string, unknown>,
): MeasurementGuide | undefined {
  return choices?.find(guide => guide.when && matchesCheckbox(guide.when, values))
    ?? choices?.find(guide => !guide.when);
}
