import { useEffect, useState } from 'react';
import { open } from '@tauri-apps/plugin-dialog';
import { Link } from 'react-router-dom';
import { Check, Copy, FolderOpen, Plus, X } from 'lucide-react';
import { Sleeper } from './Skater';
import { SizePick } from './SizePick';
import { menuLine } from '../WindowsMenu';
import { ACCEPTED_VIDEO_EXTENSIONS } from '../../lib/videoFiles';
import { discordLimit, mainPreset, type ClipPreset } from '../../lib/presets';
import { fileName, formatBytes, shortName } from '../../lib/format';
import { useCopy, useExports } from '../../lib/useExports';
import { useLocale } from '../../lib/locale';
import { useSettings } from '../../lib/SettingsProvider';
import { isContextMenuInstalled, openExportFolder, setContextMenu, type HistoryEntry } from '../../lib/tauri';
import type { Locale, TranslationKey } from '../../lib/i18n';

const LEADS = { any: 'home.leadAny', basic: 'home.leadBasic', nitro: 'home.leadNitro', nobody: 'home.leadOther' } satisfies Record<ReturnType<typeof discordLimit>, TranslationKey>;

/** "today", "yesterday", and a date for the rest. */
export function when(value: string, locale: Locale): string | null {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const day = (moment: Date) => new Date(moment.getFullYear(), moment.getMonth(), moment.getDate()).getTime();
  const days = Math.round((day(date) - day(new Date())) / 86_400_000);
  if (days > -2) return new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(Math.min(days, 0), 'day');
  return new Intl.DateTimeFormat(locale, days > -7 ? { weekday: 'long' } : { day: 'numeric', month: 'short' }).format(date);
}

export function CopyButton({ item, copied, onCopy }: { item: HistoryEntry; copied: { path: string; ok: boolean } | null; onCopy: (path: string) => void }) {
  const { t } = useLocale();
  const mine = copied?.path === item.outputPath ? copied : null;
  const label = t('home.copy', { name: fileName(item.outputPath) });
  return (
    <button type="button" className={mine ? (mine.ok ? 'done' : 'bad') : ''} aria-label={label} title={label} onClick={() => onCopy(item.outputPath)}>
      {mine ? (mine.ok ? <Check size={20} /> : <X size={20} />) : <Copy size={19} />}
    </button>
  );
}

export function FolderButton({ item }: { item: HistoryEntry }) {
  const { t } = useLocale();
  const label = t('home.folder', { name: fileName(item.outputPath) });
  return (
    <button type="button" aria-label={label} title={label} onClick={() => openExportFolder(item.outputPath).catch(console.error)}><FolderOpen size={19} /></button>
  );
}

function Latest() {
  const { locale, t } = useLocale();
  const { items, pictures } = useExports();
  const { copied, copy } = useCopy();

  return (
    <>
      <h2>{t('home.last')}{items && items.length > 0 && <Link to="/history">{t('home.all')}</Link>}</h2>
      <p role="status" className="sr">{copied ? t(copied.ok ? 'home.copied' : 'home.copyFailed') : ''}</p>
      {!items && <ul aria-hidden>{[0, 1, 2].map((index) => <li key={index} className="skeleton"><i /><p><b /><span /></p></li>)}</ul>}
      {items?.length === 0 && <div className="nothing"><Sleeper /><b>{t('home.emptyTitle')}</b><p>{t('home.emptyBody')}</p></div>}
      {items && items.length > 0 && (
        <ul>
          {items.slice(0, 7).map((item) => (
            <li key={item.id}>
              {pictures[item.id] ? <img src={pictures[item.id]} alt="" draggable={false} /> : <i />}
              <p><b title={item.outputPath}>{shortName(item.outputPath)}</b><span>{[formatBytes(item.outputSizeBytes, locale), when(item.createdAt, locale)].filter(Boolean).join(', ')}</span></p>
              <CopyButton item={item} copied={copied} onCopy={copy} />
              <FolderButton item={item} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function Tip({ presets }: { presets: ClipPreset[] }) {
  const { t } = useLocale();
  const { settings } = useSettings();
  const [installed, setInstalled] = useState<boolean | null>(null);
  const main = mainPreset(presets, settings.menu_preset_id);

  useEffect(() => {
    isContextMenuInstalled().then(setInstalled).catch(console.error);
  }, []);

  if (installed === null || !main) return null;
  return (
    <div className="tip">
      <p><b>{t('home.tipTitle')}</b> {installed ? t('home.tip', { line: menuLine(main, t) }) : t('home.tipOff')}</p>
      {!installed && <button type="button" onClick={() => setContextMenu(true).then(setInstalled).catch(console.error)}>{t('home.tipTurnOn')}</button>}
    </div>
  );
}

type Props = {
  presets: ClipPreset[];
  allPresets: ClipPreset[];
  selected?: ClipPreset;
  onSize: (id: string) => void;
  onSelect: (path: string) => void;
};

/** Nothing open yet: where to drop a video, and the last ones that are ready. */
export function Home({ presets, allPresets, selected, onSize, onSelect }: Props) {
  const { t } = useLocale();
  const choose = async () => {
    const path = await open({ multiple: false, filters: [{ name: t('home.videoFilter'), extensions: [...ACCEPTED_VIDEO_EXTENSIONS] }] });
    if (typeof path === 'string') onSelect(path);
  };
  const [before, after] = selected ? t(LEADS[discordLimit(selected.targetMiB)]).split('{size}') : ['', ''];

  return (
    <main className="home">
      <section className="drop">
        <div className="say">
          <h1>{t('home.title')}</h1>
          {selected && <p>{before}<b>{selected.label}</b>{after}</p>}
          <button type="button" className="main" onClick={() => void choose()}><Plus size={23} />{t('home.choose')}</button>
        </div>
        <div className="pile" aria-hidden>
          <img src="/bench/cat.svg" alt="" draggable={false} />
          <img src="/bench/zombie.jpg" alt="" draggable={false} />
          <img src="/bench/capybara.jpg" alt="" draggable={false} />
        </div>
        <SizePick presets={presets} value={selected?.id ?? ''} onChange={onSize} />
      </section>
      <aside className="latest">
        <Latest />
        <Tip presets={allPresets} />
      </aside>
    </main>
  );
}
