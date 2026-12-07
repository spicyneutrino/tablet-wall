import { startTransition, useId, useRef, useState } from 'react';
import { ChevronRight, Images as ImagesIcon, Trash2, Upload as UploadIcon } from 'lucide-react';
import type { Image } from '../../../api/images';
import { ImagesSchema } from '../../../api/images';
import { paths } from '../../../api/paths';
import { HexColorSchema } from '../../../api/scene';
import { selectTestPattern, testPatterns } from '../../../state/commands/testPatterns';
import type { TestPattern } from '../../../state/commands/testPatterns';
import { UPLOADS_OFF } from '../../../state/commands/upload';
import { editContent } from '../../../state/store';
import { useWallStore } from '../../../state/hooks';
import { Button } from '../../../ui/Button';
import { Input } from '../../../ui/Input';
import { ModalDialog } from '../../../ui/ModalDialog';
import { SideSheet } from '../../../ui/SideSheet';
import { useShell } from '../../preview/ShellContext';
import { useShellView } from '../../preview/useShellView';
import { useImages } from './ImagesContext';
import { ImageTile } from './ImageTile';
import { Upload, openUploadPicker, useUploadQueueLength } from './Upload';
import './images.css';

export default function Images() {
  const { session, store } = useShell();
  const { images: inventory, removed, loading: inventoryLoading, error, refresh } = useImages();
  const images = inventory.filter(image => !removed.includes(image.id));
  const { loading: wallLoading } = useShellView();
  const loading = wallLoading || inventoryLoading;
  const pattern = useWallStore(store, state => state.ui.testPattern);
  const selection = useWallStore(store, state => state.content.selection);
  const uploads = useWallStore(store, state => state.server.config?.capabilities.uploads);
  const uploadEnabled = uploads === true;
  const queueLength = useUploadQueueLength();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('');
  const [removeTarget, setRemoveTarget] = useState<Image | null>(null);
  const [removing, setRemoving] = useState(false);
  const [removeError, setRemoveError] = useState<'uncertain' | 'unchanged' | 'failed' | null>(null);
  const returnToSearch = useRef(false);
  const search = useRef<HTMLInputElement>(null);
  const removeDescriptionId = useId();
  const searchId = useId();
  function choose(image: Image) {
    const { server, content } = store.getState();
    if (!server.etag) return;
    const applied = server.config?.scene.content;
    const previous = content.selection?.type === 'image' ? content.selection : applied?.type === 'image' ? applied : null;
    const preview = { type: 'image' as const, asset: image.id, fit: previous?.fit ?? 'cover',
      background: previous?.background ?? HexColorSchema.parse('#0b1120'), name: image.name, url: image.url,
      intrinsicWidth: image.width, intrinsicHeight: image.height, available: true };
    store.setState(state => ({ ui: { ...state.ui, testPattern: null } }));
    editContent(store, { type: 'select', selection: preview, etag: server.etag });
    setOpen(false);
  }
  function choosePattern(value: TestPattern) {
    if (store.getState().content.selection) editContent(store, { type: 'discard' });
    selectTestPattern(store, value);
  }
  function chooseFiles() {
    openUploadPicker(() => setOpen(true));
  }
  function finishRemoval() {
    returnToSearch.current = true;
    setRemoveTarget(null);
    refresh();
  }
  async function checkRemoval(image: Image) {
    setRemoving(true);
    try {
      if (session.view().uncertain) await session.refresh();
      const outcome = await session.request('GET', paths.images, undefined, { parse: ImagesSchema });
      if (outcome.kind !== 'ok') setRemoveError('uncertain');
      else if (outcome.value.removed.includes(image.id) || !outcome.value.images.some(entry => entry.id === image.id)) finishRemoval();
      else setRemoveError('unchanged');
    } catch {
      setRemoveError('uncertain');
    } finally {
      setRemoving(false);
    }
  }
  async function remove(image: Image) {
    setRemoving(true);
    setRemoveError(null);
    const outcome = await session.request('DELETE', paths.removeImage(image.id));
    if (outcome.kind === 'uncertain') {
      setRemoveError('uncertain');
      await checkRemoval(image);
      return;
    }
    setRemoving(false);
    if (outcome.kind === 'ok') finishRemoval();
    else if (outcome.kind === 'refused-locally' && outcome.reason === 'uncertain') setRemoveError('uncertain');
    else setRemoveError('failed');
  }
  const visible = images.filter(image => image.name.toLocaleLowerCase().includes(filter.toLocaleLowerCase()));
  const empty = uploads ? 'Add a JPEG or PNG image to this server, then refresh images.'
    : 'Uploads are off on this server. Add a JPEG or PNG to the server’s image folder, then refresh images.';
  const tile = (image: Image) => <ImageTile key={image.id} image={image}
    selected={selection?.type === 'image' && selection.asset === image.id} onSelect={() => choose(image)} />;
  return <div className="images-source">
    {!loading ? <Button variant="ghost" size="sm" className="all-images" data-all-images aria-label="All images" onClick={() => setOpen(true)}><span className="all-images-label">All images</span><span className="all-images-short">All</span><ChevronRight aria-hidden="true" /></Button> : null}
    <div className="source-strip images-strip" role="group" aria-label="Image sources" aria-busy={loading}>
      {loading ? [0, 1, 2].map(index => <div className="source-preview" aria-hidden="true" key={index}>
        <span className="thumb skel" /><span className={`skel h-3 ${['w-20', 'w-16', 'w-12'][index]}`} /></div>) : images.slice(0, 8).map(tile)}
      {!loading ? testPatterns.map(entry => <Button variant="ghost" className="source-preview image-tile"
        key={entry.value} aria-pressed={pattern === entry.value} onClick={() => choosePattern(entry.value)}>
        <span className="thumb dark">{entry.value === 'grid' ? <svg viewBox="0 0 120 76" width="120" height="76" aria-hidden="true">
          <path d="M0 19H120M0 38H120M0 57H120M20 0V76M40 0V76M60 0V76M80 0V76M100 0V76" fill="none" stroke="currentColor" />
        </svg> : null}</span>
        <span className="t-caption source-name">{entry.name}</span>
      </Button>) : null}
      {!loading ? <Button variant="ghost" className="source-preview image-tile" onClick={() => setOpen(true)}>
        <span className="thumb"><ImagesIcon aria-hidden="true" /></span><span className="t-caption source-name">Library…</span>
      </Button> : null}
      {!loading ? <Button variant="ghost" className="source-preview image-tile" onClick={chooseFiles}
        {...(uploadEnabled ? { disabled: false as const } : { disabled: true as const, disabledReason: UPLOADS_OFF })}>
        <span className="thumb add"><UploadIcon aria-hidden="true" /></span><span className="t-caption source-name">Upload…</span>
      </Button> : null}
    </div>
    <SideSheet open={open} onOpenChange={setOpen} title="Library">
      <div className="image-library">
        <search className="image-library-tools"><label className="image-search" htmlFor={searchId}>Search images
          <Input ref={search} id={searchId} type="search" value={query} onChange={event => {
            const value = event.target.value;
            setQuery(value);
            startTransition(() => setFilter(value));
          }} /></label>
          <Button variant="secondary" onClick={refresh} aria-disabled={loading}>{loading ? 'Loading…' : 'Refresh images'}</Button>
        </search>
        <Upload />
        {error ? <p className="t-body" role="alert">{error}</p> : null}
        {!images.length && !loading && !queueLength ? <p className="t-body">{empty}</p> : null}
        {images.length > 0 && !visible.length ? <p className="t-body">No images match “{query}”. Try another name.</p> : null}
        <div className="image-library-grid" role="group" aria-label="Library images">{visible.map(image =>
          <div className="image-library-card" key={image.id}>
            {tile(image)}
            <Button variant="ghost" size="icon" className="image-library-remove"
              aria-label={`Remove image ${image.name}`} title="Remove image" onClick={() => {
                setRemoveError(null);
                setRemoveTarget(image);
              }}>
              <Trash2 aria-hidden="true" />
            </Button>
          </div>)}</div>
      </div>
    </SideSheet>
    <ModalDialog open={!!removeTarget} title="Remove image" aria-describedby={removeDescriptionId}
      onOpenChange={open => { if (!open) setRemoveTarget(null); }}
      onCancel={event => { if (removing) event.preventDefault(); }}
      onClose={() => {
        if (returnToSearch.current) {
          returnToSearch.current = false;
          search.current?.focus();
        }
      }}>
      {removeTarget ? <>
        <p id={removeDescriptionId} className="t-body">Remove “{removeTarget.name}” from the library?
          The file stays on the server and any content using it can still display.</p>
        {removeError ? <p className="t-body text-err" role="alert">{removeError === 'uncertain'
          ? 'Removal not confirmed. Check the library before trying again.'
          : removeError === 'unchanged' ? 'The image is still in the library. You can try removing it again.'
            : 'Couldn’t remove the image. Try again.'}</p> : null}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="ghost" autoFocus aria-disabled={removing} onClick={() => setRemoveTarget(null)}>Cancel</Button>
          {removing ? <Button variant="danger-solid" busy busyLabel={removeError === 'uncertain' ? 'Checking…' : 'Removing…'}>Remove image</Button>
            : removeError === 'uncertain' ? <Button onClick={() => void checkRemoval(removeTarget)}>Check removal</Button>
              : <Button variant="danger-solid" onClick={() => void remove(removeTarget)}>Remove image</Button>}
        </div>
      </> : null}
    </ModalDialog>
  </div>;
}
