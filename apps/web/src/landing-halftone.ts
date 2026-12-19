// Procedural monochrome halftone / ordered-dithered 3D mathematical sculptures
// Inspired by architectural Swiss-grid engineering artwork (torus wave arch + 3D primitives).

const BAYER_4X4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

function bayerThreshold(x: number, y: number): number {
  const row = BAYER_4X4[((y | 0) & 3)]!;
  return ((row[(x | 0) & 3] ?? 0) + 0.5) / 16;
}

export function mountHeroHalftoneTorus(): { node: HTMLElement; dispose: () => void } {
  const wrap = document.createElement("div");
  wrap.className = "hero-halftone-stage";
  wrap.setAttribute("aria-hidden", "true");

  const canvas = document.createElement("canvas");
  canvas.className = "hero-halftone-canvas";
  wrap.append(canvas);

  let disposed = false;
  let isVisible = true;
  let rafId = 0;
  let pointerX = 0;
  let pointerY = 0;
  let phase = 0;
  let lastTs = 0;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const TAU = Math.PI * 2;
  const BUCKETS = 8;
  const bucketX: number[][] = Array.from({ length: BUCKETS }, () => []);
  const bucketY: number[][] = Array.from({ length: BUCKETS }, () => []);
  const bucketR: number[][] = Array.from({ length: BUCKETS }, () => []);

  function draw() {
    if (disposed) return;
    const rect = wrap.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(320, Math.round(rect.width || 960));
    const h = Math.max(190, Math.round(rect.height || 260));
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const isDark = document.documentElement.dataset.theme === "dark";
    const dotRgb = isDark ? "255, 255, 255" : "0, 0, 0";

    const cx = w * 0.5 + pointerX * 14;
    const cy = h * 1.18 + pointerY * 8;
    const majorR = Math.min(w * 0.37, h * 1.06);
    const minorR = majorR * 0.255;

    const step = w < 640 ? 4.4 : 4.8;
    const lightX = -0.35 + pointerX * 0.25;
    const lightY = -0.78 + pointerY * 0.2;
    const lightZ = 0.52;
    const lLen = Math.hypot(lightX, lightY, lightZ);
    const lx = lightX / lLen;
    const ly = lightY / lLen;
    const lz = lightZ / lLen;

    const maxExtent = majorR + minorR * 1.72;
    const minExtent = Math.max(0, majorR - minorR * 1.72);
    const minX = Math.max(8, Math.floor((cx - maxExtent) / step) * step);
    const maxX = Math.min(w - 8, Math.ceil((cx + maxExtent) / step) * step);
    const minY = Math.max(6, Math.floor((cy - maxExtent * 0.68) / step) * step);
    const invTiltY = 1 / 0.68;
    const maxDistFromSpine = minorR * 1.68;
    const maxExtentSq = maxExtent * maxExtent;
    const minExtentSq = minExtent * minExtent;

    for (let b = 0; b < BUCKETS; b++) {
      bucketX[b]!.length = 0;
      bucketY[b]!.length = 0;
      bucketR[b]!.length = 0;
    }

    for (let py = minY; py < h - 2; py += step) {
      const fadeBottom = py > h - 18 ? Math.max(0.25, (h - py) / 18) : 1;
      const dy = (py - cy) * invTiltY;
      const dySq = dy * dy;
      const rowIdx = ((py / step) | 0) & 3;
      const bayerRow = BAYER_4X4[rowIdx]!;

      for (let px = minX; px <= maxX; px += step) {
        const dx = px - cx;
        const radialSq = dx * dx + dySq;
        if (radialSq > maxExtentSq || radialSq < minExtentSq) continue;

        const radial = Math.sqrt(radialSq);
        const distFromSpine = Math.abs(radial - majorR);
        if (distFromSpine > maxDistFromSpine) continue;

        const angle = Math.atan2(dy, dx);
        const harmonicRipple =
          0.08 * Math.sin(angle * 10 - phase * 1.4) +
          0.04 * Math.cos(angle * 24 + phase * 2.1);

        const normDist = distFromSpine / (minorR * (1 + harmonicRipple));

        let inkDensity = 0;
        if (normDist <= 1.0) {
          const tubeCos = (radial - majorR) / minorR;
          const tubeSin = Math.sqrt(Math.max(0, 1 - tubeCos * tubeCos));
          const nx = Math.cos(angle) * tubeCos;
          const ny = Math.sin(angle) * tubeCos * 0.65 - 0.35 * tubeSin;
          const ndotl = nx * lx + ny * ly + tubeSin * lz;
          const groove = 0.5 + 0.5 * Math.sin(angle * 48 + tubeCos * 4.5 - phase * 0.8);
          const shade = Math.max(0.08, 0.88 - ndotl * 0.58) * (0.68 + 0.38 * groove);
          const rimSoftness = Math.pow(1 - Math.max(0, normDist - 0.72) / 0.28, 1.3);
          inkDensity = shade * rimSoftness;
        } else {
          const haloFalloff = Math.max(0, 1 - (normDist - 1.0) / 0.68);
          const waveGrain = 0.5 + 0.5 * Math.sin(px * 0.14 + py * 0.11 - phase);
          inkDensity = haloFalloff * haloFalloff * 0.42 * waveGrain;
        }

        inkDensity *= fadeBottom;
        if (inkDensity <= 0.04) continue;

        const thresh = ((bayerRow[((px / step) | 0) & 3] ?? 0) + 0.5) / 16;
        if (inkDensity > thresh * 0.86) {
          const radius = Math.min(step * 0.48, (0.32 + inkDensity * 0.68) * (step * 0.44));
          const alpha = Math.min(0.92, 0.24 + inkDensity * 0.72);
          const b = Math.min(BUCKETS - 1, Math.floor(((alpha - 0.24) / 0.68) * BUCKETS));
          bucketX[b]!.push(px);
          bucketY[b]!.push(py);
          bucketR[b]!.push(radius);
        }
      }
    }

    for (let b = 0; b < BUCKETS; b++) {
      const xs = bucketX[b]!;
      if (xs.length === 0) continue;
      const ys = bucketY[b]!;
      const rs = bucketR[b]!;
      const alpha = 0.24 + ((b + 0.5) / BUCKETS) * 0.68;
      ctx.fillStyle = `rgba(${dotRgb}, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      for (let i = 0; i < xs.length; i++) {
        const px = xs[i]!;
        const py = ys[i]!;
        const r = rs[i]!;
        ctx.moveTo(px + r, py);
        ctx.arc(px, py, r, 0, TAU);
      }
      ctx.fill();
    }
  }

  function tick(ts: number) {
    if (disposed) return;
    rafId = 0;
    if (document.hidden || reducedMotion || !isVisible) return;
    if (ts - lastTs >= 48) {
      phase += (ts - (lastTs || ts)) * 0.0014;
      lastTs = ts;
      draw();
    }
    schedule();
  }

  function schedule() {
    if (!disposed && !rafId && !reducedMotion && !document.hidden && isVisible) {
      rafId = requestAnimationFrame(tick);
    }
  }

  const onMove = (e: PointerEvent) => {
    const r = wrap.getBoundingClientRect();
    if (!r.width || !r.height) return;
    pointerX = ((e.clientX - r.left) / r.width - 0.5) * 2;
    pointerY = ((e.clientY - r.top) / r.height - 0.5) * 2;
    if (reducedMotion) draw();
  };

  wrap.addEventListener("pointermove", onMove, { passive: true });
  const onTheme = () => draw();
  window.addEventListener("openee-theme-change", onTheme);
  const ro = new ResizeObserver(() => draw());
  ro.observe(wrap);

  const io = new IntersectionObserver(entries => {
    const entry = entries[0];
    if (!entry) return;
    isVisible = entry.isIntersecting;
    if (isVisible) {
      schedule();
    } else if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  });
  io.observe(wrap);

  requestAnimationFrame(draw);
  if (!reducedMotion) schedule();

  return {
    node: wrap,
    dispose: () => {
      disposed = true;
      if (rafId) cancelAnimationFrame(rafId);
      io.disconnect();
      ro.disconnect();
      wrap.removeEventListener("pointermove", onMove);
      window.removeEventListener("openee-theme-change", onTheme);
    },
  };
}

export type BenefitGlyphKind = "cube" | "coil" | "cross";

export function createBenefitHalftoneCanvas(kind: BenefitGlyphKind): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.className = "arch-benefit-canvas";
  canvas.setAttribute("aria-hidden", "true");
  canvas.width = 440;
  canvas.height = 300;

  const paint = () => {
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const isDark = document.documentElement.dataset.theme === "dark";
    const dotRgb = isDark ? "255, 255, 255" : "17, 17, 19";
    const cx = w * 0.5;
    const cy = h * 0.5;
    const step = 4.5;

    for (let py = 18; py < h - 18; py += step) {
      for (let px = 40; px < w - 40; px += step) {
        const u = (px - cx) / 96;
        const v = (py - cy) / 96;
        let density = 0;

        if (kind === "cube") {
          // Rotated isometric hollow cube with circular bore (matches card 1 in inspiration)
          const rx = u * 0.86 - v * 0.5;
          const ry = u * 0.5 + v * 0.86;
          // Top/front/side faces approximation via projected box bounds
          const topFace = ry < -0.05 && Math.abs(rx) + Math.abs(ry + 0.45) * 1.15 < 0.92;
          const leftFace = rx <= 0.04 && ry >= -0.05 && rx > -0.78 && ry < 0.78 + rx * 0.55 && ry > -0.45 + rx * 0.55;
          const rightFace = rx > 0.04 && ry >= -0.05 && rx < 0.78 && ry < 0.78 - rx * 0.55 && ry > -0.45 - rx * 0.55;

          const bore = Math.hypot(rx + 0.36, ry - 0.22);
          if (leftFace && bore < 0.28) {
            density = bore < 0.17 ? 0.14 : 0.72;
          } else if (rightFace) {
            density = 0.88 - rx * 0.18;
          } else if (leftFace) {
            density = 0.24 + (ry + 0.3) * 0.12;
          } else if (topFace) {
            density = 0.18 + (rx + 0.5) * 0.12;
          } else {
            // Subtle shadow grid on bottom-left corner
            const shadowDist = Math.hypot(u + 0.15, v - 0.32);
            if (shadowDist < 0.95) {
              density = Math.max(0, 0.22 - shadowDist * 0.22);
            }
          }
        } else if (kind === "coil") {
          // Ribbed helical sphere (matches card 2 in inspiration)
          const r = Math.hypot(u, v);
          if (r <= 0.86) {
            const z = Math.sqrt(Math.max(0, 0.86 * 0.86 - r * r));
            const rot = u * 0.65 - v * 0.75;
            const rib = 0.5 + 0.5 * Math.sin(rot * 22);
            const ndotl = (-u * 0.45 - v * 0.55 + z * 0.7) / 0.86;
            density = (0.28 + 0.65 * (1 - Math.max(0, ndotl))) * (0.35 + 0.65 * rib);
            density = Math.min(0.95, density + (1 - rib) * 0.12);
          }
        } else {
          // Orthogonal 3D cylindrical cross-coupler (matches card 3 in inspiration)
          const ax = u * 0.94 + v * 0.34;
          const ay = -u * 0.34 + v * 0.94;
          const armH = Math.abs(ay) < 0.22 && Math.abs(ax) < 0.92;
          const armV = Math.abs(ax) < 0.22 && Math.abs(ay) < 0.92;
          const hub = Math.hypot(ax, ay) < 0.36;
          if (armH || armV || hub) {
            let shade = 0.28;
            if (armH) shade = Math.max(shade, 0.35 + (ay / 0.22) * 0.38 + Math.abs(ax) * 0.15);
            if (armV) shade = Math.max(shade, 0.3 + (ax / 0.22) * 0.35);
            if (hub) shade = Math.max(shade, 0.55 - Math.hypot(ax + 0.1, ay + 0.1));
            density = Math.min(0.9, shade);
          }
        }

        if (density <= 0.05) continue;
        const thresh = bayerThreshold(px / step, py / step);
        if (density > thresh * 0.82) {
          const rad = Math.min(step * 0.46, (0.3 + density * 0.68) * (step * 0.43));
          const alpha = Math.min(0.9, 0.28 + density * 0.68);
          ctx.fillStyle = `rgba(${dotRgb}, ${alpha.toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(px, py, rad, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  };

  paint();
  window.addEventListener("openee-theme-change", paint);
  return canvas;
}
