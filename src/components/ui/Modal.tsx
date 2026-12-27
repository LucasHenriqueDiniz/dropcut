import { useEffect, useRef, type PropsWithChildren } from 'react';
import { useDialogFocus } from '../../lib/useDialogFocus';

type Props = {
  open: boolean;
  /** The name of the dialog for screen readers, usually its title. */
  label: string;
  /** The id of the words that say what it is about, read aloud when it opens. */
  describedBy?: string;
  onClose?: () => void;
  className?: string;
};

/**
 * A cream sheet over the dimmed window. Closing is opt-in: without `onClose` it
 * cannot be dismissed by Escape or by clicking outside, which is what the first
 * tour wants.
 */
export function Modal({ open, label, describedBy, onClose, className = '', children }: PropsWithChildren<Props>) {
  const panelRef = useRef<HTMLDivElement>(null);
  useDialogFocus(panelRef, open);

  useEffect(() => {
    if (!open || !onClose) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="over">
      <div className="shade" onClick={onClose} aria-hidden />
      <div ref={panelRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label={label} aria-describedby={describedBy} className={`sheet ${className}`}>
        {children}
      </div>
    </div>
  );
}
