import type { Config } from '../api/config';
import { DeviceIdSchema } from '../api/devices';
import type { DeviceId, DeviceStatus } from '../api/devices';
import type { WallStore } from '../state/store';
import { entries } from './layout';
import { rosterStatus, tabletState } from './status';
import { projectRoster } from './roster';

export type TabletName = { deviceId: DeviceId; name: string };
export type DraftKind = 'arrangement' | 'content' | 'grid' | 'form';

export type NextStep =
  | { kind: 'uncertain' }
  | { kind: 'unreachable' }
  | { kind: 'conflict'; draft: DraftKind }
  | { kind: 'tablet-offline'; placement: 'reserved'; tablet: TabletName; candidate?: TabletName }
  | { kind: 'tablet-offline'; placement: 'unplaced'; tablet: TabletName }
  | { kind: 'wrong-content'; tablet: TabletName; reason?: string }
  | { kind: 'add-tablet' }
  | { kind: 'arrange'; tablet: TabletName }
  | { kind: 'show-image' };

function tabletName(config: Config, roster: Record<string, DeviceStatus>, id: string): TabletName {
  const deviceId = DeviceIdSchema.parse(id);
  const device = roster[deviceId];
  const name = config.device_labels[deviceId] || device?.label
    || (device?.number ? `Tablet ${device.number}` : 'Unregistered tablet');
  return { deviceId, name };
}

function conflictDraft(state: WallStore): DraftKind | null {
  if (state.arrangement?.conflict) return 'arrangement';
  if (state.content.conflict) return 'content';
  if (state.grid?.stale) return 'grid';
  if (Object.values(state.forms).some((form) => form?.conflict)) return 'form';
  return null;
}

function replacementCandidate(config: Config, roster: Record<string, DeviceStatus>, placed: string[]): TabletName | undefined {
  const placedIds = new Set(placed);
  const order = (id: string) => roster[id]?.number ?? Infinity;
  const candidate = Object.keys(roster)
    .filter((id) => roster[id]?.online === true && !placedIds.has(id))
    .sort((a, b) => order(a) - order(b) || a.localeCompare(b))
    .at(-1);
  return candidate ? tabletName(config, roster, candidate) : undefined;
}

export function nextStep(state: WallStore): NextStep | null {
  const { server, clock } = state;
  if (server.uncertain) return { kind: 'uncertain' };
  if (server.rosterUnreachable) return { kind: 'unreachable' };
  const conflict = conflictDraft(state);
  if (conflict) return { kind: 'conflict', draft: conflict };

  const config = server.config;
  if (!config || server.rosterError) return null;
  const roster = server.roster;
  const placements = entries(config.layout);
  const placed = Object.keys(placements);
  const view = projectRoster(config, roster);
  const stateOf = (id: string) => rosterStatus(tabletState(view, id, clock.nowMono));

  const offline = placed.find((id) => stateOf(id).key === 'offline');
  if (offline) {
    const candidate = replacementCandidate(config, roster, placed);
    return candidate
      ? { kind: 'tablet-offline', placement: 'reserved', tablet: tabletName(config, roster, offline), candidate }
      : { kind: 'tablet-offline', placement: 'reserved', tablet: tabletName(config, roster, offline) };
  }
  const wrong = placed.find((id) => stateOf(id).key === 'wrong-content');
  if (wrong) {
    const mapping = roster[wrong]?.mapping;
    return { kind: 'wrong-content', tablet: tabletName(config, roster, wrong),
      ...(mapping?.state === 'unsupported_client' && mapping.reason ? { reason: mapping.reason } : {}) };
  }

  const registrations = Object.entries(roster);
  if (!registrations.length) return { kind: 'add-tablet' };
  const unplaced = registrations.filter(([id]) => !placements[id]);
  const draftPlacements = entries(state.arrangement?.draft);
  const nextTablet = unplaced.filter(([id, device]) => device.online && !draftPlacements[id])
    .sort(([a, first], [b, second]) => (first.number ?? Infinity) - (second.number ?? Infinity) || a.localeCompare(b))[0];
  if (nextTablet) return { kind: 'arrange', tablet: tabletName(config, roster, nextTablet[0]) };
  const offlineUnplaced = unplaced.find(([, device]) => !device.online);
  if (offlineUnplaced) {
    return { kind: 'tablet-offline', placement: 'unplaced', tablet: tabletName(config, roster, offlineUnplaced[0]) };
  }
  const participating = Object.values(placements).some(entry => !('participating' in entry) || entry.participating !== false);
  if (!unplaced.length && participating && config.scene.content.type !== 'image') return { kind: 'show-image' };
  return null;
}
