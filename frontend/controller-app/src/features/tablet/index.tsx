import { ChevronRight, Move, Plus } from 'lucide-react';
import type { DeviceId } from '../../api/devices';
import { entries } from '../../domain/layout';
import { fitSizeNotice } from '../../domain/layoutPlacement';
import { fitStageLayout } from '../../stage/useStageGesture';
import { useWallStore } from '../../state/hooks';
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { Select } from '../../ui/Input';
import { ModalDialog } from '../../ui/ModalDialog';
import { layoutButton, useArrangementEditor } from '../preview/EditToolbar';
import { useShell } from '../preview/ShellContext';
import { useShellView } from '../preview/useShellView';
import Facts from './Facts';
import Commands from './Commands';
import Lifecycle from './Lifecycle';
import PlacementFields from './PlacementFields';
import { tabletPlacement } from './placement';

export function TabletSelection() {
  const { store } = useShell();
  const { tablets } = useShellView();
  const { selected, drill, editLayout } = useWallStore(store, state => state.ui);
  const layout = useWallStore(store, state => state.arrangement?.draft);
  const tablet = tablets.find(tablet => tablet.id === selected);
  if (!tablet || drill) return null;
  const placed = !!entries(layout)[tablet.id];
  return <section className="tablet-detail" aria-labelledby="tablet-title">
    <div className="detail-heading"><span className="num is-current" aria-hidden="true">{tablet.number ?? '?'}</span>
      <div><h2 id="tablet-title" className="t-title">{tablet.name}</h2><p className="t-caption">{tablet.model}</p></div>
    </div>
    <Button variant="ghost" className="justify-self-start"
      aria-haspopup="dialog" onClick={event => {
        event.currentTarget.focus();
        store.setState(state => ({ ui: { ...state.ui, drill: tablet.id } }));
      }}>Tablet details<ChevronRight aria-hidden="true" /></Button>
    {editLayout && placed ? <PlacementFields /> : null}
  </section>;
}

export default function TabletDialog() {
  const { store } = useShell();
  const { tablets, server, config, profileFor } = useShellView();
  const { drill, measureStep } = useWallStore(store, state => state.ui);
  const arrangement = useWallStore(store, state => state.arrangement);
  const previewBusy = useWallStore(store, state => !!state.grid?.preview);
  const { commit, error, setError } = useArrangementEditor();
  const tablet = tablets.find(tablet => tablet.id === drill);
  const open = !!tablet && !measureStep;
  const layout = arrangement?.draft;
  const placed = !!tablet && !!entries(layout)[tablet.id];
  const viewport = tablet && server.roster[tablet.id]?.viewport;
  const aspect = viewport && viewport.width > 0 && viewport.height > 0 ? viewport.width / viewport.height : 3 / 4;
  const placement = layout && config && tablet && !placed ? tabletPlacement(layout, tablet.id, config, aspect) : null;
  const fitted = placement?.layout && fitStageLayout(placement.layout, profileFor);
  const sizeNotice = arrangement && fitted ? fitSizeNotice(arrangement.base, fitted.layout) : '';
  const reason = previewBusy ? 'Discard the grid preview before editing the layout.'
    : arrangement?.conflict ? 'Review the layout conflict before placing tablets.'
      : !layout || !server.supported || server.rosterUnreachable || server.uncertain || server.busy
        ? 'Editing is unavailable while the wall is busy or disconnected.' : placement?.reason || fitted?.warning || '';

  function select(id: DeviceId) {
    setError('');
    store.setState(state => ({ ui: { ...state.ui, selected: id, drill: id } }));
  }
  function editPlacement(id: DeviceId) {
    store.setState(state => ({ ui: { ...state.ui, selected: id, editLayout: true } }));
    if (placement?.layout && !commit(placement.layout)) return;
    store.setState(state => ({ ui: { ...state.ui, drill: null } }));
    requestAnimationFrame(() => document.querySelector<SVGSVGElement>('[data-edit-overlay]')?.focus());
  }
  return <ModalDialog className="tablet-modal" open={open} title={tablet?.name ?? 'Tablet details'}
    titleId={open ? 'tablet-title' : undefined} onOpenChange={next => {
      const { ui } = store.getState();
      if (!next && ui.drill && !ui.measureStep) {
        store.setState({ ui: { ...ui, drill: null, selected: null } });
        const row = document.getElementById(`tablet-row-${ui.drill}`);
        requestAnimationFrame(() => {
          if (document.activeElement === document.body) (row ?? document.getElementById('tablet-health'))?.focus({ preventScroll: true });
        });
      }
    }}>
    {open && tablet ? <div className="tablet-detail">
      <div className="tablet-dialog-controls">
        <Field label="Select tablet">{props => <Select {...props} data-tablet-picker="" value={tablet.id} onChange={event => {
          const next = tablets.find(item => item.id === event.target.value);
          if (next) select(next.id);
        }}>{tablets.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</Select>}</Field>
        <Button {...layoutButton(!!reason, reason)} onClick={() => editPlacement(tablet.id)}>
          {placed ? <Move aria-hidden="true" /> : <Plus aria-hidden="true" />}
          {placed ? 'Edit placement' : 'Place tablet'}
        </Button>
      </div>
      {error ? <p role="alert" className="t-caption text-err">{error}</p> : null}
      {!placed && !reason ? <p className="t-caption">Adds a position to Preview. Move the tablet into place, then choose Apply layout.</p> : null}
      {!reason && sizeNotice ? <p className="t-caption text-warn">{sizeNotice}</p> : null}
      <div className="tablet-dialog-details">
        <Facts />
        <Commands key={tablet.id} />
      </div>
      <Lifecycle key={tablet.id} />
    </div> : null}
  </ModalDialog>;
}
