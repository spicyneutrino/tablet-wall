import { ConfigSchema } from '../src/api/config';
import { test, expect } from './fixtures';
import { fleet as fixtureFleet } from './fixtures/fleet';

test.use({ serverScope: 'layout-placement' });

test('physical dragging follows the selected reference grid in Preview', async ({ api, page, server, tablets, writes, guard }) => {
  await guard(page);
  const [tablet] = await tablets(1);
  if (!tablet) throw new Error('Expected a registered tablet');
  const id = tablet.id;
  const put = async (path: string, data: object) => {
    const result = await api.request.put(path, { headers: { 'If-Match': (await api.config()).etag }, data });
    expect(result.ok(), await result.text()).toBe(true);
  };
  await put(`/api/v3/displays/${id}`, {
    active_width_mm: 100, active_height_mm: 56.25, bezels: { top: 0, right: 0, bottom: 0, left: 0 },
    panel_pixels: { width: 800, height: 450 }, label: 'Guide test tablet', provenance: 'manual',
  });
  await put(`/api/v3/calibrations/${id}`, {
    profile_revision: 1, viewport_width: 800, viewport_height: 450, dpr: 1, orientation: 0, mode: 'tab',
    quarter_turn: 0, panel_offset_mm: [0, 0], mm_per_css: [0.125, 0.125], anchor_edge: 'top-left',
    uncertainty_mm: 0, method: 'manual',
  });
  const bounds = { x: 20, y: 30, width: 400, height: 270 };
  const start = { center_x_mm: 170, center_y_mm: 120 };
  await api.placePhysical({ bounds, slots: { [id]: { ...start, mount_angle: 0, nudge_x_mm: 0, nudge_y_mm: 0,
    profile_revision: 1, calibration_revision: 1, participating: true } } });
  const requests = writes(page);
  await page.goto(`${server.origin}/controller/app/`);
  await page.getByRole('group', { name: 'Canvas layer' }).getByRole('button', { name: 'Tablets' }).click();
  await page.getByRole('button', { name: 'Alignment guides' }).click();
  const settings = page.getByRole('dialog', { name: 'Alignment guides' });
  await settings.getByLabel('Reference grid').selectOption('wide');
  await settings.press('Escape');
  await expect(settings).toBeHidden();
  const overlay = page.locator('[data-stage="preview"] rect[fill$="-guides)"]');
  await expect(overlay).toBeVisible();
  const pattern = page.locator('[data-stage="preview"] pattern[id$="-guides"]');
  await expect(pattern).toHaveAttribute('x', '20');
  await expect(pattern).toHaveAttribute('y', '30');
  await expect(pattern).toHaveAttribute('width', '25');
  await expect(pattern).toHaveAttribute('height', '30');
  const canvas = page.getByRole('group', { name: 'Layout canvas' });
  const screen = canvas.locator(`rect[data-edit-id="${id}"]`);
  await expect(screen).toBeVisible();
  await screen.scrollIntoViewIfNeeded();
  const drag = await canvas.evaluate((svg, { x, y }) => {
    if (!(svg instanceof SVGSVGElement)) throw new Error('Expected layout canvas');
    const matrix = svg.getScreenCTM();
    if (!matrix) throw new Error('Expected canvas screen coordinates');
    return [new DOMPoint(x, y), new DOMPoint(x + 24, y + 29)].map(point => {
      const { x, y } = point.matrixTransform(matrix);
      return { x, y };
    });
  }, { x: start.center_x_mm, y: start.center_y_mm });
  await page.mouse.move(drag[0]!.x, drag[0]!.y);
  await page.mouse.down();
  await page.mouse.move(drag[1]!.x, drag[1]!.y, { steps: 8 });
  await page.mouse.up();
  await expect(page.locator('[data-position-readout]')).toHaveText(/x 195\s+y 150 mm/);
  expect(requests).toHaveLength(0);
  expect((await api.config()).layout).toMatchObject({ slots: { [id]: start } });
  await page.getByRole('button', { name: 'Apply layout', exact: true }).click();
  await expect.poll(async () => (await api.config()).layout).toMatchObject({
    bounds, slots: { [id]: { center_x_mm: 195, center_y_mm: 150 } },
  });
  expect(requests).toHaveLength(1);
});

test('a full fixed wall refuses automatic placement and previews the fit before applying', async ({ api, page, server, tablets, writes, guard }) => {
  await guard(page);
  const requests = writes(page);
  const fleet = await tablets(3);
  const [first, , third] = fleet;
  await api.placeLogical({ columns: 2, rows: 1, deviceIds: fleet.slice(0, 2).map(tablet => tablet.id) });
  await page.goto(`${server.origin}/controller/app/`);
  const firstRow = page.locator(`#tablet-row-${first!.id}`);
  const thirdRow = page.locator(`#tablet-row-${third!.id}`);
  await thirdRow.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('button', { name: 'Place tablet', exact: true })).toBeDisabled();
  await expect(dialog.getByText(/no free space on the fixed wall/i)).toBeVisible();
  await dialog.getByRole('button', { name: /Close/ }).click();
  expect(requests).toHaveLength(0);

  await page.getByRole('group', { name: 'Canvas layer' }).getByRole('button', { name: 'Tablets' }).click();
  await firstRow.click();
  const canvas = page.getByRole('group', { name: 'Layout canvas' });
  await canvas.press('r');
  const apply = page.getByRole('button', { name: 'Apply layout', exact: true });
  await expect(page.getByText(/extends beyond the fixed wall/i)).toBeVisible();
  await expect(apply).toBeEnabled();
  if ((page.viewportSize()?.width ?? 0) < 640) {
    const undo = page.locator('.preview-tools').getByRole('button', { name: 'Undo layout edit' });
    const redo = page.locator('.preview-tools').getByRole('button', { name: 'Redo layout edit' });
    await undo.click();
    await expect(redo).toBeEnabled();
  } else await canvas.press('Control+z');
  await expect(page.getByText(/extends beyond the fixed wall/i)).toHaveCount(0);
  const x = page.getByRole('textbox', { name: 'X', exact: true });
  await x.fill('10');
  await x.press('Enter');
  await expect(page.getByText(/tablet bodies overlap/i)).toBeVisible();
  await canvas.press('Control+z');
  await expect(page.getByText(/tablet bodies overlap/i)).toHaveCount(0);

  await page.getByRole('button', { name: 'Layout tools' }).click();
  await page.getByRole('menuitem', { name: 'Fit to tablets' }).click();
  await thirdRow.click();
  await expect(dialog.getByText(/1600 × 450 to 2400 × 450 canvas units/i)).toBeVisible();
  await dialog.getByRole('button', { name: 'Place tablet', exact: true }).click();
  await expect(canvas).toBeFocused();
  await expect(canvas.locator(`[data-edit-id="${third!.id}"]`).first()).toBeVisible();
  await expect(page.getByText(/1600 × 450 to 2400 × 450 canvas units/i)).toBeVisible();
  const wallBounds = page.getByRole('region', { name: 'Preview' }).getByRole('group', { name: 'Wall preview' })
    .locator('clipPath[id$="-wall"] rect');
  await expect(wallBounds).toHaveAttribute('width', '2400');
  await expect(wallBounds).toHaveAttribute('height', '450');
  expect(ConfigSchema.parse(await api.config()).layout).toMatchObject({ width: 1600 });
  await apply.click();
  await expect.poll(async () => ConfigSchema.parse(await api.config()).layout).toMatchObject({
    width: 2400, height: 450, placements: { [third!.id]: { x: 1600, w: 800, h: 450 } },
  });
});

test('a new grid uses the wall scale for late arrivals and previews from its explicit button', async ({ api, page, server, tablets, writes, guard }) => {
  await guard(page);
  const requests = writes(page);
  const fleet = await tablets(2);
  await api.placeLogical({ columns: 2, rows: 1, cellWidth: 500, cellHeight: 889, deviceIds: fleet.map(tablet => tablet.id) });
  await page.goto(`${server.origin}/controller/app/`);
  await page.getByRole('group', { name: 'Canvas layer' }).getByRole('button', { name: 'Tablets' }).click();
  await page.getByRole('button', { name: 'New grid…' }).click();
  const dialog = page.getByRole('dialog', { name: 'Build grid' });
  const columns = dialog.getByRole('spinbutton', { name: 'Columns' });
  await columns.fill('3');
  await columns.press('Enter');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('alert')).toHaveCount(0);
  expect(requests.filter(request => request.url().endsWith('/api/v3/grid/preview'))).toHaveLength(0);
  const lateId = fixtureFleet[2].id;
  await tablets(1, { ids: [lateId], viewport: { width: 450, height: 800 } });
  const member = dialog.locator(`[data-grid-device="${lateId}"]`);
  await member.getByRole('button', { name: /Include/ }).click();
  await expect(member.getByText(/500 × 889 canvas units · viewport/)).toBeVisible();
  await dialog.getByRole('spinbutton', { name: 'Rows' }).fill('1');
  const preview = dialog.getByRole('button', { name: /Preview grid|Rebuild preview/ });
  await preview.focus();
  const response = page.waitForResponse(response => response.url().endsWith('/api/v3/grid/preview') && response.ok());
  await preview.press('Enter');
  const body = (await response).request().postDataJSON();
  expect(body.logical_sizes[lateId]).toEqual({ w: 500, h: 889 });
  await expect(dialog).toBeHidden();
});
