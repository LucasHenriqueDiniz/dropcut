import { useEffect, useRef } from 'react';
import { drawCard } from '../small/card';
import { ride } from '../small/ride';
import { FAN, HEIGHT, type Moment } from '../small/stage';
import { formatBytes } from '../lib/format';
import { useLocale } from '../lib/locale';
import type { HistoryEntry } from '../lib/tauri';

/** It rides in, slows down and stays still: a drawing that nobody watches costs nothing. */
const RIDE_MS = 5200;
const SLOWING_MS = 1400;
const FRAME_MS = 1000 / 30;
/** The sky of the scene ends in this colour, and goes on above it. */
const SKY = '#1d1440';

type SceneProps = { pictures?: string[]; asleep?: boolean };

/** The town of the small window, as wide and as high as the place it is in. */
export function Town({ pictures = [], asleep = false }: SceneProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const shown = useRef<HTMLImageElement[]>([]);
  const redraw = useRef(() => {});
  const wake = useRef(() => {});
  const list = pictures.join('\n');

  useEffect(() => {
    shown.current = list ? list.split('\n').map((src) => Object.assign(new Image(), { src, onload: () => redraw.current() })) : [];
    redraw.current();
  }, [list]);

  useEffect(() => {
    const node = canvas.current;
    const brush = node?.getContext('2d');
    if (!node || !brush) return;
    const still = asleep || matchMedia('(prefers-reduced-motion: reduce)').matches;
    const line = asleep ? 0 : 1;
    let scene = ride({ asleep, line });
    let scale = 1;
    let request = 0;
    let last = 0;
    let until = 0;
    let t = 0.4;

    const paint = (step: number) => {
      const now: Moment = { phase: 'work', since: t, t, progress: asleep ? 0 : 0.62, index: 0, count: 1 };
      scene.step(step, now);
      const height = node.height / scale;
      brush.setTransform(scale, 0, 0, scale, 0, 0);
      brush.fillStyle = SKY;
      brush.fillRect(0, 0, node.width / scale, height);
      brush.translate(0, height - HEIGHT);
      scene.paint(brush, now);
      if (asleep) return;
      shown.current.slice(1, FAN + 1).forEach((picture, i) => drawCard(brush, picture, scene.parked(i, now), { place: 'parked', mark: 'ready', squash: 1, held: false }));
      if (shown.current[0]) drawCard(brush, shown.current[0], scene.carried(now), { place: 'carried', mark: null, squash: 1, held: false });
    };

    const frame = (time: number) => {
      const left = until - time;
      request = left > 0 && !document.hidden ? requestAnimationFrame(frame) : 0;
      if (time - last < FRAME_MS - 2) return;
      const step = Math.min(0.05, (time - last) / 1000) * Math.min(1, Math.max(0, left / SLOWING_MS));
      last = time;
      t += step;
      paint(step);
    };
    const start = () => {
      if (still) return;
      until = performance.now() + RIDE_MS;
      if (!request) { last = performance.now(); request = requestAnimationFrame(frame); }
    };

    const fit = new ResizeObserver(() => {
      const { width, height } = node.getBoundingClientRect();
      if (!width || !height) return;
      const sharp = Math.min(2, window.devicePixelRatio || 1);
      node.width = Math.round(width * sharp);
      node.height = Math.round(height * sharp);
      // Never so big that the capybara takes the place of the words.
      const zoom = Math.min(1.5, width / 420, height / 176);
      scale = Math.max(0.6, zoom) * sharp;
      scene = ride({ width: node.width / scale, asleep, line });
      paint(0);
    });
    fit.observe(node);
    redraw.current = () => { if (!request) paint(0); };
    wake.current = start;
    start();
    return () => {
      fit.disconnect();
      cancelAnimationFrame(request);
      redraw.current = () => {};
      wake.current = () => {};
    };
  }, [asleep]);

  return <canvas ref={canvas} aria-hidden onPointerEnter={() => wake.current()} />;
}

/** How much space DropCut gave back. It takes the room that the list leaves. */
export function Savings({ items, pictures }: { items: HistoryEntry[]; pictures: Record<string, string> }) {
  const { locale, t } = useLocale();
  const before = items.reduce((sum, item) => sum + item.inputSizeBytes, 0);
  const now = items.reduce((sum, item) => sum + Math.min(item.outputSizeBytes, item.inputSizeBytes), 0);
  return (
    <section className="savings">
      <Town pictures={items.map((item) => pictures[item.id]).filter(Boolean)} />
      <div>
        <h2>{formatBytes(before - now, locale)}</h2>
        <p>{t('history.lighter')}</p>
        <dl>
          <div><dt>{t('history.before')}</dt><dd><i style={{ width: '100%' }} /><b>{formatBytes(before, locale)}</b></dd></div>
          <div><dt>{t('history.now')}</dt><dd><i style={{ width: `${Math.max(3, (now / before) * 100)}%` }} /><b>{formatBytes(now, locale)}</b></dd></div>
        </dl>
      </div>
    </section>
  );
}
