// Version B: the push. On the workbench, the capybara shoves the video against
// the stop, and the ruler under it says how big the file still is.
import { bird, drawCapybara } from '../capybara.js';
import { HEIGHT, LAND, PRIZE, RATIO, TAU, WIDTH, burst, chance, ease, eaten, fill, mix, out, prize, stars, type Brush, type Moment, type Scene } from './stage';

const BENCH = 137;
const STOP = 452;
const SCALE = 0.35;
const BIG = 166;
const SMALL = 64;
/** From the middle of the capybara to the tip of its nose. */
const REACH = 57;
/** Seconds between one shove and the next. */
const SHOVE = 0.86;

type Tint = { wall: string; hole: string; tool: string; bench: string; edge: string; rule: string; ink: string; stop: string; light: string };
const WORK: Tint = { wall: '#38296a', hole: '#2a1d54', tool: '#5b43a8', bench: '#8c5730', edge: '#b0743f', rule: '#fbf4e6', ink: '#2a1a3e', stop: '#120d1b', light: '#ffe9a8' };
const MINT: Tint = { wall: '#4fd1a5', hole: '#3bb58b', tool: '#45c59a', bench: '#0d2f25', edge: '#1d5c48', rule: '#e6fff3', ink: '#0d2f25', stop: '#0d2f25', light: '#ffffff' };
const SUNNY: Tint = { wall: '#ffc928', hole: '#eab00f', tool: '#f2bb18', bench: '#2a1a3e', edge: '#4b3764', rule: '#fff6df', ink: '#2a1a3e', stop: '#2a1a3e', light: '#ffffff' };
const RED: Tint = { wall: '#7d2536', hole: '#651a2a', tool: '#8f2f3e', bench: '#1a0a12', edge: '#4a2430', rule: '#ffd9cc', ink: '#3b1226', stop: '#1a0a12', light: '#ff9d72' };

/** The tools of the wall, as one colour each: hammer, scissors, tape. */
function tools(brush: Brush, color: string) {
  const at = (x: number, y: number, turn: number, draw: () => void) => { brush.save(); brush.translate(x, y); brush.rotate(turn); draw(); brush.restore(); };
  at(226, 26, 0.1, () => fill(brush, color, () => { brush.roundRect(-4, 0, 8, 46, 3); brush.roundRect(-17, -9, 34, 14, 4); }));
  at(272, 22, -0.08, () => { brush.strokeStyle = color; brush.lineWidth = 5; brush.beginPath(); brush.arc(-8, -2, 7, 0, TAU); brush.moveTo(15, -2); brush.arc(8, -2, 7, 0, TAU); brush.stroke(); fill(brush, color, () => { brush.moveTo(-9, 5); brush.lineTo(8, 46); brush.lineTo(0, 18); brush.moveTo(9, 5); brush.lineTo(-8, 46); brush.lineTo(0, 18); }); });
  at(316, 30, 0, () => { brush.strokeStyle = color; brush.lineWidth = 11; brush.beginPath(); brush.arc(0, 0, 14, 0, TAU); brush.stroke(); });
}

export function push(sizes: () => { from: number; to: number }): Scene {
  let stride = 0;
  let nose = STOP - BIG;
  let turned = 0;

  const beat = (now: Moment) => { const at = (now.t % SHOVE) / SHOVE; return at < 0.34 ? ease(at / 0.34) : 1 - ease((at - 0.34) / 0.66); };
  const width = (now: Moment) => mix(BIG, SMALL, now.phase === 'work' || now.phase === 'error' ? eaten(now.progress) : 1);

  function room(brush: Brush, tint: Tint, now: Moment) {
    brush.fillStyle = tint.wall; brush.fillRect(0, 0, WIDTH, BENCH);
    brush.fillStyle = tint.hole;
    for (let x = 9; x < WIDTH; x += 18) for (let y = 9; y < BENCH; y += 18) brush.fillRect(x, y, 3, 3);
    tools(brush, tint.tool);
    // The lamp and its light, over the video.
    const swing = Math.sin(now.t * 1.3) * 0.02;
    brush.save();
    brush.translate(384, -6); brush.rotate(swing);
    const light = brush.createLinearGradient(0, 20, 0, BENCH + 6);
    light.addColorStop(0, `${tint.light}88`); light.addColorStop(1, `${tint.light}10`);
    fill(brush, light as unknown as string, () => { brush.moveTo(-20, 22); brush.lineTo(20, 22); brush.lineTo(92, BENCH + 6); brush.lineTo(-124, BENCH + 6); });
    fill(brush, tint.stop, () => { brush.roundRect(-2, 0, 4, 12, 2); brush.moveTo(-9, 10); brush.lineTo(9, 10); brush.lineTo(23, 24); brush.lineTo(-23, 24); });
    fill(brush, tint.light, () => brush.ellipse(0, 25, 13, 4, 0, 0, TAU));
    brush.restore();
    // The bench, with the ruler along its edge.
    brush.fillStyle = tint.bench; brush.fillRect(0, BENCH, WIDTH, HEIGHT - BENCH);
    brush.fillStyle = tint.edge; brush.fillRect(0, BENCH, WIDTH, 6);
    fill(brush, tint.stop, () => brush.roundRect(STOP + 1, BENCH - 62, 40, 64, [8, 0, 0, 0]));
    fill(brush, '#ffc928', () => brush.roundRect(STOP + 1, BENCH - 50, 6, 38, 2));
  }
  function ruler(brush: Brush, tint: Tint, now: Moment) {
    const { from, to } = sizes();
    const [left, right] = [STOP - BIG, STOP - SMALL];
    fill(brush, tint.rule, () => brush.roundRect(14, 149, WIDTH - 28, 24, 6));
    brush.fillStyle = tint.ink;
    for (let i = 0; i <= 58; i++) { const x = left - 256 + i * 8; if (x > 20 && x < WIDTH - 18) brush.fillRect(x, 149, 1.5, i % 5 ? 5 : 9); }
    brush.font = '700 11.5px Figtree, "Segoe UI", sans-serif'; brush.textAlign = 'center'; brush.textBaseline = 'alphabetic';
    const label = (size: number) => (size < 20 ? `${size.toLocaleString('pt-BR')} MB` : size >= 1000 ? `${(size / 1024).toFixed(1)} GB` : `${Math.round(size)} MB`);
    const same = Math.abs(from - to) < 0.05;
    if (!same) brush.fillText(label(from), left, 169.5);
    brush.fillText(label(to), right, 169.5);
    if (now.phase === 'error') return;
    if (!same) fill(brush, tint === WORK ? '#4fd1a5' : tint.stop, () => brush.roundRect(left, 149, Math.max(2, nose - left), 4, 2));
    fill(brush, '#f2432f', () => { brush.moveTo(nose, 146); brush.lineTo(nose - 6, 157); brush.lineTo(nose + 6, 157); });
  }

  return {
    step(dt, now) {
      const next = STOP - width(now) + (now.phase === 'work' ? beat(now) * 4 : 0);
      if (now.phase === 'work') stride += dt * 7.5 * (0.5 + beat(now));
      nose = now.phase === 'work' && nose - next > 30 ? next : mix(next, nose, Math.exp(-dt * 16));
      turned = mix(now.phase === 'work' ? 0 : 1, turned, Math.exp(-dt * 7));
    },
    carried(now) {
      const w = width(now);
      const squeeze = now.phase === 'work' ? beat(now) * 0.09 : 0;
      return { x: STOP - (w * (1 - squeeze)) / 2, y: BENCH - (w * RATIO) / 2 - 2, w, rot: 0, front: 2, stretch: 1 - squeeze };
    },
    parked: (index) => ({ x: 36 + index * 42, y: BENCH - 13, w: 36, rot: 0, front: 1 }),
    prize,
    fallen: () => ({ x: STOP - 52, y: BENCH - 28, w: 88, rot: 13, front: 2 }),
    paint(brush, now) {
      const last = now.phase === 'done' ? MINT : now.phase === 'fits' ? SUNNY : now.phase === 'error' ? RED : WORK;
      const wave = now.phase === 'work' ? 0 : ease((now.since - (now.phase === 'error' ? 0.1 : LAND)) / 0.55);
      if (wave < 1) { room(brush, WORK, now); ruler(brush, WORK, now); }
      if (wave > 0) {
        brush.save();
        if (wave < 1) { brush.beginPath(); brush.arc(now.phase === 'error' ? STOP : PRIZE.x, now.phase === 'error' ? BENCH : PRIZE.y, wave * 520, 0, TAU); brush.clip(); }
        room(brush, last, now); ruler(brush, last, now);
        brush.restore();
      }
      const happy = now.phase === 'done' || now.phase === 'fits';
      const hurt = now.phase === 'error' ? out(now.since / 0.4) : 0;
      const after = Math.max(0, now.since - LAND);
      const hop = now.phase === 'done' ? Math.abs(Math.sin(after * 5)) * 18 * Math.exp(-after * 0.9) : 0;
      const middle = nose - REACH - (now.phase === 'work' ? (1 - beat(now)) * 3 : 0) - hurt * 30 + (happy ? turned * 34 : 0);
      brush.globalAlpha = 0.3;
      fill(brush, '#000000', () => brush.ellipse(middle, BENCH + 3, 44, 3.2, 0, 0, TAU));
      brush.globalAlpha = 1;
      // Dust from the feet that slip, and sweat from the effort.
      if (now.phase === 'work') for (let i = 0; i < 4; i++) { const age = (now.t / SHOVE + i / 4) % 1; brush.globalAlpha = (1 - age) * 0.6; fill(brush, '#e8c98a', () => brush.arc(middle - 34 - age * 26, BENCH - 2 - age * 8 - chance(i) * 3, 1.6 + age * 3.2, 0, TAU)); brush.globalAlpha = 1; }
      const asleep = now.phase === 'fits' ? ease((now.since - 1.6) / 0.5) : 0;
      drawCapybara(brush, {
        x: middle, y: BENCH + 24 * SCALE - hop, scale: SCALE, t: now.t, board: false, withBird: false,
        walk: now.phase === 'work' ? 1 : 0, stride, push: now.phase === 'work' ? 0.55 + beat(now) * 0.45 : 0, crouch: now.phase === 'work' ? 0.12 + beat(now) * 0.3 : asleep,
        joy: happy && !asleep ? 1 : 0, dizzy: hurt, asleep, rot: now.phase === 'work' ? 0.05 + beat(now) * 0.05 : hurt * -0.12,
      });
      if (now.phase === 'work') for (let i = 0; i < 3; i++) { const age = (now.t / SHOVE + i * 0.33) % 1; brush.globalAlpha = Math.sin(age * Math.PI); fill(brush, '#8fd6ff', () => { const x = middle + 6 - age * 17 - i * 4; const y = BENCH - 76 - Math.sin(age * 2.4) * 9 + i * 5; brush.arc(x, y, 2.6, 0, Math.PI); brush.lineTo(x + 2, y - 6); }); brush.globalAlpha = 1; }
      if (hurt) stars(brush, middle + 34, BENCH - 92, now.t, '#ffc928');
      if (asleep) { brush.fillStyle = '#2a1a3e'; for (let i = 0; i < 3; i++) { const age = (now.t * 0.4 + i / 3) % 1; brush.globalAlpha = Math.sin(age * Math.PI) * asleep; brush.font = `900 ${9 + age * 9}px Anybody, sans-serif`; brush.fillText('z', middle + 62 + age * 16, BENCH - 44 - age * 34); } brush.globalAlpha = 1; }
      // The bird watches from the lamp and comes down when it is over.
      const down = now.phase === 'work' || now.phase === 'error' ? 0 : ease((now.since - 1) / 0.5);
      brush.save();
      brush.translate(mix(384, middle - 14, down), mix(5, BENCH - 153 * SCALE - hop, down) + 0);
      if (!down) brush.translate(0, 14);
      brush.scale(0.4, 0.4);
      if (down) bird(brush, 0, 0, now.t, down < 1 ? 1 : 0);
      brush.restore();
      if (happy) burst(brush, PRIZE.x, PRIZE.y, now.since - LAND, ['#ffc928', '#f2432f', '#8b3df5', '#fff2d9', '#2a1a3e']);
    },
  };
}
