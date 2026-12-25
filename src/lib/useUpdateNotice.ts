import { useEffect, useState } from 'react';
import { getVersion } from '@tauri-apps/api/app';
import { useLocale } from './locale';
import { getSettings } from './tauri';
import { checkForUpdate, dismissUpdate, type Update } from './updates';

/** Sent by the settings page, so turning the notice off hides it at once. */
export const SETTINGS_SAVED = 'dropcut:settings-saved';

/** The newer version to announce, or null. Silent when the user turned it off. */
export function useUpdateNotice(): { update: Update | null; dismiss: () => void } {
  const { locale } = useLocale();
  const [update, setUpdate] = useState<Update | null>(null);

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      const { check_updates: enabled } = await getSettings();
      if (!enabled) return null;
      return checkForUpdate({ currentVersion: await getVersion(), locale, store: window.localStorage });
    };
    const refresh = () => {
      run()
        .then((found) => {
          if (!cancelled) setUpdate(found);
        })
        .catch((error) => console.warn('Could not look for a new version', error));
    };
    refresh();
    window.addEventListener(SETTINGS_SAVED, refresh);
    return () => {
      cancelled = true;
      window.removeEventListener(SETTINGS_SAVED, refresh);
    };
  }, [locale]);

  const dismiss = () => {
    if (update) dismissUpdate(window.localStorage, update.version);
    setUpdate(null);
  };

  return { update, dismiss };
}
