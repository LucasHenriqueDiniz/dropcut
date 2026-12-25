import { useCallback, useEffect, useRef, useState } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { CheckCircle2, Clapperboard, FolderOpen, Loader2, Square, TriangleAlert, XCircle } from 'lucide-react';
import { cancelBatch, closeBatch, getBatch, listenToBatch, openExportFolder } from '../lib/tauri';
import { errorText, isOverTarget, isRunning, type Batch, type BatchItem } from '../lib/exportProgress';
import { formatBytes } from '../lib/format';
import { useLocale } from '../lib/locale';

/** Enough to read that the file is on the clipboard. A problem stays open. */
const CLOSE_AFTER_MS = 5000;
const CLOSE_CANCELLED_AFTER_MS = 1500;

const isDone = (item: BatchItem) => item.progress.state === 'done';
const isBad = ({ progress }: BatchItem) =>
  progress.state === 'error' || (progress.result !== null && isOverTarget(progress.result));

export function ProgressWindow() {
  const [items, setItems] = useState<BatchItem[]>([]);
  const [isCancelling, setIsCancelling] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const shown = useRef(false);
  const mouse = useRef<string | null>(null);
  const { locale, t } = useLocale();

  useEffect(() => {
    const update = (batch: Batch) => {
      if (batch.items.length === 0) return;
      setItems(batch.items);
      if (shown.current) return;
      shown.current = true;
      document.getElementById('boot-splash')?.remove();
      void getCurrentWindow().show();
    };
    const unlisten = listenToBatch(update);
    // The work started before this window existed.
    void unlisten.then(getBatch).then(update).catch(console.error);
    return () => {
      void unlisten.then((stop) => stop());
    };
  }, []);

  const close = useCallback(async () => {
    // Another video may have come in while this one was finishing.
    if (await closeBatch().catch(() => true)) await getCurrentWindow().close();
  }, []);

  const current = items.findIndex((item) => isRunning(item.progress.state));
  const isFinished = items.length > 0 && current < 0;
  const isCancelled = items.some((item) => item.progress.state === 'cancelled');
  const hasProblem = items.some(isBad);

  useEffect(() => {
    if (!isFinished || hasProblem || isHovered) return;
    const timer = window.setTimeout(() => void close(), isCancelled ? CLOSE_CANCELLED_AFTER_MS : CLOSE_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [close, hasProblem, isCancelled, isFinished, isHovered]);

  if (items.length === 0) return null;

  const done = items.filter(isDone);
  const item = items[isFinished ? items.length - 1 : current];
  const { state, progress, result, error } = item.progress;
  const problem = isFinished ? items.find(isBad) : undefined;
  const isMany = items.length > 1;
  const percent = isFinished ? 100 : Math.round(progress);
  const copied = done.filter((one) => one.progress.result?.copied).length;
  const lastOutput = done[done.length - 1]?.progress.result?.outputPath;

  const title = !isFinished
    ? percent > 0 ? t('progress.compressingVideo') : t('progress.preparingExport')
    : isMany && done.length > 0
      ? t('progress.manyDone', { done: done.length, total: items.length })
      : state === 'error'
        ? t('progress.exportFailed')
        : state === 'cancelled'
          ? t('progress.exportCancelled')
          : result?.untouched
            ? t('progress.untouchedTitle')
            : result
              ? `${formatBytes(item.inputBytes, locale)} → ${formatBytes(result.outputBytes, locale)}`
              : t('progress.exportComplete');

  const problemText = problem
    ? problem.progress.error
      ? errorText(t, problem.progress.error)
      : problem.progress.result
        ? t('progress.overTarget', { size: formatBytes(problem.progress.result.outputBytes, locale), target: formatBytes(problem.progress.result.targetBytes, locale) })
        : ''
    : '';
  const untouched = !isMany && result?.untouched ? `${t('progress.untouched', { target: formatBytes(result.targetBytes, locale) })} ` : '';
  const detail = problem
    ? isMany ? `${problem.name}: ${problemText}` : problemText
    : isFinished
      ? copied > 1
        ? t('progress.copiedMany', { count: copied })
        : copied === 1
          ? `${untouched}${t('progress.copied')}`
          : untouched || (isCancelled ? t('progress.cancelledDetail') : t('progress.compressedReady'))
      : error
        ? errorText(t, error)
        : state === 'queued' && items.every((one) => !isDone(one))
          ? t('progress.waiting')
          : state === 'adjusting'
            ? t('progress.stageAdjusting')
            : isMany ? t('progress.position', { position: current + 1, total: items.length }) : '';

  const tone = problem
    ? problem.progress.error ? 'text-red-300 bg-red-500/15' : 'text-amber-300 bg-amber-400/15'
    : isFinished && !isCancelled ? 'text-emerald-300 bg-emerald-500/15' : 'text-[#4fc3a1] bg-[#4fc3a1]/12';
  const Icon = problem ? (problem.progress.error ? XCircle : TriangleAlert) : isFinished && !isCancelled ? CheckCircle2 : Clapperboard;

  return (
    <div
      data-tauri-drag-region
      onPointerMove={(event) => {
        // Windows reports a mouse that nobody moved when the window opens under
        // it, and the window would then stay there for good.
        const at = `${event.screenX},${event.screenY}`;
        if (mouse.current !== null && mouse.current !== at) setIsHovered(true);
        mouse.current = at;
      }}
      onPointerLeave={() => setIsHovered(false)}
      className="flex h-screen flex-col justify-between bg-[#090d13] p-6 text-white"
    >
      <div className="pointer-events-none flex items-center gap-4">
        <div className={`grid size-12 shrink-0 place-items-center rounded-2xl ${tone}`}><Icon size={24} /></div>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-xl font-semibold">{title}</h1>
          <p className="mt-0.5 truncate text-sm text-white/70">{isFinished && isMany ? items.map((one) => one.name).join(', ') : item.name}</p>
        </div>
        {!isFinished && <span className="font-mono text-2xl font-semibold text-[#4fc3a1]">{percent}%</span>}
      </div>

      <div className="pointer-events-none">
        <div role="progressbar" aria-label={title} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} className="h-3 overflow-hidden rounded-full bg-white/10">
          <div className={`h-full rounded-full transition-all duration-300 ${problem ? 'bg-amber-400' : isFinished ? 'bg-emerald-400' : 'bg-[#4fc3a1]'}`} style={{ width: `${percent}%` }} />
        </div>
        <p aria-live="polite" className="mt-3 max-h-24 min-h-6 overflow-auto text-sm leading-relaxed text-white/80">{detail}</p>
      </div>

      {isFinished ? (
        <div className="flex gap-3">
          {lastOutput && (
            <button type="button" onClick={() => void openExportFolder(lastOutput).catch(console.error)} className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-white/[0.08] px-4 py-3 text-sm font-semibold transition hover:bg-white/[0.14]">
              <FolderOpen size={18} /> {t('progress.showFolder')}
            </button>
          )}
          <button type="button" onClick={() => void close()} className="flex-1 rounded-xl bg-white/[0.08] px-4 py-3 text-sm font-semibold transition hover:bg-white/[0.14]">
            {t('common.close')}
          </button>
        </div>
      ) : (
        <button
          type="button"
          disabled={isCancelling}
          onClick={() => {
            setIsCancelling(true);
            void cancelBatch().catch(console.error);
          }}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-white/[0.08] px-4 py-3 text-sm font-semibold transition hover:bg-red-500/25 disabled:opacity-60"
        >
          {isCancelling ? <Loader2 size={16} className="animate-spin" /> : <Square size={14} />}
          {isCancelling ? t('progress.cancelling') : t('progress.cancelCompression')}
        </button>
      )}
    </div>
  );
}
