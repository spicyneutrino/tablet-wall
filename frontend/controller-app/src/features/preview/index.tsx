import { Move, TabletSmartphone, Clock, Undo2, Redo2, Image as ImageIcon, Grid2X2, SlidersHorizontal } from 'lucide-react';
import { useState } from 'react';
import { ImagePlacementSchema } from '../../api/scene';
import type { ImagePlacement, Scene } from '../../api/scene';
import { fitTransform } from '../../domain/layout';
import { editContent } from '../../state/store';
import { arrangementDirty } from '../../state/drafts/arrangement';
import { WallSvg } from '../../stage/WallSvg';
import { useWallStore, selectPreviewLayout, selectPreviewContent, selectStageMode } from '../../state/hooks';
import { patternOnWall, testPatternName } from '../../state/commands/testPatterns';
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { Input, Select } from '../../ui/Input';
import { ModalDialog } from '../../ui/ModalDialog';
import { Tally } from '../../ui/Tally';
import { useShell } from './ShellContext';
import { useShellView, contentName } from './useShellView';
import { MobileOnWall } from '../onwall';
import { describeLayoutChange } from '../conflict/model';
import WallPlaceholder from './WallPlaceholder';
import { EditOverlay } from '../../stage/EditOverlay';
import EditToolbar, { LayoutNumber, useArrangementEditor } from './EditToolbar';

export default function Preview() {
  const { store } = useShell();
  const { gesture, snap, setSnap, guides, setGuides, enabled } = useArrangementEditor();
  const { loading, firstRun, unreachable, lastReport, config, statuses, profileFor, tablets, server } = useShellView();
  const layout = useWallStore(store, selectPreviewLayout);
  const content = useWallStore<Scene | null>(store, selectPreviewContent);
  const contentDraft = useWallStore(store, state => state.content.selection);
  const savedScene = useWallStore(store, state => state.content.savedScene);
  const selected = useWallStore(store, state => state.ui.selected);
  const arrangement = useWallStore(store, state => state.arrangement);
  const editing = useWallStore(store, state => state.ui.editLayout);
  const mode = useWallStore(store, selectStageMode);
  const selectedPattern = useWallStore(store, state => state.ui.testPattern);
  const appliedPattern = selectedPattern && patternOnWall(config, selectedPattern);
  const testPattern = appliedPattern ? null : selectedPattern;
  const measureStep = useWallStore(store, state => state.ui.measureStep);
  const measureId = useWallStore(store, state => state.ui.drill ?? state.ui.selected);
  const [liveExpanded, setLiveExpanded] = useState(false);
  const [opacity, setOpacity] = useState(50);
  const [positioning, setPositioning] = useState(false);
  const [settings, setSettings] = useState<'guides' | 'image' | null>(null);
  const [positionError, setPositionError] = useState('');
  const image = content?.type === 'image' && !selectedPattern && !content.testPattern && content.available !== false ? content : null;
  const frame = image && layout ? fitTransform(layout, image) : null;
  const placement: ImagePlacement | null = frame && layout ? {
    space: layout.kind, x: frame.x + frame.width / 2, y: frame.y + frame.height / 2, width: frame.width, angle: frame.angle ?? 0,
  } : null;
  const imageEditable = !editing && !measureStep && !unreachable && !!placement && !!image?.url;
  const positioningImage = imageEditable && positioning;
  function placeImage(next: ImagePlacement | undefined) {
    if (!imageEditable || !image || !server.etag || server.busy || server.uncertain) return;
    const result = next ? ImagePlacementSchema.safeParse(next) : null;
    if (result && !result.success) { setPositionError('Enter finite coordinates, a positive width, and an angle from −360° to 360°.'); return; }
    setPositionError('');
    editContent(store, { type: 'select', selection: { ...image, transform: result?.data }, etag: server.etag });
  }
  function chooseLayer(tablets: boolean) {
    store.setState(state => ({ ui: { ...state.ui, editLayout: tablets, drill: null } }));
  }
  const savedLabel = savedScene && content?.type === 'image'
    ? `${savedScene.name}, ${content.testPattern ? testPatternName(content.testPattern.kind) : content.fit === 'contain' ? 'Fit' : 'Fill'}` : null;
  const change = arrangement ? describeLayoutChange(arrangement.base, arrangement.draft) : '';
  const yourLayout = !change || change === 'Layout unchanged' ? 'Your layout' : `Your layout: ${change.charAt(0).toLowerCase()}${change.slice(1)}`;
  const measureName = tablets.find(tablet => tablet.id === measureId)?.name ?? 'tablet';
  const label = measureStep ? `Measuring ${measureName}` : loading ? 'Loading the wall…' : firstRun ? 'Waiting for tablets' : unreachable ? 'Last known wall'
    : editing ? arrangement?.conflict ? 'Your layout, kept while you review' : mode === 'arrangement-preview' ? yourLayout : 'Same as the wall'
      : testPattern ? `${testPatternName(testPattern)}, not on the wall yet`
        : contentDraft ? savedLabel ?? contentName(content)
          : content?.type === 'image' && content.testPattern ? contentName(content) : 'Same as the wall';
  function reportStamp(className: string) {
    return <span className={`chip chip-err ${className}`}><Clock aria-hidden="true" />
      {lastReport ? <>As of <time data-report-time dateTime={lastReport.dateTime}>{lastReport.label}</time></> : 'Last known wall'}</span>;
  }
  function selectFromStage(target: EventTarget | null) {
    if (!(target instanceof Element)) return;
    const key = target.closest('[data-device-id]')?.getAttribute('data-device-id');
    const tablet = tablets.find(tablet => tablet.id === key);
    if (tablet) store.setState(state => ({ ui: { ...state.ui, selected: tablet.id, drill: null } }));
  }
  const imageTools = imageEditable ? <div className={positioning ? 'canvas-image-toolbar' : 'canvas-content-tools'}>
    <Button id="position-image" variant="secondary" size="sm" aria-pressed={positioning} onClick={() => {
      setPositioning(!positioning);
      requestAnimationFrame(() => document.getElementById('position-image')?.focus({ preventScroll: true }));
    }}>
      <Move aria-hidden="true" />Position image
    </Button>
    {positioning ? <Button variant="ghost" size="sm" aria-haspopup="dialog" onClick={() => setSettings('image')}>
      <SlidersHorizontal aria-hidden="true" />Image position
    </Button> : null}
    {positionError ? <p className="t-caption text-err" role="alert">{positionError}</p> : null}
  </div> : null;
  return <section className={`preview-pinned${firstRun ? ' preview-onboarding' : ''}`} aria-label="Preview">
    <div className="monitor-label">
      <Tally kind="preview" /><span className="t-body t-muted monitor-description">{!testPattern && content?.type === 'image' && content.available === false ? 'Image unavailable' : label}</span>
      {unreachable ? reportStamp('monitor-stamp') : null}
      <div className="preview-tools">
        {editing ? <><Button variant="ghost" size="icon" className="sm:hidden" aria-label="Undo layout edit" aria-disabled={!enabled || !arrangement?.undo.length} onClick={() => gesture.history('undo')}><Undo2 aria-hidden="true" /></Button>
          <Button variant="ghost" size="icon" className="sm:hidden" aria-label="Redo layout edit" aria-disabled={!enabled || !arrangement?.redo.length} onClick={() => gesture.history('redo')}><Redo2 aria-hidden="true" /></Button><EditToolbar /></> : null}
        {!loading && !unreachable && !firstRun && config && !measureStep ? <>
          <div className="canvas-layers" role="group" aria-label="Canvas layer">
            <Button id="tablets-layer" variant="ghost" aria-pressed={editing} onClick={() => chooseLayer(true)}>
              <Move aria-hidden="true" />Tablets{arrangementDirty(arrangement) && !editing ? <span className="layer-draft" aria-hidden="true" /> : null}
            </Button>
            <Button variant="ghost" aria-pressed={!editing} onClick={() => chooseLayer(false)}>
              <ImageIcon aria-hidden="true" />Content{editing && (testPattern || contentDraft)
                ? <span className="layer-draft" aria-hidden="true" /> : null}
            </Button>
          </div>
          <Button variant="ghost" size="icon" aria-label="Alignment guides" aria-haspopup="dialog" onClick={() => setSettings('guides')}>
            <Grid2X2 aria-hidden="true" />
          </Button>
        </> : null}
      </div>
    </div>
    {positioning ? imageTools : null}
    <div className={`stage-well preview-stage${mode !== 'live' || testPattern ? ' is-draft' : ''}`} data-stage="preview" tabIndex={0} role="group"
      aria-label="Preview wall. Use Left and Right to select a tablet."
      onClick={event => selectFromStage(event.target)}
      onKeyDown={event => {
        if (editing || event.target !== event.currentTarget || !tablets.length || !['ArrowLeft', 'ArrowRight', 'Enter', ' '].includes(event.key)) return;
        event.preventDefault();
        const index = tablets.findIndex(tablet => tablet.id === selected);
        const next = event.key === 'ArrowRight' ? index + 1
          : event.key === 'ArrowLeft' ? (index < 0 ? tablets.length - 1 : index - 1) : Math.max(0, index);
        const tablet = tablets[(next + tablets.length) % tablets.length];
        if (tablet) store.setState(state => ({ ui: { ...state.ui, selected: tablet.id, drill: null } }));
      }}>
      {loading ? <WallPlaceholder loading />
        : layout && (!firstRun || positioningImage) ? <div className="wall-frame max-sm:[&_[role=toolbar]]:hidden"><WallSvg layout={layout} content={content} profileFor={profileFor}
          statuses={statuses} testPattern={testPattern} preview={mode !== 'live' || !!testPattern} selected={selected ?? undefined} interactive
          workspace={!measureStep && (editing || positioningImage) ? { guides, opacity: opacity / 100,
            onImagePlace: positioningImage ? placeImage : undefined } : undefined} />
          {editing ? <EditOverlay store={store} layout={layout} profileFor={profileFor} statuses={statuses}
            selected={selected} editable={enabled} gesture={gesture} snap={snap} onSnapChange={setSnap} /> : null}</div>
        : <><WallPlaceholder /><div className="stage-empty"><TabletSmartphone aria-hidden="true" /><p className="t-heading">No tablets on the wall yet</p>
          <p className="t-body">They appear here as they join.</p></div></>}
      {unreachable ? <span className="chip chip-err stage-stamp"><Clock aria-hidden="true" />
        {lastReport ? <>As of <time data-report-time dateTime={lastReport?.dateTime}>{lastReport.label}</time></> : 'Last known wall'}</span> : null}
      {!positioning ? imageTools : null}
    </div>
    <ModalDialog open={settings !== null} onOpenChange={open => { if (!open) setSettings(null); }}
      title={settings === 'image' ? 'Image position' : 'Alignment guides'}>
      {settings === 'guides' ? <div className="grid gap-4">
        <Field label="Reference grid">{props => <Select {...props} value={guides} onChange={event => {
          const value = event.target.value;
          if (value === 'off' || value === 'squares' || value === 'wide') setGuides(value);
        }}><option value="squares">Square grid</option><option value="wide">16 × 9 grid</option><option value="off">Off</option></Select>}</Field>
        <Field label={`Image overlay opacity (${opacity}%)`}>{props => <Input {...props} type="range" min={10} max={100}
          value={opacity} onChange={event => setOpacity(event.target.valueAsNumber)} />}</Field>
        <p className="t-caption">The grid and overlay opacity are only used for editing the preview.</p>
      </div> : placement && imageEditable ? <div className="grid gap-4">
        <div className="grid grid-cols-2 gap-3">
          {([['Centre X', 'x'], ['Centre Y', 'y'], ['Width', 'width'], ['Rotation (degrees)', 'angle']] as const).map(([name, key]) =>
            <LayoutNumber key={key} label={name} value={Number(placement[key].toFixed(2))} onCommit={raw => {
              if (!raw.trim() || !Number.isFinite(Number(raw))) { setPositionError('Enter a number.'); return; }
              if (Number(raw) !== Number(placement[key].toFixed(2))) placeImage({ ...placement, [key]: Number(raw) });
            }} />)}
        </div>
        {positionError ? <p className="t-caption text-err" role="alert">{positionError}</p> : null}
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => placeImage({ ...placement, angle: (placement.angle + 450) % 360 })}>Rotate 90°</Button>
          <Button variant="ghost" onClick={() => placeImage(undefined)}>Reset to fit</Button>
        </div>
      </div> : null}
    </ModalDialog>
    <MobileOnWall expanded={liveExpanded} onExpandedChange={setLiveExpanded} />
  </section>;
}
