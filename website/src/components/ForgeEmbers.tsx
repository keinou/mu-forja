"use client";

import { useEffect, useRef } from "react";

interface Ember {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  maxAlpha: number;
  life: number;
  maxLife: number;
  layer: 0 | 1 | 2; // 0 = far bokeh, 1 = mid spark, 2 = near bright cinder
  hue: number;
  phase: number;
  sway: number;
}

export function ForgeEmbers({
  density = "hero",
  className = "",
}: {
  density?: "hero" | "subtle";
  className?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    const reduceMotion =
      typeof window !== "undefined" &&
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let rafId = 0;
    let inView = true;
    let pageVisible = !document.hidden;
    let pointerX = 0;
    let pointerY = 0;
    let targetPointerX = 0;
    let targetPointerY = 0;

    const embers: Ember[] = [];

    function spawn(randomY: boolean): Ember {
      const r = Math.random();
      const layer: 0 | 1 | 2 = r < 0.34 ? 0 : r < 0.8 ? 1 : 2;
      const baseSpeed = density === "hero" ? 1 : 0.65;
      const vy =
        layer === 0
          ? -(0.22 + Math.random() * 0.32) * baseSpeed
          : layer === 1
            ? -(0.55 + Math.random() * 0.75) * baseSpeed
            : -(1.05 + Math.random() * 1.15) * baseSpeed;
      const size =
        layer === 0
          ? 2.4 + Math.random() * 3.4
          : layer === 1
            ? 1.2 + Math.random() * 2.1
            : 1.0 + Math.random() * 1.6;
      const maxAlpha =
        density === "hero"
          ? layer === 0
            ? 0.28 + Math.random() * 0.22
            : layer === 1
              ? 0.55 + Math.random() * 0.35
              : 0.75 + Math.random() * 0.25
          : layer === 0
            ? 0.16 + Math.random() * 0.14
            : layer === 1
              ? 0.3 + Math.random() * 0.22
              : 0.42 + Math.random() * 0.22;

      const maxLife = 150 + Math.random() * 220;
      return {
        x: Math.random() * (width || 1200),
        y: randomY ? Math.random() * (height || 700) : (height || 700) + 12 + Math.random() * 48,
        vx: (Math.random() - 0.5) * (layer === 2 ? 0.55 : 0.28),
        vy,
        size,
        alpha: randomY ? maxAlpha * (0.4 + Math.random() * 0.6) : 0,
        maxAlpha,
        life: randomY ? Math.random() * maxLife : 0,
        maxLife,
        layer,
        hue: 16 + Math.random() * 28, // molten ember orange (#d9521e) to forge gold (#f5c876)
        phase: Math.random() * Math.PI * 2,
        sway: 0.25 + Math.random() * 0.65,
      };
    }

    function resize() {
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      width = Math.max(1, Math.floor(rect.width));
      height = Math.max(1, Math.floor(rect.height));
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);

      const isMobile = width < 640;
      const targetCount =
        density === "hero"
          ? isMobile
            ? 44
            : 88
          : isMobile
            ? 18
            : 32;

      while (embers.length < targetCount) embers.push(spawn(true));
      if (embers.length > targetCount) embers.length = targetCount;
    }

    function drawFrame(t: number, step: boolean) {
      if (!ctx) return;
      ctx.clearRect(0, 0, width, height);

      // Smooth pointer parallax
      pointerX += (targetPointerX - pointerX) * 0.04;
      pointerY += (targetPointerY - pointerY) * 0.04;

      // Subtle furnace floor glow on hero
      if (density === "hero") {
        const floorGrad = ctx.createRadialGradient(
          width * 0.52 + pointerX * 24,
          height * 1.06,
          10,
          width * 0.52,
          height * 0.96,
          Math.max(width * 0.62, 340)
        );
        floorGrad.addColorStop(0, "rgba(235, 96, 32, 0.22)");
        floorGrad.addColorStop(0.45, "rgba(212, 136, 48, 0.09)");
        floorGrad.addColorStop(1, "rgba(11, 9, 8, 0)");
        ctx.fillStyle = floorGrad;
        ctx.fillRect(0, 0, width, height);
      }

      ctx.globalCompositeOperation = "lighter";

      for (let i = 0; i < embers.length; i++) {
        const e = embers[i];
        if (step) {
          e.life += 1;
          const swayX = Math.sin(t * 0.0014 * e.sway + e.phase) * (0.28 + e.layer * 0.16);
          e.x += e.vx + swayX;
          e.y += e.vy;

          const p = e.life / e.maxLife;
          const fadeIn = Math.min(1, p * 5);
          const fadeOut = Math.max(0, 1 - Math.max(0, (p - 0.62) / 0.38));
          const flicker = 0.78 + 0.22 * Math.sin(t * 0.008 + e.phase * 3);
          e.alpha = e.maxAlpha * fadeIn * fadeOut * flicker;

          if (e.y < -24 || e.life >= e.maxLife || e.x < -40 || e.x > width + 40) {
            embers[i] = spawn(false);
            continue;
          }
        }

        const parallaxMul = e.layer === 0 ? 6 : e.layer === 1 ? 14 : 24;
        const px = e.x + pointerX * parallaxMul;
        const py = e.y + pointerY * (parallaxMul * 0.5);

        const glowRadius = e.size * (e.layer === 0 ? 4.2 : e.layer === 1 ? 3.2 : 2.6);
        const grad = ctx.createRadialGradient(px, py, 0, px, py, glowRadius);
        const light = e.layer === 2 ? 78 : e.layer === 1 ? 62 : 54;
        grad.addColorStop(0, `hsla(${e.hue}, 98%, ${light}%, ${e.alpha.toFixed(3)})`);
        grad.addColorStop(0.38, `hsla(${Math.max(10, e.hue - 8)}, 92%, 48%, ${(e.alpha * 0.55).toFixed(3)})`);
        grad.addColorStop(1, "rgba(217, 82, 30, 0)");

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(px, py, glowRadius, 0, Math.PI * 2);
        ctx.fill();

        // Crisp spark core & velocity streak on mid/near embers
        if (e.layer >= 1) {
          ctx.strokeStyle = `hsla(${e.hue + 10}, 100%, 84%, ${(e.alpha * 0.85).toFixed(3)})`;
          ctx.lineWidth = Math.max(0.8, e.size * 0.65);
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(px - e.vx * 3.2, py - e.vy * (e.layer === 2 ? 4.6 : 2.6));
          ctx.stroke();
        }
      }

      ctx.globalCompositeOperation = "source-over";
    }

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const io = new IntersectionObserver(
      (entries) => {
        inView = entries[0]?.isIntersecting ?? true;
        if (inView && pageVisible && !reduceMotion && !rafId) {
          rafId = requestAnimationFrame(loop);
        }
      },
      { threshold: 0.01 }
    );
    io.observe(canvas);

    const onVis = () => {
      pageVisible = !document.hidden;
      if (inView && pageVisible && !reduceMotion && !rafId) {
        rafId = requestAnimationFrame(loop);
      }
    };
    document.addEventListener("visibilitychange", onVis);

    const onMove = (ev: PointerEvent) => {
      if (window.innerWidth < 768) return;
      targetPointerX = (ev.clientX / window.innerWidth - 0.5) * 2;
      targetPointerY = (ev.clientY / window.innerHeight - 0.5) * 2;
    };
    window.addEventListener("pointermove", onMove, { passive: true });

    function loop(now: number) {
      if (!inView || !pageVisible) {
        rafId = 0;
        return;
      }
      drawFrame(now, true);
      rafId = requestAnimationFrame(loop);
    }

    if (reduceMotion) {
      drawFrame(0, false);
    } else {
      rafId = requestAnimationFrame(loop);
    }

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      ro.disconnect();
      io.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pointermove", onMove);
    };
  }, [density]);

  return (
    <canvas
      ref={canvasRef}
      className={`forge-embers forge-embers-${density} ${className}`.trim()}
      aria-hidden="true"
    />
  );
}
