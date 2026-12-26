import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveMeasurementGuide } from './measurement-guides';
import flex2 from './infinity-flex-2/definition.json';
import extend2 from './infinity-extend-2/definition.json';
import contracture2 from './infinity-extend-contracture-2/definition.json';

test('switches the guide for the same Infinity field from P1 to P2 for DIP instructions', () => {
  const pip = { id: 'p1-mid-circumference', alt: 'Tape around the middle of P1.' };
  const dip = {
    id: 'p2-mid-circumference',
    alt: 'Tape around the middle of P2.',
    when: { field: 'show_dip_directions', checked: true },
  };
  assert.equal(resolveMeasurementGuide([pip, dip], {}), pip);
  assert.equal(resolveMeasurementGuide([pip, dip], { show_dip_directions: true }), dip);
  assert.equal(resolveMeasurementGuide([pip, dip], { show_dip_directions: false }), pip);
});

test('allows more than one conditional guide without showing an irrelevant fallback', () => {
  const choices = [
    { id: 'angle-dip', alt: 'Angle at DIP.', when: { field: 'dip', checked: true } },
    { id: 'angle-pip', alt: 'Angle at PIP.', when: { field: 'pip', checked: true } },
  ];
  assert.equal(resolveMeasurementGuide(choices, { pip: true }), choices[1]);
  assert.equal(resolveMeasurementGuide(choices, { pip: true, dip: true }), choices[0]);
  assert.equal(resolveMeasurementGuide(choices, {}), undefined);
});

test('Flex 2 switches each field from its default PIP guide to its DIP guide', () => {
  const guides = flex2.measurementGuides;
  for (const [choices, pip, dip] of [
    [guides.root_circumference_mm, 'p1-mid-circumference', 'p2-mid-circumference'],
    [guides.mid_circumference_mm, 'pip-circumference', 'dip-circumference'],
    [guides.tip_circumference_mm, 'p2-mid-circumference', 'p3-mid-circumference'],
    [guides.proximal_phalanx_length_mm, 'p1-length', 'p2-length'],
    [guides.distal_phalanx_length_mm, 'p2-length', 'p3-length'],
    [guides.flexion_degrees, 'pip-flexion-angle', 'dip-flexion-angle'],
  ] as const) {
    assert.equal(resolveMeasurementGuide(choices, {})?.id, pip);
    assert.equal(resolveMeasurementGuide(choices, { show_dip_directions: false })?.id, pip);
    assert.equal(resolveMeasurementGuide(choices, { show_dip_directions: true })?.id, dip);
  }
});

test('Extend 2 reuses the Flex 2 measuring technique in both modes', () => {
  for (const field of Object.keys(flex2.measurementGuides) as (keyof typeof flex2.measurementGuides)[]) {
    for (const checked of [false, true]) {
      const values = { show_dip_directions: checked };
      const expected = resolveMeasurementGuide(flex2.measurementGuides[field], values);
      assert.ok(expected, field);
      assert.equal(resolveMeasurementGuide(extend2.measurementGuides[field], values)?.id, expected.id, field);
    }
  }
});

test('all three Infinity designs use the same band guides in both joint modes', () => {
  for (const { measurementGuides: guides } of [flex2, extend2, contracture2]) {
    for (const [choices, pip, dip] of [
      [guides.joint_to_root_band_middle_mm, 'pip-proximal-band-position', 'dip-proximal-band-position'],
      [guides.joint_to_tip_band_middle_mm, 'pip-distal-band-position', 'dip-distal-band-position'],
    ] as const) {
      assert.equal(resolveMeasurementGuide(choices, {})?.id, pip);
      assert.equal(resolveMeasurementGuide(choices, { show_dip_directions: true })?.id, dip);
    }
  }
});

test('Contracture 2 switches both sequence angles with the joint mode', () => {
  const guides = contracture2.measurementGuides;
  for (const [choices, pip, dip] of [
    [guides.contracture_flexion_start, 'pip-flexion-angle', 'dip-flexion-angle'],
    [guides.contracture_flexion_end, 'pip-flexion-angle', 'dip-flexion-angle'],
  ] as const) {
    assert.equal(resolveMeasurementGuide(choices, {})?.id, pip);
    assert.equal(resolveMeasurementGuide(choices, { show_dip_directions: true })?.id, dip);
  }
});
