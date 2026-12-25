import { open } from '@tauri-apps/plugin-dialog';
import type { TranslateFn } from './i18n';
import { ACCEPTED_VIDEO_EXTENSIONS } from './videoFiles';

/** The window of Windows to pick a video. Nothing when the person gives up. */
export async function chooseVideo(t: TranslateFn): Promise<string | null> {
  const path = await open({ multiple: false, filters: [{ name: t('home.videoFilter'), extensions: [...ACCEPTED_VIDEO_EXTENSIONS] }] });
  return typeof path === 'string' ? path : null;
}
