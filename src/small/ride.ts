// The ride. The capybara takes the video across town on its back, and
// the load gets smaller on the way.
import { bird, cat, crab, drawCapybara } from '../art/capybara.js';
import { FAN, HEIGHT, LAND, PRIZE, RATIO, TAU, WIDTH, burst, chance, clamp, ease, eaten, fill, isOnTheRoad, mix, out, prize, stars, type Brush, type Moment, type Scene } from './stage';

const GROUND = 146;
const SCALE = 0.37;
const SPEED = 165;

type Tint = { top: string; low: string; disc: string; far: string; near: string; window: string; curb: string; road: string; lane: string; paint: string };
const NIGHT: Tint = { top: '#1d1440', low: '#5b2fd6', disc: '#7a55ee', far: '#38208f', near: '#22134f', window: '#ffc928', curb: '#8168c9', road: '#120d1b', lane: '#3b3052', paint: '#4fd1a5' };
const MINT: Tint = { top: '#4fd1a5', low: '#b9f3d8', disc: '#fff2d9', far: '#3fb890', near: '#1f8e6c', window: '#d9ffe9', curb: '#e6fff3', road: '#0d2f25', lane: '#1d4c3e', paint: '#ffc928' };
const SUNNY: Tint = { top: '#ffc928', low: '#ffeaa8', disc: '#fffaf0', far: '#f2ab1f', near: '#c97c08', window: '#fff2c4', curb: '#fff3d0', road: '#2a1a3e', lane: '#4b3764', paint: '#4fd1a5' };
const RED: Tint = { top: '#3b1226', low: '#b23a3f', disc: '#d8574f', far: '#6d2036', near: '#3d1022', window: '#ff9d72', curb: '#d98a7c', road: '#1a0a12', lane: '#4a2430', paint: '#ff6a55' };

const TOWN = [0, 1].map((row) => {
  const blocks: { x: number; w: number; h: number; lights: [number, number][] }[] = [];
  for (let x = 0, i = 0; x < 700; i++) {
    const w = 26 + chance(i + row * 60) * 34;
    const h = row ? 22 + chance(i + 300) * 34 : 46 + chance(i + 500) * 44;
    const lights: [number, number][] = [];
    for (let a = 7; a < w - 8; a += 10) for (let b = 9; b < h - 6; b += 12) if (chance(i * 31 + a * 7 + b * 3 + row) > 0.62) lights.push([a, b]);
    blocks.push({ x, w, h, lights });
    x += w + (row ? 9 + chance(i + 900) * 22 : 0);
  }
  return blocks;
});
const LENGTH = 700;

/** What the road brings, one thing every three seconds or so. */
const KINDS = ['cone', 'crab', 'bump', 'cat', 'cone', 'boxes'] as const;
const GAP = 480;

type Options = {
  /** How far the town goes. The small window is the narrowest. */
  width?: number;
  /** Nobody works: it sleeps by the road, without the board. */
  asleep?: boolean;
  /** How far the painted line goes, when it is not the progress of a job. */
  line?: number;
};

export function ride({ width = WIDTH, asleep = false, line }: Options = {}): Scene {
  const RIDER = width - 124;
  let went = 0;
  let speed = SPEED;
  let jump = 0;
  let fall = 0;
  let load = 0;
  let pull = 0;
  let jumped = -1;
  let score = '10';
  /** The first video of the row that waits by the road, which has room for a few. */
  let row = 0;

  const rate = (now: Moment) => (now.phase === 'work' && !asleep ? SPEED * mix(0.82, 1.18, eaten(now.progress)) : 0);
  const back = (now: Moment) => GROUND - 176 * SCALE + mix(9, 1, isOnTheRoad(now) ? eaten(now.progress) : 1) - jump;

  function scenery(brush: Brush, tint: Tint, now: Moment) {
    const sky = brush.createLinearGradient(0, 0, 0, GROUND);
    sky.addColorStop(0.1, tint.top); sky.addColorStop(1, tint.low);
    brush.fillStyle = sky; brush.fillRect(0, 0, width, GROUND);
    fill(brush, tint.disc, () => brush.arc(RIDER + 6, 92, 74, 0, TAU));
    TOWN.forEach((row, near) => {
      const at = (went * (near ? 0.24 : 0.09)) % LENGTH;
      for (let turn = 0; turn < width + LENGTH; turn += LENGTH) for (const { x, w, h, lights } of row) {
        const left = x - at + turn;
        if (left > width || left + w < 0) continue;
        fill(brush, near ? tint.near : tint.far, () => brush.roundRect(left, GROUND - h, w, h + 4, [5, 5, 0, 0]));
        // Behind the words the windows stay dark.
        for (const [a, b] of lights) if (near || left > 250) { brush.globalAlpha = near ? 0.75 : 0.4; fill(brush, tint.window, () => brush.roundRect(left + a, GROUND - h + b, 4, 6, 1)); }
        brush.globalAlpha = 1;
      }
    });
    // Lamp posts, close enough to go fast.
    for (let i = Math.floor((went * 0.7) / 210); i < (went * 0.7 + width) / 210 + 1; i++) {
      const x = i * 210 - went * 0.7 + 60;
      // They fade before they reach the words.
      const seen = ease((x - 205) / 60);
      if (!seen) continue;
      brush.globalAlpha = seen;
      fill(brush, tint.near, () => { brush.roundRect(x - 2.5, GROUND - 92, 5, 94, 2); brush.roundRect(x - 2.5, GROUND - 94, 26, 5, 2.5); });
      fill(brush, tint.window, () => brush.roundRect(x + 12, GROUND - 91, 14, 6, 3));
      brush.globalAlpha = 0.16 * seen; fill(brush, tint.window, () => { brush.moveTo(x + 13, GROUND - 88); brush.lineTo(x + 25, GROUND - 88); brush.lineTo(x + 50, GROUND); brush.lineTo(x - 10, GROUND); });
      brush.globalAlpha = 1;
    }
    fill(brush, tint.road, () => brush.rect(0, GROUND, width, HEIGHT - GROUND));
    fill(brush, tint.curb, () => brush.rect(0, GROUND, width, 5));
    for (let i = Math.floor(went / 64); i < (went + width) / 64 + 1; i++) { const x = i * 64 - went; fill(brush, tint.near, () => brush.rect(x, GROUND, 2, 5)); }
    // The painted line of the road is how much of it is done.
    fill(brush, tint.lane, () => brush.roundRect(16, 161, width - 32, 9, 4.5));
    const part = line ?? (isOnTheRoad(now) || now.phase === 'error' ? (now.index + now.progress) / now.count : 1);
    if (part > 0) fill(brush, tint.paint, () => brush.roundRect(16, 161, Math.max(9, (width - 32) * part), 9, 4.5));
  }

  function things(brush: Brush, tint: Tint, now: Moment) {
    for (let i = 0; i < Math.ceil((went + width) / GAP) + 1; i++) {
      const x = 620 + i * GAP - went;
      if (x < -60 || x > width + 60) continue;
      // At the end the words need the ground, and nothing hides behind the rider.
      brush.globalAlpha = x < RIDER + 70 && !isOnTheRoad(now) ? 1 - ease(now.since / 0.5) : 1;
      const kind = KINDS[i % KINDS.length];
      if (kind === 'cone') {
        fill(brush, '#f2432f', () => { brush.moveTo(x - 9, GROUND); brush.lineTo(x - 2.5, GROUND - 25); brush.lineTo(x + 2.5, GROUND - 25); brush.lineTo(x + 9, GROUND); });
        fill(brush, '#fff2d9', () => { brush.moveTo(x - 6, GROUND - 11); brush.lineTo(x - 4, GROUND - 18); brush.lineTo(x + 4, GROUND - 18); brush.lineTo(x + 6, GROUND - 11); });
        fill(brush, '#f2432f', () => brush.roundRect(x - 13, GROUND - 4, 26, 5, 2));
      }
      if (kind === 'boxes') for (const [a, b] of [[-9, 0], [9, 0], [0, -17]]) { fill(brush, '#cb9259', () => brush.roundRect(x + a - 9, GROUND + b - 17, 18, 17, 2)); fill(brush, '#8c5730', () => brush.rect(x + a - 2, GROUND + b - 17, 4, 17)); }
      if (kind === 'bump') fill(brush, tint.curb, () => { brush.moveTo(x - 40, GROUND + 1); brush.lineTo(x + 14, GROUND - 19); brush.lineTo(x + 14, GROUND + 1); });
      if (kind === 'crab') crab(brush, x, GROUND, 0.29, now.t, x < RIDER - 20 ? score : undefined);
      if (kind === 'cat') { fill(brush, '#5a4a7a', () => brush.roundRect(x - 26, GROUND - 23, 52, 24, [5, 5, 0, 0])); fill(brush, '#6d5b92', () => brush.roundRect(x - 29, GROUND - 26, 58, 6, 3)); cat(brush, x, GROUND - 37, 0.36); }
    }
    brush.globalAlpha = 1;
  }

  return {
    step(dt, now) {
      row = mix(clamp(now.index - 1, 0, Math.max(0, now.count - FAN)), row, Math.exp(-dt * 6));
      speed = mix(rate(now), speed, Math.exp(-dt * (now.phase === 'error' ? 9 : 2.6)));
      went += speed * dt;
      const next = Math.floor((went + 330) / GAP);
      const x = 620 + next * GAP - went;
      const jumps = ['cone', 'boxes', 'bump'].includes(KINDS[next % KINDS.length]);
      if (jumps && jumped !== next && x < RIDER + 82 && x > RIDER && now.phase === 'work') { jumped = next; fall = KINDS[next % KINDS.length] === 'cone' ? 235 : 275; score = ['10', '9', '10', '8'][next % 4]; }
      if (jump > 0 || fall > 0) { fall -= 640 * dt; jump = Math.max(0, jump + fall * dt); if (!jump) fall = 0; }
      // The load follows with a delay, as anything that is only standing there.
      pull += ((jump - load) * 260 - pull * 13) * dt;
      load += pull * dt;
      load = Math.max(load, jump - 3);
    },
    carried(now) {
      const w = mix(118, 58, isOnTheRoad(now) ? eaten(now.progress) : 1);
      const h = w * RATIO;
      return { x: RIDER - 44, y: back(now) - (load - jump) - h / 2, w, rot: Math.sin(now.t * 7.4) * mix(2.6, 1, now.progress) + (load - jump) * -0.35, front: 2, stretch: 1 - clamp((load - jump) * 0.012, -0.08, 0.12) };
    },
    parked(index) {
      const place = index - row;
      // The ones without a place in the row shrink away at its ends.
      const seen = clamp(Math.min(place + 1, FAN - place));
      return { x: 41 + clamp(place, -0.4, FAN - 0.6) * 50, y: 119, w: 42 * seen, rot: 0, front: 1 };
    },
    prize,
    fallen: () => ({ x: 262, y: 126, w: 74, rot: -11, front: 2 }),
    paint(brush, now) {
      const last = now.phase === 'done' ? MINT : now.phase === 'fits' ? SUNNY : now.phase === 'error' ? RED : NIGHT;
      const wave = isOnTheRoad(now) ? 0 : ease((now.since - (now.phase === 'error' ? 0.1 : LAND)) / 0.55);
      if (wave < 1) scenery(brush, NIGHT, now);
      if (wave > 0) {
        brush.save();
        if (wave < 1) { brush.beginPath(); brush.arc(now.phase === 'error' ? RIDER : PRIZE.x, now.phase === 'error' ? GROUND : PRIZE.y, wave * 520, 0, TAU); brush.clip(); }
        scenery(brush, last, now);
        brush.restore();
      }
      things(brush, wave > 0.5 ? last : NIGHT, now);
      const hurt = now.phase === 'error' ? out(now.since / 0.35) : 0;
      // Dust behind the wheels.
      if (speed > 20) for (let i = 0; i < 5; i++) { const age = (now.t * 2.2 + i / 5) % 1; brush.globalAlpha = (1 - age) * 0.5 * (jump ? 0 : 1); fill(brush, '#c9bedb', () => brush.arc(RIDER - 40 - age * 44, GROUND - 3 - age * 9 - chance(i) * 4, 2 + age * 4, 0, TAU)); brush.globalAlpha = 1; }
      brush.globalAlpha = 0.28 * (1 - jump / 90);
      fill(brush, '#000000', () => brush.ellipse(RIDER, GROUND + 3, 46 - jump * 0.3, 3.4, 0, 0, TAU));
      brush.globalAlpha = 1;
      const joy = now.phase === 'done' || now.phase === 'fits' ? 1 : 0;
      const hop = joy ? Math.abs(Math.sin(Math.max(0, now.since - LAND) * 5)) * 17 * Math.exp(-Math.max(0, now.since - LAND) * 0.9) : 0;
      drawCapybara(brush, {
        x: RIDER, y: GROUND - jump - hop + (asleep ? 24 * SCALE : 0), scale: SCALE, t: went / 62, wheels: 1, withBird: asleep, joy, dizzy: hurt,
        board: !asleep, asleep: asleep ? 1 : 0,
        rot: hurt * 0.1 - clamp(fall / 1500, -0.16, 0.16) - Math.sin(clamp(now.since / 0.3) * Math.PI) * 0.16 * joy,
        crouch: isOnTheRoad(now) ? mix(0.95, 0.1, eaten(now.progress)) * (jump ? 0.5 : 1) : 0.1,
      });
      if (hurt) stars(brush, RIDER + 42, GROUND - 96, now.t, '#ffc928');
      if (asleep) return;
      // The bird rides on top of everything, and waits for the landing in the air.
      const seat = this.carried(now);
      const away = isOnTheRoad(now) ? clamp(jump / 16) : 1 - ease((now.since - 0.9) / 0.5);
      const top = isOnTheRoad(now) ? seat.y - (seat.w * RATIO) / 2 - 1 : GROUND - 177 * SCALE - hop;
      brush.save();
      brush.translate(isOnTheRoad(now) ? seat.x + 4 : RIDER - 11, top - away * 8 - (isOnTheRoad(now) ? 0 : away * 16));
      brush.scale(0.42, 0.42);
      bird(brush, 0, 0, now.t, away > 0.2 ? 1 : 0);
      brush.restore();
      if (joy) burst(brush, PRIZE.x, PRIZE.y, now.since - LAND, ['#ffc928', '#f2432f', '#8b3df5', '#fff2d9', '#2a1a3e']);
    },
  };
}
