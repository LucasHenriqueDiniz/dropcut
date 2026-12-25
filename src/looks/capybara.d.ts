type Brush = CanvasRenderingContext2D;
export function drawCapybara(g: Brush, pose: { x: number; y: number; scale?: number; t: number; rot?: number; crouch?: number; joy?: number; withBird?: boolean; board?: boolean; wheels?: number; walk?: number; stride?: number; push?: number; dizzy?: number; asleep?: number }): void;
export function bird(g: Brush, x: number, y: number, t: number, flying?: number): void;
export function crab(g: Brush, x: number, y: number, s: number, t: number, card?: string): void;
export function cat(g: Brush, x: number, y: number, s: number): void;
export function skateboard(g: Brush, t: number, spin?: number): void;
