// The small window of the right-click menu, in the corner of the screen. The
// scene is a drawing; the words, the buttons and the handle of the ready video
// are real elements, so it can be dragged and read aloud.
import { useEffect, useMemo, useRef, useState } from 'react';
import { FolderOpen, RotateCcw, X } from 'lucide-react';
import { media, megabytes } from '../studio';
import { ride } from './ride';
import { push } from './push';
import { drawCard, type Look } from './card';
import { HEIGHT, LAND, WIDTH, eaten, ease, mix, type Moment, type Phase, type Spot } from './stage';
import './small.css';

const FILES = [
  { name: 'fugindo dos zumbis.mp4', thumb: 'zombie.jpg', from: 409, to: 19.4 },
  { name: 'capivara no skate.mp4', thumb: 'capybara.jpg', from: 212, to: 19.6 },
  { name: 'noite na rua.mp4', thumb: 'night.jpg', from: 388, to: 19.3 },
];
type Place = Look['place'];
const FLIGHT = 0.68;

/** The made-up job: it runs, ends and begins again. */
function moment(query: URLSearchParams, t: number): Moment {
  const wanted = query.get('s') ?? 'done';
  const count = query.has('many') ? FILES.length : 1;
  const base = { t, count, index: 0, progress: 0, since: t };
  const at = query.has('p') ? Number(query.get('p')) / 100 : undefined;
  if (at !== undefined) return { ...base, phase: 'work', progress: at, index: Number(query.get('i') ?? 0) };
  const each = Number(query.get('work') ?? (count > 1 ? 3.4 : 8));
  const stay = Number(query.get('stay') ?? 5.5);
  if (wanted === 'fits') return { ...base, phase: 'fits', since: Math.max(0, (t % (stay + 2)) - 0.5), progress: 1 };
  const job = wanted === 'error' ? each * 0.45 : each * count;
  const now = t % (job + stay);
  if (now >= job) return { ...base, phase: wanted as Phase, index: count - 1, progress: wanted === 'error' ? 0.45 : 1, since: now - job };
  return { ...base, phase: 'work', index: Math.min(count - 1, Math.floor(now / each)), progress: (now % each) / each };
}

export function Small() {
  const query = useMemo(() => new URLSearchParams(location.search), []);
  const files = query.has('many') ? FILES : FILES.slice(0, 1);
  const fits = query.get('s') === 'fits';
  const own = fits ? { ...FILES[1], from: 14.1, to: 14.1 } : null;
  const list = own ? [own] : files;
  const canvas = useRef<HTMLCanvasElement>(null);
  const held = useRef(false);
  const size = useRef<HTMLElement>(null);
  const [now, setNow] = useState<Moment>(() => moment(query, 0));

  useEffect(() => {
    const brush = canvas.current!.getContext('2d')!;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const sizes = { from: list[0].from, to: list[0].to };
    const scene = query.get('v') === 'b' ? push(() => sizes) : ride();
    const flights = list.map(() => ({ place: '' as Place | '', spot: null as Spot | null, from: null as Spot | null, at: 0 }));
    const pictures = list.map((item) => Object.assign(new Image(), { src: media(item.thumb) }));
    let request = 0;
    let first = 0;
    let last = 0;
    let told = '';

    const frame = (time: number) => {
      request = requestAnimationFrame(frame);
      first ||= time;
      // Thirty pictures a second are enough, and leave the machine to the export.
      if (last && time - last < 30) return;
      const t = (time - first) / 1000 + Number(query.get('t') ?? 0);
      const step = Math.min(0.05, last ? (time - last) / 1000 : 0.033);
      last = time;
      const here = moment(query, t);
      Object.assign(sizes, { from: list[here.index].from, to: list[here.index].to });
      scene.step(still ? 0 : step, here);
      brush.setTransform(canvas.current!.width / WIDTH, 0, 0, canvas.current!.height / HEIGHT, 0, 0);
      brush.clearRect(0, 0, WIDTH, HEIGHT);
      scene.paint(brush, here);

      const drawn = list.map((_, i) => {
        const over = here.phase === 'done' || here.phase === 'fits';
        const place: Place = over && here.since > 0.14 ? 'prize' : i === here.index ? (here.phase === 'error' ? 'fallen' : 'carried') : 'parked';
        const goal = place === 'prize' ? scene.prize(i, here) : place === 'fallen' ? scene.fallen(here) : place === 'carried' ? scene.carried(here) : scene.parked(i, here);
        const flight = flights[i];
        if (flight.place !== place) { flight.from = flight.place && flight.place !== 'prize' ? flight.spot : null; flight.place = place; flight.at = t; }
        const part = flight.from ? Math.min(1, (t - flight.at) / FLIGHT) : 1;
        const go = ease(part);
        const from = flight.from ?? goal;
        // Up in an arc, leaning on the way, and a small squash when it lands.
        flight.spot = {
          x: mix(from.x, goal.x, go), y: mix(from.y, goal.y, go) - Math.sin(part * Math.PI) * (place === 'fallen' ? 12 : 22),
          w: mix(from.w, goal.w, go), rot: mix(from.rot, goal.rot, go) - Math.sin(part * Math.PI) * (place === 'prize' ? 24 : 10),
          stretch: mix(from.stretch ?? 1, goal.stretch ?? 1, go), front: part < 1 ? 20 : goal.front,
        };
        const landed = flight.from && place === 'prize' ? Math.max(0, t - flight.at - FLIGHT) : 9;
        const look: Look = { place, ready: i < here.index || over, squash: 1 + Math.sin(Math.min(1, landed / 0.32) * Math.PI) * 0.1, held: held.current && place === 'prize' };
        return { i, spot: flight.spot, look };
      });
      for (const { i, spot, look } of drawn.sort((one, other) => (one.spot.front ?? 1) - (other.spot.front ?? 1))) drawCard(brush, pictures[i], spot, look);
      if (size.current && here.phase === 'work') { const { from, to } = list[here.index]; size.current.textContent = `${Math.round(mix(from, to, eaten(here.progress)))} MB`; }
      const key = `${here.phase}${here.index}${Math.floor(here.progress * 100)}${here.since > LAND}`;
      if (key !== told) { told = key; setNow(here); }
      if (still) cancelAnimationFrame(request);
    };
    request = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(request);
  }, [query]); // eslint-disable-line react-hooks/exhaustive-deps

  const file = list[now.index];
  const over = now.phase !== 'work';
  const said = now.phase === 'error' ? now.since > 0.35 : now.since > LAND;
  const left = Math.max(1, Math.round((1 - now.progress) * 42));
  return (
    <div className={`corner ${now.phase} ${over && said ? 'said' : ''} v-${query.get('v') ?? 'a'}`}>
      <canvas ref={canvas} width={WIDTH * 2} height={HEIGHT * 2} aria-hidden />
      {over && said && now.phase !== 'error' && <button className="grab" draggable aria-label={`Arraste para a conversa: ${list.map((item) => item.name).join(', ')}`} title="Arraste para a conversa" onPointerEnter={() => { held.current = true; }} onPointerLeave={() => { held.current = false; }} />}
      {!over && (
        <section aria-live="off">
          <h1 ref={size as React.RefObject<HTMLHeadingElement>}>{Math.round(mix(file.from, file.to, eaten(now.progress)))} MB</h1>
          <p>{list.length > 1 ? `Vídeo ${now.index + 1} de ${list.length}` : `${Math.round(now.progress * 100)}%, faltam uns ${left} s`}</p>
        </section>
      )}
      {over && said && now.phase !== 'error' && (
        <section role="status">
          <h1>{now.phase === 'fits' ? 'Já cabia!' : list.length > 1 ? `${list.length} prontos` : megabytes(file.to)}</h1>
          <p>{now.phase === 'fits' ? `Saiu igual: ${megabytes(file.to)}.` : list.length > 1 ? 'Abaixo de 20 MB.' : 'Pronto e copiado.'}</p>
          <p className="paste">{'Cole com '}<kbd>Ctrl</kbd><kbd>V</kbd>{' ou arraste.'}</p>
        </section>
      )}
      {now.phase === 'error' && said && (
        <section role="alert">
          <h1>Não deu</h1>
          <p>O disco está cheio. Libere espaço e tente de novo.</p>
        </section>
      )}
      <nav>
        {over && said && now.phase !== 'error' && <button aria-label="Mostrar na pasta" title="Mostrar na pasta"><FolderOpen size={20} /></button>}
        {over && said && now.phase === 'error' && <button aria-label="Tentar de novo" title="Tentar de novo"><RotateCcw size={20} /></button>}
        <button aria-label={over ? 'Fechar' : 'Cancelar'} title={over ? 'Fechar' : 'Cancelar'}><X size={21} /></button>
      </nav>
    </div>
  );
}
