// The real program, on Windows, with the keys of Windows only: nothing here clicks, and the page is only looked at.
import { createRequire } from 'node:module';
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
const { chromium } = createRequire('C:/keys/x.js')('playwright-core');
const { APP, OUT, PORT = '9337', READER = 'none' } = process.env;
const BIN = path.dirname(APP), CONFIG = path.join(process.env.APPDATA, 'com.dropcut.desktop'), CLIP = 'C:\\Videos\\teclado.mp4';
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const check = (name, ok, extra = '') => { if (!ok) failed += 1; console.log(`${ok ? 'PASSOU' : 'FALHOU'}  ${name}${extra === '' ? '' : `: ${extra}`}`); };

const helper = spawn('powershell', ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File', 'C:\\keys\\os.ps1'], { stdio: ['pipe', 'pipe', 'inherit'] });
const waiting = [];
readline.createInterface({ input: helper.stdout }).on('line', (line) => waiting.shift()?.(Buffer.from(line, 'base64').toString('utf8')));
const os = (line) => new Promise((resolve) => { waiting.push(resolve); helper.stdin.write(`${line}\n`); });
const press = async (keys, times = 1) => { for (let i = 0; i < times; i++) { await os(`keys ${keys}`); await sleep(READER === 'nvda' ? 140 : 40); } await sleep(60); };
const desktop = (name) => os(`photo ${OUT}\\${name}.png`);

/** What the screen reader said since the last time this was asked. */
let heard = 0;
const nvda = () => { try { return fs.readFileSync('C:\\keys\\nvda.log', 'utf8'); } catch { return ''; } };
async function said(what) {
  if (READER === 'none') return '';
  let words;
  if (READER === 'nvda') {
    await sleep(900);
    const log = nvda(); const now = log.slice(heard); heard = log.length;
    words = [...now.matchAll(/^Speaking \[(.*)\]\r?$/gm)].map(([, list]) => list.replace(/[A-Z][A-Za-z]+Command\([^)]*\)|CancellableSpeech \([^)]*\)|LangChangeCommand \([^)]*\)/g, '').replace(/', '/g, ' ').replace(/^[', ]+|[', ]+$/g, '')).filter(Boolean).join(' // ');
  } else { await sleep(1200); words = await os('narrator'); }
  console.log(`   ${READER}  ${what}: ${words || '(nada)'}`);
  return words;
}

const app = spawn(APP, [], { stdio: 'ignore', env: { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${PORT} --remote-allow-origins=*` } });
let page;
for (let i = 0; i < 100 && !page; i++) {
  try {
    const browser = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`);
    page = browser.contexts().flatMap((c) => c.pages()).find((p) => /tauri\.localhost/.test(p.url()));
    if (!page) await browser.close();
  } catch { /* not yet */ }
  if (!page) await sleep(300);
}
if (!page) { await desktop('sem-pagina'); console.log('sem pagina', app.exitCode); process.exit(1); }
page.setDefaultTimeout(20000);
const errors = [];
page.on('console', (m) => m.type() === 'error' && errors.push(m.text().slice(0, 300)));
page.on('pageerror', (e) => errors.push(String(e).slice(0, 300)));
const focused = () => page.evaluate(() => { const n = document.activeElement; if (!n || n === document.body) return 'nada'; return `${n.getAttribute('role') ?? n.tagName.toLowerCase()} ${n.getAttribute('aria-label') ?? n.textContent?.trim()}`; });
const shot = (name) => page.screenshot({ path: `${OUT}\\${name}.png` }).catch(() => {});
const tabTo = async (wanted) => {
  for (let i = 0; i < 60; i++) { if (wanted.test(await focused())) return; await press('{TAB}'); }
  throw new Error(`Tab never reached ${wanted}, it is on ${await focused()}`);
};
const value = async (name) => Number(await page.getByRole('slider', { name, exact: true }).getAttribute('aria-valuenow'));
const settings = () => JSON.parse(fs.readFileSync(path.join(CONFIG, 'settings.json'), 'utf8'));
const near = (a, b, d = 0.012) => Math.abs(a - b) <= d;

try {
  // The tour of the first time.
  await page.getByRole('dialog').waitFor();
  await os(`front ${app.pid}`); await sleep(1500);
  // Narrator tells its own news on top of everything the first time.
  for (let i = 0; i < 8; i++) {
    if (/^dropcut/.test(await os('who'))) { await sleep(1500); if (/^dropcut/.test(await os('who'))) break; }
    await press('{ESC}'); await sleep(800); await os(`front ${app.pid}`); await sleep(800);
  }
  console.log('na frente:', await os('who'));
  await said('abriu, apresentacao');
  for (const button of [/Avan.ar/, /Avan.ar/, /Come.ar/]) { await tabTo(button); await press('~'); await sleep(300); }
  await page.getByRole('dialog').waitFor({ state: 'detached' });
  check('a apresentacao termina pelo teclado', true);
  await said('fim da apresentacao');

  await tabTo(/Escolher v/);
  await said('botao de escolher');
  await press('~');
  // The window of Windows is there before it takes letters.
  for (let i = 0; i < 30 && !/: (Open|Abrir)$/.test(await os('who')); i++) await sleep(300);
  await sleep(READER === 'none' ? 2000 : 5000);
  await desktop('1-abrir');
  await press(CLIP); await press('~');
  await page.getByRole('slider', { name: 'Início do trecho' }).waitFor();
  await page.waitForFunction(() => document.querySelector('video')?.readyState >= 2);
  await sleep(800);
  check('abriu, e o teclado ja esta na linha do tempo', /group teclado\.mp4 est. aberto/.test(await focused()) && await page.evaluate(() => document.hasFocus()), await focused());
  await said('video aberto');
  if (READER !== 'nvda') {
    await press(' '); await sleep(900);
    const playing = await page.evaluate(() => !document.querySelector('video').paused);
    await press(' '); await sleep(300);
    check('Espaco toca e para, logo depois de abrir', playing && await page.evaluate(() => document.querySelector('video').paused));
  }

  await tabTo(/slider Posi..o no v.deo/);
  await said('posicao');
  await press('{HOME}'); await press('+{RIGHT}', 3); await sleep(400);
  await said('3 segundos para a frente');
  await press('i'); await sleep(300);
  check('I comeca o trecho na agulha', near(await value('Início do trecho'), 3), await value('Início do trecho'));
  await said('I');
  await press('+{RIGHT}', 6); await sleep(300); await press('o'); await sleep(300);
  check('O termina o trecho na agulha', near(await value('Fim do trecho'), 9), await value('Fim do trecho'));
  await said('6 segundos e O');
  await press(' '); await sleep(1500); await said('tocando, calado'); await press(' '); await sleep(400);
  await said('parou');

  await tabTo(/slider O trecho inteiro/);
  await said('trecho inteiro');
  await press('+{RIGHT}', 2); await press('{RIGHT}', 3); await sleep(500);
  const range = [await value('Início do trecho'), await value('Fim do trecho')];
  check('o trecho anda inteiro 2 segundos e 3 quadros', near(range[0], 5.05) && near(range[1], 11.05), range.join(' a '));
  await said('trecho andou');
  await shot('2-trecho');
  await tabTo(/slider In.cio do trecho/); await shot('3-inicio'); await said('inicio');
  await tabTo(/slider Fim do trecho/); await said('fim');

  await tabTo(/radio 20 MB/); await said('tamanho');
  await press('{LEFT}'); await sleep(500);
  check('a seta escolhe 10 MB', /radio 10 MB/.test(await focused()), await focused());
  await said('10 MB'); await shot('4-tamanho');

  // The settings, and the file they are kept in.
  await tabTo(/^a Ajustes/); await press('~'); await sleep(700);
  check('os Ajustes recebem o teclado', (await focused()) === 'h1 Ajustes', await focused());
  await said('ajustes');
  await tabTo(/switch Copiar o v.deo pronto/); await said('chave'); await press(' '); await sleep(900);
  check('a chave desligada foi gravada', settings().copy_when_done === false);
  await said('chave desligada'); await shot('5-ajustes');
  const menuBefore = await os('menu');
  await tabTo(/radio 20 MB/); await press('{RIGHT}'); await sleep(1200);
  const menuAfter = await os('menu');
  check('o tamanho principal mudou o menu do Windows', /\(20 MB\)/.test(menuBefore) && /\(50 MB\)/.test(menuAfter) && settings().menu_preset_id === 'discord-nitro', `${menuBefore} -> ${menuAfter}`);
  await tabTo(/^a Voltar/); await press('~'); await sleep(700);
  check('a volta cai na linha do tempo, com o corte', /group teclado\.mp4/.test(await focused()) && near(await value('Início do trecho'), 5.05), await focused());

  check('a previa continua tocando depois da volta', await page.waitForFunction(() => { const v = document.querySelector('video'); return v.readyState >= 2 && !v.error; }, null, { timeout: 8000 }).then(() => true, () => false));
  console.log('== o que o Windows conta aos leitores de tela');
  const tree = execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', 'C:\\keys\\tree.ps1', '-ProcessId', String(app.pid)], { encoding: 'utf8' });
  fs.writeFileSync(`${OUT}\\arvore.txt`, tree); console.log(tree);
  for (const wanted of [/Slider \| In.cio do trecho \| 0:05.05/, /Slider \| Fim do trecho \| 0:11.05/, /Slider \| O trecho inteiro \| 0:05.05 a 0:11.05/, /Slider \| Posi..o no v.deo \| 0:/, /RadioButton \| 10 MB/, /Group \| teclado\.mp4 est. aberto/]) check(`o Windows ve ${wanted.source}`, wanted.test(tree));
  check('nada de "Unable to play"', !/Unable to play/.test(tree));

  await tabTo(/button Comprimir/); await said('comprimir'); await press('~'); await sleep(3500);
  await desktop('6-salvar'); await press('~');
  await page.getByRole('progressbar').waitFor();
  await page.getByRole('group', { name: /^Pronto/ }).waitFor({ timeout: 240000 });
  await sleep(500);
  check('o fim recebe o teclado', /group Pronto/.test(await focused()), await focused());
  await said('pronto'); await shot('7-pronto');
  const file = 'C:\\Videos\\10mb_teclado.mp4';
  check('o arquivo existe e tem ate 10 MB', fs.existsSync(file) && fs.statSync(file).size <= 10 * 1024 * 1024, fs.existsSync(file) ? fs.statSync(file).size : fs.readdirSync('C:\\Videos').join());
  const probe = execFileSync(`${BIN}\\ffprobe.exe`, ['-v', 'error', '-count_frames', '-select_streams', 'v', '-show_entries', 'stream=width,height,r_frame_rate,nb_read_frames:format=duration', '-of', 'default=nw=1', file]).toString().trim().replace(/\s+/g, ' ');
  const [over, under] = /r_frame_rate=(\d+)\/(\d+)/.exec(probe).slice(1).map(Number);
  check('o arquivo tem os 6 segundos do corte', near(Number(/nb_read_frames=(\d+)/.exec(probe)[1]) * under / over, 6, 0.04), probe);
  await tabTo(/button Copiar/); await press('~'); await sleep(900);
  if (READER !== 'narrator') check('o botao Copiar poe o arquivo na area de transferencia', (await os('files')) === file, await os('files'));
  await press('{ESC}'); await sleep(500);
  check('Esc volta ao corte', /button Comprimir/.test(await focused()), await focused());
  await said('de volta');
  check('nenhum erro no console', errors.length === 0, errors.join(' | ').slice(0, 400));

  await page.evaluate(() => { window.mark = 1; });
  for (const key of ['{F5}', '^r', '^p', '^f']) {
    await press(key); await sleep(1500);
    const kept = await page.evaluate(() => window.mark === 1).catch(() => false);
    console.log(`INFO  ${key}: ${kept ? 'nada muda' : 'RECARREGOU A TELA'} | na frente: ${await os('who')} | ${await focused().catch(() => '')}`);
    check(`${key} nao joga o corte fora`, kept && /^dropcut/.test(await os('who')) && near(await value('Fim do trecho').catch(() => 0), 11.05));
    if (!kept) { await sleep(1500); await page.evaluate(() => { window.mark = 1; }); }
    if (/\^[pf]/.test(key)) { await desktop(`atalho-${key.slice(1)}`); await press('{ESC}'); await sleep(500); }
  }
} catch (error) {
  check('foi ate o fim', false, String(error).slice(0, 600));
  await shot('parou'); await desktop('parou-tela');
}
app.kill(); helper.stdin.end();
if (READER === 'nvda') fs.copyFileSync('C:\\keys\\nvda.log', `${OUT}\\nvda.log`);
console.log(`FIM: ${failed} falha(s)`);
process.exit(failed ? 1 : 0);
