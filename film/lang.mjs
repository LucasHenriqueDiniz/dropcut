// lang.mjs <locale>: chooses the language of the open app, through the debugging port of the test build.
const locale = process.argv[2];
let page;
for (let i = 0; i < 80 && !page; i++) { try { page = (await (await fetch('http://127.0.0.1:9222/json')).json()).find((one) => /tauri\.localhost/.test(one.url)); } catch { /* not yet */ } if (!page) await new Promise((r) => setTimeout(r, 300)); }
await new Promise((r) => setTimeout(r, 2500));
const socket = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => { socket.onopen = r; });
const answer = new Promise((r) => { socket.onmessage = ({ data }) => { const m = JSON.parse(data); if (m.id === 1) r(m.result); }; });
const expression = `(async () => { const t = window.__TAURI_INTERNALS__; localStorage.setItem('dropcut.locale.v1', '${locale}'); localStorage.setItem('dropcut.onboarding.v1', 'done'); await t.invoke('save_settings', { settings: { ...(await t.invoke('get_settings')), locale: '${locale}' } }); return (await t.invoke('get_settings')).locale; })()`;
socket.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } }));
console.log('language of the app:', JSON.stringify((await answer).result?.value));
process.exit(0);
