import React, { useEffect, useRef, useState } from 'react';
import { BannerAnimationId } from '../types/suite';
import { normalizeBannerAnimation, parseBannerPosition } from '../utils/cardBanner';

interface AnimatedBannerEffectProps {
  imageSrc?: string | null;
  bannerPosition?: string;
  animationEffect?: BannerAnimationId;
  fallbackGradient: string;
  onImageError?: () => void;
}

interface Ripple {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  alpha: number;
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

function easeInOutQuad(t: number): number {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

export const AnimatedBannerEffect: React.FC<AnimatedBannerEffectProps> = ({
  imageSrc,
  bannerPosition,
  animationEffect,
  fallbackGradient,
  onImageError,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [loadedImage, setLoadedImage] = useState<HTMLImageElement | null>(null);
  const onErrorRef = useRef(onImageError);
  onErrorRef.current = onImageError;
  const positionRef = useRef(parseBannerPosition(bannerPosition));
  positionRef.current = parseBannerPosition(bannerPosition);

  const activeEffect = normalizeBannerAnimation(animationEffect);

  useEffect(() => {
    if (!imageSrc) {
      setLoadedImage(null);
      return;
    }

    let cancelled = false;
    const img = new Image();
    img.referrerPolicy = 'no-referrer';
    img.onload = () => {
      if (!cancelled) {
        setLoadedImage(img);
      }
    };
    img.onerror = () => {
      if (!cancelled) {
        setLoadedImage(null);
        onErrorRef.current?.();
      }
    };
    img.src = imageSrc;

    return () => {
      cancelled = true;
    };
  }, [imageSrc]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let prefersReducedMotion = reducedMotionQuery.matches;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let rafId = 0;
    let startTime = performance.now();
    const ripples: Ripple[] = [];
    let lastRippleAt = 0;

    const pointer = {
      targetX: 0.5,
      targetY: 0.5,
      currentX: 0.5,
      currentY: 0.5,
      active: false,
    };

    const resizeCanvas = () => {
      const rect = container.getBoundingClientRect();
      width = Math.max(1, Math.floor(rect.width));
      height = Math.max(1, Math.floor(rect.height));
      dpr = Math.min(window.devicePixelRatio || 1, 2);

      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const addRipple = (x: number, y: number, force = false) => {
      const now = performance.now();
      if (!force && now - lastRippleAt < 140) return;
      lastRippleAt = now;
      ripples.push({
        x,
        y,
        radius: 6,
        maxRadius: Math.max(width, height) * 0.36,
        alpha: 0.34,
      });
      if (ripples.length > 8) ripples.shift();
    };

    const updatePointer = (clientX: number, clientY: number, spawnRipple: boolean) => {
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const relX = Math.min(rect.width, Math.max(0, clientX - rect.left));
      const relY = Math.min(rect.height, Math.max(0, clientY - rect.top));
      pointer.targetX = relX / rect.width;
      pointer.targetY = relY / rect.height;
      pointer.active = true;
      if (spawnRipple) {
        addRipple(relX, relY);
      }
    };

    const onMouseMove = (e: MouseEvent) => updatePointer(e.clientX, e.clientY, true);
    const onMouseEnter = (e: MouseEvent) => updatePointer(e.clientX, e.clientY, true);
    const onMouseLeave = () => {
      pointer.active = false;
      pointer.targetX = 0.5;
      pointer.targetY = 0.5;
    };
    const onTouchStart = (e: TouchEvent) => {
      if (e.touches[0]) {
        updatePointer(e.touches[0].clientX, e.touches[0].clientY, true);
      }
    };
    const onTouchMove = (e: TouchEvent) => {
      if (e.touches[0]) {
        updatePointer(e.touches[0].clientX, e.touches[0].clientY, true);
      }
    };

    const drawCoverImage = (
      img: HTMLImageElement,
      offsetX: number,
      offsetY: number,
      scale: number,
      edgeBufferRatio = 0
    ) => {
      const imgW = img.naturalWidth || width;
      const imgH = img.naturalHeight || height;
      const baseScale = Math.max(width / imgW, height / imgH) * scale;
      const drawW = imgW * baseScale;
      const drawH = imgH * baseScale;
      const { x: pctX, y: pctY } = positionRef.current;
      const minX = Math.min(0, width - drawW);
      const minY = Math.min(0, height - drawH);
      const normX = edgeBufferRatio + (pctX / 100) * (1 - edgeBufferRatio * 2);
      const normY = edgeBufferRatio + (pctY / 100) * (1 - edgeBufferRatio * 2);
      const dx = Math.max(minX, Math.min(0, (width - drawW) * normX + offsetX));
      const dy = Math.max(minY, Math.min(0, (height - drawH) * normY + offsetY));
      ctx.drawImage(img, dx, dy, drawW, drawH);
    };

    const drawSheen = (t: number, alpha = 0.14, speed = 0.22) => {
      const sweepCycle = (t * speed) % 1;
      const sweepX = -width * 0.4 + sweepCycle * width * 1.8;
      const sheenGrad = ctx.createLinearGradient(sweepX - 90, 0, sweepX + 90, height);
      sheenGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
      sheenGrad.addColorStop(0.5, `rgba(255, 255, 255, ${alpha})`);
      sheenGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = sheenGrad;
      ctx.fillRect(0, 0, width, height);
    };

    const drawInteractiveRipples = () => {
      for (let i = ripples.length - 1; i >= 0; i--) {
        const r = ripples[i];
        r.radius += 2.6;
        r.alpha *= 0.955;
        if (r.alpha < 0.01 || r.radius > r.maxRadius) {
          ripples.splice(i, 1);
          continue;
        }
        ctx.beginPath();
        ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(255, 255, 255, ${r.alpha.toFixed(3)})`;
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
    };

    const renderSliceKenBurns = (elapsed: number, t: number, parallaxX: number, parallaxY: number) => {
      const kbScale = 1.06 + Math.sin(t * 0.45) * 0.035;
      const kbX = Math.sin(t * 0.32) * 8 + parallaxX;
      const kbY = Math.cos(t * 0.26) * 6 + parallaxY;

      if (loadedImage) {
        const revealDuration = 1150;
        if (elapsed < revealDuration) {
          const sliceCount = 10;
          const sliceWidth = width / sliceCount;

          for (let i = 0; i < sliceCount; i++) {
            const delay = i * 55;
            const localP = Math.max(0, Math.min(1, (elapsed - delay) / 620));
            const eased = easeOutCubic(localP);
            if (eased <= 0) continue;

            const sx = Math.floor(i * sliceWidth);
            const sw = i === sliceCount - 1 ? width - sx : Math.ceil(sliceWidth) + 1;
            const slideOffset = (1 - eased) * (i % 2 === 0 ? -28 : 28);

            ctx.save();
            ctx.beginPath();
            ctx.rect(sx, 0, sw, height * eased);
            ctx.clip();
            ctx.globalAlpha = eased;
            drawCoverImage(loadedImage, kbX, kbY + slideOffset, kbScale + (1 - eased) * 0.08);
            ctx.restore();
          }
        } else {
          drawCoverImage(loadedImage, kbX, kbY, kbScale);
        }
      }

      drawSheen(t, 0.14, 0.22);
    };

    const renderZoomPan = (elapsed: number, t: number, parallaxX: number, parallaxY: number) => {
      const entryP = Math.min(1, elapsed / 1200);
      const entryEase = easeOutCubic(entryP);
      const entryZoomBonus = (1 - entryEase) * 0.14;
      const kbScale = 1.09 + Math.sin(t * 0.32) * 0.055 + entryZoomBonus;
      const panX = Math.sin(t * 0.24) * 16 + parallaxX * 0.85;
      const panY = Math.cos(t * 0.19) * 11 + parallaxY * 0.85;

      if (loadedImage) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, 0.2 + entryEase * 0.8);
        drawCoverImage(loadedImage, panX, panY, kbScale, 0.08);
        ctx.restore();
      }

      // Soft cinematic light bloom drifting diagonally
      const bloomX = width * (0.5 + Math.sin(t * 0.35) * 0.28);
      const bloomY = height * (0.4 + Math.cos(t * 0.28) * 0.2);
      const bloomGrad = ctx.createRadialGradient(
        bloomX,
        bloomY,
        8,
        bloomX,
        bloomY,
        Math.max(width, height) * 0.55
      );
      bloomGrad.addColorStop(0, 'rgba(255, 255, 255, 0.14)');
      bloomGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = bloomGrad;
      ctx.fillRect(0, 0, width, height);
    };

    const renderWaveRipple = (elapsed: number, t: number, parallaxX: number, parallaxY: number) => {
      const entryP = Math.min(1, elapsed / 950);
      const entryEase = easeOutCubic(entryP);

      if (loadedImage) {
        const bandH = 6;
        const bands = Math.ceil(height / bandH);
        const waveAmp = 4.5 + (1 - entryEase) * 12;

        for (let b = 0; b < bands; b++) {
          const y = b * bandH;
          const phase = t * 2.1 + y * 0.032;
          const waveX = Math.sin(phase) * waveAmp + parallaxX * 0.65;
          const waveY = Math.cos(t * 0.7 + y * 0.01) * 2.5 + parallaxY * 0.55;

          ctx.save();
          ctx.beginPath();
          ctx.rect(0, y, width, bandH + 1);
          ctx.clip();
          ctx.globalAlpha = Math.min(1, 0.25 + entryEase * 0.75);
          drawCoverImage(loadedImage, waveX, waveY, 1.09, 0.1);
          ctx.restore();
        }
      }

      // Ambient drifting caustic water rings
      for (let i = 0; i < 2; i++) {
        const ringCycle = (t * 0.26 + i * 0.5) % 1;
        const rx = width * (0.3 + i * 0.42 + Math.sin(t * 0.3 + i) * 0.08);
        const ry = height * (0.45 + Math.cos(t * 0.25 + i) * 0.14);
        const radius = 14 + ringCycle * Math.max(width, height) * 0.38;
        const alpha = (1 - ringCycle) * 0.16;
        ctx.beginPath();
        ctx.arc(rx, ry, radius, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(255, 255, 255, ${alpha.toFixed(3)})`;
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }

      drawSheen(t, 0.12, 0.3);
    };

    const renderCurtainSplit = (elapsed: number, t: number, parallaxX: number, parallaxY: number) => {
      const floatScale = 1.055 + Math.cos(t * 0.38) * 0.025;
      const floatX = Math.sin(t * 0.28) * 6 + parallaxX * 0.8;
      const floatY = Math.sin(t * 0.48) * 5 + parallaxY * 0.8;

      if (loadedImage) {
        const revealDuration = 1050;
        if (elapsed < revealDuration) {
          const p = easeInOutQuad(Math.min(1, elapsed / revealDuration));
          const halfW = (width / 2) * p;
          const seamGapSlide = (1 - p) * 26;

          // Left curtain opening outward from center
          ctx.save();
          ctx.beginPath();
          ctx.rect(width / 2 - halfW, 0, halfW, height);
          ctx.clip();
          ctx.globalAlpha = 0.2 + p * 0.8;
          drawCoverImage(loadedImage, floatX - seamGapSlide, floatY, floatScale + (1 - p) * 0.08, 0.08);
          ctx.restore();

          // Right curtain opening outward from center
          ctx.save();
          ctx.beginPath();
          ctx.rect(width / 2, 0, halfW, height);
          ctx.clip();
          ctx.globalAlpha = 0.2 + p * 0.8;
          drawCoverImage(loadedImage, floatX + seamGapSlide, floatY, floatScale + (1 - p) * 0.08, 0.08);
          ctx.restore();

          // Soft vertical reveal seam glow
          const seamAlpha = (1 - p) * 0.55;
          if (seamAlpha > 0.01) {
            ctx.fillStyle = `rgba(255, 255, 255, ${seamAlpha.toFixed(3)})`;
            ctx.fillRect(width / 2 - halfW - 1, 0, 2, height);
            ctx.fillRect(width / 2 + halfW - 1, 0, 2, height);
          }
        } else {
          drawCoverImage(loadedImage, floatX, floatY, floatScale, 0.06);
        }
      }

      // Soft dual side highlight sweep
      const glowAlpha = 0.08 + Math.sin(t * 0.9) * 0.03;
      const edgeGrad = ctx.createLinearGradient(0, 0, width, 0);
      edgeGrad.addColorStop(0, `rgba(255, 255, 255, ${glowAlpha.toFixed(3)})`);
      edgeGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0)');
      edgeGrad.addColorStop(1, `rgba(255, 255, 255, ${glowAlpha.toFixed(3)})`);
      ctx.fillStyle = edgeGrad;
      ctx.fillRect(0, 0, width, height);
    };

    const renderParallaxGlow = (elapsed: number, t: number) => {
      const entryP = Math.min(1, elapsed / 850);
      const entryEase = easeOutCubic(entryP);

      const idleX = 0.5 + Math.sin(t * 0.55) * 0.14;
      const idleY = 0.45 + Math.cos(t * 0.42) * 0.12;
      const focusX = pointer.active ? pointer.currentX : idleX;
      const focusY = pointer.active ? pointer.currentY : idleY;

      const deepParallaxX = (focusX - 0.5) * -28;
      const deepParallaxY = (focusY - 0.5) * -20;

      if (loadedImage) {
        ctx.save();
        ctx.globalAlpha = entryEase;
        drawCoverImage(loadedImage, deepParallaxX, deepParallaxY, 1.12, 0.14);
        ctx.restore();
      }

      // Luminous cursor/orbital spotlight following focal point
      const spotX = focusX * width;
      const spotY = focusY * height;
      const spotRadius = Math.max(width, height) * 0.58;
      const spotGrad = ctx.createRadialGradient(spotX, spotY, 4, spotX, spotY, spotRadius);
      spotGrad.addColorStop(0, 'rgba(255, 255, 255, 0.24)');
      spotGrad.addColorStop(0.45, 'rgba(255, 255, 255, 0.08)');
      spotGrad.addColorStop(1, 'rgba(0, 0, 0, 0.14)');
      ctx.fillStyle = spotGrad;
      ctx.fillRect(0, 0, width, height);
    };

    const renderFrame = (now: number, animate: boolean) => {
      ctx.clearRect(0, 0, width, height);

      if (!animate) {
        if (loadedImage) {
          drawCoverImage(loadedImage, 0, 0, 1.02);
        }
        return;
      }

      const elapsed = now - startTime;
      const t = elapsed * 0.001;

      pointer.currentX += (pointer.targetX - pointer.currentX) * 0.08;
      pointer.currentY += (pointer.targetY - pointer.currentY) * 0.08;

      const parallaxX = (pointer.currentX - 0.5) * -14;
      const parallaxY = (pointer.currentY - 0.5) * -10;

      switch (activeEffect) {
        case 'zoom-pan':
          renderZoomPan(elapsed, t, parallaxX, parallaxY);
          break;
        case 'wave-ripple':
          renderWaveRipple(elapsed, t, parallaxX, parallaxY);
          break;
        case 'curtain-split':
          renderCurtainSplit(elapsed, t, parallaxX, parallaxY);
          break;
        case 'parallax-glow':
          renderParallaxGlow(elapsed, t);
          break;
        case 'slice-kenburns':
        default:
          renderSliceKenBurns(elapsed, t, parallaxX, parallaxY);
          break;
      }

      drawInteractiveRipples();
    };

    const tick = (now: number) => {
      renderFrame(now, true);
      rafId = window.requestAnimationFrame(tick);
    };

    startTime = performance.now();
    resizeCanvas();

    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            resizeCanvas();
            if (prefersReducedMotion) renderFrame(performance.now(), false);
          })
        : null;
    resizeObserver?.observe(container);

    const handleMotionChange = (e: MediaQueryListEvent) => {
      prefersReducedMotion = e.matches;
      window.cancelAnimationFrame(rafId);
      if (prefersReducedMotion) {
        renderFrame(performance.now(), false);
      } else {
        startTime = performance.now();
        rafId = window.requestAnimationFrame(tick);
      }
    };

    container.addEventListener('mousemove', onMouseMove, { passive: true });
    container.addEventListener('mouseenter', onMouseEnter, { passive: true });
    container.addEventListener('mouseleave', onMouseLeave);
    container.addEventListener('touchstart', onTouchStart, { passive: true });
    container.addEventListener('touchmove', onTouchMove, { passive: true });
    reducedMotionQuery.addEventListener('change', handleMotionChange);

    if (prefersReducedMotion) {
      renderFrame(performance.now(), false);
    } else {
      rafId = window.requestAnimationFrame(tick);
    }

    return () => {
      window.cancelAnimationFrame(rafId);
      resizeObserver?.disconnect();
      container.removeEventListener('mousemove', onMouseMove);
      container.removeEventListener('mouseenter', onMouseEnter);
      container.removeEventListener('mouseleave', onMouseLeave);
      container.removeEventListener('touchstart', onTouchStart);
      container.removeEventListener('touchmove', onTouchMove);
      reducedMotionQuery.removeEventListener('change', handleMotionChange);
    };
  }, [loadedImage, activeEffect]);

  return (
    <div
      ref={containerRef}
      className="absolute inset-0 overflow-hidden"
      style={{ background: fallbackGradient }}
    >
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="w-full h-full block select-none"
      />
      <div
        className="absolute inset-0 bg-gradient-to-b from-black/20 via-transparent to-black/15 pointer-events-none"
        aria-hidden="true"
      />
    </div>
  );
};
