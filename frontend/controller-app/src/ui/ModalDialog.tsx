import { useEffect, useId, useRef } from 'react';
import type { ComponentProps, ReactNode } from 'react';
import { clsx } from 'clsx';
import { X } from 'lucide-react';
import { Button } from './Button';

export type ModalDialogProps = Omit<ComponentProps<'dialog'>, 'open' | 'title' | 'children' | 'ref'> & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  titleId?: string;
  children: ReactNode;
};

export function ModalDialog({ open, onOpenChange, title, titleId, children, className, onClose, ...props }: ModalDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const generatedId = useId();
  const headingId = titleId ?? generatedId;
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return <dialog {...props} ref={ref} aria-labelledby={headingId} className={clsx('modal', className)}
    onClose={(event) => {
      onClose?.(event);
      event.currentTarget.returnValue = '';
      onOpenChange(false);
    }}>
    <header className="dialog-header">
      <h2 id={headingId} className="t-title">{title}</h2>
      <Button variant="ghost" size="icon" aria-label={`Close ${title}`} onClick={() => {
        const dialog = ref.current;
        if (dialog?.requestClose) dialog.requestClose();
        else if (dialog?.dispatchEvent(new Event('cancel', { cancelable: true }))) dialog.close();
      }}>
        <X aria-hidden="true" />
      </Button>
    </header>
    <div className="dialog-body">{children}</div>
  </dialog>;
}
