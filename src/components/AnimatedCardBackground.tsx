import React, { useEffect, useRef } from 'react';
import { CardThemeId } from '../types/suite';

interface AnimatedCardBackgroundProps {
  accentColor?: string;
  cardTheme?: CardThemeId;
  className?: string;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  alpha: number;
  pulsePhase: number;
}

interface ThemePalette {
  bgTop: string;
  bgMid: string;
  bgBottom: string;
  glowRgb: string;
  lineRgb: string;
  waveRgb: string;
}

function hexToRgbTuple(hex?: string): [number, number, number] | null {
  if (!hex) return null;
  const clean = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function getThemePalette(cardTheme?: CardThemeId, accentColor?: string): ThemePalette {
  const accentRgb = hexToRgbTuple(accentColor);
  switch (cardTheme) {
    case 'deep-navy':
      return {
        bgTop: '#030d1e',
        bgMid: '#071c3d',
        bgBottom: '#04122a',
        glowRgb: accentRgb ? `${accentRgb[0]}, ${accentRgb[1]}, ${accentRgb[2]}` : '59, 130, 246',
        lineRgb: '147, 197, 253',
        waveRgb: '37, 99, 235',
      };
    case 'emerald-corporate':
      return {
        bgTop: '#041a1a',
        bgMid: '#0a3330',
        bgBottom: '#04201f',
        glowRgb: accentRgb ? `${accentRgb[0]}, ${accentRgb[1]}, ${accentRgb[2]}` : '20, 184, 166',
        lineRgb: '153, 246, 228',
        waveRgb: '15, 118, 110',
      };
    case 'slate-minimal':
      return {
        bgTop: '#090d16',
        bgMid: '#131c2e',
        bgBottom: '#0b111e',
        glowRgb: accentRgb ? `${accentRgb[0]}, ${accentRgb[1]}, ${accentRgb[2]}` : '148, 163, 184',
        lineRgb: '203, 213, 225',
        waveRgb: '71, 85, 105',
      };
    case 'classic-blue':
    default:
      return {
        bgTop: '#04152d',
        bgMid: '#082957',
        bgBottom: '#051c3d',
        glowRgb: accentRgb ? `${accentRgb[0]}, ${accentRgb[1]}, ${accentRgb[2]}` : '56, 189, 248',
        lineRgb: '186, 230, 253',
        waveRgb: '0, 116, 217',
      };
  }
}

export const AnimatedCardBackground: React.FC<AnimatedCardBackgroundProps> = ({
  accentColor,
  cardTheme = 'classic-blue',
  className = 'fixed inset-0',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const palette = getThemePalette(cardTheme, accentColor);
    const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let prefersReducedMotion = reducedMotionQuery.matches;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let particles: Particle[] = [];
    let rafId = 0;
    let time = 0;

    const pointer = {
      x: -9999,
      y: -9999,
      active: false,
    };

    const createParticles = (w: number, h: number): Particle[] => {
      const area = w * h;
      const count = Math.max(28, Math.min(72, Math.round(area / 18000)));
      const list: Particle[] = [];
      for (let i = 0; i < count; i++) {
        list.push({
          x: Math.random() * w,
          y: Math.random() * h,
          vx: (Math.random() - 0.5) * 0.42,
          vy: (Math.random() - 0.5) * 0.42,
          radius: 1.4 + Math.random() * 2.2,
          alpha: 0.35 + Math.random() * 0.5,
          pulsePhase: Math.random() * Math.PI * 2,
        });
      }
      return list;
    };

    const resizeCanvas = () => {
      const parent = canvas.parentElement;
      const rect = parent
        ? parent.getBoundingClientRect()
        : { width: window.innerWidth, height: window.innerHeight };
      width = Math.max(1, Math.floor(rect.width));
      height = Math.max(1, Math.floor(rect.height));
      dpr = Math.min(window.devicePixelRatio || 1, 2);

      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      particles = createParticles(width, height);
    };

    const handlePointerMove = (clientX: number, clientY: number) => {
      const rect = canvas.getBoundingClientRect();
      const relX = clientX - rect.left;
      const relY = clientY - rect.top;
      if (relX >= 0 && relX <= rect.width && relY >= 0 && relY <= rect.height) {
        pointer.x = relX;
        pointer.y = relY;
        pointer.active = true;
      } else {
        pointer.active = false;
      }
    };

    const onMouseMove = (e: MouseEvent) => handlePointerMove(e.clientX, e.clientY);
    const onTouchMove = (e: TouchEvent) => {
      if (e.touches[0]) {
        handlePointerMove(e.touches[0].clientX, e.touches[0].clientY);
      }
    };
    const onPointerLeave = () => {
      pointer.active = false;
    };

    const drawWaves = (t: number) => {
      const waveConfigs = [
        { amp: 28, freq: 0.0045, speed: 0.012, baseRatio: 0.28, opacity: 0.14 },
        { amp: 36, freq: 0.0032, speed: -0.009, baseRatio: 0.58, opacity: 0.12 },
        { amp: 24, freq: 0.0054, speed: 0.015, baseRatio: 0.82, opacity: 0.16 },
      ];

      for (const wave of waveConfigs) {
        ctx.beginPath();
        const baseY = height * wave.baseRatio;
        ctx.moveTo(0, height);
        for (let x = 0; x <= width; x += 24) {
          const y =
            baseY +
            Math.sin(x * wave.freq + t * wave.speed) * wave.amp +
            Math.cos(x * wave.freq * 0.55 - t * wave.speed * 0.7) * (wave.amp * 0.45);
          ctx.lineTo(x, y);
        }
        ctx.lineTo(width, height);
        ctx.closePath();
        ctx.fillStyle = `rgba(${palette.waveRgb}, ${wave.opacity})`;
        ctx.fill();
      }
    };

    const renderFrame = (animate: boolean) => {
      const bgGrad = ctx.createLinearGradient(0, 0, width, height);
      bgGrad.addColorStop(0, palette.bgTop);
      bgGrad.addColorStop(0.5, palette.bgMid);
      bgGrad.addColorStop(1, palette.bgBottom);
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, width, height);

      // Ambient corner glow orbs
      const orb1 = ctx.createRadialGradient(
        width * 0.2,
        height * 0.18,
        0,
        width * 0.2,
        height * 0.18,
        Math.max(width, height) * 0.55
      );
      orb1.addColorStop(0, `rgba(${palette.glowRgb}, 0.28)`);
      orb1.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = orb1;
      ctx.fillRect(0, 0, width, height);

      const orb2 = ctx.createRadialGradient(
        width * 0.85,
        height * 0.82,
        0,
        width * 0.85,
        height * 0.82,
        Math.max(width, height) * 0.5
      );
      orb2.addColorStop(0, `rgba(${palette.lineRgb}, 0.16)`);
      orb2.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = orb2;
      ctx.fillRect(0, 0, width, height);

      drawWaves(time);

      const maxDist = Math.min(135, Math.max(90, width * 0.18));
      const maxDistSq = maxDist * maxDist;

      // Update positions & draw particles
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        if (animate) {
          p.x += p.vx;
          p.y += p.vy;

          if (pointer.active) {
            const dx = pointer.x - p.x;
            const dy = pointer.y - p.y;
            const distSq = dx * dx + dy * dy;
            if (distSq > 1 && distSq < 190 * 190) {
              const force = 0.008;
              p.x += dx * force * 0.25;
              p.y += dy * force * 0.25;
            }
          }

          if (p.x < -10) p.x = width + 10;
          else if (p.x > width + 10) p.x = -10;
          if (p.y < -10) p.y = height + 10;
          else if (p.y > height + 10) p.y = -10;
        }

        const pulse = 0.78 + 0.22 * Math.sin(time * 0.03 + p.pulsePhase);
        const alpha = p.alpha * pulse;

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${palette.lineRgb}, ${alpha.toFixed(3)})`;
        ctx.fill();
      }

      // Draw constellation connections
      ctx.lineWidth = 0.8;
      for (let i = 0; i < particles.length; i++) {
        const a = particles[i];
        for (let j = i + 1; j < particles.length; j++) {
          const b = particles[j];
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          const distSq = dx * dx + dy * dy;
          if (distSq < maxDistSq) {
            const ratio = 1 - Math.sqrt(distSq) / maxDist;
            ctx.strokeStyle = `rgba(${palette.lineRgb}, ${(ratio * 0.28).toFixed(3)})`;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
          }
        }

        if (pointer.active) {
          const dx = a.x - pointer.x;
          const dy = a.y - pointer.y;
          const distSq = dx * dx + dy * dy;
          const pointerRange = maxDist * 1.25;
          if (distSq < pointerRange * pointerRange) {
            const ratio = 1 - Math.sqrt(distSq) / pointerRange;
            ctx.strokeStyle = `rgba(255, 255, 255, ${(ratio * 0.42).toFixed(3)})`;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(pointer.x, pointer.y);
            ctx.stroke();
          }
        }
      }

      if (animate) {
        time += 1;
      }
    };

    const tick = () => {
      renderFrame(true);
      rafId = window.requestAnimationFrame(tick);
    };

    resizeCanvas();

    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            resizeCanvas();
            if (prefersReducedMotion) renderFrame(false);
          })
        : null;

    if (resizeObserver && canvas.parentElement) {
      resizeObserver.observe(canvas.parentElement);
    }

    const handleMotionChange = (e: MediaQueryListEvent) => {
      prefersReducedMotion = e.matches;
      window.cancelAnimationFrame(rafId);
      if (prefersReducedMotion) {
        renderFrame(false);
      } else {
        tick();
      }
    };

    window.addEventListener('resize', resizeCanvas);
    window.addEventListener('mousemove', onMouseMove, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('mouseleave', onPointerLeave);
    reducedMotionQuery.addEventListener('change', handleMotionChange);

    if (prefersReducedMotion) {
      renderFrame(false);
    } else {
      tick();
    }

    return () => {
      window.cancelAnimationFrame(rafId);
      resizeObserver?.disconnect();
      window.removeEventListener('resize', resizeCanvas);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('mouseleave', onPointerLeave);
      reducedMotionQuery.removeEventListener('change', handleMotionChange);
    };
  }, [accentColor, cardTheme]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`${className} w-full h-full pointer-events-none select-none`}
    />
  );
};
