import { getCurrentWindow } from '@tauri-apps/api/window';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { HandHeart, History, Minus, Settings, Square, Weight, X } from 'lucide-react';
import { openExternalLink } from '../../lib/tauri';
import { useLocale } from '../../lib/locale';
import { useEditorSession } from '../../lib/EditorSessionProvider';
import { useExport } from '../../lib/ExportProvider';
import { isRunning } from '../../lib/exportProgress';
import { formatBytes } from '../../lib/format';
import { morph } from '../../lib/morph';
import type { TranslationKey } from '../../lib/i18n';

const appWindow = getCurrentWindow();

const navItems = [
  { to: '/sizes', labelKey: 'nav.sizes', icon: Weight },
  { to: '/history', labelKey: 'nav.history', icon: History },
  { to: '/settings', labelKey: 'nav.settings', icon: Settings },
] satisfies { to: string; labelKey: TranslationKey; icon: typeof Weight }[];

/** The video on the bench: what it is, how the export is going, and the way out of it. */
function OpenVideo() {
  const { locale, t } = useLocale();
  const { metadata, setMetadata } = useEditorSession();
  const { run, dismiss } = useExport();
  const location = useLocation();
  const navigate = useNavigate();
  if (!metadata) return null;

  const isHere = location.pathname === '/';
  const running = run !== null && isRunning(run.progress.state);
  // An export that ended while another screen was open.
  const result = isHere ? null : run?.progress.result;
  const failed = !isHere && run?.progress.state === 'error';
  const facts = [
    `${Math.min(metadata.width, metadata.height)}p`,
    `${Math.round(metadata.fps || 0)} fps`,
    metadata.video_codec?.toUpperCase(),
  ].filter(Boolean).join(', ');

  const close = () => morph(() => {
    dismiss();
    setMetadata(null);
    navigate('/');
  });

  return (
    <div className="file" data-tauri-drag-region>
      {isHere
        ? <span className="name" title={metadata.path} data-tauri-drag-region>{metadata.file_name}</span>
        : <Link to="/" className="name" aria-label={t('topBar.backToVideo', { name: metadata.file_name })}>{metadata.file_name}</Link>}
      <b data-tauri-drag-region role={result || failed ? 'status' : undefined} className={result ? 'done' : failed ? 'bad' : ''}>
        {running
          ? `${Math.round(run.progress.progress)}%`
          : result ? t('ready.title', { size: formatBytes(result.outputBytes, locale) }) : failed ? t('failed.title') : formatBytes(metadata.size_bytes, locale)}
      </b>
      <span className="facts" data-tauri-drag-region>{facts}</span>
      {!running && <button type="button" onClick={close} aria-label={t('topBar.closeVideo')} title={t('topBar.closeVideo')}><X size={17} /></button>}
    </div>
  );
}

export function TopBar() {
  const { t } = useLocale();

  return (
    <header data-tauri-drag-region className="bar">
      <Link to="/" className="logo" aria-label={t('nav.home')}>
        <img src="/icons/128x128.png" alt="" draggable={false} />DropCut
      </Link>
      <OpenVideo />

      <nav>
        {navItems.map((item) => (
          <NavLink key={item.to} to={item.to} aria-label={t(item.labelKey)} title={t(item.labelKey)}>
            <item.icon size={19} /><span>{t(item.labelKey)}</span>
          </NavLink>
        ))}
        <button type="button" aria-label={t('topBar.supportAria')} title={t('topBar.supportAria')} onClick={() => openExternalLink('donate').catch(console.error)}>
          <HandHeart size={19} /><span>{t('topBar.support')}</span>
        </button>
      </nav>

      <div className="buttons">
        <button type="button" aria-label={t('topBar.minimize')} onClick={() => appWindow.minimize()}><Minus size={18} /></button>
        <button type="button" aria-label={t('topBar.maximize')} onClick={() => appWindow.toggleMaximize()}><Square size={14} /></button>
        <button type="button" className="close" aria-label={t('topBar.close')} onClick={() => appWindow.close()}><X size={19} /></button>
      </div>
    </header>
  );
}
