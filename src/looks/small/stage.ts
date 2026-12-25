// What the two small windows share: the clock of the job, the places the videos
// jump to and a few drawing helpers. Everything is drawn in a space of 480 by 180.
export const WIDTH = 480;
export const HEIGHT = 180;

export type Phase = 'work' | 'done' | 'fits' | 'error';
export interface Moment {
  phase: Phase;
  /** Seconds since this phase began. */
  since: number;
  /** Seconds since the window opened. */
  t: number;
  /** From 0 to 1, of the video of now. */
  progress: number;
  /** The video of now and how many there are. */
  index: number;
  count: number;
}
/** Where a video is. x and y are its middle. */
export interface Spot { x: number; y: number; w: number; rot: number; dim?: number; front?: number; stretch?: number }
export interface Scene {
  step(dt: number, moment: Moment): void;
  paint(brush: CanvasRenderingContext2D, moment: Moment): void;
  /** The place of the video of now. */
  carried(moment: Moment): Spot;
  /** The place of a video that waits, or of one that is ready while others are not. */
  parked(index: number, moment: Moment): Spot;
  /** Where the ready ones end, one or many. */
  prize(index: number, moment: Moment): Spot;
  /** Where a video that failed falls. */
  fallen(moment: Moment): Spot;
}

export const RATIO = 9 / 16;
/** When the flying video touches down and the colours change, in seconds. */
export const LAND = 0.82;
export const PRIZE = { x: 92, y: 65 };
export const TAU = Math.PI * 2;
export const clamp = (value: number, low = 0, high = 1) => Math.min(high, Math.max(low, value));
export const mix = (a: number, b: number, part: number) => a + (b - a) * part;
export const ease = (part: number) => { const at = clamp(part); return at * at * (3 - 2 * at); };
export const out = (part: number) => 1 - (1 - clamp(part)) ** 3;
/** Goes past the mark and comes back, for things that land. */
export const spring = (part: number) => { const at = clamp(part); return 1 + 2.2 * (at - 1) ** 3 + 1.2 * (at - 1) ** 2; };

/** How much smaller the file is by now. Most of the drop comes early, so it can be seen. */
export const eaten = (progress: number) => clamp(progress) ** 0.72;

const channel = (color: string, at: number) => parseInt(color.slice(at, at + 2), 16);
export const blend = (from: string, to: string, part: number) => `rgb(${[1, 3, 5].map((at) => Math.round(mix(channel(from, at), channel(to, at), part))).join(' ')})`;

export type Brush = CanvasRenderingContext2D;
export function fill(brush: Brush, color: string, draw: (brush: Brush) => void) {
  brush.fillStyle = color;
  brush.beginPath();
  draw(brush);
  brush.fill();
}
/** Small numbers that look random and are the same every time. */
export const chance = (seed: number) => { const x = Math.sin(seed * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };

/** Bits that fly out of a landing. */
export function burst(brush: Brush, x: number, y: number, age: number, colors: string[], count = 18, reach = 86) {
  if (age <= 0 || age >= 1.1) return;
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * TAU + chance(i) * 0.5;
    const far = out(age / 0.8) * reach * (0.55 + chance(i + 40) * 0.6);
    const size = (3.4 + chance(i + 80) * 3.6) * (1 - ease((age - 0.45) / 0.6));
    brush.save();
    brush.translate(x + Math.cos(angle) * far * 1.25, y + Math.sin(angle) * far * 0.8 + age * age * 46);
    brush.rotate(age * 6 + i);
    fill(brush, colors[i % colors.length], () => brush.roundRect(-size, -size * 0.6, size * 2, size * 1.2, 2));
    brush.restore();
  }
}
/** Stars around a head that was hit. */
export function stars(brush: Brush, x: number, y: number, t: number, color: string) {
  for (let i = 0; i < 4; i++) {
    const angle = t * 3.2 + (i * TAU) / 4;
    const near = 0.75 + Math.sin(angle) * 0.25;
    brush.save();
    brush.translate(x + Math.cos(angle) * 25, y + Math.sin(angle) * 6.5);
    brush.rotate(t * 2 + i);
    brush.scale(near, near);
    fill(brush, color, () => { for (let k = 0; k < 10; k++) { const r = k % 2 ? 2.4 : 5.8; const a = (k / 10) * TAU; if (k) brush.lineTo(Math.cos(a) * r, Math.sin(a) * r); else brush.moveTo(r, 0); } });
    brush.restore();
  }
}

/** Ready videos end as a card by the words, or as a fan of cards. */
export const prize = (index: number, now: Moment): Spot => ({ x: PRIZE.x + index * 9, y: PRIZE.y - index * 3, w: now.count > 1 ? 134 : 148, rot: -4 + index * 7 + Math.sin(now.t * 1.7) * 0.7, front: 9 - index });
