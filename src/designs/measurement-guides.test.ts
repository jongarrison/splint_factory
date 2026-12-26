import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveMeasurementGuide } from './measurement-guides';
import flex2 from './infinity-flex-2/definition.json';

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

test('Flex 2 does not display its P1 image in DIP mode before a P2 guide is available', () => {
  const choices = flex2.measurementGuides.root_circumference_mm;
  assert.equal(resolveMeasurementGuide(choices, {})?.id, 'p1-mid-circumference');
  assert.equal(resolveMeasurementGuide(choices, { show_dip_directions: true }), undefined);
});

test('Flex 2 only shows the PIP circumference diagram in PIP mode', () => {
  const choices = flex2.measurementGuides.mid_circumference_mm;
  assert.equal(resolveMeasurementGuide(choices, {})?.id, 'pip-circumference');
  assert.equal(resolveMeasurementGuide(choices, { show_dip_directions: true }), undefined);
});

test('Flex 2 maps the new diagrams to their PIP fields and hides them in DIP mode', () => {
  const guides = flex2.measurementGuides;
  for (const [choices, id] of [
    [guides.tip_circumference_mm, 'p2-mid-circumference'],
    [guides.proximal_phalanx_length_mm, 'p1-length'],
    [guides.distal_phalanx_length_mm, 'p2-length'],
    [guides.flexion_degrees, 'pip-flexion-angle'],
  ] as const) {
    assert.equal(resolveMeasurementGuide(choices, {})?.id, id);
    assert.equal(resolveMeasurementGuide(choices, { show_dip_directions: true }), undefined);
  }
});
