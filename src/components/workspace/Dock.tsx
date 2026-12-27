import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Check, Copy, FolderOpen, Plus, RectangleHorizontal, RectangleVertical, RotateCcw, Scan, Scissors, Volume2, VolumeX, X } from 'lucide-react';
import { Choices } from '../ui/Choices';
import { SizePick } from './SizePick';
import { Skater } from './Skater';
import { useLocale } from '../../lib/locale';
import { errorText, isOverTarget, type ExportResult } from '../../lib/exportProgress';
import { LEVEL_WORDS, verdictLevel } from '../../lib/verdict';
import { formatBytes, formatExactBytes, formatLength } from '../../lib/format';
import { useCopy } from '../../lib/useExports';
import { openExportFolder, type EncodeEstimate } from '../../lib/tauri';
import type { ClipPreset, OutputFormat } from '../../lib/presets';
import type { ExportRun } from '../../lib/ExportProvider';
import type { VideoMetadata } from '../../lib/video';

function Verdict({ plan, already, metadata, keepAudio }: { plan: EncodeEstimate | null; already: boolean; metadata: VideoMetadata; keepAudio: boolean }) {
  const { t } = useLocale();
  if (!plan) return <div className="verdict" />;
  const level = already ? 0 : plan.fits ? verdictLevel(plan, metadata) : 3;
  const isMuted = metadata.has_audio && (!keepAudio || plan.audioKbps === 0);
  return (
    <div className={`verdict level-${level}`} aria-live="polite">
      <p aria-hidden><i /><i /><i /><i /></p>
      <div>
        <b>{t(already ? 'editor.alreadyFits' : plan.fits ? LEVEL_WORDS[level] : 'editor.doesNotFit')}</b>
        <span>{already ? t('editor.alreadyFitsNote') : t(isMuted ? 'editor.planMuted' : 'editor.plan', { height: plan.height, fps: plan.fps })}</span>
      </div>
    </div>
  );
}

type EditProps = {
  /** The timeline. */
  children: ReactNode;
  metadata: VideoMetadata;
  presets: ClipPreset[];
  selected?: ClipPreset;
  plan: EncodeEstimate | null;
  already: boolean;
  format: OutputFormat;
  keepAudio: boolean;
  lastOutput: string | null;
  /** Coming back from an export: the keyboard goes on from the button that started it. */
  focusButton: boolean;
  onSize: (id: string) => void;
  onFormat: (format: OutputFormat) => void;
  onKeepAudio: (keep: boolean) => void;
  onCompress: () => void;
};

export function EditDock(props: EditProps) {
  const { metadata, presets, selected, plan, already, format, keepAudio, lastOutput, focusButton } = props;
  const { t } = useLocale();
  const button = useRef<HTMLButtonElement>(null);
  const sound = metadata.has_audio && keepAudio;

  useEffect(() => {
    if (focusButton) button.current?.focus();
  }, [focusButton]);

  return (
    <footer className="dock">
      {props.children}
      <div className="row">
        <SizePick presets={presets} value={selected?.id ?? ''} onChange={props.onSize} />
        <Verdict plan={plan} already={already} metadata={metadata} keepAudio={keepAudio} />
        <Choices
          label={t('editor.format')}
          className="formats"
          value={format}
          onChange={props.onFormat}
          choices={[
            { value: 'original', content: <><Scan size={20} /><span>{t('editor.original')}</span></> },
            { value: 'landscape', content: <><RectangleHorizontal size={20} /><span>16:9</span></> },
            { value: 'vertical', content: <><RectangleVertical size={20} /><span>9:16</span></> },
          ]}
        />
        <button type="button" className="tool" role="switch" aria-label={t('editor.keepSound')} aria-checked={sound} disabled={!metadata.has_audio} onClick={() => props.onKeepAudio(!keepAudio)}>
          {sound ? <Volume2 size={20} /> : <VolumeX size={20} />}
          <span>{t(!metadata.has_audio ? 'editor.hasNoSound' : sound ? 'editor.withSound' : 'editor.noSound')}</span>
        </button>
        {lastOutput && (
          <button type="button" className="tool" aria-label={t('editor.lastFileAria')} title={t('editor.lastFileAria')} onClick={() => openExportFolder(lastOutput).catch(console.error)}>
            <FolderOpen size={20} /><span>{t('editor.lastFile')}</span>
          </button>
        )}
        <button ref={button} type="button" className="main" disabled={!selected} onClick={props.onCompress}>{t(already ? 'editor.useAsIs' : 'editor.compress')}</button>
      </div>
    </footer>
  );
}

/** Seconds left, guessed from how long it took so far. Nothing while it is too early to tell. */
function useTimeLeft(startedAt: number, percent: number): number | null {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const spent = (now - startedAt) / 1000;
  return percent < 4 || percent >= 99 || spent < 2 ? null : Math.max(1, Math.round((spent * (100 - percent)) / percent));
}

export function WorkingDock({ run, onCancel }: { run: ExportRun; onCancel: () => void }) {
  const { locale, t } = useLocale();
  const [isCancelling, setIsCancelling] = useState(false);
  const { state, progress } = run.progress;
  const percent = Math.round(progress);
  const left = useTimeLeft(run.startedAt, progress);
  const target = formatBytes(run.request.target * 1024 * 1024, locale);
  const title = t('working.title', { size: target });
  const step = state === 'queued'
    ? t('progress.queued')
    : state === 'adjusting'
      ? t('working.adjusting')
      : left === null ? t('working.preparing') : t('working.left', { time: formatLength(left) });

  return (
    <footer className="dock working" style={{ '--p': progress / 100 } as CSSProperties}>
      <div className="ride">
        <Skater className="skater" />
        <div className="lane" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-label={title}><i /></div>
      </div>
      <div className="row">
        <p className="big" aria-hidden>{percent}%</p>
        <p className="now"><b>{t('working.change', { from: formatBytes(run.inputBytes, locale), to: target })}</b><span>{step} {t('working.canMinimize')}</span></p>
        <button
          type="button"
          className="second"
          autoFocus
          data-screen-start
          disabled={isCancelling}
          onClick={() => {
            setIsCancelling(true);
            onCancel();
          }}
        >
          <X size={20} />{t(isCancelling ? 'working.cancelling' : 'working.cancel')}
        </button>
      </div>
    </footer>
  );
}

/** A sentence with the two keys drawn where `{keys}` is. */
function WithKeys({ text }: { text: string }) {
  const [before, after] = text.split('{keys}');
  return <>{before}<kbd>Ctrl</kbd> + <kbd>V</kbd>{after}</>;
}

type EndProps = { run: ExportRun; onBack: () => void };

export function ReadyDock({ run, result, picture, onBack, onAnother }: EndProps & { result: ExportResult; picture?: string; onAnother: () => void }) {
  const { locale, t } = useLocale();
  const { copied, copy } = useCopy();
  const [wasCopied, setWasCopied] = useState(result.copied);
  const dock = useRef<HTMLElement>(null);
  const isOver = isOverTarget(result);
  const size = formatBytes(result.outputBytes, locale);
  const percent = Math.round((1 - result.outputBytes / run.inputBytes) * 100);
  const title = isOver ? t('ready.overTitle') : t('ready.title', { size });

  useEffect(() => dock.current?.focus(), []);
  useEffect(() => {
    if (copied?.ok) setWasCopied(true);
  }, [copied]);

  return (
    <footer ref={dock} className={`dock ready ${isOver ? 'over-target' : ''}`} tabIndex={-1} data-screen-start role="group" aria-label={title} aria-describedby="ready-words">
      <div className="card">{picture ? <img src={picture} alt="" draggable={false} /> : <i />}<b>{size}</b></div>
      <div className="said">
        <h2>{title}</h2>
        {isOver
          ? <p id="ready-words">{t('progress.overTarget', { size: formatExactBytes(result.outputBytes, locale), target: formatExactBytes(result.targetBytes, locale) })}</p>
          : <p id="ready-words" role="status"><WithKeys text={t(wasCopied ? 'ready.copied' : 'ready.toCopy')} /></p>}
        <p className="small" title={result.outputPath}>
          {result.untouched
            ? t('ready.untouched', { target: formatBytes(result.targetBytes, locale) })
            : percent > 0 ? t('ready.smaller', { from: formatBytes(run.inputBytes, locale), percent }) : null} <span>{result.outputPath}</span>
        </p>
      </div>
      <div className="row">
        <button type="button" className="second" onClick={() => copy(result.outputPath)}>{copied?.ok ? <Check size={20} /> : <Copy size={20} />}{t('ready.copy')}</button>
        <button type="button" className="second" onClick={() => openExportFolder(result.outputPath).catch(console.error)}><FolderOpen size={20} />{t('ready.folder')}</button>
        <button type="button" className="second" onClick={onBack}><Scissors size={20} />{t('ready.back')}</button>
        <button type="button" className="main" onClick={onAnother}><Plus size={22} />{t('ready.another')}</button>
      </div>
    </footer>
  );
}

export function FailedDock({ run, onBack, onRetry }: EndProps & { onRetry: () => void }) {
  const { t } = useLocale();
  const dock = useRef<HTMLElement>(null);
  useEffect(() => dock.current?.focus(), []);

  return (
    <footer ref={dock} className="dock ready failed" tabIndex={-1} data-screen-start role="group" aria-label={t('failed.title')}>
      <div className="said">
        <h2>{t('failed.title')}</h2>
        <p role="alert">{run.progress.error ? errorText(t, run.progress.error) : ''}</p>
      </div>
      <div className="row">
        <button type="button" className="second" onClick={onBack}><Scissors size={20} />{t('ready.back')}</button>
        <button type="button" className="main" onClick={onRetry}><RotateCcw size={21} />{t('failed.retry')}</button>
      </div>
    </footer>
  );
}
