import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type PropsWithChildren } from 'react';
import { STARTING, failedWith, isRunning, type ExportProgress } from './exportProgress';
import { cancelExport, listenToExportProgress, openExportFolder, startEncode } from './tauri';
import { useSettings } from './SettingsProvider';
import type { EncodeRequest } from './video';

export type ExportRun = {
  request: EncodeRequest;
  inputBytes: number;
  startedAt: number;
  progress: ExportProgress;
};

type ExportContextValue = {
  /** The export on the screen, running or just finished. */
  run: ExportRun | null;
  lastOutput: string | null;
  begin: (request: EncodeRequest, inputBytes: number) => void;
  cancel: () => void;
  /** Takes a finished export off the screen. Does nothing while it runs. */
  dismiss: () => void;
};

const ExportContext = createContext<ExportContextValue | null>(null);

/** Lives above the screens, so an export goes on while another one is open. */
export function ExportProvider({ children }: PropsWithChildren) {
  const [run, setRun] = useState<ExportRun | null>(null);
  const [lastOutput, setLastOutput] = useState<string | null>(null);
  const { settings } = useSettings();
  const openFolder = useRef(false);
  openFolder.current = settings.auto_open_output_folder;

  useEffect(() => {
    const unlisten = listenToExportProgress((progress) => {
      setRun((current) => current && { ...current, progress });
      if (!progress.result) return;
      setLastOutput(progress.result.outputPath);
      if (openFolder.current) openExportFolder(progress.result.outputPath).catch(console.error);
    });
    return () => {
      void unlisten.then((stop) => stop());
    };
  }, []);

  const begin = useCallback((request: EncodeRequest, inputBytes: number) => {
    setRun({ request, inputBytes, startedAt: Date.now(), progress: STARTING });
    startEncode(request).catch((error) => {
      console.warn('The export did not start', error);
      setRun((current) => current && { ...current, progress: failedWith(error) });
    });
  }, []);

  const cancel = useCallback(() => {
    void cancelExport().catch(console.error);
  }, []);
  const dismiss = useCallback(() => setRun((current) => (current && isRunning(current.progress.state) ? current : null)), []);

  const value = useMemo(() => ({ run, lastOutput, begin, cancel, dismiss }), [run, lastOutput, begin, cancel, dismiss]);
  return <ExportContext.Provider value={value}>{children}</ExportContext.Provider>;
}

export function useExport() {
  const value = useContext(ExportContext);
  if (!value) throw new Error('useExport must be used inside ExportProvider');
  return value;
}
