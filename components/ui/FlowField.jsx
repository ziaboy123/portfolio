'use client';

import { useEffect, useRef } from 'react';

// Hero background: fine lines drifting through a slowly changing current.
// A few run red. The mouse pushes them aside. Stops when off screen.
export default function FlowField() {
  const ref = useRef(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas.getContext('2d');
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let W = 0, H = 0, calm = null, raf = 0, visible = true, t = 0;
    const parts = [];
    const mouse = { x: -9999, y: -9999 };

    const angle = (x, y) =>
      Math.sin(x * 0.0019 + t * 0.00011) * 0.9 +
      Math.cos(y * 0.0024 - t * 0.00009) * 0.8 +
      Math.sin((x - y) * 0.0011 + t * 0.00005) * 0.5;

    // New lines start anywhere on screen, so the whole hero stays evenly covered.
    function spawn(p) {
      p.x = Math.random() * W;
      p.y = Math.random() * H;
      p.life = 200 + Math.random() * 400;
    }

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = canvas.clientWidth; H = canvas.clientHeight;
      canvas.width = W * dpr; canvas.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
      // Darker oval behind the centred text so it always reads.
      calm = ctx.createRadialGradient(W / 2, H * 0.46, 0, W / 2, H * 0.46, Math.min(W, 900) * 0.55);
      calm.addColorStop(0, 'rgba(0, 0, 0, 0.14)');
      calm.addColorStop(1, 'rgba(0, 0, 0, 0)');
      const want = Math.round(Math.min(2600, (W * H) / 520));
      while (parts.length < want) { const p = { red: Math.random() < 0.06 }; spawn(p); parts.push(p); }
      parts.length = want;
    }

    function frame() {
      t += 16;
      ctx.fillStyle = 'rgba(0, 0, 0, 0.075)'; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = calm; ctx.fillRect(0, 0, W, H);
      const grey = new Path2D(), red = new Path2D();
      for (const p of parts) {
        const a = angle(p.x, p.y);
        let vx = Math.cos(a) * 0.9 + 0.75, vy = Math.sin(a) * 0.9;
        const mx = p.x - mouse.x, my = p.y - mouse.y, m2 = mx * mx + my * my;
        if (m2 < 14000) { const f = 60 / (m2 + 200); vx += mx * f; vy += my * f; }
        const px = p.x, py = p.y;
        p.x += vx; p.y += vy;
        if (--p.life < 0 || p.x > W + 10 || p.y < -10 || p.y > H + 10) { spawn(p); continue; }
        const path = p.red ? red : grey;
        path.moveTo(px, py); path.lineTo(p.x, p.y);
      }
      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(170, 170, 182, 0.3)'; ctx.stroke(grey);
      ctx.lineWidth = 1.4;
      ctx.strokeStyle = 'rgba(220, 45, 45, 0.75)'; ctx.stroke(red);
    }

    function loop() {
      frame();
      raf = visible && !document.hidden ? requestAnimationFrame(loop) : 0;
    }
    const start = () => { if (!reduce && !raf && visible && !document.hidden) raf = requestAnimationFrame(loop); };

    const onMove = (e) => {
      if (e.pointerType !== 'mouse') return;
      const r = canvas.getBoundingClientRect();
      mouse.x = e.clientX - r.left; mouse.y = e.clientY - r.top;
    };
    const ro = new ResizeObserver(() => { resize(); if (reduce) for (let i = 0; i < 240; i++) frame(); });
    ro.observe(canvas);
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; start(); });
    io.observe(canvas);
    document.addEventListener('visibilitychange', start);
    window.addEventListener('pointermove', onMove);
    resize();
    if (reduce) { for (let i = 0; i < 240; i++) frame(); } else start();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect(); io.disconnect();
      document.removeEventListener('visibilitychange', start);
      window.removeEventListener('pointermove', onMove);
    };
  }, []);

  return <canvas ref={ref} className="hero-flow" aria-hidden="true" />;
}
