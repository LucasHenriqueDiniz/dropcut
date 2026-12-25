// Direction 2: the workbench. One dark window, the video as big as it can be and
// everything else in a dock below it, which also tells how the export is going.
import { useEffect, useRef, useState, type CSSProperties, type PropsWithChildren } from 'react';
import { Copy, Crown, FolderOpen, Minus, Pause, Play, Plus, RectangleHorizontal, RectangleVertical, Scan, Settings, Square, Trash2, Volume2, VolumeX, Weight, X } from 'lucide-react';
import { FRAMES, Player, VIDEO, clock, levelOf, longest, media, megabytes, spoken, useStudio, usePlay, whoTakes, wordsFor, type Screen } from '../studio';
import { useTrim } from '../useTrim';
import { Menu } from '../Menu';
import { Skater } from '../Skater';
import './two.css';

function Bar({ panel, setPanel }: { panel: Screen | null; setPanel: (next: Screen | null) => void }) {
  const { go, screen } = useStudio();
  return (
    <header className="bar">
      <button className="logo" onClick={() => go('home')} aria-label="DropCut, início"><img src="./icons/128x128.png" alt="" />DropCut</button>
      {screen !== 'home' && <span className="file">{VIDEO.name}<b>{VIDEO.mb} MB</b></span>}
      <nav>
        <button aria-expanded={panel === 'sizes'} onClick={() => setPanel(panel === 'sizes' ? null : 'sizes')}><Weight size={19} />Tamanhos</button>
        <button aria-expanded={panel === 'settings'} onClick={() => setPanel(panel === 'settings' ? null : 'settings')}><Settings size={19} />Ajustes</button>
      </nav>
      <div className="buttons"><button aria-label="Minimizar"><Minus size={18} /></button><button aria-label="Maximizar"><Square size={14} /></button><button aria-label="Fechar" className="close"><X size={19} /></button></div>
    </header>
  );
}

function SizePick({ setPanel }: { setPanel: (next: Screen) => void }) {
  const { sizes, size, setSize } = useStudio();
  return (
    <div className="pick" role="radiogroup" aria-label="Tamanho do arquivo">
      {[...sizes].sort((a, b) => a.mib - b.mib).map((item) => (
        <button key={item.mib} role="radio" aria-checked={size === item.mib} onClick={() => setSize(item.mib)}><b>{item.mib} MB</b><span>{item.who}</span></button>
      ))}
      <button className="more" aria-label="Outro tamanho" onClick={() => setPanel('sizes')}><Plus size={20} /></button>
    </div>
  );
}

function Home({ setPanel }: { setPanel: (next: Screen) => void }) {
  const { open, recents, size } = useStudio();
  return (
    <main className="home">
      <section className="drop">
        <div>
          <h1>Solte um vídeo aqui.</h1>
          <p>Ele sai com <b>{size} MB</b> e entra no Discord.</p>
          <button className="main" onClick={open}><Plus size={23} />Escolher vídeo</button>
        </div>
        <div className="pile" aria-hidden><img src={media('cat.svg')} alt="" /><img src={media('zombie.jpg')} alt="" /><img src={media('capybara.jpg')} alt="" /></div>
        <SizePick setPanel={setPanel} />
      </section>
      <aside className="recents">
        <h2>Últimos</h2>
        <ul>
          {recents.slice(0, 6).map((item) => (
            <li key={`${item.name}${item.when}`}>
              <img src={media(item.thumb)} alt="" />
              <p><b>{item.name}</b><span>{megabytes(item.to)}, {item.when}</span></p>
              <button aria-label={`Copiar ${item.name}`} title="Copiar"><Copy size={19} /></button>
              <button aria-label={`Abrir a pasta de ${item.name}`} title="Abrir a pasta"><FolderOpen size={19} /></button>
            </li>
          ))}
        </ul>
        <p className="tip"><b>Mais rápido ainda:</b> botão direito no vídeo e “Comprimir para o Discord”. Esta janela nem abre.</p>
      </aside>
    </main>
  );
}

function Track() {
  const { start, end, time, playing, size } = useStudio();
  const trim = useTrim();
  const play = usePlay();
  const sharp = longest(size, 1080);
  return (
    <div className="timeline">
      <button className="play" onClick={play} aria-label={playing ? 'Pausar' : 'Tocar'}>{playing ? <Pause size={27} /> : <Play size={27} />}</button>
      <div className="track" {...trim.track}>
        <div className="shots">{Array.from({ length: FRAMES }, (_, i) => <i key={i} style={{ backgroundImage: `url(${media('strip.jpg')})`, backgroundPosition: `${(i / (FRAMES - 1)) * 100}% 0` }} />)}</div>
        <div className="off" style={{ left: 0, width: trim.percent(start) }} />
        <div className="off end" style={{ left: trim.percent(end), right: 0 }} />
        {start + sharp < VIDEO.seconds && <div className="flag" style={{ left: trim.percent(start + sharp) }}><span>1080p até aqui</span></div>}
        <div className="range" style={{ left: trim.percent(start), right: `calc(100% - ${trim.percent(end)})` }} {...trim.range} />
        <div className="needle" style={{ left: trim.percent(time) }} {...trim.needle} />
        <div className="grip" style={{ left: trim.percent(start) }} {...trim.startHandle} />
        <div className="grip end" style={{ left: trim.percent(end) }} {...trim.endHandle} />
      </div>
      <p className="times"><b>{spoken(end - start)}</b><span>{clock(start)} a {clock(end)}</span></p>
    </div>
  );
}

function Dock({ setPanel }: { setPanel: (next: Screen) => void }) {
  const { size, result, already, sound, setSound, format, setFormat, work, screen, progress, left, output, go } = useStudio();
  const level = result.fits ? levelOf(result) : 3;
  const formats = { original: { next: 'wide', icon: <Scan size={21} />, label: 'Original' }, wide: { next: 'tall', icon: <RectangleHorizontal size={21} />, label: '16:9' }, tall: { next: 'original', icon: <RectangleVertical size={21} />, label: '9:16' } } as const;
  const now = Math.round(VIDEO.mb + (output - VIDEO.mb) * (progress / 100) ** 0.6);
  const area = useRef<HTMLDivElement>(null);

  if (screen === 'work') return (
    <footer className="dock working" ref={area} style={{ '--p': progress / 100 } as CSSProperties}>
      <div className="ride"><Skater riding className="skater" /><div className="lane" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress)} aria-label={`Comprimindo para ${size} MB`}><i /></div></div>
      <div className="row"><p className="big">{Math.round(progress)}%</p><p className="now"><b>{VIDEO.mb} MB para {now} MB</b><span>Faltam uns {left} s. Pode minimizar: o Windows avisa.</span></p><button className="second" onClick={() => go('edit')}><X size={20} />Cancelar</button></div>
    </footer>
  );
  if (screen === 'done') return (
    <footer className="dock ready">
      <div className="card" draggable title="Arraste para a conversa"><img src={media(VIDEO.thumb)} alt="" /><b>{megabytes(output)}</b></div>
      <div className="said"><h2>Pronto: {megabytes(output)}</h2><p>Já está copiado. Cole na conversa com <kbd>Ctrl</kbd> + <kbd>V</kbd>, ou arraste a miniatura.</p></div>
      <div className="row"><button className="second"><FolderOpen size={20} />Mostrar na pasta</button><button className="main" onClick={() => go('home')}><Plus size={22} />Outro vídeo</button></div>
    </footer>
  );
  return (
    <footer className="dock">
      <Track />
      <div className="row">
        <SizePick setPanel={setPanel} />
        <div className={`verdict level-${level}`} aria-live="polite"><p><i /><i /><i /><i /></p><div><b>{already ? 'Já cabe. Sai igualzinho.' : wordsFor(result)}</b><span>{already ? 'Nada é comprimido de novo.' : <>{result.height}p, {result.fps} quadros{sound ? '' : ', sem som'}</>}</span></div></div>
        <button className="tool" onClick={() => setFormat(formats[format].next)} aria-label={`Formato: ${formats[format].label}`}>{formats[format].icon}<span>{formats[format].label}</span></button>
        <button className="tool" aria-pressed={!sound} onClick={() => setSound(!sound)}>{sound ? <Volume2 size={21} /> : <VolumeX size={21} />}<span>{sound ? 'Com som' : 'Sem som'}</span></button>
        <button className="main" onClick={work} disabled={!result.fits}>{already ? 'Usar como está' : 'Comprimir'}</button>
      </div>
    </footer>
  );
}

function Sheet({ title, onClose, children }: PropsWithChildren<{ title: string; onClose: () => void }>) {
  const sheet = useRef<HTMLElement>(null);
  useEffect(() => {
    sheet.current?.focus({ preventScroll: true });
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [onClose]);
  return (
    <>
      <div className="shade" onClick={onClose} />
      <section className="sheet" role="dialog" aria-label={title} tabIndex={-1} ref={sheet}><header><h2>{title}</h2><button aria-label="Fechar o painel" onClick={onClose}><X size={22} /></button></header>{children}</section>
    </>
  );
}

function Switch({ label, note, on, onChange }: { label: string; note?: string; on: boolean; onChange: (next: boolean) => void }) {
  return <button className="switch" role="switch" aria-checked={on} onClick={() => onChange(!on)}><span><b>{label}</b>{note && <small>{note}</small>}</span><i /></button>;
}

function Sizes() {
  const { sizes, setSizes, size } = useStudio();
  const [own, setOwn] = useState(100);
  const room = (height: number) => spoken(longest(size, height));
  return (
    <>
      <p>O primeiro é o do botão direito.</p>
      <ul className="list">
        {sizes.map((item, i) => (
          <li key={item.mib} className={i === 0 ? 'first' : ''}>
            <p><b>{item.mib} MB</b><span>{item.who}</span></p>
            {i === 0 ? <em><Crown size={17} />Principal</em> : <><button aria-label={`Tornar ${item.mib} MB o principal`} title="Tornar principal" onClick={() => setSizes([item, ...sizes.filter((other) => other !== item)])}><Crown size={19} /></button><button aria-label={`Apagar ${item.mib} MB`} title="Apagar" onClick={() => setSizes(sizes.filter((other) => other !== item))}><Trash2 size={19} /></button></>}
          </li>
        ))}
      </ul>
      <div className="own"><label><input type="number" min={1} max={4000} value={own} onChange={(event) => setOwn(Number(event.target.value))} aria-label="Tamanho em MB" />MB</label><span>{whoTakes(own)}</span><button className="second" disabled={!own || sizes.some((item) => item.mib === own)} onClick={() => setSizes([...sizes, { mib: own, who: whoTakes(own), menu: false }])}><Plus size={20} />Criar</button></div>
      <h3>Quanto vídeo cabe em {size} MB</h3>
      <dl><div><dt>{room(1080)}</dt><dd>em 1080p</dd></div><div><dt>{room(720)}</dt><dd>em 720p</dd></div><div><dt>{room(432)}</dt><dd>em 432p</dd></div></dl>
    </>
  );
}

function Preferences() {
  const { settings, setSettings, size } = useStudio();
  const set = (patch: Partial<typeof settings>) => setSettings({ ...settings, ...patch });
  return (
    <>
      <h3>Botão direito</h3>
      <Switch label="DropCut no menu do Windows" note="Comprime sem abrir o programa." on={settings.menu} onChange={(menu) => set({ menu })} />
      <Menu />
      <h3>Quando termina</h3>
      <Switch label="Copiar o vídeo pronto" note="É só colar na conversa com Ctrl+V." on={settings.copy} onChange={(copy) => set({ copy })} />
      <Switch label="Abrir a pasta" on={settings.folder} onChange={(folder) => set({ folder })} />
      <h3>Nome do arquivo</h3>
      <input className="text" value={settings.name} onChange={(event) => set({ name: event.target.value })} aria-label="Modelo do nome" />
      <p>Fica assim: {settings.name.replace('{tamanho}', String(size)).replace('{nome}', 'fugindo dos zumbis')}.mp4</p>
      <h3>Programa</h3>
      <div className="langs" role="radiogroup" aria-label="Idioma">{['Português', 'English', 'Español'].map((language, i) => <button key={language} role="radio" aria-checked={i === 0}>{language}</button>)}</div>
      <Switch label="Avisar quando sair versão nova" on={settings.updates} onChange={(updates) => set({ updates })} />
    </>
  );
}

export function Two() {
  const { screen, go, format } = useStudio();
  const [panel, setPanel] = useState<Screen | null>(screen === 'sizes' || screen === 'settings' ? screen : null);
  // The panels open over whatever is on the screen; the address of a photo opens them alone.
  useEffect(() => { if (screen === 'sizes' || screen === 'settings') go('edit'); }, [screen, go]);
  return (
    <div className={`window at-${screen}`}>
      <Bar panel={panel} setPanel={setPanel} />
      {screen === 'home' ? <Home setPanel={setPanel} /> : <><main className={`stage ${format}`}><Player /></main><Dock setPanel={setPanel} /></>}
      {panel === 'sizes' && <Sheet title="Tamanhos" onClose={() => setPanel(null)}><Sizes /></Sheet>}
      {panel === 'settings' && <Sheet title="Ajustes" onClose={() => setPanel(null)}><Preferences /></Sheet>}
    </div>
  );
}
