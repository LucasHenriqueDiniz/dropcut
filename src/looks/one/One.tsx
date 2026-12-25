// Direction 1: the factory. The video goes down the belt, from the hatch to the
// press, and comes out ready for the chat.
import { useEffect, useState, type CSSProperties } from 'react';
import { ArrowDownToLine, Copy, Crown, FolderOpen, MousePointerClick, Pause, Play, Plus, RectangleHorizontal, RectangleVertical, Scissors, Trash2, Volume2, VolumeX, X } from 'lucide-react';
import { FRAMES, Player, VIDEO, clock, levelOf, longest, media, megabytes, spoken, useStudio, usePlay, whoTakes, wordsFor } from '../studio';
import { useTrim } from '../useTrim';
import { Menu } from '../Menu';
import { Bar, Film, Hall, Keys, Switch } from './parts';
import './one.css';

function SizePick() {
  const { sizes, size, setSize } = useStudio();
  return (
    <div className="weights" role="radiogroup" aria-label="Tamanho do arquivo">
      {sizes.map((item) => (
        <button key={item.mib} role="radio" aria-checked={size === item.mib} onClick={() => setSize(item.mib)}>
          <b>{item.mib}<small>MB</small></b><span>{item.who}</span>
        </button>
      ))}
    </div>
  );
}

function Home() {
  const { open, recents, size } = useStudio();
  return (
    <>
      <main className="home">
        <section className="hatch">
          <div className="stripes" />
          <Film thumb="zombie.jpg" label="409 MB" className="falling" />
          <h1>Solte o vídeo aqui. <em>Ele sai com {size} MB.</em></h1>
          <p>Cabe em qualquer Discord. Pode soltar vários de uma vez.</p>
          <button className="main" onClick={open}><ArrowDownToLine size={24} />Escolher vídeo</button>
        </section>
        <Hall state="open" sign={`${size} MB`} mood="wait" />
      </main>
      <footer className="belt">
        <div className="tip"><MousePointerClick size={30} /><p><b>Nem precisa abrir.</b> Botão direito no vídeo e “Comprimir para o Discord”.</p></div>
        <ul className="recents" aria-label="Últimos vídeos">
          {recents.slice(0, 4).map((item) => (
            <li key={`${item.name}${item.when}`}>
              <Film thumb={item.thumb} label={megabytes(item.to)}>
                <span className="act"><button aria-label={`Copiar ${item.name}`}><Copy size={18} /></button><button aria-label={`Abrir a pasta de ${item.name}`}><FolderOpen size={18} /></button></span>
              </Film>
              <span>{item.when}</span>
            </li>
          ))}
        </ul>
      </footer>
    </>
  );
}

function Timeline() {
  const { start, end, time, playing } = useStudio();
  const trim = useTrim();
  const play = usePlay();
  return (
    <footer className="belt timeline">
      <button className="play" onClick={play} aria-label={playing ? 'Pausar' : 'Tocar'}>{playing ? <Pause size={30} /> : <Play size={30} />}</button>
      <div className="strip" {...trim.track}>
        <div className="shots">{Array.from({ length: FRAMES }, (_, i) => <i key={i} style={{ backgroundImage: `url(${media('strip.jpg')})`, backgroundPosition: `${(i / (FRAMES - 1)) * 100}% 0` }} />)}</div>
        <div className="off" style={{ left: 0, width: trim.percent(start) }} />
        <div className="off" style={{ left: trim.percent(end), right: 0 }} />
        <div className="range" style={{ left: trim.percent(start), right: `calc(100% - ${trim.percent(end)})` }} {...trim.range}><span>{spoken(end - start)}</span></div>
        <div className={`needle ${time - start < 5 ? 'at-start' : ''} ${end - time < 5 ? 'at-end' : ''}`} style={{ left: trim.percent(time) }} {...trim.needle}><span>{clock(time, true)}</span></div>
        <div className="clamp" style={{ left: trim.percent(start) }} {...trim.startHandle}><span>{clock(start)}</span></div>
        <div className="clamp end" style={{ left: trim.percent(end) }} {...trim.endHandle}><span>{clock(end)}</span></div>
      </div>
    </footer>
  );
}

function Edit() {
  const { size, result, already, start, end, setEnd, sound, setSound, format, setFormat, work } = useStudio();
  const level = levelOf(result);
  const better = [1080, 720, 432][level - 1];
  const best = level > 0 ? longest(size, better) : 0;
  return (
    <>
      <main className="edit">
        <section className={`frame ${format}`}><Player /><span className="tag">{VIDEO.name}<b>{VIDEO.mb} MB</b></span></section>
        <aside className="order">
          <h2>Sai com</h2>
          <SizePick />
          <div className={`verdict level-${result.fits ? level : 3}`} aria-live="polite">
            <p><i /><i /><i /><i /></p>
            <strong>{already ? 'Já cabe. Sai igualzinho.' : wordsFor(result)}</strong>
            <span>{already ? 'Nada é comprimido de novo.' : <>{result.height}p, {result.fps} quadros{sound ? '' : ', sem som'}</>}</span>
          </div>
          {best > 5 && best < end - start && <button className="advice" onClick={() => setEnd(start + best)}><Scissors size={20} />Corte para {spoken(best)} e fica em {better}p</button>}
          <div className="choices">
            <div role="radiogroup" aria-label="Formato">
              <button role="radio" aria-checked={format === 'original'} onClick={() => setFormat('original')} title="Como foi gravado">Original</button>
              <button role="radio" aria-checked={format === 'wide'} onClick={() => setFormat('wide')} aria-label="Deitado, 16 por 9"><RectangleHorizontal size={21} /></button>
              <button role="radio" aria-checked={format === 'tall'} onClick={() => setFormat('tall')} aria-label="Em pé, 9 por 16"><RectangleVertical size={21} /></button>
            </div>
            <button className="sound" aria-pressed={sound} onClick={() => setSound(!sound)}>{sound ? <Volume2 size={21} /> : <VolumeX size={21} />}{sound ? 'Com som' : 'Sem som'}</button>
          </div>
          <button className="main" onClick={work} disabled={!result.fits}>{already ? 'Usar como está' : `Comprimir para ${size} MB`}</button>
        </aside>
      </main>
      <Timeline />
    </>
  );
}

const PIECES = 12;

function Work() {
  const { progress, output, left, size, start, end, go } = useStudio();
  const now = VIDEO.mb + (output - VIDEO.mb) * (progress / 100) ** 0.6;
  return (
    <>
      <main className="work">
        <section className="report">
          <h1>Apertando… <em>{Math.round(progress)}%</em></h1>
          <p className="count" aria-hidden><s>{VIDEO.mb} MB</s><b>{Math.round(now)} MB</b></p>
          <p>Faltam uns {left} s. Pode minimizar: o Windows avisa quando terminar.</p>
          <button className="second" onClick={() => go('edit')}><X size={20} />Cancelar</button>
        </section>
        <Hall state="working" progress={progress} sign={`${Math.round(progress)}%`} mood="pull"><Film thumb={VIDEO.thumb} label={`${Math.round(now)} MB`} className="under" /></Hall>
      </main>
      <footer className="belt moving">
        <div className="tape" role="progressbar" aria-valuenow={Math.round(progress)} aria-valuemin={0} aria-valuemax={100} aria-label={`Comprimindo para ${size} MB`}>
          {Array.from({ length: PIECES }, (_, i) => {
            const at = (start + ((i + 0.5) / PIECES) * (end - start)) / VIDEO.seconds;
            return <i key={i} className={progress >= ((i + 1) / PIECES) * 100 ? 'pressed' : ''} style={{ backgroundImage: `url(${media('strip.jpg')})`, backgroundPosition: `${(Math.floor(at * FRAMES) / (FRAMES - 1)) * 100}% 0` }} />;
          })}
        </div>
      </footer>
    </>
  );
}

const CONFETTI = Array.from({ length: 26 }, (_, i) => ({ left: `${(i * 37) % 100}%`, '--d': `${(i % 7) * 0.09}s`, '--x': `${((i * 53) % 90) - 45}px`, background: ['#f2432f', '#1f3fe0', '#4fd1a5', '#fff2d9', '#8b3df5'][i % 5] }));

function Done() {
  const { output, go } = useStudio();
  return (
    <>
      <main className="work">
        <div className="confetti" aria-hidden>{CONFETTI.map((style, i) => <i key={i} style={style} />)}</div>
        <section className="report">
          <h1>Pronto! <em>{megabytes(output)}</em></h1>
          <p className="paste">Já está copiado. Abra a conversa e cole: <Keys /></p>
          <div className="row">
            <button className="main" onClick={() => go('home')}><Plus size={24} />Outro vídeo</button>
            <button className="second"><FolderOpen size={20} />Mostrar na pasta</button>
          </div>
        </section>
        <Hall state="done" sign={`${Math.round(output)} MB`} mood="joy"><Film thumb={VIDEO.thumb} label={`${Math.round(output)} MB`} className="out" /></Hall>
      </main>
      <footer className="belt"><p className="drag">Também dá para arrastar o vídeo daqui direto para a conversa.</p></footer>
    </>
  );
}

function Sizes() {
  const { sizes, setSizes, size, setSize } = useStudio();
  const [own, setOwn] = useState(100);
  const update = (mib: number, patch: Partial<(typeof sizes)[number]>) => setSizes(sizes.map((item) => (item.mib === mib ? { ...item, ...patch } : item)));
  return (
    <main className="sizes page">
      <h1>Tamanhos</h1>
      <p className="intro">O primeiro da fila é o do botão direito. Clique em um para ver quanto vídeo cabe.</p>
      <ul className="crates">
        {sizes.map((item, i) => (
          <li key={item.mib} className={size === item.mib ? 'on' : ''}>
            <button className="crate" onClick={() => setSize(item.mib)} aria-pressed={size === item.mib}>{i === 0 && <em><Crown size={17} />Principal</em>}<b>{item.mib}</b><small>MB</small><span>{item.who}</span></button>
            <Switch label="No botão direito" on={item.menu} onChange={(menu) => update(item.mib, { menu })} />
            {i > 0 && <div className="tools"><button onClick={() => setSizes([item, ...sizes.filter((other) => other !== item)])}><Crown size={17} />Tornar principal</button><button aria-label={`Apagar ${item.mib} MB`} onClick={() => setSizes(sizes.filter((other) => other !== item))}><Trash2 size={18} /></button></div>}
          </li>
        ))}
      </ul>
      <div className="floor">
        <section>
          <h2>Em {size} MB cabe</h2>
          <dl>{[1080, 720, 432].map((height) => <div key={height} style={{ '--w': Math.max(0.09, longest(size, height) / longest(size, 432)) } as CSSProperties}><dt>{height}p</dt><dd><i /><b>{spoken(longest(size, height))}</b></dd></div>)}</dl>
        </section>
        <section className="own">
          <h2>Outro número</h2>
          <div className="row"><label><input type="number" min={1} max={4000} value={own} onChange={(event) => setOwn(Number(event.target.value))} aria-label="Tamanho em MB" />MB</label>
            <button className="main" disabled={!own || sizes.some((item) => item.mib === own)} onClick={() => setSizes([...sizes, { mib: own, who: whoTakes(own), menu: false }])}><Plus size={22} />Criar</button></div>
          <p>{whoTakes(own)}.</p>
        </section>
      </div>
    </main>
  );
}

function Preferences() {
  const { settings, setSettings, size, sizes, setSizes } = useStudio();
  const set = (patch: Partial<typeof settings>) => setSettings({ ...settings, ...patch });
  const [saved, setSaved] = useState(false);
  useEffect(() => { if (!saved) return; const timer = setTimeout(() => setSaved(false), 1600); return () => clearTimeout(timer); }, [saved]);
  const change = (patch: Partial<typeof settings>) => { set(patch); setSaved(true); };
  return (
    <main className="settings page">
      <h1>Ajustes {saved && <em role="status">Salvo</em>}</h1>
      <div className="groups">
        <section className="right-click">
          <h2>Botão direito</h2>
          <Switch label="DropCut no menu do Windows" note="Comprime sem abrir o programa." on={settings.menu} onChange={(menu) => change({ menu })} />
          <div className="line"><b>Tamanho principal</b><div className="pills" role="radiogroup" aria-label="Tamanho principal">{sizes.map((item, i) => <button key={item.mib} role="radio" aria-checked={i === 0} onClick={() => { setSizes([item, ...sizes.filter((other) => other !== item)]); setSaved(true); }}>{item.mib}</button>)}<span>MB</span></div></div>
          <Menu />
        </section>
        <section>
          <h2>Quando termina</h2>
          <Switch label="Copiar o vídeo pronto" note="É só colar na conversa com Ctrl+V." on={settings.copy} onChange={(copy) => change({ copy })} />
          <Switch label="Abrir a pasta" on={settings.folder} onChange={(folder) => change({ folder })} />
        </section>
        <section>
          <h2>Nome do arquivo</h2>
          <input className="text" value={settings.name} onChange={(event) => change({ name: event.target.value })} aria-label="Modelo do nome" />
          <p>Fica assim: <b>{settings.name.replace('{tamanho}', String(size)).replace('{nome}', 'fugindo dos zumbis')}.mp4</b></p>
        </section>
        <section>
          <h2>Programa</h2>
          <div className="line"><b>Idioma</b><div className="pills" role="radiogroup" aria-label="Idioma">{['Português', 'English', 'Español'].map((language, i) => <button key={language} role="radio" aria-checked={i === 0}>{language}</button>)}</div></div>
          <Switch label="Avisar quando sair versão nova" on={settings.updates} onChange={(updates) => change({ updates })} />
        </section>
      </div>
    </main>
  );
}

export function One() {
  const { screen } = useStudio();
  const Screen = { home: Home, edit: Edit, work: Work, done: Done, sizes: Sizes, settings: Preferences }[screen];
  return <div className={`window at-${screen}`}><Bar /><Screen /></div>;
}
