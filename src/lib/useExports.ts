import { useCallback, useEffect, useState } from 'react';
import { convertFileSrc } from '@tauri-apps/api/core';
import { copyExport, exportPicture, loadHistory, type HistoryEntry } from './tauri';

/** The finished videos and, a moment later, a small picture of each. */
export function useExports(refreshOn?: unknown) {
  const [items, setItems] = useState<HistoryEntry[] | null>(null);
  const [pictures, setPictures] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setItems(await loadHistory());
      setError(null);
    } catch (problem) {
      setItems([]);
      setError(problem instanceof Error ? problem.message : String(problem));
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh, refreshOn]);

  useEffect(() => {
    if (!items) return;
    let gone = false;
    // One at a time: each may start FFmpeg, and the list is already useful without them.
    void (async () => {
      for (const item of items) {
        if (gone) return;
        const picture = await exportPicture(item.outputPath).catch(() => null);
        if (picture && !gone) setPictures((current) => ({ ...current, [item.id]: convertFileSrc(picture) }));
      }
    })();
    return () => {
      gone = true;
    };
  }, [items]);

  return { items, setItems, pictures, error, refresh };
}

/** Copies a finished video and keeps which one it was, for the mark on the button. */
export function useCopy() {
  const [copied, setCopied] = useState<{ path: string; ok: boolean } | null>(null);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(null), 2400);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const copy = useCallback((path: string) => {
    copyExport(path)
      .then(() => setCopied({ path, ok: true }))
      .catch((error) => {
        console.warn('Could not copy the video', error);
        setCopied({ path, ok: false });
      });
  }, []);
  return { copied, copy };
}
