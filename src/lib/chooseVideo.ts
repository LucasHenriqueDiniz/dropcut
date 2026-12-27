import type { TranslateFn } from './i18n';
import { askForVideo } from './tauri';
import { ACCEPTED_VIDEO_EXTENSIONS } from './videoFiles';

/** The window of Windows to pick a video. Nothing when the person gives up. */
export const chooseVideo = (t: TranslateFn): Promise<string | null> => askForVideo(t('home.videoFilter'), ACCEPTED_VIDEO_EXTENSIONS);
