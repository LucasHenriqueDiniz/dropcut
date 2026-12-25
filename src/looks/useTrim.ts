// Moves the two ends and the needle of a timeline, with the mouse or with keys.
import { useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { frameLength, timeAfterKey } from '../lib/timelineKeys';
import { VIDEO, clock, usePlay, useStudio } from './studio';

type Handle = 'start' | 'end' | 'needle' | 'range';
const GAP = 0.5;
const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

export function useTrim() {
  const { start, setStart, end, setEnd, time, seek } = useStudio();
  const play = usePlay();
  const track = useRef<HTMLDivElement>(null);
  const held = useRef<{ handle: Handle; offset: number } | null>(null);
  const total = VIDEO.seconds;

  const at = (event: PointerEvent) => {
    const box = track.current!.getBoundingClientRect();
    return clamp(((event.clientX - box.left) / box.width) * total, 0, total);
  };
  const place = (handle: Handle, value: number) => {
    if (handle === 'start') { const next = clamp(value, 0, end - GAP); setStart(next); seek(next); }
    if (handle === 'end') { const next = clamp(value, start + GAP, total); setEnd(next); seek(next); }
    if (handle === 'needle') seek(clamp(value, 0, total));
    if (handle === 'range') { const next = clamp(value, 0, total - (end - start)); setStart(next); setEnd(next + end - start); seek(next); }
  };
  const grab = (handle: Handle) => (event: PointerEvent<HTMLElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (handle !== 'range') (event.currentTarget as HTMLElement).focus({ preventScroll: true });
    track.current!.setPointerCapture(event.pointerId);
    held.current = { handle, offset: handle === 'range' ? at(event) - start : 0 };
    if (handle === 'needle') place('needle', at(event));
  };
  const keys = (handle: 'start' | 'end' | 'needle') => (event: KeyboardEvent) => {
    if (event.key === ' ') { event.preventDefault(); play(); return; }
    const limits = { start: { value: start, min: 0, max: end - GAP }, end: { value: end, min: start + GAP, max: total }, needle: { value: time, min: 0, max: total } }[handle];
    const next = timeAfterKey(event.key, event.shiftKey, { ...limits, frame: frameLength(VIDEO.source.fps) });
    if (next === null) return;
    event.preventDefault();
    place(handle, next);
  };
  const slider = (handle: 'start' | 'end' | 'needle', label: string, value: number) => ({
    role: 'slider', tabIndex: 0, 'aria-label': label, 'aria-valuemin': 0, 'aria-valuemax': total,
    'aria-valuenow': Number(value.toFixed(2)), 'aria-valuetext': clock(value, true), onPointerDown: grab(handle), onKeyDown: keys(handle),
  });
  const percent = (value: number) => `${(value / total) * 100}%`;

  return {
    percent, total,
    track: {
      ref: track, onPointerDown: grab('needle'),
      onPointerMove: (event: PointerEvent) => { if (held.current) place(held.current.handle, at(event) - held.current.offset); },
      onPointerUp: () => { held.current = null; }, onPointerCancel: () => { held.current = null; },
    },
    range: { onPointerDown: grab('range') },
    startHandle: slider('start', 'Início do trecho', start),
    endHandle: slider('end', 'Fim do trecho', end),
    needle: slider('needle', 'Posição no vídeo', time),
  };
}
