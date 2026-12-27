import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { flushSync } from 'react-dom';
import { Crown, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { PageTitle } from '../../components/layout/PageTitle';
import { Switch } from '../../components/ui/Switch';
import { formatLength } from '../../lib/format';
import { morph } from '../../lib/morph';
import { bySize, createPresetId, mainPreset, presetNote, type ClipPreset } from '../../lib/presets';
import { usePresets } from '../../lib/PresetProvider';
import { useSettings } from '../../lib/SettingsProvider';
import { useTranslation } from '../../lib/locale';
import { longestClips } from '../../lib/tauri';

const HEIGHTS = [1080, 720, 432];
/** What a phone or a game records. */
const TYPICAL = { width: 1920, height: 1080, fps: 60, has_audio: true };
/** `longest_clip` in `quality.rs` stops looking here. */
const LONGEST = 12 * 3600;

/** How much video fits in this size, as strips of film. */
function Capacity({ preset }: { preset: ClipPreset }) {
  const t = useTranslation();
  const [seconds, setSeconds] = useState<number[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    longestClips(preset.targetMiB, HEIGHTS, true, TYPICAL, 'original')
      .then((value) => {
        if (!cancelled) setSeconds(value);
      })
      .catch((error) => console.error('Failed to work out how much fits', error));
    return () => {
      cancelled = true;
    };
  }, [preset.targetMiB]);

  const longest = seconds?.at(-1) || 1;
  return (
    <section className="capacity" aria-live="polite" aria-busy={!seconds}>
      <h2>{t('sizes.fits', { size: preset.label })}</h2>
      <dl>
        {HEIGHTS.map((height, index) => {
          const value = seconds?.[index] ?? 0;
          const length = formatLength(value);
          return (
            <div key={height} style={{ '--w': Math.max(0.06, value / longest) } as CSSProperties}>
              <dt>{height}p</dt>
              <dd><i />{seconds && <b>{value >= LONGEST ? t('sizes.moreThan', { time: length }) : length}</b>}</dd>
            </div>
          );
        })}
      </dl>
      <p>{t('sizes.auto')}</p>
    </section>
  );
}

type Draft = { target: string; label: string; description: string };
const EMPTY: Draft = { target: '', label: '', description: '' };

/** The same form makes a new size and changes one that exists. */
function SizeForm({ editing, onSave, onCancel }: { editing: ClipPreset | null; onSave: (preset: ClipPreset) => void; onCancel: () => void }) {
  const t = useTranslation();
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const number = useRef<HTMLInputElement>(null);
  const target = Math.round(Number(draft.target));
  const isValid = target >= 1 && target <= 20_000;
  const set = (patch: Partial<Draft>) => setDraft((current) => ({ ...current, ...patch }));

  useEffect(() => {
    setDraft(editing ? { target: String(editing.targetMiB), label: editing.label === `${editing.targetMiB} MB` ? '' : editing.label, description: editing.description } : EMPTY);
    if (editing) number.current?.focus();
  }, [editing]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!isValid) return;
    onSave({
      id: editing?.id ?? createPresetId(),
      targetMiB: target,
      label: draft.label.trim() || `${target} MB`,
      description: draft.description.trim(),
      visible: editing?.visible ?? true,
    });
    setDraft(EMPTY);
  };

  return (
    <section>
      <h2>{editing ? t('sizes.edit', { name: editing.label }) : t('sizes.newTitle')}</h2>
      <form className="own" onSubmit={submit}>
        <label className="number"><input ref={number} type="number" min={1} max={20_000} value={draft.target} placeholder="100" aria-label={t('sizes.number')} onChange={(event) => set({ target: event.target.value })} />MB</label>
        <label><span>{t('sizes.name')}</span><input value={draft.label} maxLength={40} placeholder={isValid ? `${target} MB` : '100 MB'} onChange={(event) => set({ label: event.target.value })} /></label>
        <label><span>{t('sizes.note')}</span><input value={draft.description} maxLength={60} placeholder={isValid ? presetNote({ id: '', label: '', targetMiB: target, visible: true, description: '' }, t) : ''} onChange={(event) => set({ description: event.target.value })} /></label>
        <div className="row">
          {editing && <button type="button" className="second" onClick={onCancel}>{t('common.cancel')}</button>}
          <button type="submit" className="main" disabled={!isValid}>{editing ? t('common.save') : <><Plus size={22} />{t('sizes.create')}</>}</button>
        </div>
      </form>
    </section>
  );
}

export function SizesPage() {
  const t = useTranslation();
  const { presets, addPreset, updatePreset, deletePreset, resetPresets } = usePresets();
  const { settings, change } = useSettings();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const list = useRef<HTMLUListElement>(null);

  const main = mainPreset(presets, settings.menu_preset_id);
  const inLine = main ? [main, ...presets.filter((preset) => preset.id !== main.id).sort(bySize)] : [];
  const selected = presets.find((preset) => preset.id === selectedId) ?? main;
  const editing = presets.find((preset) => preset.id === editingId) ?? null;

  // What the keyboard is on goes away with each of these, so it goes on from the size itself.
  const focusSize = (id: string | undefined, part = '.crate') => list.current?.querySelector<HTMLElement>(`[data-size="${id}"] ${part}`)?.focus();

  const save = (preset: ClipPreset) => {
    flushSync(() => {
      if (editing) updatePreset(editing.id, preset);
      else addPreset(preset);
      setSelectedId(preset.id);
      setEditingId(null);
    });
    focusSize(preset.id);
  };

  const makeMain = (preset: ClipPreset) => {
    focusSize(preset.id);
    morph(() => void change({ menu_preset_id: preset.id }));
  };

  const remove = (preset: ClipPreset) => {
    const index = inLine.indexOf(preset);
    focusSize((inLine[index + 1] ?? inLine[index - 1])?.id);
    deletePreset(preset.id);
    if (editingId === preset.id) setEditingId(null);
  };

  const cancelEdit = () => {
    focusSize(editingId ?? undefined, '.edit');
    setEditingId(null);
  };

  return (
    <main className="page">
      <PageTitle title={t('nav.sizes')}>
        <button type="button" className="quiet" onClick={() => { resetPresets(); setEditingId(null); }}><RotateCcw size={18} />{t('sizes.reset')}</button>
      </PageTitle>
      <p className="intro">{t('sizes.intro')}</p>

      <ul ref={list} className="crates">
        {inLine.map((preset) => {
          const isMain = preset.id === main?.id;
          const isPlain = preset.label === `${preset.targetMiB} MB`;
          return (
            <li key={preset.id} data-size={preset.id} className={preset.id === selected?.id ? 'on' : ''} style={{ viewTransitionName: `size-${preset.id.replace(/\W/g, '-')}` }}>
              <button type="button" className="crate" aria-pressed={preset.id === selected?.id} onClick={() => setSelectedId(preset.id)}>
                {isMain && <em><Crown size={17} />{t('sizes.main')}</em>}
                {!isMain && !isPlain && <em>{preset.label}</em>}
                <b className={preset.targetMiB > 999 ? 'long' : ''}>{Math.round(preset.targetMiB)}</b><small>MB</small>
                <span>{presetNote(preset, t)}</span>
              </button>
              <Switch label={t('sizes.shown')} name={t('sizes.shownAria', { name: preset.label })} checked={preset.visible} onChange={(visible) => updatePreset(preset.id, { visible })} />
              <div className="tools">
                <button type="button" disabled={isMain || !preset.visible} aria-label={t('sizes.makeMainAria', { name: preset.label })} title={t('sizes.makeMain')} onClick={() => makeMain(preset)}><Crown size={19} /></button>
                <button type="button" className="edit" aria-label={t('sizes.edit', { name: preset.label })} title={t('sizes.edit', { name: preset.label })} onClick={() => setEditingId(preset.id)}><Pencil size={18} /></button>
                <button type="button" disabled={!preset.id.startsWith('custom-')} aria-label={t('sizes.remove', { name: preset.label })} title={t('sizes.remove', { name: preset.label })} onClick={() => remove(preset)}><Trash2 size={18} /></button>
              </div>
            </li>
          );
        })}
      </ul>

      <div className="floor">
        {selected && <Capacity preset={selected} />}
        <SizeForm editing={editing} onSave={save} onCancel={cancelEdit} />
      </div>
    </main>
  );
}
