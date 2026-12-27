import type { TranslationKey } from './i18n';
import { compareVersions } from './updates';

/**
 * Release notes shown in the "what's new" modal after the app is updated.
 *
 * Add a new entry at the top for every released version. `version` must match
 * the version in `src-tauri/tauri.conf.json`, and each highlight is a
 * translation key so the notes follow the user's language.
 */
export type ReleaseNote = {
  version: string;
  highlights: TranslationKey[];
};

export const RELEASE_NOTES: ReleaseNote[] = [
  {
    version: '0.3.2',
    highlights: ['releaseNotes.v0_3_2_window', 'releaseNotes.v0_3_2_twice'],
  },
  {
    version: '0.3.1',
    highlights: ['releaseNotes.v0_3_1_keyboard', 'releaseNotes.v0_3_1_marks', 'releaseNotes.v0_3_1_reader', 'releaseNotes.v0_3_1_reload', 'releaseNotes.v0_3_1_menu'],
  },
  {
    version: '0.3.0',
    highlights: [
      'releaseNotes.v0_3_0_look',
      'releaseNotes.v0_3_0_menu',
      'releaseNotes.v0_3_0_many',
      'releaseNotes.v0_3_0_paste',
      'releaseNotes.v0_3_0_fits',
      'releaseNotes.v0_3_0_light',
    ],
  },
  {
    version: '0.2.3',
    highlights: ['releaseNotes.v0_2_3_untouched', 'releaseNotes.v0_2_3_quiet', 'releaseNotes.v0_2_3_installer'],
  },
  {
    version: '0.2.2',
    highlights: [
      'releaseNotes.v0_2_2_shortClips',
      'releaseNotes.v0_2_2_fullPicture',
      'releaseNotes.v0_2_2_safeFiles',
      'releaseNotes.v0_2_2_cancel',
      'releaseNotes.v0_2_2_contextMenu',
      'releaseNotes.v0_2_2_discord20',
      'releaseNotes.v0_2_2_updates',
    ],
  },
  {
    version: '0.1.3',
    highlights: [
      'releaseNotes.v0_1_3_exactSize',
      'releaseNotes.v0_1_3_autoQuality',
      'releaseNotes.v0_1_3_audio',
      'releaseNotes.v0_1_3_simplerPresets',
      'releaseNotes.v0_1_3_warnings',
    ],
  },
  {
    version: '0.1.2',
    highlights: [
      'releaseNotes.v0_1_2_languages',
      'releaseNotes.v0_1_2_contextMenu',
      'releaseNotes.v0_1_2_upgradeDataLoss',
      'releaseNotes.v0_1_2_dropNotice',
      'releaseNotes.v0_1_2_aspectRatio',
    ],
  },
];

/**
 * Notes for every version newer than `previousVersion` up to and including
 * `currentVersion`, newest first. Returns nothing when the user is not coming
 * from an older build.
 */
export function releaseNotesSince(previousVersion: string, currentVersion: string): ReleaseNote[] {
  return RELEASE_NOTES.filter(
    (note) =>
      compareVersions(note.version, previousVersion) > 0 &&
      compareVersions(note.version, currentVersion) <= 0
  ).sort((a, b) => compareVersions(b.version, a.version));
}
