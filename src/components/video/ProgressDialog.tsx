import { useEffect, useRef } from 'react';
import { CheckCircle2, Clapperboard, FolderOpen, Loader2, Square, TriangleAlert, X, XCircle } from 'lucide-react';
import { errorText, isRunning, type ExportProgress } from '../../lib/exportProgress';
import { formatBytes } from '../../lib/format';
import { useTranslation } from '../../lib/locale';
import { useDialogFocus } from '../../lib/useDialogFocus';

const RING_CIRCUMFERENCE = 2 * Math.PI * 35;

function ProgressRing({ pct, done, error }: { pct: number; done: boolean; error: boolean }) {
  const offset = RING_CIRCUMFERENCE * (1 - pct / 100);

  return (
    <div className="relative size-24 shrink-0">
      <svg width={96} height={96} viewBox="0 0 80 80" className="-rotate-90">
        <circle cx={40} cy={40} r={35} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth={3} />
        <circle
          cx={40}
          cy={40}
          r={35}
          fill="none"
          stroke={error ? '#f87171' : done ? '#34d399' : '#4fc3a1'}
          strokeWidth={3}
          strokeLinecap="round"
          strokeDasharray={RING_CIRCUMFERENCE}
          strokeDashoffset={offset}
          style={{ transition: 'stroke-dashoffset 0.5s cubic-bezier(.4,0,.2,1)' }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        {!done && !error ? <Loader2 size={14} className="mb-1 animate-spin text-[#4fc3a1]" /> : null}
        <span className="font-mono text-[20px] font-semibold leading-none text-white">{Math.round(pct)}%</span>
      </div>
    </div>
  );
}

type Props = {
  open: boolean;
  progress: ExportProgress;
  inputSizeBytes?: number | null;
  onCancel: () => void;
  onClose: () => void;
  onOpenFolder: () => void;
};

export function ProgressDialog({ open, progress, inputSizeBytes, onCancel, onClose, onOpenFolder }: Props) {
  const t = useTranslation();
  const panelRef = useRef<HTMLDivElement>(null);
  const running = isRunning(progress.state);
  useDialogFocus(panelRef, open);

  // The cancel button that had the focus is gone when the export ends. Only then:
  // the editor behind it redraws all the time while its video plays.
  useEffect(() => {
    if (open && !running) panelRef.current?.focus();
  }, [open, running]);

  // While it runs, the only way out is the cancel button. Closing on a stray
  // click used to hide the export without stopping it.
  useEffect(() => {
    if (!open || running) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, running, onClose]);

  if (!open) return null;

  const { state, result } = progress;
  const isDone = state === 'done';
  const isError = state === 'error';
  const isCancelled = state === 'cancelled';
  const isOverTarget = result !== null && result.outputBytes > result.targetBytes;
  const outputPath = result?.outputPath;
  const outputSizeBytes = result?.outputBytes ?? null;
  const percent = isDone ? 100 : Math.round(progress.progress);
  const isPreparing = state === 'encoding' && percent <= 0;
  const currentStep = isError || isCancelled
    ? t('progress.interrupted')
    : isPreparing || state === 'queued'
      ? t('progress.preparingExport')
      : state === 'adjusting'
        ? t('progress.stageAdjusting')
        : t('progress.stageEncoding');
  const hasSizeSummary = inputSizeBytes != null && outputSizeBytes != null;
  const inputSizeLabel = inputSizeBytes != null ? formatBytes(inputSizeBytes) : null;
  const outputSizeLabel = outputSizeBytes != null ? formatBytes(outputSizeBytes) : null;
  const progressTitle = isError
    ? t('progress.exportFailed')
    : isCancelled
      ? t('progress.exportCancelled')
      : percent < 1
        ? t('progress.preparingExportEllipsis')
        : percent < 95
          ? t('progress.processingVideo')
          : t('progress.almostReady');
  const stageLine = progress.error
    ? errorText(t, progress.error)
    : isCancelled
      ? t('progress.cancelledDetail')
      : state === 'queued'
        ? t('progress.queued')
        : isPreparing
          ? t('progress.startingStage')
          : currentStep;

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-4 backdrop-blur-md" onClick={running ? undefined : onClose}>
      <div ref={panelRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label={isDone ? t('progress.exportComplete') : progressTitle} className={`outline-none w-full max-w-[540px] overflow-hidden rounded-3xl border border-white/10 bg-[#090d13] shadow-[0_28px_90px_rgba(0,0,0,0.6)] ${isDone ? 'animate-in fade-in zoom-in-95 duration-300' : ''}`} onClick={(event) => event.stopPropagation()}>
        <div className="relative p-5">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_24%_0%,rgba(79,195,161,0.2),transparent_36%),radial-gradient(circle_at_80%_18%,rgba(124,58,237,0.2),transparent_34%)]" />
          {isDone ? (
            <div className="relative">
              <div className="mb-4 flex items-start justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div className={`grid size-11 shrink-0 place-items-center rounded-2xl border ${isOverTarget ? 'border-amber-300/20 bg-amber-400/15 text-amber-300' : 'border-emerald-300/20 bg-emerald-500/15 text-emerald-300'}`}>
                    {isOverTarget ? <TriangleAlert size={22} /> : <CheckCircle2 size={22} />}
                  </div>
                  <div>
                    <p className="text-[11px] uppercase tracking-[0.16em] text-white/35">{t('progress.exportComplete')}</p>
                    <h2 className="mt-1 text-[28px] font-semibold leading-[1.05] tracking-[-0.03em] text-white sm:whitespace-nowrap">
                      {t('progress.videoReady')}
                    </h2>
                  </div>
                </div>

                {!running && (
                  <button type="button" onClick={onClose} className="grid size-8 place-items-center rounded-lg text-white/35 transition hover:bg-white/10 hover:text-white" aria-label={t('progress.closeProgress')}>
                    <X size={16} />
                  </button>
                )}
              </div>

              {isOverTarget && result && (
                <p className="mb-4 rounded-xl border border-amber-300/20 bg-amber-300/10 px-3 py-2 text-xs leading-relaxed text-amber-100">
                  {t('progress.overTarget', { size: formatBytes(result.outputBytes), target: formatBytes(result.targetBytes) })}
                </p>
              )}

              {result?.untouched && (
                <p className="mb-4 rounded-xl border border-emerald-300/20 bg-emerald-400/10 px-3 py-2 text-sm leading-relaxed text-emerald-100">
                  {t('progress.untouched', { target: formatBytes(result.targetBytes) })}
                </p>
              )}

              {result?.copied && <p className="mb-4 text-sm text-emerald-100">{t('progress.copied')}</p>}

              {hasSizeSummary && (
                <div className="mb-4 grid gap-2 sm:grid-cols-2">
                  <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] px-3 py-2">
                    <p className="text-[10px] uppercase tracking-[0.12em] text-white/35">{t('common.before')}</p>
                    <p className="mt-1 text-sm font-semibold text-white">{inputSizeLabel ?? '-'}</p>
                  </div>
                  <div className="rounded-xl border border-emerald-300/20 bg-emerald-400/10 px-3 py-2">
                    <p className="text-[10px] uppercase tracking-[0.12em] text-emerald-100/70">{t('common.after')}</p>
                    <p className="mt-1 text-sm font-semibold text-emerald-100">{outputSizeLabel ?? '-'}</p>
                  </div>
                </div>
              )}

              {outputPath && <p className="relative mb-4 truncate rounded-lg border border-white/[0.07] bg-white/[0.035] px-3 py-2 text-[11px] text-white/40">{outputPath}</p>}

              {outputPath && (
                <button
                  type="button"
                  onClick={() => {
                    onOpenFolder();
                    onClose();
                  }}
                  className="relative flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-300/20 bg-emerald-400/10 px-4 py-2 text-sm font-semibold text-emerald-100 transition hover:border-emerald-200/50 hover:bg-emerald-400/15"
                >
                  <FolderOpen size={16} /> {t('progress.openExportFolder')}
                </button>
              )}
            </div>
          ) : (
            <>
              <div className="relative mb-4 flex items-start justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div className={`grid size-11 place-items-center rounded-2xl border ${isError ? 'border-red-300/20 bg-red-500/15 text-red-300' : 'border-[#4fc3a1]/25 bg-[#4fc3a1]/12 text-[#4fc3a1]'}`}>
                    {isError ? <XCircle size={22} /> : <Clapperboard size={22} />}
                  </div>
                  <div>
                    <p className="text-[11px] uppercase tracking-[0.16em] text-white/35">{t('progress.exportingVideo')}</p>
                    <h2 className="mt-1 text-[28px] font-semibold leading-[1.05] tracking-[-0.03em] text-white text-balance">
                      {progressTitle}
                    </h2>
                  </div>
                </div>

                {!running && (
                  <button type="button" onClick={onClose} className="grid size-8 place-items-center rounded-lg text-white/35 transition hover:bg-white/10 hover:text-white" aria-label={t('progress.closeProgress')}>
                    <X size={16} />
                  </button>
                )}
              </div>

              <div className="relative grid gap-5 sm:grid-cols-[140px_1fr] sm:items-center">
                <div className="mx-auto rounded-full p-2" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-label={t('progress.progressAria', { percent })}>
                  <ProgressRing pct={percent} done={false} error={isError || isCancelled} />
                </div>

                <div className="min-w-0">
                  <div className="mb-2 flex items-center justify-between text-xs text-white/50">
                    <span>{currentStep}</span>
                    <span className="font-mono text-[#4fc3a1]">{percent}%</span>
                  </div>
                  <div className="h-3 overflow-hidden rounded-full border border-white/10 bg-white/[0.06]">
                    <div className={`h-full rounded-full transition-all duration-300 ${isError ? 'bg-red-400' : 'bg-gradient-to-r from-[#1d9e75] to-[#8b5cf6]'}`} style={{ width: `${percent}%` }} />
                  </div>
                  <p aria-live="polite" className="mt-3 max-h-20 overflow-auto rounded-lg border border-white/[0.08] bg-black/25 px-3 py-2 text-xs leading-relaxed text-white/70">{stageLine}</p>
                </div>
              </div>

              {running && (
                <button
                  type="button"
                  onClick={onCancel}
                  className="relative mt-5 flex w-full items-center justify-center gap-2 rounded-xl border border-red-300/20 bg-red-500/10 px-4 py-2 text-sm font-semibold text-red-100 transition hover:border-red-200/45 hover:bg-red-500/15"
                >
                  <Square size={14} /> {t('progress.cancelExport')}
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
