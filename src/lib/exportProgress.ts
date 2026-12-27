import type { TranslateFn, TranslationKey } from './i18n';

/** Mirrors `ExportProgress` in `video_encode.rs`. */
export type ExportState = 'queued' | 'encoding' | 'adjusting' | 'done' | 'error' | 'cancelled';

export type ExportResult = {
  outputPath: string;
  outputBytes: number;
  targetBytes: number;
  /** Whether it is on the clipboard, ready for Ctrl+V. */
  copied: boolean;
  /** The video already fitted, so nothing was compressed. */
  untouched: boolean;
};

/** What every command rejects with. The code is translated; the message is not. */
export type AppError = {
  code: string;
  message: string;
};

export type ExportProgress = {
  state: ExportState;
  progress: number;
  result: ExportResult | null;
  error: AppError | null;
};

/** One video of the small window. Mirrors `Item` in `batch.rs`. */
export type BatchItem = {
  name: string;
  inputBytes: number;
  /** Null until its turn comes. */
  targetBytes: number | null;
  progress: ExportProgress;
};

/** A higher revision is a later picture of the same list. */
export type Batch = { revision: number; items: BatchItem[] };

export const isOverTarget = (result: ExportResult) => result.outputBytes > result.targetBytes;

export const STARTING: ExportProgress = { state: 'encoding', progress: 0, result: null, error: null };

export const isRunning = (state: ExportState) =>
  state === 'queued' || state === 'encoding' || state === 'adjusting';

export function toAppError(error: unknown): AppError {
  if (typeof error === 'object' && error !== null && 'code' in error && 'message' in error) {
    return error as AppError;
  }
  return { code: 'other', message: error instanceof Error ? error.message : String(error) };
}

export function failedWith(error: unknown): ExportProgress {
  return { state: 'error', progress: 0, result: null, error: toAppError(error) };
}

const TRANSLATED_ERRORS = [
  'fileNotFound',
  'ffmpegMissing',
  'probeTimeout',
  'unsupportedFile',
  'noVideoStream',
  'unknownDuration',
  'replacesSource',
  'busy',
  'diskFull',
  'folderMissing',
  'writeDenied',
  'fileWindow',
] as const;

/** Plain words for the errors people can act on, and the raw message for the rest. */
export function errorText(t: TranslateFn, error: AppError): string {
  const known = TRANSLATED_ERRORS.find((code) => code === error.code);
  return known ? t(`errors.${known}` satisfies TranslationKey) : error.message;
}
