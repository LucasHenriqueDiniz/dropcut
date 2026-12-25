// The part of the app that picks bitrate, size and frame rate, ported from
// src-tauri/src/quality.rs. tests/planner.test.ts compares it with answers
// recorded from the app, so the numbers on the page are the numbers you get.

export interface Source { height: number; fps: number; aspect: number }
export interface Plan { videoKbps: number; audioKbps: number; height: number; fps: number; fits: boolean }

export const PHONE_OR_GAME: Source = { height: 1080, fps: 60, aspect: 16 / 9 };

const MIN_VIDEO_KBPS = 16;
const HEIGHTS = [1080, 900, 720, 600, 540, 480, 432, 360, 288, 240, 180];
const RATES = [60, 50, 30, 24, 20, 15];

const overhead = (fps: number, sampleRate: number) => ((fps * 12 + (sampleRate / 1024) * 22) * 8) / 1000;
const motion = (fps: number) => (fps >= 48 ? 1 : fps >= 30 ? 0.96 : fps >= 24 ? 0.82 : fps >= 20 ? 0.52 : fps >= 15 ? 0.34 : 0.2);
const pixels = (height: number, fps: number, aspect: number) => height * aspect * height * fps;

function framePlan(kbps: number, source: Source): [number, number] {
  const heights = [Math.min(source.height, 1080), ...HEIGHTS.filter((h) => h < source.height)];
  const rates = [...new Set([...RATES, source.fps, ...(source.fps % 2 ? [] : [source.fps / 2])])]
    .filter((fps) => fps <= source.fps && fps <= 60 && fps >= 15)
    .sort((a, b) => b - a);
  let best: [number, number] = [source.height, source.fps];
  let bestScore = -1;
  for (const height of heights) {
    for (const fps of rates) {
      const even = source.fps >= 100 || source.fps % fps === 0 ? 1 : 0.9;
      const sharp = Math.sqrt(Math.min(1, (kbps * 1000) / pixels(height, fps, source.aspect) / 0.035));
      const score = (height / 1080) ** 0.35 * motion(fps) * even * sharp;
      if (score > bestScore) [bestScore, best] = [score, [height, fps]];
    }
  }
  return best;
}

function audioPlan(total: number): [number, number] {
  if (total <= 0) return [0, 0];
  const wanted = total >= 2000 ? 128 : total >= 800 ? 96 : total >= 320 ? 64 : total >= 150 ? 48 : 32;
  let kbps = Math.min(wanted, Math.trunc(total * 0.22));
  if (kbps < 20) {
    if (total - 20 < MIN_VIDEO_KBPS) return [0, 0];
    kbps = 20;
  }
  return [kbps, kbps <= 24 ? 22050 : kbps <= 40 ? 32000 : 48000];
}

export function plan(targetMib: number, seconds: number, source: Source = PHONE_OR_GAME): Plan {
  const gross = (targetMib * 1024 * 1024 * 0.98 * 8) / seconds / 1000;
  let fps = 30;
  let sampleRate = 22050;
  let result!: Plan;
  for (let round = 0; round < 2; round++) {
    const total = Math.max(0, Math.floor(gross - overhead(fps, sampleRate)));
    const [audioKbps, rate] = audioPlan(total);
    const fits = total - audioKbps >= MIN_VIDEO_KBPS;
    const kbps = Math.max(MIN_VIDEO_KBPS, total - audioKbps);
    const [height, chosen] = framePlan(kbps, source);
    const useful = Math.max(MIN_VIDEO_KBPS, Math.trunc((pixels(height, chosen, source.aspect) * 0.25) / 1000));
    [fps, sampleRate] = [chosen, rate];
    result = { videoKbps: Math.min(kbps, useful), audioKbps, height, fps, fits };
  }
  return result;
}
