import { History } from 'lucide-react';
import { useWallStore } from '../../state/hooks';
import { previousContentBlock, stagePreviousContent } from '../../state/previousContent';
import { Button } from '../../ui/Button';
import { useAppliedContentName } from '../onwall';
import { useImages } from '../sources/images/ImagesContext';
import { useShell } from './ShellContext';

export default function PreviousContentAction() {
  const { store } = useShell();
  const selection = useWallStore(store, state => state.previousContent?.selection ?? null);
  const blocked = useWallStore(store, previousContentBlock);
  const { images, loading } = useImages();
  const source = useAppliedContentName(selection);
  if (!selection) return null;
  const image = selection.type === 'image' ? images.find(item => item.id === selection.asset) : undefined;
  const missingDetails = selection.type === 'image' && !image
    && (!selection.url || !selection.intrinsicWidth || !selection.intrinsicHeight);
  const message = blocked ?? (missingDetails
    ? (loading ? 'Loading image details…' : 'Image details unavailable. Refresh images to retry.') : null);
  const reason = message ? { disabled: true as const, disabledReason: message } : {};
  return <Button variant="ghost" size="sm" data-restore-previous {...reason}
    onClick={() => { stagePreviousContent(store, image); }}>
    <History aria-hidden="true" />{`Preview ${source} again`}
  </Button>;
}
