const SECOND = 1;
const LEAP = 10;

type Handle = {
  value: number;
  min: number;
  max: number;
  /** Seconds that one frame lasts. */
  frame: number;
};

/** A missing or odd frame rate counts as 30 frames per second. */
export const frameLength = (fps: number) => 1 / (Number.isFinite(fps) && fps >= 1 ? fps : 30);

/**
 * Where a handle of the timeline goes when a key is pressed, or null when the
 * key is not for it. An arrow is one frame, with Shift one second.
 */
export function timeAfterKey(key: string, shift: boolean, { value, min, max, frame }: Handle): number | null {
  // Counted in whole frames, so many small steps do not drift between two.
  const frames = (count: number) => (Math.round(value / frame) + count) * frame;

  const time = () => {
    switch (key) {
      case 'ArrowRight':
      case 'ArrowUp':
        return shift ? value + SECOND : frames(1);
      case 'ArrowLeft':
      case 'ArrowDown':
        return shift ? value - SECOND : frames(-1);
      case 'PageUp':
        return value + LEAP;
      case 'PageDown':
        return value - LEAP;
      case 'Home':
        return min;
      case 'End':
        return max;
      default:
        return null;
    }
  };

  const next = time();
  return next === null ? null : Math.min(Math.max(next, min), max);
}
