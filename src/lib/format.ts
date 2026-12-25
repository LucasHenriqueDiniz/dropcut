import type { Locale } from './i18n';

export const formatSeconds = (value: number) => {
  const minutes = Math.floor(value / 60);
  const seconds = Math.floor(value % 60);
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
};

/** With hundredths, for the handles of the timeline: one frame is less than a tenth of a second. */
export const formatPreciseSeconds = (value: number) => {
  const hundredths = Math.round(value * 100);
  const minutes = Math.floor(hundredths / 6000);
  const seconds = Math.floor(hundredths / 100) % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}.${String(hundredths % 100).padStart(2, '0')}`;
};

/** The way people say it: "45 s", "1 min 20 s", "2 h 5 min". */
export function formatLength(value: number) {
  const seconds = Math.max(0, Math.round(value));
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 10 && seconds % 60) return `${minutes} min ${seconds % 60} s`;
  if (minutes < 60) return `${Math.round(seconds / 60)} min`;
  const hours = Math.floor(minutes / 60);
  return minutes % 60 ? `${hours} h ${minutes % 60} min` : `${hours} h`;
}

export const formatBytes = (bytes: number, locale: Locale) => {
  if (!Number.isFinite(bytes)) return '-';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) return `${(mb / 1024).toLocaleString(locale, { maximumFractionDigits: 1 })} GB`;
  return `${mb.toLocaleString(locale, { maximumFractionDigits: mb < 100 ? 1 : 0 })} MB`;
};

/** With hundredths, for a file that went over its limit by a hair. */
export const formatExactBytes = (bytes: number, locale: Locale) =>
  `${(bytes / (1024 * 1024)).toLocaleString(locale, { maximumFractionDigits: 2 })} MB`;

export const fileName = (path: string) => path.split(/[\\/]/).pop() || path;
/** Without the extension, for a list where every file is a video. */
export const shortName = (path: string) => fileName(path).replace(/\.[^.]+$/, '');
