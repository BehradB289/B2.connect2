import React, { useEffect, useRef } from 'react';

interface RainCanvasProps {
  enabled: boolean;
  intensity: number; // 0..100
  liteMode: boolean;
}

interface Drop {
  x: number;
  y: number;
  len: number;
  speed: number;
  opacity: number;
  radius: number;
  isGlassDrop: boolean;
}

export const RainCanvas: React.FC<RainCanvasProps> = ({ enabled, intensity, liteMode }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (!enabled || liteMode || intensity <= 0 || prefersReduced) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }

    let rafId = 0;
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const dropCount = Math.max(18, Math.floor((intensity / 100) * 110));
    const glassDropsCount = Math.max(8, Math.floor((intensity / 100) * 26));

    const drops: Drop[] = [];
    for (let i = 0; i < dropCount; i++) {
      drops.push({
        x: Math.random() * width,
        y: Math.random() * height,
        len: 10 + Math.random() * 18,
        speed: 3.5 + Math.random() * 5,
        opacity: 0.06 + Math.random() * 0.14,
        radius: 0,
        isGlassDrop: false,
      });
    }
    for (let i = 0; i < glassDropsCount; i++) {
      drops.push({
        x: Math.random() * width,
        y: Math.random() * height,
        len: 0,
        speed: 0.12 + Math.random() * 0.35,
        opacity: 0.07 + Math.random() * 0.12,
        radius: 1.5 + Math.random() * 2.8,
        isGlassDrop: true,
      });
    }

    const handleResize = () => {
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };
    window.addEventListener('resize', handleResize);

    let lastTime = 0;
    const FRAME_INTERVAL = 42; // ~24fps calm rain, low CPU/battery

    const render = (now: number) => {
      rafId = window.requestAnimationFrame(render);
      if (document.hidden || now - lastTime < FRAME_INTERVAL) return;
      lastTime = now;

      ctx.clearRect(0, 0, width, height);

      for (const d of drops) {
        if (d.isGlassDrop) {
          ctx.beginPath();
          ctx.arc(d.x, d.y, d.radius, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(212, 163, 115, ${d.opacity})`;
          ctx.fill();
          d.y += d.speed * 1.4;
          if (d.y > height + 10) {
            d.y = -10;
            d.x = Math.random() * width;
          }
        } else {
          ctx.beginPath();
          ctx.moveTo(d.x, d.y);
          ctx.lineTo(d.x - d.len * 0.14, d.y + d.len);
          ctx.strokeStyle = `rgba(212, 163, 115, ${d.opacity})`;
          ctx.lineWidth = 1;
          ctx.stroke();

          d.y += d.speed * 1.6;
          d.x -= d.speed * 0.22;
          if (d.y > height + 20) {
            d.y = -20;
            d.x = Math.random() * (width + 100);
          }
        }
      }
    };

    rafId = window.requestAnimationFrame(render);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
    };
  }, [enabled, intensity, liteMode]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 h-full w-full"
    />
  );
};
