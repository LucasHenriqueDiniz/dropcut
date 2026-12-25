import type { EncodeEstimate } from './tauri';
import type { TranslationKey } from './i18n';
import type { VideoMetadata } from './video';

/** From "looks like the original" to "only good to show what happened". */
export type Level = 0 | 1 | 2 | 3;

export const LEVEL_WORDS: Record<Level, TranslationKey> = {
  0: 'editor.looksSame',
  1: 'editor.looksGood',
  2: 'editor.looksSoft',
  3: 'editor.looksRough',
};

/** Below this many bits for each pixel, even a full-size picture shows the compression. */
const CLEAN_BITS = 0.04;

/** How the export will look, in the four steps the screen shows. */
export function verdictLevel(plan: Pick<EncodeEstimate, 'height' | 'fps' | 'videoKbps'>, source: Pick<VideoMetadata, 'width' | 'height' | 'fps'>): Level {
  const [short, long] = [Math.min(source.width, source.height), Math.max(source.width, source.height)];
  const pixels = plan.height * plan.height * (short > 0 ? long / short : 16 / 9) * plan.fps;
  const isWhole = plan.height >= Math.min(short, 1080) && plan.fps >= Math.min(source.fps || 30, 60) * 0.9;
  if (isWhole && (plan.videoKbps * 1000) / pixels >= CLEAN_BITS) return 0;
  if (plan.height >= 720 || (isWhole && short < 720)) return 1;
  return plan.height >= 432 ? 2 : 3;
}
