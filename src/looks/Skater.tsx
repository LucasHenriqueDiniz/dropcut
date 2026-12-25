// The skater of the film of the site. It rides on the progress of an export.
import { useEffect, useRef } from 'react';
import { drawCapybara } from './capybara.js';

export function Skater({ riding, joy = false, className }: { riding: boolean; joy?: boolean; className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const node = canvas.current!;
    const brush = node.getContext('2d')!;
    const moving = riding && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    let request = 0;
    const paint = (time: number) => {
      brush.clearRect(0, 0, node.width, node.height);
      drawCapybara(brush, { x: node.width * 0.47, y: node.height - 8, scale: 0.98, t: moving ? time / 1000 : 0.4, joy: joy ? 1 : 0, crouch: moving ? 0.3 + Math.sin(time / 300) * 0.2 : 0, withBird: true });
      if (moving) request = requestAnimationFrame(paint);
    };
    request = requestAnimationFrame(paint);
    return () => cancelAnimationFrame(request);
  }, [riding, joy]);
  return <canvas ref={canvas} className={className} width={400} height={400} aria-hidden />;
}
