// The capybara of the site. It is drawn only while something moves: a still
// window asks nothing from the processor or from the graphics card.
import { useEffect, useRef } from 'react';
import { WORKER, drawWorker } from './worker.js';

type Mood = 'wait' | 'pull' | 'joy' | 'fright';
const BLINK_EVERY = 4200;

export function Worker({ mood = 'wait', className }: { mood?: Mood; className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const now = useRef({ pull: 0, joy: 0, fright: 0 });

  useEffect(() => {
    const node = canvas.current!;
    const brush = node.getContext('2d')!;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let request = 0;
    let timer = 0;
    let last = performance.now();
    let until = last + 900;

    const paint = (time: number) => {
      const scale = node.width / WORKER.width;
      brush.setTransform(1, 0, 0, 1, 0, 0);
      brush.clearRect(0, 0, node.width, node.height);
      brush.setTransform(scale, 0, 0, scale, -WORKER.left * scale, -WORKER.top * scale);
      drawWorker(brush, { t: time / 1000, ...now.current });
    };
    const frame = (time: number) => {
      const step = 1 - Math.exp(-(time - last) / 90);
      last = time;
      for (const key of ['pull', 'joy', 'fright'] as const) now.current[key] += ((mood === key ? 1 : 0) - now.current[key]) * step;
      paint(time);
      if (mood !== 'wait' || time < until) request = requestAnimationFrame(frame);
      else timer = window.setTimeout(() => { last = performance.now(); until = last + 500; request = requestAnimationFrame(frame); }, BLINK_EVERY);
    };
    if (still) { for (const key of ['pull', 'joy', 'fright'] as const) now.current[key] = mood === key ? 1 : 0; paint(0); } else request = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(request); clearTimeout(timer); };
  }, [mood]);

  return <canvas ref={canvas} className={className} width={512} height={716} aria-hidden />;
}
