// The small window of the right-click menu: the same press, seen from close.
import { useEffect, useState, type CSSProperties } from 'react';
import { FolderOpen, X } from 'lucide-react';
import { VIDEO, media, megabytes } from '../studio';
import { Film, Hall, Keys } from './parts';
import './one.css';

const MANY = ['zombie.jpg', 'capybara.jpg', 'cake.svg'];

export function OneMini() {
  const query = new URLSearchParams(location.search);
  const many = query.has('many');
  const small = query.has('small');
  const fixed = query.has('p');
  const [progress, setProgress] = useState(Number(query.get('p') ?? 0));
  useEffect(() => {
    if (fixed) return;
    const timer = setInterval(() => setProgress((at) => (at >= 130 ? 0 : at + 1)), 70);
    return () => clearInterval(timer);
  }, [fixed]);
  const done = progress >= 100;
  const now = Math.round(VIDEO.mb + (19.4 - VIDEO.mb) * (Math.min(100, progress) / 100) ** 0.6);
  if (small) return (
    <div className={`window small ${done ? 'is-done' : ''}`} style={{ '--p': Math.min(1, progress / 100) } as CSSProperties}>
      <Hall state={done ? 'done' : 'working'} progress={Math.min(100, progress)} sign="" mood={done ? 'joy' : 'pull'}>
        <Film thumb={VIDEO.thumb} className={done ? 'out' : 'under'} />
      </Hall>
      <section className="report" aria-live="polite">
        <h1>{done ? <em>{megabytes(19.4)}</em> : <><em>{progress}%</em>{many ? ' do 1º de 3' : ''}</>}</h1>
        <p>{done ? 'Já copiado. Cole com Ctrl+V.' : VIDEO.name}</p>
      </section>
      <button className="second" aria-label={done ? 'Mostrar na pasta' : 'Cancelar'}>{done ? <FolderOpen size={22} /> : <X size={24} />}</button>
      <div className={`belt ${done ? '' : 'moving'}`}><i /></div>
    </div>
  );
  return (
    <div className={`window mini ${done ? 'is-done' : ''}`}>
      <Hall state={done ? 'done' : 'working'} progress={Math.min(100, progress)} sign={done ? '19 MB' : `${progress}%`} mood={done ? 'joy' : 'pull'}>
        <Film thumb={VIDEO.thumb} label={done ? '19 MB' : `${now} MB`} className={done ? 'out' : 'under'} />
      </Hall>
      <div className={`belt ${done ? '' : 'moving'}`}>{many && !done && <ul className="waiting">{MANY.slice(1).map((thumb) => <li key={thumb}><Film thumb={thumb} /></li>)}</ul>}</div>
      <section className="report" aria-live="polite">
        <h1>{done ? <>Pronto! <em>{megabytes(19.4)}</em></> : <>{many ? '1 de 3' : 'Apertando'} <em>{progress}%</em></>}</h1>
        {done ? <p className="paste">Já copiado. Cole na conversa: <Keys /></p> : <p>{VIDEO.name}</p>}
        <button className="second">{done ? <><FolderOpen size={19} />Mostrar na pasta</> : <><X size={19} />Cancelar</>}</button>
      </section>
      <img src={media('zombie.jpg')} alt="" hidden />
    </div>
  );
}
