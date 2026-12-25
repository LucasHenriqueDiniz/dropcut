import { Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from '../components/layout/AppShell';
import { WorkspacePage } from './routes/WorkspacePage';
import { HistoryPage } from './routes/HistoryPage';
import { SettingsPage } from './routes/SettingsPage';
import { SizesPage } from './routes/SizesPage';
import { PresetProvider } from '../lib/PresetProvider';
import { EditorSessionProvider } from '../lib/EditorSessionProvider';
import { ExportProvider } from '../lib/ExportProvider';
import { LocaleProvider } from '../lib/LocaleProvider';
import { SettingsProvider } from '../lib/SettingsProvider';

export function App() {
  return (
    <LocaleProvider>
      <SettingsProvider>
        <PresetProvider>
          <EditorSessionProvider>
            <ExportProvider>
              <AppShell>
                <Routes>
                  <Route path="/" element={<WorkspacePage />} />
                  <Route path="/sizes" element={<SizesPage />} />
                  <Route path="/settings" element={<SettingsPage />} />
                  <Route path="/history" element={<HistoryPage />} />
                  <Route path="*" element={<Navigate to="/" replace />} />
                </Routes>
              </AppShell>
            </ExportProvider>
          </EditorSessionProvider>
        </PresetProvider>
      </SettingsProvider>
    </LocaleProvider>
  );
}
