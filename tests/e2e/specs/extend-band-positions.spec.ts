import { expect, test } from '@playwright/test';
import { login } from '../fixtures/auth';
import standard from '../../../src/designs/infinity-extend-2/definition.json';
import contracture from '../../../src/designs/infinity-extend-contracture-2/definition.json';
import flex from '../../../src/designs/infinity-flex-2/definition.json';
import batch from '../../../src/designs/infinity-flex-2-batch/definition.json';

for (const design of [standard, contracture, flex]) {
  const defaultFraction = design.id === flex.id ? 0.5 : 0.4;
  test(`${design.name} derives and submits independently adjustable band positions`, async ({ page }) => {
    await login(page, process.env.E2E_USER_EMAIL!, process.env.E2E_USER_PASSWORD!);
    await page.route('**/api/design-processing/keep-warm', route => route.fulfill({ status: 204 }));
    await page.route('**/api/designs?includeSchema=true', route =>
      route.fulfill({ json: [{ ...design, slug: design.id }] }));
    await page.route('**/api/design-jobs', route => route.fulfill({ status: 400, json: { error: 'Test request' } }));
    await page.goto(`/design-jobs/new?designId=${design.id}`);

    const rootBand = page.locator('#joint_to_root_band_middle_mm');
    const tipBand = page.locator('#joint_to_tip_band_middle_mm');
    const proximalLength = page.locator('#proximal_phalanx_length_mm');
    const distalLength = page.locator('#distal_phalanx_length_mm');
    await proximalLength.fill('42');
    await distalLength.fill('25');
    const adjustments = page.getByText('Additional Adjustments', { exact: true });
    await expect(rootBand).toBeHidden();
    await expect(tipBand).toBeHidden();
    await adjustments.click();
    await expect(page.getByRole('spinbutton', { name: 'Proximal Side Band Position:' })).toBeVisible();
    await expect(page.getByRole('spinbutton', { name: 'Distal Side Band Position:' })).toBeVisible();
    await expect(rootBand).toHaveValue(String(42 * defaultFraction));
    await expect(tipBand).toHaveValue('12.5');
    await rootBand.focus();
    await proximalLength.fill('40');
    await expect(rootBand).toHaveValue(String(40 * defaultFraction));
    await rootBand.fill('15');
    await proximalLength.fill('45');
    await expect(rootBand).toHaveValue('15');
    await page.getByRole('button', { name: 'Reset to calculated value' }).click();
    await expect(rootBand).toHaveValue(String(45 * defaultFraction));
    await tipBand.fill('13');

    await page.getByTestId('job-label-input').fill('Band positions test');
    for (const field of ['root_circumference_mm', 'mid_circumference_mm', 'tip_circumference_mm']) {
      await page.locator(`#${field}`).fill('50');
    }
    const wallAdjustment = page.locator('#wall_thickness_augmentation_mm');
    await expect(wallAdjustment).toBeVisible();
    await expect(wallAdjustment).toHaveValue('0');
    await expect(page.locator('#proximal_band_width_augmentation_mm')).toHaveValue('0');
    await expect(page.locator('#distal_band_width_augmentation_mm')).toHaveValue('0');
    await wallAdjustment.fill('0.5');
    await adjustments.click();
    await expect(wallAdjustment).toBeHidden();
    if (design.id === contracture.id) {
      await page.locator('#contracture_flexion_start').fill('30');
      await page.locator('#contracture_flexion_end').fill('10');
      await page.locator('#contracture_flexion_count').fill('3');
    } else {
      await page.locator('#flexion_degrees').fill('10');
    }
    await adjustments.click();
    await tipBand.fill('22.5');
    await adjustments.click();
    await page.getByTestId('submit-btn').click();
    await expect(page.getByTestId('new-design-job-validation-error')).toBeVisible();
    await expect(page.getByTestId('new-design-job-validation-error-bottom')).toBeVisible();
    await expect(page.getByText('Distal band position must be less than 90%', { exact: false })).toBeVisible();
    await tipBand.fill('13');

    const [request] = await Promise.all([
      page.waitForRequest(req => new URL(req.url()).pathname === '/api/design-jobs' && req.method() === 'POST'),
      page.getByTestId('submit-btn').click(),
    ]);
    expect(JSON.parse(request.postDataJSON().inputParameters)).toMatchObject({
      proximal_phalanx_length_mm: 45,
      distal_phalanx_length_mm: 25,
      joint_to_root_band_middle_mm: 45 * defaultFraction,
      joint_to_tip_band_middle_mm: 13,
      wall_thickness_augmentation_mm: 0.5,
      proximal_band_width_augmentation_mm: 0,
      distal_band_width_augmentation_mm: 0,
    });
  });
}

test('Flex 2 batch keeps members independent and submits the complete set', async ({ page }) => {
  await login(page, process.env.E2E_USER_EMAIL!, process.env.E2E_USER_PASSWORD!);
  await page.route('**/api/design-processing/keep-warm', route => route.fulfill({ status: 204 }));
  await page.route('**/api/designs?includeSchema=true', route =>
    route.fulfill({ json: [flex, batch].map(design => ({ ...design, slug: design.id })) }));
  await page.route('**/api/design-jobs', route => route.fulfill({ status: 400, json: { error: 'Test request' } }));
  await page.goto(`/design-jobs/new?designId=${batch.id}`);

  const navigation = page.getByRole('navigation', { name: 'Batch splint navigation' });
  await expect(navigation.first()).toContainText('1 of 2');
  await page.getByLabel('Hand').selectOption('R');
  await page.getByLabel('Finger').selectOption('IF');
  await expect(page.getByLabel('Splint label')).toHaveValue('RIF');
  const fillMeasurements = async (root: string) => {
    await page.locator('#root_circumference_mm').fill(root);
    await page.locator('#mid_circumference_mm').fill('50');
    await page.locator('#tip_circumference_mm').fill('45');
    await page.locator('#proximal_phalanx_length_mm').fill('42');
    await page.locator('#distal_phalanx_length_mm').fill('25');
    await page.locator('#flexion_degrees').fill('10');
  };
  await fillMeasurements('54');
  await navigation.last().getByRole('button', { name: 'Next' }).click();
  await expect(navigation.first()).toContainText('2 of 2');
  await expect(page.locator('#root_circumference_mm')).toHaveValue('');
  await page.getByTestId('submit-btn').click();
  await expect(page.getByTestId('new-design-job-validation-error')).toBeVisible();
  await page.getByLabel('Splint label').fill('rif');
  await expect(page.getByText(/duplicate splint labels/)).toBeVisible();
  await page.getByLabel('Splint label').fill('r-if');
  await page.locator('#show_dip_directions').check();
  await fillMeasurements('48');
  await navigation.first().getByRole('button', { name: 'Previous' }).click();
  await expect(page.locator('#root_circumference_mm')).toHaveValue('54');
  await expect(page.locator('#show_dip_directions')).not.toBeChecked();
  const [request] = await Promise.all([
    page.waitForRequest(req => new URL(req.url()).pathname === '/api/design-jobs' && req.method() === 'POST'),
    page.getByTestId('submit-btn').click(),
  ]);
  expect(JSON.parse(request.postDataJSON().inputParameters)).toMatchObject({ splints: [
    { label: 'RIF', inputs: { root_circumference_mm: 54, show_dip_directions: false } },
    { label: 'R-IF', inputs: { root_circumference_mm: 48, show_dip_directions: true } },
  ] });
});