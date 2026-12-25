// The small window of the right-click menu: one line in the corner of the screen.
import { useEffect, useState, type CSSProperties } from 'react';
import { FolderOpen, X } from 'lucide-react';
import { VIDEO, media, megabytes } from '../studio';
import { Skater } from '../Skater';
import './two.css';

export function TwoMini() {
  const query = new URLSearchParams(location.search);
  const many = query.has('many');
  const fixed = query.has('p');
  const [progress, setProgress] = useState(Number(query.get('p') ?? 0));
  useEffect(() => {
    if (fixed) return;
    const timer = setInterval(() => setProgress((at) => (at >= 130 ? 0 : at + 1)), 70);
    return () => clearInterval(timer);
  }, [fixed]);
  const done = progress >= 100;
  return (
    <div className={`window mini ${done ? 'ready' : ''}`} style={{ '--p': Math.min(1, progress / 100) } as CSSProperties}>
      <img src={media(VIDEO.thumb)} alt="" />
      <section aria-live="polite">
        <h1>{done ? `Pronto: ${megabytes(19.4)}` : many ? `Vídeo 1 de 3, ${progress}%` : `${progress}%, para 20 MB`}</h1>
        <p>{done ? 'Já copiado. Cole com Ctrl+V.' : VIDEO.name}</p>
      </section>
      <button aria-label={done ? 'Mostrar na pasta' : 'Cancelar'}>{done ? <FolderOpen size={22} /> : <X size={22} />}</button>
      <div className="ride"><Skater riding={!done} joy={done} className="skater" /><div className="lane"><i /></div></div>
    </div>
  );
}
