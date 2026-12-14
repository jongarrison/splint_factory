export const extendBandDefaults = {
  joint_to_root_band_middle_mm: { source: 'proximal_phalanx_length_mm', fraction: 0.4, side: 'Proximal' },
  joint_to_tip_band_middle_mm: { source: 'distal_phalanx_length_mm', fraction: 0.5, side: 'Distal' },
};

export function hasAdjustableBandPositions(id?: string): boolean {
  return id === 'infinity-extend-2' || id === 'infinity-extend-contracture-2' || id === 'infinity-flex-2';
}

export function getExtendBandPositionErrors(values: Record<string, unknown>): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const [field, { source, side }] of Object.entries(extendBandDefaults)) {
    const length = Number(values[source]);
    const position = Number(values[field]);
    if (!Number.isFinite(length) || length <= 0 || !Number.isFinite(position)) continue;

    const limit = Number((length * 0.9).toPrecision(15));
    if (position >= limit) {
      errors[field] = `${side} band position must be less than 90% of the ${side.toLowerCase()} phalanx length (${limit} mm).`;
    }
  }
  return errors;
}