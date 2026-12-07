import { useState } from 'react';
import { BatteryCharging, Tablet } from 'lucide-react';
import type { Config } from '../../api/config';
import { DeviceIdSchema } from '../../api/devices';
import type { DeviceId, DeviceStatus } from '../../api/devices';
import { assignmentBody, deviceMessage, setDeviceModel } from '../../state/commands/devices';
import { useWallStore } from '../../state/hooks';
import { Field } from '../../ui/Field';
import { Select } from '../../ui/Input';
import { observedBattery } from '../board/model';
import { useShell } from '../preview/ShellContext';
import './devices.css';

type Models = Config['tablet_models'];

function DeviceCard({ id, device, config, stale, blocked }: {
  id: DeviceId; device: DeviceStatus; config: Config; stale: boolean; blocked: boolean;
}) {
  const { session } = useShell();
  const [pending, setPending] = useState<string | null>(null);
  const [result, setResult] = useState<{ text: string; error: boolean } | null>(null);
  const models = config.tablet_models;
  const assignment = config.tablet_assignments[id];
  const candidates = (device.model_suggestions ?? [])
    .flatMap(key => models[key] ? [models[key].label] : []);
  const choice = assignment?.mode === 'explicit' ? assignment.model_id : assignment?.mode ?? 'auto';
  const name = config.device_labels[id] || device.label || `Tablet ${device.number ?? id.slice(-6)}`;
  const model = assignment?.model_id ? assignment.model.label
    : choice === 'manual' ? 'Manual measurements'
      : candidates.length === 1 ? candidates[0] : candidates.length > 1 ? 'Multiple model matches' : 'Model unknown';
  const hint = !assignment?.model_id && choice === 'auto' && candidates.length > 0
    ? candidates.length === 1 ? 'Suggested by screen size and pixel density. Choose the model to confirm.'
      : candidates.join(' or ') + '. Choose the one you have.'
    : undefined;
  const battery = observedBattery(device, stale);
  const viewport = !stale && device.online ? device.viewport : null;

  async function changeModel(next: string) {
    const body = assignmentBody(next);
    if (!body || blocked || pending || next === choice) return;
    setResult(null);
    setPending(next);
    try {
      const outcome = await setDeviceModel(session, id, body);
      setResult(outcome.kind === 'ok' ? { text: 'Model setting saved.', error: false }
        : { text: deviceMessage(outcome), error: true });
    } catch {
      setResult({ text: 'Could not confirm the model setting. Refresh status and try again.', error: true });
    } finally {
      setPending(null);
    }
  }

  return <article className="device-card" aria-labelledby={`device-${id}`}>
    <header className="device-card-header">
      <span className="device-card-icon" aria-hidden="true"><Tablet /></span>
      <div><h3 id={`device-${id}`}>{name}</h3><p className="t-caption">{model}</p></div>
      <span className="device-presence" data-online={!stale && device.online}>
        {stale ? 'Unknown' : device.online ? 'Online' : 'Offline'}
      </span>
    </header>
    <dl className="device-facts">
      <div><dt>Viewport</dt><dd>{viewport ? `${Math.round(viewport.width)} × ${Math.round(viewport.height)} CSS px` : 'Unavailable'}</dd></div>
      <div><dt>Battery</dt><dd>{battery
        ? <>{battery.percent}%{battery.charging && <><BatteryCharging aria-hidden="true" /> Charging</>}</>
        : 'Not reported'}</dd></div>
    </dl>
    <footer>
      <Field label="Model" hint={hint} error={result?.error ? result.text : undefined}>
        {props => <Select {...props} value={pending ?? choice} disabled={blocked || pending !== null}
          onChange={event => void changeModel(event.currentTarget.value)}>
          <option value="auto">Automatic suggestion</option>
          {Object.entries(models).map(([key, item]) => <option key={key} value={key}>{item.label}</option>)}
          <option value="manual">Manual measurements</option>
        </Select>}
      </Field>
      {result && !result.error && <p className="t-caption" role="status">{result.text}</p>}
    </footer>
  </article>;
}

function ModelGrid({ models }: { models: Models }) {
  return <div className="device-grid model-grid">{Object.entries(models).map(([key, model]) => (
    <article className="model-card" key={key} aria-labelledby={`model-${key}`}>
      <div className="model-screen" style={{ aspectRatio: model.screen_width / model.screen_height }} aria-hidden="true" />
      <div>
        <h3 id={`model-${key}`}>{model.label}</h3>
        <p className="t-caption">{model.screen_width * model.dpr} × {model.screen_height * model.dpr} pixels</p>
      </div>
    </article>
  ))}</div>;
}

export default function Devices() {
  const { store } = useShell();
  const server = useWallStore(store, state => state.server);
  const config = server.config;
  const stale = server.rosterUnreachable || !!server.rosterError || server.transportText === 'Signed out';
  const blocked = stale || server.busy || server.uncertain || server.etagState !== 'current';
  const tablets = Object.entries(server.roster).map(([id, device]) => ({ id: DeviceIdSchema.parse(id), device }))
    .sort((a, b) => (a.device.number ?? Infinity) - (b.device.number ?? Infinity) || a.id.localeCompare(b.id));
  const online = stale ? [] : tablets.filter(({ device }) => device.online);
  const offline = tablets.filter(({ device }) => stale || !device.online);
  const cards = (devices: typeof tablets) => config && <div className="device-grid">{devices.map(({ id, device }) => (
    <DeviceCard key={id} id={id} device={device} config={config} stale={stale} blocked={blocked} />
  ))}</div>;

  return <main className="devices-page" id="devices" tabIndex={-1} aria-labelledby="devices-title">
    <div className="devices-title">
      <h2 id="devices-title">Devices</h2>
      {!stale && config && <p className="t-caption">{online.length} online / {tablets.length} registered</p>}
    </div>
    {stale && <p className="device-notice" role="status">Live device status is unavailable.</p>}
    <section aria-labelledby="connected-devices">
      <h2 id="connected-devices" className="t-heading">Connected tablets</h2>
      {online.length ? cards(online) : <p className="device-notice">
        {stale ? 'Reconnect to the server to see connected tablets.'
          : config ? 'No tablets are online.' : 'Loading tablets…'}
      </p>}
    </section>
    {offline.length > 0 && <section aria-labelledby="other-devices">
      <h2 id="other-devices" className="t-heading">{stale ? 'Last known tablets' : 'Offline tablets'}</h2>
      {cards(offline)}
    </section>}
    {config && <section aria-labelledby="supported-models">
      <h2 id="supported-models" className="t-heading">Supported models</h2>
      <ModelGrid models={config.tablet_models} />
    </section>}
  </main>;
}
