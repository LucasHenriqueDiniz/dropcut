import { ArrowLeft } from 'lucide-react';
import type { PropsWithChildren, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useFocusOnArrival } from '../../lib/focus';
import { useTranslation } from '../../lib/locale';

/** The top of the screens that are not the workspace: the way back, the name and what goes beside it. */
export function PageTitle({ title, badge, children }: PropsWithChildren<{ title: string; badge?: ReactNode }>) {
  const t = useTranslation();
  useFocusOnArrival();
  return (
    <header className="title">
      <Link to="/" aria-label={t('nav.back')} title={t('nav.back')}><ArrowLeft size={26} /></Link>
      <h1 tabIndex={-1} data-screen-start>{title}</h1>
      <span role="status">{badge}</span>
      <div>{children}</div>
    </header>
  );
}
