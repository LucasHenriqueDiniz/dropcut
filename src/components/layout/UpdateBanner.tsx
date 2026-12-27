import { ArrowUpCircle, X } from 'lucide-react';
import { useUpdateNotice } from '../../lib/useUpdateNotice';
import { focusScreen } from '../../lib/focus';
import { useTranslation } from '../../lib/locale';
import { openExternalLink } from '../../lib/tauri';

/** One line under the title bar. It never covers the work, and closing it is final for that version. */
export function UpdateBanner() {
  const t = useTranslation();
  const { update, dismiss } = useUpdateNotice();
  if (!update) return null;

  return (
    <aside aria-label={t('update.title', { version: update.version })} className="update">
      <ArrowUpCircle size={22} />
      <p>
        <b>{t('update.title', { version: update.version })}</b> {update.changes.join(' • ')}
      </p>
      <button type="button" className="open" onClick={() => openExternalLink('releases').catch(console.error)}>{t('update.open')}</button>
      <button type="button" onClick={() => { focusScreen(); dismiss(); }} aria-label={t('update.dismiss')} title={t('update.dismiss')}><X size={19} /></button>
    </aside>
  );
}
