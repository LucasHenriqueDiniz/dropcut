import React from 'react';
import ReactDOM from 'react-dom/client';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { LocaleProvider } from './lib/LocaleProvider';
import { stopBrowserKeys } from './lib/browserKeys';
import './styles/globals.css';
import './styles/bench.css';

const isSmall = (window as Window & { __DROPCUT_MODE__?: string }).__DROPCUT_MODE__ === 'progress';

/** Each window only reads its own half of the app, and so it is there sooner. */
async function start(root: HTMLElement) {
  if (isSmall) {
    const { SmallWindow } = await import('./small/SmallWindow');
    // It shows itself, once there is something drawn in it.
    ReactDOM.createRoot(root).render(<React.StrictMode><LocaleProvider><SmallWindow /></LocaleProvider></React.StrictMode>);
    return;
  }

  const [{ BrowserRouter }, { App }] = await Promise.all([import('react-router-dom'), import('./app/App')]);
  ReactDOM.createRoot(root).render(<React.StrictMode><BrowserRouter><App /></BrowserRouter></React.StrictMode>);
  window.requestAnimationFrame(() => {
    void getCurrentWindow().show().finally(() => {
      const splash = document.getElementById('boot-splash');
      splash?.classList.add('boot-splash--hide');
      window.setTimeout(() => splash?.remove(), 260);
    });
  });
}

if (import.meta.env.PROD) stopBrowserKeys();

const root = document.getElementById('app');
if (root) {
  start(root).catch((error) => {
    console.error('The window did not start', error);
    void getCurrentWindow().show();
  });
} else {
  console.error('Root element #app not found');
}
