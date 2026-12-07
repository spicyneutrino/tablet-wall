import { fileURLToPath } from 'node:url';
import { test, expect } from './fixtures';
import { ConfigSchema } from '../src/api/config';

test.use({ serverScope: 'canvas-layers' });

test('tablet and image drafts can be edited and published independently', async ({ api, page, server, tablets, tabletPixel, guard }) => {
  await guard(page);
  const fleet = await tablets(2);
  await api.placeLogical({ columns: 2, rows: 1, deviceIds: fleet.map(tablet => tablet.id) });
  const asset = await api.upload(fileURLToPath(new URL('./fixtures/images/two-colour.png', import.meta.url)));
  await api.scene({ type: 'image', asset: asset.id, fit: 'contain' });
  const config = async () => ConfigSchema.parse(await api.config());
  const original = await config();
  const sample = () => Promise.all(fleet.flatMap(tablet => [80, 220, 380, 580, 720].map(x => tabletPixel(tablet, x, 225))));
  await expect.poll(async () => Object.values((await config()).runtime.devices).map(item => item.render?.state))
    .toEqual(['displayed', 'displayed']);
  const originalPixels = await sample();
  await page.goto(`${server.origin}/controller/app/`);
  const layer = page.getByRole('group', { name: 'Canvas layer' });
  await layer.getByRole('button', { name: 'Tablets' }).click();
  await page.locator(`#tablet-row-${fleet[1]!.id}`).click();
  const rotate = page.getByRole('button', { name: 'Rotate selected tablet 90 degrees', exact: true });
  const { width: rotateWidth, height: rotateHeight } = (await rotate.boundingBox())!;
  expect(rotateWidth).toBeGreaterThanOrEqual(44);
  expect(rotateHeight).toBeGreaterThanOrEqual(44);
  const tabletWidth = page.getByRole('textbox', { name: 'Width', exact: true });
  await rotate.click();
  await expect(tabletWidth).toHaveValue('450');
  expect((await config()).layout).toEqual(original.layout);
  await rotate.press('Control+z');
  await expect(tabletWidth).toHaveValue('800');
  const x = page.getByRole('textbox', { name: 'X', exact: true });
  await x.fill('900');
  await x.press('Enter');
  await expect(page.getByRole('button', { name: 'Apply layout', exact: true })).toBeEnabled();

  await layer.getByRole('button', { name: 'Content' }).click();
  await page.getByRole('button', { name: 'Position image', exact: true }).click();
  const preview = page.locator('[data-stage="preview"]');
  const image = preview.locator('[data-image-handle="move"]');
  await expect(image).toBeVisible();
  const box = await image.boundingBox();
  if (!box) throw new Error('The image must have a drag surface.');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 25, box.y + box.height / 2 + 15, { steps: 4 });
  await page.mouse.up();
  await page.getByRole('button', { name: 'Image position', exact: true }).click();
  const position = page.getByRole('dialog', { name: 'Image position', exact: true });
  const width = position.getByRole('textbox', { name: 'Width' });
  await width.fill('720');
  await width.press('Enter');
  await position.getByRole('button', { name: 'Rotate 90°' }).click();
  await position.getByRole('button', { name: 'Close Image position' }).click();
  expect((await config()).scene).toEqual(original.scene);
  await page.getByRole('button', { name: 'Show on wall', exact: true }).click();
  await expect.poll(async () => (await config()).scene.content)
    .toMatchObject({ asset: asset.id, transform: { width: 720, angle: 90 } });
  const imagePublished = await config();
  expect(imagePublished.layout).toEqual(original.layout);
  await expect.poll(sample).not.toEqual(originalPixels);

  await layer.getByRole('button', { name: 'Tablets' }).click();
  await page.getByRole('button', { name: 'Apply layout', exact: true }).click();
  await expect.poll(async () => (await config()).layout).not.toEqual(original.layout);
  expect((await config()).scene).toEqual(imagePublished.scene);

  await layer.getByRole('button', { name: 'Content' }).click();
  await page.getByRole('button', { name: 'Image position', exact: true }).click();
  await position.getByRole('button', { name: 'Rotate 90°' }).click();
  await width.fill('480');
  await width.press('Enter');
  await position.getByRole('button', { name: 'Close Image position' }).click();
  await layer.getByRole('button', { name: 'Tablets' }).click();
  const adjustedX = page.getByRole('textbox', { name: 'X', exact: true });
  await adjustedX.fill('950');
  await adjustedX.press('Enter');
  await page.getByRole('button', { name: 'Apply layout', exact: true }).click();
  await expect(page.getByText('Layout applied.')).toBeVisible();
  expect((await config()).scene).toEqual(imagePublished.scene);
  await expect.poll(async () => Object.values((await config()).runtime.devices).map(item => item.render?.state))
    .toEqual(['displayed', 'displayed']);
  const beforeSecondPublish = await sample();
  await layer.getByRole('button', { name: 'Content' }).click();
  await page.getByRole('button', { name: 'Show on wall', exact: true }).click();
  await expect.poll(async () => (await config()).scene.content)
    .toMatchObject({ asset: asset.id, transform: { width: 480, angle: 180 } });
  await expect.poll(sample).not.toEqual(beforeSecondPublish);
});

test('image positioning uses the applied wall while a different grid is in preview', async ({ api, page, server, tablets, guard }) => {
  await guard(page);
  await tablets(1);
  const clear = await api.request.post('/api/v3/layout/clear', {
    headers: { 'If-Match': (await api.config()).etag }, data: { confirm: true },
  });
  expect(clear.ok(), await clear.text()).toBe(true);
  await api.placePhysical({ bounds: { x: 0, y: 0, width: 600, height: 450 }, slots: {} });
  const asset = await api.upload(fileURLToPath(new URL('./fixtures/images/two-colour.png', import.meta.url)));
  await api.scene({ type: 'image', asset: asset.id, fit: 'contain' });
  await page.goto(`${server.origin}/controller/app/`);
  const layer = page.getByRole('group', { name: 'Canvas layer' });
  await layer.getByRole('button', { name: 'Tablets' }).click();
  await page.getByRole('button', { name: 'New grid…', exact: true }).click();
  const grid = page.getByRole('dialog', { name: 'Build grid' });
  await grid.getByLabel('Tablet sizing').selectOption('logical');
  await grid.getByRole('button', { name: 'Preview grid', exact: true }).click();
  const applyLayout = page.getByRole('button', { name: 'Apply layout', exact: true });
  await expect(applyLayout).toBeEnabled();

  await layer.getByRole('button', { name: 'Content' }).click();
  await page.getByRole('button', { name: 'Position image', exact: true }).click();
  await page.getByRole('button', { name: 'Image position', exact: true }).click();
  const position = page.getByRole('dialog', { name: 'Image position' });
  await position.getByRole('button', { name: 'Rotate 90°' }).click();
  await position.getByRole('button', { name: 'Close Image position' }).click();
  await page.getByRole('button', { name: 'Show on wall', exact: true }).click();

  await expect.poll(async () => ConfigSchema.parse(await api.config()).scene.content)
    .toMatchObject({ asset: asset.id, transform: { space: 'physical', angle: 90 } });
  expect(ConfigSchema.parse(await api.config()).layout.kind).toBe('physical');
  await layer.getByRole('button', { name: 'Tablets' }).click();
  await expect(applyLayout).toBeVisible();
});
