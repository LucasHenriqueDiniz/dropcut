import type { CSSProperties, PropsWithChildren, ReactNode } from 'react';
import { ArrowLeft, Minus, Settings, Square, Weight, X } from 'lucide-react';
import { media, useStudio, type Screen } from '../studio';
import { Worker } from '../Operator';

const css = (values: Record<string, string | number>) => values as CSSProperties;

export function Bar() {
  const { screen, go } = useStudio();
  const inside = screen === 'sizes' || screen === 'settings';
  const links: { to: Screen; label: string; icon: ReactNode }[] = [
    { to: 'sizes', label: 'Tamanhos', icon: <Weight size={19} /> }, { to: 'settings', label: 'Ajustes', icon: <Settings size={19} /> },
  ];
  return (
    <header className="bar">
      {inside
        ? <button className="link" onClick={() => go('home')}><ArrowLeft size={20} />Voltar</button>
        : <button className="logo" onClick={() => go('home')} aria-label="DropCut, início"><img src="./icons/128x128.png" alt="" />DropCut</button>}
      <nav>
        {links.map((link) => <button key={link.to} className="link" aria-current={screen === link.to ? 'page' : undefined} onClick={() => go(link.to)}>{link.icon}{link.label}</button>)}
      </nav>
      <div className="buttons">
        <button aria-label="Minimizar"><Minus size={18} /></button>
        <button aria-label="Maximizar"><Square size={14} /></button>
        <button aria-label="Fechar" className="close"><X size={19} /></button>
      </div>
    </header>
  );
}

export function Film({ thumb, label, className = '', style, children }: PropsWithChildren<{ thumb: string; label?: string; className?: string; style?: CSSProperties }>) {
  return <div className={`film ${className}`} style={style}><b style={{ backgroundImage: `url(${media(thumb)})` }}>{label}</b>{children}</div>;
}

type PressState = 'open' | 'working' | 'done';
export function Hall({ state, progress = 0, sign, mood, children }: PropsWithChildren<{ state: PressState; progress?: number; sign: string; mood: 'wait' | 'pull' | 'joy' | 'fright' }>) {
  return (
    <div className={`hall ${state}`} style={css({ '--p': progress / 100 })}>
      <div className="stand" />
      <Worker mood={mood} className="worker" />
      <div className="press">
        <div className="post" /><div className="post right" />
        <div className="ram">
          <div className="piston" />
          <div className="head"><p>{sign}</p><i><b /></i><div className="plate" /></div>
        </div>
        <div className="beam"><img src="./icons/128x128.png" alt="" />DropCut</div>
      </div>
      {children}
    </div>
  );
}

/** Two keys, drawn the way they look under the fingers. */
export const Keys = () => <span className="keys"><kbd>Ctrl</kbd>+<kbd>V</kbd></span>;

export function Switch({ label, note, on, onChange }: { label: string; note?: string; on: boolean; onChange: (next: boolean) => void }) {
  return (
    <button className="switch" role="switch" aria-checked={on} onClick={() => onChange(!on)}>
      <span><b>{label}</b>{note && <small>{note}</small>}</span><i />
    </button>
  );
}
