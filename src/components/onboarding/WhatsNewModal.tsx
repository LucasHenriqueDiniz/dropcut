import { Check } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { useTranslation } from '../../lib/locale';
import type { ReleaseNote } from '../../lib/releaseNotes';

type Props = {
  open: boolean;
  notes: ReleaseNote[];
  onClose: () => void;
};

export function WhatsNewModal({ open, notes, onClose }: Props) {
  const t = useTranslation();
  if (notes.length === 0) return null;
  const title = t('whatsNew.title', { version: notes[0].version });

  return (
    <Modal open={open} label={title} describedBy="news" onClose={onClose} className="wide">
      <h2>{title}</h2>
      <div id="news" className="news">
        {notes.map((note) => (
          <section key={note.version}>
            {notes.length > 1 && <h3>{note.version}</h3>}
            <ul>{note.highlights.map((highlight) => <li key={highlight}><Check size={20} />{t(highlight)}</li>)}</ul>
          </section>
        ))}
      </div>
      <div className="row"><button type="button" className="main" onClick={onClose}>{t('whatsNew.gotIt')}</button></div>
    </Modal>
  );
}
