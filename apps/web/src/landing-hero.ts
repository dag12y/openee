import { renderMathInline } from "./latex-ui";

export interface HeroStudyPreset {
  slug: string;
  shortLabel: string;
  badge: string;
  chapter: string;
  title: string;
  metricLabel: string;
  paramLabel: string;
  paramMin: number;
  paramMax: number;
  paramStep: number;
  paramDefault: number;
  paramUnit: string;
  formulaLatex: string;
  tag: string;
  xTicks: readonly [string, string, string, string];
  yTicks: readonly [string, string, string];
  formatMetric: (val: number) => { value: string; unit: string; sub: string };
  draw: (
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    param: number,
    phase: number,
    dark: boolean,
  ) => void;
}

export const HERO_STUDY_PRESETS: readonly HeroStudyPreset[] = [
  {
    slug: "conventional-am",
    shortLabel: "DSB-FC",
    badge: "2B",
    chapter: "SIGNAL STUDY · LIVE",
    title: "Conventional AM",
    metricLabel: "CARRIER REFERENCE",
    paramLabel: "Modulation index μ",
    paramMin: 0.1,
    paramMax: 1.4,
    paramStep: 0.05,
    paramDefault: 0.7,
    paramUnit: "",
    formulaLatex: String.raw`s(t) = A_c[1 + \mu\, m_n(t)]\cos(2\pi f_c t)`,
    tag: "Mod & Demod",
    xTicks: ["0 ms", "1.5 ms", "3.0 ms", "4.5 ms"],
    yTicks: ["2.0", "0", "-2.0"],
    formatMetric: mu => ({
      value: "10.00",
      unit: "kHz",
      sub: `CARRIER REFERENCE · μ = ${mu.toFixed(2)}${mu > 1 ? " (OVERMOD)" : ""}`,
    }),
    draw: (ctx, w, h, mu, phase, dark) => {
      const padL = 34;
      const padR = 14;
      const padT = 16;
      const padB = 24;
      const plotW = w - padL - padR;
      const plotH = h - padT - padB;
      const midY = padT + plotH / 2;
      const tau = Math.PI * 2;
      const scaleY = plotH * 0.42;

      const msg = (u: number) => Math.cos(tau * (2.1 * u) - phase * 0.45);
      const env = (u: number) => (1 + mu * msg(u)) / Math.max(1.8, 1 + mu);

      // Envelope fill & dashed boundary
      ctx.fillStyle = dark ? "rgba(244, 244, 245, 0.07)" : "rgba(24, 24, 27, 0.055)";
      ctx.beginPath();
      for (let i = 0; i <= 260; i++) {
        const u = i / 260;
        const x = padL + u * plotW;
        const y = midY - Math.abs(env(u)) * scaleY;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      for (let i = 260; i >= 0; i--) {
        const u = i / 260;
        const x = padL + u * plotW;
        ctx.lineTo(x, midY + Math.abs(env(u)) * scaleY);
      }
      ctx.closePath();
      ctx.fill();

      // Modulated RF waveform
      ctx.strokeStyle = dark ? "#f4f4f5" : "#18181b";
      ctx.lineWidth = 1.85;
      ctx.beginPath();
      for (let i = 0; i <= 520; i++) {
        const u = i / 520;
        const x = padL + u * plotW;
        const carrier = Math.cos(tau * 22 * u - phase * 2.2);
        const y = midY - env(u) * carrier * scaleY;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      // Message dashed trace
      ctx.save();
      ctx.setLineDash([5, 4]);
      ctx.strokeStyle = mu > 1 ? "#dc2626" : dark ? "#a1a1aa" : "#52525b";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let i = 0; i <= 260; i++) {
        const u = i / 260;
        const x = padL + u * plotW;
        const y = midY - env(u) * scaleY;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.restore();
    },
  },
  {
    slug: "signals",
    shortLabel: "Euler e^jθ",
    badge: "e^{jθ}",
    chapter: "CH 1 · EULER PHASOR",
    title: "Signals & Euler Identity",
    metricLabel: "ANGULAR FREQUENCY",
    paramLabel: "Frequency ω₀",
    paramMin: 0.5,
    paramMax: 4.5,
    paramStep: 0.25,
    paramDefault: 2.0,
    paramUnit: "rad/s",
    formulaLatex: String.raw`e^{j\omega_0 t} = \cos(\omega_0 t) + j\sin(\omega_0 t)`,
    tag: "Complex Plane",
    xTicks: ["0", "π/2", "π", "2π"],
    yTicks: ["1.0", "0", "-1.0"],
    formatMetric: w0 => ({
      value: w0.toFixed(2),
      unit: "rad/s",
      sub: `UNIT PHASOR · T = ${((Math.PI * 2) / w0).toFixed(2)} s`,
    }),
    draw: (ctx, w, h, w0, phase, dark) => {
      const padL = 34;
      const padR = 14;
      const padT = 16;
      const padB = 24;
      const plotH = h - padT - padB;
      const midY = padT + plotH / 2;
      const r = Math.min(plotH * 0.36, 56);
      const cx = padL + r + 14;
      const waveX = cx + r + 24;
      const waveW = w - padR - waveX;
      const theta = phase * w0 * 0.7;

      // Unit circle
      ctx.strokeStyle = dark ? "rgba(255, 255, 255, 0.16)" : "rgba(24, 24, 27, 0.2)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(cx, midY, r, 0, Math.PI * 2);
      ctx.stroke();

      const px = cx + r * Math.cos(theta);
      const py = midY - r * Math.sin(theta);

      // Horizontal projection dashed line
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = dark ? "rgba(244, 244, 245, 0.42)" : "rgba(24, 24, 27, 0.36)";
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(waveX, py);
      ctx.stroke();
      ctx.restore();

      // Phasor vector
      ctx.strokeStyle = dark ? "#f4f4f5" : "#18181b";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(cx, midY);
      ctx.lineTo(px, py);
      ctx.stroke();

      ctx.fillStyle = dark ? "#f4f4f5" : "#18181b";
      ctx.beginPath();
      ctx.arc(px, py, 4.5, 0, Math.PI * 2);
      ctx.fill();

      // Real cos projection (muted) and Imaginary sin projection (secondary)
      ctx.strokeStyle = dark ? "rgba(161, 161, 170, 0.5)" : "rgba(113, 113, 122, 0.45)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let i = 0; i <= 220; i++) {
        const u = i / 220;
        const x = waveX + u * waveW;
        const y = midY - r * Math.cos(theta - u * Math.PI * 2 * (w0 * 0.65));
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      ctx.strokeStyle = dark ? "#f4f4f5" : "#18181b";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      for (let i = 0; i <= 220; i++) {
        const u = i / 220;
        const x = waveX + u * waveW;
        const y = midY - r * Math.sin(theta - u * Math.PI * 2 * (w0 * 0.65));
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    },
  },
  {
    slug: "lti",
    shortLabel: "LTI Conv",
    badge: "x * h",
    chapter: "CH 1 · CONVOLUTION",
    title: "LTI Systems & Convolution",
    metricLabel: "SHIFT PARAMETER",
    paramLabel: "Pulse width τ",
    paramMin: 0.4,
    paramMax: 1.8,
    paramStep: 0.1,
    paramDefault: 1.0,
    paramUnit: "s",
    formulaLatex: String.raw`y(t) = (x * h)(t) = \int_{-\infty}^{\infty} x(\tau)\,h(t-\tau)\,d\tau`,
    tag: "Time Domain",
    xTicks: ["-2 s", "0 s", "2 s", "4 s"],
    yTicks: ["1.0", "0.5", "0.0"],
    formatMetric: tauW => ({
      value: tauW.toFixed(2),
      unit: "s",
      sub: `BOXCAR WIDTH · PEAK OVERLAP ${(tauW * 0.85).toFixed(2)}`,
    }),
    draw: (ctx, w, h, tauW, phase, dark) => {
      const padL = 34;
      const padR = 14;
      const padT = 16;
      const padB = 24;
      const plotW = w - padL - padR;
      const plotH = h - padT - padB;
      const baseY = padT + plotH * 0.88;
      const scaleY = plotH * 0.72;
      const tShift = -0.6 + ((phase * 0.55) % 2.4);

      const xFn = (t: number) => (Math.abs(t) <= tauW * 0.45 ? 0.85 : 0);
      const hFn = (t: number) => (t >= 0 && t <= 1.2 ? Math.exp(-1.5 * t) : 0);

      // Overlap area shading
      ctx.fillStyle = dark ? "rgba(244, 244, 245, 0.1)" : "rgba(24, 24, 27, 0.08)";
      ctx.beginPath();
      ctx.moveTo(padL, baseY);
      for (let i = 0; i <= 260; i++) {
        const t = -2 + (i / 260) * 5;
        const ov = Math.min(xFn(t), hFn(tShift - t));
        ctx.lineTo(padL + (i / 260) * plotW, baseY - ov * scaleY);
      }
      ctx.lineTo(padL + plotW, baseY);
      ctx.closePath();
      ctx.fill();

      // x(tau)
      ctx.strokeStyle = dark ? "#a1a1aa" : "#71717a";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      for (let i = 0; i <= 260; i++) {
        const t = -2 + (i / 260) * 5;
        const x = padL + (i / 260) * plotW;
        const y = baseY - xFn(t) * scaleY;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      // h(t - tau)
      ctx.strokeStyle = dark ? "#d4d4d8" : "#52525b";
      ctx.lineWidth = 1.9;
      ctx.beginPath();
      for (let i = 0; i <= 260; i++) {
        const t = -2 + (i / 260) * 5;
        const x = padL + (i / 260) * plotW;
        const y = baseY - hFn(tShift - t) * scaleY;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      // Convolution y(t)
      ctx.strokeStyle = dark ? "#f4f4f5" : "#18181b";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      for (let i = 0; i <= 160; i++) {
        const tVal = -2 + (i / 160) * 5;
        let sum = 0;
        const dt = 0.06;
        for (let k = -2.2; k <= 2.2; k += dt) {
          sum += xFn(k) * hFn(tVal - k) * dt;
        }
        const x = padL + (i / 160) * plotW;
        const y = baseY - Math.min(1.05, sum * 0.95) * scaleY;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    },
  },
  {
    slug: "dsb-sc",
    shortLabel: "DSB-SC",
    badge: "2B",
    chapter: "CH 2 · SUPPRESSED CARRIER",
    title: "DSB-SC Coherent Link",
    metricLabel: "PHASE OFFSET",
    paramLabel: "LO phase error θ",
    paramMin: 0,
    paramMax: 90,
    paramStep: 5,
    paramDefault: 15,
    paramUnit: "°",
    formulaLatex: String.raw`y_{\mathrm{rec}}(t) = \tfrac{1}{2} A_c\, m(t)\cos(\Delta\theta)`,
    tag: "Costas Loop",
    xTicks: ["0 ms", "1.5 ms", "3.0 ms", "4.5 ms"],
    yTicks: ["1.0", "0", "-1.0"],
    formatMetric: deg => ({
      value: Math.cos((deg * Math.PI) / 180).toFixed(2),
      unit: "cos θ",
      sub: `COHERENT GAIN · θ_err = ${deg.toFixed(0)}°`,
    }),
    draw: (ctx, w, h, deg, phase, dark) => {
      const padL = 34;
      const padR = 14;
      const padT = 16;
      const padB = 24;
      const plotW = w - padL - padR;
      const plotH = h - padT - padB;
      const midY = padT + plotH / 2;
      const scaleY = plotH * 0.4;
      const tau = Math.PI * 2;
      const gain = Math.cos((deg * Math.PI) / 180);

      // Phase-reversing DSB-SC modulated wave
      ctx.strokeStyle = dark ? "#f4f4f5" : "#18181b";
      ctx.lineWidth = 1.85;
      ctx.beginPath();
      for (let i = 0; i <= 480; i++) {
        const u = i / 480;
        const m = Math.cos(tau * 1.5 * u - phase * 0.35);
        const c = Math.cos(tau * 18 * u - phase * 1.8);
        const x = padL + u * plotW;
        const y = midY - m * c * scaleY;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      // Coherently demodulated output attenuated by cos(theta)
      ctx.strokeStyle = deg >= 75 ? "#dc2626" : dark ? "#a1a1aa" : "#52525b";
      ctx.lineWidth = 2.1;
      ctx.beginPath();
      for (let i = 0; i <= 240; i++) {
        const u = i / 240;
        const m = gain * Math.cos(tau * 1.5 * u - phase * 0.35);
        const x = padL + u * plotW;
        const y = midY - m * scaleY;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    },
  },
  {
    slug: "fm-pm",
    shortLabel: "FM / PM",
    badge: "2(Δf+f_m)",
    chapter: "CH 2 · ANGLE MODULATION",
    title: "FM & PM Angle Modulation",
    metricLabel: "MODULATION INDEX",
    paramLabel: "Deviation index β",
    paramMin: 0.5,
    paramMax: 6.0,
    paramStep: 0.25,
    paramDefault: 3.0,
    paramUnit: "",
    formulaLatex: String.raw`B_{\mathrm{Carson}} = 2(\Delta f + f_m) = 2(\beta + 1)f_m`,
    tag: "Carson Rule",
    xTicks: ["0 ms", "1.5 ms", "3.0 ms", "4.5 ms"],
    yTicks: ["1.0", "0", "-1.0"],
    formatMetric: beta => ({
      value: (2 * (beta + 1)).toFixed(1),
      unit: "kHz",
      sub: `CARSON BW (f_m=1kHz) · β = ${beta.toFixed(2)}`,
    }),
    draw: (ctx, w, h, beta, phase, dark) => {
      const padL = 34;
      const padR = 14;
      const padT = 16;
      const padB = 24;
      const plotW = w - padL - padR;
      const plotH = h - padT - padB;
      const midY = padT + plotH / 2;
      const scaleY = plotH * 0.38;
      const tau = Math.PI * 2;

      // Baseband message dashed
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = dark ? "rgba(161, 161, 170, 0.65)" : "rgba(82, 82, 91, 0.55)";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let i = 0; i <= 240; i++) {
        const u = i / 240;
        const x = padL + u * plotW;
        const y = midY - 0.5 * Math.cos(tau * 2 * u - phase * 0.4) * scaleY;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.restore();

      // Constant-envelope FM carrier
      ctx.strokeStyle = dark ? "#f4f4f5" : "#18181b";
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = 0; i <= 540; i++) {
        const u = i / 540;
        const x = padL + u * plotW;
        const phi = tau * 14 * u + beta * Math.sin(tau * 2 * u - phase * 0.4);
        const y = midY - Math.cos(phi) * scaleY;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    },
  },
  {
    slug: "digital-modulation",
    shortLabel: "16-QAM",
    badge: "M-QAM",
    chapter: "CH 2 · DIGITAL LINKS",
    title: "Digital Modulation & BER",
    metricLabel: "CHANNEL SNR",
    paramLabel: "Eb/N0 (dB)",
    paramMin: 4,
    paramMax: 24,
    paramStep: 1,
    paramDefault: 14,
    paramUnit: "dB",
    formulaLatex: String.raw`s(t) = I_k \cos(2\pi f_c t) - Q_k \sin(2\pi f_c t)`,
    tag: "IQ Constellation",
    xTicks: ["-3", "-1", "+1", "+3"],
    yTicks: ["+3Q", "0", "-3Q"],
    formatMetric: snr => ({
      value: snr.toFixed(0),
      unit: "dB",
      sub: `16-QAM · 4 BITS/SYMBOL · σ = ${Math.pow(10, -snr / 20).toFixed(3)}`,
    }),
    draw: (ctx, w, h, snr, phase, dark) => {
      const padL = 34;
      const padR = 14;
      const padT = 14;
      const padB = 22;
      const plotH = h - padT - padB;
      const midY = padT + plotH / 2;
      const size = Math.min(plotH * 0.86, 130);
      const cx = padL + size / 2 + 16;
      const sigma = Math.pow(10, -snr / 20) * 1.4;

      // Grid axes
      ctx.strokeStyle = dark ? "rgba(255, 255, 255, 0.16)" : "rgba(24, 24, 27, 0.18)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx - size / 2, midY);
      ctx.lineTo(cx + size / 2, midY);
      ctx.moveTo(cx, midY - size / 2);
      ctx.lineTo(cx, midY + size / 2);
      ctx.stroke();

      // 16-QAM noisy cluster scatter (deterministic pseudo-random so no flicker)
      ctx.fillStyle = dark ? "rgba(161, 161, 170, 0.55)" : "rgba(82, 82, 91, 0.45)";
      let idx = 0;
      for (const ix of [-3, -1, 1, 3]) {
        for (const qy of [-3, -1, 1, 3]) {
          for (let k = 0; k < 5; k++) {
            idx++;
            const ang = idx * 2.39996 + phase * 0.2;
            const rad = ((idx * 17) % 10) / 10;
            const nx = Math.cos(ang) * rad * sigma * (size * 0.26);
            const ny = Math.sin(ang) * rad * sigma * (size * 0.26);
            const px = cx + (ix / 3.6) * (size / 2) + nx;
            const py = midY - (qy / 3.6) * (size / 2) + ny;
            ctx.beginPath();
            ctx.arc(px, py, 2.1, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.fillStyle = dark ? "#f4f4f5" : "#18181b";
          ctx.beginPath();
          ctx.arc(
            cx + (ix / 3.6) * (size / 2),
            midY - (qy / 3.6) * (size / 2),
            2.3,
            0,
            Math.PI * 2,
          );
          ctx.fill();
          ctx.fillStyle = dark ? "rgba(161, 161, 170, 0.55)" : "rgba(82, 82, 91, 0.45)";
        }
      }

      // Passband waveform slice on the right
      const waveX = cx + size / 2 + 24;
      const waveW = w - padR - waveX;
      ctx.strokeStyle = dark ? "#f4f4f5" : "#18181b";
      ctx.lineWidth = 2;
      ctx.beginPath();
      const syms = [
        [3, 1],
        [-1, 3],
        [-3, -1],
        [1, -3],
        [3, -1],
      ];
      for (let i = 0; i <= 260; i++) {
        const u = i / 260;
        const sIdx = Math.min(syms.length - 1, Math.floor(u * syms.length));
        const sym = syms[sIdx] ?? [0, 0];
        const I = sym[0] ?? 0;
        const Q = sym[1] ?? 0;
        const x = waveX + u * waveW;
        const val = (I * Math.cos(Math.PI * 2 * 12 * u - phase) - Q * Math.sin(Math.PI * 2 * 12 * u - phase)) / 4.2;
        const y = midY - val * (plotH * 0.36);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    },
  },
];

export interface ModuleCardMeta {
  mathSymbol: string;
  shortTitle?: string;
}

export const MODULE_CARD_META: Record<string, ModuleCardMeta> = {
  "conventional-am": { mathSymbol: "2B" },
  "fourier-series": { mathSymbol: "c_n" },
  "circuit-sandbox": { mathSymbol: "SPICE" },
  signals: { mathSymbol: "e^{j\\theta}" },
  lti: { mathSymbol: "x * h" },
  "fourier-transform": { mathSymbol: "\\mathcal{F}" },
  "laplace-z": { mathSymbol: "H(s,z)" },
  probability: { mathSymbol: "p_X(x)" },
  "random-processes": { mathSymbol: "R_X(\\tau)" },
  "spectral-noise": { mathSymbol: "S_X(f)" },
  "dsb-sc": { mathSymbol: "2B" },
  ssb: { mathSymbol: "B" },
  vsb: { mathSymbol: "B + B_v" },
  "am-comparison": { mathSymbol: "\\mathrm{FDM}" },
  "fm-pm": { mathSymbol: "2(\\Delta f + f_m)" },
  "digital-modulation": { mathSymbol: "M\\text{-QAM}" },
  "pulse-modulation": { mathSymbol: "f_s \\ge 2B" },
  "signal-channel-tools": { mathSymbol: "\\mathrm{SNR}" },
};

export function mountInteractiveHeroStudy(
  onNavigate?: (slug: string) => void,
): { node: HTMLElement; dispose: () => void } {
  let activeIdx = 0;
  let paramVal = HERO_STUDY_PRESETS[0]!.paramDefault;
  let phase = 0;
  let playing = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let rafId = 0;
  let lastDraw = 0;
  let disposed = false;

  const card = document.createElement("aside");
  card.className = "hero-study-card";
  card.setAttribute("aria-label", "Interactive live signal study");

  // Top row: Eyebrow + module switcher
  const topRow = document.createElement("div");
  topRow.className = "hero-study-top";
  const eyebrowEl = document.createElement("span");
  eyebrowEl.className = "hero-study-eyebrow";
  const modeTag = document.createElement("span");
  modeTag.className = "hero-study-mode";
  topRow.append(eyebrowEl, modeTag);

  const switcher = document.createElement("div");
  switcher.className = "hero-study-tabs";
  switcher.setAttribute("role", "tablist");
  switcher.setAttribute("aria-label", "Preview simulation module");

  const tabButtons: HTMLButtonElement[] = [];

  // Big metric row
  const metricRow = document.createElement("div");
  metricRow.className = "hero-study-metric-row";
  const metricLeft = document.createElement("div");
  const metricNumRow = document.createElement("div");
  metricNumRow.className = "hero-study-num-row";
  const metricValEl = document.createElement("strong");
  metricValEl.className = "hero-study-val";
  const metricUnitEl = document.createElement("span");
  metricUnitEl.className = "hero-study-unit";
  metricNumRow.append(metricValEl, metricUnitEl);
  const metricSubEl = document.createElement("div");
  metricSubEl.className = "hero-study-sub";
  metricLeft.append(metricNumRow, metricSubEl);

  const playBtn = document.createElement("button");
  playBtn.type = "button";
  playBtn.className = "hero-study-play";
  metricRow.append(metricLeft, playBtn);

  // Canvas stage
  const canvasWrap = document.createElement("div");
  canvasWrap.className = "hero-study-canvas-wrap";
  const canvas = document.createElement("canvas");
  canvas.className = "hero-study-canvas";
  canvas.setAttribute("aria-hidden", "true");
  canvasWrap.append(canvas);

  // Interactive parameter slider inside study card
  const sliderRow = document.createElement("label");
  sliderRow.className = "hero-study-slider-row";
  const sliderLabel = document.createElement("span");
  sliderLabel.className = "hero-study-slider-label";
  const sliderInput = document.createElement("input");
  sliderInput.type = "range";
  sliderInput.className = "hero-study-range";
  const sliderVal = document.createElement("span");
  sliderVal.className = "hero-study-slider-val";
  sliderRow.append(sliderLabel, sliderInput, sliderVal);

  // Bottom formula & launch link
  const footRow = document.createElement("div");
  footRow.className = "hero-study-foot";
  const formulaEl = document.createElement("div");
  formulaEl.className = "hero-study-formula";
  const openLink = document.createElement("a");
  openLink.className = "hero-study-open";
  footRow.append(formulaEl, openLink);

  card.append(topRow, switcher, metricRow, canvasWrap, sliderRow, footRow);

  function syncPresetUI() {
    const preset = HERO_STUDY_PRESETS[activeIdx]!;
    eyebrowEl.textContent = preset.chapter;
    modeTag.textContent = preset.tag;
    tabButtons.forEach((btn, idx) => {
      btn.setAttribute("aria-selected", String(idx === activeIdx));
      btn.classList.toggle("is-active", idx === activeIdx);
    });
    sliderInput.min = String(preset.paramMin);
    sliderInput.max = String(preset.paramMax);
    sliderInput.step = String(preset.paramStep);
    sliderInput.value = String(paramVal);
    sliderInput.setAttribute("aria-label", preset.paramLabel);
    sliderLabel.textContent = preset.paramLabel;
    sliderVal.textContent = `${Number(paramVal).toFixed(preset.paramStep < 1 ? 2 : 0)}${preset.paramUnit ? ` ${preset.paramUnit}` : ""}`;

    const metrics = preset.formatMetric(paramVal);
    metricValEl.textContent = metrics.value;
    metricUnitEl.textContent = metrics.unit;
    metricSubEl.textContent = metrics.sub;

    formulaEl.innerHTML = renderMathInline(preset.formulaLatex);
    openLink.href = `#/labs/${preset.slug}`;
    openLink.textContent = `Open ${preset.shortLabel} →`;
    openLink.onclick = e => {
      if (onNavigate) {
        e.preventDefault();
        onNavigate(preset.slug);
      }
    };

    playBtn.textContent = playing ? "Live · Pause" : "Paused · Play";
    playBtn.setAttribute("aria-pressed", String(playing));
  }

  function drawFrame() {
    if (disposed) return;
    const preset = HERO_STUDY_PRESETS[activeIdx]!;
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(280, Math.round(rect.width || 460));
    const h = Math.max(150, Math.round(rect.height || 185));
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const dark =
      document.documentElement.dataset.theme === "dark" ||
      !document.documentElement.classList.contains("tactile-lab");

    ctx.clearRect(0, 0, w, h);

    // Subtle oscilloscope grid
    const padL = 34;
    const padR = 14;
    const padT = 16;
    const padB = 24;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;

    ctx.strokeStyle = dark ? "rgba(255, 255, 255, 0.12)" : "rgba(24, 24, 27, 0.08)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let gx = 0; gx <= 4; gx++) {
      const x = padL + (gx / 4) * plotW;
      ctx.moveTo(x, padT);
      ctx.lineTo(x, padT + plotH);
    }
    for (let gy = 0; gy <= 2; gy++) {
      const y = padT + (gy / 2) * plotH;
      ctx.moveTo(padL, y);
      ctx.lineTo(padL + plotW, y);
    }
    ctx.stroke();

    // Axis ticks
    ctx.fillStyle = dark ? "#ddd6fe" : "#71717a";
    ctx.font = "500 10px 'JetBrains Mono', ui-monospace, monospace";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    preset.yTicks.forEach((lbl, idx) => {
      ctx.fillText(lbl, padL - 6, padT + (idx / 2) * plotH);
    });
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    preset.xTicks.forEach((lbl, idx) => {
      const x = padL + (idx / 3) * plotW;
      ctx.fillText(lbl, Math.min(w - 18, Math.max(padL + 10, x)), padT + plotH + 6);
    });

    preset.draw(ctx, w, h, paramVal, phase, dark);
  }

  HERO_STUDY_PRESETS.forEach((preset, idx) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.role = "tab";
    btn.className = "hero-study-tab";
    btn.textContent = preset.shortLabel;
    btn.addEventListener("click", () => {
      activeIdx = idx;
      paramVal = preset.paramDefault;
      syncPresetUI();
      drawFrame();
    });
    tabButtons.push(btn);
    switcher.append(btn);
  });

  sliderInput.addEventListener("input", () => {
    paramVal = parseFloat(sliderInput.value);
    syncPresetUI();
    drawFrame();
  });

  playBtn.addEventListener("click", () => {
    playing = !playing;
    syncPresetUI();
    if (playing) schedule();
  });

  const onThemeChange = () => drawFrame();
  window.addEventListener("openee-theme-change", onThemeChange);

  const onVisibility = () => {
    if (!document.hidden && playing) schedule();
  };
  document.addEventListener("visibilitychange", onVisibility);

  function tick(ts: number) {
    if (disposed) return;
    rafId = 0;
    if (!playing || document.hidden) return;
    if (ts - lastDraw >= 42) {
      phase += (ts - (lastDraw || ts)) * 0.0022;
      lastDraw = ts;
      drawFrame();
    }
    schedule();
  }

  function schedule() {
    if (!disposed && !rafId && playing && !document.hidden) {
      rafId = requestAnimationFrame(tick);
    }
  }

  syncPresetUI();
  requestAnimationFrame(drawFrame);
  if (playing) schedule();

  const ro = new ResizeObserver(() => drawFrame());
  ro.observe(canvasWrap);

  return {
    node: card,
    dispose: () => {
      disposed = true;
      if (rafId) cancelAnimationFrame(rafId);
      ro.disconnect();
      window.removeEventListener("openee-theme-change", onThemeChange);
      document.removeEventListener("visibilitychange", onVisibility);
    },
  };
}
