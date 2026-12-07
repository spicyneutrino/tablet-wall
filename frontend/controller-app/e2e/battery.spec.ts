import { fileURLToPath } from 'node:url';
import { test, expect } from './fixtures';
import { fleet, imageColors } from './fixtures/fleet';

test.use({ serverScope: 'battery-acceptance' });

test('battery telemetry reaches the controller while the tablet displays the wall', async ({
  browser, server, api, tabletPixel, guard, page,
}) => {
  test.setTimeout(90_000);
  const id = fleet[0].id;
  const context = await browser.newContext({ viewport: fleet[0].viewport });
  const unsupportedContext = await browser.newContext({ viewport: fleet[1].viewport });
  try {
    await context.addInitScript((deviceId) => {
      localStorage.setItem('tablet-wall-device-id', deviceId);
      const battery = Object.assign(new EventTarget(), { level: 0.2, charging: false });
      Object.defineProperty(navigator, 'getBattery', { configurable: true, value: () => Promise.resolve(battery) });
      Object.defineProperty(window, 'testBattery', { value: battery });
    }, id);
    const tabletPage = await context.newPage();
    await guard(tabletPage);
    await tabletPage.goto(`${server.origin}/client/`);
    const tablet = { id, context, page: tabletPage };
    await unsupportedContext.addInitScript((deviceId) => {
      localStorage.setItem('tablet-wall-device-id', deviceId);
      Object.defineProperty(navigator, 'getBattery', { configurable: true, value: undefined });
    }, fleet[1].id);
    const unsupportedPage = await unsupportedContext.newPage();
    await guard(unsupportedPage);
    await unsupportedPage.goto(`${server.origin}/client/`);
    await expect.poll(async () => (await api.config()).runtime.devices[id]?.online).toBe(true);
    await api.placeLogical({ columns: 1, rows: 1, deviceIds: [id] });
    const asset = await api.upload(fileURLToPath(new URL('./fixtures/images/two-colour.png', import.meta.url)));
    await api.scene({ type: 'image', asset: asset.id, fit: 'cover' });
    await expect.poll(async () => (await api.config()).runtime.devices[id]?.render.state).toBe('displayed');
    const centre = await tabletPage.locator('#surface').evaluate((canvas: HTMLCanvasElement) => ({ x: canvas.width / 4, y: canvas.height / 2 }));
    await expect.poll(async () => {
      const pixel = await tabletPixel(tablet, centre.x, centre.y);
      return Math.max(...imageColors.left.map((channel, i) => Math.abs(channel - (pixel[i] ?? -255))));
    }).toBeLessThanOrEqual(30);

    await guard(page);
    await page.goto(`${server.origin}/controller/app/`, { waitUntil: 'networkidle' });
    const row = page.locator(`#tablet-row-${id}`);
    await expect(row).toBeVisible();
    await row.click();
    const batteryFact = page.locator('.tablet-facts dt').filter({ hasText: /^Browser battery$/ }).locator('xpath=following-sibling::dd[1]');
    await expect(batteryFact).toHaveText('20% · Discharging', { timeout: 15_000 });
    await expect(row.getByText(/battery ·/i)).toHaveCount(0);

    async function changeBattery(level: number, charging: boolean) {
      await tabletPage.evaluate(({ level, charging }) => {
        const battery = Reflect.get(window, 'testBattery');
        battery.level = level;
        battery.charging = charging;
        battery.dispatchEvent(new Event('levelchange'));
        battery.dispatchEvent(new Event('chargingchange'));
      }, { level, charging });
    }
    await changeBattery(0.19, false);
    await expect(row.getByText('Low battery · 19%')).toBeVisible({ timeout: 15_000 });
    await expect(batteryFact).toHaveText('19% · Discharging');
    await expect(page.locator('#wall-status-cause')).toHaveText(/Low battery · 19%/);
    await expect(tabletPage.locator('#battery-notice')).toBeHidden();

    await changeBattery(0.09, false);
    await expect(row.getByText('Critical battery · 9%')).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('#wall-status-cause')).toHaveText(/Critical battery · 9%/);
    await expect(tabletPage.getByText(/please charge/i)).toBeVisible();
    await changeBattery(0.09, true);
    await expect(row.getByText(/battery ·/i)).toHaveCount(0, { timeout: 15_000 });
    await expect(batteryFact).toHaveText('9% · Charging');
    await expect(page.locator('#wall-status-cause')).not.toHaveText(/battery/i);
    await expect(tabletPage.locator('#battery-notice')).toBeHidden();

    await changeBattery(0.09, false);
    await expect(row.getByText('Critical battery · 9%')).toBeVisible({ timeout: 15_000 });
    await expect(tabletPage.getByText(/please charge/i)).toBeVisible();
    await tabletPage.reload();
    await expect(batteryFact).toHaveText('20% · Discharging', { timeout: 15_000 });
    await expect(row.getByText(/battery ·/i)).toHaveCount(0);
    await expect(tabletPage.locator('#battery-notice')).toBeHidden();

    await page.getByLabel('Select tablet', { exact: true }).selectOption(fleet[1].id);
    await expect(batteryFact.getByText('Unavailable', { exact: true })).toBeVisible();
    await expect.poll(async () => (await api.config()).runtime.devices[id]?.render.state).toBe('displayed');
  } finally {
    await Promise.all([context.close(), unsupportedContext.close()]);
  }
});
