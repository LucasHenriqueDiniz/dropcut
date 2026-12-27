import { useState } from 'react';
import { Plus, RefreshCw, Trash2, TriangleAlert } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { PageTitle } from '../../components/layout/PageTitle';
import { CopyButton, FolderButton, when } from '../../components/workspace/Home';
import { Savings, Town } from '../../components/Savings';
import { chooseVideo } from '../../lib/chooseVideo';
import { errorText, toAppError } from '../../lib/exportProgress';
import { focusScreen } from '../../lib/focus';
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
  const navigate = useNavigate();

  const count = items?.length ?? 0;
  /** With a few videos the drawing stands beside them, and with many it is a strip above. */
  const layout = count === 1 ? 'few one' : count < 5 ? 'few' : 'many';

  const clear = async () => {
    // The button turns off.
    focusScreen();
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

  const another = () => {
    chooseVideo(t).then((path) => {
      if (path) navigate('/', { state: { open: path } });
    }).catch((reason) => setProblem(errorText(t, toAppError(reason))));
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
      {count > 0 && <p className="intro">{t('history.limit')}</p>}
      {(error ?? problem) && <p role="alert" className="trouble"><TriangleAlert size={20} />{error ?? problem}</p>}

      {!items && (
        <ul className="videos" role="status" aria-label={t('history.loading')}>
          {[0, 1, 2, 3, 4, 5].map((index) => <li key={index} className="skeleton"><i /><p><b /><span /></p></li>)}
        </ul>
      )}
      {items && count === 0 && (
        <section className="savings none">
          <Town asleep />
          <div>
            <h2>{t('home.emptyTitle')}</h2>
            <p>{t('home.emptyBody')}</p>
            <button type="button" className="main" onClick={another}><Plus size={23} />{t('home.choose')}</button>
          </div>
        </section>
      )}
      {items && count > 0 && (
        <div className={`history ${layout}`}>
          <Savings items={items} pictures={pictures} />
          <ul className="videos">
            {items.map((item) => (
              <li key={item.id}>
                <div className="shot">{pictures[item.id] ? <img src={pictures[item.id]} alt="" draggable={false} /> : <i />}<span>{formatLength(item.durationSeconds)}</span></div>
                <div className="about-it">
                  <h2 title={item.inputPath}>{shortName(item.inputPath)}</h2>
                  <p><b>{t('history.change', { from: formatBytes(item.inputSizeBytes, locale), to: formatBytes(item.outputSizeBytes, locale) })}</b>{item.compressionRatio >= 0.01 && <em>{t('history.smaller', { percent: Math.round(item.compressionRatio * 100) })}</em>}</p>
                  <p title={item.outputPath}><time dateTime={item.createdAt} title={fullDate(item.createdAt)}>{when(item.createdAt, locale) ?? t('history.unknownDate')}</time>, {fileName(item.outputPath)}</p>
                </div>
                <CopyButton item={item} copied={copied} onCopy={copy} />
                <FolderButton item={item} />
              </li>
            ))}
            {(count < 5 || count % 2 === 1) && (
              <li className="another">
                <button type="button" onClick={another}>
                  <i><Plus size={26} /></i><b>{t('history.another')}</b>
                  <span aria-hidden><img src="/bench/cat.svg" alt="" draggable={false} /><img src="/bench/capybara.jpg" alt="" draggable={false} /></span>
                </button>
              </li>
            )}
          </ul>
        </div>
      )}
    </main>
  );
}
