// The capybara that runs the press: same drawing as the skater, on its feet.
import { COLORS as C, clamp, lerp, smooth } from './world.js';

const TAU = Math.PI * 2;
const FUR = { base: '#b0743f', dark: '#8c5730', deep: '#6f4326', light: '#cb9259', nose: '#4a2c1c' };
const BLUE = '#1f3fe0';

/** The space the drawing needs, with the feet at (0, 0). */
export const WORKER = { left: -96, top: -350, width: 256, height: 358 };

function shape(g, color, draw) {
  g.fillStyle = color;
  g.beginPath();
  draw(g);
  g.fill();
}

function limb(g, color, width, from, to, bend) {
  g.strokeStyle = color;
  g.lineWidth = width;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(...from);
  g.quadraticCurveTo((from[0] + to[0]) / 2 + bend[0], (from[1] + to[1]) / 2 + bend[1], ...to);
  g.stroke();
}

/**
 * `pull` brings the lever down, `joy` throws the arms up, `fright` makes it jump
 * and lose its hat for a moment. All of them go from 0 to 1. `look` turns the
 * head: up is -1, down is 1. `bored` taps a foot and looks around.
 */
export function drawWorker(g, { t, pull = 0, joy = 0, fright = 0, look = 0, bored = 0 }) {
  const calm = 1 - Math.max(joy, fright);
  const breath = Math.sin(t * 2.4) * 2 * calm;
  const hop = Math.abs(Math.sin(t * 9)) * 26 * joy + Math.sin(fright * Math.PI) * 34;
  const blink = Math.sin(t * 0.9) > 0.985 || Math.sin(t * 1.7 + 1) > 0.994;

  // The lever stands on its own post, in front of the machine.
  const pivot = [118, -96];
  const angle = lerp(-1.2, -3.3, smooth(pull));
  const knob = [pivot[0] + Math.cos(angle) * 84, pivot[1] + Math.sin(angle) * 84];
  shape(g, C.ink, () => g.roundRect(100, -108, 36, 108, 8));
  shape(g, '#4d6bff', () => g.roundRect(106, -84, 24, 78, 4));
  shape(g, C.sunny, () => g.roundRect(111, -66, 14, 8, 4));
  limb(g, C.ink, 13, pivot, knob, [0, 0]);
  limb(g, '#e8c98a', 5, pivot, knob, [0, 0]);
  shape(g, C.ink, () => g.arc(...pivot, 13, 0, TAU));

  g.save();
  g.translate(0, -hop);
  const lean = lerp(0, -9, pull) + lerp(0, -6, fright);
  const top = -168 + breath + pull * 8;
  const shoulder = [6 + lean, top + 34];
  const wave = Math.sin(t * 16) * 14 * joy;
  const near = [lerp(knob[0], 84, joy), lerp(knob[1] + hop, -284 + wave, joy)];
  const far = [lerp(knob[0] - 4, -74, joy), lerp(knob[1] + hop + 10, -262 - wave, joy)];
  if (fright > 0.05) { near[0] = lerp(near[0], 62, fright); near[1] = lerp(near[1], -168, fright); far[0] = lerp(far[0], -10, fright); far[1] = lerp(far[1], -166, fright); }

  limb(g, FUR.deep, 25, [-14 + lean, top + 36], far, [-10, lerp(22, 0, joy)]);

  // Legs and boots. The boots stay down when nothing makes it jump.
  for (const side of [-30, 28]) {
    shape(g, FUR.deep, () => g.roundRect(side - 17, -52, 34, 42, 12));
    g.save();
    g.translate(side - 16, 0);
    if (side > 0) g.rotate(-Math.max(0, Math.sin(t * 8)) * 0.32 * bored * (Math.sin(t * 0.8) > -0.2 ? 1 : 0));
    shape(g, C.ink, () => g.roundRect(-4, -20, 48, 20, [12, 16, 5, 5]));
    g.restore();
  }

  const body = () => {
    g.moveTo(-40 + lean, top + 4);
    g.bezierCurveTo(-74, top + 40, -78, -40, -46, -28);
    g.bezierCurveTo(-20, -20, 26, -20, 46, -28);
    g.bezierCurveTo(76, -42, 66, top + 40, 40 + lean, top + 2);
    g.closePath();
  };
  shape(g, FUR.base, body);
  g.save();
  g.beginPath();
  body();
  g.clip();
  shape(g, FUR.light, () => g.ellipse(34, top + 40, 34, 40, 0, 0, TAU));
  // Overalls, in the blue of the machine.
  shape(g, BLUE, () => {
    g.moveTo(-90, -86);
    g.quadraticCurveTo(-20, -74, -20 + lean, top + 58);
    g.lineTo(44 + lean, top + 58);
    g.quadraticCurveTo(46, -78, 90, -88);
    g.lineTo(90, 0);
    g.lineTo(-90, 0);
  });
  shape(g, '#1a33ba', () => g.ellipse(-52, -34, 34, 44, 0, 0, TAU));
  shape(g, '#4d6bff', () => g.roundRect(-4, -86, 40, 28, 7));
  g.strokeStyle = BLUE;
  g.lineWidth = 13;
  g.beginPath();
  g.moveTo(-12 + lean, top + 62);
  g.lineTo(-30 + lean, top - 10);
  g.moveTo(36 + lean, top + 62);
  g.lineTo(28 + lean, top - 10);
  g.stroke();
  g.restore();
  for (const x of [-11, 35]) shape(g, C.sunny, () => g.arc(x + lean, top + 66, 5.5, 0, TAU));

  const nearArm = () => {
    limb(g, '#a56a38', 27, shoulder, near, [lerp(-14, 24, joy), lerp(24, 0, joy)]);
    shape(g, FUR.deep, () => g.arc(near[0], near[1], 14, 0, TAU));
  };
  // Thrown up, the arm goes behind the head: the smile is the point.
  if (joy > 0.3) nearArm();

  g.save();
  g.translate(-4 + lean, top - 8);
  g.rotate(-0.04 - Math.max(0, Math.sin(t * 0.8 + 2.4)) * 0.16 * bored + look * 0.2 + pull * 0.1 - fright * 0.16 - joy * 0.12 + Math.sin(t * 2.1) * 0.014 * calm);
  g.scale(1.04, 1.04);
  shape(g, FUR.dark, () => g.arc(-31, -47, 15, 0, TAU));
  shape(g, FUR.deep, () => g.arc(-30, -46, 8, 0, TAU));
  const head = () => {
    g.moveTo(-46, 16);
    g.bezierCurveTo(-58, -18, -50, -56, -14, -60);
    g.bezierCurveTo(14, -63, 44, -58, 68, -51);
    g.bezierCurveTo(90, -45, 97, -34, 97, -18);
    g.lineTo(96, 6);
    g.bezierCurveTo(95, 24, 80, 30, 62, 29);
    g.bezierCurveTo(30, 30, -6, 34, -46, 16);
    g.closePath();
  };
  shape(g, FUR.base, head);
  g.save();
  g.beginPath();
  head();
  g.clip();
  shape(g, FUR.dark, () => g.ellipse(98, -10, 44, 54, 0, 0, TAU));
  shape(g, FUR.light, () => g.ellipse(0, -62, 60, 12, 0.05, 0, TAU));
  g.globalAlpha = 0.55;
  shape(g, '#e8704f', () => g.ellipse(24, 1, 15, 9, 0, 0, TAU));
  g.globalAlpha = 1;
  g.restore();
  shape(g, FUR.nose, () => g.ellipse(86, -36, 9, 6, 0.5, 0, TAU));

  g.strokeStyle = FUR.nose;
  g.lineCap = 'round';
  g.lineWidth = 4;
  if (fright > 0.3) {
    shape(g, FUR.nose, () => g.ellipse(78, 9, 10, 9, 0, 0, TAU));
  } else if (joy > 0.3) {
    shape(g, FUR.nose, () => { g.moveTo(94, 0); g.quadraticCurveTo(80, 28, 54, 4); g.quadraticCurveTo(76, 8, 94, 0); });
  } else {
    g.beginPath();
    g.moveTo(95, 3);
    g.quadraticCurveTo(78, 13, 58, 7);
    g.stroke();
  }

  if (fright > 0.3) {
    shape(g, '#fff', () => g.arc(27, -30, 14, 0, TAU));
    shape(g, FUR.nose, () => g.arc(31, -30, 5, 0, TAU));
  } else if (joy > 0.3 || blink) {
    g.lineWidth = 5;
    g.beginPath();
    g.arc(26, -26, 8, Math.PI * 1.08, Math.PI * 1.92);
    g.stroke();
  } else {
    shape(g, FUR.nose, () => g.arc(26, -29, 7.5, 0, TAU));
    shape(g, '#fff', () => g.arc(28.5, -31, 2.3, 0, TAU));
    shape(g, FUR.base, () => g.rect(15, -40, 23, 9));
    g.lineWidth = 3.5;
    g.beginPath();
    g.moveTo(16, -31.5);
    g.lineTo(36, -30.5);
    g.stroke();
  }

  // Hard hat. It flies up with a scare and comes back.
  g.save();
  g.translate(-2, -Math.sin(fright * Math.PI) * 34);
  g.rotate(-0.07 - fright * 0.22);
  shape(g, C.sunny, () => {
    g.moveTo(-46, -44);
    g.bezierCurveTo(-46, -100, 38, -106, 46, -51);
    g.quadraticCurveTo(0, -60, -46, -44);
  });
  shape(g, '#ffe07a', () => { g.moveTo(-30, -62); g.quadraticCurveTo(-24, -84, -4, -88); g.quadraticCurveTo(-16, -78, -20, -60); });
  shape(g, '#e59f00', () => {
    g.moveTo(-52, -44);
    g.quadraticCurveTo(0, -63, 66, -50);
    g.quadraticCurveTo(69, -42, 60, -41);
    g.quadraticCurveTo(0, -53, -48, -34);
  });
  shape(g, '#fff2d9', () => g.roundRect(-3, -84, 22, 18, 5));
  shape(g, C.violet, () => { g.moveTo(4, -81); g.lineTo(15, -75); g.lineTo(4, -69); });
  g.restore();
  g.restore();

  // Sweat, only while the scare lasts.
  if (fright > 0.15) {
    for (const [x, y, k] of [[-70, -230, 0], [-84, -196, 0.3], [96, -262, 0.15]]) {
      const u = clamp(fright * 1.3 - k);
      g.globalAlpha = Math.sin(u * Math.PI);
      shape(g, '#8fd6ff', () => { const dx = x * (1 + u * 0.12); g.arc(dx, y, 6, 0, Math.PI); g.lineTo(dx, y - 14); });
      g.globalAlpha = 1;
    }
  }

  if (joy <= 0.3) nearArm();
  g.restore();
  shape(g, C.tomato, () => g.arc(...knob, 13, 0, TAU));
  shape(g, '#ff8d7e', () => g.arc(knob[0] - 4, knob[1] - 4, 4, 0, TAU));
}
