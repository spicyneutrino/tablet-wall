import { DeviceIdSchema } from '../../api/devices';
import { entries } from '../../domain/layout';
import { projectRoster } from '../../domain/roster';
import { aggregate, needsAttention, rosterStatus, tabletState } from '../../domain/status';
import type { DeviceStatus } from '../../api/devices';
import type { ServerState } from '../../session/session';

export function boardView(server: ServerState, nowMono: number) {
  const config = server.config;
  const projected = config ? projectRoster(config, server.roster) : null;
  const unavailable = server.rosterUnreachable || !!server.rosterError;
  const ids = new Set([...Object.keys(entries(config?.layout)), ...Object.keys(server.roster)]);
  const tablets = [...ids].map(key => {
    const id = DeviceIdSchema.parse(key), device = server.roster[id];
    const evidence = projected ? tabletState(projected, id, nowMono)
      : { status: 'unknown', text: 'Unknown', showing: false, online: false };
    const state = unavailable ? { ...evidence, status: 'unknown', text: 'Unknown', showing: false } : evidence;
    const roster = rosterStatus(evidence);
    const word = unavailable ? 'Unknown' : state.showing ? 'Showing'
      : state.status === 'unknown' ? state.text.split(' · ')[0]!
        : roster.key !== 'connected' ? roster.word : state.text.split(' · ')[0]!;
    const battery = batteryAlert(device, unavailable);
    const tone = unavailable ? 'muted' : battery ? battery.startsWith('Critical') ? 'err' : 'warn' : state.showing ? 'ok'
      : !needsAttention(state) ? 'muted' : roster.key === 'offline' ? 'warn'
        : roster.tone === 'failure' ? 'err' : 'muted';
    const assignment = config?.tablet_assignments[id];
    return { id, ...state, word, tone, battery, attention: needsAttention(state) || battery !== null, number: device?.number,
      name: config?.device_labels[id] || device?.label || `Tablet ${device?.number ?? id.slice(-6)}`,
      model: assignment && assignment.model_id !== null ? assignment.model.label : 'Model not set',
      lastSeen: device?.last_seen ?? null };
  }).sort((a, b) => (a.number ?? Infinity) - (b.number ?? Infinity) || a.id.localeCompare(b.id));
  const counts = projected ? aggregate(projected, nowMono) : { showing: 0, total: 0 };
  const showing = unavailable ? 0 : counts.showing;
  return { tablets, showing, total: counts.total,
    summary: counts.total ? `${showing} of ${counts.total} showing` : 'No tablets on the wall' };
}

export function reportAge(lastSeen: string | null, now: number) {
  const seen = lastSeen ? Date.parse(lastSeen) : NaN;
  if (!Number.isFinite(seen)) return { label: 'No report', description: 'No last-seen report' };
  const minutes = Math.floor(Math.max(0, now - seen) / 60_000);
  const label = minutes < 1 ? 'just now' : minutes < 60 ? `${minutes} min`
    : minutes < 1440 ? `${Math.floor(minutes / 60)} hr` : `${Math.floor(minutes / 1440)} d`;
  return { label, description: `Last seen ${label}` };
}

export function offlineDuration(lastSeen: string | null, now: number): string | null {
  const seen = lastSeen ? Date.parse(lastSeen) : NaN;
  if (!Number.isFinite(seen)) return null;
  const minutes = Math.floor(Math.max(0, now - seen) / 60_000);
  const count = (value: number, unit: string) => `${value} ${unit}${value === 1 ? '' : 's'}`;
  return minutes < 1 ? 'less than a minute' : minutes < 60 ? count(minutes, 'minute')
    : minutes < 1440 ? count(Math.floor(minutes / 60), 'hour') : count(Math.floor(minutes / 1440), 'day');
}

export function observedBattery(device: DeviceStatus | undefined, stale: boolean) {
  return !stale && device?.online ? device.battery ?? null : null;
}

const SEVERE = new Set(['failed', 'blocked', 'hidden', 'unsupported', 'unsupported_client',
  'unsupported_content', 'viewport_mismatch', 'zoom_changed', 'mapping_mismatch', 'invalid',
  'invalid_mapping', 'stale_calibration', 'needs_calibration', 'needs_profile', 'missing_profile',
  'missing_calibration', 'stale', 'offline', 'unknown']);

export function primaryProblem<T extends { attention: boolean; status: string; online: boolean; battery: string | null }>(
  tablets: T[],
): T | null {
  return tablets.find(tablet => tablet.attention && SEVERE.has(tablet.status))
    ?? tablets.find(tablet => tablet.status === 'unplaced' && !tablet.online)
    ?? tablets.find(tablet => tablet.battery !== null)
    ?? tablets.find(tablet => tablet.attention)
    ?? null;
}

export function batteryAlert(device: DeviceStatus | undefined, stale: boolean) {
  const battery = observedBattery(device, stale);
  if (!battery || battery.charging || battery.percent >= 20) return null;
  return `${battery.percent < 10 ? 'Critical' : 'Low'} battery · ${battery.percent}%`;
}
