import { useEffect, useState } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { CheckCircle2, Clapperboard, Loader2, Square, TriangleAlert, XCircle } from 'lucide-react';
import { cancelExport, listenToExportProgress, startBackgroundCompress } from '../lib/tauri';
import { STARTING, errorText, failedWith, isRunning, type ExportProgress } from '../lib/exportProgress';
import { formatBytes } from '../lib/format';
import { useTranslation } from '../lib/locale';

/** Long enough to see that it worked. Anything worth reading stays open. */
const CLOSE_AFTER_MS = 1500;
/** Nothing was compressed, which takes a sentence to say. */
const CLOSE_UNTOUCHED_AFTER_MS = 5000;

export function ProgressWindow() {
  const [progress, setProgress] = useState<ExportProgress>(STARTING);
  const [isCancelling, setIsCancelling] = useState(false);
  const t = useTranslation();

  useEffect(() => {
    let closeTimer: number | undefined;
    const unlisten = listenToExportProgress((next) => {
      setProgress(next);
      // With several files selected each one has its own window. Those waiting
      // for their turn stay hidden instead of piling up on the screen.
      if (next.state !== 'queued') void getCurrentWindow().show();

      const fits = next.result === null || next.result.outputBytes <= next.result.targetBytes;
      if ((next.state === 'done' && fits) || next.state === 'cancelled') {
        closeTimer = window.setTimeout(() => void getCurrentWindow().close(), next.result?.untouched ? CLOSE_UNTOUCHED_AFTER_MS : CLOSE_AFTER_MS);
      }
    });

    void (async () => {
      try {
        await unlisten;
        await startBackgroundCompress();
      } catch (error) {
        setProgress(failedWith(error));
        await getCurrentWindow().show();
      } finally {
        document.getElementById('boot-splash')?.remove();
      }
    })();

    return () => {
      if (closeTimer) window.clearTimeout(closeTimer);
      unlisten.then((fn) => fn());
    };
  }, []);

  const { state, result } = progress;
  const isDone = state === 'done';
  const isCancelled = state === 'cancelled';
  const isError = state === 'error';
  const isFinished = !isRunning(state);
  const isOverTarget = isDone && result !== null && result.outputBytes > result.targetBytes;
  const rounded = isDone ? 100 : Math.round(progress.progress);
  const title = isError
    ? t('progress.exportFailed')
    : isCancelled
      ? t('progress.exportCancelled')
      : isDone
        ? t(result?.untouched ? 'progress.untouchedTitle' : 'progress.exportComplete')
        : rounded > 0
          ? t('progress.compressingVideo')
          : t('progress.preparingExport');
  const detail = isOverTarget
    ? t('progress.overTarget', { size: formatBytes(result.outputBytes), target: formatBytes(result.targetBytes) })
    : isDone
      ? result?.untouched
        ? t('progress.untouched', { target: formatBytes(result.targetBytes) })
        : t('progress.compressedReady')
      : isCancelled
        ? t('progress.cancelledDetail')
        : progress.error
          ? errorText(t, progress.error)
          : state === 'queued'
            ? t('progress.queued')
            : state === 'adjusting'
              ? t('progress.stageAdjusting')
              : rounded > 0
                ? t('progress.stageEncoding')
                : t('progress.startingStage');

  const handleCancel = async () => {
    setIsCancelling(true);
    await cancelExport().catch(console.error);
  };

  return (
    <div className="grid min-h-screen place-items-center bg-[#07080c] p-4 text-white">
      <div className="w-full max-w-[380px] overflow-hidden rounded-[28px] border border-white/10 bg-[#090d13] shadow-[0_22px_80px_rgba(0,0,0,0.55)]">
        <div className="relative p-5">
          <div className="pointer-events-none absolute inset-0 rounded-[28px] bg-[radial-gradient(circle_at_20%_0%,rgba(79,195,161,0.18),transparent_34%),radial-gradient(circle_at_80%_30%,rgba(124,58,237,0.16),transparent_30%)]" />
          <div className="relative flex items-center gap-3">
            <div className={`grid size-11 shrink-0 place-items-center rounded-2xl border ${isError ? 'border-red-300/20 bg-red-500/15 text-red-300' : isOverTarget ? 'border-amber-300/20 bg-amber-400/15 text-amber-300' : isDone ? 'border-emerald-300/20 bg-emerald-500/15 text-emerald-300' : 'border-[#4fc3a1]/25 bg-[#4fc3a1]/12 text-[#4fc3a1]'}`}>
              {isError ? <XCircle size={20} /> : isOverTarget ? <TriangleAlert size={20} /> : isDone ? <CheckCircle2 size={20} /> : <Clapperboard size={20} />}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[10px] uppercase tracking-[0.18em] text-white/35">DropCut</p>
              <p className="mt-1 truncate text-base font-semibold text-white">{title}</p>
            </div>
            {!isFinished ? <Loader2 size={18} className="animate-spin text-[#4fc3a1]" /> : null}
          </div>

          <div className="relative mt-5">
            <div className="mb-2 flex items-center justify-between text-xs text-white/45">
              <span>{isDone ? t('progress.finalized') : rounded > 0 ? t('progress.encodingFrames') : t('progress.startingFfmpeg')}</span>
              <span className="font-mono text-[#4fc3a1]">{rounded}%</span>
            </div>
            <div role="progressbar" aria-label={title} aria-valuemin={0} aria-valuemax={100} aria-valuenow={rounded} className="h-2.5 overflow-hidden rounded-full border border-white/10 bg-white/[0.06]">
              <div className={`h-full rounded-full transition-all duration-300 ${isError ? 'bg-red-400' : isDone ? 'bg-emerald-400' : 'bg-gradient-to-r from-[#1d9e75] to-[#8b5cf6]'}`} style={{ width: `${rounded}%` }} />
            </div>
            <p aria-live="polite" className="mt-3 max-h-24 min-h-8 overflow-auto text-xs leading-relaxed text-white/65">{detail}</p>
          </div>

          {!isFinished ? (
            <button
              type="button"
              onClick={handleCancel}
              disabled={isCancelling}
              className="relative mt-4 flex w-full items-center justify-center gap-2 rounded-xl border border-red-300/20 bg-red-500/10 px-4 py-2 text-sm font-semibold text-red-100 transition hover:border-red-200/45 hover:bg-red-500/15 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isCancelling ? <Loader2 size={16} className="animate-spin" /> : <Square size={14} />}
              {isCancelling ? t('progress.cancelling') : t('progress.cancelCompression')}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void getCurrentWindow().close()}
              className="relative mt-4 w-full rounded-xl border border-white/10 bg-white/[0.06] px-4 py-2 text-sm font-semibold text-white transition hover:bg-white/10"
            >
              {t('common.close')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
