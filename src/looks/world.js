export const COLORS = {
  skyTop: '#e23f6b',
  skyMid: '#ff7448',
  skyLow: '#ffc062',
  sun: '#fff4cb',
  cloud: '#ff9a68',
  hillFar: '#c0425f',
  hillNear: '#86305c',
  hillRim: '#a63b5f',
  sea: '#17858c',
  seaDeep: '#0f6274',
  glint: '#ffdc93',
  sand: '#f8cf95',
  sandDark: '#eab274',
  pave: '#fff2d9',
  ink: '#2a1a3e',
  leaf: '#1f6b57',
  leafLight: '#2f8f6c',
  trunk: '#7a4330',
  violet: '#8b3df5',
  tomato: '#f2432f',
  sunny: '#ffc928',
  mint: '#4fd1a5',
};
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, u) => a + (b - a) * u;
export const smooth = (u) => { const x = clamp(u); return x * x * (3 - 2 * x); };
