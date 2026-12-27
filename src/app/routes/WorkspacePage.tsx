import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { convertFileSrc } from '@tauri-apps/api/core';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import { TriangleAlert, X } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Modal } from '../../components/ui/Modal';
import { EditDock, FailedDock, ReadyDock, WorkingDock } from '../../components/workspace/Dock';
import { Home } from '../../components/workspace/Home';
import { Stage } from '../../components/workspace/Stage';
import { Track } from '../../components/workspace/Track';
import { errorText, isRunning, toAppError } from '../../lib/exportProgress';
import { focusScreen } from '../../lib/focus';
import { formatBytes } from '../../lib/format';
import { morph } from '../../lib/morph';
import { isAcceptedVideoPath, unsupportedVideoMessage } from '../../lib/videoFiles';
import { useEditorSession } from '../../lib/EditorSessionProvider';
import { useExport } from '../../lib/ExportProvider';
import { useLocale } from '../../lib/locale';
import { usePresets } from '../../lib/PresetProvider';
import { useSettings } from '../../lib/SettingsProvider';
import {
  askWhereToSave,
  estimateExport,
  generateVideoThumbnails,
  longestClips,
  probeVideo,
  suggestOutputPath,
  takeOpenedVideo,
  type EncodeEstimate,
} from '../../lib/tauri';
import type { OutputFormat } from '../../lib/presets';

const MIB = 1024 * 1024;

/** Something worth telling the user before a long export starts. */
type Question =
  | { kind: 'alreadyFits'; target: number }
  | { kind: 'wontFit'; target: number; smallestBytes: number }
  | { kind: 'audioDropped'; target: number; audioNeedsMib: number }
  | { kind: 'noWindow'; target: number; outputPath: string };

/** What the window looks like while a video is being read. */
function Opening() {
  const { t } = useLocale();
  return (
    <>
      <main className="stage opening"><p role="status">{t('editor.opening')}</p></main>
      <footer className="dock opening" aria-hidden><i /><i /></footer>
    </>
  );
}

export function WorkspacePage() {
  const session = useEditorSession();
  const { metadata, start, end, currentTime, preset, format, thumbnails } = session;
  const { setMetadata, setStart, setEnd, setCurrentTime, setPreset, setFormat, setKeepAudio, setThumbnails, setThumbnailCacheKey } = session;
  const { locale, t } = useLocale();
  const location = useLocation();
  const navigate = useNavigate();
  const { presets } = usePresets();
  const { settings, loaded, change } = useSettings();
  const { run, lastOutput, begin, cancel, dismiss } = useExport();

  const [isProbing, setIsProbing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [question, setQuestion] = useState<Question | null>(null);
  const [plan, setPlan] = useState<EncodeEstimate | null>(null);
  const [sharpSeconds, setSharpSeconds] = useState<number | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [cameBack, setCameBack] = useState(false);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);

  const videoRef = useRef<HTMLVideoElement>(null);
  const previewSeekRef = useRef({ time: 0, timer: 0 });
  const lastVolumeRef = useRef(1);
  const noticeRef = useRef<HTMLDivElement>(null);

  const shown = presets.filter((item) => item.visible);
  const selected = shown.find((item) => item.id === preset) ?? shown[0] ?? presets[0];
  const target = selected?.targetMiB;
  const keepAudio = session.keepAudio ?? settings.keep_audio_default;
  const videoSrc = useMemo(() => (metadata ? convertFileSrc(metadata.path) : undefined), [metadata]);
  const running = run !== null && isRunning(run.progress.state);
  const isWhole = metadata !== null && start <= 0 && end >= metadata.duration_seconds;
  /** The very same file goes out: nothing to cut, to change or to make smaller. */
  const already = metadata !== null && target !== undefined && metadata.size_bytes != null && metadata.size_bytes <= target * MIB
    && metadata.plays_everywhere && isWhole && format === 'original' && (keepAudio || !metadata.has_audio);

  // The size and the format it opens with. Only once: after that they follow what was picked.
  useEffect(() => {
    if (!loaded || session.defaultPresetApplied) return;
    session.setDefaultPresetApplied(true);
    setPreset(settings.default_preset_id);
    if (settings.default_format) setFormat(settings.default_format as OutputFormat);
  }, [loaded, session, setFormat, setPreset, settings.default_format, settings.default_preset_id]);

  // The dock shows what this size gives, so the numbers follow everything that feeds it.
  useEffect(() => {
    if (!metadata || target === undefined || end <= start) {
      setPlan(null);
      return;
    }
    let cancelled = false;
    estimateExport(target, end - start, keepAudio, metadata, format)
      .then((value) => {
        if (!cancelled) setPlan(value);
      })
      .catch((error) => {
        console.error('Failed to estimate quality', error);
        if (!cancelled) setPlan(null);
      });
    return () => {
      cancelled = true;
    };
  }, [metadata, target, start, end, keepAudio, format]);

  const fullHeight = metadata ? Math.min(metadata.width, metadata.height, 1080) : 0;
  useEffect(() => {
    if (!metadata || target === undefined) return;
    let cancelled = false;
    longestClips(target, [fullHeight], keepAudio, metadata, format)
      .then(([seconds]) => {
        if (!cancelled) setSharpSeconds(seconds ?? null);
      })
      .catch(() => {
        if (!cancelled) setSharpSeconds(null);
      });
    return () => {
      cancelled = true;
    };
  }, [metadata, target, fullHeight, keepAudio, format]);

  // A cancelled export has nothing to show: back to the cut, with a word about it.
  const state = run?.progress.state;
  useEffect(() => {
    if (state !== 'cancelled') return;
    dismiss();
    setCameBack(true);
    setNotice(t('editor.cancelled'));
  }, [state, dismiss, t]);

  const goBack = useCallback(() => {
    setCameBack(true);
    dismiss();
  }, [dismiss]);

  // A finished export leaves with Escape. One that is running only stops with its button.
  const hasEnded = run !== null && !running;
  useEffect(() => {
    if (!hasEnded) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') goBack();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [goBack, hasEnded]);

  useEffect(() => {
    if (!notice) return;
    // It waits for the keyboard to leave its button.
    const timer = setInterval(() => {
      if (!noticeRef.current?.contains(document.activeElement)) setNotice(null);
    }, 4000);
    return () => clearInterval(timer);
  }, [notice]);

  useEffect(() => () => window.clearTimeout(previewSeekRef.current.timer), []);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.volume = volume;
    video.muted = isMuted || volume <= 0;
  }, [isMuted, volume, metadata?.path]);

  const thumbnailCount = settings.timeline_thumbnail_count;
  const { thumbnailCacheKey } = session;
  useEffect(() => {
    if (!metadata || !loaded) return;
    const key = `${metadata.path}:${metadata.duration_seconds}:${thumbnailCount}`;
    if (thumbnailCacheKey === key) return;

    let cancelled = false;
    generateVideoThumbnails(metadata.path, metadata.duration_seconds, thumbnailCount).then((paths) => {
      if (cancelled) return;
      setThumbnails(paths.map((path) => convertFileSrc(path)));
      setThumbnailCacheKey(key);
    }).catch((error) => console.warn('Failed to generate timeline thumbnails', error));
    return () => {
      cancelled = true;
    };
  }, [loaded, metadata, setThumbnailCacheKey, setThumbnails, thumbnailCacheKey, thumbnailCount]);

  const seekTo = (time: number) => {
    const video = videoRef.current;
    if (!video || !Number.isFinite(time)) return;

    const nextTime = Math.min(Math.max(time, 0), metadata?.duration_seconds ?? time);
    setCurrentTime(nextTime);
    // Less than any frame lasts, so a step of one frame is never skipped.
    if (Math.abs(video.currentTime - nextTime) < 0.001) return;

    try {
      video.currentTime = nextTime;
    } catch (error) {
      console.warn('Video seek failed', error);
    }
  };

  /** While something is dragged: the picture follows, but not at every pixel. */
  const previewSeekTo = (time: number) => {
    const video = videoRef.current;
    if (!video || !Number.isFinite(time)) return;

    previewSeekRef.current.time = time;
    setCurrentTime(time);
    if (previewSeekRef.current.timer) return;

    previewSeekRef.current.timer = window.setTimeout(() => {
      previewSeekRef.current.timer = 0;
      const latest = videoRef.current;
      if (!latest) return;
      const nextTime = Math.min(Math.max(previewSeekRef.current.time, 0), metadata?.duration_seconds ?? previewSeekRef.current.time);
      if (Math.abs(latest.currentTime - nextTime) < 0.001) return;

      try {
        latest.currentTime = nextTime;
      } catch (error) {
        console.warn('Video preview seek failed', error);
      }
    }, 90);
  };

  const togglePlay = () => {
    const video = videoRef.current;
    if (!video) return;
    if (!video.paused) {
      video.pause();
      return;
    }
    if (video.currentTime < start || video.currentTime >= end) video.currentTime = start;
    video.play().catch((error) => console.warn('The preview did not play', error));
  };

  const handleVolumeChange = (next: number) => {
    const clamped = Math.min(Math.max(next, 0), 1);
    setVolume(clamped);
    setIsMuted(clamped <= 0);
    if (clamped > 0) lastVolumeRef.current = clamped;
  };

  const toggleMute = () => {
    if (isMuted || volume <= 0) {
      setVolume(Math.max(lastVolumeRef.current, 0.05));
      setIsMuted(false);
      return;
    }
    lastVolumeRef.current = volume;
    setIsMuted(true);
  };

  const handleSelectVideo = async (path: string) => {
    setNotice(null);
    if (running) {
      setNotice(t('errors.busy'));
      return;
    }
    if (!isAcceptedVideoPath(path)) {
      setNotice(unsupportedVideoMessage(t));
      return;
    }

    setIsProbing(true);
    try {
      const meta = await probeVideo(path);
      morph(() => {
        dismiss();
        setCameBack(false);
        setMetadata(meta);
        setStart(0);
        setEnd(meta.duration_seconds);
        setCurrentTime(0);
        setKeepAudio(null);
        setThumbnails([]);
        setThumbnailCacheKey(null);
        setIsPlaying(false);
        setIsProbing(false);
      });
    } catch (error) {
      setIsProbing(false);
      setNotice(errorText(t, toAppError(error)) || t('editor.failedToLoad'));
      console.warn('The video could not be read', error);
    }
  };

  // The listeners below stay for as long as the screen does, and call the latest one.
  const selectRef = useRef(handleSelectVideo);
  selectRef.current = handleSelectVideo;

  useEffect(() => {
    let gone = false;
    let unlisten: (() => void) | undefined;
    getCurrentWebview().onDragDropEvent(({ payload }) => {
      setIsDraggingFile(payload.type === 'enter' || payload.type === 'over');
      if (payload.type === 'drop' && payload.paths[0]) void selectRef.current(payload.paths[0]);
    }).then((dispose) => {
      if (gone) dispose();
      else unlisten = dispose;
    }).catch(console.error);

    return () => {
      gone = true;
      unlisten?.();
    };
  }, []);

  // A video picked on another screen. Forgotten at once, or coming back would open it again.
  const picked = (location.state as { open?: string } | null)?.open;
  useEffect(() => {
    if (!picked) return;
    navigate('/', { replace: true, state: null });
    void selectRef.current(picked);
  }, [navigate, picked]);

  // "Open in the editor", in the right-click menu.
  useEffect(() => {
    takeOpenedVideo().then((path) => {
      if (path) void selectRef.current(path);
    }).catch(console.error);
  }, []);

  const handleSize = (id: string) => {
    setPreset(id);
    // The size picked here is the one it opens with next time.
    if (settings.default_preset_id !== id) void change({ default_preset_id: id });
  };

  /**
   * A whole video that already fits goes out as it is, with nothing to ask.
   * Any other file that fits has to be encoded, which can make it bigger, so ask
   * first: it is still legitimate when trimming or changing the aspect ratio.
   */
  const handleCompress = async () => {
    if (!metadata || target === undefined) return;
    if (already) {
      void startExport(target);
      return;
    }
    if (metadata.size_bytes != null && metadata.size_bytes <= target * MIB) {
      setQuestion({ kind: 'alreadyFits', target });
      return;
    }

    // A long clip can be impossible to fit, and a tight size can cost the sound.
    // Either way, say so before spending minutes.
    try {
      const now = await estimateExport(target, end - start, keepAudio, metadata, format);
      if (!now.fits) {
        setQuestion({ kind: 'wontFit', target, smallestBytes: now.smallestBytes });
        return;
      }
      if (keepAudio && metadata.has_audio && now.audioKbps === 0) {
        setQuestion({ kind: 'audioDropped', target, audioNeedsMib: now.audioNeedsMib });
        return;
      }
    } catch (error) {
      console.error('Failed to estimate export', error);
    }
    void startExport(target);
  };

  const exportTo = (outputPath: string, size: number) => {
    if (!metadata) return;
    videoRef.current?.pause();
    begin({ inputPath: metadata.path, outputPath, target: size, startSeconds: start, endSeconds: end, format, keepAudio }, metadata.size_bytes);
  };

  const startExport = async (size: number) => {
    if (!metadata) return;
    let suggested = '';
    try {
      suggested = await suggestOutputPath(metadata.path, size);
      const outputPath = await askWhereToSave(t('editor.saveFilter'), suggested);
      if (outputPath) exportTo(outputPath, size);
    } catch (reason) {
      const error = toAppError(reason);
      console.error('The save window failed', error);
      if (error.code === 'fileWindow') setQuestion({ kind: 'noWindow', target: size, outputPath: suggested });
      else setNotice(errorText(t, error));
    }
  };

  const words = question && {
    target: `${Math.round(question.target)} MB`,
    size: formatBytes(metadata?.size_bytes ?? 0, locale),
    smallest: question.kind === 'wontFit' ? formatBytes(question.smallestBytes, locale) : '',
    audioNeeds: question.kind === 'audioDropped' ? `${Math.round(question.audioNeedsMib)} MB` : '',
    name: question.kind === 'noWindow' ? question.outputPath.split(/[\\/]/).pop() ?? '' : '',
  };

  const shape = format === 'landscape' ? 16 / 9 : format === 'vertical' ? 9 / 16 : metadata ? metadata.width / metadata.height : 16 / 9;
  const middle = metadata ? Math.floor(((start + end) / 2 / metadata.duration_seconds) * thumbnails.length) : 0;

  let screen;
  if (isProbing) {
    screen = <Opening />;
  } else if (!metadata) {
    screen = <Home presets={shown} allPresets={presets} selected={selected} onSize={handleSize} onSelect={(path) => void handleSelectVideo(path)} onProblem={(error) => setNotice(errorText(t, toAppError(error)))} />;
  } else {
    screen = (
      <>
        <Stage
          ref={videoRef}
          src={videoSrc}
          shape={shape || 16 / 9}
          dimmed={run !== null}
          time={currentTime}
          duration={metadata.duration_seconds}
          hasAudio={metadata.has_audio}
          volume={volume}
          isMuted={isMuted}
          onVolumeChange={handleVolumeChange}
          onToggleMute={toggleMute}
          onTogglePlay={togglePlay}
          onTimeUpdate={(time) => {
            const video = videoRef.current;
            if (!video || video.paused) return;
            setCurrentTime(time);
            if (time >= end) {
              video.pause();
              seekTo(start);
            }
          }}
          onLoadedMetadata={(duration) => {
            if (videoRef.current && currentTime > 0 && currentTime < duration) videoRef.current.currentTime = currentTime;
          }}
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
        />
        {run === null || state === 'cancelled' ? (
          <EditDock
            metadata={metadata}
            presets={shown}
            selected={selected}
            plan={plan}
            already={already}
            format={format}
            keepAudio={keepAudio}
            lastOutput={lastOutput}
            focusButton={cameBack || state === 'cancelled'}
            onSize={handleSize}
            onFormat={setFormat}
            onKeepAudio={setKeepAudio}
            onCompress={() => void handleCompress()}
          >
            <Track
              name={metadata.file_name}
              duration={metadata.duration_seconds}
              fps={metadata.fps}
              start={start}
              end={end}
              currentTime={currentTime}
              isPlaying={isPlaying}
              thumbnails={thumbnails}
              sharp={already || sharpSeconds === null ? null : { until: start + sharpSeconds, height: fullHeight }}
              getTime={() => videoRef.current?.currentTime ?? currentTime}
              onRangeChange={(nextStart, nextEnd) => {
                setStart(nextStart);
                setEnd(nextEnd);
              }}
              onSeek={seekTo}
              onPreviewSeek={previewSeekTo}
              onPlayPause={togglePlay}
            />
          </EditDock>
        ) : running ? (
          <WorkingDock run={run} onCancel={cancel} />
        ) : run.progress.result ? (
          <ReadyDock
            run={run}
            result={run.progress.result}
            picture={thumbnails[middle]}
            onBack={goBack}
            onAnother={() => morph(() => {
              dismiss();
              setCameBack(false);
              setMetadata(null);
            })}
          />
        ) : (
          <FailedDock run={run} onBack={goBack} onRetry={() => begin(run.request, run.inputBytes)} />
        )}
      </>
    );
  }

  return (
    <div className={`workspace ${metadata || isProbing ? '' : 'empty'}`}>
      {screen}

      {isDraggingFile && <div className="landing"><b>{t(metadata ? 'home.dropReplace' : 'home.drop')}</b></div>}

      {notice && (
        <div ref={noticeRef} role="alert" className="notice">
          <TriangleAlert size={20} />
          <p>{notice}</p>
          <button type="button" onClick={() => { focusScreen(); setNotice(null); }} aria-label={t('common.dismiss')}><X size={18} /></button>
        </div>
      )}

      <Modal open={question !== null} label={question && words ? t(`${question.kind}.title`, words) : ''} describedBy="question-why" onClose={() => setQuestion(null)}>
        {question && words && (
          <>
            <h2>{t(`${question.kind}.title`, words)}</h2>
            <div id="question-why">
              <p>{t(`${question.kind}.body`, words)}</p>
              <p>{t(`${question.kind}.hint`, words)}</p>
            </div>
            <div className="row">
              <button type="button" className="second" onClick={() => setQuestion(null)}>{t('common.cancel')}</button>
              <button
                type="button"
                className="main"
                onClick={() => {
                  setQuestion(null);
                  if (question.kind === 'noWindow') exportTo(question.outputPath, question.target);
                  else void startExport(question.target);
                }}
              >
                {t(question.kind === 'noWindow' ? 'exportPrompt.saveThere' : 'exportPrompt.exportAnyway')}
              </button>
            </div>
          </>
        )}
      </Modal>
    </div>
  );
}
