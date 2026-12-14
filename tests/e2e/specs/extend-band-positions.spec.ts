import { expect, test } from '@playwright/test';
import { login } from '../fixtures/auth';
import standard from '../../../src/designs/infinity-extend-2/definition.json';
import contracture from '../../../src/designs/infinity-extend-contracture-2/definition.json';
import flex from '../../../src/designs/infinity-flex-2/definition.json';

for (const design of [standard, contracture, flex]) {
  const grouped = design.id !== contracture.id;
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
    if (grouped) {
      await expect(rootBand).toBeHidden();
      await expect(tipBand).toBeHidden();
      await adjustments.click();
      await expect(page.getByLabel('Proximal Side Band Position:', { exact: false })).toBeVisible();
      await expect(page.getByLabel('Distal Side Band Position:', { exact: false })).toBeVisible();
    }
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
    if (grouped) {
      await page.locator('#flexion_degrees').fill('10');
      const wallAdjustment = page.locator('#wall_thickness_augmentation_mm');
      await expect(wallAdjustment).toBeVisible();
      await expect(wallAdjustment).toHaveValue('0');
      await expect(page.locator('#proximal_band_width_augmentation_mm')).toHaveValue('0');
      await expect(page.locator('#distal_band_width_augmentation_mm')).toHaveValue('0');
      await wallAdjustment.fill('0.5');
      await adjustments.click();
      await expect(wallAdjustment).toBeHidden();
    } else {
      await expect(page.getByText('Additional Adjustments', { exact: true })).toHaveCount(0);
      await page.locator('#contracture_flexion_start').fill('30');
      await page.locator('#contracture_flexion_end').fill('10');
      await page.locator('#contracture_flexion_count').fill('3');
    }
    if (grouped) await adjustments.click();
    await tipBand.fill('22.5');
    if (grouped) await adjustments.click();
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
      ...(grouped ? {
        wall_thickness_augmentation_mm: 0.5,
        proximal_band_width_augmentation_mm: 0,
        distal_band_width_augmentation_mm: 0,
      } : {}),
    });
  });
}