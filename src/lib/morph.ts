import { flushSync } from 'react-dom';

/** Changes the screen with one picture turning into the other, when the engine can. */
export function morph(change: () => void) {
  if (!document.startViewTransition || document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) return change();
  document.startViewTransition(() => flushSync(change));
}
