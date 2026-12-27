import { useEffect } from 'react';

/**
 * Puts the keyboard at the start of the screen: its title, or the timeline of an
 * open video. For when what it was on is gone, which would send Tab back to the
 * top of the window and leave a screen reader with nothing to say.
 */
export function focusScreen() {
  if (document.querySelector('[aria-modal=true]')) return;
  document.querySelector<HTMLElement>('[data-screen-start]')?.focus({ preventScroll: true });
}

/** For a screen that takes the place of another. The first one, when the app opens, is left alone. */
export function useFocusOnArrival() {
  useEffect(() => {
    if (navigator.userActivation?.hasBeenActive) focusScreen();
  }, []);
}
