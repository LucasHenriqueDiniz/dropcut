// What both directions share: one made-up video, the sizes and a make-believe
// export. The numbers come from the same planner the app uses.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type PropsWithChildren, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import { plan, type Plan, type Source } from './planner';

export type Screen = 'home' | 'edit' | 'work' | 'done' | 'sizes' | 'settings';
export type Format = 'original' | 'wide' | 'tall';
export interface Size { mib: number; who: string; menu: boolean }
export interface Recent { name: string; thumb: string; from: number; to: number; when: string }

export const VIDEO = { name: 'fugindo dos zumbis.mp4', thumb: 'zombie.jpg', seconds: 108, mb: 409, source: { height: 1080, fps: 30, aspect: 16 / 9 } satisfies Source };
export const FRAMES = 16;
export const media = (name: string) => `./look/${name}`;

const RECENTS: Recent[] = [
  { name: 'capivara no skate', thumb: 'capybara.jpg', from: 212, to: 19.6, when: 'hoje' },
  { name: 'aniversário da vó', thumb: 'cake.svg', from: 96, to: 19.4, when: 'ontem' },
  { name: 'gato caindo', thumb: 'cat.svg', from: 34, to: 9.7, when: 'segunda' },
  { name: 'noite na rua', thumb: 'night.jpg', from: 388, to: 19.3, when: 'domingo' },
  { name: 'escada de incêndio', thumb: 'stairs.jpg', from: 51, to: 9.6, when: '18 dez' },
];

/** Who can receive a file of this size, in the words of the app. */
export const whoTakes = (mib: number) => (mib <= 20 ? 'Entra em qualquer Discord' : mib <= 50 ? 'Pede Nitro Basic' : mib <= 1024 ? 'Pede Nitro' : 'Não entra no Discord');

const WORDS = ['Igual ao original, para quem olha.', 'Muito bom na tela do celular.', 'Dá para ver tudo, com menos detalhe.', 'Só para mostrar o que aconteceu.'];
const LEVELS = [1080, 720, 432, 0];
export const levelOf = ({ height }: Plan) => LEVELS.findIndex((least) => height >= least);
export const wordsFor = (result: Plan) => (result.fits ? WORDS[levelOf(result)] : 'Não cabe. Corte mais ou escolha um tamanho maior.');

/** The longest cut that still comes out with this height. */
export function longest(mib: number, height: number) {
  let [low, high] = [1, 3 * 3600];
  while (high - low > 1) {
    const middle = Math.floor((low + high) / 2);
    const result = plan(mib, middle, VIDEO.source);
    if (result.fits && result.height >= height) low = middle; else high = middle;
  }
  return low;
}

export const clock = (seconds: number, tenths = false) => {
  const whole = Math.floor(seconds + (tenths ? 0 : 0.5));
  const text = `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
  return tenths ? `${text},${Math.floor((seconds % 1) * 10)}` : text;
};
/** How people say it: "45 s", "1 min 20 s". */
export const spoken = (seconds: number) => {
  const total = Math.round(seconds);
  if (total < 60) return `${total} s`;
  const rest = total % 60;
  return rest && total < 600 ? `${Math.floor(total / 60)} min ${rest} s` : `${Math.round(total / 60)} min`;
};
export const megabytes = (value: number) => `${value.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB`;

/** Changes the screen with a morph between the two pictures, when the browser can. */
export function morph(change: () => void) {
  const page = document as Document & { startViewTransition?: (update: () => void) => unknown };
  if (!page.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return change();
  page.startViewTransition(() => flushSync(change));
}

const WORK_SECONDS = Number(new URLSearchParams(location.search).get('work') ?? 9);
const MIB = 1.048576;

function useStudioState() {
  const query = useMemo(() => new URLSearchParams(location.search), []);
  const still = query.has('p');
  const [screen, setScreen] = useState<Screen>((query.get('s') as Screen) ?? 'home');
  const [start, setStart] = useState(Number(query.get('a') ?? 0));
  const [end, setEnd] = useState(Number(query.get('b') ?? VIDEO.seconds));
  const [time, setTime] = useState(Number(query.get('t') ?? 0));
  const [playing, setPlaying] = useState(false);
  const [sound, setSound] = useState(true);
  const [format, setFormat] = useState<Format>('original');
  const [sizes, setSizes] = useState<Size[]>([
    { mib: 20, who: 'Discord grátis', menu: true }, { mib: 10, who: 'Bem leve', menu: true },
    { mib: 50, who: 'Nitro Basic', menu: true }, { mib: 500, who: 'Nitro', menu: false },
  ]);
  const [size, setSize] = useState(Number(query.get('mb') ?? 20));
  const [progress, setProgress] = useState(Number(query.get('p') ?? 0));
  const [recents, setRecents] = useState(RECENTS);
  const [settings, setSettings] = useState({ menu: true, copy: true, folder: false, updates: true, name: '{tamanho}mb_{nome}' });
  const video = useRef<HTMLVideoElement>(null);

  const result = useMemo(() => {
    const answer = plan(size, end - start, VIDEO.source);
    return sound ? answer : { ...answer, audioKbps: 0 };
  }, [size, start, end, sound]);
  // Already small enough and nothing to change: the file goes as it is, with no loss.
  const already = VIDEO.mb <= size * MIB && end - start >= VIDEO.seconds - 0.05 && format === 'original' && sound;
  const output = already ? VIDEO.mb : Math.round(size * 0.972 * 10) / 10;

  const go = useCallback((next: Screen) => morph(() => setScreen(next)), []);
  const seek = useCallback((next: number) => {
    setTime(next);
    if (video.current && Math.abs(video.current.currentTime - next) > 0.02) video.current.currentTime = next;
  }, []);
  const open = useCallback(() => { setStart(0); setEnd(VIDEO.seconds); setTime(0); go('edit'); }, [go]);
  const keep = useCallback(() => setRecents((list) => [{ name: VIDEO.name.replace('.mp4', ''), thumb: VIDEO.thumb, from: VIDEO.mb, to: output, when: 'agora' }, ...list]), [output]);
  const work = useCallback(() => {
    video.current?.pause();
    setProgress(0);
    if (already) keep();
    go(already ? 'done' : 'work');
  }, [go, already, keep]);

  useEffect(() => {
    if (screen !== 'work' || still) return;
    let request = 0;
    const begin = performance.now() + 500;
    const tick = (now: number) => {
      const part = Math.max(0, now - begin) / 1000 / WORK_SECONDS;
      setProgress(Math.min(100, part * 100));
      if (part < 1.06) { request = requestAnimationFrame(tick); return; }
      keep();
      go('done');
    };
    request = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(request);
  }, [screen, still, go, keep]);

  return {
    screen, go, start, setStart, end, setEnd, time, setTime, seek, playing, setPlaying, sound, setSound, format, setFormat,
    sizes, setSizes, size, setSize, result, already, output, progress, left: Math.max(1, Math.round((1 - progress / 100) * 42)),
    recents, settings, setSettings, video: video as RefObject<HTMLVideoElement | null>, open, work,
  };
}

type Studio = ReturnType<typeof useStudioState>;
const Context = createContext<Studio | null>(null);
export function StudioProvider({ children }: PropsWithChildren) {
  return <Context.Provider value={useStudioState()}>{children}</Context.Provider>;
}
export const useStudio = () => useContext(Context)!;

let read: Promise<Blob> | undefined;
const clip = () => (read ??= fetch(media('clip.mp4')).then((answer) => answer.blob()));

/** The picture of the video. It plays only the chosen part. */
export function Player({ className }: { className?: string }) {
  const { video, start, end, time, setTime, setPlaying } = useStudio();
  const [source, setSource] = useState<string>();
  // Read whole first: the plain server of the comparison cannot jump inside a file.
  useEffect(() => {
    let mine: string | undefined;
    let gone = false;
    clip().then((blob) => { if (!gone) setSource(mine = URL.createObjectURL(blob)); }).catch(() => setSource(media('clip.mp4')));
    return () => { gone = true; if (mine) URL.revokeObjectURL(mine); };
  }, []);
  return (
    <video
      ref={video} className={className} src={source} poster={media(VIDEO.thumb)} onError={() => setSource(media('clip.mp4'))} muted playsInline preload="auto"
      onLoadedData={(event) => { event.currentTarget.currentTime = time || start; }}
      onTimeUpdate={(event) => {
        const at = event.currentTarget;
        if (!at.paused && at.currentTime >= end) at.currentTime = start;
        if (!at.paused) setTime(at.currentTime);
      }}
      onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
    />
  );
}
export function usePlay() {
  const { video, start, end } = useStudio();
  return () => {
    const at = video.current;
    if (!at) return;
    if (!at.paused) return at.pause();
    if (at.currentTime < start || at.currentTime >= end - 0.05) at.currentTime = start;
    void at.play();
  };
}
