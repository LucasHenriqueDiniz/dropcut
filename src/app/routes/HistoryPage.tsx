import { useState } from 'react';
import { RefreshCw, Trash2, TriangleAlert } from 'lucide-react';
import { PageTitle } from '../../components/layout/PageTitle';
import { CopyButton, FolderButton, when } from '../../components/workspace/Home';
import { Sleeper } from '../../components/workspace/Skater';
import { fileName, formatBytes, formatLength, shortName } from '../../lib/format';
import { clearHistory } from '../../lib/tauri';
import { useCopy, useExports } from '../../lib/useExports';
import { useLocale } from '../../lib/locale';

export function HistoryPage() {
  const { locale, t } = useLocale();
  const { items, setItems, pictures, error, refresh } = useExports();
  const { copied, copy } = useCopy();
  const [clearing, setClearing] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const count = items?.length ?? 0;
  const saved = formatBytes(items?.reduce((sum, item) => sum + Math.max(0, item.inputSizeBytes - item.outputSizeBytes), 0) ?? 0, locale);

  const clear = async () => {
    setClearing(true);
    try {
      await clearHistory();
      setItems([]);
      setProblem(null);
    } catch (reason) {
      setProblem(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setClearing(false);
    }
  };

  const fullDate = (value: string) => {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? t('history.unknownDate') : new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
  };

  return (
    <main className="page">
      <PageTitle title={t('nav.history')} badge={copied && <em className={copied.ok ? '' : 'bad'}>{t(copied.ok ? 'home.copied' : 'home.copyFailed')}</em>}>
        <button type="button" className="quiet" onClick={() => void refresh()}><RefreshCw size={18} />{t('history.refresh')}</button>
        <button type="button" className="quiet" disabled={count === 0 || clearing} onClick={() => void clear()}><Trash2 size={18} />{t('history.clear')}</button>
      </PageTitle>
      {count > 0 && <p className="intro">{t(count === 1 ? 'history.summaryOne' : 'history.summary', { count, saved })} {t('history.limit')}</p>}
      {(error ?? problem) && <p role="alert" className="trouble"><TriangleAlert size={20} />{error ?? problem}</p>}

      {!items && (
        <ul className="videos" role="status" aria-label={t('history.loading')}>
          {[0, 1, 2, 3, 4, 5].map((index) => <li key={index} className="skeleton"><i /><p><b /><span /></p></li>)}
        </ul>
      )}
      {items && count === 0 && <div className="nothing"><Sleeper /><b>{t('home.emptyTitle')}</b><p>{t('home.emptyBody')}</p></div>}
      {items && count > 0 && (
        <ul className="videos">
          {items.map((item) => (
            <li key={item.id}>
              <div className="shot">{pictures[item.id] ? <img src={pictures[item.id]} alt="" draggable={false} /> : <i />}<span>{formatLength(item.durationSeconds)}</span></div>
              <div className="about-it">
                <h2 title={item.outputPath}>{shortName(item.outputPath)}</h2>
                <p><b>{t('history.change', { from: formatBytes(item.inputSizeBytes, locale), to: formatBytes(item.outputSizeBytes, locale) })}</b>{item.compressionRatio >= 0.01 && <em>{t('history.smaller', { percent: Math.round(item.compressionRatio * 100) })}</em>}</p>
                <p title={item.inputPath}><time dateTime={item.createdAt} title={fullDate(item.createdAt)}>{when(item.createdAt, locale) ?? t('history.unknownDate')}</time>. {t('history.source', { name: fileName(item.inputPath) })}</p>
              </div>
              <CopyButton item={item} copied={copied} onCopy={copy} />
              <FolderButton item={item} />
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
