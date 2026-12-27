/**
 * The window is a browser inside, and still answers to its keys: F5 and Ctrl+R
 * threw the open video and its cut away, Ctrl+P printed the window and Ctrl+F
 * searched it. The ones that change the size of the letters stay.
 */
const BROWSER_KEYS = new Set(['f3', 'f5', 'f7', 'ctrl+f5', 'ctrl+f', 'ctrl+g', 'ctrl+p', 'ctrl+r']);

export function stopBrowserKeys() {
  window.addEventListener('keydown', (event) => {
    if (BROWSER_KEYS.has(`${event.ctrlKey ? 'ctrl+' : ''}${event.key?.toLowerCase()}`)) event.preventDefault();
  });
}
