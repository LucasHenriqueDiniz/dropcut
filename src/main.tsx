import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { App } from './app/App';
import { ProgressWindow } from './app/ProgressWindow';
import { LocaleProvider } from './lib/LocaleProvider';
import './styles/globals.css';
import './styles/bench.css';

const root = document.getElementById('app');
const bootMode = (window as Window & { __DROPCUT_MODE__?: string }).__DROPCUT_MODE__;

if (root) {
  ReactDOM.createRoot(root).render(
    <React.StrictMode>
      {bootMode === 'progress' ? (
        <LocaleProvider>
          <ProgressWindow />
        </LocaleProvider>
      ) : (
        <BrowserRouter>
          <App />
        </BrowserRouter>
      )}
    </React.StrictMode>
  );

  window.requestAnimationFrame(() => {
    void (async () => {
      try {
        // The small window shows itself when it has something to say.
        if (bootMode === 'progress') return;
        await getCurrentWindow().show();
      } finally {
        const splash = document.getElementById('boot-splash');
        splash?.classList.add('boot-splash--hide');
        window.setTimeout(() => splash?.remove(), 260);
      }
    })();
  });
} else {
  console.error('Root element #app not found');
}
