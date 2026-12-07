import type { Layout } from '../api/layouts';
import { bounds } from './layout';
import { panels } from './stagePanels';
import type { PlacedPanel } from './stagePanels';

const tolerance = 1e-8;

function footprint({ body, angle }: PlacedPanel) {
  const radians = angle * Math.PI / 180;
  const xAxis = { x: Math.cos(radians), y: Math.sin(radians) };
  const yAxis = { x: -xAxis.y, y: xAxis.x };
  const { width, height } = body;
  return {
    x: body.x + width / 2,
    y: body.y + height / 2,
    axes: [xAxis, yAxis],
    radius: (axis: { x: number; y: number }) =>
      (width * Math.abs(axis.x * xAxis.x + axis.y * xAxis.y)
        + height * Math.abs(axis.x * yAxis.x + axis.y * yAxis.y)) / 2,
  };
}

export function layoutPlacementProblems(layout: Layout, profileFor: Parameters<typeof panels>[1]) {
  const wall = bounds(layout);
  const bodies = panels(layout, profileFor).flatMap(panel => panel.missing ? [] : [footprint(panel)]);
  let outside = 0;
  let overlap = false;
  for (const [index, body] of bodies.entries()) {
    if (layout.sizing.mode === 'fixed') {
      const rx = body.radius({ x: 1, y: 0 }), ry = body.radius({ x: 0, y: 1 });
      if (body.x - rx < wall.x - tolerance || body.x + rx > wall.x + wall.width + tolerance
        || body.y - ry < wall.y - tolerance || body.y + ry > wall.y + wall.height + tolerance) outside++;
    }
    if (!overlap) {
      // Two rotated rectangles overlap only if their projections overlap on all four axes.
      overlap = bodies.slice(0, index).some(other => [...body.axes, ...other.axes].every(axis => {
        const distance = Math.abs((other.x - body.x) * axis.x + (other.y - body.y) * axis.y);
        return distance + tolerance < body.radius(axis) + other.radius(axis);
      }));
    }
  }
  return { outside, overlap };
}

export function fitSizeNotice(before: Layout, after: Layout) {
  if (before.kind !== after.kind || after.sizing.mode !== 'tablets') return '';
  const from = bounds(before), to = bounds(after);
  if (Math.abs(from.width - to.width) < tolerance && Math.abs(from.height - to.height) < tolerance) return '';
  const dimensions = ({ width, height }: { width: number; height: number }) =>
    `${Number(width.toFixed(2))} × ${Number(height.toFixed(2))}`;
  return `Applying changes the wall from ${dimensions(from)} to ${dimensions(to)} ${after.kind === 'physical' ? 'mm' : 'canvas units'} and re-slices the content.`;
}
