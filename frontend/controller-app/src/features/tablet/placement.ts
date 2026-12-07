import type { Config } from '../../api/config';
import type { DeviceId } from '../../api/devices';
import type { Layout, Rect, Slot } from '../../api/layouts';
import { fitBounds } from '../../domain/physicalSizing';

const noSpace = 'No free space on the fixed wall for this tablet. Rearrange the tablets, increase the wall bounds, or use Fit to tablets.';

function startPosition(bounds: Rect, occupied: Rect[], width: number, height: number, fit: boolean) {
  const right = occupied.map(box => box.x + box.width);
  if (fit) return occupied.length
    ? { x: Math.max(...right), y: Math.min(...occupied.map(box => box.y)) }
    : { x: bounds.x, y: bounds.y };
  const xOptions = [bounds.x, ...right.filter(x => x > bounds.x)].sort((a, b) => a - b);
  const yOptions = [bounds.y, ...occupied.map(box => box.y + box.height).filter(y => y > bounds.y)].sort((a, b) => a - b);
  const tolerance = 1e-8;
  for (const y of yOptions) for (const x of xOptions) {
    if (x + width > bounds.x + bounds.width + tolerance || y + height > bounds.y + bounds.height + tolerance) continue;
    if (occupied.every(box => x >= box.x + box.width - tolerance || x + width <= box.x + tolerance
      || y >= box.y + box.height - tolerance || y + height <= box.y + tolerance)) return { x, y };
  }
  return null;
}

export function tabletPlacement(layout: Layout, id: DeviceId, config: Config, aspect: number):
  { layout: Layout; reason?: never } | { reason: string; layout?: never } {
  const fit = layout.sizing.mode === 'tablets';
  if (layout.kind === 'logical') {
    const occupied = Object.values(layout.placements).map(box => ({ x: box.x, y: box.y, width: box.w, height: box.h }));
    const height = occupied[0]?.height ?? layout.height;
    const h = Math.max(1, Math.round(fit ? height : Math.min(height, layout.height / 2, layout.width / (2 * aspect))));
    const w = Math.max(1, Math.round(h * aspect));
    const position = startPosition({ x: 0, y: 0, width: layout.width, height: layout.height }, occupied, w, h, fit);
    if (!position) return { reason: noSpace };
    return { layout: { ...layout, placements: { ...layout.placements,
      [id]: { device_id: id, ...position, w, h, bezel: { top: 0, right: 0, bottom: 0, left: 0 } } } } };
  }
  const profile = config.displays.filter(item => item.device_id === id).sort((a, b) => b.revision - a.revision)[0];
  const calibration = profile && config.calibrations.filter(item => item.device_id === id && item.profile_revision === profile.revision)
    .sort((a, b) => b.revision - a.revision)[0];
  if (!profile || !calibration) return { reason: 'Choose a model or measure and calibrate this tablet before placing it on the measured wall.' };
  const profiles = [...config.displays, ...config.referenced_displays];
  const profileFor = (deviceId: string, revision?: number) => {
    const display = profiles.find(item => item.device_id === deviceId && item.revision === revision);
    if (!display) return undefined;
    const { top, right, bottom, left } = display.bezels;
    return { ...display, bezels: { top, right, bottom, left } };
  };
  const occupied: Rect[] = [];
  for (const [deviceId, slot] of Object.entries(layout.slots)) {
    const result = fitBounds({ [deviceId]: slot }, profileFor);
    if (!result.bounds) return { reason: result.error ?? 'An existing tablet is missing its display profile.' };
    occupied.push(result.bounds);
  }
  const width = profile.active_width_mm + profile.bezels.left + profile.bezels.right;
  const height = profile.active_height_mm + profile.bezels.top + profile.bezels.bottom;
  const position = startPosition(layout.bounds, occupied, width, height, fit);
  if (!position) return { reason: noSpace };
  const slot: Slot = { center_x_mm: position.x + width / 2, center_y_mm: position.y + height / 2,
    mount_angle: 0, nudge_x_mm: 0, nudge_y_mm: 0, profile_revision: profile.revision, calibration_revision: calibration.revision };
  return { layout: { ...layout, slots: { ...layout.slots, [id]: slot } } };
}
