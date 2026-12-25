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

export const formatBytes = (bytes: number) => {
  if (!Number.isFinite(bytes)) return '-';
  const mb = bytes / (1024 * 1024);
  return `${mb.toFixed(2)} MB`;
};
