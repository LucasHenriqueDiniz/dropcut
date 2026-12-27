import { forwardRef, useState, type CSSProperties } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { formatSeconds } from '../../lib/format';
import { useTranslation } from '../../lib/locale';

type Props = {
  src?: string;
  /** Width over height of the exported picture. A video of another shape gets black bars, as in the file. */
  shape: number;
  dimmed: boolean;
  time: number;
  duration: number;
  hasAudio: boolean;
  volume: number;
  isMuted: boolean;
  onVolumeChange: (value: number) => void;
  onToggleMute: () => void;
  onTimeUpdate: (time: number) => void;
  onLoadedMetadata: (duration: number) => void;
  onPlay: () => void;
  onPause: () => void;
  onTogglePlay: () => void;
};

/** The video, as big as the window allows. */
export const Stage = forwardRef<HTMLVideoElement, Props>(function Stage(props, ref) {
  const { src, shape, dimmed, time, duration, hasAudio, volume, isMuted } = props;
  const [error, setError] = useState<number | null>(null);
  const t = useTranslation();
  const percent = isMuted ? 0 : Math.round(volume * 100);

  return (
    <main className={`stage ${dimmed ? 'dimmed' : ''}`} style={{ '--shape': shape } as CSSProperties}>
      <div className="picture">
        {/* Every control of it is a button of ours. Windows tells screen readers that it cannot be played. */}
        <video
          ref={ref}
          aria-hidden
          src={src}
          onClick={dimmed ? undefined : props.onTogglePlay}
          onTimeUpdate={(event) => props.onTimeUpdate(event.currentTarget.currentTime)}
          onLoadedMetadata={(event) => {
            setError(null);
            props.onLoadedMetadata(event.currentTarget.duration);
          }}
          onPlay={props.onPlay}
          onPause={props.onPause}
          onError={(event) => {
            const problem = event.currentTarget.error;
            const message = problem?.message ?? '';
            // A jump while the last one is still loading. The next one works.
            if (/PIPELINE_ERROR_READ|demuxer seek failed|FFmpegDemuxer/.test(message)) {
              console.warn('Ignoring a preview seek error', message);
              return;
            }
            console.error('The preview cannot play this video:', message);
            setError(problem?.code ?? 0);
          }}
        />
        {error !== null && <p role="status" className="broken">{t('preview.failed', { code: error })}</p>}
      </div>
      {!dimmed && <p className="clock"><b>{formatSeconds(time)}</b> / {formatSeconds(duration)}</p>}
      {!dimmed && hasAudio && (
        <div className="volume">
          <button type="button" onClick={props.onToggleMute} aria-label={percent === 0 ? t('timeline.unmute') : t('timeline.mute')}>
            {percent === 0 ? <VolumeX size={20} /> : <Volume2 size={20} />}
          </button>
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={percent}
            aria-label={t('timeline.volumeAria')}
            style={{ '--at': `${percent}%` } as CSSProperties}
            onChange={(event) => props.onVolumeChange(Number(event.currentTarget.value) / 100)}
          />
        </div>
      )}
    </main>
  );
});
