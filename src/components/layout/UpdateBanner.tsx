import { ArrowUpCircle, X } from 'lucide-react';
import { useUpdateNotice } from '../../lib/useUpdateNotice';
import { useTranslation } from '../../lib/locale';
import { openExternalLink } from '../../lib/tauri';

/** One line under the title bar. It never covers the work, and closing it is final for that version. */
export function UpdateBanner() {
  const t = useTranslation();
  const { update, dismiss } = useUpdateNotice();
  if (!update) return null;

  return (
    <aside aria-label={t('update.title', { version: update.version })} className="flex shrink-0 items-center gap-3 border-b border-[#4fc3a1]/25 bg-[#0f2a24] py-1.5 pl-4 pr-2 text-xs text-slate-100">
      <ArrowUpCircle size={16} className="shrink-0 text-[#4fc3a1]" />
      <p className="min-w-0 flex-1 leading-relaxed">
        <strong className="mr-2 font-semibold">{t('update.title', { version: update.version })}</strong>
        <span className="text-slate-300">{update.changes.join(' • ')}</span>
      </p>
      <button
        type="button"
        onClick={() => openExternalLink('releases').catch(console.error)}
        className="h-7 shrink-0 rounded-md bg-[#4fc3a1] px-3 font-semibold text-[#07130f] transition hover:bg-[#6ed6b7]"
      >
        {t('update.open')}
      </button>
      <button
        type="button"
        onClick={dismiss}
        aria-label={t('update.dismiss')}
        title={t('update.dismiss')}
        className="grid size-7 shrink-0 place-items-center rounded-md text-slate-300 transition hover:bg-white/10 hover:text-white"
      >
        <X size={14} />
      </button>
    </aside>
  );
}
