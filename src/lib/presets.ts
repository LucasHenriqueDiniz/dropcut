import type { TranslateFn, TranslationKey } from './i18n';

export type ClipPresetId = string;

/**
 * A preset is a named size target and nothing else.
 *
 * Resolution, frame rate, audio bitrate and encoder used to live here, and that
 * was the bug: each one competed with the size the app promises to hit. They
 * are derived from the target in Rust now (`quality.rs`).
 */
export type ClipPreset = {
  id: ClipPresetId;
  label: string;
  targetMiB: number;
  visible: boolean;
  description: string;
};

export type OutputFormat = 'original' | 'landscape' | 'vertical';

/**
 * Discord counts in MiB and takes 20 for free, 50 with Nitro Basic and 1024 with
 * Nitro (checked on 2026-12-25). 500 MB stays below the last one on purpose: the
 * export of a file near 1 GB has never been tried with a Nitro account.
 * https://docs.discord.com/developers/reference#uploading-files
 */
export const DEFAULT_PRESETS: ClipPreset[] = [
  { id: 'discord-free', label: '10 MB', targetMiB: 10, visible: true, description: '' },
  { id: 'discord-free-20', label: '20 MB', targetMiB: 20, visible: true, description: 'Discord Free' },
  { id: 'discord-nitro', label: '50 MB', targetMiB: 50, visible: true, description: 'Nitro Basic' },
  { id: 'discord-nitro-max', label: '500 MB', targetMiB: 500, visible: true, description: 'Nitro' },
];

export const PRESETS = Object.fromEntries(DEFAULT_PRESETS.map((preset) => [preset.id, preset])) as Record<string, ClipPreset>;

/** The size of the first line of the right-click menu. Mirrors `main_preset` in `presets.rs`. */
export function mainPreset(presets: ClipPreset[], wantedId: string): ClipPreset | undefined {
  const shown = presets.filter((preset) => preset.visible);
  return shown.find((preset) => preset.id === wantedId) ?? shown[0] ?? presets[0];
}

export const bySize = (a: ClipPreset, b: ClipPreset) => a.targetMiB - b.targetMiB;

/** Who takes a file of this size on Discord. */
export function discordLimit(targetMiB: number): 'any' | 'basic' | 'nitro' | 'nobody' {
  if (targetMiB <= 20) return 'any';
  if (targetMiB <= 50) return 'basic';
  return targetMiB <= 1024 ? 'nitro' : 'nobody';
}

const WHO: Record<ReturnType<typeof discordLimit>, TranslationKey> = { any: 'sizes.whoAny', basic: 'sizes.whoBasic', nitro: 'sizes.whoNitro', nobody: 'sizes.whoNobody' };
/** What older versions wrote when nobody typed a description. */
const EMPTY_NOTES = ['', 'Custom preset', 'Preset personalizado', 'Ajuste personalizado'];

/** The words under the number. The ones that came with DropCut follow the language. */
export function presetNote(preset: ClipPreset, t: TranslateFn): string {
  const isOriginal = PRESETS[preset.id]?.description === preset.description && PRESETS[preset.id].targetMiB === preset.targetMiB;
  if (isOriginal && preset.id === 'discord-free') return t('sizes.light');
  if (isOriginal && preset.id === 'discord-free-20') return t('sizes.free');
  return EMPTY_NOTES.includes(preset.description) ? t(WHO[discordLimit(preset.targetMiB)]) : preset.description;
}

export const createPresetId = () => `custom-${Date.now()}-${Math.random().toString(16).slice(2)}`;

/**
 * Older builds baked the size safety margin into the stored target — the
 * built-in "10 MB" preset was saved as 9.75 and "50 MB" as 48. The margin is
 * applied in Rust now, so those values were being discounted twice, costing
 * quality and making the label lie.
 *
 * Only a value just *under* its built-in default is treated as a baked margin;
 * a deliberately different size (an 8 MB "10 MB" preset) is left alone.
 */
function repairBakedMargin(preset: ClipPreset): number {
  const builtin = PRESETS[preset.id];
  if (!builtin || !Number.isFinite(preset.targetMiB)) return preset.targetMiB;
  const ratio = preset.targetMiB / builtin.targetMiB;
  return ratio >= 0.9 && ratio < 1 ? builtin.targetMiB : preset.targetMiB;
}

/**
 * Brings a stored preset list up to date: repairs legacy targets and adds
 * built-in presets introduced after the file was written. Without the second
 * part, an existing user never saw the 20 MB and 500 MB defaults — and their
 * context menu only ever offered the two presets they already had.
 */
export function migratePresets(stored: ClipPreset[]): ClipPreset[] {
  const migrated = stored.map((preset) => normalizePreset({
    ...preset,
    targetMiB: repairBakedMargin(preset),
    description: repairDiscordLabel(preset),
  }));
  const known = new Set(migrated.map((preset) => preset.id));
  const missing = DEFAULT_PRESETS.filter((preset) => !known.has(preset.id));
  return [...migrated, ...missing].sort((a, b) => a.targetMiB - b.targetMiB);
}

/** Discord raised its free limit from 10 to 20 MB in August 2026. */
function repairDiscordLabel(preset: ClipPreset): string {
  return preset.id === 'discord-free' && preset.description === 'Discord Free' ? '' : preset.description;
}

/** Presets saved by older versions carry quality fields that no longer exist. */
export function normalizePreset(preset: ClipPreset): ClipPreset {
  const targetMiB = Number.isFinite(preset.targetMiB) ? Math.min(Math.max(preset.targetMiB, 1), 20000) : 10;
  return {
    id: preset.id,
    label: preset.label?.trim() || `${Math.round(targetMiB)} MB`,
    targetMiB,
    visible: preset.visible ?? true,
    description: preset.description ?? '',
  };
}
