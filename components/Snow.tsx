"use client";
import { useEffect, useRef } from "react";

/** Soft falling dots behind the page. Skipped when the visitor prefers reduced motion. */
export default function Snow() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    let w = 0, h = 0, raf = 0;
    const resize = () => { w = canvas.width = window.innerWidth; h = canvas.height = window.innerHeight; };
    resize();
    window.addEventListener("resize", resize);
    const flakes = Array.from({ length: 55 }, () => ({
      x: Math.random() * w, y: Math.random() * h, r: 1.2 + Math.random() * 2.2,
      vy: 0.35 + Math.random() * 0.65, vx: (Math.random() - 0.5) * 0.35, a: 0.2 + Math.random() * 0.45,
    }));
    const draw = () => {
      ctx.clearRect(0, 0, w, h);
      for (const f of flakes) {
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(95,128,84,${f.a + 0.15})`;
        ctx.fill();
        f.y += f.vy;
        f.x += f.vx + Math.sin(f.y * 0.012) * 0.2;
        if (f.y > h + 4) { f.y = -4; f.x = Math.random() * w; }
        if (f.x > w + 4) f.x = -4;
        if (f.x < -4) f.x = w + 4;
      }
      raf = requestAnimationFrame(draw);
    };
    draw();
    return () => { cancelAnimationFrame(raf); window.removeEventListener("resize", resize); };
  }, []);
  return <canvas ref={ref} aria-hidden="true" className="fixed inset-0 w-full h-full pointer-events-none z-0" />;
}
