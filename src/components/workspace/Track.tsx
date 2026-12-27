import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { focusScreen } from '../../lib/focus';
import { formatLength, formatPreciseSeconds, formatSeconds } from '../../lib/format';
import { useTranslation } from '../../lib/locale';
import { frameLength, rangeAfterKey, timeAfterKey } from '../../lib/timelineKeys';
import { Pause, Play, SkipBack, SkipForward } from 'lucide-react';

type Handle = 'start' | 'end' | 'playhead' | 'range';

type Props = {
  /** The name of the open video. */
  name: string;
  duration: number;
  fps: number;
  start: number;
  end: number;
  currentTime: number;
  isPlaying: boolean;
  thumbnails: string[];
  /** Where the clip may end and still come out at its best, and how tall that is. */
  sharp: { until: number; height: number } | null;
  /** The time of the picture right now. `currentTime` only follows it a few times a second. */
  getTime: () => number;
  onRangeChange: (start: number, end: number) => void;
  onSeek: (value: number) => void;
  onPreviewSeek: (value: number) => void;
  onPlayPause: () => void;
};

/** Seconds that the two round buttons jump. */
const JUMP = 5;
const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

export function Track({ name, duration, fps, start, end, currentTime, isPlaying, thumbnails, sharp, getTime, onRangeChange, onSeek, onPreviewSeek, onPlayPause }: Props) {
  const t = useTranslation();
  const trackRef = useRef<HTMLDivElement>(null);
  const playheadRef = useRef<HTMLDivElement>(null);
  const rangeOffsetRef = useRef(0);
  const scrubTimeRef = useRef<number | null>(null);
  const [dragTarget, setDragTarget] = useState<Handle | null>(null);
  const [scrubTime, setScrubTime] = useState<number | null>(null);
  const [said, setSaid] = useState('');
  const safeDuration = duration || 1;
  const minGap = Math.min(0.5, safeDuration);
  const rangeLength = Math.max(end - start, minGap);
  /** Nothing cut yet, so there is no piece to move along the video. */
  const isWhole = start <= 0 && end >= safeDuration;
  const startPct = (start / safeDuration) * 100;
  const endPct = (end / safeDuration) * 100;
  const displayTime = scrubTime ?? currentTime;
  const currentPct = clamp((displayTime / safeDuration) * 100, 0, 100);
  // A screen reader says every new value of the handle it is on, over the sound of
  // the video. While it plays the value waits, and is said where it stops.
  const heardTimeRef = useRef(displayTime);
  if (!isPlaying || scrubTime !== null) heardTimeRef.current = displayTime;
  const markers = Array.from({ length: 7 }, (_, index) => (safeDuration / 6) * index);

  // A video has just opened, or another screen was left: the keyboard goes on from here.
  useEffect(focusScreen, []);

  const getTimeFromPointer = (event: PointerEvent<HTMLDivElement>) => {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect) return 0;
    return clamp(((event.clientX - rect.left) / rect.width) * safeDuration, 0, safeDuration);
  };

  const updateDrag = (event: PointerEvent<HTMLDivElement>) => {
    if (!dragTarget) return;
    const time = getTimeFromPointer(event);

    if (dragTarget === 'start') {
      scrubTimeRef.current = time;
      setScrubTime(time);
      onPreviewSeek(time);
      onRangeChange(clamp(time, 0, Math.max(end - minGap, 0)), end);
      return;
    }

    if (dragTarget === 'end') {
      scrubTimeRef.current = time;
      setScrubTime(time);
      onPreviewSeek(time);
      onRangeChange(start, clamp(time, Math.min(start + minGap, safeDuration), safeDuration));
      return;
    }

    if (dragTarget === 'range') {
      const nextStart = clamp(time - rangeOffsetRef.current, 0, Math.max(safeDuration - rangeLength, 0));
      scrubTimeRef.current = clamp(nextStart + rangeOffsetRef.current, 0, safeDuration);
      setScrubTime(scrubTimeRef.current);
      onPreviewSeek(scrubTimeRef.current);
      onRangeChange(nextStart, nextStart + rangeLength);
      return;
    }

    scrubTimeRef.current = time;
    setScrubTime(time);
    onPreviewSeek(time);
  };

  const beginDrag = (event: PointerEvent<HTMLDivElement>, target: Handle) => {
    event.preventDefault();
    event.stopPropagation();
    // The arrows go on from what the mouse has just moved.
    const handle = target === 'start' || target === 'end' ? event.currentTarget : playheadRef.current;
    handle?.focus({ preventScroll: true });
    trackRef.current?.setPointerCapture(event.pointerId);
    setDragTarget(target);
    const time = getTimeFromPointer(event);

    if (target === 'range') {
      rangeOffsetRef.current = clamp(time - start, 0, rangeLength);
      scrubTimeRef.current = time;
      setScrubTime(time);
      onPreviewSeek(time);
      return;
    }

    if (target === 'playhead') {
      scrubTimeRef.current = time;
      setScrubTime(time);
      onPreviewSeek(time);
    }
  };

  const endDrag = (event: PointerEvent<HTMLDivElement>) => {
    if (trackRef.current?.hasPointerCapture(event.pointerId)) {
      trackRef.current.releasePointerCapture(event.pointerId);
    }
    if (dragTarget === 'playhead' && scrubTimeRef.current !== null) {
      onSeek(scrubTimeRef.current);
    }
    scrubTimeRef.current = null;
    setScrubTime(null);
    setDragTarget(null);
  };

  /** A key moves a handle the way the mouse does: the picture follows it. */
  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>, handle: Handle) => {
    if (event.ctrlKey || event.altKey || event.metaKey) return;

    const limits = {
      start: { value: start, min: 0, max: Math.max(end - minGap, 0) },
      end: { value: end, min: Math.min(start + minGap, safeDuration), max: safeDuration },
      playhead: { value: scrubTimeRef.current ?? currentTime, min: 0, max: safeDuration },
      range: { value: start, min: 0, max: Math.max(safeDuration - rangeLength, 0) },
    }[handle];
    const time = timeAfterKey(event.key, event.shiftKey, { ...limits, frame: frameLength(fps) });
    if (time === null) return;

    event.preventDefault();
    scrubTimeRef.current = time;
    setScrubTime(time);
    onPreviewSeek(time);
    if (handle === 'start') onRangeChange(time, end);
    if (handle === 'end') onRangeChange(start, time);
    if (handle === 'range') onRangeChange(time, time + rangeLength);
  };

  /** The keys that work anywhere in the timeline, the round buttons included. */
  const handleShortcut = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.ctrlKey || event.altKey || event.metaKey) return;

    if (event.key === ' ' && !(event.target instanceof HTMLButtonElement)) {
      event.preventDefault();
      if (!event.repeat) onPlayPause();
      return;
    }

    const time = scrubTimeRef.current ?? (isPlaying ? getTime() : currentTime);
    const range = rangeAfterKey(event.key, { time, start, end, duration: safeDuration, minGap });
    if (!range) return;
    event.preventDefault();
    onRangeChange(range.start, range.end);
    setSaid(event.key.toLowerCase() === 'i' ? `${t('timeline.startAria')}: ${formatPreciseSeconds(range.start)}` : `${t('timeline.endAria')}: ${formatPreciseSeconds(range.end)}`);
  };

  /** The preview skips pictures while a key is held down, so the last one is asked for here. */
  const endKey = () => {
    if (dragTarget || scrubTimeRef.current === null) return;
    onSeek(scrubTimeRef.current);
    scrubTimeRef.current = null;
    setScrubTime(null);
  };

  const times = t('timeline.range', { start: formatPreciseSeconds(start), end: formatPreciseSeconds(end) });

  const sliderProps = (handle: Handle, label: string, value: number, text = formatPreciseSeconds(value)) => ({
    role: 'slider',
    tabIndex: 0,
    'aria-label': label,
    'aria-valuemin': 0,
    'aria-valuemax': Number(safeDuration.toFixed(2)),
    'aria-valuenow': Number(value.toFixed(2)),
    'aria-valuetext': text,
    onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => handleKeyDown(event, handle),
    onKeyUp: endKey,
    onBlur: endKey,
  });

  return (
    <div className="timeline" role="group" aria-label={t('timeline.openAria', { name })} tabIndex={-1} data-screen-start onKeyDown={handleShortcut}>
      <div className="keys">
        <button type="button" className="jump" aria-label={t('timeline.back')} title={t('timeline.back')} onClick={() => onSeek(Math.max(currentTime - JUMP, 0))}><SkipBack size={20} /></button>
        <button type="button" className="play" aria-label={isPlaying ? t('timeline.pause') : t('timeline.play')} onClick={onPlayPause}>{isPlaying ? <Pause size={27} /> : <Play size={27} />}</button>
        <button type="button" className="jump" aria-label={t('timeline.forward')} title={t('timeline.forward')} onClick={() => onSeek(Math.min(currentTime + JUMP, safeDuration))}><SkipForward size={20} /></button>
      </div>

      <div
        ref={trackRef}
        role="group"
        aria-label={t('timeline.timelineAria')}
        title={t('timeline.dragHint')}
        className="track"
        onPointerDown={(event) => beginDrag(event, 'playhead')}
        onPointerMove={updateDrag}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        <div className={`shots ${thumbnails.length ? '' : 'waiting'}`} aria-hidden>
          {(thumbnails.length ? thumbnails : Array.from({ length: 12 }, () => '')).map((thumbnail, index) => (
            <i key={index} style={thumbnail ? { backgroundImage: `url("${thumbnail}")` } : undefined} />
          ))}
        </div>
        <div className="off" style={{ left: 0, width: `${startPct}%` }} />
        <div className="off end" style={{ left: `${endPct}%`, right: 0 }} />
        {sharp && sharp.until < safeDuration && (
          <div className="flag" style={{ left: `${(sharp.until / safeDuration) * 100}%` }}><span>{t('timeline.sharpUntil', { height: sharp.height })}</span></div>
        )}
        <div
          className={`range ${isWhole ? 'whole' : ''}`}
          style={{ left: `${startPct}%`, right: `${100 - endPct}%` }}
          {...(isWhole ? {} : sliderProps('range', t('timeline.pieceAria'), start, times))}
          onPointerDown={(event) => beginDrag(event, isWhole ? 'playhead' : 'range')}
        />
        <div className="grip" style={{ left: `${startPct}%` }} {...sliderProps('start', t('timeline.startAria'), start)} onPointerDown={(event) => beginDrag(event, 'start')} />
        <div ref={playheadRef} className="needle" style={{ left: `${currentPct}%` }} {...sliderProps('playhead', t('timeline.positionAria'), heardTimeRef.current)} aria-keyshortcuts="Space I O" />
        <div className="grip end" style={{ left: `${endPct}%` }} {...sliderProps('end', t('timeline.endAria'), end)} onPointerDown={(event) => beginDrag(event, 'end')} />
        <div className="marks" aria-hidden>
          {markers.map((marker) => <span key={marker} style={{ left: `${(marker / safeDuration) * 100}%` }}>{formatSeconds(marker)}</span>)}
        </div>
      </div>

      <p className="times">
        <b>{formatLength(end - start)}</b>
        <span>{times}</span>
      </p>
      <p role="status" className="sr">{said}</p>
    </div>
  );
}
