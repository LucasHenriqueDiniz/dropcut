// The small window of the right-click menu, in the corner of the screen. The
// scene is a drawing. The words, the buttons and the handle of the ready video
// are real elements, so it can be read aloud, clicked and dragged.
import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react';
import { convertFileSrc } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { FolderOpen, RotateCcw, Scissors, X } from 'lucide-react';
import { batchPicture, cancelBatch, closeBatch, dragBatch, getBatch, listenToBatch, openExportFolder, openInEditor, retryBatch, showSmallWindow } from '../lib/tauri';
import { errorText, isOverTarget, isRunning, type Batch, type BatchItem } from '../lib/exportProgress';
import { formatBytes, formatExactBytes, formatLength } from '../lib/format';
import { useLocale } from '../lib/locale';
import { drawCard, type Look, type Mark } from './card';
import { ride } from './ride';
import { FAN, HEIGHT, LAND, WIDTH, eaten, ease, mix, type Moment, type Phase, type Spot } from './stage';
import './small.css';

/** Enough to read that the video is copied, and to take it. A problem stays open. */
const CLOSE_AFTER_MS = 7000;
const CLOSE_CANCELLED_AFTER_MS = 1600;
/** Thirty pictures a second are enough, and leave the machine to the export. */
const FRAME_MS = 1000 / 30;
/** Seconds that a card takes from one place to the other. */
const FLIGHT = 0.68;
/** Pixels that tell a drag from a click. */
const DRAG_FROM = 4;
const MIB = 1024 * 1024;

type Place = Look['place'];
type Flight = { place: Place | null; spot: Spot | null; from: Spot | null; at: number };

const isReady = ({ progress: { result } }: BatchItem) => result !== null && !isOverTarget(result);
const isBad = ({ progress: { state, result } }: BatchItem) => state === 'error' || (result !== null && isOverTarget(result));
const markOf = (item: BatchItem): Mark => (isReady(item) ? 'ready' : isBad(item) ? 'failed' : null);

/** Where the whole job is, and the video that it is about. */
function stateOf(items: BatchItem[]): { phase: Phase; index: number } {
  const current = items.findIndex((item) => isRunning(item.progress.state));
  if (current >= 0) return { phase: 'work', index: current };
  const ready = items.filter(isReady);
  if (ready.length > 0) return { phase: ready.every((item) => item.progress.result?.untouched) ? 'fits' : 'done', index: items.lastIndexOf(ready[ready.length - 1]) };
  const failed = items.findIndex(isBad);
  return failed >= 0 ? { phase: 'error', index: failed } : { phase: 'cancelled', index: Math.max(0, items.length - 1) };
}

/** What the words need of the moment, so that they only change when they have to. */
type Told = { phase: Phase; index: number; percent: number; landed: boolean; left: number | null };

export function SmallWindow() {
  const { locale, t } = useLocale();
  const [items, setItems] = useState<BatchItem[]>([]);
  const [told, setTold] = useState<Told>({ phase: 'work', index: 0, percent: 0, landed: false, left: null });
  const [isHovered, setIsHovered] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [isCancelling, setIsCancelling] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const size = useRef<HTMLHeadingElement>(null);
  const batch = useRef<BatchItem[]>([]);
  const held = useRef(false);
  const mouse = useRef<string | null>(null);
  const pressed = useRef<{ x: number; y: number } | null>(null);

  const close = useCallback(async () => {
    // Another video may have come in while this one was finishing.
    if (await closeBatch().catch(() => true)) await getCurrentWindow().close();
  }, []);

  useEffect(() => {
    const brush = canvas.current?.getContext('2d');
    if (!brush) return;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const scene = ride();
    const flights: Flight[] = [];
    const pictures = new Map<number, HTMLImageElement>();
    const asked = new Set<number>();
    let isAsking = false;
    let isShown = false;
    let isGone = false;
    let latest = 0;
    let request = 0;
    let first = 0;
    let last = 0;
    let phase: Phase = 'work';
    let changed = 0;
    let index = -1;
    let progress = 0;
    let began = 0;
    let before = '';

    /** One at a time: each starts FFmpeg, and the export needs the machine more. */
    const askForPicture = async () => {
      const list = batch.current;
      const fan = phase === 'work' ? [] : list.filter(isReady).slice(0, FAN);
      const next = list.findIndex((item, i) => !asked.has(i) && ((i >= index - 1 && i < index + FAN) || fan.includes(item)));
      if (isAsking || next < 0) return;
      isAsking = true;
      asked.add(next);
      try {
        pictures.set(next, Object.assign(new Image(), { src: convertFileSrc(await batchPicture(next)) }));
      } catch (error) {
        console.warn('A video has no picture', error);
      }
      isAsking = false;
    };

    const paint = (time: number) => {
      const list = batch.current;
      if (list.length === 0) return;
      first ||= time;
      const t = still ? 0.4 : (time - first) / 1000;
      const step = last ? Math.min(0.05, (time - last) / 1000) : 0.033;
      last = time;

      const state = stateOf(list);
      if (state.phase !== phase) { phase = state.phase; changed = time; }
      if (state.index !== index) { index = state.index; progress = 0; began = time; }
      const item = list[index];
      if (phase === 'work') progress = still ? item.progress.progress / 100 : mix(item.progress.progress / 100, progress, Math.exp(-step * 2.6));
      const now: Moment = { phase, index, progress, t, count: list.length, since: still ? 99 : (time - changed) / 1000 };

      scene.step(still ? 0 : step, now);
      brush.setTransform(brush.canvas.width / WIDTH, 0, 0, brush.canvas.height / HEIGHT, 0, 0);
      brush.clearRect(0, 0, WIDTH, HEIGHT);
      scene.paint(brush, now);

      const isOver = phase === 'done' || phase === 'fits';
      let fan = 0;
      const drawn = list.flatMap((one, i) => {
        const mark = markOf(one);
        const place: Place = isOver && mark === 'ready' && now.since > 0.14 ? 'prize' : i === index ? (phase === 'error' ? 'fallen' : 'carried') : 'parked';
        const order = place === 'prize' ? fan++ : 0;
        const goal = place === 'prize' ? scene.prize(order, now) : place === 'fallen' ? scene.fallen(now) : place === 'carried' ? scene.carried(now) : scene.parked(i, now);
        const flight = (flights[i] ??= { place: null, spot: null, from: null, at: 0 });
        if (flight.place !== place) {
          flight.from = flight.place && flight.place !== 'prize' ? flight.spot : null;
          flight.place = place;
          flight.at = t;
        }
        const part = flight.from && !still ? Math.min(1, (t - flight.at) / FLIGHT) : 1;
        const go = ease(part);
        const from = flight.from ?? goal;
        // Up in an arc, leaning on the way, and a small squash when it lands.
        flight.spot = {
          x: mix(from.x, goal.x, go),
          y: mix(from.y, goal.y, go) - Math.sin(part * Math.PI) * (place === 'fallen' ? 12 : 22),
          w: mix(from.w, goal.w, go),
          rot: mix(from.rot, goal.rot, go) - Math.sin(part * Math.PI) * (place === 'prize' ? 24 : 10),
          stretch: mix(from.stretch ?? 1, goal.stretch ?? 1, go),
          front: part < 1 ? 20 : goal.front,
        };
        // At the end only the ready ones are on the stage, and only as many as fit.
        if (order >= FAN || (isOver && place === 'parked')) return [];
        const landed = flight.from && place === 'prize' ? Math.max(0, t - flight.at - FLIGHT) : 9;
        const look: Look = { place, mark, squash: 1 + Math.sin(Math.min(1, landed / 0.32) * Math.PI) * 0.1, held: held.current && place === 'prize' };
        return [{ i, spot: flight.spot, look }];
      });
      drawn.sort((one, other) => (one.spot.front ?? 1) - (other.spot.front ?? 1));
      for (const { i, spot, look } of drawn) drawCard(brush, pictures.get(i), spot, look);

      if (size.current && phase === 'work') {
        const goal = Math.min(item.inputBytes, item.targetBytes === null ? item.inputBytes : item.targetBytes * 0.97);
        const bytes = mix(item.inputBytes, goal, eaten(progress));
        size.current.textContent = formatBytes(bytes < 1000 * MIB ? Math.round(bytes / MIB) * MIB : bytes, locale);
      }
      const spent = (time - began) / 1000;
      const left = progress < 0.04 || progress > 0.985 || spent < 2 ? null : Math.max(1, Math.round((spent * (1 - progress)) / progress));
      const next: Told = { phase, index, percent: Math.floor(progress * 100), landed: now.since > (phase === 'error' ? 0.35 : phase === 'cancelled' ? 0 : LAND), left };
      const key = JSON.stringify({ ...next, left: next.percent });
      if (key !== before) { before = key; setTold(next); }
      if (time - first > 250) void askForPicture();
    };

    const frame = (time: number) => {
      request = requestAnimationFrame(frame);
      if (time - last >= (still ? 400 : FRAME_MS - 2)) paint(time);
    };

    const update = ({ revision, items: list }: Batch) => {
      if (isGone || revision < latest || list.length === 0) return;
      latest = revision;
      batch.current = list;
      setItems(list);
      if (isShown) return;
      isShown = true;
      document.getElementById('boot-splash')?.remove();
      paint(performance.now());
      void showSmallWindow().catch(console.error);
      request = requestAnimationFrame(frame);
    };
    const unlisten = listenToBatch(update);
    // The work started before this window existed.
    void unlisten.then(getBatch).then(update).catch(console.error);
    return () => {
      isGone = true;
      cancelAnimationFrame(request);
      void unlisten.then((stop) => stop());
    };
  }, [locale]);

  const ready = items.filter(isReady);
  const bad = items.filter(isBad);
  const { phase, index, percent, landed, left } = told;
  const isWorking = phase === 'work';
  const hasEnded = !isWorking && landed;
  const hasPrize = hasEnded && ready.length > 0;

  useEffect(() => {
    const isCancelled = phase === 'cancelled';
    // Whoever cancelled has the mouse on the button, and wants it gone.
    if (isWorking || bad.length > 0 || (isHovered && !isCancelled) || isDragging) return;
    const timer = window.setInterval(() => {
      // The keyboard on one of its buttons holds it, as the mouse does.
      if (!isCancelled && document.hasFocus() && document.activeElement?.matches('button:focus-visible')) return;
      window.clearInterval(timer);
      void close();
    }, isCancelled ? CLOSE_CANCELLED_AFTER_MS : CLOSE_AFTER_MS);
    return () => window.clearInterval(timer);
  }, [bad.length, close, isDragging, isHovered, isWorking, phase]);

  const item = items[Math.min(index, items.length - 1)];

  const dragOut = async () => {
    pressed.current = null;
    setIsDragging(true);
    const wasTaken = await dragBatch().catch((error) => {
      console.warn('The video could not be dragged', error);
      return false;
    });
    setIsDragging(false);
    held.current = false;
    if (wasTaken && bad.length === 0) window.setTimeout(() => void close(), 900);
  };

  const reason = ({ progress: { error, result } }: BatchItem) => (error ? errorText(t, error) : result ? t('small.over', { size: formatExactBytes(result.outputBytes, locale) }) : '');
  const problems = bad.map((one) => `${one.name}: ${reason(one)}`).join('\n');
  const isOver = bad.length > 0 && bad.every((one) => one.progress.result !== null);
  const isCopied = ready.length > 0 && ready.every((one) => one.progress.result?.copied);
  const output = (ready[ready.length - 1] ?? bad[0])?.progress.result?.outputPath;
  const keys = <><kbd>Ctrl</kbd><kbd>V</kbd></>;
  const [beforeKeys, afterKeys] = t('small.paste').split('{keys}');

  const working = !item
    ? ''
    : item.progress.state === 'queued'
      ? t('small.waiting')
      : item.progress.state === 'adjusting'
        ? t('small.adjusting')
        : percent < 1
          ? t('small.reading')
          : items.length > 1
            ? t('small.position', { position: index + 1, total: items.length, percent })
            : left === null ? `${percent}%` : t('small.left', { percent, time: formatLength(left) });

  return (
    <div
      className={`corner ${phase} ${hasEnded ? 'ended' : ''} ${bad.length > 0 ? 'mixed' : ''} ${ready.length > 2 ? 'fanned' : ''}`}
      onPointerMove={(event) => {
        // Windows reports a mouse that nobody moved when the window opens under
        // it, and the window would then stay there for good.
        const at = `${event.screenX},${event.screenY}`;
        if (mouse.current !== null && mouse.current !== at) setIsHovered(true);
        mouse.current = at;
      }}
      onPointerLeave={() => setIsHovered(false)}
    >
      <canvas ref={canvas} width={WIDTH * 2} height={HEIGHT * 2} aria-hidden data-tauri-drag-region />

      {isWorking && (
        <section role="progressbar" aria-label={item?.name} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-valuetext={working}>
          <h1 ref={size} />
          <p>{working}</p>
        </section>
      )}

      {hasPrize && (
        <>
          <div
            className="grab"
            title={t('small.drag')}
            onPointerEnter={() => { held.current = true; }}
            onPointerLeave={() => { held.current = false; }}
            onPointerDown={(event) => { pressed.current = event.button === 0 ? { x: event.clientX, y: event.clientY } : null; }}
            onPointerUp={() => { pressed.current = null; }}
            onPointerMove={(event: PointerEvent) => {
              const from = pressed.current;
              if (from && Math.hypot(event.clientX - from.x, event.clientY - from.y) > DRAG_FROM) void dragOut();
            }}
          />
          <section role="status">
            <h1>{phase === 'fits' && ready.length === 1 ? t('small.fitsTitle') : ready.length > 1 ? t('small.manyReady', { count: ready.length }) : formatBytes(ready[0].progress.result?.outputBytes ?? 0, locale)}</h1>
            {bad.length > 0
              ? <p>{t('small.someFailed', { count: bad.length })}</p>
              : <p>{phase === 'fits' && ready.length === 1
                ? t('small.fits', { size: formatBytes(ready[0].progress.result?.outputBytes ?? 0, locale) })
                : ready.length > 1
                  ? t('small.under', { target: formatBytes(ready[0].progress.result?.targetBytes ?? 0, locale) })
                  : t(isCopied ? 'small.readyCopied' : 'small.ready')}</p>}
            <p className="paste">{isCopied ? <>{beforeKeys}{keys}{afterKeys}</> : t('small.dragOnly')}</p>
          </section>
          {bad.length > 0 && <p role="alert" className="why road" title={problems}>{bad[0].name}: {reason(bad[0])}</p>}
        </>
      )}

      {phase === 'error' && hasEnded && (
        <section role="alert">
          <h1>{t(isOver ? 'ready.overTitle' : 'failed.title')}</h1>
          <p className="why" title={problems}>{reason(bad[0])}</p>
        </section>
      )}

      {phase === 'cancelled' && (
        <section role="status">
          <h1>{t('small.cancelledTitle')}</h1>
          <p>{t('small.cancelled')}</p>
        </section>
      )}

      <nav>
        {hasEnded && bad.length > 0 && (isOver
          ? <button type="button" aria-label={t('small.cut')} title={t('small.cut')} onClick={() => openInEditor(items.indexOf(bad[0])).then(close).catch(console.error)}><Scissors size={20} /></button>
          : <button type="button" aria-label={t('failed.retry')} title={t('failed.retry')} onClick={() => void retryBatch().catch(console.error)}><RotateCcw size={20} /></button>)}
        {hasEnded && output && <button type="button" aria-label={t('ready.folder')} title={t('ready.folder')} onClick={() => openExportFolder(output).catch(console.error)}><FolderOpen size={20} /></button>}
        {isWorking
          ? <button type="button" disabled={isCancelling} aria-label={t('working.cancel')} title={t('working.cancel')} onClick={() => { setIsCancelling(true); cancelBatch().catch(console.error); }}><X size={21} /></button>
          : <button type="button" aria-label={t('common.close')} title={t('common.close')} onClick={() => void close()}><X size={21} /></button>}
      </nav>
    </div>
  );
}
