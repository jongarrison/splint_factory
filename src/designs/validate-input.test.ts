import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import test from 'node:test';
import Ajv from 'ajv';
import designDefinitionSchema from './design-definition.schema.json';
import infinityExtend2Definition from './infinity-extend-2/definition.json';
import infinityExtendContracture2Definition from './infinity-extend-contracture-2/definition.json';
import flex2BatchDefinition from './infinity-flex-2-batch/definition.json';
import infinityFlex2Definition from './infinity-flex-2/definition.json';
import infinityFlexDefinition from './infinity-flex/definition.json';
import relativeMotionDefinition from './relative-motion/definition.json';
import { getAllDesigns, getDesignBySlug } from './registry';
import type { DesignDefinition } from './types';
import { validateDesignInput } from './validate-input';

test('the runtime catalog includes every design definition directory', () => {
  const directory = new URL('./', import.meta.url);
  const expected = readdirSync(directory, { withFileTypes: true })
    .filter(entry => entry.isDirectory() && existsSync(new URL(`${entry.name}/definition.json`, directory)))
    .map(entry => entry.name)
    .sort();
  assert.deepEqual(getAllDesigns().map(design => design.slug).sort(), expected);
  assert.deepEqual(getDesignBySlug('infinity-extend-2')?.inputSchema, infinityExtend2Definition.inputSchema);
});

const relativeMotionInput = {
  relative_motion_data: {
    is_right_hand: true,
    finger_data: [
      {
        finger_abbr: 'if',
        is_included: true,
        is_anchor_finger: true,
        p1_mid_circ: 60,
        p1_length: 45,
        pip_neighbor_fwd_offset: 0,
        is_slitted: false,
      },
      {
        finger_abbr: 'mf',
        is_included: true,
        is_anchor_finger: false,
        p1_mid_circ: 62,
        p1_length: 47,
        pip_neighbor_fwd_offset: 2,
        is_slitted: false,
      },
      {
        finger_abbr: 'rf',
        is_included: true,
        is_anchor_finger: true,
        p1_mid_circ: 58,
        p1_length: 44,
        pip_neighbor_fwd_offset: -1,
        is_slitted: true,
      },
      {
        finger_abbr: 'sf',
        is_included: false,
        is_anchor_finger: false,
        p1_mid_circ: null,
        p1_length: null,
        pip_neighbor_fwd_offset: null,
        is_slitted: null,
      },
    ],
    all_splint_finger_circ: 180,
    relative_elevation_angle: 20,
    longitudinal_band_width_mm: 10,
    enable_support_path_ramp: true,
  },
};

test('accepts a valid RelativeMotion payload', () => {
  assert.doesNotThrow(() => validateDesignInput(
    relativeMotionDefinition as DesignDefinition,
    relativeMotionInput,
  ));
});

test('rejects RelativeMotion elevation outside -50 to 50', () => {
  const input = structuredClone(relativeMotionInput);
  input.relative_motion_data.relative_elevation_angle = 51;

  assert.throws(
    () => validateDesignInput(relativeMotionDefinition as DesignDefinition, input),
    /must be <= 50/,
  );
});

test('rejects unexpected nested RelativeMotion parameters', () => {
  const input = structuredClone(relativeMotionInput) as typeof relativeMotionInput & {
    relative_motion_data: typeof relativeMotionInput.relative_motion_data & { unexpected: boolean };
  };
  input.relative_motion_data.unexpected = true;

  assert.throws(
    () => validateDesignInput(relativeMotionDefinition as DesignDefinition, input),
    /unexpected parameter unexpected/,
  );
});

test('rejects unexpected parameters for flat definitions', () => {
  assert.throws(
    () => validateDesignInput(infinityFlexDefinition as DesignDefinition, {
      root_circumference_mm: 60,
      mid_circumference_mm: 60,
      tip_circumference_mm: 55,
      inter_phalanx_distance_mm: 40,
      flexion_degrees: 10,
      include_slit: false,
      unexpected: true,
    }),
    /Unexpected parameter: unexpected/,
  );
});

test('accepts checkbox rules in a design definition', () => {
  const validate = new Ajv({ strict: false }).compile(designDefinitionSchema);
  assert.equal(validate(infinityFlex2Definition), true, JSON.stringify(validate.errors));
});

test('Flex2 accepts a midpoint span or full lengths and rejects mixed, partial, legacy, or UI-only inputs', () => {
  const design = infinityFlex2Definition as DesignDefinition;
  const base = {
    root_circumference_mm: 60,
    mid_circumference_mm: 60,
    tip_circumference_mm: 55,
    flexion_degrees: 10,
    show_dip_directions: true,
  };
  const single = { ...base, inter_phalanx_distance_mm: 40 };
  const split = { ...base, proximal_phalanx_length_mm: 36, distal_phalanx_length_mm: 44 };
  validateDesignInput(design, single);
  validateDesignInput(design, split);
  validateDesignInput(design, { ...split, include_slit: true });
  assert.throws(() => validateDesignInput(design, { ...split, inter_phalanx_distance_mm: 40 }), /oneOf/);
  assert.throws(() => validateDesignInput(design, { ...base, proximal_phalanx_length_mm: 36 }), /oneOf/);
  assert.throws(() => validateDesignInput(design, { ...base, proximal_inter_phalanx_distance_mm: 18, distal_inter_phalanx_distance_mm: 22 }), /unexpected parameter/);
  assert.throws(() => validateDesignInput(design, { ...split, split_inter_phalanx_distance: true }), /unexpected parameter/);
});

test('Flex 2 batch validates each member and allows duplicate labels', () => {
  const design = flex2BatchDefinition as DesignDefinition;
  const inputs = {
    root_circumference_mm: 50, mid_circumference_mm: 50, tip_circumference_mm: 45,
    proximal_phalanx_length_mm: 42, distal_phalanx_length_mm: 25,
    flexion_degrees: 10, show_dip_directions: true, include_slit: false,
  };
  const member = { label: 'R-IF', inputs };
  validateDesignInput(design, { splints: Array(18).fill(member) });
  for (const count of [1, 19]) {
    assert.throws(() => validateDesignInput(design, { splints: Array(count).fill(member) }), /splints/);
  }
  for (const label of ['', 'ABCDE', '----', 'é']) {
    assert.throws(() => validateDesignInput(design, { splints: [member, { ...member, label }] }), /label/);
  }
  assert.throws(() => validateDesignInput(design, { splints: [member, {
    ...member, inputs: { ...inputs, joint_to_tip_band_middle_mm: 25 },
  }] }), /Splint 2 \(R-IF\): Distal band position/);
});

test('Extend 2 and Contracture 2 accept full lengths or a legacy midpoint span', () => {
  const validate = new Ajv({ strict: false }).compile(designDefinitionSchema);
  const measurements = {
    root_circumference_mm: 60,
    mid_circumference_mm: 60,
    tip_circumference_mm: 55,
  };
  const lengths = { proximal_phalanx_length_mm: 36, distal_phalanx_length_mm: 44 };
  const legacy = { inter_phalanx_distance_mm: 40 };
  const standardInput = { ...measurements, flexion_degrees: 10 };
  const contractureInput = {
    ...measurements,
    contracture_flexion_start: 30,
    contracture_flexion_end: 10,
    contracture_flexion_count: 3,
  };
  const standard = infinityExtend2Definition as DesignDefinition;
  const contracture = infinityExtendContracture2Definition as DesignDefinition;

  assert.notEqual(standard.id, contracture.id);
  const adjustments = (design: DesignDefinition) => design.inputParameters.filter(
    param => param.ui?.collapsedGroup === 'Additional Adjustments',
  );
  assert.equal(adjustments(standard).length, 5);
  assert.deepEqual(adjustments(contracture), adjustments(standard));
  for (const design of [standard, contracture]) {
    assert.equal(validate(design), true, JSON.stringify(validate.errors));
    assert.equal(design.algorithmName, 'InfinityExtend2');
    assert.equal(design.generatorVersion, '2');
  }
  for (const [design, input] of [[standard, standardInput], [contracture, contractureInput]] as const) {
    validateDesignInput(design, { ...input, ...legacy });
    validateDesignInput(design, { ...input, ...lengths, show_dip_directions: true });
    validateDesignInput(design, { ...input, ...lengths,
      joint_to_root_band_middle_mm: 14.4, joint_to_tip_band_middle_mm: 22 });
    assert.throws(() => validateDesignInput(design, { ...input, ...lengths,
      joint_to_root_band_middle_mm: 0 }), /joint_to_root_band_middle_mm/);
    validateDesignInput(design, { ...input, ...lengths,
      joint_to_root_band_middle_mm: 32.39, joint_to_tip_band_middle_mm: 39.59 });
    assert.throws(() => validateDesignInput(design, { ...input, ...lengths,
      joint_to_root_band_middle_mm: 32.4 }), /Proximal band position must be less than 90%/);
    assert.throws(() => validateDesignInput(design, { ...input, ...lengths,
      joint_to_tip_band_middle_mm: 40 }), /Distal band position must be less than 90%/);
    assert.throws(() => validateDesignInput(design, { ...input, ...lengths, ...legacy }), /oneOf/);
    assert.throws(() => validateDesignInput(design, { ...input, proximal_phalanx_length_mm: 36 }), /oneOf/);
    for (const [field, minimum, maximum] of [
      ['wall_thickness_augmentation_mm', -0.25, 1],
      ['proximal_band_width_augmentation_mm', -2, 3],
      ['distal_band_width_augmentation_mm', -2, 3],
    ] as const) {
      validateDesignInput(design, { ...input, ...lengths, [field]: minimum });
      validateDesignInput(design, { ...input, ...lengths, [field]: maximum });
      for (const value of [minimum - 0.01, maximum + 0.01]) {
        assert.throws(() => validateDesignInput(design, { ...input, ...lengths, [field]: value }), new RegExp(field));
      }
    }
  }
  assert.throws(() => validateDesignInput(standard, { ...contractureInput, ...lengths }), /flexion_degrees/);
  assert.throws(() => validateDesignInput(contracture, { ...standardInput, ...lengths }), /contracture_flexion_start/);
  assert.throws(
    () => validateDesignInput(contracture, { ...contractureInput, ...lengths, contracture_flexion_count: 2.5 }),
    /contracture_flexion_count must be integer/,
  );
});