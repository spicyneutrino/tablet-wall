import { fileURLToPath } from 'node:url';
import { expect, test } from './fixtures';

const image = fileURLToPath(new URL('./fixtures/images/two-colour.png', import.meta.url));

test.use({ serverScope: 'content-feedback' });

test('pattern previews follow the applied source and can refresh a grid after resizing', async ({ api, guard, page, server, tablets, writes }) => {
  await guard(page);
  const [tablet] = await tablets(1);
  await api.placeLogical({ columns: 1, rows: 1, deviceIds: [tablet!.id] });
  const sent = writes(page);
  await page.goto(`${server.origin}/controller/app/`);
  const grid = page.getByRole('button', { name: 'Calibration grid', exact: true });
  const black = page.getByRole('button', { name: 'Black', exact: true });
  const show = page.getByRole('button', { name: 'Show on wall', exact: true });
  const preview = page.locator('.preview-pinned > .monitor-label .monitor-description');
  const onWall = page.locator('.desktop-onwall .monitor-description:visible, .mobile-onwall .monitor-description:visible');

  await grid.click();
  await expect(preview).toHaveText('Calibration grid, not on the wall yet');
  await show.click();
  await expect(preview).toHaveText('Calibration grid');
  await expect(onWall).toHaveText('Calibration grid');
  await expect(show).toBeDisabled();
  await expect(show).toHaveAccessibleDescription('This pattern is already on the wall.');
  expect(sent).toHaveLength(2);

  await api.placeLogical({ columns: 1, rows: 1, deviceIds: [tablet!.id], cellWidth: 900 });
  await expect(preview).toHaveText('Calibration grid, not on the wall yet');
  await expect(show).toBeEnabled();
  await show.click();
  await expect(preview).toHaveText('Calibration grid');
  await expect(show).toBeDisabled();
  expect(sent).toHaveLength(4);

  await page.getByRole('tab', { name: 'Tests', exact: true }).click();
  await black.click();
  await show.click();
  await expect(preview).toHaveText('Black');
  await expect(onWall).toHaveText('Black');
  await expect(show).toBeDisabled();
  await page.evaluate(() => {
    const key = 'tablet-wall-previous-content-v1';
    const record = JSON.parse(sessionStorage.getItem(key)!);
    delete record.selection.url;
    delete record.selection.intrinsicWidth;
    delete record.selection.intrinsicHeight;
    sessionStorage.setItem(key, JSON.stringify(record));
  });
  let releaseInventory!: () => void;
  const inventoryReady = new Promise<void>(resolve => { releaseInventory = resolve; });
  await page.route('**/api/v3/images', async route => {
    await inventoryReady;
    await route.continue();
  });
  await page.reload();
  const restore = page.getByRole('button', { name: 'Preview Calibration grid again' });
  try {
    await expect(preview).toHaveText('Black');
    await expect(onWall).toHaveText('Black');
    await expect(restore).toBeDisabled();
    await expect(restore).toHaveAccessibleDescription('Loading image details…');
  } finally {
    releaseInventory();
  }
  await expect(restore).toBeEnabled();
  await page.getByRole('tab', { name: 'Tests', exact: true }).click();
  await black.click();
  await expect(show).toBeDisabled();
  await expect(show).toHaveAccessibleDescription('This pattern is already on the wall.');
  expect(sent).toHaveLength(6);
  await page.getByRole('tab', { name: 'Images', exact: true }).click();
  await restore.click();
  await expect(page.locator('[data-stage="preview"] svg image')).toHaveAttribute('href', /\/assets\/sha256:/);
  await expect(onWall).toHaveText('Black');
  expect(sent).toHaveLength(6);
});

test('Fit and crop resets manual placement and a new source clears the publish message', async ({ api, guard, page, server, tablets }) => {
  await guard(page);
  const [tablet] = await tablets(1);
  await api.placeLogical({ columns: 1, rows: 1, deviceIds: [tablet!.id] });
  await api.scene({ type: 'color' });
  await api.upload(image);
  await page.goto(`${server.origin}/controller/app/`);
  const poster = page.getByRole('button', { name: 'two-colour.png', exact: true });
  await poster.click();
  await page.getByRole('button', { name: 'Position image' }).click();
  await page.getByRole('button', { name: 'Image position' }).click();
  const position = page.getByRole('dialog', { name: 'Image position' });
  await position.getByRole('button', { name: 'Rotate 90°' }).click();
  const center = position.getByLabel('Centre X');
  await center.fill('9999');
  await center.press('Enter');
  await position.press('Escape');
  const show = page.getByRole('button', { name: 'Show on wall', exact: true });
  await expect(show).toBeDisabled();
  await expect(show).toHaveAccessibleDescription(/image is outside the wall/);

  await page.getByRole('button', { name: /Fit and crop/ }).click();
  const fit = page.getByRole('dialog', { name: 'Fit and crop' });
  await expect(fit.getByText('This image is positioned manually.')).toBeVisible();
  await fit.getByRole('button', { name: 'Reset image position' }).click();
  await expect(fit.locator('[data-crop-summary]')).toContainText('of source width cropped');
  await expect(fit.getByRole('radio', { name: 'Fill' })).toBeFocused();
  await fit.press('Escape');
  const applied = page.waitForResponse(response => response.url().endsWith('/api/v3/scene') && response.request().method() === 'PUT');
  await show.click();
  expect((await applied).request().postDataJSON().content).not.toHaveProperty('transform');
  await expect(page.getByText('Content applied.', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Calibration grid', exact: true }).click();
  await expect(page.getByText('Content applied.', { exact: true })).toBeHidden();
});
