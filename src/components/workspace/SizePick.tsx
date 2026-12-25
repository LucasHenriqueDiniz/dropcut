import { Plus } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { Choices } from '../ui/Choices';
import { presetNote, type ClipPreset } from '../../lib/presets';
import { useTranslation } from '../../lib/locale';

type Props = { presets: ClipPreset[]; value: string; onChange: (id: string) => void };

export function SizePick({ presets, value, onChange }: Props) {
  const t = useTranslation();
  const frame = useRef<HTMLDivElement>(null);

  // With many sizes the row scrolls, and the chosen one has to be in sight.
  useEffect(() => {
    frame.current?.querySelector('[aria-checked=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [value, presets.length]);

  return (
    <div className="pick" ref={frame}>
      <Choices
        label={t('editor.size')}
        className="sizes"
        value={value}
        onChange={onChange}
        choices={presets.map((preset) => ({ value: preset.id, content: <><b>{preset.label}</b><span>{presetNote(preset, t)}</span></> }))}
      />
      <Link to="/sizes" className="more" aria-label={t('editor.otherSize')} title={t('editor.otherSize')}><Plus size={20} /></Link>
    </div>
  );
}
