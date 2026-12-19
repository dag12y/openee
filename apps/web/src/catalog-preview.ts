// Calibrated static catalog instrument previews. The lab views render live measured outputs separately.
export function catalogPreview(slug: string): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.className = "catalog-preview";
  canvas.setAttribute("aria-hidden", "true");
  canvas.width = 960;
  canvas.height = slug === "conventional-am" ? 420 : 300;

  const paint = () => {
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const primary = "#141418";
    const secondary = "rgba(20, 20, 24, 0.72)";
    const muted = "rgba(20, 20, 24, 0.4)";
    const grid = "rgba(20, 20, 24, 0.1)";
    const fillTint = "rgba(20, 20, 24, 0.08)";
    const isDark = false;
    const glow = undefined;

    ctx.clearRect(0, 0, w, h);
    ctx.lineJoin = "round";
    ctx.lineCap = "round";

    // Subtle calibrated graticule crosshair & ticks
    ctx.strokeStyle = grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.moveTo(w / 2, 0);
    ctx.lineTo(w / 2, h);
    for (let i = 1; i < 16; i++) {
      const gx = (w * i) / 16;
      ctx.moveTo(gx, h / 2 - 4);
      ctx.lineTo(gx, h / 2 + 4);
    }
    for (let j = 1; j < 8; j++) {
      const gy = (h * j) / 8;
      ctx.moveTo(w / 2 - 4, gy);
      ctx.lineTo(w / 2 + 4, gy);
    }
    ctx.stroke();

    function trace(color: string, width: number, point: (t: number) => [number, number], traceGlow?: string) {
      if (!ctx) return;
      ctx.save();
      if (traceGlow) {
        ctx.shadowColor = traceGlow;
        ctx.shadowBlur = 10;
      }
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      for (let i = 0; i <= 1400; i++) {
        const [x, y] = point(i / 1400);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.restore();
    }

    const tau = Math.PI * 2;
    const padX = 28;
    const spanW = w - padX * 2;

    if (slug === "conventional-am") {
      const pX = 24;
      const sW = w - pX * 2;
      const envelope = (t: number) => h * (0.22 + 0.16 * Math.cos(tau * (2.2 * t + 0.08)));

      ctx.fillStyle = fillTint;
      ctx.beginPath();
      for (let i = 0; i <= 400; i++) {
        const t = i / 400;
        const x = pX + sW * t;
        const y = h / 2 - envelope(t);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      for (let i = 400; i >= 0; i--) {
        const t = i / 400;
        const x = pX + sW * t;
        const y = h / 2 + envelope(t);
        ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fill();

      for (const side of [-1, 1]) {
        ctx.setLineDash([7, 7]);
        trace(secondary, 1.65, t => [pX + sW * t, h / 2 + side * envelope(t)]);
      }
      ctx.setLineDash([]);

      trace(
        primary,
        2.6,
        t => [pX + sW * t, h / 2 - envelope(t) * Math.cos(tau * 26 * t)],
        glow,
      );
    } else if (slug === "fourier-series") {
      const seriesColors = [muted, secondary, primary];
      const seriesGlows = [undefined, undefined, glow];

      for (const [index, harmonics] of [1, 3, 13].entries()) {
        trace(
          seriesColors[index]!,
          index === 2 ? 2.8 : 2,
          t => {
            let sum = 0;
            for (let n = 1; n <= harmonics; n += 2) {
              sum += Math.sin(n * tau * (t * 2 + 0.08)) / n;
            }
            return [padX + t * spanW, h / 2 - sum * 76 + (index - 1) * 14];
          },
          seriesGlows[index],
        );
      }
    } else if (slug === "signals") {
      const cx = w * 0.24;
      const cy = h / 2;
      const r = 74;
      ctx.strokeStyle = muted;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, tau);
      ctx.stroke();
      ctx.strokeStyle = secondary;
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + r * Math.cos(0.7), cy - r * Math.sin(0.7));
      ctx.stroke();
      trace(primary, 2.6, t => [w * 0.38 + t * (w * 0.56), cy - r * Math.sin(tau * 2.5 * t + 0.7)], glow);
    } else if (slug === "lti") {
      ctx.fillStyle = fillTint;
      ctx.fillRect(w * 0.36, h * 0.25, w * 0.18, h * 0.25);
      trace(secondary, 2.2, t => {
        const y = t > 0.25 && t < 0.65 ? Math.exp(-3.5 * (t - 0.25)) : 0;
        return [padX + t * spanW, h * 0.68 - y * 110];
      });
      trace(primary, 2.8, t => {
        const y = t < 0.2 ? 0 : t < 0.6 ? (t - 0.2) * 2.4 : Math.max(0, 0.96 - (t - 0.6) * 2.4);
        return [padX + t * spanW, h * 0.72 - y * 120];
      }, glow);
    } else if (slug === "fourier-transform") {
      trace(primary, 2.6, t => {
        const x = (t - 0.5) * 14;
        const sinc = Math.abs(x) < 1e-4 ? 1 : Math.abs(Math.sin(x) / x);
        return [padX + t * spanW, h * 0.78 - sinc * 160];
      }, glow);
    } else if (slug === "laplace-z") {
      const cx = w / 2;
      const cy = h / 2;
      const r = 92;
      ctx.strokeStyle = muted;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, tau);
      ctx.stroke();
      ctx.strokeStyle = primary;
      ctx.lineWidth = 2.8;
      for (const [px, py] of [[cx + 42, cy - 48], [cx + 42, cy + 48]]) {
        ctx.beginPath();
        ctx.moveTo(px! - 8, py! - 8); ctx.lineTo(px! + 8, py! + 8);
        ctx.moveTo(px! + 8, py! - 8); ctx.lineTo(px! - 8, py! + 8);
        ctx.stroke();
      }
      ctx.strokeStyle = secondary;
      for (const [zx, zy] of [[cx - 56, cy], [cx + 88, cy]]) {
        ctx.beginPath();
        ctx.arc(zx!, zy!, 9, 0, tau);
        ctx.stroke();
      }
    } else if (slug === "probability") {
      trace(primary, 2.8, t => {
        const x = (t - 0.5) * 6;
        const y = Math.exp(-0.5 * x * x);
        return [padX + t * spanW, h * 0.8 - y * 165];
      }, glow);
      trace(secondary, 2, t => {
        const x = (t - 0.5) * 6;
        const erfApprox = 0.5 * (1 + Math.tanh(0.79788 * x));
        return [padX + t * spanW, h * 0.8 - erfApprox * 150];
      });
    } else if (slug === "random-processes") {
      const colors = [muted, secondary, isDark ? "rgba(244, 244, 245, 0.42)" : "rgba(24, 24, 27, 0.36)"];
      colors.forEach((col, idx) => {
        trace(col, 1.5, t => {
          const y = 0.4 * Math.sin(tau * (3 + idx) * t + idx) + 0.25 * Math.cos(tau * 11 * t + idx * 2.1);
          return [padX + t * spanW, h / 2 - y * 95];
        });
      });
      trace(primary, 2.8, t => [padX + t * spanW, h / 2 - 22 * Math.sin(tau * 2 * t)]);
    } else if (slug === "spectral-noise") {
      trace(primary, 2.6, t => {
        const f = t * 5;
        const psd = 1 / (1 + Math.pow(f / 2.2, 4));
        const jitter = 0.08 * Math.sin(t * 170) * Math.cos(t * 73);
        return [padX + t * spanW, h * 0.78 - (psd + jitter) * 145];
      }, glow);
    } else if (slug === "dsb-sc") {
      trace(secondary, 1.6, t => [padX + t * spanW, h / 2 - 90 * Math.cos(tau * 1.5 * t)]);
      trace(primary, 2.5, t => [padX + t * spanW, h / 2 - 90 * Math.cos(tau * 1.5 * t) * Math.cos(tau * 22 * t)], glow);
    } else if (slug === "ssb" || slug === "vsb" || slug === "am-comparison") {
      ctx.strokeStyle = primary;
      ctx.lineWidth = 3;
      const base = h * 0.78;
      const peaks = slug === "ssb"
        ? [[0.58, 130], [0.68, 110], [0.76, 85]]
        : slug === "vsb"
          ? [[0.42, 45], [0.5, 135], [0.62, 130], [0.72, 115]]
          : [[0.3, 100], [0.42, 145], [0.54, 100], [0.74, 135]];
      for (const [px, amp] of peaks) {
        ctx.beginPath();
        ctx.moveTo(w * px!, base);
        ctx.lineTo(w * px!, base - amp!);
        ctx.stroke();
      }
      trace(secondary, 2.2, t => {
        const slope = 1 / (1 + Math.exp(-(t - 0.45) * 28));
        return [padX + t * spanW, base - slope * 145];
      });
    } else if (slug === "fm-pm") {
      trace(primary, 2.6, t => {
        const phase = tau * 14 * t + 4.5 * Math.sin(tau * 2 * t);
        return [padX + t * spanW, h / 2 - 84 * Math.cos(phase)];
      }, glow);
      trace(secondary, 1.7, t => [padX + t * spanW, h / 2 - 48 * Math.cos(tau * 2 * t)]);
    } else if (slug === "digital-modulation") {
      const cx = w * 0.25;
      const cy = h / 2;
      ctx.fillStyle = primary;
      for (const dx of [-55, -20, 20, 55]) {
        for (const dy of [-55, -20, 20, 55]) {
          ctx.beginPath();
          ctx.arc(cx + dx, cy + dy, 4.5, 0, tau);
          ctx.fill();
        }
      }
      trace(secondary, 2.4, t => {
        const sym = Math.floor(t * 6);
        const phi = (sym * 1.57) % tau;
        return [w * 0.45 + t * (w * 0.5), cy - 70 * Math.cos(tau * 14 * t + phi)];
      });
    } else if (slug === "pulse-modulation" || slug === "signal-channel-tools") {
      trace(muted, 1.8, t => [padX + t * spanW, h / 2 - 76 * Math.sin(tau * 2 * t)]);
      trace(primary, 2.6, t => {
        const q = Math.round(6 * Math.sin(tau * 2 * Math.floor(t * 24) / 24)) / 6;
        return [padX + t * spanW, h / 2 - q * 76];
      }, glow);
    } else if (slug === "awgn-channel-fidelity") {
      trace(secondary, 1.7, t => {
        const x = (t - 0.5) * 6;
        return [padX + t * spanW, h * 0.78 - Math.exp(-0.5 * x * x) * 140];
      });
      trace(primary, 2.0, t => {
        const jitter = 0.24 * Math.sin(t * 193) * Math.cos(t * 89) + 0.14 * Math.sin(t * 311);
        return [padX + t * spanW, h / 2 - (0.65 * Math.sin(tau * 2 * t) + jitter) * 76];
      }, glow);
    } else if (slug === "superhet-snr-chain") {
      const base = h * 0.76;
      ctx.fillStyle = fillTint;
      ctx.fillRect(w * 0.18, base - 135, w * 0.16, 135);
      ctx.strokeStyle = primary;
      ctx.lineWidth = 3;
      for (const [px, amp] of [[0.22, 70], [0.26, 132], [0.30, 70], [0.70, 56], [0.74, 108], [0.78, 56]]) {
        ctx.beginPath();
        ctx.moveTo(w * px!, base);
        ctx.lineTo(w * px!, base - amp!);
        ctx.stroke();
      }
      trace(secondary, 1.8, t => [padX + t * spanW, base - (1 / (1 + Math.pow((t - 0.23) / 0.11, 4))) * 135]);
    } else if (slug === "analog-noise-fom") {
      const base = h * 0.78;
      trace(secondary, 1.8, t => [padX + t * spanW, base - 72]);
      trace(primary, 2.8, t => {
        const u = (t - 0.5) * 2;
        return [padX + t * spanW, base - u * u * 148];
      }, glow);
    } else if (slug === "ch5-sampling-pulse") {
      trace(muted, 1.7, t => [padX + t * spanW, h / 2 - 78 * Math.sin(tau * 3 * t)]);
      trace(secondary, 2.0, t => [padX + t * spanW, h / 2 - 78 * Math.sin(tau * 1.4 * t)]);
      ctx.fillStyle = primary;
      for (let i = 0; i <= 10; i++) {
        const x = padX + (i / 10) * spanW;
        const y = h / 2 - 78 * Math.sin(tau * 3 * (i / 10));
        ctx.beginPath();
        ctx.moveTo(x, h / 2);
        ctx.lineTo(x, y);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(x, y, 4.2, 0, tau);
        ctx.fill();
      }
    } else if (slug === "ch5-quantization-pcm") {
      trace(secondary, 1.7, t => [padX + t * spanW, h * 0.8 - t * 180]);
      trace(primary, 2.6, t => {
        const step = Math.floor(t * 8) / 8;
        return [padX + t * spanW, h * 0.8 - (step + 0.0625) * 180];
      }, glow);
    } else if (slug === "ch5-line-coding") {
      const bits = [0, 1, 1, 0, 1, 0, 0, 1];
      ctx.strokeStyle = primary;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      bits.forEach((b, i) => {
        const x0 = padX + (i / bits.length) * spanW;
        const xm = padX + ((i + 0.5) / bits.length) * spanW;
        const x1 = padX + ((i + 1) / bits.length) * spanW;
        const yHi = h / 2 - 64;
        const yLo = h / 2 + 64;
        const yA = b ? yHi : yLo;
        const yB = b ? yLo : yHi;
        if (i === 0) ctx.moveTo(x0, yA);
        else ctx.lineTo(x0, yA);
        ctx.lineTo(xm, yA);
        ctx.lineTo(xm, yB);
        ctx.lineTo(x1, yB);
      });
      ctx.stroke();
    } else if (slug === "ch5-passband-constellations") {
      const cx = w / 2;
      const cy = h / 2;
      ctx.fillStyle = primary;
      for (const dx of [-66, -22, 22, 66]) {
        for (const dy of [-66, -22, 22, 66]) {
          ctx.beginPath();
          ctx.arc(cx + dx, cy + dy, 4.6, 0, tau);
          ctx.fill();
        }
      }
    } else {
      ctx.save();
      ctx.translate(w / 2 - 190, h / 2 - 74);

      const wire = (points: number[][]) => {
        ctx.beginPath();
        points.forEach(([x, y], i) => (i ? ctx.lineTo(x!, y!) : ctx.moveTo(x!, y!)));
        ctx.stroke();
      };

      if (glow) {
        ctx.shadowColor = glow;
        ctx.shadowBlur = 8;
      }
      ctx.strokeStyle = secondary;
      ctx.lineWidth = 3.2;

      wire([
        [0, 46], [0, 0], [126, 0], [134, -13], [150, 13], [166, -13],
        [182, 13], [198, -13], [214, 13], [222, 0], [380, 0], [380, 60],
      ]);
      ctx.strokeStyle = primary;
      wire([[348, 60], [412, 60]]);
      wire([[348, 76], [412, 76]]);

      ctx.strokeStyle = secondary;
      wire([[380, 76], [380, 148], [0, 148], [0, 98]]);
      wire([[190, 148], [190, 166]]);
      wire([[168, 166], [212, 166]]);
      wire([[176, 175], [204, 175]]);
      wire([[184, 184], [196, 184]]);

      ctx.beginPath();
      ctx.arc(0, 72, 26, 0, tau);
      ctx.stroke();

      trace(primary, 2.4, t => [t * 28 - 14, 72 - 7 * Math.sin(tau * t)]);

      ctx.fillStyle = primary;
      for (const [nx, ny] of [[0, 0], [380, 0], [190, 148]]) {
        ctx.beginPath();
        ctx.arc(nx!, ny!, 4.5, 0, tau);
        ctx.fill();
      }

      ctx.shadowBlur = 0;
      ctx.font = "600 18px 'JetBrains Mono', ui-monospace, monospace";
      ctx.fillStyle = secondary;
      ctx.fillText("R", 168, -24);
      ctx.fillText("C", 426, 75);
      ctx.restore();
    }
  };

  paint();
  window.addEventListener("openee-theme-change", paint);
  return canvas;
}
