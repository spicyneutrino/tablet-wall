import { fileURLToPath } from 'node:url';
import { test, expect } from '../fixtures';
import { ConfigSchema } from '../../src/api/config';

test.use({ serverScope: 'logical-grid' });

test('a logical wall keeps its image while the grid is previewed and shows the grid after publishing', async ({ server, api, tablets, page, tabletPixel }) => {
  const fleet = await tablets(2);
  const tabletIds = fleet.map(tablet => tablet.id);
  await api.placeLogical({ columns: 2, rows: 1, deviceIds: tabletIds });
  const poster = await api.upload(fileURLToPath(new URL('../fixtures/images/two-colour.png', import.meta.url)));
  await api.scene({ type: 'image', asset: poster.id, fit: 'contain' });
  await page.goto(`${server.origin}/controller/app/`);
  const grid = page.getByRole('button', { name: 'Calibration grid', exact: true });
  await grid.click();
  await expect(page.getByText('Calibration grid, not on the wall yet')).toBeVisible();
  const currentContent = async () => ConfigSchema.parse(await api.config()).scene.content;
  expect(await currentContent()).toMatchObject({ asset: poster.id });
  const published = page.waitForResponse(response => response.url().endsWith('/api/v3/test-pattern') && response.ok());
  await page.getByRole('button', { name: 'Show on wall', exact: true }).click();
  const pattern = await (await published).json();
  expect(pattern.metadata).toMatchObject({ columns: 16, rows: 9, bounds_mm: null });
  await expect.poll(currentContent).toMatchObject({ type: 'image', asset: pattern.id });
  await expect.poll(async () => {
    const config = await api.config();
    return tabletIds.map(id => config.runtime.devices[id]?.render.state);
  }).toEqual(['displayed', 'displayed']);
  for (const tablet of fleet) {
    await expect.poll(() => tabletPixel(tablet, 37, 53)).toEqual([0, 0, 0, 255]);
  }
});
