import { useEffect, useRef } from 'react';
import { drawCapybara } from '../../art/capybara.js';

const SIZE = 400;
const FRAME_MS = 1000 / 30;

/** The capybara of the site. It moves while the export does, and never behind another window. */
export function Skater({ className }: { className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const brush = canvas.current?.getContext('2d');
    if (!brush) return;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let request = 0;
    let last = 0;
    const paint = (time: number) => {
      request = still || document.hidden ? 0 : requestAnimationFrame(paint);
      if (time - last < FRAME_MS - 2) return;
      last = time;
      brush.clearRect(0, 0, SIZE, SIZE);
      drawCapybara(brush, { x: SIZE * 0.47, y: SIZE - 8, scale: 0.98, t: still ? 0.4 : time / 1000, crouch: still ? 0 : 0.3 + Math.sin(time / 300) * 0.2, withBird: true });
    };
    const wake = () => {
      if (!request) request = requestAnimationFrame(paint);
    };
    wake();
    document.addEventListener('visibilitychange', wake);
    return () => {
      cancelAnimationFrame(request);
      document.removeEventListener('visibilitychange', wake);
    };
  }, []);

  return <canvas ref={canvas} className={className} width={SIZE} height={SIZE} aria-hidden />;
}

/** The same one asleep, painted once, for a list with nothing in it. */
export function Sleeper({ className }: { className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const brush = canvas.current?.getContext('2d');
    if (!brush) return;
    brush.clearRect(0, 0, SIZE, SIZE);
    drawCapybara(brush, { x: SIZE * 0.47, y: SIZE - 8, scale: 0.98, t: 0.4, board: false, withBird: true, asleep: 1 });
  }, []);
  return <canvas ref={canvas} className={className} width={SIZE} height={SIZE} aria-hidden />;
}
