import { History } from 'lucide-react';
import { useWallStore } from '../../state/hooks';
import { previousContentBlock, stagePreviousContent } from '../../state/previousContent';
import { Button } from '../../ui/Button';
import { useShell } from './ShellContext';

export default function PreviousContentAction() {
  const { store } = useShell();
  const available = useWallStore(store, state => !!state.previousContent);
  const blocked = useWallStore(store, previousContentBlock);
  if (!available) return null;
  const reason = blocked ? { disabled: true as const, disabledReason: blocked } : {};
  return <Button variant="ghost" size="sm" data-restore-previous {...reason}
    onClick={() => { stagePreviousContent(store); }}>
    <History aria-hidden="true" />Restore previous content
  </Button>;
}
