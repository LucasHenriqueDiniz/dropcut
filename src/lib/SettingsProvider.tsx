import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type PropsWithChildren } from 'react';
import { getSettings, saveSettings, type AppSettings } from './tauri';
import { SETTINGS_SAVED } from './useUpdateNotice';

export const DEFAULT_SETTINGS: AppSettings = {
  default_output: 'same_folder',
  default_format: 'original',
  keep_audio_default: true,
  default_preset_id: 'discord-free-20',
  auto_open_output_folder: false,
  output_filename_template: '{target}mb_{name}',
  timeline_thumbnail_count: 12,
  locale: '',
  check_updates: true,
  copy_when_done: true,
  menu_preset_id: 'discord-free-20',
};

type SettingsContextValue = {
  settings: AppSettings;
  /** False until the file has been read: the defaults above are only a placeholder. */
  loaded: boolean;
  /** Shows the change at once and writes it. Resolves to whether it was written. */
  change: (patch: Partial<AppSettings>) => Promise<boolean>;
};

const SettingsContext = createContext<SettingsContextValue | null>(null);

export function SettingsProvider({ children }: PropsWithChildren) {
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [loaded, setLoaded] = useState(false);
  const writing = useRef<Promise<unknown>>(Promise.resolve());

  useEffect(() => {
    getSettings()
      .then((value) => setSettings((current) => ({ ...current, ...value })))
      .catch((error) => console.error('Failed to load the settings', error))
      .finally(() => setLoaded(true));
  }, []);

  const change = useCallback((patch: Partial<AppSettings>) => {
    setSettings((current) => ({ ...current, ...patch }));
    // One at a time, each on top of what is in the file: the language is written
    // by another part of the app.
    const written = writing.current.then(async () => {
      await saveSettings({ ...DEFAULT_SETTINGS, ...(await getSettings()), ...patch });
      window.dispatchEvent(new Event(SETTINGS_SAVED));
      return true;
    }).catch((error) => {
      console.error('Failed to save the settings', error);
      return false;
    });
    writing.current = written;
    return written;
  }, []);

  const value = useMemo(() => ({ settings, loaded, change }), [settings, loaded, change]);
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings() {
  const value = useContext(SettingsContext);
  if (!value) throw new Error('useSettings must be used inside SettingsProvider');
  return value;
}
