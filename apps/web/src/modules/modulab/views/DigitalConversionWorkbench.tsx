import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  Binary,
  Radio,
  RefreshCw,
  Sliders,
  Waves,
} from "lucide-react";
import { OpenEEUnderlineTabs } from "../../WorkbenchChrome";
import {
  type PassbandSchemeId,
  type QuantizerMode,
  simulateLineCodesAndPulses,
  simulatePassbandModulation,
  simulateQuantizationPcm,
  simulateSamplingAndPulseMod,
} from "../services/chapter5DigitalModel";

export type Chapter5TabId =
  | "sampling-pulse"
  | "quantization-pcm"
  | "line-coding"
  | "passband-constellation";

export interface DigitalConversionWorkbenchProps {
  initialTab?: Chapter5TabId;
}

interface ThemePalette {
  isDark: boolean;
  ink: string;
  muted: string;
  grid: string;
  axis: string;
  purple: string;
  purpleFill: string;
  black: string;
  blackFill: string;
  blue: string;
  blueFill: string;
  coral: string;
  coralFill: string;
}

function readThemePalette(): ThemePalette {
  const isDark = document.documentElement.dataset.theme === "dark";
  return isDark
    ? {
        isDark: true,
        ink: "#f4f4f6",
        muted: "#a1a1aa",
        grid: "rgba(255, 255, 255, 0.14)",
        axis: "rgba(255, 255, 255, 0.28)",
        purple: "#a78bfa",
        purpleFill: "rgba(167, 139, 250, 0.22)",
        black: "#e4e4e8",
        blackFill: "rgba(228, 228, 232, 0.14)",
        blue: "#0092ED",
        blueFill: "rgba(0, 146, 237, 0.20)",
        coral: "#F45058",
        coralFill: "rgba(244, 80, 88, 0.18)",
      }
    : {
        isDark: false,
        ink: "#141418",
        muted: "#475569",
        grid: "#ffffff",
        axis: "rgba(17, 17, 19, 0.24)",
        purple: "#6d28d9",
        purpleFill: "rgba(109, 40, 217, 0.16)",
        black: "#141418",
        blackFill: "rgba(20, 20, 24, 0.10)",
        blue: "#0092ED",
        blueFill: "rgba(0, 146, 237, 0.14)",
        coral: "#F45058",
        coralFill: "rgba(244, 80, 88, 0.13)",
      };
}

interface WhiteGridBoxOptions {
  x: number;
  y: number;
  w: number;
  h: number;
  xTickPos: number[];
  xTickLabels: string[];
  yTickPos: number[];
  yTickLabels: string[];
  xLabel?: string;
  yLabel?: string;
  zeroY?: number | undefined;
}

function drawWhiteGridBox(
  ctx: CanvasRenderingContext2D,
  pal: ThemePalette,
  opts: WhiteGridBoxOptions,
): void {
  const { x, y, w, h, xTickPos, xTickLabels, yTickPos, yTickLabels, xLabel, yLabel, zeroY } = opts;

  ctx.save();
  ctx.strokeStyle = pal.grid;
  ctx.lineWidth = 1;
  for (const gx of xTickPos) {
    const px = Math.round(gx) + 0.5;
    ctx.beginPath();
    ctx.moveTo(px, y);
    ctx.lineTo(px, y + h);
    ctx.stroke();
  }
  for (const gy of yTickPos) {
    const py = Math.round(gy) + 0.5;
    ctx.beginPath();
    ctx.moveTo(x, py);
    ctx.lineTo(x + w, py);
    ctx.stroke();
  }

  if (zeroY !== undefined) {
    ctx.save();
    ctx.strokeStyle = pal.axis;
    ctx.lineWidth = 1.1;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(x, zeroY);
    ctx.lineTo(x + w, zeroY);
    ctx.stroke();
    ctx.restore();
  }

  ctx.strokeStyle = pal.axis;
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x + w, y + h);
  ctx.stroke();

  ctx.font = "500 10px 'JetBrains Mono', monospace";
  ctx.fillStyle = pal.muted;

  ctx.textAlign = "center";
  xTickPos.forEach((gx, idx) => {
    ctx.beginPath();
    ctx.moveTo(gx, y + h);
    ctx.lineTo(gx, y + h + 4);
    ctx.stroke();
    const label = xTickLabels[idx];
    if (label !== undefined) {
      ctx.fillText(label, gx, y + h + 15);
    }
  });

  ctx.textAlign = "right";
  yTickPos.forEach((gy, idx) => {
    ctx.beginPath();
    ctx.moveTo(x - 4, gy);
    ctx.lineTo(x, gy);
    ctx.stroke();
    const label = yTickLabels[idx];
    if (label !== undefined) {
      ctx.fillText(label, x - 7, gy + 3.5);
    }
  });

  ctx.font = "600 11px 'Space Grotesk', system-ui, sans-serif";
  ctx.fillStyle = pal.muted;
  if (xLabel) {
    ctx.textAlign = "center";
    ctx.fillText(xLabel, x + w / 2, y + h + 30);
  }
  if (yLabel) {
    ctx.save();
    ctx.translate(14, y + h / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = "center";
    ctx.fillText(yLabel, 0, 0);
    ctx.restore();
  }
  ctx.restore();
}

interface SimCardProps {
  simId: string;
  title: React.ReactNode;
  icon?: React.ReactNode;
  headerRight?: React.ReactNode;
  footer?: React.ReactNode;
  children: React.ReactNode;
}

const SimCard: React.FC<SimCardProps> = ({
  simId,
  title,
  icon,
  headerRight,
  footer,
  children,
}) => (
  <div className="openee-sim-shell">
    <div
      data-sim-card={simId}
      className="openee-visual-card bg-[var(--panel)] border border-[var(--border)] rounded-xl p-4 sm:p-5 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[var(--border)]">
        <div className="flex items-center gap-2 min-w-0">
          {icon}
          <h3 className="text-sm font-bold text-[var(--ink)] tracking-tight">{title}</h3>
        </div>
        {headerRight}
      </div>
      <div className="w-full overflow-hidden rounded-xl bg-white text-slate-900 p-2 border border-[var(--border)]">
        {children}
      </div>
      {footer}
    </div>
  </div>
);

function useCanvasRedraw(
  canvasRef: React.RefObject<HTMLCanvasElement | null>,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number, pal: ThemePalette) => void,
  deps: readonly unknown[],
) {
  useEffect(() => {
    const paint = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const parent = canvas.parentElement;
      const width = Math.max(300, Math.floor((parent?.clientWidth ?? canvas.clientWidth) || 640));
      const cssHeight = Number(canvas.dataset.height ?? 270);
      const dpr = Math.min(2.5, window.devicePixelRatio || 1);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(cssHeight * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${cssHeight}px`;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, cssHeight);
      draw(ctx, width, cssHeight, readThemePalette());
      ctx.restore();
    };

    paint();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(paint) : null;
    if (ro && canvasRef.current?.parentElement) {
      ro.observe(canvasRef.current.parentElement);
    }
    window.addEventListener("openee-theme-change", paint);
    window.addEventListener("resize", paint);
    return () => {
      ro?.disconnect();
      window.removeEventListener("openee-theme-change", paint);
      window.removeEventListener("resize", paint);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

const PASSBAND_SCHEMES: readonly PassbandSchemeId[] = [
  "OOK",
  "BPSK",
  "4-ASK",
  "QPSK",
  "8-PSK",
  "16-PSK",
  "16-QAM",
  "64-QAM",
  "4-FSK",
  "8-FSK",
];

const NETWORK_STANDARDS_REF: readonly {
  tech: string;
  schemes: string;
  tradeoff: string;
}[] = [
  {
    tech: "GSM / EDGE",
    schemes: "GMSK (GSM); 8-PSK (EDGE)",
    tradeoff: "Constant envelope / 3 bits per symbol",
  },
  {
    tech: "LTE (4G)",
    schemes: "QPSK, 16-QAM, 64-QAM, 256-QAM",
    tradeoff: "Adaptive link rate based on channel SINR",
  },
  {
    tech: "5G NR",
    schemes: "QPSK through 256-QAM / 1024-QAM DL",
    tradeoff: "Up to 10 bits/symbol in high-SNR short cells",
  },
  {
    tech: "Wi-Fi 6 / Wi-Fi 7",
    schemes: "Up to 1024-QAM / 4096-QAM",
    tradeoff: "Maximum throughput with strict PA linearity",
  },
];

export const DigitalConversionWorkbench: React.FC<DigitalConversionWorkbenchProps> = ({
  initialTab = "sampling-pulse",
}) => {
  const [activeTab, setActiveTab] = useState<Chapter5TabId>(initialTab);
  const [isDark, setIsDark] = useState<boolean>(
    () => typeof document !== "undefined" && document.documentElement.dataset.theme === "dark",
  );

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    const syncTheme = () => setIsDark(document.documentElement.dataset.theme === "dark");
    window.addEventListener("openee-theme-change", syncTheme);
    return () => window.removeEventListener("openee-theme-change", syncTheme);
  }, []);

  // Tab 1: Sampling & Analog Pulse Modulation (Default = Slide 16 Worked Example: 3 kHz at 5 kHz)
  const [signalFreqKhz, setSignalFreqKhz] = useState<number>(3.0);
  const [bandwidthWKhz, setBandwidthWKhz] = useState<number>(3.0);
  const [samplingRateKhz, setSamplingRateKhz] = useState<number>(5.0);
  const [pulseDutyCycle, setPulseDutyCycle] = useState<number>(0.35);
  const [pulseViewMode, setPulseViewMode] = useState<"pulse-mod" | "sampling-hold">("pulse-mod");

  // Tab 2: Quantization, Companding & PCM (Default = Bipolar or Slide 24/31 worked toggle)
  const [quantMode, setQuantMode] = useState<QuantizerMode>("worked-8v");
  const [bitsPerSample, setBitsPerSample] = useState<number>(3);
  const [peakAmplitudeV, setPeakAmplitudeV] = useState<number>(1.0);
  const [inputAmplitudeRatio, setInputAmplitudeRatio] = useState<number>(1.0);
  const [compandingEnabled, setCompandingEnabled] = useState<boolean>(false);
  const [muParam, setMuParam] = useState<number>(255);
  const [pcmSamplingKhz, setPcmSamplingKhz] = useState<number>(8.0);
  const [probeInputV, setProbeInputV] = useState<number>(3.2);

  // Tab 3: Baseband Line Coding & Pulse Shaping (Default = Slide 38: 0 1 1 0 1 0 0 1)
  const [lineBits, setLineBits] = useState<number[]>([0, 1, 1, 0, 1, 0, 0, 1]);
  const [rolloffAlpha, setRolloffAlpha] = useState<number>(0.35);
  const [symbolRateMbaud, setSymbolRateMbaud] = useState<number>(1.0);
  const [injectAmiViolation, setInjectAmiViolation] = useState<boolean>(false);

  // Tab 4: Digital Passband Modulation & Constellations (Default = Slide 7/42/64/67)
  const [passbandBits, setPassbandBits] = useState<number[]>([1, 0, 1, 1, 0, 0, 1, 0]);
  const [passbandScheme, setPassbandScheme] = useState<PassbandSchemeId>("QPSK");
  const [ebN0Db, setEbN0Db] = useState<number>(11.0);
  const [fskToneRatio, setFskToneRatio] = useState<number>(1.0);
  const [seed, setSeed] = useState<number>(5207);

  // Numerical results
  const samplingResult = useMemo(
    () =>
      simulateSamplingAndPulseMod({
        signalFreqKhz,
        bandwidthWKhz: Math.max(signalFreqKhz, bandwidthWKhz),
        samplingRateKhz,
        dutyCycle: pulseDutyCycle,
      }),
    [signalFreqKhz, bandwidthWKhz, samplingRateKhz, pulseDutyCycle],
  );

  const quantizationResult = useMemo(
    () =>
      simulateQuantizationPcm({
        mode: quantMode,
        bitsPerSample,
        peakAmplitudeV,
        inputAmplitudeRatio,
        compandingEnabled,
        muParam,
        samplingRateKhz: pcmSamplingKhz,
        probeInputV,
      }),
    [
      quantMode,
      bitsPerSample,
      peakAmplitudeV,
      inputAmplitudeRatio,
      compandingEnabled,
      muParam,
      pcmSamplingKhz,
      probeInputV,
    ],
  );

  const lineCodingResult = useMemo(
    () =>
      simulateLineCodesAndPulses({
        bits: lineBits,
        rolloffAlpha,
        symbolRateMbaud,
        injectAmiViolation,
      }),
    [lineBits, rolloffAlpha, symbolRateMbaud, injectAmiViolation],
  );

  const passbandResult = useMemo(
    () =>
      simulatePassbandModulation({
        bits: passbandBits,
        scheme: passbandScheme,
        symbolRateMbaud,
        rolloffAlpha,
        ebN0Db,
        fskToneRatio,
        seed,
      }),
    [passbandBits, passbandScheme, symbolRateMbaud, rolloffAlpha, ebN0Db, fskToneRatio, seed],
  );

  // Canvas refs
  const samplingDualCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const pulseModCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const quantDualCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const pcmStemsCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const lineCodesCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const pulseShapeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const constellationBerCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const binaryPassbandCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Canvas 1: Time-domain Sampling/Aliasing + Replicated Frequency Spectrum X_s(f)
  useCanvasRedraw(
    samplingDualCanvasRef,
    (ctx, w, h, pal) => {
      const midX = Math.floor(w * 0.51);
      const padT = 34;
      const padB = 42;
      const leftL = 50;
      const leftR = midX - 24;
      const rightL = midX + 34;
      const rightR = w - 16;
      const plotH = h - padT - padB;
      const baseY = padT + plotH;

      // Left Panel: Time-Domain Samples & Alias
      const leftW = leftR - leftL;
      const midY = padT + plotH / 2;
      const yScale = plotH * 0.42;

      drawWhiteGridBox(ctx, pal, {
        x: leftL,
        y: padT,
        w: leftW,
        h: plotH,
        xTickPos: [0, 0.5, 1.0, 1.5, 2.0].map(
          t => leftL + (t / samplingResult.windowMs) * leftW,
        ),
        xTickLabels: ["0", "0.5", "1.0", "1.5", "2.0"],
        yTickPos: [midY - yScale, midY, midY + yScale],
        yTickLabels: ["+1", "0", "-1"],
        xLabel: "Time t (ms)",
        yLabel: "x(t)",
        zeroY: midY,
      });

      // Apparent alias wave if undersampled (Slide 16 dashed trace)
      if (samplingResult.isAliased) {
        ctx.save();
        ctx.strokeStyle = pal.coral;
        ctx.lineWidth = 2.0;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        samplingResult.timePoints.forEach((pt, idx) => {
          const x = leftL + (pt.tMs / samplingResult.windowMs) * leftW;
          const y = midY - pt.aliasWave * yScale;
          if (idx === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.stroke();
        ctx.restore();
      }

      // Original continuous wave
      ctx.strokeStyle = pal.black;
      ctx.lineWidth = 2.1;
      ctx.beginPath();
      samplingResult.timePoints.forEach((pt, idx) => {
        const x = leftL + (pt.tMs / samplingResult.windowMs) * leftW;
        const y = midY - pt.original * yScale;
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();

      // Discrete sample stems x[n]
      samplingResult.samples.forEach(s => {
        const x = leftL + (s.tMs / samplingResult.windowMs) * leftW;
        const y = midY - s.value * yScale;
        ctx.strokeStyle = pal.purple;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(x, midY);
        ctx.lineTo(x, y);
        ctx.stroke();

        ctx.fillStyle = pal.purple;
        ctx.beginPath();
        ctx.arc(x, y, 3.6, 0, Math.PI * 2);
        ctx.fill();
      });

      // Header annotations Left
      ctx.font = "600 11px 'Space Grotesk', system-ui, sans-serif";
      ctx.fillStyle = pal.ink;
      ctx.textAlign = "left";
      ctx.fillText(`Input f₀ = ${signalFreqKhz.toFixed(1)} kHz`, leftL, 18);
      ctx.font = "600 10px 'JetBrains Mono', monospace";
      ctx.textAlign = "right";
      ctx.fillStyle = samplingResult.isAliased ? pal.coral : pal.blue;
      ctx.fillText(
        samplingResult.isAliased
          ? `● Samples  -- Alias ${samplingResult.aliasFreqKhz.toFixed(1)} kHz`
          : `● Samples  — No Alias (${samplingRateKhz.toFixed(1)} kHz)`,
        leftR,
        18,
      );

      // Divider
      ctx.strokeStyle = pal.grid;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(midX, 10);
      ctx.lineTo(midX, h - 10);
      ctx.stroke();

      // Right Panel: Frequency-Domain Replicas X_s(f)
      const rightW = rightR - rightL;
      const fMax = samplingResult.spectralLimitKhz;
      const mapF = (f: number) => rightL + ((f + fMax) / (2 * fMax)) * rightW;
      const maxSpecY = 1.25;

      drawWhiteGridBox(ctx, pal, {
        x: rightL,
        y: padT,
        w: rightW,
        h: plotH,
        xTickPos: [-2 * samplingRateKhz, -samplingRateKhz, 0, samplingRateKhz, 2 * samplingRateKhz]
          .filter(f => Math.abs(f) <= fMax * 0.96)
          .map(mapF),
        xTickLabels: [-2 * samplingRateKhz, -samplingRateKhz, 0, samplingRateKhz, 2 * samplingRateKhz]
          .filter(f => Math.abs(f) <= fMax * 0.96)
          .map(f => (f === 0 ? "0" : `${f.toFixed(0)}k`)),
        yTickPos: [baseY, baseY - (1 / maxSpecY) * plotH],
        yTickLabels: ["0", "1"],
        xLabel: "Frequency f (kHz)",
      });

      // Plot each shifted spectral replica m != 0 in purple
      for (let mIdx = 0; mIdx < 5; mIdx++) {
        const m = mIdx - 2;
        if (m === 0) continue;
        ctx.strokeStyle = pal.purple;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        samplingResult.spectrum.forEach((pt, idx) => {
          const x = mapF(pt.fKhz);
          const mag = pt.replicaMags[mIdx] ?? 0;
          const y = baseY - (mag / maxSpecY) * plotH;
          if (idx === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.stroke();
      }

      // Highlight spectral aliasing overlap in coral when f_s < 2W
      if (samplingResult.regime === "undersampling") {
        ctx.fillStyle = pal.coralFill;
        ctx.beginPath();
        let started = false;
        let lastX = rightL;
        samplingResult.spectrum.forEach(pt => {
          const otherMag = (pt.summedMag - pt.basebandMag);
          const overlap = Math.min(pt.basebandMag, otherMag);
          const x = mapF(pt.fKhz);
          const y = baseY - (overlap / maxSpecY) * plotH;
          if (overlap > 0.005) {
            if (!started) {
              ctx.moveTo(x, baseY);
              started = true;
            }
            ctx.lineTo(x, y);
            lastX = x;
          }
        });
        if (started) {
          ctx.lineTo(lastX, baseY);
          ctx.closePath();
          ctx.fill();
        }
      }

      // Baseband original triangle X(f) in #0092ED
      ctx.fillStyle = pal.blueFill;
      ctx.strokeStyle = pal.blue;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      samplingResult.spectrum.forEach((pt, idx) => {
        const x = mapF(pt.fKhz);
        const y = baseY - (pt.basebandMag / maxSpecY) * plotH;
        if (idx === 0) ctx.moveTo(x, baseY);
        ctx.lineTo(x, y);
      });
      ctx.lineTo(rightR, baseY);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      samplingResult.spectrum.forEach((pt, idx) => {
        const x = mapF(pt.fKhz);
        const y = baseY - (pt.basebandMag / maxSpecY) * plotH;
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();

      ctx.font = "600 11px 'Space Grotesk', system-ui, sans-serif";
      ctx.fillStyle = pal.ink;
      ctx.textAlign = "left";
      ctx.fillText("Sampled Spectrum Xₛ(f)", rightL, 18);
      ctx.font = "600 10px 'JetBrains Mono', monospace";
      ctx.textAlign = "right";
      ctx.fillStyle =
        samplingResult.regime === "undersampling" ? pal.coral : pal.blue;
      ctx.fillText(
        `fs=${samplingRateKhz.toFixed(1)} · 2W=${samplingResult.nyquistRateKhz.toFixed(1)} kHz`,
        rightR,
        18,
      );
    },
    [samplingResult, signalFreqKhz, samplingRateKhz],
  );

  // Canvas 2: Ideal/Natural/Flat-Top Sampling OR Analog Pulse Modulation PAM/PWM/PPM
  useCanvasRedraw(
    pulseModCanvasRef,
    (ctx, w, h, pal) => {
      const padL = 52;
      const padR = 16;
      const padT = 26;
      const padB = 34;
      const innerW = w - padL - padR;
      const innerH = h - padT - padB;
      const winMs = samplingResult.windowMs;
      const mapX = (tMs: number) => padL + (tMs / winMs) * innerW;

      const rows =
        pulseViewMode === "pulse-mod"
          ? [
              { key: "msg", label: "Message m(t)", color: pal.black, bipolar: true },
              { key: "pam", label: "PAM (Amplitude)", color: pal.purple, bipolar: true },
              { key: "pwm", label: "PWM (Width)", color: pal.blue, bipolar: false },
              { key: "ppm", label: "PPM (Position)", color: pal.coral, bipolar: false },
            ]
          : [
              { key: "ideal", label: "Ideal Impulse", color: pal.black, bipolar: true },
              { key: "natural", label: "Natural Sampling", color: pal.blue, bipolar: true },
              { key: "flattop", label: "Flat-Top (S&H)", color: pal.purple, bipolar: true },
            ];

      const rowH = innerH / rows.length;
      const gap = 12;

      // Vertical time grid lines
      ctx.save();
      ctx.strokeStyle = pal.grid;
      ctx.lineWidth = 1;
      for (const tTick of [0, 0.5, 1.0, 1.5, 2.0]) {
        const gx = Math.round(mapX(tTick)) + 0.5;
        ctx.beginPath();
        ctx.moveTo(gx, padT);
        ctx.lineTo(gx, padT + innerH);
        ctx.stroke();
      }

      rows.forEach((r, idx) => {
        const y0 = padT + idx * rowH + gap * 0.5;
        const rh = rowH - gap;
        const midY = r.bipolar ? y0 + rh * 0.54 : y0 + rh * 0.84;
        const amp = r.bipolar ? rh * 0.34 : rh * 0.58;

        // Horizontal baseline
        ctx.strokeStyle = pal.axis;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(padL, midY);
        ctx.lineTo(padL + innerW, midY);
        ctx.stroke();

        // Row label at left above trace
        ctx.font = "600 10.5px 'Space Grotesk', system-ui, sans-serif";
        ctx.fillStyle = r.color;
        ctx.textAlign = "left";
        ctx.fillText(r.label, padL + 4, y0 + 11);

        if (r.key === "ideal") {
          // Dotted envelope
          ctx.save();
          ctx.strokeStyle = pal.axis;
          ctx.setLineDash([3, 3]);
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          samplingResult.timePoints.forEach((pt, i) => {
            const px = mapX(pt.tMs);
            const py = midY - pt.original * amp;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          });
          ctx.stroke();
          ctx.restore();

          samplingResult.samples.forEach(s => {
            const px = mapX(s.tMs);
            const py = midY - s.value * amp;
            ctx.strokeStyle = r.color;
            ctx.lineWidth = 1.8;
            ctx.beginPath();
            ctx.moveTo(px, midY);
            ctx.lineTo(px, py);
            ctx.stroke();
            ctx.fillStyle = r.color;
            ctx.beginPath();
            ctx.arc(px, py, 3.2, 0, Math.PI * 2);
            ctx.fill();
          });
        } else {
          // Dashed message outline on Natural / Flat-Top / PAM
          if (r.key === "natural" || r.key === "flattop" || r.key === "pam") {
            ctx.save();
            ctx.strokeStyle = pal.axis;
            ctx.setLineDash([3, 3]);
            ctx.lineWidth = 1;
            ctx.beginPath();
            samplingResult.timePoints.forEach((pt, i) => {
              const px = mapX(pt.tMs);
              const py = midY - pt.original * amp;
              if (i === 0) ctx.moveTo(px, py);
              else ctx.lineTo(px, py);
            });
            ctx.stroke();
            ctx.restore();
          }

          ctx.strokeStyle = r.color;
          ctx.lineWidth = r.key === "pwm" || r.key === "ppm" ? 2.2 : 1.9;
          ctx.beginPath();
          samplingResult.timePoints.forEach((pt, i) => {
            const val =
              r.key === "msg"
                ? pt.original
                : r.key === "pam"
                  ? pt.pamPulse
                  : r.key === "pwm"
                    ? pt.pwmPulse
                    : r.key === "ppm"
                      ? pt.ppmPulse
                      : r.key === "natural"
                        ? pt.naturalPulse
                        : pt.flatTopPulse;
            const px = mapX(pt.tMs);
            const py = midY - val * amp;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          });
          ctx.stroke();
        }
      });

      // X-axis ticks bottom
      ctx.font = "500 10px 'JetBrains Mono', monospace";
      ctx.fillStyle = pal.muted;
      ctx.textAlign = "center";
      [0, 0.5, 1.0, 1.5, 2.0].forEach(tTick => {
        ctx.fillText(`${tTick.toFixed(1)}`, mapX(tTick), padT + innerH + 14);
      });
      ctx.font = "600 11px 'Space Grotesk', system-ui, sans-serif";
      ctx.fillText("Time t (ms)", padL + innerW / 2, padT + innerH + 29);
      ctx.restore();
    },
    [samplingResult, pulseViewMode],
  );

  // Canvas 3: Quantizer Staircase Transfer Curve + Time-Domain Waveform & Error e_q[n]
  useCanvasRedraw(
    quantDualCanvasRef,
    (ctx, w, h, pal) => {
      const midX = Math.floor(w * 0.45);
      const padT = 34;
      const padB = 42;
      const leftL = 48;
      const leftR = midX - 24;
      const rightL = midX + 36;
      const rightR = w - 16;
      const plotH = h - padT - padB;
      const minV = quantizationResult.minV;
      const maxV = quantizationResult.maxV;
      const span = maxV - minV;

      // Left Panel: Stair-step Transfer Curve
      const leftW = leftR - leftL;
      const baseY = padT + plotH;
      const mapQX = (x: number) => leftL + ((x - minV) / span) * leftW;
      const mapQY = (y: number) => baseY - ((y - minV) / span) * plotH;

      drawWhiteGridBox(ctx, pal, {
        x: leftL,
        y: padT,
        w: leftW,
        h: plotH,
        xTickPos: [0, 0.25, 0.5, 0.75, 1].map(f => leftL + f * leftW),
        xTickLabels: [0, 0.25, 0.5, 0.75, 1].map(f => (minV + f * span).toFixed(1)),
        yTickPos: [0, 0.25, 0.5, 0.75, 1].map(f => baseY - f * plotH),
        yTickLabels: [0, 0.25, 0.5, 0.75, 1].map(f => (minV + f * span).toFixed(1)),
        xLabel: "Input Amplitude x (V)",
        yLabel: "Output Q(x)",
      });

      // Ideal dashed diagonal y = x
      ctx.save();
      ctx.strokeStyle = pal.axis;
      ctx.setLineDash([4, 3]);
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(mapQX(minV), mapQY(minV));
      ctx.lineTo(mapQX(maxV), mapQY(maxV));
      ctx.stroke();
      ctx.restore();

      // Uniform staircase
      ctx.strokeStyle = pal.black;
      ctx.lineWidth = compandingEnabled && quantMode === "bipolar-sine" ? 1.4 : 2.1;
      ctx.beginPath();
      quantizationResult.transferCurve.forEach((pt, idx) => {
        const px = mapQX(pt.x);
        const py = mapQY(pt.yUniform);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();

      // Optional companded staircase (Slide 29)
      if (compandingEnabled && quantMode === "bipolar-sine") {
        ctx.strokeStyle = pal.purple;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        quantizationResult.transferCurve.forEach((pt, idx) => {
          const px = mapQX(pt.x);
          const py = mapQY(pt.yCompanded);
          if (idx === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.stroke();
      }

      // Highlight interactive probe point (e.g. Slide 24: 3.2 V -> 3.5 V -> 011)
      const clampedProbe = Math.max(minV, Math.min(maxV - 1e-5, probeInputV));
      const pX = mapQX(clampedProbe);
      const pY = mapQY(quantizationResult.probeQuantizedV);
      ctx.save();
      ctx.strokeStyle = pal.blue;
      ctx.setLineDash([3, 3]);
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(pX, baseY);
      ctx.lineTo(pX, pY);
      ctx.lineTo(leftL, pY);
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = pal.blue;
      ctx.beginPath();
      ctx.arc(pX, pY, 4.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.font = "600 11px 'Space Grotesk', system-ui, sans-serif";
      ctx.fillStyle = pal.ink;
      ctx.textAlign = "left";
      ctx.fillText("Quantizer Characteristic", leftL, 19);
      ctx.font = "600 10px 'JetBrains Mono', monospace";
      ctx.fillStyle = pal.blue;
      ctx.textAlign = "right";
      ctx.fillText(
        `${clampedProbe.toFixed(2)}V → ${quantizationResult.probeQuantizedV.toFixed(2)}V (${quantizationResult.probeCodeword})`,
        leftR,
        19,
      );

      // Divider
      ctx.strokeStyle = pal.grid;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(midX, 10);
      ctx.lineTo(midX, h - 10);
      ctx.stroke();

      // Right Panel: Top Wave (x and xhat) + Bottom Quantization Error e_q[n]
      const rightW = rightR - rightL;
      const topH = plotH * 0.56;
      const errTop = padT + topH + 14;
      const errH = plotH - topH - 14;

      const mapWT = (t: number) => rightL + (t / 2.0) * rightW;
      const mapWV = (v: number) => padT + topH - ((v - minV) / span) * topH;

      drawWhiteGridBox(ctx, pal, {
        x: rightL,
        y: padT,
        w: rightW,
        h: topH,
        xTickPos: [0, 0.5, 1.0, 1.5, 2.0].map(mapWT),
        xTickLabels: ["", "", "", "", ""],
        yTickPos: [padT + topH, padT + topH / 2, padT],
        yTickLabels: [minV.toFixed(1), ((minV + maxV) / 2).toFixed(1), maxV.toFixed(1)],
      });

      // Original wave
      ctx.strokeStyle = pal.blue;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      quantizationResult.waveformPoints.forEach((pt, idx) => {
        const px = mapWT(pt.tMs);
        const py = mapWV(pt.x);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();

      // Quantized wave
      ctx.strokeStyle = pal.purple;
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      quantizationResult.waveformPoints.forEach((pt, idx) => {
        const px = mapWT(pt.tMs);
        const py = mapWV(pt.xhat);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();

      // Error box below
      const maxErrBound = Math.max(
        quantizationResult.stepSizeV * 0.72,
        ...quantizationResult.waveformPoints.map(p => Math.abs(p.error) * 1.15),
      );
      const errMidY = errTop + errH / 2;
      const halfDelta = quantizationResult.stepSizeV / 2;
      drawWhiteGridBox(ctx, pal, {
        x: rightL,
        y: errTop,
        w: rightW,
        h: errH,
        xTickPos: [0, 0.5, 1.0, 1.5, 2.0].map(mapWT),
        xTickLabels: ["0", "0.5", "1.0", "1.5", "2.0"],
        yTickPos: [errTop + errH, errMidY, errTop],
        yTickLabels: [
          `-${maxErrBound.toFixed(2)}`,
          "0",
          `+${maxErrBound.toFixed(2)}`,
        ],
        xLabel: "Time t (ms)",
        zeroY: errMidY,
      });

      // +/- Delta/2 bounds
      if (halfDelta <= maxErrBound) {
        ctx.save();
        ctx.strokeStyle = pal.axis;
        ctx.setLineDash([4, 3]);
        ctx.lineWidth = 1;
        for (const sign of [-1, 1]) {
          const yB = errMidY - sign * (halfDelta / maxErrBound) * (errH * 0.45);
          ctx.beginPath();
          ctx.moveTo(rightL, yB);
          ctx.lineTo(rightR, yB);
          ctx.stroke();
        }
        ctx.font = "600 9.5px 'JetBrains Mono', monospace";
        ctx.fillStyle = pal.muted;
        ctx.textAlign = "right";
        ctx.fillText("±Δ/2", rightR - 4, errTop + 11);
        ctx.restore();
      }

      // Error trace eq[n]
      ctx.strokeStyle = pal.coral;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      quantizationResult.waveformPoints.forEach((pt, idx) => {
        const px = mapWT(pt.tMs);
        const py = errMidY - (pt.error / maxErrBound) * (errH * 0.45);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();

      ctx.font = "600 11px 'Space Grotesk', system-ui, sans-serif";
      ctx.fillStyle = pal.ink;
      ctx.textAlign = "left";
      ctx.fillText("x(t), Quantized x̂[n] & Error eq[n]", rightL, 18);
      ctx.font = "600 10px 'JetBrains Mono', monospace";
      ctx.fillStyle = pal.coral;
      ctx.textAlign = "right";
      ctx.fillText(`Δ = ${quantizationResult.stepSizeV.toFixed(3)} V`, rightR, 18);
    },
    [quantizationResult, probeInputV, compandingEnabled, quantMode],
  );

  // Canvas 4: Slide 31 PCM Sample Encoding Stem Plot
  useCanvasRedraw(
    pcmStemsCanvasRef,
    (ctx, w, h, pal) => {
      const padL = 52;
      const padR = 22;
      const padT = 30;
      const padB = 38;
      const plotW = w - padL - padR;
      const plotH = h - padT - padB;
      const rows = quantizationResult.sampleRows;
      const minV = quantizationResult.minV;
      const maxV = quantizationResult.maxV;
      const span = maxV - minV;
      const baseY = padT + plotH;
      const mapY = (v: number) => baseY - ((v - minV) / span) * plotH;
      const zeroY = minV < 0 && maxV > 0 ? mapY(0) : baseY;

      drawWhiteGridBox(ctx, pal, {
        x: padL,
        y: padT,
        w: plotW,
        h: plotH,
        xTickPos: rows.map((_, i) => padL + ((i + 0.5) / rows.length) * plotW),
        xTickLabels: rows.map(r => `Sample ${r.index}`),
        yTickPos: [0, 0.25, 0.5, 0.75, 1].map(f => baseY - f * plotH),
        yTickLabels: [0, 0.25, 0.5, 0.75, 1].map(f => (minV + f * span).toFixed(1)),
        xLabel: "Discrete PCM Samples → Quantized Codewords",
        yLabel: "Amplitude (V)",
        zeroY: minV < 0 ? zeroY : undefined,
      });

      rows.forEach((r, idx) => {
        const cx = padL + ((idx + 0.5) / rows.length) * plotW;
        const chosenLvl =
          compandingEnabled && quantMode === "bipolar-sine"
            ? r.levelCompandedV
            : r.levelUniformV;
        const yIn = mapY(r.xV);
        const yQ = mapY(chosenLvl);

        // Stem line
        ctx.strokeStyle = pal.black;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(cx, zeroY);
        ctx.lineTo(cx, Math.min(yIn, yQ));
        ctx.stroke();

        // Input sample circle (#0092ED)
        ctx.fillStyle = pal.blue;
        ctx.beginPath();
        ctx.arc(cx, yIn, 4.2, 0, Math.PI * 2);
        ctx.fill();

        // Quantized level square (purple)
        ctx.fillStyle = pal.purple;
        ctx.fillRect(cx - 4.2, yQ - 4.2, 8.4, 8.4);

        // Codeword label above stem
        ctx.font = "700 10.5px 'JetBrains Mono', monospace";
        ctx.fillStyle = pal.purple;
        ctx.textAlign = "center";
        const labelY = Math.max(padT + 11, Math.min(yIn, yQ) - 10);
        ctx.fillText(r.codeword, cx, labelY);
      });

      // Top inline legend
      ctx.font = "600 10px 'JetBrains Mono', monospace";
      ctx.textAlign = "left";
      ctx.fillStyle = pal.blue;
      ctx.fillText("● Input Sample x[n]", padL, 17);
      ctx.fillStyle = pal.purple;
      ctx.fillText("■ Quantized Level Q(x) + Binary Codeword", padL + 148, 17);
    },
    [quantizationResult, compandingEnabled, quantMode],
  );

  // Canvas 5: Six Baseband Line Codes Comparison (Slides 34-38)
  useCanvasRedraw(
    lineCodesCanvasRef,
    (ctx, w, h, pal) => {
      const padL = 94;
      const padR = 16;
      const padT = 26;
      const padB = 34;
      const plotW = w - padL - padR;
      const plotH = h - padT - padB;
      const bits = lineCodingResult.bits;
      const codes = lineCodingResult.codes;
      const rowH = plotH / codes.length;
      const mapX = (bIdx: number) => padL + (bIdx / bits.length) * plotW;

      ctx.save();
      // Bit interval vertical grid lines & bit values header
      ctx.strokeStyle = pal.grid;
      ctx.lineWidth = 1;
      for (let i = 0; i <= bits.length; i++) {
        const gx = Math.round(mapX(i)) + 0.5;
        ctx.beginPath();
        ctx.moveTo(gx, padT);
        ctx.lineTo(gx, padT + plotH);
        ctx.stroke();

        if (i < bits.length) {
          const cx = mapX(i + 0.5);
          ctx.font = "700 11px 'JetBrains Mono', monospace";
          ctx.fillStyle = pal.purple;
          ctx.textAlign = "center";
          ctx.fillText(String(bits[i]), cx, 16);
        }
      }
      ctx.font = "600 10px 'Space Grotesk', system-ui, sans-serif";
      ctx.fillStyle = pal.muted;
      ctx.textAlign = "right";
      ctx.fillText("Input bits:", padL - 8, 16);

      const paletteCycle = [pal.black, pal.blue, pal.purple, pal.black, pal.purple, pal.blue];

      codes.forEach((code, idx) => {
        const y0 = padT + idx * rowH + 4;
        const rh = rowH - 8;
        const midY = y0 + rh * 0.5;
        const amp = rh * 0.36;

        // Zero axis line
        ctx.strokeStyle = pal.axis;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(padL, midY);
        ctx.lineTo(padL + plotW, midY);
        ctx.stroke();

        // Code name left margin
        ctx.font = "600 10.5px 'Space Grotesk', system-ui, sans-serif";
        ctx.fillStyle = pal.ink;
        ctx.textAlign = "right";
        ctx.fillText(code.label, padL - 8, midY + 3.5);

        // Waveform polyline
        const strokeColor = paletteCycle[idx % paletteCycle.length]!;
        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        code.segments.forEach((seg, sIdx) => {
          const x0 = mapX(seg.tStartBit);
          const x1 = mapX(seg.tEndBit);
          const y = midY - seg.level * amp;
          if (sIdx === 0) ctx.moveTo(x0, y);
          else ctx.lineTo(x0, y);
          ctx.lineTo(x1, y);
        });
        ctx.stroke();

        // Highlight deliberate AMI violation (Slide 37)
        if (code.id === "ami" && code.violationAtBit !== null) {
          const vx0 = mapX(code.violationAtBit - 1);
          const vx1 = mapX(code.violationAtBit);
          ctx.fillStyle = pal.coralFill;
          ctx.fillRect(vx0, y0, vx1 - vx0, rh);
          ctx.font = "700 9.5px 'JetBrains Mono', monospace";
          ctx.fillStyle = pal.coral;
          ctx.textAlign = "center";
          ctx.fillText("VIOLATION", (vx0 + vx1) / 2, y0 + 10);
        }
      });

      // Bottom bit-interval index
      ctx.font = "500 10px 'JetBrains Mono', monospace";
      ctx.fillStyle = pal.muted;
      ctx.textAlign = "center";
      for (let i = 0; i <= bits.length; i++) {
        ctx.fillText(String(i), mapX(i), padT + plotH + 14);
      }
      ctx.font = "600 11px 'Space Grotesk', system-ui, sans-serif";
      ctx.fillText("Bit Interval (k · Tb)", padL + plotW / 2, padT + plotH + 29);
      ctx.restore();
    },
    [lineCodingResult],
  );

  // Canvas 6: Slide 39 Rectangular vs Raised-Cosine Pulse Shaping (Time & Spectrum)
  useCanvasRedraw(
    pulseShapeCanvasRef,
    (ctx, w, h, pal) => {
      const midX = Math.floor(w * 0.49);
      const padT = 34;
      const padB = 42;
      const leftL = 48;
      const leftR = midX - 24;
      const rightL = midX + 34;
      const rightR = w - 16;
      const plotH = h - padT - padB;
      const baseY = padT + plotH;

      // Left Panel: Time-Domain Pulses g(t)
      const leftW = leftR - leftL;
      const mapTX = (u: number) => leftL + ((u + 3) / 6) * leftW;
      const mapTY = (val: number) => baseY - ((val + 0.3) / 1.4) * plotH;

      drawWhiteGridBox(ctx, pal, {
        x: leftL,
        y: padT,
        w: leftW,
        h: plotH,
        xTickPos: [-2, -1, 0, 1, 2].map(mapTX),
        xTickLabels: ["-2", "-1", "0", "+1", "+2"],
        yTickPos: [0, 0.5, 1.0].map(mapTY),
        yTickLabels: ["0", "0.5", "1.0"],
        xLabel: "Normalized Time t / T",
        yLabel: "g(t)",
        zeroY: mapTY(0),
      });

      ctx.strokeStyle = pal.black;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      lineCodingResult.pulseShapes.forEach((pt, idx) => {
        const px = mapTX(pt.normVal);
        const py = mapTY(pt.rectTime);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();

      ctx.strokeStyle = pal.purple;
      ctx.lineWidth = 2.3;
      ctx.beginPath();
      lineCodingResult.pulseShapes.forEach((pt, idx) => {
        const px = mapTX(pt.normVal);
        const py = mapTY(pt.rcTime);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();

      ctx.font = "600 11px 'Space Grotesk', system-ui, sans-serif";
      ctx.fillStyle = pal.ink;
      ctx.textAlign = "left";
      ctx.fillText("Time Pulse g(t): Rect vs RC", leftL, 18);
      ctx.font = "600 10px 'JetBrains Mono', monospace";
      ctx.textAlign = "right";
      ctx.fillStyle = pal.purple;
      ctx.fillText(`— RC (α=${rolloffAlpha.toFixed(2)})`, leftR, 18);

      // Divider
      ctx.strokeStyle = pal.grid;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(midX, 10);
      ctx.lineTo(midX, h - 10);
      ctx.stroke();

      // Right Panel: Magnitude Spectra |G(f)|
      const rightW = rightR - rightL;
      const mapFX = (u: number) => rightL + ((u + 3) / 6) * rightW;
      const mapFY = (m: number) => baseY - (m / 1.15) * plotH;

      drawWhiteGridBox(ctx, pal, {
        x: rightL,
        y: padT,
        w: rightW,
        h: plotH,
        xTickPos: [-2, -1, 0, 1, 2].map(mapFX),
        xTickLabels: ["-2", "-1", "0", "+1", "+2"],
        yTickPos: [0, 0.5, 1.0].map(mapFY),
        yTickLabels: ["0", "0.5", "1.0"],
        xLabel: "Normalized Frequency f · T",
      });

      // RC bandlimit marker at +/-(1+alpha)/2
      const cutoffU = (1 + rolloffAlpha) / 2;
      ctx.save();
      ctx.strokeStyle = pal.blue;
      ctx.setLineDash([4, 3]);
      ctx.lineWidth = 1.2;
      for (const s of [-1, 1]) {
        const cx = mapFX(s * cutoffU);
        ctx.beginPath();
        ctx.moveTo(cx, padT);
        ctx.lineTo(cx, baseY);
        ctx.stroke();
      }
      ctx.restore();

      // Rect |sinc(fT)|
      ctx.strokeStyle = pal.black;
      ctx.lineWidth = 1.7;
      ctx.beginPath();
      lineCodingResult.pulseShapes.forEach((pt, idx) => {
        const px = mapFX(pt.normVal);
        const py = mapFY(pt.rectMagSpec);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();

      // RC spectrum
      ctx.strokeStyle = pal.blue;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      lineCodingResult.pulseShapes.forEach((pt, idx) => {
        const px = mapFX(pt.normVal);
        const py = mapFY(pt.rcMagSpec);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();

      ctx.font = "600 11px 'Space Grotesk', system-ui, sans-serif";
      ctx.fillStyle = pal.ink;
      ctx.textAlign = "left";
      ctx.fillText("Spectrum |G(f)| / T", rightL, 18);
      ctx.font = "600 10px 'JetBrains Mono', monospace";
      ctx.fillStyle = pal.blue;
      ctx.textAlign = "right";
      ctx.fillText(`B = (1+α)Rs = ${lineCodingResult.rcBandwidthMhz.toFixed(2)} MHz`, rightR, 18);
    },
    [lineCodingResult, rolloffAlpha],
  );

  // Canvas 7: Constellation AWGN Cloud (left) + Theoretical BER vs Eb/N0 Curves (right)
  useCanvasRedraw(
    constellationBerCanvasRef,
    (ctx, w, h, pal) => {
      const midX = Math.floor(w * 0.47);
      const padT = 34;
      const padB = 42;
      const leftL = 48;
      const leftR = midX - 24;
      const rightL = midX + 38;
      const rightR = w - 18;
      const plotH = h - padT - padB;
      const baseY = padT + plotH;

      // Left Panel: I/Q Constellation & AWGN Scatter
      const leftW = leftR - leftL;
      const sqSize = Math.min(leftW, plotH);
      const sqX = leftL + (leftW - sqSize) / 2;
      const sqY = padT + (plotH - sqSize) / 2;
      const bound = 1.6;
      const mapI = (iVal: number) => sqX + ((iVal + bound) / (2 * bound)) * sqSize;
      const mapQ = (qVal: number) => sqY + sqSize - ((qVal + bound) / (2 * bound)) * sqSize;

      drawWhiteGridBox(ctx, pal, {
        x: sqX,
        y: sqY,
        w: sqSize,
        h: sqSize,
        xTickPos: [-1, 0, 1].map(mapI),
        xTickLabels: ["-1", "0", "+1"],
        yTickPos: [-1, 0, 1].map(mapQ),
        yTickLabels: ["-1", "0", "+1"],
        xLabel: "In-phase (I)",
        yLabel: "Quadrature (Q)",
        zeroY: mapQ(0),
      });

      // Vertical Q=0 axis crosshair
      ctx.save();
      ctx.strokeStyle = pal.axis;
      ctx.setLineDash([4, 3]);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(mapI(0), sqY);
      ctx.lineTo(mapI(0), sqY + sqSize);
      ctx.stroke();

      // Unit energy circle for PSK / FSK constellations
      if (passbandScheme.includes("PSK") || passbandScheme.includes("FSK")) {
        ctx.strokeStyle = pal.axis;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.arc(mapI(0), mapQ(0), (1 / (2 * bound)) * sqSize, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();

      // Draw Noisy AWGN scatter dots (purple = correct, coral = error)
      passbandResult.scatter.forEach(sample => {
        if (Math.abs(sample.i) > bound || Math.abs(sample.q) > bound) return;
        const px = mapI(sample.i);
        const py = mapQ(sample.q);
        ctx.fillStyle = sample.isError ? pal.coral : pal.purpleFill;
        ctx.beginPath();
        ctx.arc(px, py, sample.isError ? 2.5 : 2.1, 0, Math.PI * 2);
        ctx.fill();
      });

      // Ideal Constellation Points + Bit Labels
      passbandResult.constellation.forEach(pt => {
        const px = mapI(pt.i);
        const py = mapQ(pt.q);
        ctx.fillStyle = pal.black;
        ctx.beginPath();
        ctx.arc(px, py, 3.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1;
        ctx.stroke();

        if (passbandResult.constellation.length <= 16) {
          ctx.font = "600 9px 'JetBrains Mono', monospace";
          ctx.fillStyle = pal.blue;
          ctx.textAlign = "center";
          ctx.fillText(pt.bits, px, py - 7);
        }
      });

      ctx.font = "600 11px 'Space Grotesk', system-ui, sans-serif";
      ctx.fillStyle = pal.ink;
      ctx.textAlign = "left";
      ctx.fillText(`${passbandScheme} I/Q Scatter (N = 360)`, leftL, 19);
      ctx.font = "600 10px 'JetBrains Mono', monospace";
      ctx.textAlign = "right";
      ctx.fillStyle = passbandResult.empiricalBer > 0 ? pal.coral : pal.blue;
      ctx.fillText(
        `SER̂ ${(passbandResult.empiricalSer * 100).toFixed(2)}%`,
        leftR,
        19,
      );

      // Divider
      ctx.strokeStyle = pal.grid;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(midX, 10);
      ctx.lineTo(midX, h - 10);
      ctx.stroke();

      // Right Panel: Analytical BER Curves vs Eb/N0 (log10 scale 1e-6 .. 1)
      const rightW = rightR - rightL;
      const mapDbX = (db: number) => rightL + (db / 20) * rightW;
      const mapLogY = (ber: number) => {
        const clamped = Math.max(1e-6, Math.min(1, ber));
        const exp = Math.log10(clamped); // -6 .. 0
        return baseY - ((exp + 6) / 6) * plotH;
      };

      drawWhiteGridBox(ctx, pal, {
        x: rightL,
        y: padT,
        w: rightW,
        h: plotH,
        xTickPos: [0, 5, 10, 15, 20].map(mapDbX),
        xTickLabels: ["0", "5", "10", "15", "20"],
        yTickPos: [1e-6, 1e-4, 1e-2, 1e0].map(mapLogY),
        yTickLabels: ["10⁻⁶", "10⁻⁴", "10⁻²", "10⁰"],
        xLabel: "Eb / N₀ (dB)",
      });

      const plotBerLine = (
        getter: (p: (typeof passbandResult.berCurves)[number]) => number,
        color: string,
        lineWidth: number,
        dashed = false,
      ) => {
        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = lineWidth;
        if (dashed) ctx.setLineDash([4, 3]);
        ctx.beginPath();
        let started = false;
        passbandResult.berCurves.forEach(pt => {
          const val = getter(pt);
          const px = mapDbX(pt.ebN0Db);
          const py = mapLogY(val);
          if (!started) {
            ctx.moveTo(px, py);
            started = true;
          } else {
            ctx.lineTo(px, py);
          }
        });
        ctx.stroke();
        ctx.restore();
      };

      plotBerLine(p => p.bpsk, pal.black, 1.5, true);
      plotBerLine(p => p.qam16, pal.coral, 1.6, true);
      plotBerLine(p => p.qam64, pal.muted, 1.4, true);
      plotBerLine(p => p.selected, pal.purple, 2.6, false);

      // Operating point crosshair
      const opX = mapDbX(ebN0Db);
      const opY = mapLogY(passbandResult.activeMetrics.theoreticalBer);
      ctx.save();
      ctx.strokeStyle = pal.blue;
      ctx.setLineDash([3, 3]);
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(opX, baseY);
      ctx.lineTo(opX, opY);
      ctx.lineTo(rightL, opY);
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = pal.blue;
      ctx.beginPath();
      ctx.arc(opX, opY, 4.8, 0, Math.PI * 2);
      ctx.fill();

      // Compact inline legend in bottom-left empty log space
      ctx.font = "600 9.5px 'JetBrains Mono', monospace";
      ctx.textAlign = "left";
      ctx.fillStyle = pal.purple;
      ctx.fillText(`— ${passbandScheme}`, rightL + 8, baseY - 36);
      ctx.fillStyle = pal.black;
      ctx.fillText("-- BPSK/QPSK", rightL + 8, baseY - 23);
      ctx.fillStyle = pal.coral;
      ctx.fillText("-- 16-QAM", rightL + 8, baseY - 10);

      ctx.font = "600 11px 'Space Grotesk', system-ui, sans-serif";
      ctx.fillStyle = pal.ink;
      ctx.textAlign = "left";
      ctx.fillText("Bit Error Rate vs Eb / N₀", rightL, 18);
      ctx.font = "600 10px 'JetBrains Mono', monospace";
      ctx.textAlign = "right";
      ctx.fillStyle = pal.blue;
      ctx.fillText(`BER = ${passbandResult.activeMetrics.theoreticalBer.toExponential(2)}`, rightR, 18);
    },
    [passbandResult, passbandScheme, ebN0Db],
  );

  // Canvas 8: Binary Passband Waveforms (OOK/BASK, BPSK, BFSK) + Passband/FSK Spectral View
  useCanvasRedraw(
    binaryPassbandCanvasRef,
    (ctx, w, h, pal) => {
      const midX = Math.floor(w * 0.62);
      const padT = 32;
      const padB = 38;
      const leftL = 62;
      const leftR = midX - 20;
      const rightL = midX + 34;
      const rightR = w - 16;
      const plotH = h - padT - padB;
      const nBits = passbandBits.length;

      // Left Panel: 3 stacked rows (OOK / BASK, BPSK, BFSK)
      const leftW = leftR - leftL;
      const mapBT = (tBit: number) => leftL + (tBit / nBits) * leftW;

      ctx.save();
      ctx.strokeStyle = pal.grid;
      ctx.lineWidth = 1;
      for (let i = 0; i <= nBits; i++) {
        const gx = Math.round(mapBT(i)) + 0.5;
        ctx.beginPath();
        ctx.moveTo(gx, padT);
        ctx.lineTo(gx, padT + plotH);
        ctx.stroke();
        if (i < nBits) {
          ctx.font = "700 10.5px 'JetBrains Mono', monospace";
          ctx.fillStyle = pal.purple;
          ctx.textAlign = "center";
          ctx.fillText(String(passbandBits[i]), mapBT(i + 0.5), 18);
        }
      }

      const waveRows = [
        { label: "OOK / BASK", color: pal.black, key: "ook" as const },
        { label: "BPSK (180°)", color: pal.purple, key: "bpsk" as const },
        { label: "BFSK (f₀,f₁)", color: pal.blue, key: "bfsk" as const },
      ];
      const rowH = plotH / 3;
      waveRows.forEach((wr, idx) => {
        const y0 = padT + idx * rowH + 4;
        const rh = rowH - 8;
        const midY = y0 + rh / 2;
        const amp = rh * 0.4;

        ctx.strokeStyle = pal.axis;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(leftL, midY);
        ctx.lineTo(leftR, midY);
        ctx.stroke();

        ctx.font = "600 10px 'Space Grotesk', system-ui, sans-serif";
        ctx.fillStyle = wr.color;
        ctx.textAlign = "right";
        ctx.fillText(wr.label, leftL - 6, midY + 3);

        ctx.strokeStyle = wr.color;
        ctx.lineWidth = 1.65;
        ctx.beginPath();
        passbandResult.binaryWave.forEach((pt, pIdx) => {
          const px = mapBT(pt.tBit);
          const py = midY - pt[wr.key] * amp;
          if (pIdx === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.stroke();
      });

      ctx.font = "600 11px 'Space Grotesk', system-ui, sans-serif";
      ctx.fillStyle = pal.ink;
      ctx.textAlign = "left";
      ctx.fillText("Passband Waveforms (s(t))", leftL, 18);

      ctx.font = "500 10px 'JetBrains Mono', monospace";
      ctx.fillStyle = pal.muted;
      ctx.textAlign = "center";
      for (let i = 0; i <= nBits; i++) {
        ctx.fillText(String(i), mapBT(i), padT + plotH + 14);
      }
      ctx.font = "600 11px 'Space Grotesk', system-ui, sans-serif";
      ctx.fillText("Symbol Interval k", leftL + leftW / 2, padT + plotH + 29);

      // Divider
      ctx.strokeStyle = pal.grid;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(midX, 10);
      ctx.lineTo(midX, h - 10);
      ctx.stroke();

      // Right Panel: Passband Upconversion Spectrum / M-FSK Tone Lobes around +fc
      const rightW = rightR - rightL;
      const baseY = padT + plotH;
      const isFsk = passbandScheme === "4-FSK" || passbandScheme === "8-FSK";
      const offsets = passbandResult.fskToneOffsets;
      const maxSpan = isFsk ? offsets.length + 1.5 : 2.5;
      const mapSpecX = (u: number) => rightL + ((u + maxSpan) / (2 * maxSpan)) * rightW;

      drawWhiteGridBox(ctx, pal, {
        x: rightL,
        y: padT,
        w: rightW,
        h: plotH,
        xTickPos: [rightL + rightW * 0.25, rightL + rightW * 0.5, rightL + rightW * 0.75],
        xTickLabels: ["fc − Δ", "fc", "fc + Δ"],
        yTickPos: [baseY, padT + plotH * 0.2],
        yTickLabels: ["0", "|S|"],
        xLabel: "Passband Frequency (around +fc)",
      });

      if (isFsk) {
        // Draw M discrete tone sinc/RC spectral lobes
        offsets.forEach((off, idx) => {
          const lobeColor = idx % 2 === 0 ? pal.purple : pal.blue;
          ctx.strokeStyle = lobeColor;
          ctx.fillStyle = idx % 2 === 0 ? pal.purpleFill : pal.blueFill;
          ctx.lineWidth = 1.9;
          ctx.beginPath();
          ctx.moveTo(rightL, baseY);
          for (let i = 0; i <= 140; i++) {
            const u = -maxSpan + (i / 140) * (2 * maxSpan);
            const lobe = Math.max(0, Math.cos(Math.PI * Math.min(1, Math.abs(u - off) * 0.9)));
            const px = mapSpecX(u);
            const py = baseY - Math.pow(lobe, 1.5) * plotH * 0.75;
            ctx.lineTo(px, py);
          }
          ctx.lineTo(rightR, baseY);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        });
      } else {
        // Single RC-shaped passband envelope centered at fc
        ctx.fillStyle = pal.purpleFill;
        ctx.strokeStyle = pal.purple;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(rightL, baseY);
        for (let i = 0; i <= 160; i++) {
          const u = -maxSpan + (i / 160) * (2 * maxSpan);
          const normF = Math.abs(u) / (1 + Math.max(0.05, rolloffAlpha));
          const mag = normF <= 0.5 ? 1 : normF >= 1.1 ? 0 : 0.5 * (1 + Math.cos(Math.PI * ((normF - 0.5) / 0.6)));
          ctx.lineTo(mapSpecX(u), baseY - mag * plotH * 0.76);
        }
        ctx.lineTo(rightR, baseY);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      ctx.font = "600 11px 'Space Grotesk', system-ui, sans-serif";
      ctx.fillStyle = pal.ink;
      ctx.textAlign = "left";
      ctx.fillText(isFsk ? `${passbandScheme} Tone Comb` : "Upconverted RF Envelope", rightL, 18);
      ctx.font = "600 10px 'JetBrains Mono', monospace";
      ctx.fillStyle = pal.blue;
      ctx.textAlign = "right";
      ctx.fillText(`B = ${passbandResult.activeMetrics.bandwidthMhz.toFixed(2)} MHz`, rightR, 18);
      ctx.restore();
    },
    [passbandResult, passbandBits, passbandScheme, rolloffAlpha],
  );

  // Interactive handlers
  const toggleBitInList = (
    setter: React.Dispatch<React.SetStateAction<number[]>>,
    idx: number,
  ) => {
    setter(prev => prev.map((b, i) => (i === idx ? (b ? 0 : 1) : b)));
  };

  const activeSqnrDb =
    compandingEnabled && quantMode === "bipolar-sine"
      ? quantizationResult.empiricalSqnrCompandedDb
      : quantizationResult.theoreticalSqnrDb;
  const amiCode = lineCodingResult.codes.find(c => c.id === "ami");
  const manchesterCode = lineCodingResult.codes.find(c => c.id === "manchester");
  const lineBitStr = lineBits.join("");

  return (
    <div className="space-y-5 max-w-7xl mx-auto">
      <OpenEEUnderlineTabs
        tabs={[
          { id: "sampling-pulse", label: "Sampling & PAM / PWM / PPM" },
          { id: "quantization-pcm", label: "Quantization, Companding & PCM" },
          { id: "line-coding", label: "Line Coding & Pulse Shaping" },
          { id: "passband-constellation", label: "Passband & Constellations" },
        ]}
        activeTab={activeTab}
        onChange={setActiveTab}
        ariaLabel="Chapter 5 Digital Conversion and Modulation Views"
      />

      {/* Main Split Workspace (matches Chapter 4 layout; controls mirrored cleanly into card Parameters tags) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Controls Column */}
        <div className="lg:col-span-4 space-y-4">
          {activeTab === "sampling-pulse" && (
            <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-4 shadow-[var(--shadow-sm)] space-y-4">
              <h3 className="text-sm font-semibold text-[var(--ink)] flex items-center gap-2 pb-2 border-b border-[var(--border)]">
                <Sliders className="w-4 h-4 text-[var(--action)]" />
                Sampling &amp; Pulse Parameters
              </h3>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-[var(--muted)]">Input Tone f₀ (kHz):</span>
                  <span className="font-mono font-semibold text-[var(--ink)] tabular-nums">
                    {signalFreqKhz.toFixed(2)} kHz
                  </span>
                </div>
                <input
                  type="range"
                  data-ai="input frequency" data-unit="kHz"
                  min="0.5"
                  max="6.0"
                  step="0.25"
                  value={signalFreqKhz}
                  aria-label="Input Sinusoid Frequency f0 (kHz)"
                  onChange={e => {
                    const next = parseFloat(e.target.value);
                    setSignalFreqKhz(next);
                    if (bandwidthWKhz < next) setBandwidthWKhz(next);
                  }}
                  className="studio-slider w-full cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-[var(--muted)]">Signal Bandwidth W (kHz):</span>
                  <span className="font-mono font-semibold text-[var(--ink)] tabular-nums">
                    {Math.max(signalFreqKhz, bandwidthWKhz).toFixed(2)} kHz
                  </span>
                </div>
                <input
                  type="range"
                  data-ai="signal bandwidth" data-unit="kHz"
                  min="0.5"
                  max="6.0"
                  step="0.25"
                  value={Math.max(signalFreqKhz, bandwidthWKhz)}
                  aria-label="Lowpass Signal Bandwidth W (kHz)"
                  onChange={e => setBandwidthWKhz(parseFloat(e.target.value))}
                  className="studio-slider w-full cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-[var(--muted)]">Sampling Rate fₛ (kHz):</span>
                  <span className="font-mono font-semibold text-[var(--action)] tabular-nums">
                    {samplingRateKhz.toFixed(2)} kHz
                  </span>
                </div>
                <input
                  type="range"
                  data-ai="sampling frequency" data-unit="kHz"
                  min="2.0"
                  max="16.0"
                  step="0.25"
                  value={samplingRateKhz}
                  aria-label="Sampling Frequency fs (kHz)"
                  onChange={e => setSamplingRateKhz(parseFloat(e.target.value))}
                  className="studio-slider w-full cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-[var(--muted)]">Sample Hold Duty Cycle:</span>
                  <span className="font-mono font-semibold text-[var(--ink)] tabular-nums">
                    {Math.round(pulseDutyCycle * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  data-ai="duty cycle"
                  min="0.2"
                  max="0.6"
                  step="0.05"
                  value={pulseDutyCycle}
                  aria-label="Pulse Duty Cycle"
                  onChange={e => setPulseDutyCycle(parseFloat(e.target.value))}
                  className="studio-slider w-full cursor-pointer"
                />
              </div>
            </div>
          )}

          {activeTab === "quantization-pcm" && (
            <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-4 shadow-[var(--shadow-sm)] space-y-4">
              <h3 className="text-sm font-semibold text-[var(--ink)] flex items-center gap-2 pb-2 border-b border-[var(--border)]">
                <Sliders className="w-4 h-4 text-[var(--action)]" />
                Quantizer &amp; PCM Controls
              </h3>

              <div>
                <span className="text-xs text-[var(--muted)] block mb-1.5">Input Range Mode</span>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setQuantMode("worked-8v");
                      setBitsPerSample(3);
                      setProbeInputV(3.2);
                    }}
                    className={`py-1.5 text-xs font-semibold rounded-lg border cursor-pointer ${
                      quantMode === "worked-8v"
                        ? "bg-[var(--action)] text-[var(--on-action)] border-[var(--action)]"
                        : "bg-[var(--raised)] border-[var(--border)] text-[var(--muted)]"
                    }`}
                  >
                    0–8 V (Slide 24)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setQuantMode("bipolar-sine");
                      setBitsPerSample(4);
                      setProbeInputV(0.35);
                    }}
                    className={`py-1.5 text-xs font-semibold rounded-lg border cursor-pointer ${
                      quantMode === "bipolar-sine"
                        ? "bg-[var(--action)] text-[var(--on-action)] border-[var(--action)]"
                        : "bg-[var(--raised)] border-[var(--border)] text-[var(--muted)]"
                    }`}
                  >
                    [−A, +A] Sinusoid
                  </button>
                </div>
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-[var(--muted)]">
                    Bits per Sample n<sub>q</sub>:
                  </span>
                  <span className="font-mono font-semibold text-[var(--action)] tabular-nums">
                    {bitsPerSample} bits (L = {Math.pow(2, bitsPerSample)})
                  </span>
                </div>
                <input
                  type="range"
                  data-ai="bits per sample"
                  min="2"
                  max="8"
                  step="1"
                  value={bitsPerSample}
                  aria-label="Quantizer Bits Per Sample nq"
                  onChange={e => setBitsPerSample(parseInt(e.target.value, 10))}
                  className="studio-slider w-full cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-[var(--muted)]">Probe Sample x (V):</span>
                  <span className="font-mono font-semibold text-[#0092ED] tabular-nums">
                    {Math.max(quantizationResult.minV, Math.min(quantizationResult.maxV, probeInputV)).toFixed(2)} V
                  </span>
                </div>
                <input
                  type="range"
                  data-ai="probe voltage" data-unit="V"
                  min={quantizationResult.minV}
                  max={quantizationResult.maxV - 0.05}
                  step="0.05"
                  value={Math.max(quantizationResult.minV, Math.min(quantizationResult.maxV - 0.05, probeInputV))}
                  aria-label="Quantizer Probe Voltage"
                  onChange={e => setProbeInputV(parseFloat(e.target.value))}
                  className="studio-slider w-full cursor-pointer"
                />
              </div>

              {quantMode === "bipolar-sine" && (
                <>
                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-[var(--muted)]">Signal Level Ratio:</span>
                      <span className="font-mono font-semibold text-[var(--ink)] tabular-nums">
                        {Math.round(inputAmplitudeRatio * 100)}% full scale
                      </span>
                    </div>
                    <input
                      type="range"
                      data-ai="amplitude ratio"
                      min="0.1"
                      max="1.0"
                      step="0.05"
                      value={inputAmplitudeRatio}
                      aria-label="Input Signal Amplitude Ratio"
                      onChange={e => setInputAmplitudeRatio(parseFloat(e.target.value))}
                      className="studio-slider w-full cursor-pointer"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-[var(--muted)]">Companding (μ-law):</span>
                      <span className="font-mono font-semibold text-[var(--ink)] tabular-nums">
                        {compandingEnabled ? `μ = ${muParam}` : "Uniform"}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 mb-2">
                      <button
                        type="button"
                        onClick={() => setCompandingEnabled(false)}
                        className={`py-1.5 text-xs font-semibold rounded-lg border cursor-pointer ${
                          !compandingEnabled
                            ? "bg-[var(--action)] text-[var(--on-action)] border-[var(--action)]"
                            : "bg-[var(--raised)] border-[var(--border)] text-[var(--muted)]"
                        }`}
                      >
                        Uniform
                      </button>
                      <button
                        type="button"
                        onClick={() => setCompandingEnabled(true)}
                        className={`py-1.5 text-xs font-semibold rounded-lg border cursor-pointer ${
                          compandingEnabled
                            ? "bg-[var(--action)] text-[var(--on-action)] border-[var(--action)]"
                            : "bg-[var(--raised)] border-[var(--border)] text-[var(--muted)]"
                        }`}
                      >
                        μ-Law Companded
                      </button>
                    </div>
                    {compandingEnabled && (
                      <input
                        type="range"
                        data-ai="compression parameter"
                        min="15"
                        max="255"
                        step="15"
                        value={muParam}
                        aria-label="Mu-Law Compression Parameter"
                        onChange={e => setMuParam(parseInt(e.target.value, 10))}
                        className="studio-slider w-full cursor-pointer"
                      />
                    )}
                  </div>
                </>
              )}

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-[var(--muted)]">PCM Sampling Rate fₛ:</span>
                  <span className="font-mono font-semibold text-[var(--ink)] tabular-nums">
                    {pcmSamplingKhz.toFixed(1)} kHz
                  </span>
                </div>
                <input
                  type="range"
                  data-ai="sampling frequency" data-unit="kHz"
                  min="2"
                  max="48"
                  step="1"
                  value={pcmSamplingKhz}
                  aria-label="PCM Sampling Rate fs (kHz)"
                  onChange={e => setPcmSamplingKhz(parseFloat(e.target.value))}
                  className="studio-slider w-full cursor-pointer"
                />
              </div>
            </div>
          )}

          {activeTab === "line-coding" && (
            <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-4 shadow-[var(--shadow-sm)] space-y-4">
              <h3 className="text-sm font-semibold text-[var(--ink)] flex items-center gap-2 pb-2 border-b border-[var(--border)]">
                <Sliders className="w-4 h-4 text-[var(--action)]" />
                Line Coding &amp; Pulse Shaping
              </h3>

              <div>
                <span className="text-xs text-[var(--muted)] block mb-1.5">
                  Toggle 8-Bit Input Sequence (b₁–b₈)
                </span>
                <div className="grid grid-cols-8 gap-1">
                  {lineBits.map((bit, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => toggleBitInList(setLineBits, idx)}
                      className={`py-1.5 rounded-lg font-mono text-xs font-bold border cursor-pointer ${
                        bit === 1
                          ? "bg-[var(--action)] text-[var(--on-action)] border-[var(--action)]"
                          : "bg-[var(--raised)] border-[var(--border)] text-[var(--ink)]"
                      }`}
                    >
                      b{idx + 1}:{bit}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="text-xs text-[var(--muted)] block mb-1.5">
                  Bipolar AMI Error Test (Slide 37)
                </span>
                <button
                  type="button"
                  onClick={() => setInjectAmiViolation(v => !v)}
                  className={`w-full py-1.5 text-xs font-semibold rounded-lg border cursor-pointer ${
                    injectAmiViolation
                      ? "bg-[#F45058] text-white border-[#F45058]"
                      : "bg-[var(--raised)] border-[var(--border)] text-[var(--ink)]"
                  }`}
                >
                  {injectAmiViolation ? "Violation Injected (Active)" : "Inject AMI Bipolar Violation"}
                </button>
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-[var(--muted)]">Raised-Cosine Roll-Off α:</span>
                  <span className="font-mono font-semibold text-[var(--action)] tabular-nums">
                    {rolloffAlpha.toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  data-ai="roll off"
                  min="0.05"
                  max="1.0"
                  step="0.05"
                  value={rolloffAlpha}
                  aria-label="Raised-Cosine Roll-off alpha"
                  onChange={e => setRolloffAlpha(parseFloat(e.target.value))}
                  className="studio-slider w-full cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-[var(--muted)]">Symbol Rate Rₛ (Mbaud):</span>
                  <span className="font-mono font-semibold text-[var(--ink)] tabular-nums">
                    {symbolRateMbaud.toFixed(1)} Mbaud
                  </span>
                </div>
                <input
                  type="range"
                  data-ai="symbol rate" data-unit="Mbaud"
                  min="0.5"
                  max="5.0"
                  step="0.25"
                  value={symbolRateMbaud}
                  aria-label="Symbol Rate Rs (Mbaud)"
                  onChange={e => setSymbolRateMbaud(parseFloat(e.target.value))}
                  className="studio-slider w-full cursor-pointer"
                />
              </div>
            </div>
          )}

          {activeTab === "passband-constellation" && (
            <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-4 shadow-[var(--shadow-sm)] space-y-4">
              <h3 className="text-sm font-semibold text-[var(--ink)] flex items-center gap-2 pb-2 border-b border-[var(--border)]">
                <Sliders className="w-4 h-4 text-[var(--action)]" />
                Passband &amp; AWGN Parameters
              </h3>

              <div>
                <span className="text-xs text-[var(--muted)] block mb-1.5">
                  Modulation Scheme
                </span>
                <select
                  value={passbandScheme}
                  aria-label="Digital Passband Modulation Scheme"
                  onChange={e => setPassbandScheme(e.target.value as PassbandSchemeId)}
                  className="w-full px-3 py-2 text-xs font-semibold rounded-lg border border-[var(--border)] bg-[var(--raised)] text-[var(--ink)]"
                >
                  {PASSBAND_SCHEMES.map(sc => (
                    <option key={sc} value={sc}>
                      {sc}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-[var(--muted)]">
                    AWGN E<sub>b</sub> / N₀ (dB):
                  </span>
                  <span className="font-mono font-semibold text-[var(--action)] tabular-nums">
                    {ebN0Db.toFixed(1)} dB
                  </span>
                </div>
                <input
                  type="range"
                  data-ai="bit energy ratio" data-unit="dB"
                  min="0"
                  max="20"
                  step="0.5"
                  value={ebN0Db}
                  aria-label="Bit Energy to Noise Density Eb/N0 (dB)"
                  onChange={e => setEbN0Db(parseFloat(e.target.value))}
                  className="studio-slider w-full cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-[var(--muted)]">Symbol Rate Rₛ (Mbaud):</span>
                  <span className="font-mono font-semibold text-[var(--ink)] tabular-nums">
                    {symbolRateMbaud.toFixed(1)} Mbaud
                  </span>
                </div>
                <input
                  type="range"
                  data-ai="symbol rate" data-unit="Mbaud"
                  min="0.5"
                  max="5.0"
                  step="0.25"
                  value={symbolRateMbaud}
                  aria-label="Passband Symbol Rate Rs (Mbaud)"
                  onChange={e => setSymbolRateMbaud(parseFloat(e.target.value))}
                  className="studio-slider w-full cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-[var(--muted)]">Pulse Roll-Off α:</span>
                  <span className="font-mono font-semibold text-[var(--ink)] tabular-nums">
                    {rolloffAlpha.toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  data-ai="roll off"
                  min="0.0"
                  max="1.0"
                  step="0.05"
                  value={rolloffAlpha}
                  aria-label="Passband Raised-Cosine Roll-off alpha"
                  onChange={e => setRolloffAlpha(parseFloat(e.target.value))}
                  className="studio-slider w-full cursor-pointer"
                />
              </div>

              {(passbandScheme === "4-FSK" || passbandScheme === "8-FSK") && (
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-[var(--muted)]">M-FSK Tone Spacing (2Δf/Rₛ):</span>
                    <span className="font-mono font-semibold text-[#0092ED] tabular-nums">
                      {fskToneRatio.toFixed(2)}×
                    </span>
                  </div>
                  <input
                    type="range"
                    data-ai="tone spacing"
                    min="0.5"
                    max="2.5"
                    step="0.25"
                    value={fskToneRatio}
                    aria-label="M-FSK Tone Spacing Multiplier"
                    onChange={e => setFskToneRatio(parseFloat(e.target.value))}
                    className="studio-slider w-full cursor-pointer"
                  />
                </div>
              )}

              <div>
                <span className="text-xs text-[var(--muted)] block mb-1.5">
                  Carrier Waveform Bits (b₁–b₈)
                </span>
                <div className="grid grid-cols-8 gap-1">
                  {passbandBits.map((bit, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => toggleBitInList(setPassbandBits, idx)}
                      className={`py-1 rounded-md font-mono text-xs font-bold border cursor-pointer ${
                        bit === 1
                          ? "bg-[var(--action)] text-[var(--on-action)] border-[var(--action)]"
                          : "bg-[var(--raised)] border-[var(--border)] text-[var(--ink)]"
                      }`}
                    >
                      b{idx + 1}:{bit}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Visualizers Column */}
        <div className="lg:col-span-8 space-y-5">
          {/* Adaptive Top Control & Telemetry Strip (mirrors Chapter 4 white tactile header strip) */}
          <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl px-4 py-3 shadow-[var(--shadow-sm)] flex flex-wrap items-center justify-between gap-3">
            {activeTab === "sampling-pulse" && (
              <>
                <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                  <span className="text-xs font-semibold text-[var(--muted)] mr-1 whitespace-nowrap">
                    Lecture Presets:
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setSignalFreqKhz(3.0);
                      setBandwidthWKhz(3.0);
                      setSamplingRateKhz(8.0);
                    }}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold border cursor-pointer whitespace-nowrap ${
                      signalFreqKhz === 3.0 && samplingRateKhz === 8.0
                        ? "bg-[var(--action)] text-[var(--on-action)] border-[var(--action)]"
                        : "bg-[var(--raised)] border-[var(--border)] text-[var(--ink)] hover:border-[#0092ED]"
                    }`}
                  >
                    No Alias (3 @ 8k)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSignalFreqKhz(3.0);
                      setBandwidthWKhz(3.0);
                      setSamplingRateKhz(5.0);
                    }}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold border cursor-pointer whitespace-nowrap ${
                      signalFreqKhz === 3.0 && samplingRateKhz === 5.0
                        ? "bg-[var(--action)] text-[var(--on-action)] border-[var(--action)]"
                        : "bg-[var(--raised)] border-[var(--border)] text-[var(--ink)] hover:border-[#F45058]"
                    }`}
                  >
                    Alias 2 kHz (3 @ 5k)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSignalFreqKhz(2.5);
                      setBandwidthWKhz(3.0);
                      setSamplingRateKhz(6.0);
                    }}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold border cursor-pointer whitespace-nowrap ${
                      samplingResult.regime === "nyquist"
                        ? "bg-[var(--action)] text-[var(--on-action)] border-[var(--action)]"
                        : "bg-[var(--raised)] border-[var(--border)] text-[#0092ED] hover:border-[#0092ED]"
                    }`}
                  >
                    Nyquist (fₛ = 2W)
                  </button>
                </div>
                <div className="inline-flex flex-wrap items-center gap-x-2.5 gap-y-1 px-3.5 py-1.5 rounded-2xl bg-[#141417] border border-white/10 shadow-xs text-xs font-mono tabular-nums text-white/70">
                  <span
                    className={`font-semibold whitespace-nowrap ${
                      samplingResult.regime === "undersampling"
                        ? "text-[#F45058]"
                        : "text-[#0092ED]"
                    }`}
                  >
                    {samplingResult.regime === "undersampling"
                      ? "▲ Undersampled"
                      : samplingResult.regime === "nyquist"
                        ? "● Nyquist Limit"
                        : "● Oversampled"}
                  </span>
                  <span aria-hidden="true" className="text-white/35">·</span>
                  <span>
                    fₛ = <strong className="text-white">{samplingRateKhz.toFixed(1)} kHz</strong>
                  </span>
                  <span aria-hidden="true" className="text-white/35">·</span>
                  <span>
                    2W = <strong className="text-[#0092ED]">{samplingResult.nyquistRateKhz.toFixed(1)} kHz</strong>
                  </span>
                  <span aria-hidden="true" className="text-white/35">·</span>
                  <span>
                    f<sub>alias</sub> ={" "}
                    <strong
                      className={
                        samplingResult.isAliased
                          ? "text-[#F45058]"
                          : "text-[#a78bfa]"
                      }
                    >
                      {samplingResult.aliasFreqKhz.toFixed(2)} kHz
                    </strong>
                  </span>
                </div>
              </>
            )}

            {activeTab === "quantization-pcm" && (
              <>
                <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                  <span className="text-xs font-semibold text-[var(--muted)] mr-1 whitespace-nowrap">
                    Lecture Presets:
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setQuantMode("worked-8v");
                      setBitsPerSample(3);
                      setProbeInputV(3.2);
                      setCompandingEnabled(false);
                    }}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold border cursor-pointer whitespace-nowrap ${
                      quantMode === "worked-8v" && bitsPerSample === 3
                        ? "bg-[var(--action)] text-[var(--on-action)] border-[var(--action)]"
                        : "bg-[var(--raised)] border-[var(--border)] text-[var(--ink)] hover:border-[#0092ED]"
                    }`}
                  >
                    0–8 V 3-Bit
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setQuantMode("bipolar-sine");
                      setBitsPerSample(8);
                      setInputAmplitudeRatio(1.0);
                      setCompandingEnabled(false);
                      setPcmSamplingKhz(8.0);
                    }}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold border cursor-pointer whitespace-nowrap ${
                      quantMode === "bipolar-sine" &&
                      bitsPerSample === 8 &&
                      !compandingEnabled &&
                      pcmSamplingKhz === 8.0
                        ? "bg-[var(--action)] text-[var(--on-action)] border-[var(--action)]"
                        : "bg-[var(--raised)] border-[var(--border)] text-[var(--ink)] hover:border-[#6d28d9]"
                    }`}
                  >
                    Speech 8-Bit (64k)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setQuantMode("bipolar-sine");
                      setBitsPerSample(4);
                      setInputAmplitudeRatio(0.2);
                      setCompandingEnabled(true);
                      setMuParam(255);
                    }}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold border cursor-pointer whitespace-nowrap ${
                      quantMode === "bipolar-sine" && compandingEnabled
                        ? "bg-[var(--action)] text-[var(--on-action)] border-[var(--action)]"
                        : "bg-[var(--raised)] border-[var(--border)] text-[#0092ED] hover:border-[#0092ED]"
                    }`}
                  >
                    Weak μ-Law
                  </button>
                </div>
                <div className="inline-flex flex-wrap items-center gap-x-2.5 gap-y-1 px-3.5 py-1.5 rounded-2xl bg-[#141417] border border-white/10 shadow-xs text-xs font-mono tabular-nums text-white/70">
                  <span className="font-semibold text-[#0092ED] whitespace-nowrap">
                    {compandingEnabled && quantMode === "bipolar-sine"
                      ? `● μ-Law (μ=${muParam})`
                      : "● Uniform PCM"}
                  </span>
                  <span aria-hidden="true" className="text-white/35">·</span>
                  <span>
                    L = <strong className="text-white">{quantizationResult.levels}</strong> (Δ={quantizationResult.stepSizeV.toFixed(2)}V)
                  </span>
                  <span aria-hidden="true" className="text-white/35">·</span>
                  <span>
                    SQNR = <strong className="text-[#0092ED]">{activeSqnrDb.toFixed(2)} dB</strong>
                  </span>
                  <span aria-hidden="true" className="text-white/35">·</span>
                  <span>
                    R<sub>PCM</sub> ={" "}
                    <strong className="text-[#a78bfa]">
                      {quantizationResult.pcmBitRateKbps.toFixed(1)} kbit/s
                    </strong>
                  </span>
                </div>
              </>
            )}

            {activeTab === "line-coding" && (
              <>
                <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                  <span className="text-xs font-semibold text-[var(--muted)] mr-1 whitespace-nowrap">
                    Bit Patterns:
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setLineBits([0, 1, 1, 0, 1, 0, 0, 1]);
                      setInjectAmiViolation(false);
                    }}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold border cursor-pointer whitespace-nowrap ${
                      lineBitStr === "01101001" && !injectAmiViolation
                        ? "bg-[var(--action)] text-[var(--on-action)] border-[var(--action)]"
                        : "bg-[var(--raised)] border-[var(--border)] text-[var(--ink)] hover:border-[#0092ED]"
                    }`}
                  >
                    01101001 (S38)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setLineBits([1, 0, 1, 1, 0, 0, 1, 0]);
                      setInjectAmiViolation(false);
                    }}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold border cursor-pointer whitespace-nowrap ${
                      lineBitStr === "10110010" && !injectAmiViolation
                        ? "bg-[var(--action)] text-[var(--on-action)] border-[var(--action)]"
                        : "bg-[var(--raised)] border-[var(--border)] text-[var(--ink)] hover:border-[#6d28d9]"
                    }`}
                  >
                    AMI 10110010
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setLineBits([1, 0, 0, 0, 0, 0, 0, 1]);
                      setInjectAmiViolation(false);
                    }}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold border cursor-pointer whitespace-nowrap ${
                      lineBitStr === "10000001"
                        ? "bg-[var(--action)] text-[var(--on-action)] border-[var(--action)]"
                        : "bg-[var(--raised)] border-[var(--border)] text-[var(--ink)] hover:border-[#F45058]"
                    }`}
                  >
                    Zero Run (10000001)
                  </button>
                  <button
                    type="button"
                    onClick={() => setInjectAmiViolation(v => !v)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold border cursor-pointer whitespace-nowrap ${
                      injectAmiViolation
                        ? "bg-[#F45058] text-white border-[#F45058]"
                        : "bg-[var(--raised)] border-[var(--border)] text-[#0092ED] hover:border-[#0092ED]"
                    }`}
                  >
                    {injectAmiViolation ? "Violation On" : "AMI Violation"}
                  </button>
                </div>
                <div className="inline-flex flex-wrap items-center gap-x-2.5 gap-y-1 px-3.5 py-1.5 rounded-2xl bg-[#141417] border border-white/10 shadow-xs text-xs font-mono tabular-nums text-white/70">
                  <span
                    className={`font-semibold whitespace-nowrap ${
                      injectAmiViolation ? "text-[#F45058]" : "text-[#0092ED]"
                    }`}
                  >
                    {injectAmiViolation ? "▲ AMI Violation" : "● Strict AMI"}
                  </span>
                  <span aria-hidden="true" className="text-white/35">·</span>
                  <span>
                    AMI DC = <strong className="text-white">{(amiCode?.dcAverage ?? 0).toFixed(3)} A</strong>
                  </span>
                  <span aria-hidden="true" className="text-white/35">·</span>
                  <span>
                    Edges = <strong className="text-[#0092ED]">{manchesterCode?.transitions ?? 0}</strong>
                  </span>
                  <span aria-hidden="true" className="text-white/35">·</span>
                  <span>
                    B = <strong className="text-[#a78bfa]">{lineCodingResult.rcBandwidthMhz.toFixed(2)} MHz</strong>
                  </span>
                </div>
              </>
            )}

            {activeTab === "passband-constellation" && (
              <>
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <span className="text-xs font-semibold text-[var(--muted)] whitespace-nowrap">
                    Modulation:
                  </span>
                  <div className="flex flex-wrap items-center bg-[var(--raised)] p-0.5 rounded-lg border border-[var(--border)]">
                    {(["OOK", "BPSK", "QPSK", "16-QAM", "64-QAM", "4-FSK"] as PassbandSchemeId[]).map(sc => (
                      <button
                        key={sc}
                        type="button"
                        onClick={() => {
                          setPassbandScheme(sc);
                          setSymbolRateMbaud(1.0);
                          setRolloffAlpha(0.2);
                        }}
                        className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                          passbandScheme === sc
                            ? "bg-[var(--action)] text-[var(--on-action)] shadow-2xs"
                            : "text-[var(--muted)] hover:text-[var(--ink)]"
                        }`}
                      >
                        {sc}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => setSeed(s => (s * 1103515245 + 12345) & 0x7fffffff)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-[var(--action)] text-[var(--on-action)] hover:opacity-90 cursor-pointer whitespace-nowrap"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>New Noise</span>
                  </button>
                </div>
                <div className="inline-flex flex-wrap items-center gap-x-2.5 gap-y-1 px-3.5 py-1.5 rounded-2xl bg-[#141417] border border-white/10 shadow-xs text-xs font-mono tabular-nums text-white/70">
                  <span className="font-semibold text-[#0092ED] whitespace-nowrap">
                    ● M={passbandResult.activeMetrics.M} ({passbandResult.activeMetrics.bitsPerSymbol} b/sym)
                  </span>
                  <span aria-hidden="true" className="text-white/35">·</span>
                  <span>
                    R<sub>b</sub> = <strong className="text-white">{passbandResult.activeMetrics.bitRateMbps.toFixed(1)} Mbit/s</strong>
                  </span>
                  <span aria-hidden="true" className="text-white/35">·</span>
                  <span>
                    η = <strong className="text-[#0092ED]">{passbandResult.activeMetrics.spectralEfficiencyBpsHz.toFixed(2)} b/s/Hz</strong>
                  </span>
                  <span aria-hidden="true" className="text-white/35">·</span>
                  <span>
                    BER ={" "}
                    <strong
                      className={
                        passbandResult.empiricalBer > 0.01
                          ? "text-[#F45058]"
                          : "text-[#a78bfa]"
                      }
                    >
                      {passbandResult.activeMetrics.theoreticalBer.toExponential(2)}
                    </strong>
                  </span>
                </div>
              </>
            )}
          </div>

          {/* TAB 1: SAMPLING, ALIASING & ANALOG PULSE MODULATION */}
          {activeTab === "sampling-pulse" && (
            <>
              <SimCard
                key="ch5-adc-chain"
                simId="ch5-adc-chain"
                icon={<Activity className="w-4 h-4 text-[#0092ED]" />}
                title="Practical ADC & Analog-to-Digital Conversion Chain (Slides 10 & 18)"
                headerRight={
                  <span className="inline-flex flex-wrap items-center gap-x-1.5 px-3 py-1 rounded-2xl bg-[#141417] border border-white/10 text-xs font-mono text-white/70 tabular-nums">
                    2W = <strong className="text-white">{samplingResult.nyquistRateKhz.toFixed(1)} kHz</strong> <span className="text-white/35">·</span>{" "}
                    Margin:{" "}
                    <strong className={samplingRateKhz > 2 * bandwidthWKhz ? "text-[#0092ED]" : "text-[#F45058]"}>
                      {samplingRateKhz > 2 * bandwidthWKhz
                        ? `+${(samplingRateKhz / 2 - bandwidthWKhz).toFixed(2)} kHz`
                        : "Spectral Overlap"}
                    </strong>
                  </span>
                }
              >
                <svg
                  viewBox="0 0 820 198"
                  className="no-dark-invert w-full h-auto block select-none"
                  role="img"
                  aria-label="Practical ADC sampling pipeline: Analog input, Anti-alias LPF, Sample-and-hold, Quantization, Binary encoding"
                >
                  <defs>
                    <pattern id="ch5-grid-adc" width="41" height="39.6" patternUnits="userSpaceOnUse">
                      <path
                        d="M 41 0 L 0 0 0 39.6"
                        fill="none"
                        stroke={isDark ? "rgba(255,255,255,0.10)" : "#ffffff"}
                        strokeWidth="1"
                      />
                    </pattern>
                    <marker id="ch5-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                      <path d="M 0 1 L 10 5 L 0 9 z" fill={isDark ? "#d4d4d8" : "#334155"} />
                    </marker>
                  </defs>
                  <rect x="0" y="0" width="820" height="198" fill="url(#ch5-grid-adc)" />

                  {/* Pipeline Stage Blocks */}
                  <rect x="18" y="26" width="128" height="52" rx="8" fill={isDark ? "#222328" : "#ffffff"} stroke={isDark ? "#71717a" : "#334155"} strokeWidth="1.6" />
                  <text x="82" y="48" textAnchor="middle" fill={isDark ? "#f4f4f6" : "#0f172a"} fontSize="11.5" fontWeight="600">Analog Input x(t)</text>
                  <text x="82" y="64" textAnchor="middle" fill={isDark ? "#a1a1aa" : "#475569"} fontSize="9.5">f₀ = {signalFreqKhz.toFixed(1)} kHz</text>

                  <rect x="178" y="26" width="136" height="52" rx="8" fill={isDark ? "#222328" : "#ffffff"} stroke="#0092ED" strokeWidth="1.7" />
                  <text x="246" y="48" textAnchor="middle" fill={isDark ? "#f4f4f6" : "#0f172a"} fontSize="11.5" fontWeight="600">Anti-Alias LPF</text>
                  <text x="246" y="64" textAnchor="middle" fill="#0092ED" fontSize="9.5" fontWeight="600">W = {Math.max(signalFreqKhz, bandwidthWKhz).toFixed(1)} kHz (&lt; fₛ/2)</text>

                  <rect x="346" y="26" width="138" height="52" rx="8" fill={isDark ? "#222328" : "#ffffff"} stroke="#6d28d9" strokeWidth="1.8" />
                  <text x="415" y="48" textAnchor="middle" fill={isDark ? "#f4f4f6" : "#0f172a"} fontSize="11.5" fontWeight="600">Sample &amp; Hold</text>
                  <text x="415" y="64" textAnchor="middle" fill={isDark ? "#a78bfa" : "#6d28d9"} fontSize="9.5" fontWeight="600">fₛ = {samplingRateKhz.toFixed(1)} kHz ({Math.round(pulseDutyCycle * 100)}%)</text>

                  <rect x="516" y="26" width="130" height="52" rx="8" fill={isDark ? "#222328" : "#ffffff"} stroke={isDark ? "#71717a" : "#334155"} strokeWidth="1.6" />
                  <text x="581" y="48" textAnchor="middle" fill={isDark ? "#f4f4f6" : "#0f172a"} fontSize="11.5" fontWeight="600">Quantizer Q(·)</text>
                  <text x="581" y="64" textAnchor="middle" fill={isDark ? "#a1a1aa" : "#475569"} fontSize="9.5">L = 2^nq Levels</text>

                  <rect x="678" y="26" width="124" height="52" rx="8" fill={isDark ? "#222328" : "#ffffff"} stroke="#0092ED" strokeWidth="1.7" />
                  <text x="740" y="48" textAnchor="middle" fill={isDark ? "#f4f4f6" : "#0f172a"} fontSize="11.5" fontWeight="600">PCM Encoder</text>
                  <text x="740" y="64" textAnchor="middle" fill="#0092ED" fontSize="9.5" fontWeight="600">Binary Codewords</text>

                  <g fill="none" stroke={isDark ? "#d4d4d8" : "#334155"} strokeOpacity="0.72" strokeWidth="1.6">
                    <line x1="146" y1="52" x2="172" y2="52" markerEnd="url(#ch5-arrow)" />
                    <line x1="314" y1="52" x2="340" y2="52" markerEnd="url(#ch5-arrow)" />
                    <line x1="484" y1="52" x2="510" y2="52" markerEnd="url(#ch5-arrow)" />
                    <line x1="646" y1="52" x2="672" y2="52" markerEnd="url(#ch5-arrow)" />
                  </g>

                  {/* Signal-State Domain Probe Annotations (matching Ch4 superhet probes) */}
                  <circle cx="160" cy="52" r="4" fill="#141418" />
                  <line x1="160" y1="56" x2="160" y2="128" stroke={isDark ? "#71717a" : "#334155"} strokeDasharray="3 3" strokeWidth="1.2" />
                  <text x="160" y="144" textAnchor="middle" fill={isDark ? "#d4d4d8" : "#334155"} fontSize="10" fontWeight="700">Continuous t &amp; Amp</text>
                  <text x="160" y="160" textAnchor="middle" fill={isDark ? "#f4f4f6" : "#0f172a"} fontSize="10.5" fontWeight="700">Nyquist 2W = {samplingResult.nyquistRateKhz.toFixed(1)} kHz</text>

                  <circle cx="497" cy="52" r="4" fill="#6d28d9" />
                  <line x1="497" y1="56" x2="497" y2="128" stroke="#6d28d9" strokeDasharray="3 3" strokeWidth="1.2" />
                  <text x="497" y="144" textAnchor="middle" fill={isDark ? "#a78bfa" : "#6d28d9"} fontSize="10" fontWeight="700">Discrete t, Held Amp (PAM)</text>
                  <text x="497" y="160" textAnchor="middle" fill={samplingResult.isAliased ? "#F45058" : isDark ? "#f4f4f6" : "#0f172a"} fontSize="10.5" fontWeight="700">
                    {samplingResult.isAliased ? `Alias = ${samplingResult.aliasFreqKhz.toFixed(2)} kHz` : `Exact Recovery (Tₛ=${(1 / samplingRateKhz).toFixed(3)} ms)`}
                  </text>

                  <circle cx="740" cy="78" r="4" fill="#0092ED" />
                  <line x1="740" y1="82" x2="740" y2="128" stroke="#0092ED" strokeDasharray="3 3" strokeWidth="1.2" />
                  <text x="740" y="144" textAnchor="middle" fill="#0092ED" fontSize="10" fontWeight="700">Digital Bitstream b[k]</text>
                  <text x="740" y="160" textAnchor="middle" fill={isDark ? "#f4f4f6" : "#0f172a"} fontSize="10.5" fontWeight="700">Discrete Time &amp; Amp</text>
                </svg>
              </SimCard>

              <SimCard
                key="ch5-sampling-spectrum"
                simId="ch5-sampling-spectrum"
                icon={<Waves className="w-4 h-4 text-[#0092ED]" />}
                title="Nyquist Theorem, Aliasing & Sampled Frequency Spectrum Xₛ(f)"
                headerRight={
                  <span className="inline-flex flex-wrap items-center gap-x-1.5 px-3 py-1 rounded-2xl bg-[#141417] border border-white/10 text-xs font-mono text-white/70 tabular-nums">
                    Samples: <strong className="text-white">{samplingResult.samples.length}</strong> in 2 ms <span className="text-white/35">·</span>{" "}
                    <strong className={samplingResult.isAliased ? "text-[#F45058]" : "text-[#0092ED]"}>
                      {samplingResult.isAliased ? `Alias = ${samplingResult.aliasFreqKhz.toFixed(1)} kHz` : "Exact Recovery"}
                    </strong>
                  </span>
                }
              >
                <canvas
                  ref={samplingDualCanvasRef}
                  data-height="340"
                  className="no-dark-invert block w-full"
                  aria-label="Time-domain sampling with alias overlay and replicated frequency spectrum"
                />
              </SimCard>

              <SimCard
                key="ch5-pulse-modulation"
                simId="ch5-pulse-modulation"
                title="Pulse Sampling Shapes & Analog Pulse Modulation (PAM, PWM, PPM)"
                headerRight={
                  <div className="flex items-center bg-[var(--raised)] p-0.5 rounded-lg border border-[var(--border)]">
                    <button
                      type="button"
                      onClick={() => setPulseViewMode("pulse-mod")}
                      className={`px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                        pulseViewMode === "pulse-mod"
                          ? "bg-[var(--action)] text-[var(--on-action)]"
                          : "text-[var(--muted)] hover:text-[var(--ink)]"
                      }`}
                    >
                      PAM · PWM · PPM
                    </button>
                    <button
                      type="button"
                      onClick={() => setPulseViewMode("sampling-hold")}
                      className={`px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                        pulseViewMode === "sampling-hold"
                          ? "bg-[var(--action)] text-[var(--on-action)]"
                          : "text-[var(--muted)] hover:text-[var(--ink)]"
                      }`}
                    >
                      Ideal · Natural · Flat-Top
                    </button>
                  </div>
                }
              >
                <canvas
                  ref={pulseModCanvasRef}
                  data-height="375"
                  className="no-dark-invert block w-full"
                  aria-label="Pulse modulation PAM PWM PPM and sample-and-hold waveforms"
                />
              </SimCard>
            </>
          )}

          {/* TAB 2: QUANTIZATION, COMPANDING & PCM */}
          {activeTab === "quantization-pcm" && (
            <>
              <SimCard
                key="ch5-quantizer-curve"
                simId="ch5-quantizer-curve"
                icon={<Binary className="w-4 h-4 text-[#0092ED]" />}
                title={
                  <>
                    Quantizer Transfer Characteristic, Staircase &amp; Quantization Error e<sub>q</sub>[n]
                  </>
                }
                headerRight={
                  <span className="inline-flex flex-wrap items-center gap-x-1.5 px-3 py-1 rounded-2xl bg-[#141417] border border-white/10 text-xs font-mono text-white/70 tabular-nums">
                    σ²<sub>q</sub> ≈ Δ²/12 ={" "}
                    <strong className="text-white">{quantizationResult.theoreticalNoiseVar.toFixed(4)}</strong> (sim:{" "}
                    {quantizationResult.empiricalNoiseVarUniform.toFixed(4)})
                  </span>
                }
              >
                <canvas
                  ref={quantDualCanvasRef}
                  data-height="350"
                  className="no-dark-invert block w-full"
                  aria-label="Quantizer staircase transfer curve and waveform quantization error"
                />
              </SimCard>

              <SimCard
                key="ch5-pcm-stem"
                simId="ch5-pcm-stem"
                title="PCM Encoding Inspector: Discrete Samples → Binary Codewords (Slides 24 & 31)"
                headerRight={
                  <span className="inline-flex items-center px-3 py-1 rounded-2xl bg-[#141417] border border-white/10 text-xs font-mono font-bold text-[#a78bfa] tabular-nums">
                    Bitstream: {quantizationResult.bitstream}
                  </span>
                }
                footer={
                  <div className="overflow-x-auto pt-1">
                    <table className="w-full text-left border-collapse text-xs font-mono tabular-nums">
                      <thead>
                        <tr className="border-b border-[var(--border)] text-[var(--muted)]">
                          <th className="py-1.5 pr-3">Sample</th>
                          <th className="py-1.5 px-3">Input x[n] (V)</th>
                          <th className="py-1.5 px-3">Quantized Level (V)</th>
                          <th className="py-1.5 px-3">
                            Error e<sub>q</sub> (V)
                          </th>
                          <th className="py-1.5 pl-3">PCM Word</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border)]">
                        {quantizationResult.sampleRows.map(row => {
                          const qVal =
                            compandingEnabled && quantMode === "bipolar-sine"
                              ? row.levelCompandedV
                              : row.levelUniformV;
                          const eVal =
                            compandingEnabled && quantMode === "bipolar-sine"
                              ? row.errorCompandedV
                              : row.errorUniformV;
                          return (
                            <tr key={row.index}>
                              <td className="py-1.5 pr-3 font-semibold text-[var(--ink)]">#{row.index}</td>
                              <td className="py-1.5 px-3 text-[#0092ED]">{row.xV.toFixed(2)} V</td>
                              <td className="py-1.5 px-3 text-[var(--ink)]">{qVal.toFixed(3)} V</td>
                              <td className="py-1.5 px-3 text-[#F45058]">{eVal >= 0 ? "+" : ""}{eVal.toFixed(3)} V</td>
                              <td className="py-1.5 pl-3 font-bold text-[#6d28d9] dark:text-[#a78bfa]">{row.codeword}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                }
              >
                <canvas
                  ref={pcmStemsCanvasRef}
                  data-height="285"
                  className="no-dark-invert block w-full"
                  aria-label="Discrete PCM sample encoding stem plot"
                />
              </SimCard>
            </>
          )}

          {/* TAB 3: LINE CODING & PULSE SHAPING */}
          {activeTab === "line-coding" && (
            <>
              <SimCard
                key="ch5-line-coding-wave"
                simId="ch5-line-coding-wave"
                icon={<Binary className="w-4 h-4 text-[#0092ED]" />}
                title="Baseband Line Coding Waveforms (NRZ, RZ, Bipolar AMI, Manchester)"
                headerRight={
                  <span className="inline-flex flex-wrap items-center gap-x-1.5 px-3 py-1 rounded-2xl bg-[#141417] border border-white/10 text-xs font-mono text-white/70 tabular-nums">
                    Bits: <strong className="text-white">{lineBits.join("")}</strong> <span className="text-white/35">·</span>{" "}
                    Max Run:{" "}
                    <strong className="text-[#0092ED]">
                      {Math.max(...lineCodingResult.codes.map(c => c.longestConstantBits)).toFixed(1)} T<sub>b</sub>
                    </strong>
                  </span>
                }
              >
                <canvas
                  ref={lineCodesCanvasRef}
                  data-height="425"
                  className="no-dark-invert block w-full"
                  aria-label="Simultaneous waveforms for Unipolar NRZ, Polar NRZ, Unipolar RZ, Polar RZ, Bipolar AMI, and Manchester"
                />
              </SimCard>

              <SimCard
                key="ch5-pulse-shaping"
                simId="ch5-pulse-shaping"
                title="Practical Pulse Shaping & Spectral Trade-off (Rectangular vs. Raised-Cosine)"
                headerRight={
                  <span className="inline-flex flex-wrap items-center gap-x-1.5 px-3 py-1 rounded-2xl bg-[#141417] border border-white/10 text-xs font-mono text-white/70 tabular-nums">
                    f<sub>max</sub> = (1+α)/(2T) <span className="text-white/35">·</span>{" "}
                    <strong className="text-[#0092ED]">B<sub>RF</sub> = {lineCodingResult.rcBandwidthMhz.toFixed(2)} MHz</strong>
                  </span>
                }
              >
                <canvas
                  ref={pulseShapeCanvasRef}
                  data-height="325"
                  className="no-dark-invert block w-full"
                  aria-label="Time domain pulses and magnitude spectra comparing rectangular sinc with raised cosine"
                />
              </SimCard>

              {/* Live Line Code Performance Summary Table (Slide 40) */}
              <div key="ch5-line-table" className="openee-sim-shell">
                <div className="openee-visual-card bg-[var(--panel)] border border-[var(--border)] rounded-xl p-4 sm:p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[var(--border)]">
                    <h3 className="text-sm font-bold text-[var(--ink)] tracking-tight">
                      Live Line Code Metrics for Bitstream ({lineBits.join("")}) (Slide 40)
                    </h3>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-[var(--border)] font-mono text-[11px] text-[var(--muted)]">
                          <th className="py-2 pr-3">Line Code</th>
                          <th className="py-2 px-3">DC Average</th>
                          <th className="py-2 px-3">Transitions</th>
                          <th className="py-2 px-3">Max Constant Run</th>
                          <th className="py-2 pl-3">Synchronization Note</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border)] font-mono tabular-nums">
                        {lineCodingResult.codes.map(c => (
                          <tr key={c.id}>
                            <td className="py-2 pr-3 font-sans font-semibold text-[var(--ink)]">
                              {c.label}
                            </td>
                            <td
                              className={`py-2 px-3 font-semibold ${
                                Math.abs(c.dcAverage) < 0.05 ? "text-[#0092ED]" : "text-[#F45058]"
                              }`}
                            >
                              {c.dcAverage >= 0 ? "+" : ""}
                              {c.dcAverage.toFixed(3)} A
                            </td>
                            <td className="py-2 px-3 text-[var(--ink)]">{c.transitions}</td>
                            <td className="py-2 px-3 text-[var(--ink)]">
                              {c.longestConstantBits.toFixed(1)} T<sub>b</sub>
                            </td>
                            <td className="py-2 pl-3 font-sans text-[var(--muted)]">
                              {c.id === "manchester"
                                ? "Guaranteed mid-bit transition; zero DC per bit"
                                : c.id === "ami"
                                  ? c.violationAtBit !== null
                                    ? `Violation detected at bit #${c.violationAtBit}`
                                    : "Alternating marks cancel DC; weak on long zeros"
                                  : c.longestConstantBits >= 3
                                    ? "Long constant run degrades clock recovery"
                                    : "Adequate transitions for current bit pattern"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </>
          )}

          {/* TAB 4: PASSBAND MODULATION, CONSTELLATIONS & AWGN */}
          {activeTab === "passband-constellation" && (
            <>
              <SimCard
                key="ch5-constellation-awgn"
                simId="ch5-constellation-awgn"
                icon={<Radio className="w-4 h-4 text-[#0092ED]" />}
                title="I/Q Signal Constellation, Nearest-Neighbor AWGN Cloud & BER Performance"
                headerRight={
                  <span className="inline-flex flex-wrap items-center gap-x-1.5 px-3 py-1 rounded-2xl bg-[#141417] border border-white/10 text-xs font-mono text-white/70 tabular-nums">
                    E<sub>b</sub>/N₀ = <strong className="text-white">{ebN0Db.toFixed(1)} dB</strong> <span className="text-white/35">·</span>{" "}
                    d<sub>min</sub> = <strong className="text-[#0092ED]">{passbandResult.activeMetrics.dMinNorm.toFixed(3)}</strong>
                  </span>
                }
              >
                <canvas
                  ref={constellationBerCanvasRef}
                  data-height="370"
                  className="no-dark-invert block w-full"
                  aria-label="I/Q constellation diagram with AWGN noise cloud and theoretical BER curves"
                />
              </SimCard>

              <SimCard
                key="ch5-passband-waveforms"
                simId="ch5-passband-waveforms"
                title="Binary Passband Waveforms (OOK / BPSK / BFSK) & Upconverted Spectrum"
                headerRight={
                  <span className="inline-flex items-center px-3 py-1 rounded-2xl bg-[#141417] border border-white/10 text-xs font-mono text-white/85 tabular-nums">
                    x<sub>BB</sub>(t) → Re&#123;x<sub>BB</sub>(t) e<sup>j2πf<sub>c</sub>t</sup>&#125;
                  </span>
                }
              >
                <canvas
                  ref={binaryPassbandCanvasRef}
                  data-height="345"
                  className="no-dark-invert block w-full"
                  aria-label="OOK, BPSK, and BFSK waveforms and passband spectrum"
                />
              </SimCard>

              {/* M-ary Spectral Efficiency & Wireless Network Standards Benchmark Table (Slides 66-68) */}
              <div key="ch5-mary-table" className="openee-sim-shell">
                <div className="openee-visual-card bg-[var(--panel)] border border-[var(--border)] rounded-xl p-4 sm:p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[var(--border)]">
                    <h3 className="text-sm font-bold text-[var(--ink)] tracking-tight">
                      M-ary Rate &amp; Spectral Efficiency Comparison (Rₛ = {symbolRateMbaud.toFixed(1)} Mbaud, α = {rolloffAlpha.toFixed(2)})
                    </h3>
                    <span className="inline-flex items-center px-3 py-1 rounded-2xl bg-[#141417] border border-white/10 text-xs font-mono text-[#0092ED] font-semibold tabular-nums">
                      η = R<sub>b</sub> / B (Slides 67–68)
                    </span>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-[var(--border)] font-mono text-[11px] text-[var(--muted)]">
                          <th className="py-2 pr-3">Scheme</th>
                          <th className="py-2 px-3">M / Bits</th>
                          <th className="py-2 px-3">Uncoded R<sub>b</sub></th>
                          <th className="py-2 px-3">RF BW B</th>
                          <th className="py-2 px-3">η (bit/s/Hz)</th>
                          <th className="py-2 pl-3">Theory BER @ {ebN0Db.toFixed(1)} dB</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border)] font-mono tabular-nums">
                        {passbandResult.comparisonRows.map(row => (
                          <tr
                            key={row.scheme}
                            onClick={() => setPassbandScheme(row.scheme)}
                            className={`cursor-pointer transition-colors ${
                              row.scheme === passbandScheme
                                ? "bg-[var(--raised)]"
                                : "hover:bg-[var(--raised)]/60"
                            }`}
                          >
                            <td className="py-2 pr-3 font-sans font-semibold text-[var(--ink)]">
                              {row.scheme}
                            </td>
                            <td className="py-2 px-3 text-[var(--ink)]">
                              {row.M} ({row.bitsPerSymbol} b)
                            </td>
                            <td className="py-2 px-3 text-[var(--ink)]">
                              {row.bitRateMbps.toFixed(2)} Mbit/s
                            </td>
                            <td className="py-2 px-3 text-[var(--muted)]">
                              {row.bandwidthMhz.toFixed(2)} MHz
                            </td>
                            <td className="py-2 px-3 font-bold text-[#0092ED]">
                              {row.spectralEfficiencyBpsHz.toFixed(2)}
                            </td>
                            <td className="py-2 pl-3 text-[#6d28d9] dark:text-[#a78bfa]">
                              {row.theoreticalBer.toExponential(2)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="pt-2 border-t border-[var(--border)] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
                    {NETWORK_STANDARDS_REF.map(net => (
                      <div
                        key={net.tech}
                        className="rounded-lg bg-[var(--raised)] border border-[var(--border)] p-2.5 space-y-0.5"
                      >
                        <div className="font-semibold text-[var(--ink)]">{net.tech}</div>
                        <div className="font-mono text-[11px] text-[#0092ED]">{net.schemes}</div>
                        <div className="text-[11px] text-[var(--muted)]">{net.tradeoff}</div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
