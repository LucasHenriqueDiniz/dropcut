import { COLORS as C, clamp, lerp } from './world.js';

const TAU = Math.PI * 2;
const FUR = { base: '#b0743f', dark: '#8c5730', deep: '#6f4326', light: '#cb9259', nose: '#4a2c1c' };

function shape(g, color, draw) {
  g.fillStyle = color;
  g.beginPath();
  draw(g);
  g.fill();
}

export function skateboard(g, t, spin = 1) {
  shape(g, C.tomato, () => {
    g.moveTo(-122, -40);
    g.quadraticCurveTo(-108, -25, -88, -25);
    g.lineTo(88, -25);
    g.quadraticCurveTo(108, -25, 122, -40);
    g.quadraticCurveTo(126, -30, 116, -22);
    g.quadraticCurveTo(104, -13, 88, -13);
    g.lineTo(-88, -13);
    g.quadraticCurveTo(-104, -13, -116, -22);
    g.quadraticCurveTo(-126, -30, -122, -40);
  });
  for (const x of [-64, 64]) {
    shape(g, C.ink, () => g.roundRect(x - 13, -18, 26, 9, 4));
    shape(g, C.sunny, () => g.arc(x, -1, 14, 0, TAU));
    g.save();
    g.translate(x, -1);
    g.rotate(t * 14 * spin);
    shape(g, C.ink, () => { g.arc(0, 0, 5, 0, TAU); g.roundRect(-2, -11, 4, 22, 2); });
    g.restore();
  }
}

/** A great kiskadee: the bird that rides on capybaras. */
export function bird(g, x, y, t, flying = 0) {
  g.save();
  g.translate(x, y);
  const flap = flying ? Math.sin(t * 22) : 0;
  shape(g, '#6b4630', () => { g.moveTo(-30, -16); g.lineTo(-52, -10 + flap * 3); g.lineTo(-28, -6); });
  shape(g, C.sunny, () => g.ellipse(-8, -18, 24, 18, -0.15, 0, TAU));
  shape(g, C.pave, () => g.arc(13, -31, 14, 0, TAU));
  shape(g, C.ink, () => { g.moveTo(1, -40); g.quadraticCurveTo(14, -50, 27, -38); g.lineTo(26, -33); g.quadraticCurveTo(13, -42, 0, -34); });
  shape(g, C.ink, () => g.roundRect(4, -32, 24, 6, 3));
  shape(g, '#fff', () => g.arc(17, -30, 1.8, 0, TAU));
  shape(g, C.ink, () => { g.moveTo(26, -32); g.lineTo(43, -27); g.lineTo(26, -23); });
  if (flying) {
    shape(g, '#8a5a3c', () => { g.moveTo(-22, -24); g.quadraticCurveTo(-14, -34 - 40 * flap, 4, -44 - 46 * flap); g.quadraticCurveTo(10, -26, 2, -16); });
  } else {
    shape(g, '#8a5a3c', () => g.ellipse(-14, -20, 18, 11, 0.2, 0, TAU));
    g.strokeStyle = C.ink;
    g.lineWidth = 2.5;
    g.beginPath();
    g.moveTo(-10, -2); g.lineTo(-10, 4);
    g.moveTo(-3, -2); g.lineTo(-3, 4);
    g.stroke();
  }
  g.restore();
}

/**
 * The skater. The origin is the point where the wheels touch the ground.
 * `crouch` goes from 0 to 1, `joy` closes the eye into a smile.
 */
export function drawCapybara(g, { x, y, scale = 1, t, rot = 0, crouch = 0, joy = 0, withBird = true, board = true, wheels = 1, walk = 0, stride = 0, push = 0, dizzy = 0, asleep = 0 }) {
  g.save();
  g.translate(x, y);
  g.scale(scale, scale);
  if (rot) {
    g.translate(0, -100);
    g.rotate(rot);
    g.translate(0, 100);
  }
  if (board) skateboard(g, t, wheels);

  const bob = Math.sin(t * 5.2) * 2.2 * (1 - crouch);
  const drop = crouch * 22 + bob;
  // `stride` is the phase of the walk: the legs go in pairs, crossed, as in any animal with four.
  const leg = (lx, color, lean, phase = 0) => { g.save(); if (walk) g.translate(Math.sin(stride + phase) * 17 * walk, -Math.max(0, Math.cos(stride + phase)) * 13 * walk); shape(g, color, () => {
    const top = -78 + drop;
    g.moveTo(lx - 15, top);
    g.lineTo(lx - 12 + lean, -31);
    g.quadraticCurveTo(lx - 10 + lean, -24, lx + lean, -24);
    g.lineTo(lx + 17 + lean, -24);
    g.quadraticCurveTo(lx + 22 + lean, -28, lx + 14 + lean, -36);
    g.lineTo(lx + 15, top);
  }); g.restore(); };
  leg(-46, FUR.deep, -6, Math.PI);
  leg(70, FUR.deep, 4, 0);

  g.save();
  g.translate(0, drop);

  // Barrel of a body, lit from behind by the sun.
  const body = () => {
    g.moveTo(-86, -52);
    g.bezierCurveTo(-122, -62, -128, -118, -108, -146);
    g.bezierCurveTo(-88, -176, -30, -182, 24, -176);
    g.bezierCurveTo(74, -172, 104, -146, 102, -104);
    g.bezierCurveTo(100, -66, 74, -50, 40, -48);
    g.bezierCurveTo(0, -44, -52, -44, -86, -52);
    g.closePath();
  };
  shape(g, FUR.base, body);
  g.save();
  g.beginPath();
  body();
  g.clip();
  shape(g, FUR.dark, () => g.ellipse(-10, -34, 130, 46, 0, 0, TAU));
  shape(g, FUR.light, () => { g.moveTo(-130, -190); g.lineTo(60, -190); g.quadraticCurveTo(40, -166, -20, -166); g.quadraticCurveTo(-90, -166, -112, -120); g.lineTo(-140, -110); });
  g.restore();

  // Head: a blunt block, which is what makes it a capybara.
  g.save();
  g.translate(84, -150);
  g.rotate(-0.04 + crouch * 0.16 + push * 0.34 + asleep * 0.42 + dizzy * (0.12 + Math.sin(t * 3) * 0.08) + Math.sin(t * 2.6) * 0.012);
  shape(g, FUR.dark, () => g.arc(-31, -47, 14, 0, TAU));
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
  g.globalAlpha = 0.5;
  shape(g, '#e8704f', () => g.ellipse(24, 0, 15, 9, 0, 0, TAU));
  g.globalAlpha = 1;
  g.restore();
  shape(g, FUR.nose, () => { g.ellipse(86, -36, 9, 6, 0.5, 0, TAU); });
  g.strokeStyle = FUR.nose;
  g.lineCap = 'round';
  g.lineWidth = 4;
  g.beginPath();
  g.moveTo(95, 3);
  g.quadraticCurveTo(78, 13 + joy * 7, 58, 7 - joy * 4);
  g.stroke();

  // Eye: half closed most of the time. Nothing bothers a capybara.
  if (dizzy > 0.5) {
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(18, -37); g.lineTo(34, -21);
    g.moveTo(34, -37); g.lineTo(18, -21);
    g.stroke();
  } else if (push > 0.5) {
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(17, -36); g.lineTo(31, -29); g.lineTo(17, -22);
    g.stroke();
  } else if (asleep > 0.5) {
    g.lineWidth = 5;
    g.beginPath();
    g.arc(26, -32, 8, Math.PI * 0.08, Math.PI * 0.92);
    g.stroke();
  } else if (joy > 0.5) {
    g.lineWidth = 5;
    g.beginPath();
    g.arc(26, -28, 8, Math.PI * 1.08, Math.PI * 1.92);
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

  // Helmet, in the violet of the DropCut icon.
  g.strokeStyle = C.ink;
  g.lineWidth = 4.5;
  g.beginPath();
  g.moveTo(-10, -52);
  g.quadraticCurveTo(-16, -10, 8, 27);
  g.stroke();
  shape(g, C.violet, () => {
    g.moveTo(-46, -45);
    g.bezierCurveTo(-46, -98, 36, -104, 44, -53);
    g.quadraticCurveTo(0, -61, -46, -45);
  });
  shape(g, '#fff', () => {
    g.moveTo(-9, -84);
    g.lineTo(12, -73);
    g.lineTo(-8, -63);
  });
  shape(g, '#6d28d9', () => {
    g.moveTo(-50, -46);
    g.quadraticCurveTo(0, -64, 52, -52);
    g.quadraticCurveTo(54, -45, 48, -44);
    g.quadraticCurveTo(0, -55, -46, -37);
  });
  g.restore();

  if (withBird) bird(g, -42, -176, t);
  g.restore();

  leg(-68, FUR.dark, -8, 0);
  leg(48, FUR.dark, 6, Math.PI);
  g.restore();
}

/** A crab holding up its score. */
export function crab(g, x, y, s, t, card) {
  g.save();
  g.translate(x, y - Math.abs(Math.sin(t * 7)) * 14 * s);
  g.scale(s, s);
  if (card) {
    g.save();
    g.translate(0, -92);
    g.rotate(Math.sin(t * 6) * 0.08);
    shape(g, C.ink, () => g.roundRect(-5, 0, 10, 60, 4));
    shape(g, '#fff', () => g.roundRect(-46, -58, 92, 68, 14));
    g.fillStyle = C.ink;
    g.font = '900 52px Anybody, "Arial Black", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(card, 0, -22);
    g.restore();
  }
  g.strokeStyle = '#c42f22';
  g.lineWidth = 8;
  g.lineCap = 'round';
  for (const side of [-1, 1]) {
    for (const k of [0, 1, 2]) {
      g.beginPath();
      g.moveTo(side * 34, -20 + k * 5);
      g.quadraticCurveTo(side * (58 + k * 4), -26 + k * 8, side * (62 - k * 6), 2);
      g.stroke();
    }
    g.beginPath();
    g.moveTo(side * 36, -34);
    g.quadraticCurveTo(side * 62, -48, side * (card ? 26 : 56), -74);
    g.stroke();
    shape(g, C.tomato, () => g.arc(side * (card ? 22 : 58), -80, 16, 0, TAU));
  }
  shape(g, C.tomato, () => g.ellipse(0, -28, 48, 30, 0, 0, TAU));
  for (const side of [-1, 1]) {
    shape(g, C.tomato, () => g.roundRect(side * 15 - 4, -70, 8, 24, 4));
    shape(g, '#fff', () => g.arc(side * 15, -72, 10, 0, TAU));
    shape(g, C.ink, () => g.arc(side * 15 + 2, -72, 5, 0, TAU));
  }
  g.strokeStyle = C.ink;
  g.lineWidth = 4;
  g.beginPath();
  g.arc(0, -28, 13, 0.25, Math.PI - 0.25);
  g.stroke();
  g.restore();
}

/** The face of an orange cat that has seen better. */
export function cat(g, x, y, s) {
  g.save();
  g.translate(x, y);
  g.scale(s, s);
  for (const side of [-1, 1]) {
    shape(g, '#f08a3c', () => { g.moveTo(side * 8, -28); g.lineTo(side * 34, -44); g.lineTo(side * 38, -6); });
    shape(g, '#ffc9a8', () => { g.moveTo(side * 18, -27); g.lineTo(side * 31, -35); g.lineTo(side * 33, -14); });
  }
  shape(g, '#f08a3c', () => g.ellipse(0, 4, 40, 34, 0, 0, TAU));
  shape(g, '#c9622a', () => { for (const k of [-11, -3, 5]) g.roundRect(k, -30, 6, k === -3 ? 17 : 12, 3); });
  shape(g, '#ffe3cb', () => g.ellipse(0, 18, 21, 15, 0, 0, TAU));
  for (const side of [-1, 1]) {
    shape(g, '#fff', () => g.arc(side * 17, 0, 10, 0, TAU));
    shape(g, C.ink, () => g.ellipse(side * 16, 2, 4, 7, 0, 0, TAU));
    shape(g, '#f08a3c', () => g.rect(side * 17 - 11, -11, 22, 9));
  }
  shape(g, '#d8485a', () => { g.moveTo(-5, 10); g.lineTo(5, 10); g.lineTo(0, 16); });
  g.strokeStyle = C.ink;
  g.lineWidth = 2.6;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(0, 16); g.lineTo(0, 20);
  g.moveTo(-9, 24); g.quadraticCurveTo(0, 17, 9, 24);
  for (const side of [-1, 1]) for (const k of [14, 21]) { g.moveTo(side * 26, k); g.lineTo(side * 48, k + (k - 17)); }
  g.stroke();
  g.restore();
}
