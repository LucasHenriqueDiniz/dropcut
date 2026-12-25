import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { getVersion } from '@tauri-apps/api/app';
import { CheckCircle2, ExternalLink, HandHeart, RotateCcw, TriangleAlert, Wrench } from 'lucide-react';
import { PageTitle } from '../../components/layout/PageTitle';
import { Choices } from '../../components/ui/Choices';
import { Switch } from '../../components/ui/Switch';
import { WindowsMenu } from '../../components/WindowsMenu';
import { LOCALE_LABELS, SUPPORTED_LOCALES } from '../../lib/i18n';
import { useLocale } from '../../lib/locale';
import { mainPreset } from '../../lib/presets';
import { usePresets } from '../../lib/PresetProvider';
import { DEFAULT_SETTINGS, useSettings } from '../../lib/SettingsProvider';
import { checkHealth, isContextMenuInstalled, openExternalLink, setContextMenu, type AppSettings, type Health } from '../../lib/tauri';

/** Every key would write the file again. */
const TYPING_PAUSE_MS = 500;

export function SettingsPage() {
  const { locale, setLocale, t } = useLocale();
  const { presets } = usePresets();
  const { settings, loaded, change } = useSettings();
  const [health, setHealth] = useState<Health | null>(null);
  const [version, setVersion] = useState('');
  const [hasMenu, setHasMenu] = useState(true);
  const [badge, setBadge] = useState<{ text: string; ok: boolean } | null>(null);
  const [template, setTemplate] = useState(settings.output_filename_template);
  const typing = useRef(0);

  const shown = presets.filter((preset) => preset.visible);
  const main = mainPreset(presets, settings.menu_preset_id);
  const sizes = shown.map((preset) => ({ value: preset.id, content: preset.label.replace(/ MB$/, ''), name: preset.label }));

  useEffect(() => {
    checkHealth().then(setHealth).catch(console.error);
    getVersion().then(setVersion).catch(console.error);
    isContextMenuInstalled().then(setHasMenu).catch(console.error);
  }, []);
  useEffect(() => setTemplate(settings.output_filename_template), [loaded, settings.output_filename_template]);

  useEffect(() => {
    if (!badge) return;
    const timer = window.setTimeout(() => setBadge(null), 2200);
    return () => window.clearTimeout(timer);
  }, [badge]);

  const set = async (patch: Partial<AppSettings>) => {
    const written = await change(patch);
    setBadge({ text: t(written ? 'settings.saved' : 'settings.saveFailed'), ok: written });
  };

  const type = (value: string) => {
    setTemplate(value);
    window.clearTimeout(typing.current);
    typing.current = window.setTimeout(() => void set({ output_filename_template: value }), TYPING_PAUSE_MS);
  };

  const setMenu = async (enabled: boolean) => {
    try {
      const isThere = await setContextMenu(enabled);
      setHasMenu(isThere);
      setBadge(isThere === enabled ? { text: t('settings.saved'), ok: true } : { text: t('settings.menuFailed'), ok: false });
    } catch (error) {
      console.error('The right-click menu did not change', error);
      setBadge({ text: t('settings.menuFailed'), ok: false });
    }
  };

  const preview = (template.trim() || DEFAULT_SETTINGS.output_filename_template)
    .replaceAll('{target}', String(Math.round(main?.targetMiB ?? 20)))
    .replaceAll('{name}', t('menu.file').replace(/\.mp4$/, ''));
  const isBroken = health !== null && !(health.ffmpeg.found && health.ffprobe.found);

  return (
    <main className="page">
      <PageTitle title={t('nav.settings')} badge={badge && <em className={badge.ok ? '' : 'bad'}>{badge.text}</em>}>
        <button type="button" className="quiet" onClick={() => void set({ ...DEFAULT_SETTINGS, locale })}><RotateCcw size={18} />{t('settings.reset')}</button>
      </PageTitle>

      <div className="groups">
        <div>
          <section className="right-click">
            <h2>{t('settings.rightClick')}</h2>
            <Switch label={t('settings.menu')} note={t('settings.menuNote')} checked={hasMenu} onChange={(enabled) => void setMenu(enabled)} />
            <div className="line">
              <b>{t('settings.mainSize')}</b>
              <Choices label={t('settings.mainSize')} className="pills" value={main?.id ?? ''} choices={sizes} onChange={(menu_preset_id) => void set({ menu_preset_id })}><span>MB</span></Choices>
            </div>
            <WindowsMenu presets={presets} mainId={settings.menu_preset_id} on={hasMenu} />
            <div className="line">
              <p>{t('settings.menuHint')}</p>
              {hasMenu && <button type="button" className="quiet" onClick={() => void setMenu(true)}><Wrench size={17} />{t('settings.repair')}</button>}
            </div>
          </section>

          <section className="file-name">
            <h2>{t('settings.fileName')}</h2>
            <input className="text" value={template} maxLength={120} aria-label={t('settings.template')} aria-describedby="template-note" onChange={(event) => type(event.target.value)} />
            <p>{t('settings.templatePreview')} <b>{preview}.mp4</b></p>
            <p id="template-note">{t('settings.templateNote')}</p>
          </section>
        </div>
        <div>
          <section>
            <h2>{t('settings.whenDone')}</h2>
            <Switch label={t('settings.copyWhenDone')} note={t('settings.copyWhenDoneNote')} checked={settings.copy_when_done} onChange={(copy_when_done) => void set({ copy_when_done })} />
            <Switch label={t('settings.openFolder')} note={t('settings.openFolderNote')} checked={settings.auto_open_output_folder} onChange={(auto_open_output_folder) => void set({ auto_open_output_folder })} />
          </section>

          <section className="app">
            <h2>{t('settings.app')}</h2>
            <div className="line">
              <b>{t('settings.language')}</b>
              <Choices label={t('settings.language')} className="pills" value={locale} choices={SUPPORTED_LOCALES.map((value) => ({ value, content: LOCALE_LABELS[value].replace(/ \(.*/, ''), name: LOCALE_LABELS[value] }))} onChange={setLocale} />
            </div>
            <div className="line">
              <b>{t('settings.openingSize')}</b>
              <Choices label={t('settings.openingSize')} className="pills" value={settings.default_preset_id} choices={sizes} onChange={(default_preset_id) => void set({ default_preset_id })}><span>MB</span></Choices>
            </div>
            <Switch label={t('settings.keepSound')} note={t('settings.keepSoundNote')} checked={settings.keep_audio_default} onChange={(keep_audio_default) => void set({ keep_audio_default })} />
            <Switch label={t('settings.updates')} note={t('settings.updatesNote')} checked={settings.check_updates} onChange={(check_updates) => void set({ check_updates })} />
            <label className="line">
              <b>{t('settings.pictures')}</b>
              <span className="amount">
                <input
                  type="range"
                  min={6}
                  max={24}
                  value={settings.timeline_thumbnail_count}
                  aria-label={t('settings.pictures')}
                  style={{ '--at': `${((settings.timeline_thumbnail_count - 6) / 18) * 100}%` } as CSSProperties}
                  onChange={(event) => void set({ timeline_thumbnail_count: Number(event.target.value) })}
                />
                <b>{settings.timeline_thumbnail_count}</b>
              </span>
            </label>
            <footer className="about">
              {health && (isBroken
                ? <p role="alert" className="bad"><TriangleAlert size={18} />{t('errors.ffmpegMissing')}</p>
                : <p><CheckCircle2 size={18} />{t('settings.partsReady')}</p>)}
              {version && <p>{t('settings.version', { version })}</p>}
              <button type="button" className="quiet" onClick={() => openExternalLink('github').catch(console.error)}><ExternalLink size={17} />{t('settings.github')}</button>
              <button type="button" className="quiet" onClick={() => openExternalLink('donate').catch(console.error)}><HandHeart size={17} />{t('topBar.supportAria')}</button>
            </footer>
          </section>
        </div>
      </div>
    </main>
  );
}
