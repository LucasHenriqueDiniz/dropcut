import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type { Batch, ExportProgress } from './exportProgress';
import type { VideoMetadata, EncodeRequest } from './video';
import type { ClipPreset, OutputFormat } from './presets';

export type HistoryEntry = {
  id: string;
  createdAt: string;
  inputPath: string;
  outputPath: string;
  inputSizeBytes: number;
  outputSizeBytes: number;
  compressionRatio: number;
  durationSeconds: number;
};

export const probeVideo = (inputPath: string) =>
  invoke<VideoMetadata>('probe_video', { inputPath });

export const startEncode = (request: EncodeRequest) =>
  invoke<void>('start_encode', { request });

export const cancelExport = () => invoke<boolean>('cancel_export');

export const suggestOutputPath = (inputPath: string, targetMib: number) =>
  invoke<string>('suggest_output_path', { inputPath, targetMib });

/** The windows of Windows that ask for a file. Nothing when the person gives up. */
export const askForVideo = (filterName: string, extensions: readonly string[]) =>
  invoke<string | null>('ask_for_video', { filterName, extensions });

export const askWhereToSave = (filterName: string, suggested: string) =>
  invoke<string | null>('ask_where_to_save', { filterName, suggested });

export const generateVideoThumbnails = (inputPath: string, durationSeconds: number, thumbnailCount?: number) =>
  invoke<string[]>('generate_video_thumbnails', { inputPath, durationSeconds, thumbnailCount });

export const listenToExportProgress = (callback: (progress: ExportProgress) => void) =>
  listen<ExportProgress>('encode-progress', (event) => {
    callback(event.payload);
  });

/// What the size target actually buys for this clip, so the UI can show it
/// instead of asking the user to pick numbers that fight the target.
export type EncodeEstimate = {
  fits: boolean;
  videoKbps: number;
  audioKbps: number;
  height: number;
  fps: number;
  smallestBytes: number;
  /** Target that would have kept the sound, so a mute warning can suggest one. */
  audioNeedsMib: number;
};

export const estimateExport = (
  targetMib: number,
  durationSeconds: number,
  keepAudio: boolean,
  source: Picture,
  format: OutputFormat,
) =>
  invoke<EncodeEstimate>('estimate_export', {
    targetMib,
    durationSeconds,
    // A silent clip has no sound to lose, so it must not raise the mute warning.
    keepAudio: keepAudio && source.has_audio,
    sourceWidth: source.width,
    sourceHeight: source.height,
    sourceFps: source.fps,
    format,
  });

type Picture = Pick<VideoMetadata, 'width' | 'height' | 'fps' | 'has_audio'>;

/** How many seconds fit in this size and still come out with each of these heights. */
export const longestClips = (targetMib: number, heights: number[], keepAudio: boolean, source: Picture, format: OutputFormat) =>
  invoke<number[]>('longest_clips', {
    targetMib,
    heights,
    keepAudio: keepAudio && source.has_audio,
    sourceWidth: source.width,
    sourceHeight: source.height,
    sourceFps: source.fps,
    format,
  });

/** The video "Open in the editor" was clicked on. Only the first call gets it. */
export const takeOpenedVideo = () => invoke<string | null>('take_opened_video');

/** Without taking the keyboard from what the person is doing. */
export const showSmallWindow = () => invoke<void>('show_small_window');
export const getBatch = () => invoke<Batch>('get_batch');
export const cancelBatch = () => invoke<void>('cancel_batch');
/** Resolves to whether the window may close: another file may have come in. */
export const closeBatch = () => invoke<boolean>('close_batch');
/** Tries the videos that failed again. */
export const retryBatch = () => invoke<boolean>('retry_batch');
export const batchPicture = (index: number) => invoke<string>('batch_picture', { index });
/** Follows the mouse with the finished videos. Resolves to whether somebody took them. */
export const dragBatch = () => invoke<boolean>('drag_batch');
/** Opens the window of the app with one of these videos, to cut it. */
export const openInEditor = (index: number) => invoke<void>('open_in_editor', { index });
export const listenToBatch = (callback: (batch: Batch) => void) =>
  listen<Batch>('batch', (event) => callback(event.payload));

export type AppSettings = {
  default_output: string;
  default_format: string;
  keep_audio_default: boolean;
  default_preset_id: string;
  auto_open_output_folder: boolean;
  output_filename_template: string;
  timeline_thumbnail_count: number;
  locale: string;
  check_updates: boolean;
  copy_when_done: boolean;
  menu_preset_id: string;
};

export const getSettings = () => invoke<AppSettings>('get_settings');
export const saveSettings = (settings: AppSettings) => invoke<void>('save_settings', { settings });

export const loadPresets = () => invoke<ClipPreset[]>('load_presets');
export const savePresets = (presets: ClipPreset[]) => invoke<void>('save_presets', { presets });
/** Resolves to whether the menu is there now. The choice is kept between launches. */
export const setContextMenu = (enabled: boolean) => invoke<boolean>('set_context_menu', { enabled });
export const isContextMenuInstalled = () => invoke<boolean>('is_context_menu_installed');
export const openExportFolder = (outputPath: string) => invoke<void>('open_export_folder', { outputPath });
/** Puts a finished video on the clipboard again, ready for Ctrl+V. */
export const copyExport = (outputPath: string) => invoke<void>('copy_export', { outputPath });
/** Resolves to the path of a small picture of a finished video. */
export const exportPicture = (outputPath: string) => invoke<string>('export_picture', { outputPath });
export type Health = Record<'ffmpeg' | 'ffprobe', { found: boolean }>;
export const checkHealth = () => invoke<Health>('check_health');
export const loadHistory = () => invoke<HistoryEntry[]>('load_history');
export const clearHistory = () => invoke<void>('clear_history');
export const openExternalLink = (kind: 'donate' | 'github' | 'releases') => invoke<void>('open_external_link', { kind });
