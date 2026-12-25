// A video as a card: a picture with a frame, drawn in the scene so that it never
// blinks while it changes size.
import { RATIO, fill, type Brush, type Spot } from './stage';

export interface Look { place: 'parked' | 'carried' | 'prize' | 'fallen'; ready: boolean; squash: number; held: boolean }

export function drawCard(brush: Brush, picture: HTMLImageElement, spot: Spot, { place, ready, squash, held }: Look) {
  const w = spot.w * (held ? 1.04 : 1);
  const h = w * RATIO;
  const edge = place === 'prize' ? 5 : place === 'parked' ? 2 : 3;
  const round = place === 'prize' ? 13 : place === 'parked' ? 6 : 8;
  brush.save();
  brush.translate(spot.x, spot.y);
  brush.rotate((spot.rot * Math.PI) / 180);
  brush.scale((spot.stretch ?? 1) * squash, 2 - squash);
  if (place !== 'parked') { brush.globalAlpha = 0.26; fill(brush, '#120d1b', () => brush.roundRect(-w / 2 + 1, -h / 2 + (place === 'prize' ? 8 : 4), w, h, round)); brush.globalAlpha = 1; }
  const frame = ready && place === 'parked' ? '#4fd1a5' : place === 'prize' ? (held ? '#5b2fd6' : '#2a1a3e') : '#fbf4e6';
  fill(brush, frame, () => brush.roundRect(-w / 2, -h / 2, w, h, round));
  brush.beginPath();
  brush.roundRect(-w / 2 + edge, -h / 2 + edge, w - edge * 2, h - edge * 2, round - edge * 0.7);
  brush.clip();
  if (place === 'fallen') brush.filter = 'grayscale(0.7) brightness(0.8)';
  if (picture.complete && picture.naturalWidth) {
    // Fills the frame, as `object-fit: cover` does.
    const zoom = Math.max(w / picture.naturalWidth, h / picture.naturalHeight);
    brush.drawImage(picture, (-picture.naturalWidth * zoom) / 2, (-picture.naturalHeight * zoom) / 2, picture.naturalWidth * zoom, picture.naturalHeight * zoom);
  } else fill(brush, '#3d3157', () => brush.rect(-w / 2, -h / 2, w, h));
  brush.filter = 'none';
  if (place === 'parked') {
    fill(brush, ready ? 'rgb(79 209 165 / 0.78)' : 'rgb(27 21 38 / 0.42)', () => brush.rect(-w / 2, -h / 2, w, h));
    if (ready) { brush.strokeStyle = '#0d2f25'; brush.lineWidth = 3.4; brush.lineCap = 'round'; brush.lineJoin = 'round'; brush.beginPath(); brush.moveTo(-5, 0.5); brush.lineTo(-1.4, 4); brush.lineTo(5.4, -3.6); brush.stroke(); }
  }
  brush.restore();
}
