import { expect, it } from 'vitest';
import type { PhysicalLayout } from '../api/layouts';
import { A, B } from '../session/testFixtures';
import { layoutPlacementProblems } from './layoutPlacement';

it('uses the rotated bodies and nudges for fixed bounds and overlap warnings', () => {
  const slot = { center_x_mm: 100, center_y_mm: 100, mount_angle: 45, nudge_x_mm: 0, nudge_y_mm: 0,
    profile_revision: 1, calibration_revision: 1 };
  const layout: PhysicalLayout = { kind: 'physical', sizing: { mode: 'fixed', padding: 0 },
    bounds: { x: 0, y: 0, width: 200, height: 200 },
    slots: { [A]: slot, [B]: { ...slot, center_x_mm: 79, center_y_mm: 121 } } };
  const profileFor = () => ({ active_width_mm: 100, active_height_mm: 20 });
  expect(layoutPlacementProblems(layout, profileFor)).toEqual({ outside: 0, overlap: false });
  layout.slots[B]!.nudge_y_mm = -15;
  expect(layoutPlacementProblems(layout, profileFor)).toEqual({ outside: 0, overlap: true });
  layout.slots[B]!.nudge_x_mm = -50;
  expect(layoutPlacementProblems(layout, profileFor)).toEqual({ outside: 1, overlap: false });
});
