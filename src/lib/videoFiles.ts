import type { TranslateFn } from './i18n';

/** Same list as `ACCEPTED_VIDEO_EXTENSIONS` in `video_probe.rs`; a Rust test keeps the two equal. */
export const ACCEPTED_VIDEO_EXTENSIONS = [
  'mp4', 'mov', 'mkv', 'webm', 'avi', 'wmv', 'm4v', 'mpg', 'mpeg', 'ts', 'mts', 'm2ts', 'flv', '3gp',
] as const;

export const ACCEPTED_VIDEO_DESCRIPTION = ACCEPTED_VIDEO_EXTENSIONS.join(', ').toUpperCase();

export function isAcceptedVideoPath(path: string) {
  const fileName = path.split(/[\\/]/).pop() ?? path;
  const extension = fileName.includes('.') ? fileName.split('.').pop()?.toLowerCase() : undefined;

  return extension ? ACCEPTED_VIDEO_EXTENSIONS.includes(extension as (typeof ACCEPTED_VIDEO_EXTENSIONS)[number]) : false;
}

export function unsupportedVideoMessage(t: TranslateFn) {
  return t('videoFiles.unsupported', { formats: ACCEPTED_VIDEO_DESCRIPTION });
}
