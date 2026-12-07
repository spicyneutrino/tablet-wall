import { test, expect } from './fixtures';

test.use({ serverScope: 'board-status-line' });

test('keeps the phone title and wall status readable and lists devices before models', async ({ server, tablets, page }, info) => {
  test.skip(info.project.name !== 'phone', 'Exercises the two phone widths in one browser');
  await tablets(1);
  await page.goto(`${server.origin}/controller/app/`);
  const header = page.locator('header.appbar');
  const status = header.getByRole('button', { name: 'No tablets on wall' });
  await expect(status).toBeVisible();
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    const visibleText = [
      header.getByRole('heading', { name: 'Tablet wall' }),
      status,
      page.getByRole('region', { name: 'Preview' }).getByText('Same as the wall', { exact: true }),
    ];
    for (const locator of visibleText) {
      const { fits, lines } = await locator.evaluate(element => {
        const range = document.createRange();
        range.selectNodeContents(element);
        const text = [...range.getClientRects()].filter(rect => rect.height > 0);
        const bounds = element.getBoundingClientRect();
        return {
          fits: text.every(rect => rect.right <= Math.min(bounds.right + 1, document.documentElement.clientWidth)),
          lines: bounds.height / parseFloat(getComputedStyle(element).lineHeight),
        };
      });
      expect(fits).toBe(true);
      if (locator === status) expect(lines).toBeLessThan(3.5);
    }
  }
  await header.getByRole('link', { name: 'Devices' }).click();
  const inventory = page.getByRole('heading', { name: 'Connected tablets' });
  const models = page.getByRole('heading', { name: 'Supported models' });
  await expect(models).toBeVisible();
  expect((await inventory.boundingBox())?.y).toBeLessThan((await models.boundingBox())?.y ?? 0);
});

test('tablet status words stay on one line at 1440', async ({ server, tablets, page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await tablets(2);
  await page.goto(`${server.origin}/controller/app/`, { waitUntil: 'networkidle' });
  const state = page.locator('.tablet-row .state').filter({ hasText: 'Not placed' }).first();
  await expect(state).toBeVisible();
  const { height, lineHeight } = await state.evaluate((el) => {
    const style = getComputedStyle(el);
    return {
      height: el.getBoundingClientRect().height,
      lineHeight: style.lineHeight === 'normal' ? parseFloat(style.fontSize) * 1.5 : parseFloat(style.lineHeight),
    };
  });
  expect(height).toBeLessThan(lineHeight * 1.5);
});

test('the Devices page saves a model choice and restores it on reload', async ({ server, tablets, page, guard }) => {
  await guard(page);
  await tablets(1);
  await page.goto(`${server.origin}/controller/app/`);
  await page.getByRole('link', { name: 'Devices', exact: true }).click();
  const inventory = page.getByRole('region', { name: 'Connected tablets' });
  const model = inventory.getByRole('combobox', { name: 'Model' });
  await expect(model).toBeEnabled();
  await model.selectOption('manual');
  await expect(inventory.getByRole('status')).toHaveText('Model setting saved.');
  await page.reload();
  await expect(model).toHaveValue('manual');
  await page.getByRole('link', { name: 'Back to wall' }).click();
  await expect(page.getByRole('region', { name: 'Preview' })).toBeVisible();
});
