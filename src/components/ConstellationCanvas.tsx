import { useEffect, useRef } from 'react';

/**
 * A lightweight canvas "evidence constellation": a slowly turning network of
 * paper-like nodes with real-time links. No external libraries.
 */
export function ConstellationCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const SIZE = 520;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = SIZE * dpr;
    canvas.height = SIZE * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const radius = 182;
    const count = 112;
    const points: { x: number; y: number; z: number; big: boolean; warm: boolean }[] = [];
    const golden = Math.PI * (3 - Math.sqrt(5));

    for (let i = 0; i < count; i += 1) {
      const y = 1 - (i / (count - 1)) * 2;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      const theta = golden * i;
      points.push({
        x: Math.cos(theta) * r * radius,
        y: y * radius,
        z: Math.sin(theta) * r * radius,
        big: i % 13 === 0,
        warm: i % 5 === 0,
      });
    }

    const orbits: [number, number, number, number][] = [
      [224, 84, -0.32, 0.22],
      [212, 62, 0.42, 0.16],
      [196, 196, 0, 0.1],
    ];

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let angleY = 0.5;
    let targetTilt = 0;
    let tilt = 0.24;
    let raf = 0;
    let last = performance.now();

    const draw = (now: number) => {
      const dt = Math.min(40, now - last);
      last = now;
      if (!reduceMotion) angleY += dt * 0.00013;
      tilt += (targetTilt - tilt) * 0.045;

      ctx.clearRect(0, 0, SIZE, SIZE);
      const cx = SIZE / 2;
      const cy = SIZE / 2;
      const cosY = Math.cos(angleY);
      const sinY = Math.sin(angleY);
      const cosT = Math.cos(tilt);
      const sinT = Math.sin(tilt);

      // Orbit guides.
      ctx.save();
      ctx.translate(cx, cy);
      for (const [rx, ry, rot, alpha] of orbits) {
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, ry, rot, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(172, 143, 228, ${alpha})`;
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      ctx.restore();

      // Center glow.
      const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, 150);
      glow.addColorStop(0, 'rgba(127, 150, 86, 0.16)');
      glow.addColorStop(0.45, 'rgba(104, 66, 164, 0.13)');
      glow.addColorStop(1, 'rgba(5, 5, 7, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy, 160, 0, Math.PI * 2);
      ctx.fill();

      const projected = points.map((p) => {
        const x1 = p.x * cosY - p.z * sinY;
        const z1 = p.z * cosY + p.x * sinY;
        const y2 = p.y * cosT - z1 * sinT;
        const z2 = z1 * cosT + p.y * sinT;
        const scale = 430 / (430 + z2);
        return { x: cx + x1 * scale, y: cy + y2 * scale, z: z2, scale, big: p.big, warm: p.warm };
      });

      // Links.
      for (let i = 0; i < projected.length; i += 1) {
        for (let j = i + 1; j < projected.length; j += 1) {
          const a = projected[i];
          const b = projected[j];
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          const dist = Math.sqrt(dx * dx + dy * dy);
          if (dist < 43) {
            const depth = Math.max(0.25, Math.min(1, (radius - (a.z + b.z) / 2) / (2 * radius) + 0.15));
            const alpha = (1 - dist / 43) * 0.34 * depth;
            ctx.strokeStyle =
              i % 4 === 0 ? `rgba(169, 189, 120, ${alpha})` : `rgba(166, 134, 226, ${alpha})`;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
          }
        }
      }

      // Nodes.
      for (const p of projected) {
        const depth = (radius - p.z) / (2 * radius);
        const alpha = 0.2 + depth * 0.8;
        const baseColor = p.warm ? '169, 189, 120' : '186, 157, 240';
        if (p.big) {
          const halo = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, 15 * p.scale);
          halo.addColorStop(0, `rgba(${baseColor}, ${0.32 * alpha})`);
          halo.addColorStop(1, `rgba(${baseColor}, 0)`);
          ctx.fillStyle = halo;
          ctx.beginPath();
          ctx.arc(p.x, p.y, 15 * p.scale, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = `rgba(${baseColor}, ${alpha})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, (p.big ? 3 : 1.75) * p.scale, 0, Math.PI * 2);
        ctx.fill();
        if (p.big) {
          ctx.fillStyle = 'rgba(248, 246, 238, 0.92)';
          ctx.beginPath();
          ctx.arc(p.x, p.y, 1.15 * p.scale, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Light pulses that travel along the orbit guides, like signals moving
      // through a research pipeline.
      if (!reduceMotion) {
        const phase = now * 0.00042;
        ctx.save();
        ctx.translate(cx, cy);
        orbits.forEach(([rx, ry, rot], index) => {
          if (index === 2) return;
          const t = phase * (index === 0 ? 1 : -0.78) + index * 2.2;
          const px = Math.cos(t) * rx;
          const py = Math.sin(t) * ry;
          const rgb = index === 0 ? '185, 162, 234' : '189, 208, 141';
          ctx.save();
          ctx.rotate(rot);
          const trail = ctx.createRadialGradient(px, py, 0, px, py, 20);
          trail.addColorStop(0, `rgba(${rgb}, 0.9)`);
          trail.addColorStop(0.28, `rgba(${rgb}, 0.34)`);
          trail.addColorStop(1, `rgba(${rgb}, 0)`);
          ctx.fillStyle = trail;
          ctx.beginPath();
          ctx.arc(px, py, 20, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = `rgba(${rgb}, 0.96)`;
          ctx.beginPath();
          ctx.arc(px, py, 2.4, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        });
        ctx.restore();
      }

      if (!reduceMotion) raf = requestAnimationFrame(draw);
    };

    raf = requestAnimationFrame(draw);

    const onPointerMove = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      const nx = (event.clientX - rect.left) / rect.width - 0.5;
      const ny = (event.clientY - rect.top) / rect.height - 0.5;
      targetTilt = 0.24 + ny * 0.35;
      if (nx > 0) angleY += 0.0012;
      else angleY -= 0.0012;
    };
    const onPointerLeave = () => {
      targetTilt = 0.24;
    };
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerleave', onPointerLeave);

    return () => {
      cancelAnimationFrame(raf);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerleave', onPointerLeave);
    };
  }, []);

  return <canvas ref={canvasRef} className="constellation-canvas" aria-hidden="true" />;
}
