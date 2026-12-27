import { useEffect, type RefObject } from 'react';
import { focusScreen } from './focus';

const STOPS = 'a[href], button:not([disabled]), input:not([disabled]), [tabindex="0"]';

/** Keeps the keyboard inside an open dialog, and gives the focus back when it closes. */
export function useDialogFocus(panelRef: RefObject<HTMLElement | null>, open: boolean) {
  useEffect(() => {
    if (!open) return;
    const before = document.activeElement;
    panelRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      const panel = panelRef.current;
      if (event.key !== 'Tab' || !panel) return;

      const stops = [...panel.querySelectorAll<HTMLElement>(STOPS)];
      const current = document.activeElement;
      const outside = current === panel || !panel.contains(current);
      const leaving = event.shiftKey ? current === stops[0] : current === stops.at(-1);
      if (stops.length > 0 && !outside && !leaving) return;

      event.preventDefault();
      (event.shiftKey ? stops.at(-1) : stops[0])?.focus();
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      if (before instanceof HTMLElement && before.isConnected && before !== document.body) before.focus();
      else focusScreen();
    };
  }, [open, panelRef]);
}
