import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  BarChart3,
  Radio,
  RefreshCw,
  ShieldAlert,
  Sliders,
} from "lucide-react";
import { OpenEEUnderlineTabs } from "../../WorkbenchChrome";
import KatexMath from "../../sigsys/components/common/KatexMath";
import {
  type AnalogSchemeId,
  buildThresholdSweep,
  evaluateAllAnalogSchemes,
  evaluateSuperhetChain,
  simulateAwgnChannel,
  toDb,
} from "../services/chapter4NoiseModel";

export type NoiseLabTabId = "awgn" | "superhet" | "modulation-fom" | "threshold";

export interface NoisePerformanceWorkbenchProps {
  initialTab?: NoiseLabTabId;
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
  zeroY?: number;
}

/** Draw crisp white horizontal & vertical gridlines, outward tick dashes, and centered axis titles. */
function drawWhiteGridBox(ctx: CanvasRenderingContext2D, pal: ThemePalette, opts: WhiteGridBoxOptions): void {
  const { x, y, w, h, xTickPos, xTickLabels, yTickPos, yTickLabels, xLabel, yLabel, zeroY } = opts;

  ctx.save();
  // White gridlines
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

  // Optional dashed zero reference line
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

  // Left & bottom axes + subtle outer frame
  ctx.strokeStyle = pal.axis;
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x + w, y + h);
  ctx.stroke();

  // Outward tick marks + monospace tick labels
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

  // Axis titles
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

const SimCard: React.FC<SimCardProps> = ({ simId, title, icon, headerRight, footer, children }) => (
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

function formatEngineeringWatts(watts: number): string {
  const abs = Math.abs(watts);
  if (abs === 0 || !Number.isFinite(watts)) return "0 W";
  if (abs >= 1) return `${watts.toFixed(2)} W`;
  if (abs >= 1e-3) return `${(watts * 1e3).toFixed(3)} mW`;
  if (abs >= 1e-6) return `${(watts * 1e6).toFixed(2)} µW`;
  if (abs >= 1e-9) return `${(watts * 1e9).toFixed(2)} nW`;
  return `${(watts * 1e12).toFixed(2)} pW`;
}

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
      const cssHeight = Number(canvas.dataset.height ?? 280);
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

export const NoisePerformanceWorkbench: React.FC<NoisePerformanceWorkbenchProps> = ({
  initialTab = "awgn",
}) => {
  const [activeTab, setActiveTab] = useState<NoiseLabTabId>(initialTab);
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

  // Shared RF / AWGN / Modulation Parameters (Default = Slide 33: PR = 1 mW (0 dBm), N0 = 1 pW/Hz, W = 5 kHz, mu = 1)
  const [alpha, setAlpha] = useState<number>(1.0);
  const [prDbm, setPrDbm] = useState<number>(0); // 0 dBm = 1 mW
  const [n0PwPerHz, setN0PwPerHz] = useState<number>(1.0); // 1e-12 W/Hz
  const [messageBwKhz, setMessageBwKhz] = useState<number>(5);
  const [ifBandwidthKhz, setIfBandwidthKhz] = useState<number>(10);
  const [messageFreqHz, setMessageFreqHz] = useState<number>(1500);
  const [seed, setSeed] = useState<number>(4217);

  // Modulation & Receiver Parameters
  const [scheme, setScheme] = useState<AnalogSchemeId>("FM");
  const [amMu, setAmMu] = useState<number>(1.0);
  const [fmDeltaFKhz, setFmDeltaFKhz] = useState<number>(10); // D = 10 / 5 = 2.0 (Slide 30-32)

  // Superheterodyne Receiver Parameters (Slide 13-14 defaults)
  const [fcKhz, setFcKhz] = useState<number>(1000);
  const [fLoKhz, setFLoKhz] = useState<number>(1455);
  const [fIfKhz, setFIfKhz] = useState<number>(455);
  const [oscInductanceUh, setOscInductanceUh] = useState<number>(100);
  const [showThresholdNotes, setShowThresholdNotes] = useState<boolean>(false);

  const prMw = useMemo(() => Math.pow(10, prDbm / 10), [prDbm]);
  const n0WPerHz = useMemo(() => n0PwPerHz * 1e-12, [n0PwPerHz]);
  const deviationRatio = useMemo(() => fmDeltaFKhz / Math.max(0.2, messageBwKhz), [fmDeltaFKhz, messageBwKhz]);

  const applyPreset = (presetId: "slide33-am" | "slide34-dsb-ssb" | "slide30-fm" | "wideband-fm" | "threshold-cliff") => {
    if (presetId === "slide33-am") {
      setAlpha(1.0);
      setPrDbm(0); // 1 mW
      setN0PwPerHz(1.0); // 1e-12 W/Hz
      setMessageBwKhz(5);
      setIfBandwidthKhz(10);
      setAmMu(1.0);
      setScheme("AM");
    } else if (presetId === "slide34-dsb-ssb") {
      setAlpha(1.0);
      setPrDbm(0); // 1 mW
      setN0PwPerHz(1.0);
      setMessageBwKhz(5);
      setIfBandwidthKhz(5);
      setScheme("SSB");
    } else if (presetId === "slide30-fm") {
      setAlpha(1.0);
      setPrDbm(0);
      setN0PwPerHz(1.0);
      setMessageBwKhz(5);
      setFmDeltaFKhz(10); // D = 2
      setIfBandwidthKhz(30); // BT = 2(D+1)W = 6W = 30 kHz
      setScheme("FM");
    } else if (presetId === "wideband-fm") {
      setAlpha(1.0);
      setPrDbm(0);
      setN0PwPerHz(1.0);
      setMessageBwKhz(15);
      setFmDeltaFKhz(75); // Broadcast FM D = 5
      setIfBandwidthKhz(180);
      setScheme("FM");
    } else {
      setAlpha(1.0);
      setPrDbm(-41); // ~79.4 nW => near 10 dB IF threshold
      setN0PwPerHz(1.0);
      setMessageBwKhz(5);
      setFmDeltaFKhz(15); // D = 3, BT = 8W = 40 kHz
      setIfBandwidthKhz(40);
      setScheme("FM");
    }
  };

  // Numerical results
  const awgnResult = useMemo(
    () =>
      simulateAwgnChannel({
        alpha,
        signalPowerMw: prMw,
        n0WPerHz,
        bandwidthKhz: ifBandwidthKhz,
        messageFreqHz,
        seed,
        sampleCount: 1024,
      }),
    [alpha, prMw, n0WPerHz, ifBandwidthKhz, messageFreqHz, seed],
  );

  const superhetResult = useMemo(
    () =>
      evaluateSuperhetChain({
        fcKhz,
        fLoKhz,
        fIfKhz,
        ifBandwidthKhz,
        messageBwKhz,
        oscInductanceUh,
        prMw: prMw * alpha * alpha,
        n0WPerHz,
        scheme,
        amMu,
        fmDeltaFKhz,
      }),
    [fcKhz, fLoKhz, fIfKhz, ifBandwidthKhz, messageBwKhz, oscInductanceUh, prMw, alpha, n0WPerHz, scheme, amMu, fmDeltaFKhz],
  );

  const allSchemes = useMemo(
    () =>
      evaluateAllAnalogSchemes({
        prMw: prMw * alpha * alpha,
        n0WPerHz,
        messageBwKhz,
        amMu,
        fmDeltaFKhz,
      }),
    [prMw, alpha, n0WPerHz, messageBwKhz, amMu, fmDeltaFKhz],
  );

  const thresholdSweep = useMemo(
    () => buildThresholdSweep(amMu, deviationRatio),
    [amMu, deviationRatio],
  );

  const activeSchemeMetrics = useMemo(
    () => allSchemes.find(s => s.scheme === scheme) ?? allSchemes[0]!,
    [allSchemes, scheme],
  );

  // Canvas refs
  const awgnDistPsdCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const awgnWaveCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const superhetSpecCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const snrBarsCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const postPsdCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const thresholdCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // 1. Canvas: AWGN Gaussian Amplitude Distribution + Two-Sided N0/2 Bandlimited PSD
  useCanvasRedraw(
    awgnDistPsdCanvasRef,
    (ctx, w, h, pal) => {
      const midX = Math.floor(w * 0.48);
      const padT = 34;
      const padB = 42;
      const leftL = 54;
      const leftR = midX - 24;
      const rightL = midX + 38;
      const rightR = w - 18;
      const plotH = h - padT - padB;

      // Left Panel: Gaussian Amplitude Distribution
      const leftW = leftR - leftL;
      const baseY = padT + plotH;
      const maxPdf = 0.48;

      const leftXTicks = [-4, -2, 0, 2, 4];
      const leftYTicks = [0, 0.12, 0.24, 0.36, 0.48];
      drawWhiteGridBox(ctx, pal, {
        x: leftL,
        y: padT,
        w: leftW,
        h: plotH,
        xTickPos: leftXTicks.map(z => leftL + ((z + 4) / 8) * leftW),
        xTickLabels: leftXTicks.map(z => (z === 0 ? "0" : `${z}σ`)),
        yTickPos: leftYTicks.map(v => baseY - (v / maxPdf) * plotH),
        yTickLabels: leftYTicks.map(v => v.toFixed(2)),
        xLabel: "Noise Amplitude (w / σ)",
        yLabel: "PDF f_W(w)",
      });

      // Histogram bars
      const bins = awgnResult.histogram;
      const binW = leftW / bins.length;
      ctx.fillStyle = pal.purpleFill;
      ctx.strokeStyle = pal.purple;
      ctx.lineWidth = 1;
      bins.forEach((b, idx) => {
        const bh = Math.min(plotH, (b.empiricalDensity / maxPdf) * plotH);
        const bx = leftL + idx * binW;
        ctx.fillRect(bx + 0.8, baseY - bh, Math.max(1, binW - 1.6), bh);
      });

      // Exact theoretical Gaussian curve in #0092ED
      ctx.strokeStyle = pal.blue;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      for (let i = 0; i <= 160; i++) {
        const z = -4 + (i / 160) * 8;
        const pdf = Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI);
        const x = leftL + ((z + 4) / 8) * leftW;
        const y = baseY - (pdf / maxPdf) * plotH;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      // Top labels left
      ctx.font = "600 11px 'Space Grotesk', system-ui, sans-serif";
      ctx.fillStyle = pal.ink;
      ctx.textAlign = "left";
      ctx.fillText("Gaussian PDF (N = 1024)", leftL, 19);
      ctx.font = "600 10px 'JetBrains Mono', monospace";
      ctx.fillStyle = pal.blue;
      ctx.textAlign = "right";
      ctx.fillText(`σ̂ = ${awgnResult.sigma.toFixed(3)}`, leftR, 19);

      // Divider
      ctx.strokeStyle = pal.grid;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(midX, 10);
      ctx.lineTo(midX, h - 10);
      ctx.stroke();

      // Right Panel: Two-Sided AWGN PSD N0/2 & Passband Filtering (+/- fc with BW BT)
      const rightW = rightR - rightL;
      const centerRx = rightL + rightW / 2;
      const negCenter = rightL + rightW * 0.25;
      const posCenter = rightL + rightW * 0.75;
      const psdLineY = padT + plotH * 0.38;

      drawWhiteGridBox(ctx, pal, {
        x: rightL,
        y: padT,
        w: rightW,
        h: plotH,
        xTickPos: [rightL, negCenter, centerRx, posCenter, rightR],
        xTickLabels: ["", "-fc", "0", "+fc", ""],
        yTickPos: [baseY, psdLineY, padT],
        yTickLabels: ["0", "N₀/2", ""],
        xLabel: "Frequency (f)",
      });

      // Passband windows centered at -fc and +fc
      const passSpanW = Math.max(12, Math.min(rightW * 0.32, (ifBandwidthKhz / 60) * (rightW * 0.28)));
      for (const cxBand of [negCenter, posCenter]) {
        ctx.fillStyle = pal.blueFill;
        ctx.fillRect(cxBand - passSpanW / 2, psdLineY, passSpanW, baseY - psdLineY);
        ctx.strokeStyle = pal.blue;
        ctx.lineWidth = 1.6;
        ctx.setLineDash([4, 3]);
        ctx.strokeRect(cxBand - passSpanW / 2, psdLineY, passSpanW, baseY - psdLineY);
        ctx.setLineDash([]);
      }

      // Flat N0/2 line
      ctx.strokeStyle = pal.purple;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(rightL, psdLineY);
      ctx.lineTo(rightR, psdLineY);
      ctx.stroke();

      // Arrow highlighting BT width at +fc (clamped cleanly inside panel bounds)
      const arrowY = baseY - 22;
      ctx.strokeStyle = pal.black;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(posCenter - passSpanW / 2, arrowY);
      ctx.lineTo(posCenter + passSpanW / 2, arrowY);
      ctx.stroke();
      ctx.font = "600 10px 'JetBrains Mono', monospace";
      ctx.fillStyle = pal.black;
      const btLabel = `BT = ${ifBandwidthKhz.toFixed(1)} kHz`;
      const btLabelHalf = ctx.measureText(btLabel).width / 2;
      const btLabelX = Math.max(rightL + btLabelHalf + 4, Math.min(rightR - btLabelHalf - 4, posCenter));
      ctx.textAlign = "center";
      ctx.fillText(btLabel, btLabelX, arrowY - 7);

      // Top labels right
      ctx.font = "600 11px 'Space Grotesk', system-ui, sans-serif";
      ctx.fillStyle = pal.ink;
      ctx.textAlign = "left";
      ctx.fillText("Two-Sided PSD: S_w(f) = N₀ / 2", rightL, 19);

      ctx.font = "600 10px 'JetBrains Mono', monospace";
      ctx.fillStyle = pal.purple;
      ctx.textAlign = "center";
      ctx.fillText(`N₀/2 = ${(n0PwPerHz * 0.5).toFixed(2)} pW/Hz`, centerRx, psdLineY - 9);
      ctx.fillStyle = pal.blue;
      ctx.textAlign = "right";
      ctx.fillText(`Pn = ${formatEngineeringWatts(awgnResult.noisePowerMw * 1e-3)}`, rightR, 19);
    },
    [awgnResult, ifBandwidthKhz, n0PwPerHz, activeTab],
  );

  // 2. Canvas: Time-Domain Waveform Fidelity r(t) = alpha*m(t) + w(t)
  useCanvasRedraw(
    awgnWaveCanvasRef,
    (ctx, w, h, pal) => {
      const padL = 54;
      const padR = 18;
      const padT = 32;
      const padB = 40;
      const plotW = w - padL - padR;
      const plotH = h - padT - padB;
      const midY = padT + plotH / 2;

      let maxAbs = 1.35;
      for (const v of awgnResult.noisyRx) {
        if (Math.abs(v) > maxAbs) maxAbs = Math.min(4.0, Math.abs(v) * 1.05);
      }

      const xFracs = [0, 0.2, 0.4, 0.6, 0.8, 1.0];
      const yFracs = [-0.8, -0.4, 0, 0.4, 0.8];
      drawWhiteGridBox(ctx, pal, {
        x: padL,
        y: padT,
        w: plotW,
        h: plotH,
        xTickPos: xFracs.map(f => padL + f * plotW),
        xTickLabels: xFracs.map(f => f.toFixed(1)),
        yTickPos: yFracs.map(f => midY - f * (plotH * 0.48)),
        yTickLabels: yFracs.map(f => (f * maxAbs).toFixed(1)),
        xLabel: "Normalized Time (t / T)",
        yLabel: "Amplitude (V)",
        zeroY: midY,
      });

      // Draw noisy received r(t)
      ctx.strokeStyle = pal.coral;
      ctx.lineWidth = 1.45;
      ctx.beginPath();
      const { tNorm, cleanMsg, attenuatedMsg, noisyRx } = awgnResult;
      for (let i = 0; i < tNorm.length; i++) {
        const x = padL + tNorm[i]! * plotW;
        const y = midY - (noisyRx[i]! / maxAbs) * (plotH * 0.46);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      // Draw attenuated clean reference alpha * m(t)
      ctx.strokeStyle = pal.purple;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      for (let i = 0; i < tNorm.length; i++) {
        const x = padL + tNorm[i]! * plotW;
        const y = midY - (attenuatedMsg[i]! / maxAbs) * (plotH * 0.46);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      // Draw unattenuated clean signal dashed if alpha < 0.98
      if (alpha < 0.98) {
        ctx.save();
        ctx.strokeStyle = pal.blue;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        for (let i = 0; i < tNorm.length; i++) {
          const x = padL + tNorm[i]! * plotW;
          const y = midY - (cleanMsg[i]! / maxAbs) * (plotH * 0.46);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.restore();
      }

      // Top inline legend measured cleanly so items never collide
      ctx.font = "600 10px 'JetBrains Mono', monospace";
      ctx.textAlign = "left";
      let cursorX = padL;
      const item1 = "— Received r(t)";
      ctx.fillStyle = pal.coral;
      ctx.fillText(item1, cursorX, 18);
      cursorX += ctx.measureText(item1).width + 14;

      const item2 = `— α·s(t) (α=${alpha.toFixed(2)})`;
      ctx.fillStyle = pal.purple;
      ctx.fillText(item2, cursorX, 18);
      cursorX += ctx.measureText(item2).width + 14;

      if (alpha < 0.98) {
        ctx.fillStyle = pal.blue;
        ctx.fillText("-- Clean s(t)", cursorX, 18);
      }
      ctx.textAlign = "right";
      ctx.fillStyle = awgnResult.snrDb >= 10 ? pal.blue : pal.coral;
      ctx.fillText(`SNR = ${awgnResult.snrDb.toFixed(2)} dB`, w - padR, 18);
    },
    [awgnResult, alpha, activeTab],
  );

  // 3. Canvas: Superheterodyne Spectral Conversion (Slide 13)
  useCanvasRedraw(
    superhetSpecCanvasRef,
    (ctx, w, h, pal) => {
      const padL = 108;
      const padR = 22;
      const padT = 30;
      const padB = 38;
      const plotW = w - padL - padR;
      const plotH = h - padT - padB;
      const rowH = plotH / 3;
      const maxFreqKhz = Math.max(3000, Math.ceil((superhetResult.sumFreqKhz + 400) / 500) * 500);

      const xAtFreq = (fKhz: number) => padL + Math.max(0, Math.min(1, fKhz / maxFreqKhz)) * plotW;

      // White vertical frequency gridlines + horizontal stage separators
      const freqStep = maxFreqKhz <= 3500 ? 500 : 1000;
      const xTicks: number[] = [];
      for (let f = 0; f <= maxFreqKhz; f += freqStep) xTicks.push(f);

      const rows = [
        { title: "1. RF Input", y: padT + rowH * 0.72 },
        { title: "2. Mixer Out", y: padT + rowH * 1.72 },
        { title: "3. IF Filter Out", y: padT + rowH * 2.72 },
      ];

      ctx.save();
      ctx.strokeStyle = pal.grid;
      ctx.lineWidth = 1;
      for (const f of xTicks) {
        const gx = Math.round(xAtFreq(f)) + 0.5;
        ctx.beginPath();
        ctx.moveTo(gx, padT);
        ctx.lineTo(gx, padT + plotH);
        ctx.stroke();
      }
      for (let i = 1; i < rows.length; i++) {
        const gy = Math.round(padT + rowH * i) + 0.5;
        ctx.beginPath();
        ctx.moveTo(padL, gy);
        ctx.lineTo(w - padR, gy);
        ctx.stroke();
      }
      ctx.restore();

      const drawTriplet = (baseY: number, centerFreqKhz: number, color: string, label: string, amp = 32, labelDy = 13) => {
        if (centerFreqKhz < 0 || centerFreqKhz > maxFreqKhz) return;
        const cx = xAtFreq(centerFreqKhz);
        const sbOff = Math.max(7, (messageBwKhz / maxFreqKhz) * plotW);
        ctx.strokeStyle = color;
        ctx.lineWidth = 2.6;
        // Carrier
        ctx.beginPath();
        ctx.moveTo(cx, baseY);
        ctx.lineTo(cx, baseY - amp);
        ctx.stroke();
        // LSB & USB
        ctx.lineWidth = 2;
        for (const sign of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(cx + sign * sbOff, baseY);
          ctx.lineTo(cx + sign * sbOff, baseY - amp * 0.56);
          ctx.stroke();
        }
        // Crisp stem marker dot
        ctx.fillStyle = color;
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(cx, baseY - amp, 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.font = "600 10px 'JetBrains Mono', monospace";
        ctx.fillStyle = color;
        const halfText = ctx.measureText(label).width / 2;
        const clampedX = Math.max(padL + halfText + 2, Math.min(w - padR - halfText - 2, cx));
        ctx.textAlign = "center";
        ctx.fillText(label, clampedX, baseY + labelDy);
      };

      rows.forEach((r, idx) => {
        ctx.font = "600 11px 'Space Grotesk', system-ui, sans-serif";
        ctx.fillStyle = pal.ink;
        ctx.textAlign = "left";
        ctx.fillText(r.title, 8, r.y - 16);

        ctx.strokeStyle = pal.axis;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(padL, r.y);
        ctx.lineTo(w - padR, r.y);
        ctx.stroke();

        if (idx === 0) {
          drawTriplet(r.y, fcKhz, pal.purple, `fc = ${fcKhz} kHz`);
        } else if (idx === 1) {
          const dxPx = Math.abs(xAtFreq(superhetResult.sumFreqKhz) - xAtFreq(superhetResult.diffFreqKhz));
          drawTriplet(r.y, superhetResult.diffFreqKhz, pal.blue, `|fc-fLO| = ${superhetResult.diffFreqKhz} kHz`);
          drawTriplet(
            r.y,
            superhetResult.sumFreqKhz,
            pal.black,
            `fc+fLO = ${superhetResult.sumFreqKhz} kHz`,
            28,
            dxPx < 120 ? 24 : 13,
          );
        } else {
          // Fixed IF bandpass mask centered at fIfKhz
          const maskCx = xAtFreq(fIfKhz);
          const maskW = Math.max(22, (ifBandwidthKhz / maxFreqKhz) * plotW * 2.5);
          ctx.fillStyle = pal.blueFill;
          ctx.fillRect(maskCx - maskW / 2, r.y - 42, maskW, 42);
          ctx.strokeStyle = pal.blue;
          ctx.setLineDash([4, 3]);
          ctx.strokeRect(maskCx - maskW / 2, r.y - 42, maskW, 42);
          ctx.setLineDash([]);

          const atten = 1 / (1 + Math.pow(superhetResult.tuningErrorKhz / Math.max(2, ifBandwidthKhz * 0.5), 4));
          drawTriplet(
            r.y,
            superhetResult.diffFreqKhz,
            superhetResult.isTunedToIf ? pal.purple : pal.coral,
            superhetResult.isTunedToIf
              ? `fIF = ${fIfKhz} kHz (Locked)`
              : `Mistuned (${superhetResult.tuningErrorKhz > 0 ? "+" : ""}${superhetResult.tuningErrorKhz} kHz)`,
            Math.max(5, 32 * atten),
          );
        }
      });

      // Frequency tick labels along bottom
      ctx.font = "500 10px 'JetBrains Mono', monospace";
      ctx.fillStyle = pal.muted;
      ctx.textAlign = "center";
      for (const f of xTicks) {
        ctx.fillText(`${f}`, xAtFreq(f), h - 18);
      }
      ctx.font = "600 10.5px 'Space Grotesk', system-ui, sans-serif";
      ctx.fillText("Frequency (kHz)", padL + plotW / 2, h - 4);

      ctx.font = "600 10px 'JetBrains Mono', monospace";
      ctx.textAlign = "left";
      ctx.fillStyle = pal.blue;
      ctx.fillText(`LO = ${fLoKhz} kHz · Tank C = ${superhetResult.tuningCapPf.toFixed(1)} pF`, padL, 16);
    },
    [fcKhz, fLoKhz, fIfKhz, ifBandwidthKhz, messageBwKhz, superhetResult, activeTab],
  );

  // 4. Canvas: Normalized Pre- vs Post-Detection SNR Bar Chart (Slide 31)
  useCanvasRedraw(
    snrBarsCanvasRef,
    (ctx, w, h, pal) => {
      const padL = 56;
      const padR = 18;
      const padT = 32;
      const padB = 42;
      const plotW = w - padL - padR;
      const plotH = h - padT - padB;
      const baseY = padT + plotH;

      const maxVal = Math.max(
        1.5,
        Math.ceil(Math.max(...allSchemes.map(s => Math.max(s.normPreToRef, s.normPostToRef))) * 1.15),
      );

      const groupW = plotW / allSchemes.length;
      const tickCount = 5;
      const yTickVals = Array.from({ length: tickCount + 1 }, (_, t) => (maxVal * t) / tickCount);

      drawWhiteGridBox(ctx, pal, {
        x: padL,
        y: padT,
        w: plotW,
        h: plotH,
        xTickPos: allSchemes.map((_, idx) => padL + idx * groupW + groupW / 2),
        xTickLabels: allSchemes.map(s => s.scheme),
        yTickPos: yTickVals.map(v => baseY - (v / maxVal) * plotH),
        yTickLabels: yTickVals.map(v => v.toFixed(1)),
        xLabel: "Modulation Scheme",
        yLabel: "SNR / SNR_ref",
      });

      // Reference line at 1.0 in #0092ED
      const refY = baseY - (1 / maxVal) * plotH;
      ctx.save();
      ctx.strokeStyle = pal.blue;
      ctx.lineWidth = 1.6;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(padL, refY);
      ctx.lineTo(w - padR, refY);
      ctx.stroke();
      ctx.restore();

      const barW = Math.min(34, groupW * 0.28);

      allSchemes.forEach((s, idx) => {
        const gx = padL + idx * groupW + groupW / 2;
        const hPre = Math.min(plotH, (s.normPreToRef / maxVal) * plotH);
        const hPost = Math.min(plotH, (s.normPostToRef / maxVal) * plotH);

        // Pre-detection bar
        ctx.fillStyle = pal.black;
        ctx.fillRect(gx - barW - 3, baseY - hPre, barW, hPre);

        // Post-detection bar
        ctx.fillStyle = s.scheme === "FM" && s.belowFmThreshold ? pal.coral : pal.purple;
        ctx.fillRect(gx + 3, baseY - hPost, barW, hPost);

        ctx.font = "600 10px 'JetBrains Mono', monospace";
        ctx.textAlign = "center";
        ctx.fillStyle = pal.black;
        ctx.fillText(s.normPreToRef.toFixed(2), gx - barW / 2 - 3, baseY - hPre - 5);
        ctx.fillStyle = s.scheme === "FM" && s.belowFmThreshold ? pal.coral : pal.purple;
        ctx.fillText(s.normPostToRef.toFixed(2), gx + barW / 2 + 3, baseY - hPost - 5);
      });

      // Top Legend
      ctx.font = "600 10px 'JetBrains Mono', monospace";
      ctx.textAlign = "left";
      ctx.fillStyle = pal.blue;
      ctx.fillText("-- F = 1 Ref", padL, 18);
      ctx.textAlign = "right";
      const postLabel = "■ Post / Ref";
      const postW = ctx.measureText(postLabel).width;
      ctx.fillStyle = pal.purple;
      ctx.fillText(postLabel, w - padR, 18);
      ctx.fillStyle = pal.black;
      ctx.fillText("■ Pre / Ref", w - padR - postW - 14, 18);
    },
    [allSchemes, activeTab],
  );

  // 5. Canvas: Post-Detection Noise PSD over [-W, W] (Flat vs FM Parabolic f^2)
  useCanvasRedraw(
    postPsdCanvasRef,
    (ctx, w, h, pal) => {
      const padL = 56;
      const padR = 18;
      const padT = 32;
      const padB = 42;
      const plotW = w - padL - padR;
      const plotH = h - padT - padB;
      const baseY = padT + plotH;
      const centerX = padL + plotW / 2;

      const xFracs = [0, 0.25, 0.5, 0.75, 1];
      const yFracs = [0, 0.25, 0.5, 0.75, 1];
      drawWhiteGridBox(ctx, pal, {
        x: padL,
        y: padT,
        w: plotW,
        h: plotH,
        xTickPos: xFracs.map(f => padL + f * plotW),
        xTickLabels: [`-${messageBwKhz}k`, `-${(messageBwKhz / 2).toFixed(1)}k`, "0", `+${(messageBwKhz / 2).toFixed(1)}k`, `+${messageBwKhz}k`],
        yTickPos: yFracs.map(f => baseY - f * plotH),
        yTickLabels: yFracs.map(f => f.toFixed(2)),
        xLabel: "Baseband Frequency (Hz)",
        yLabel: "Normalized PSD S_no(f)",
      });

      const edgeFmScale = Math.min(0.95, 0.25 + 0.14 * deviationRatio);

      // AM / DSB-SC flat line at height 0.55
      const amY = baseY - 0.55 * plotH;
      ctx.strokeStyle = pal.coral;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(padL, amY);
      ctx.lineTo(w - padR, amY);
      ctx.stroke();

      // SSB flat line at height 0.275 in #0092ED
      const ssbY = baseY - 0.275 * plotH;
      ctx.save();
      ctx.strokeStyle = pal.blue;
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(padL, ssbY);
      ctx.lineTo(w - padR, ssbY);
      ctx.stroke();
      ctx.restore();

      // FM Parabolic f^2 curve + shaded area
      ctx.fillStyle = pal.purpleFill;
      ctx.beginPath();
      ctx.moveTo(padL, baseY);
      for (let i = 0; i <= 140; i++) {
        const u = -1 + (i / 140) * 2;
        const normH = edgeFmScale * u * u;
        const x = padL + (i / 140) * plotW;
        const y = baseY - normH * plotH;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(w - padR, baseY);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = pal.purple;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      for (let i = 0; i <= 140; i++) {
        const u = -1 + (i / 140) * 2;
        const normH = edgeFmScale * u * u;
        const x = padL + (i / 140) * plotW;
        const y = baseY - normH * plotH;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      // Center DC axis line
      ctx.strokeStyle = pal.axis;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(centerX, padT);
      ctx.lineTo(centerX, baseY);
      ctx.stroke();

      // Labels
      ctx.font = "600 10px 'JetBrains Mono', monospace";
      ctx.textAlign = "left";
      ctx.fillStyle = pal.coral;
      ctx.fillText("AM / DSB-SC: N₀ (Flat)", padL + 8, amY - 6);
      ctx.fillStyle = pal.blue;
      ctx.fillText("SSB: N₀ / 2", padL + 8, ssbY - 6);
      ctx.textAlign = "right";
      ctx.fillStyle = pal.purple;
      ctx.fillText("FM: N₀ f² / (2 P_R)", w - padR, 18);
    },
    [messageBwKhz, deviationRatio, activeTab],
  );

  // 6. Canvas: FM & AM Threshold Cliff (SNR_post dB vs SNR_ref dB)
  useCanvasRedraw(
    thresholdCanvasRef,
    (ctx, w, h, pal) => {
      const padL = 56;
      const padR = 20;
      const padT = 36;
      const padB = 42;
      const plotW = w - padL - padR;
      const plotH = h - padT - padB;
      const baseY = padT + plotH;

      const xMax = 50;
      const yMin = -15;
      const yMax = 75;
      const xOf = (db: number) => padL + (Math.max(0, Math.min(xMax, db)) / xMax) * plotW;
      const yOf = (db: number) =>
        baseY - ((Math.max(yMin, Math.min(yMax, db)) - yMin) / (yMax - yMin)) * plotH;

      // Shade below-threshold region
      const fmThresholdRefDb = Math.min(xMax, 10 + toDb(2 * (deviationRatio + 1)));
      ctx.fillStyle = pal.coralFill;
      ctx.fillRect(padL, padT, Math.max(0, xOf(fmThresholdRefDb) - padL), plotH);

      const xTicks = [0, 10, 20, 30, 40, 50];
      const yTicks = [-10, 10, 30, 50, 70];
      drawWhiteGridBox(ctx, pal, {
        x: padL,
        y: padT,
        w: plotW,
        h: plotH,
        xTickPos: xTicks.map(xOf),
        xTickLabels: xTicks.map(gx => `${gx}`),
        yTickPos: yTicks.map(yOf),
        yTickLabels: yTicks.map(gy => `${gy}`),
        xLabel: "Reference SNR (dB)",
        yLabel: "Post-Detection SNR (dB)",
        zeroY: yOf(0),
      });

      const drawCurve = (
        color: string,
        width: number,
        accessor: (pt: (typeof thresholdSweep)[number]) => number,
        dash?: number[],
      ) => {
        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        if (dash) ctx.setLineDash(dash);
        ctx.beginPath();
        thresholdSweep.forEach((pt, idx) => {
          const x = xOf(pt.snrRefDb);
          const y = yOf(accessor(pt));
          if (idx === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.stroke();
        ctx.restore();
      };

      // 1. FM Ideal Asymptote (dashed)
      drawCurve(pal.isDark ? "rgba(167, 139, 250, 0.5)" : "rgba(109, 40, 217, 0.42)", 1.6, pt => pt.fmAsymptoticDb, [5, 4]);
      // 2. Baseband / SSB / DSB-SC (F = 1) in #0092ED
      drawCurve(pal.blue, 2.0, pt => pt.basebandDb, [6, 3]);
      // 3. AM Envelope detector
      drawCurve(pal.black, 2.2, pt => pt.amEnvelopeDb);
      // 4. Realistic FM with Rice threshold cliff
      drawCurve(pal.purple, 2.8, pt => pt.fmDb);

      // Operating point marker
      const currentRefDb = activeSchemeMetrics.snrRefDb;
      const fmMetrics = allSchemes.find(s => s.scheme === "FM")!;
      if (currentRefDb >= 0 && currentRefDb <= xMax) {
        const opX = xOf(currentRefDb);
        ctx.save();
        ctx.strokeStyle = pal.axis;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(opX, padT);
        ctx.lineTo(opX, baseY);
        ctx.stroke();
        ctx.restore();

        // FM Operating dot with crisp white rim
        const opY = yOf(fmMetrics.snrPostDb);
        ctx.fillStyle = fmMetrics.belowFmThreshold ? pal.coral : pal.blue;
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(opX, opY, 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // Top inline legend strip (never overlaps high FM curve)
      ctx.font = "600 10px 'JetBrains Mono', monospace";
      let lx = padL;
      ctx.textAlign = "left";
      const leg1 = `— FM (D=${deviationRatio.toFixed(2)})`;
      ctx.fillStyle = pal.purple;
      ctx.fillText(leg1, lx, 19);
      lx += ctx.measureText(leg1).width + 14;

      const leg2 = "-- SSB/DSB (F=1)";
      ctx.fillStyle = pal.blue;
      ctx.fillText(leg2, lx, 19);
      lx += ctx.measureText(leg2).width + 14;

      ctx.fillStyle = pal.black;
      ctx.fillText(`— AM Env (μ=${amMu.toFixed(2)})`, lx, 19);

      // Threshold callout inside lower shaded region
      ctx.fillStyle = pal.coral;
      ctx.textAlign = "left";
      ctx.fillText(`FM Threshold ≈ ${fmThresholdRefDb.toFixed(1)} dB ref`, padL + 8, Math.min(baseY - 10, yOf(0) + 18));
    },
    [thresholdSweep, deviationRatio, amMu, activeSchemeMetrics.snrRefDb, allSchemes, activeTab],
  );

  const fmScheme = allSchemes.find(s => s.scheme === "FM")!;
  const amScheme = allSchemes.find(s => s.scheme === "AM")!;

  return (
    <div className="space-y-5 max-w-7xl mx-auto">
      <OpenEEUnderlineTabs
        tabs={[
          { id: "awgn", label: "AWGN Channel & Fidelity" },
          { id: "superhet", label: "Superheterodyne & SNR Chain" },
          { id: "modulation-fom", label: "AM / DSB-SC / SSB / FM Comparison" },
          { id: "threshold", label: "FM & Envelope Threshold Cliff" },
        ]}
        activeTab={activeTab}
        onChange={setActiveTab}
        ariaLabel="Chapter 4 noise performance sections"
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Controls Column (Tab-scoped and mirrored cleanly into the Parameters sidebar) */}
        <div className="lg:col-span-4 space-y-4">
          {/* Scenario Presets */}
          {(activeTab === "awgn" || activeTab === "modulation-fom" || activeTab === "threshold") && (
            <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-4 shadow-[var(--shadow-sm)] space-y-3">
              <h3 className="text-xs font-semibold text-[var(--ink)] flex items-center gap-1.5">
                <Sliders className="w-3.5 h-3.5 text-[var(--action)]" />
                Lecture Worked Benchmarks
              </h3>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => applyPreset("slide33-am")}
                  className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-[var(--border)] bg-[var(--raised)] hover:border-[var(--action)] text-[var(--ink)] cursor-pointer"
                >
                  Slide 33: AM (μ = 1)
                </button>
                <button
                  type="button"
                  onClick={() => applyPreset("slide34-dsb-ssb")}
                  className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-[var(--border)] bg-[var(--raised)] hover:border-[var(--action)] text-[var(--ink)] cursor-pointer"
                >
                  Slide 34: DSB vs SSB
                </button>
                <button
                  type="button"
                  onClick={() => applyPreset("slide30-fm")}
                  className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-[var(--border)] bg-[var(--raised)] hover:border-[var(--action)] text-[var(--ink)] cursor-pointer"
                >
                  Slide 30: FM (D = 2)
                </button>
                <button
                  type="button"
                  onClick={() => applyPreset("wideband-fm")}
                  className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-[var(--border)] bg-[var(--raised)] hover:border-[var(--action)] text-[var(--ink)] cursor-pointer"
                >
                  Wideband FM (D = 5)
                </button>
                <button
                  type="button"
                  onClick={() => applyPreset("threshold-cliff")}
                  className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-[var(--border)] bg-[var(--raised)] hover:border-[var(--action)] text-[var(--ink)] cursor-pointer"
                >
                  FM Threshold Cliff
                </button>
                <button
                  type="button"
                  onClick={() => setSeed(s => (s * 1103515245 + 12345) & 0x7fffffff)}
                  className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-[var(--border)] bg-[var(--raised)] hover:border-[var(--action)] text-[var(--ink)] cursor-pointer"
                >
                  Re-seed AWGN Trial
                </button>
              </div>
            </div>
          )}

          {/* Superheterodyne Receiver Controls */}
          {activeTab === "superhet" && (
            <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-4 shadow-[var(--shadow-sm)] space-y-4">
              <h3 className="text-sm font-semibold text-[var(--ink)] pb-2 border-b border-[var(--border)]">
                Superheterodyne LO &amp; IF Tuning
              </h3>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-[var(--muted)]">Selected RF Carrier f_c (kHz):</span>
                  <span className="font-mono font-semibold text-[var(--ink)] tabular-nums">
                    {fcKhz} kHz
                  </span>
                </div>
                <input
                  type="range"
                  data-ai="carrier frequency" data-unit="kHz"
                  min="530"
                  max="1700"
                  step="10"
                  value={fcKhz}
                  aria-label="RF Carrier Frequency fc (kHz)"
                  onChange={e => setFcKhz(parseInt(e.target.value, 10))}
                  className="studio-slider w-full cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-[var(--muted)]">Local Oscillator f_LO (kHz):</span>
                  <span className="font-mono font-semibold text-[var(--action)] tabular-nums">
                    {fLoKhz} kHz
                  </span>
                </div>
                <input
                  type="range"
                  data-ai="local oscillator frequency" data-unit="kHz"
                  min="900"
                  max="2400"
                  step="5"
                  value={fLoKhz}
                  aria-label="Local Oscillator Frequency fLO (kHz)"
                  onChange={e => setFLoKhz(parseInt(e.target.value, 10))}
                  className="studio-slider w-full cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-[var(--muted)]">Fixed IF Filter f_IF (kHz):</span>
                  <span className="font-mono font-semibold text-[var(--ink)] tabular-nums">
                    {fIfKhz} kHz
                  </span>
                </div>
                <input
                  type="range"
                  data-ai="intermediate frequency" data-unit="kHz"
                  min="250"
                  max="600"
                  step="5"
                  value={fIfKhz}
                  aria-label="Fixed IF Center Frequency fIF (kHz)"
                  onChange={e => setFIfKhz(parseInt(e.target.value, 10))}
                  className="studio-slider w-full cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-[var(--muted)]">LO Tank Inductance L (µH):</span>
                  <span className="font-mono font-semibold text-[var(--ink)] tabular-nums">
                    {oscInductanceUh} µH
                  </span>
                </div>
                <input
                  type="range"
                  data-ai="inductance" data-unit="uH"
                  min="20"
                  max="250"
                  step="5"
                  value={oscInductanceUh}
                  aria-label="LO Tank Inductance L (uH)"
                  onChange={e => setOscInductanceUh(parseInt(e.target.value, 10))}
                  className="studio-slider w-full cursor-pointer"
                />
              </div>

              <button
                type="button"
                onClick={() => setFLoKhz(fcKhz + fIfKhz)}
                className="w-full py-1.5 text-xs font-semibold rounded-lg border border-[var(--border)] bg-[var(--raised)] hover:border-[var(--action)] text-[var(--ink)] cursor-pointer"
              >
                Auto-Track High-Side LO (fc + fIF)
              </button>
            </div>
          )}

          {/* Analog Modulation & Deviation */}
          {(activeTab === "modulation-fom" || activeTab === "threshold" || activeTab === "superhet") && (
            <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-4 shadow-[var(--shadow-sm)] space-y-4">
              <h3 className="text-sm font-semibold text-[var(--ink)] pb-2 border-b border-[var(--border)]">
                Modulation Index &amp; Scheme
              </h3>

              <div>
                <span className="text-xs text-[var(--muted)] block mb-1.5">Active Demodulator Scheme</span>
                <div className="grid grid-cols-4 gap-1.5">
                  {(["AM", "DSB-SC", "SSB", "FM"] as AnalogSchemeId[]).map(sc => (
                    <button
                      key={sc}
                      type="button"
                      onClick={() => setScheme(sc)}
                      className={`py-1.5 text-xs font-semibold rounded-lg border cursor-pointer ${
                        scheme === sc
                          ? "bg-[var(--action)] text-[var(--on-action)] border-[var(--action)]"
                          : "bg-[var(--raised)] border-[var(--border)] text-[var(--muted)]"
                      }`}
                    >
                      {sc}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-[var(--muted)]">AM Modulation Index μ:</span>
                  <span className="font-mono font-semibold text-[var(--ink)] tabular-nums">
                    {amMu.toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  data-ai="modulation index"
                  min="0.1"
                  max="1.0"
                  step="0.05"
                  value={amMu}
                  aria-label="AM Modulation Index mu"
                  onChange={e => setAmMu(parseFloat(e.target.value))}
                  className="studio-slider w-full cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-[var(--muted)]">FM Peak Deviation Δf (kHz):</span>
                  <span className="font-mono font-semibold text-[var(--action)] tabular-nums">
                    {fmDeltaFKhz.toFixed(1)} kHz (D = {deviationRatio.toFixed(2)})
                  </span>
                </div>
                <input
                  type="range"
                  data-ai="frequency deviation" data-unit="kHz"
                  min="1"
                  max="80"
                  step="1"
                  value={fmDeltaFKhz}
                  aria-label="FM Peak Deviation Delta f (kHz)"
                  onChange={e => setFmDeltaFKhz(parseFloat(e.target.value))}
                  className="studio-slider w-full cursor-pointer"
                />
              </div>
            </div>
          )}

          {/* AWGN Channel & Link Parameters */}
          <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-4 shadow-[var(--shadow-sm)] space-y-4">
            <h3 className="text-sm font-semibold text-[var(--ink)] pb-2 border-b border-[var(--border)]">
              Channel &amp; Noise Power (N₀, Bₜ)
            </h3>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-[var(--muted)]">Received Power Pʀ (dBm):</span>
                <span className="font-mono font-semibold text-[var(--action)] tabular-nums">
                  {prDbm.toFixed(1)} dBm ({formatEngineeringWatts(prMw * 1e-3)})
                </span>
              </div>
              <input
                type="range"
                data-ai="received power" data-unit="dBm"
                min="-55"
                max="10"
                step="0.5"
                value={prDbm}
                aria-label="Received Signal Power PR (dBm)"
                onChange={e => setPrDbm(parseFloat(e.target.value))}
                className="studio-slider w-full cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-[var(--muted)]">Noise Density N₀ (pW/Hz):</span>
                <span className="font-mono font-semibold text-[var(--ink)] tabular-nums">
                  {n0PwPerHz.toFixed(2)} pW/Hz
                </span>
              </div>
              <input
                type="range"
                data-ai="noise density" data-unit="pW/Hz"
                min="0.2"
                max="20"
                step="0.2"
                value={n0PwPerHz}
                aria-label="Noise PSD Parameter N0 (pW/Hz)"
                onChange={e => setN0PwPerHz(parseFloat(e.target.value))}
                className="studio-slider w-full cursor-pointer"
              />
            </div>

            {(activeTab === "awgn" || activeTab === "modulation-fom") && (
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-[var(--muted)]">Channel Attenuation α:</span>
                  <span className="font-mono font-semibold text-[var(--ink)] tabular-nums">
                    {alpha.toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  data-ai="attenuation"
                  min="0.1"
                  max="1.0"
                  step="0.05"
                  value={alpha}
                  aria-label="Channel Amplitude Attenuation alpha"
                  onChange={e => setAlpha(parseFloat(e.target.value))}
                  className="studio-slider w-full cursor-pointer"
                />
              </div>
            )}

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-[var(--muted)]">Message Bandwidth W (kHz):</span>
                <span className="font-mono font-semibold text-[var(--ink)] tabular-nums">
                  {messageBwKhz.toFixed(1)} kHz
                </span>
              </div>
              <input
                type="range"
                data-ai="message bandwidth" data-unit="kHz"
                min="1"
                max="20"
                step="0.5"
                value={messageBwKhz}
                aria-label="Baseband Message Bandwidth W (kHz)"
                onChange={e => setMessageBwKhz(parseFloat(e.target.value))}
                className="studio-slider w-full cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-[var(--muted)]">RF / IF Noise Bandwidth Bₜ (kHz):</span>
                <span className="font-mono font-semibold text-[var(--ink)] tabular-nums">
                  {ifBandwidthKhz.toFixed(1)} kHz
                </span>
              </div>
              <input
                type="range"
                data-ai="filter bandwidth" data-unit="kHz"
                min="1"
                max="200"
                step="1"
                value={ifBandwidthKhz}
                aria-label="IF Filter Bandwidth BT (kHz)"
                onChange={e => setIfBandwidthKhz(parseFloat(e.target.value))}
                className="studio-slider w-full cursor-pointer"
              />
            </div>

            {activeTab === "awgn" && (
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-[var(--muted)]">Test Tone Frequency fₘ (Hz):</span>
                  <span className="font-mono font-semibold text-[var(--ink)] tabular-nums">
                    {messageFreqHz} Hz
                  </span>
                </div>
                <input
                  type="range"
                  data-ai="message frequency" data-unit="Hz"
                  min="500"
                  max="4000"
                  step="250"
                  value={messageFreqHz}
                  aria-label="Test Tone Frequency fm (Hz)"
                  onChange={e => setMessageFreqHz(parseInt(e.target.value, 10))}
                  className="studio-slider w-full cursor-pointer"
                />
              </div>
            )}
          </div>
        </div>

        {/* Visualizers Column */}
        <div className="lg:col-span-8 space-y-5">
          {/* Adaptive Top Control & Telemetry Strip (mirrors Signals & Euler Identity top bar) */}
          <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl px-4 py-3 shadow-[var(--shadow-sm)] flex flex-wrap items-center justify-between gap-3">
            {activeTab === "awgn" && (
              <>
                <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                  <span className="text-xs font-semibold text-[var(--muted)] mr-1 whitespace-nowrap">
                    Channel Preset:
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setAlpha(1.0);
                      setPrDbm(-20);
                      setN0PwPerHz(1.0);
                      setIfBandwidthKhz(10);
                    }}
                    className="px-2.5 py-1 rounded-lg text-xs font-semibold border border-[var(--border)] bg-[var(--raised)] text-[var(--ink)] hover:border-[#0092ED] cursor-pointer whitespace-nowrap"
                  >
                    Clean (20 dB)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAlpha(1.0);
                      setPrDbm(-40);
                      setN0PwPerHz(1.0);
                      setIfBandwidthKhz(10);
                    }}
                    className="px-2.5 py-1 rounded-lg text-xs font-semibold border border-[var(--border)] bg-[var(--raised)] text-[var(--ink)] hover:border-[#F45058] cursor-pointer whitespace-nowrap"
                  >
                    Noisy (0 dB)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAlpha(0.5);
                      setPrDbm(-30);
                      setN0PwPerHz(1.0);
                      setIfBandwidthKhz(10);
                    }}
                    className="px-2.5 py-1 rounded-lg text-xs font-semibold border border-[var(--border)] bg-[var(--raised)] text-[var(--ink)] hover:border-[#6d28d9] cursor-pointer whitespace-nowrap"
                  >
                    Faded (α=0.5)
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPreset("slide33-am")}
                    className="px-2.5 py-1 rounded-lg text-xs font-semibold border border-[var(--border)] bg-[var(--raised)] text-[var(--ink)] hover:border-[var(--action)] cursor-pointer whitespace-nowrap"
                  >
                    Slide 33 (50 dB)
                  </button>
                  <button
                    type="button"
                    onClick={() => setSeed(s => (s * 1103515245 + 12345) & 0x7fffffff)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold bg-[var(--action)] text-[var(--on-action)] hover:opacity-90 cursor-pointer whitespace-nowrap"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>New Trial</span>
                  </button>
                </div>

                <div className="inline-flex flex-wrap items-center gap-x-2.5 gap-y-1 px-3.5 py-1.5 rounded-2xl bg-[#141417] border border-white/10 shadow-xs text-xs font-mono tabular-nums text-white/70">
                  <span>
                    α = <strong className="text-white">{alpha.toFixed(2)}</strong>
                  </span>
                  <span aria-hidden="true" className="text-white/35">·</span>
                  <span>
                    P<sub>n</sub> = <strong className="text-[#0092ED]">{formatEngineeringWatts(awgnResult.noisePowerMw * 1e-3)}</strong>
                  </span>
                  <span aria-hidden="true" className="text-white/35">·</span>
                  <span>
                    σ̂ = <strong className="text-[#a78bfa]">{awgnResult.sigma.toFixed(3)}</strong>
                  </span>
                  <span aria-hidden="true" className="text-white/35">·</span>
                  <span className={`font-semibold whitespace-nowrap ${awgnResult.snrDb >= 10 ? "text-[#0092ED]" : "text-[#F45058]"}`}>
                    SNR = {awgnResult.snrDb.toFixed(2)} dB
                  </span>
                </div>
              </>
            )}

            {activeTab === "superhet" && (
              <>
                <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                  <span className="text-xs font-semibold text-[var(--muted)] mr-1 whitespace-nowrap">
                    Station Tuning:
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setFcKhz(1000);
                      setFLoKhz(1455);
                      setFIfKhz(455);
                    }}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold border cursor-pointer whitespace-nowrap ${
                      fcKhz === 1000 && superhetResult.isTunedToIf
                        ? "bg-[var(--action)] text-[var(--on-action)] border-[var(--action)]"
                        : "bg-[var(--raised)] border-[var(--border)] text-[var(--ink)] hover:border-[#0092ED]"
                    }`}
                  >
                    1000 kHz
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setFcKhz(1200);
                      setFLoKhz(1655);
                      setFIfKhz(455);
                    }}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold border cursor-pointer whitespace-nowrap ${
                      fcKhz === 1200 && superhetResult.isTunedToIf
                        ? "bg-[var(--action)] text-[var(--on-action)] border-[var(--action)]"
                        : "bg-[var(--raised)] border-[var(--border)] text-[var(--ink)] hover:border-[#0092ED]"
                    }`}
                  >
                    1200 kHz
                  </button>
                  <button
                    type="button"
                    onClick={() => setFLoKhz(fcKhz + fIfKhz)}
                    className="px-2.5 py-1 rounded-lg text-xs font-semibold border border-[var(--border)] bg-[var(--raised)] text-[#0092ED] hover:border-[#0092ED] cursor-pointer whitespace-nowrap"
                  >
                    Auto-Track LO
                  </button>
                </div>

                <div className="inline-flex flex-wrap items-center gap-x-2.5 gap-y-1 px-3.5 py-1.5 rounded-2xl bg-[#141417] border border-white/10 shadow-xs text-xs font-mono tabular-nums text-white/70">
                  <span className={`font-semibold whitespace-nowrap ${superhetResult.isTunedToIf ? "text-[#0092ED]" : "text-[#F45058]"}`}>
                    {superhetResult.isTunedToIf ? "● IF Locked" : "▲ Off-Tune"}
                  </span>
                  <span aria-hidden="true" className="text-white/35">·</span>
                  <span>
                    |f<sub>c</sub>−f<sub>LO</sub>| = <strong className="text-white">{superhetResult.diffFreqKhz} kHz</strong>
                  </span>
                  <span aria-hidden="true" className="text-white/35">·</span>
                  <span>
                    C = <strong className="text-[#0092ED]">{superhetResult.tuningCapPf.toFixed(1)} pF</strong>
                  </span>
                  <span aria-hidden="true" className="text-white/35">·</span>
                  <span>
                    SNR<sub>post</sub> = <strong className="text-[#a78bfa]">{superhetResult.snrPostDb.toFixed(2)} dB</strong>
                  </span>
                </div>
              </>
            )}

            {(activeTab === "modulation-fom" || activeTab === "threshold") && (
              <>
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <span className="text-xs font-semibold text-[var(--muted)] whitespace-nowrap">
                    Scheme:
                  </span>
                  <div className="flex items-center bg-[var(--raised)] p-0.5 rounded-lg border border-[var(--border)]">
                    {(["AM", "DSB-SC", "SSB", "FM"] as AnalogSchemeId[]).map(sc => (
                      <button
                        key={sc}
                        type="button"
                        onClick={() => setScheme(sc)}
                        className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                          scheme === sc
                            ? "bg-[var(--action)] text-[var(--on-action)] shadow-2xs"
                            : "text-[var(--muted)] hover:text-[var(--ink)]"
                        }`}
                      >
                        {sc}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="inline-flex flex-wrap items-center gap-x-2.5 gap-y-1 px-3.5 py-1.5 rounded-2xl bg-[#141417] border border-white/10 shadow-xs text-xs font-mono tabular-nums text-white/70">
                  <span>
                    SNR<sub>pre</sub>:{" "}
                    <strong className="text-white">{activeSchemeMetrics.snrPreDb.toFixed(2)} dB</strong>
                  </span>
                  <span aria-hidden="true" className="text-white/35">·</span>
                  <span>
                    SNR<sub>post</sub>:{" "}
                    <strong className="text-[#a78bfa]">
                      {activeSchemeMetrics.snrPostDb.toFixed(2)} dB
                    </strong>
                  </span>
                  <span aria-hidden="true" className="text-white/35">·</span>
                  <span>
                    SNR<sub>ref</sub>:{" "}
                    <strong className="text-white">{activeSchemeMetrics.snrRefDb.toFixed(2)} dB</strong>
                  </span>
                  <span aria-hidden="true" className="text-white/35">·</span>
                  <span
                    className={`font-semibold whitespace-nowrap ${
                      activeSchemeMetrics.fomLinear >= 1 ? "text-[#0092ED]" : "text-[#F45058]"
                    }`}
                  >
                    F = {activeSchemeMetrics.fomLinear.toFixed(2)} ({activeSchemeMetrics.fomDb >= 0 ? "+" : ""}
                    {activeSchemeMetrics.fomDb.toFixed(2)} dB)
                  </span>
                </div>
              </>
            )}
          </div>

          {/* TAB 1: AWGN CHANNEL & FIDELITY */}
          {activeTab === "awgn" && (
            <>
              {/* Interactive Channel Impairment Diagram */}
              <SimCard
                simId="awgn-block"
                icon={<Activity className="w-4 h-4 text-[#0092ED]" />}
                title="Communication Channel Model: r(t) = α s(t) + w(t)"
                headerRight={
                  <span className="inline-flex items-center px-3 py-1 rounded-2xl bg-[#141417] border border-white/10 text-xs font-mono font-semibold text-[#0092ED] tabular-nums">
                    Pn = N₀ Bₜ = {formatEngineeringWatts(awgnResult.noisePowerMw * 1e-3)}
                  </span>
                }
              >
                <svg
                  viewBox="0 0 760 175"
                  className="no-dark-invert w-full h-auto block select-none"
                  role="img"
                  aria-label="Communication channel attenuation and additive white Gaussian noise block diagram"
                >
                  <defs>
                    <pattern id="ch4-grid-awgn" width="38" height="35" patternUnits="userSpaceOnUse">
                      <path
                        d="M 38 0 L 0 0 0 35"
                        fill="none"
                        stroke={isDark ? "rgba(255,255,255,0.10)" : "#ffffff"}
                        strokeWidth="1"
                      />
                    </pattern>
                    <marker id="ch4-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                      <path d="M 0 1 L 10 5 L 0 9 z" fill={isDark ? "#d4d4d8" : "#334155"} />
                    </marker>
                  </defs>
                  <rect x="0" y="0" width="760" height="175" fill="url(#ch4-grid-awgn)" />
                  {/* Dashed Channel Enclosure */}
                  <rect
                    x="220"
                    y="14"
                    width="320"
                    height="148"
                    rx="12"
                    fill="none"
                    stroke={isDark ? "rgba(255,255,255,0.28)" : "rgba(15,23,42,0.26)"}
                    strokeDasharray="6 4"
                    strokeWidth="1.4"
                  />
                  <text x="380" y="31" textAnchor="middle" fill={isDark ? "#d4d4d8" : "#334155"} fontSize="11" fontWeight="600">
                    AWGN Communication Channel (Bₜ = {ifBandwidthKhz.toFixed(1)} kHz)
                  </text>

                  {/* Boxes */}
                  <rect x="26" y="54" width="150" height="44" rx="8" fill={isDark ? "#222328" : "#ffffff"} stroke={isDark ? "#71717a" : "#334155"} strokeWidth="1.6" />
                  <text x="101" y="74" textAnchor="middle" fill={isDark ? "#f4f4f6" : "#0f172a"} fontSize="12" fontWeight="600">Transmitted s(t)</text>
                  <text x="101" y="90" textAnchor="middle" fill={isDark ? "#a1a1aa" : "#475569"} fontSize="10">Ps = {formatEngineeringWatts(prMw * 1e-3)}</text>

                  <rect x="252" y="54" width="112" height="44" rx="8" fill={isDark ? "#222328" : "#ffffff"} stroke="#0092ED" strokeWidth="1.6" />
                  <text x="308" y="74" textAnchor="middle" fill={isDark ? "#f4f4f6" : "#0f172a"} fontSize="12" fontWeight="600">Gain α</text>
                  <text x="308" y="90" textAnchor="middle" fill="#0092ED" fontSize="10" fontWeight="700">α = {alpha.toFixed(2)}</text>

                  <circle cx="458" cy="76" r="19" fill={isDark ? "#222328" : "#ffffff"} stroke="#6d28d9" strokeWidth="1.8" />
                  <text x="458" y="81" textAnchor="middle" fill={isDark ? "#a78bfa" : "#6d28d9"} fontSize="18" fontWeight="700">+</text>

                  <rect x="394" y="114" width="128" height="38" rx="8" fill={isDark ? "#222328" : "#ffffff"} stroke="#F45058" strokeWidth="1.6" />
                  <text x="458" y="131" textAnchor="middle" fill={isDark ? "#f4f4f6" : "#0f172a"} fontSize="11.5" fontWeight="600">AWGN Noise w(t)</text>
                  <text x="458" y="145" textAnchor="middle" fill="#F45058" fontSize="9.5" fontWeight="600">N₀ = {n0PwPerHz.toFixed(1)} pW/Hz</text>

                  <rect x="584" y="54" width="150" height="44" rx="8" fill={isDark ? "#222328" : "#ffffff"} stroke="#6d28d9" strokeWidth="1.6" />
                  <text x="659" y="74" textAnchor="middle" fill={isDark ? "#f4f4f6" : "#0f172a"} fontSize="12" fontWeight="600">Received r(t)</text>
                  <text x="659" y="90" textAnchor="middle" fill={awgnResult.snrDb >= 10 ? "#0092ED" : "#F45058"} fontSize="10.5" fontWeight="700">SNR = {awgnResult.snrDb.toFixed(2)} dB</text>

                  {/* Connections */}
                  <g fill="none" stroke={isDark ? "#d4d4d8" : "#334155"} strokeOpacity="0.72" strokeWidth="1.6">
                    <line x1="176" y1="76" x2="246" y2="76" markerEnd="url(#ch4-arrow)" />
                    <line x1="364" y1="76" x2="434" y2="76" markerEnd="url(#ch4-arrow)" />
                    <line x1="458" y1="114" x2="458" y2="99" markerEnd="url(#ch4-arrow)" />
                    <line x1="477" y1="76" x2="578" y2="76" markerEnd="url(#ch4-arrow)" />
                  </g>
                </svg>
              </SimCard>

              {/* Dual Distribution + PSD Card */}
              <SimCard
                simId="awgn-pdf-psd"
                title="Gaussian Statistics & Bandlimited White Noise Spectrum"
                headerRight={
                  <span className="inline-flex flex-wrap items-center gap-x-1.5 px-3 py-1 rounded-2xl bg-[#141417] border border-white/10 text-xs font-mono text-white/70 tabular-nums">
                    μ̂ = <strong className="text-white">{awgnResult.empiricalMean.toFixed(3)}</strong> <span className="text-white/35">·</span>{" "}
                    SNR = <strong className="text-[#0092ED]">{awgnResult.snrLinear.toExponential(2)}</strong>
                  </span>
                }
              >
                <canvas
                  ref={awgnDistPsdCanvasRef}
                  data-height="265"
                  className="no-dark-invert block w-full"
                  aria-label="Gaussian amplitude histogram and two-sided bandlimited AWGN PSD"
                />
              </SimCard>

              {/* Oscilloscope Waveform Fidelity */}
              <SimCard
                simId="awgn-scope"
                title="SNR & Time-Domain Waveform Fidelity"
                headerRight={
                  <span className="inline-flex items-center px-3 py-1 rounded-2xl bg-[#141417] border border-white/10 text-xs font-mono font-semibold text-[#0092ED] tabular-nums">
                    0 dB: Pₛ = Pₙ · 10 dB: 10× · 20 dB: 100×
                  </span>
                }
              >
                <canvas
                  ref={awgnWaveCanvasRef}
                  data-height="245"
                  className="no-dark-invert block w-full"
                  aria-label="Clean versus AWGN-corrupted time waveform fidelity"
                />
              </SimCard>
            </>
          )}

          {/* TAB 2: SUPERHETERODYNE RECEIVER & SNR CHAIN */}
          {activeTab === "superhet" && (
            <>
              {/* Superheterodyne Receiver Block Chain */}
              <SimCard
                simId="superhet-chain"
                icon={<Radio className="w-4 h-4 text-[#0092ED]" />}
                title="Superheterodyne Receiver Architecture & Pre-/Post-Detection SNR"
                headerRight={
                  <span className="inline-flex flex-wrap items-center gap-x-1.5 px-3 py-1 rounded-2xl bg-[#141417] border border-white/10 text-xs font-mono text-white/70 tabular-nums">
                    |f<sub>c</sub>−f<sub>LO</sub>| = <strong className="text-white">{superhetResult.diffFreqKhz} kHz</strong> <span className="text-white/35">·</span>{" "}
                    C = <strong className="text-[#0092ED]">{superhetResult.tuningCapPf.toFixed(1)} pF</strong>
                  </span>
                }
              >
                <svg
                  viewBox="0 0 820 198"
                  className="no-dark-invert w-full h-auto block select-none"
                  role="img"
                  aria-label="Superheterodyne receiver block diagram showing RF filter, mixer, tunable LO, IF filter, demodulator, and baseband LPF"
                >
                  <defs>
                    <pattern id="ch4-grid-superhet" width="41" height="39.6" patternUnits="userSpaceOnUse">
                      <path
                        d="M 41 0 L 0 0 0 39.6"
                        fill="none"
                        stroke={isDark ? "rgba(255,255,255,0.10)" : "#ffffff"}
                        strokeWidth="1"
                      />
                    </pattern>
                    <marker id="sh-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                      <path d="M 0 1 L 10 5 L 0 9 z" fill={isDark ? "#d4d4d8" : "#334155"} />
                    </marker>
                  </defs>
                  <rect x="0" y="0" width="820" height="198" fill="url(#ch4-grid-superhet)" />

                  {/* Top Stages */}
                  <rect x="20" y="24" width="124" height="50" rx="8" fill={isDark ? "#222328" : "#ffffff"} stroke={isDark ? "#71717a" : "#334155"} strokeWidth="1.6" />
                  <text x="82" y="45" textAnchor="middle" fill={isDark ? "#f4f4f6" : "#0f172a"} fontSize="11.5" fontWeight="600">RF Filter</text>
                  <text x="82" y="61" textAnchor="middle" fill={isDark ? "#a1a1aa" : "#475569"} fontSize="9.5">fc = {fcKhz} kHz</text>

                  <rect x="176" y="24" width="124" height="50" rx="8" fill={isDark ? "#222328" : "#ffffff"} stroke="#6d28d9" strokeWidth="1.6" />
                  <text x="238" y="45" textAnchor="middle" fill={isDark ? "#f4f4f6" : "#0f172a"} fontSize="11.5" fontWeight="600">Mixer</text>
                  <text x="238" y="61" textAnchor="middle" fill={isDark ? "#a1a1aa" : "#475569"} fontSize="9.5">2 cos(2πf_LO t)</text>

                  <rect x="336" y="24" width="140" height="50" rx="8" fill={isDark ? "#222328" : "#ffffff"} stroke="#6d28d9" strokeWidth="1.8" />
                  <text x="406" y="45" textAnchor="middle" fill={isDark ? "#f4f4f6" : "#0f172a"} fontSize="11.5" fontWeight="600">Fixed IF Filter</text>
                  <text x="406" y="61" textAnchor="middle" fill={isDark ? "#a78bfa" : "#6d28d9"} fontSize="9.5" fontWeight="600">fIF={fIfKhz} kHz · BT={ifBandwidthKhz}k</text>

                  <rect x="520" y="24" width="132" height="50" rx="8" fill={isDark ? "#222328" : "#ffffff"} stroke="#0092ED" strokeWidth="1.6" />
                  <text x="586" y="45" textAnchor="middle" fill={isDark ? "#f4f4f6" : "#0f172a"} fontSize="11.5" fontWeight="600">Demodulator</text>
                  <text x="586" y="61" textAnchor="middle" fill="#0092ED" fontSize="9.5" fontWeight="600">Mode: {scheme}</text>

                  <rect x="680" y="24" width="122" height="50" rx="8" fill={isDark ? "#222328" : "#ffffff"} stroke="#0092ED" strokeWidth="1.6" />
                  <text x="741" y="45" textAnchor="middle" fill={isDark ? "#f4f4f6" : "#0f172a"} fontSize="11.5" fontWeight="600">Baseband LPF</text>
                  <text x="741" y="61" textAnchor="middle" fill="#0092ED" fontSize="9.5" fontWeight="600">BW W = {messageBwKhz} kHz</text>

                  {/* Tunable LC Oscillator */}
                  <rect x="172" y="122" width="132" height="54" rx="8" fill={isDark ? "#222328" : "#ffffff"} stroke="#F45058" strokeWidth="1.6" />
                  <text x="238" y="142" textAnchor="middle" fill={isDark ? "#f4f4f6" : "#0f172a"} fontSize="11" fontWeight="600">Tunable LO (LC)</text>
                  <text x="238" y="157" textAnchor="middle" fill="#F45058" fontSize="9.5" fontWeight="600">fLO = {fLoKhz} kHz</text>
                  <text x="238" y="170" textAnchor="middle" fill={isDark ? "#a1a1aa" : "#475569"} fontSize="9">C = {superhetResult.tuningCapPf.toFixed(1)} pF</text>

                  {/* Connections */}
                  <g fill="none" stroke={isDark ? "#d4d4d8" : "#334155"} strokeOpacity="0.72" strokeWidth="1.6">
                    <line x1="144" y1="49" x2="170" y2="49" markerEnd="url(#sh-arrow)" />
                    <line x1="300" y1="49" x2="330" y2="49" markerEnd="url(#sh-arrow)" />
                    <line x1="476" y1="49" x2="514" y2="49" markerEnd="url(#sh-arrow)" />
                    <line x1="652" y1="49" x2="674" y2="49" markerEnd="url(#sh-arrow)" />
                    <line x1="238" y1="122" x2="238" y2="80" markerEnd="url(#sh-arrow)" />
                  </g>

                  {/* Pre and Post Detection Probe Annotations */}
                  <circle cx="497" cy="49" r="4" fill="#6d28d9" />
                  <line x1="497" y1="53" x2="497" y2="128" stroke="#6d28d9" strokeDasharray="3 3" strokeWidth="1.2" />
                  <text x="497" y="144" textAnchor="middle" fill={isDark ? "#a78bfa" : "#6d28d9"} fontSize="10.5" fontWeight="700">Pre-Detection SNR</text>
                  <text x="497" y="160" textAnchor="middle" fill={isDark ? "#f4f4f6" : "#0f172a"} fontSize="11" fontWeight="700">{superhetResult.snrPreDb.toFixed(2)} dB</text>

                  <circle cx="741" cy="74" r="4" fill="#0092ED" />
                  <line x1="741" y1="78" x2="741" y2="128" stroke="#0092ED" strokeDasharray="3 3" strokeWidth="1.2" />
                  <text x="741" y="144" textAnchor="middle" fill="#0092ED" fontSize="10.5" fontWeight="700">Post-Detection SNR</text>
                  <text x="741" y="160" textAnchor="middle" fill={isDark ? "#f4f4f6" : "#0f172a"} fontSize="11" fontWeight="700">{superhetResult.snrPostDb.toFixed(2)} dB</text>
                </svg>
              </SimCard>

              {/* Frequency Conversion Spectral View Canvas */}
              <SimCard
                simId="superhet-spectrum"
                title="Frequency Conversion by Mixing: Spectral View"
                headerRight={
                  <span className="inline-flex flex-wrap items-center gap-x-1.5 px-3 py-1 rounded-2xl bg-[#141417] border border-white/10 text-xs font-mono text-white/70 tabular-nums">
                    f<sub>sum</sub> = <strong className="text-white">{superhetResult.sumFreqKhz} kHz</strong> <span className="text-white/35">·</span>{" "}
                    f<sub>diff</sub> = <strong className="text-[#0092ED]">{superhetResult.diffFreqKhz} kHz</strong>
                  </span>
                }
              >
                <canvas
                  ref={superhetSpecCanvasRef}
                  data-height="270"
                  className="no-dark-invert block w-full"
                  aria-label="RF input, mixer difference and sum output, and fixed IF filter output spectrum"
                />
              </SimCard>
            </>
          )}

          {/* TAB 3: ANALOG MODULATION COMPARISON & FOM */}
          {activeTab === "modulation-fom" && (
            <>
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
                {/* Bar Chart: Pre vs Post SNR Normalized (Slide 31) */}
                <SimCard
                  simId="snr-comparison-bars"
                  icon={<BarChart3 className="w-4 h-4 text-[#0092ED]" />}
                  title="Pre- & Post-Detection SNR Comparison"
                  headerRight={
                    <span className="inline-flex items-center px-3 py-1 rounded-2xl bg-[#141417] border border-white/10 text-xs font-mono font-semibold text-[#0092ED]">
                      Normalized to Baseband
                    </span>
                  }
                >
                  <canvas
                    ref={snrBarsCanvasRef}
                    data-height="260"
                    className="no-dark-invert block w-full"
                    aria-label="Pre and post detection normalized SNR bar chart across AM, DSB-SC, SSB, and FM"
                  />
                </SimCard>

                {/* Output Noise PSD Shaping (Flat vs FM Parabolic) */}
                <SimCard
                  simId="output-noise-psd"
                  title="Demodulator Noise Shaping: Flat vs. FM Parabolic (f²)"
                  headerRight={
                    <span className="inline-flex items-center px-3 py-1 rounded-2xl bg-[#141417] border border-white/10 text-xs font-mono font-semibold text-[#0092ED]">
                      [−W, +W] Baseband
                    </span>
                  }
                >
                  <canvas
                    ref={postPsdCanvasRef}
                    data-height="260"
                    className="no-dark-invert block w-full"
                    aria-label="Baseband output noise PSD showing flat AM/DSB/SSB vs parabolic FM noise"
                  />
                </SimCard>
              </div>

              {/* Conventional AM Carrier vs Sideband Split + Engineering Comparison Table */}
              <div className="openee-sim-shell">
                <div className="openee-visual-card bg-[var(--panel)] border border-[var(--border)] rounded-xl p-4 sm:p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[var(--border)]">
                    <h3 className="text-sm font-bold text-[var(--ink)] tracking-tight">
                      Engineering Comparison &amp; AM Carrier Power Split (μ = {amMu.toFixed(2)})
                    </h3>
                    <span className="inline-flex flex-wrap items-center px-3 py-1 rounded-2xl bg-[#141417] border border-white/10 text-xs font-mono text-[#0092ED] font-semibold tabular-nums">
                      F<sub>AM</sub> = {(amScheme.fomLinear * 100).toFixed(1)}% ({amScheme.fomDb.toFixed(2)} dB) · Carrier wastes{" "}
                      {((1 / (1 + (amMu * amMu) / 2)) * 100).toFixed(1)}%
                    </span>
                  </div>

                  <div className="w-full h-2.5 rounded-full overflow-hidden flex border border-[var(--border)] bg-[var(--raised)]">
                    <div
                      style={{ width: `${(1 / (1 + (amMu * amMu) / 2)) * 100}%` }}
                      className="bg-[#F45058] transition-all"
                      title="Carrier Power Pc (no message information)"
                    />
                    <div
                      style={{ width: `${amScheme.fomLinear * 100}%` }}
                      className="bg-[#0092ED] transition-all"
                      title="Information-bearing Sideband Power PSB"
                    />
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-[var(--border)] font-mono text-[11px] text-[var(--muted)]">
                          <th className="py-2 pr-3">Scheme</th>
                          <th className="py-2 px-3">IF BW</th>
                          <th className="py-2 px-3">SNR<sub>pre</sub></th>
                          <th className="py-2 px-3">SNR<sub>post</sub></th>
                          <th className="py-2 px-3">FOM F</th>
                          <th className="py-2 pl-3">Practical Interpretation</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border)] font-mono tabular-nums">
                        {allSchemes.map(row => (
                          <tr
                            key={row.scheme}
                            onClick={() => setScheme(row.scheme)}
                            className={`cursor-pointer transition-colors ${
                              row.scheme === scheme ? "bg-[var(--raised)]" : "hover:bg-[var(--raised)]/60"
                            }`}
                          >
                            <td className="py-2.5 pr-3 font-sans font-semibold text-[var(--ink)]">
                              {row.label}
                            </td>
                            <td className="py-2.5 px-3 text-[var(--ink)]">
                              {row.bandwidthFactorW.toFixed(1)}W ({row.ifBandwidthKhz.toFixed(1)} kHz)
                            </td>
                            <td className="py-2.5 px-3 text-[var(--ink)]">{row.snrPreDb.toFixed(2)} dB</td>
                            <td className="py-2.5 px-3 font-semibold text-[#6d28d9] dark:text-[#a78bfa]">
                              {row.snrPostDb.toFixed(2)} dB
                            </td>
                            <td
                              className={`py-2.5 px-3 font-semibold ${
                                row.fomLinear > 1
                                  ? "text-[#0092ED]"
                                  : row.fomLinear < 1
                                    ? "text-[#F45058]"
                                    : "text-[var(--ink)]"
                              }`}
                            >
                              {row.fomLinear.toFixed(2)} ({row.fomDb >= 0 ? "+" : ""}
                              {row.fomDb.toFixed(2)} dB)
                            </td>
                            <td className="py-2.5 pl-3 font-sans text-[var(--muted)]">
                              {row.interpretation}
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

          {/* TAB 4: FM & ENVELOPE THRESHOLD CLIFF */}
          {activeTab === "threshold" && (
            <>
              <SimCard
                simId="fm-threshold-cliff"
                icon={<ShieldAlert className="w-4 h-4 text-[#0092ED]" />}
                title="FM Click-Noise Threshold & Envelope Detector Performance (0–50 dB)"
                headerRight={
                  <div className="flex flex-wrap items-center gap-3">
                    <span
                      className={`inline-flex items-center px-3 py-1 rounded-2xl bg-[#141417] border border-white/10 text-xs font-mono font-semibold tabular-nums ${
                        fmScheme.belowFmThreshold ? "text-[#F45058]" : "text-[#0092ED]"
                      }`}
                    >
                      {fmScheme.belowFmThreshold
                        ? `▲ Below Threshold (${fmScheme.snrPreDb.toFixed(1)} dB)`
                        : `● Above Threshold (${fmScheme.snrPreDb.toFixed(1)} dB)`}
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowThresholdNotes(v => !v)}
                      className="px-2.5 py-1 text-xs font-semibold rounded-lg border border-[var(--border)] bg-[var(--raised)] text-[var(--ink)] hover:border-[#0092ED] cursor-pointer"
                    >
                      {showThresholdNotes ? "Hide Theory" : "Show Theory"}
                    </button>
                  </div>
                }
                footer={
                  showThresholdNotes ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs pt-1">
                      <div className="rounded-lg bg-[var(--raised)] border border-[var(--border)] p-3 space-y-1.5">
                        <div className="font-semibold text-[var(--ink)]">Why FM Exhibits a Threshold Effect</div>
                        <p className="text-[var(--muted)] leading-relaxed">
                          Because Carson bandwidth <KatexMath math="B_T = 2(D+1)W" /> admits extra pre-detection noise,
                          reducing <KatexMath math="\text{SNR}_{\text{pre}}" /> below ~10 dB allows noise phasors to encircle
                          the origin cleanly, creating 2π phase clicks that destroy the quadratic{" "}
                          <KatexMath math="F_{\text{FM}} \approx \frac{3}{2} D^2" /> advantage.
                        </p>
                      </div>
                      <div className="rounded-lg bg-[var(--raised)] border border-[var(--border)] p-3 space-y-1.5">
                        <div className="font-semibold text-[var(--ink)]">Envelope Detector vs. Coherent SSB</div>
                        <p className="text-[var(--muted)] leading-relaxed">
                          Conventional AM envelope detection suffers both a fixed{" "}
                          <KatexMath math="-4.77\text{ dB}" /> carrier-power penalty (at <KatexMath math="\mu = 1" />)
                          and low-CNR rectification cross-terms, whereas synchronous DSB-SC and SSB avoid nonlinear threshold breakdown.
                        </p>
                      </div>
                    </div>
                  ) : undefined
                }
              >
                <canvas
                  ref={thresholdCanvasRef}
                  data-height="300"
                  className="no-dark-invert block w-full"
                  aria-label="SNR post-detection versus reference SNR threshold cliff curves"
                />
              </SimCard>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
