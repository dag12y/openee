import type React from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import { getPlotThemeTokens } from "../plot-theme";
import { LatexFormula } from "./LatexFormula";
import { formatEngineering } from "./catalog";
import type { SpectralAnalysisResult } from "./types";

export interface NetChoice {
  net: string;
  label: string;
}

export interface SourceChoice {
  id: string;
  label: string;
}

export interface WorkspaceFreqSource {
  id: string;
  label: string;
  freqHz: number;
  secondaryFreqHz?: number | undefined;
  kind: "carrier" | "message" | "tone" | "pulse" | "digital" | "noise";
}

export interface WorkspaceFreqContext {
  sources: WorkspaceFreqSource[];
  minFreqHz: number;
  maxFreqHz: number;
  carrierFreqHz?: number | undefined;
  modFreqHz?: number | undefined;
}

export type WindowFunctionType = "hann" | "blackman" | "flattop" | "rect";

interface SpectrumAnalyzerPanelProps {
  result: SpectralAnalysisResult | null;
  loading: boolean;
  netChoices: readonly NetChoice[];
  sourceChoices: readonly SourceChoice[];
  probeNet: string;
  refSourceId: string | null;
  onChangeProbeNet: (net: string) => void;
  onChangeRefSource: (sourceId: string) => void;
  onRefresh: (windowFunc?: WindowFunctionType) => void;
  canvasHeight?: number | undefined;
  workspaceContext?: WorkspaceFreqContext | undefined;
}

type SpectrumViewMode = "bode" | "fft" | "split";
type FreqAxisMode = "log" | "linear";
type AmpScaleMode = "dbv" | "linear";
type BandFocusMode = "auto" | "full" | "baseband" | "carrier" | "harmonics";

const BODE_TEX = String.raw`H(j\omega)=\frac{V_{\text{probe}}(j\omega)}{V_{\text{ref}}(j\omega)},\quad |H|_{\text{dB}}=20\log_{10}|H|,\quad \phi=\arg H(j\omega)`;
const PSD_TEX = String.raw`S_{xx}(f)=\frac{|X(f)|^2}{B_{\text{ENBW}}},\quad \text{THD}=\frac{\sqrt{\sum_{k\ge 2} V_k^2}}{V_1},\quad \text{ENOB}=\frac{\text{SINAD}-1.76}{6.02}`;

interface Point2D {
  x: number;
  y: number;
}

function drawSmoothCurvePath(ctx: CanvasRenderingContext2D, pts: readonly Point2D[]) {
  if (pts.length === 0) return;
  ctx.moveTo(pts[0]!.x, pts[0]!.y);
  if (pts.length === 1) return;
  if (pts.length < 4) {
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i]!.x, pts[i]!.y);
    return;
  }
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = i > 0 ? pts[i - 1]! : pts[i]!;
    const p1 = pts[i]!;
    const p2 = pts[i + 1]!;
    const p3 = i + 2 < pts.length ? pts[i + 2]! : p2;
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;
    ctx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, p2.x, p2.y);
  }
}

/**
 * Decimate dense points (>1.3x plot width) into continuous sub-pixel peak columns
 * without creating jagged min/max vertical teeth.
 */
function decimatePeakEnvelope(pts: readonly Point2D[], plotW: number): Point2D[] {
  if (pts.length <= Math.max(40, plotW * 1.35)) return pts.slice();
  const buckets = new Map<number, Point2D>();
  for (const p of pts) {
    const bucket = Math.floor(p.x);
    const existing = buckets.get(bucket);
    // Smaller Y means higher magnitude on canvas
    if (!existing || p.y < existing.y) {
      buckets.set(bucket, p);
    }
  }
  return Array.from(buckets.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([, pt]) => pt);
}

function formatCompactHz(hz: number): string {
  return formatEngineering(hz, "Hz", hz < 10 ? 1 : 0).replace(/\s+/g, "");
}

export function SpectrumAnalyzerPanel({
  result,
  loading,
  netChoices,
  sourceChoices,
  probeNet,
  refSourceId,
  onChangeProbeNet,
  onChangeRefSource,
  onRefresh,
  canvasHeight: canvasHeightOverride,
  workspaceContext,
}: SpectrumAnalyzerPanelProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [viewMode, setViewMode] = useState<SpectrumViewMode>("split");
  const [fftAxis, setFftAxis] = useState<FreqAxisMode>("log");
  const [ampScale, setAmpScale] = useState<AmpScaleMode>("dbv");
  const [bandFocus, setBandFocus] = useState<BandFocusMode>("auto");
  const [windowFunc, setWindowFunc] = useState<WindowFunctionType>("hann");
  const [snapPeak, setSnapPeak] = useState<boolean>(false);
  const [hoverPos, setHoverPos] = useState<{ x: number; y: number } | null>(null);
  const [containerWidth, setContainerWidth] = useState<number>(680);
  const [themeRev, setThemeRev] = useState<number>(0);

  // Interactive frequency zoom & pan
  const [freqZoom, setFreqZoom] = useState<number>(1.0);
  const [panFrac, setPanFrac] = useState<number>(0.0);
  const [isPanning, setIsPanning] = useState<boolean>(false);
  const [panStart, setPanStart] = useState<{ x: number; pan: number } | null>(null);

  useEffect(() => {
    const onTheme = () => setThemeRev(r => r + 1);
    window.addEventListener("openee-theme-change", onTheme);
    return () => window.removeEventListener("openee-theme-change", onTheme);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const updateWidth = () => {
      const w = Math.round(canvas.getBoundingClientRect().width);
      if (w > 100) setContainerWidth(w);
    };
    updateWidth();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(updateWidth);
    ro.observe(canvas);
    return () => ro.disconnect();
  }, []);

  const canvasHeight = canvasHeightOverride ?? (viewMode === "split" ? 420 : 320);

  // Compute Bode visible logarithmic range driven by sweep data & workspace inputs
  const { bodeMinFreq, bodeMaxFreq } = useMemo(() => {
    const dataMin = result && result.bode.length >= 2 ? Math.max(0.1, result.bode[0]!.freq) : 5;
    const dataMax = result && result.bode.length >= 2 ? result.bode[result.bode.length - 1]!.freq : 1e6;

    if (bandFocus === "carrier" && workspaceContext?.carrierFreqHz) {
      const fc = workspaceContext.carrierFreqHz;
      const lo = Math.max(dataMin, fc * 0.1);
      const hi = Math.min(dataMax, Math.max(lo * 10, fc * 10));
      return { bodeMinFreq: lo, bodeMaxFreq: hi };
    }
    if (bandFocus === "baseband" && (workspaceContext?.modFreqHz ?? workspaceContext?.minFreqHz)) {
      const fBase = workspaceContext?.modFreqHz ?? workspaceContext!.minFreqHz;
      const lo = Math.max(dataMin, Math.min(10, fBase * 0.05));
      const hi = Math.min(dataMax, Math.max(lo * 20, fBase * 20));
      return { bodeMinFreq: lo, bodeMaxFreq: hi };
    }
    const defaultLo = Math.max(dataMin, workspaceContext && workspaceContext.minFreqHz < 5 ? dataMin : Math.min(5, dataMin));
    const defaultHi = Math.min(
      dataMax,
      workspaceContext && workspaceContext.maxFreqHz > 2e5
        ? dataMax
        : Math.min(dataMax, Math.max(1e6, (result?.f3dbHz ?? 1e4) * 50)),
    );
    return { bodeMinFreq: defaultLo, bodeMaxFreq: Math.max(defaultLo * 10, defaultHi) };
  }, [result, bandFocus, workspaceContext]);

  // Compute FFT frequency span driven by workspace inputs + active band focus
  const { fftMinFreq, fftMaxFreq } = useMemo(() => {
    if (!result || result.fftBins.length < 2) {
      const fallbackMax = workspaceContext?.maxFreqHz ? Math.max(2500, workspaceContext.maxFreqHz * 2.5) : 10000;
      return { fftMinFreq: 1, fftMaxFreq: fallbackMax };
    }
    const nyq = result.nyquistHz || result.fftBins[result.fftBins.length - 1]!.freq;
    const rawStart = Math.max(1, result.fftBins[1]?.freq ?? 10);
    const minAxis = fftAxis === "log" ? rawStart : 0;

    if (bandFocus === "full") {
      return { fftMinFreq: minAxis, fftMaxFreq: nyq };
    }
    if (bandFocus === "carrier" && workspaceContext?.carrierFreqHz) {
      const fc = workspaceContext.carrierFreqHz;
      const fm = workspaceContext.modFreqHz ?? Math.max(100, fc * 0.05);
      const halfSpan = Math.max(fm * 6, fc * 0.25);
      const lo = Math.max(minAxis, fc - halfSpan);
      const hi = Math.min(nyq, Math.max(lo + 50, fc + halfSpan));
      return { fftMinFreq: lo, fftMaxFreq: hi };
    }
    if (bandFocus === "baseband") {
      const fBase = workspaceContext?.modFreqHz ?? workspaceContext?.minFreqHz ?? result.peakFftFreqHz ?? 1000;
      return { fftMinFreq: minAxis, fftMaxFreq: Math.min(nyq, Math.max(1000, fBase * 5)) };
    }
    if (bandFocus === "harmonics") {
      const fFund = result.peakFftFreqHz ?? workspaceContext?.maxFreqHz ?? 1000;
      return { fftMinFreq: minAxis, fftMaxFreq: Math.min(nyq, Math.max(2000, fFund * 5.8)) };
    }

    // "auto": log shows full band down to rawStart; linear frames all workspace sources + sidebands cleanly
    if (fftAxis === "log") {
      return { fftMinFreq: rawStart, fftMaxFreq: nyq };
    }
    if (workspaceContext?.carrierFreqHz) {
      const fc = workspaceContext.carrierFreqHz;
      const fm = workspaceContext.modFreqHz ?? 0;
      return { fftMinFreq: 0, fftMaxFreq: Math.min(nyq, Math.max(2500, fc * 1.6 + fm * 6)) };
    }
    const wsMax = workspaceContext?.maxFreqHz ?? 0;
    const refPeak = Math.max(wsMax, result.peakFftFreqHz ?? 1000);
    return { fftMinFreq: 0, fftMaxFreq: Math.min(nyq, Math.max(2200, refPeak * 3.2)) };
  }, [result, fftAxis, bandFocus, workspaceContext]);

  const handleSelectBandFocus = (next: BandFocusMode) => {
    setBandFocus(next);
    setFreqZoom(1.0);
    setPanFrac(0);
    if (next === "carrier" || next === "baseband" || next === "harmonics") {
      setFftAxis("linear");
    }
  };

  // Resonance Quality Factor Q = f0 / delta_f_3dB if peak exists with falloff
  const qualityFactor = useMemo(() => {
    if (!result || !result.peakBodeFreqHz || result.peakBodeDb === null || result.bode.length < 8) return null;
    const f0 = result.peakBodeFreqHz;
    const targetDb = result.peakBodeDb - 3.01;
    let fLow: number | null = null;
    let fHigh: number | null = null;
    for (let i = 1; i < result.bode.length; i++) {
      const pPrev = result.bode[i - 1]!;
      const pCur = result.bode[i]!;
      if (pPrev.freq < f0 && pCur.freq <= f0 && pPrev.magDb <= targetDb && pCur.magDb >= targetDb) {
        fLow = pPrev.freq + ((targetDb - pPrev.magDb) / (pCur.magDb - pPrev.magDb)) * (pCur.freq - pPrev.freq);
      }
      if (pPrev.freq >= f0 && pPrev.magDb >= targetDb && pCur.magDb <= targetDb) {
        fHigh = pPrev.freq + ((targetDb - pPrev.magDb) / (pCur.magDb - pPrev.magDb)) * (pCur.freq - pPrev.freq);
      }
    }
    if (fLow && fHigh && fHigh > fLow) {
      return f0 / (fHigh - fLow);
    }
    return null;
  }, [result]);

  const handleExportImage = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const expCanvas = document.createElement("canvas");
    const dpr = 2;
    const w = canvas.width || 800;
    const h = canvas.height || 480;
    const bannerH = 50 * dpr;
    const footerH = 48 * dpr;
    expCanvas.width = w;
    expCanvas.height = h + bannerH + footerH;
    const eCtx = expCanvas.getContext("2d");
    if (!eCtx) return;

    const tokens = getPlotThemeTokens();

    eCtx.fillStyle = tokens.plotBg;
    eCtx.fillRect(0, 0, expCanvas.width, expCanvas.height);

    eCtx.fillStyle = tokens.panel;
    eCtx.fillRect(0, 0, expCanvas.width, bannerH);
    eCtx.strokeStyle = tokens.borderStrong;
    eCtx.beginPath();
    eCtx.moveTo(0, bannerH);
    eCtx.lineTo(expCanvas.width, bannerH);
    eCtx.stroke();

    eCtx.fillStyle = tokens.ink;
    eCtx.font = `600 ${14 * dpr}px ${tokens.fontSans}`;
    eCtx.fillText("OpenEE Lab · Spectral Characteristics Analyzer", 14 * dpr, 28 * dpr);

    eCtx.fillStyle = tokens.muted;
    eCtx.font = `${10 * dpr}px ${tokens.fontMono}`;
    eCtx.textAlign = "right";
    const dateStr = new Date().toISOString().replace("T", " ").slice(0, 19) + " UTC";
    const scaleTag = ampScale === "linear" ? "LIN V" : "dBV";
    eCtx.fillText(`Probe: ${probeNet} | ${scaleTag} | Win: ${windowFunc.toUpperCase()} | ${dateStr}`, expCanvas.width - 14 * dpr, 28 * dpr);

    eCtx.drawImage(canvas, 0, bannerH, w, h);

    eCtx.fillStyle = tokens.panel;
    eCtx.fillRect(0, bannerH + h, expCanvas.width, footerH);
    eCtx.strokeStyle = tokens.borderStrong;
    eCtx.beginPath();
    eCtx.moveTo(0, bannerH + h);
    eCtx.lineTo(expCanvas.width, bannerH + h);
    eCtx.stroke();

    eCtx.textAlign = "left";
    eCtx.font = `${10.5 * dpr}px ${tokens.fontMono}`;
    eCtx.fillStyle = tokens.plotTrace;
    const f3Str = result?.f3dbHz ? `f_-3dB = ${formatEngineering(result.f3dbHz, "Hz", 1)}` : "f_-3dB: —";
    const thdStr = result?.thdPercent !== null && result?.thdPercent !== undefined ? `THD = ${result.thdPercent.toFixed(2)}%` : "THD: —";
    const snrStr = result?.snrDb !== null && result?.snrDb !== undefined ? `SNR = ${result.snrDb.toFixed(1)} dB` : "SNR: —";
    const sinadStr = result?.sinadDb !== null && result?.sinadDb !== undefined ? `SINAD = ${result.sinadDb.toFixed(1)} dB` : "";
    const enobStr = result?.enob !== null && result?.enob !== undefined ? `ENOB = ${result.enob.toFixed(1)} b` : "";
    eCtx.fillText(`${f3Str}   |   ${thdStr}   |   ${snrStr}   |   ${sinadStr}   |   ${enobStr}`, 14 * dpr, bannerH + h + 28 * dpr);

    const url = expCanvas.toDataURL("image/png");
    const a = document.createElement("a");
    a.href = url;
    a.download = `spectrum-analysis-${Date.now()}.png`;
    a.click();
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const tokens = getPlotThemeTokens();
    const magColor = tokens.plotTrace;
    const magGlow = tokens.isDark ? "rgba(247, 191, 139, 0.28)" : "rgba(184, 93, 11, 0.16)";
    const magFillTop = tokens.isDark ? "rgba(247, 191, 139, 0.18)" : "rgba(184, 93, 11, 0.12)";
    const magFillLinTop = tokens.isDark ? "rgba(247, 191, 139, 0.24)" : "rgba(184, 93, 11, 0.16)";
    const phaseColor = tokens.inkSecondary;
    const phaseGlow = tokens.isDark ? "rgba(208, 214, 224, 0.22)" : "rgba(60, 65, 73, 0.14)";
    const markerAccent = tokens.focus;

    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const cssW = Math.max(320, Math.round(rect.width || 680));
    const cssH = canvasHeight;
    if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
    }

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.fillStyle = tokens.plotBg;
    ctx.fillRect(0, 0, cssW, cssH);

    const padL = 64;
    const padR = 52;

    const drawWorkspaceMarkers = (
      y0: number,
      plotH: number,
      plotW: number,
      xForFreq: (f: number) => number,
      minVisF: number,
      maxVisF: number,
    ) => {
      if (!workspaceContext || workspaceContext.sources.length === 0) return;
      const seen = new Set<number>();
      const markers: { f: number; label: string; color: string }[] = [];
      for (const s of workspaceContext.sources) {
        if (s.freqHz > 0 && !seen.has(Math.round(s.freqHz * 10))) {
          seen.add(Math.round(s.freqHz * 10));
          markers.push({
            f: s.freqHz,
            label: `${s.label} (${formatCompactHz(s.freqHz)})`,
            color: s.kind === "carrier" ? magColor : tokens.focus,
          });
        }
        if (s.secondaryFreqHz && s.secondaryFreqHz > 0 && !seen.has(Math.round(s.secondaryFreqHz * 10))) {
          seen.add(Math.round(s.secondaryFreqHz * 10));
          markers.push({
            f: s.secondaryFreqHz,
            label: `fm (${formatCompactHz(s.secondaryFreqHz)})`,
            color: tokens.focus,
          });
        }
      }

      ctx.save();
      ctx.beginPath();
      ctx.rect(padL, y0, plotW, plotH);
      ctx.clip();
      for (const m of markers) {
        if (m.f < minVisF || m.f > maxVisF) continue;
        const x = xForFreq(m.f);
        if (x < padL + 2 || x > padL + plotW - 2) continue;
        ctx.strokeStyle = m.color;
        ctx.globalAlpha = 0.65;
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(x, y0 + 16);
        ctx.lineTo(x, y0 + plotH);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;

        ctx.fillStyle = tokens.inkSecondary;
        ctx.font = `9px ${tokens.fontMono}`;
        ctx.textAlign = x > padL + plotW - 85 ? "right" : "left";
        const labelX = x > padL + plotW - 85 ? x - 4 : x + 4;
        ctx.fillText(m.label, labelX, y0 + 24);
      }
      ctx.restore();
    };

    const drawBode = (top: number, height: number) => {
      const plotW = cssW - padL - padR;
      const plotH = Math.max(40, height - 42);
      const y0 = top + 12;
      const fMin = bodeMinFreq;
      const fMax = bodeMaxFreq;
      const totalLogSpan = Math.log10(fMax) - Math.log10(fMin);
      const visLogSpan = totalLogSpan / Math.max(1, freqZoom);
      const maxPan = totalLogSpan - visLogSpan;
      const curPan = Math.max(0, Math.min(maxPan, panFrac * totalLogSpan));
      const logMin = Math.log10(fMin) + curPan;
      const logMax = logMin + visLogSpan;
      const visMinF = Math.pow(10, logMin);
      const visMaxF = Math.pow(10, logMax);

      const xForBodeFreq = (f: number) =>
        padL + ((Math.log10(Math.max(fMin, f)) - logMin) / (logMax - logMin)) * plotW;

      if (!result || result.bode.length < 2) {
        ctx.fillStyle = tokens.muted;
        ctx.font = `12px ${tokens.fontMono}`;
        ctx.textAlign = "center";
        ctx.fillText(
          loading ? "Running AC frequency sweep…" : (result?.error ?? "No AC sweep data for selected probe net."),
          padL + plotW / 2,
          y0 + plotH / 2,
        );
        return;
      }

      let dbMin = Infinity;
      let dbMax = -Infinity;
      let phMin = Infinity;
      let phMax = -Infinity;
      for (const pt of result.bode) {
        if (pt.freq < visMinF * 0.8 || pt.freq > visMaxF * 1.2) continue;
        if (pt.magDb < dbMin) dbMin = pt.magDb;
        if (pt.magDb > dbMax) dbMax = pt.magDb;
        if (pt.phaseDeg < phMin) phMin = pt.phaseDeg;
        if (pt.phaseDeg > phMax) phMax = pt.phaseDeg;
      }
      if (!Number.isFinite(dbMin)) {
        dbMin = -40;
        dbMax = 10;
        phMin = -180;
        phMax = 45;
      }
      dbMax = Math.ceil((Math.max(dbMax, -10) + 4) / 10) * 10;
      dbMin = Math.floor((Math.min(dbMin, dbMax - 20) - 4) / 10) * 10;
      if (dbMax - dbMin < 20) dbMin = dbMax - 20;
      phMax = Math.max(45, Math.ceil(phMax / 45) * 45);
      phMin = Math.min(-45, Math.floor(phMin / 45) * 45);
      if (phMax - phMin < 90) {
        phMin -= 45;
        phMax += 45;
      }

      // Horizontal grid lines and Left Y-Axis (Gain |H| in dB)
      const dbStep = (dbMax - dbMin) <= 40 ? 10 : (dbMax - dbMin) <= 100 ? 20 : 40;
      ctx.lineWidth = 1;
      for (let db = dbMin; db <= dbMax; db += dbStep) {
        const y = y0 + (1 - (db - dbMin) / (dbMax - dbMin)) * plotH;
        ctx.strokeStyle = db === 0 ? tokens.plotAxis : tokens.plotGrid;
        if (db === 0) ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(padL, y);
        ctx.lineTo(padL + plotW, y);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.strokeStyle = tokens.plotAxis;
        ctx.beginPath();
        ctx.moveTo(padL - 4, y);
        ctx.lineTo(padL, y);
        ctx.stroke();

        ctx.fillStyle = magColor;
        ctx.font = `9.5px ${tokens.fontMono}`;
        ctx.textAlign = "right";
        ctx.fillText(`${db > 0 ? "+" : ""}${db}`, padL - 6, y + 3.5);
      }

      ctx.strokeStyle = tokens.plotAxis;
      ctx.beginPath();
      ctx.moveTo(padL, y0);
      ctx.lineTo(padL, y0 + plotH);
      ctx.stroke();

      ctx.save();
      ctx.translate(14, y0 + plotH / 2);
      ctx.rotate(-Math.PI / 2);
      ctx.textAlign = "center";
      ctx.fillStyle = magColor;
      ctx.font = `600 10px ${tokens.fontSans}`;
      ctx.fillText("Gain |H| (dB)", 0, 0);
      ctx.restore();

      ctx.strokeStyle = tokens.plotAxis;
      ctx.beginPath();
      ctx.moveTo(padL + plotW, y0);
      ctx.lineTo(padL + plotW, y0 + plotH);
      ctx.stroke();

      const phStep = (phMax - phMin) > 270 ? 90 : 45;
      for (let ph = phMin; ph <= phMax; ph += phStep) {
        const y = y0 + (1 - (ph - phMin) / (phMax - phMin)) * plotH;
        ctx.beginPath();
        ctx.moveTo(padL + plotW, y);
        ctx.lineTo(padL + plotW + 4, y);
        ctx.stroke();

        ctx.fillStyle = phaseColor;
        ctx.font = `9.5px ${tokens.fontMono}`;
        ctx.textAlign = "left";
        ctx.fillText(`${ph}°`, padL + plotW + 6, y + 3.5);
      }

      ctx.save();
      ctx.translate(cssW - 12, y0 + plotH / 2);
      ctx.rotate(Math.PI / 2);
      ctx.textAlign = "center";
      ctx.fillStyle = phaseColor;
      ctx.font = `600 10px ${tokens.fontSans}`;
      ctx.fillText("Phase ∠H (deg)", 0, 0);
      ctx.restore();

      ctx.strokeStyle = tokens.plotAxis;
      ctx.beginPath();
      ctx.moveTo(padL, y0 + plotH);
      ctx.lineTo(padL + plotW, y0 + plotH);
      ctx.stroke();

      const startExp = Math.floor(logMin);
      const endExp = Math.ceil(logMax);
      for (let exp = startExp; exp <= endExp; exp++) {
        const dec = Math.pow(10, exp);
        const decLog = Math.log10(dec);
        if (decLog >= logMin - 0.03 && decLog <= logMax + 0.03) {
          const x = xForBodeFreq(dec);
          if (x >= padL && x <= padL + plotW) {
            ctx.strokeStyle = tokens.plotGrid;
            ctx.beginPath();
            ctx.moveTo(x, y0);
            ctx.lineTo(x, y0 + plotH);
            ctx.stroke();

            ctx.strokeStyle = tokens.plotAxis;
            ctx.beginPath();
            ctx.moveTo(x, y0 + plotH);
            ctx.lineTo(x, y0 + plotH + 5);
            ctx.stroke();

            ctx.fillStyle = tokens.plotLabel;
            ctx.font = `9.5px ${tokens.fontMono}`;
            ctx.textAlign = "center";
            ctx.fillText(formatCompactHz(dec), x, y0 + plotH + 15);
          }
        }
        for (let m = 2; m <= 9; m++) {
          const fSub = dec * m;
          const subLog = Math.log10(fSub);
          if (subLog >= logMin && subLog <= logMax) {
            const x = xForBodeFreq(fSub);
            if (x >= padL && x <= padL + plotW) {
              ctx.strokeStyle = tokens.plotGrid;
              ctx.beginPath();
              ctx.moveTo(x, y0 + plotH);
              ctx.lineTo(x, y0 + plotH + 3);
              ctx.stroke();
            }
          }
        }
      }

      ctx.fillStyle = tokens.inkSecondary;
      ctx.font = `600 10px ${tokens.fontSans}`;
      ctx.textAlign = "center";
      ctx.fillText("Frequency (Hz) · Logarithmic Scale", padL + plotW / 2, y0 + plotH + 28);

      drawWorkspaceMarkers(y0, plotH, plotW, xForBodeFreq, visMinF, visMaxF);

      const magPts: Point2D[] = [];
      const phPts: Point2D[] = [];
      for (const pt of result.bode) {
        if (pt.freq < visMinF * 0.7 || pt.freq > visMaxF * 1.3) continue;
        const x = xForBodeFreq(pt.freq);
        magPts.push({ x, y: y0 + (1 - (pt.magDb - dbMin) / (dbMax - dbMin)) * plotH });
        phPts.push({ x, y: y0 + (1 - (pt.phaseDeg - phMin) / (phMax - phMin)) * plotH });
      }

      ctx.save();
      ctx.beginPath();
      ctx.rect(padL, y0, plotW, plotH);
      ctx.clip();

      // Subtle translucent area fill under Bode Magnitude
      if (magPts.length >= 2) {
        const magEnv = decimatePeakEnvelope(magPts, plotW);
        const grad = ctx.createLinearGradient(0, y0, 0, y0 + plotH);
        grad.addColorStop(0, magFillTop);
        grad.addColorStop(1, "transparent");
        ctx.fillStyle = grad;
        ctx.beginPath();
        drawSmoothCurvePath(ctx, magEnv);
        ctx.lineTo(magEnv[magEnv.length - 1]!.x, y0 + plotH);
        ctx.lineTo(magEnv[0]!.x, y0 + plotH);
        ctx.closePath();
        ctx.fill();
      }

      // Smooth Phase trace
      if (phPts.length >= 2) {
        const phSmooth = decimatePeakEnvelope(phPts, plotW);
        ctx.shadowColor = phaseGlow;
        ctx.shadowBlur = 2.5;
        ctx.strokeStyle = phaseColor;
        ctx.lineWidth = 1.65;
        ctx.lineJoin = "round";
        ctx.lineCap = "round";
        ctx.beginPath();
        drawSmoothCurvePath(ctx, phSmooth);
        ctx.stroke();
      }

      // Smooth Magnitude trace
      if (magPts.length >= 2) {
        const magSmooth = decimatePeakEnvelope(magPts, plotW);
        ctx.shadowColor = magGlow;
        ctx.shadowBlur = 3.5;
        ctx.strokeStyle = magColor;
        ctx.lineWidth = 2.25;
        ctx.lineJoin = "round";
        ctx.lineCap = "round";
        ctx.beginPath();
        drawSmoothCurvePath(ctx, magSmooth);
        ctx.stroke();
      }

      // -3dB cutoff marker
      if (result.f3dbHz && result.peakBodeDb !== null) {
        const x3 = xForBodeFreq(result.f3dbHz);
        const y3 = y0 + (1 - (result.peakBodeDb - 3.0103 - dbMin) / (dbMax - dbMin)) * plotH;
        if (x3 >= padL && x3 <= padL + plotW) {
          ctx.shadowBlur = 0;
          ctx.fillStyle = markerAccent;
          ctx.beginPath();
          ctx.arc(x3, y3, 4.5, 0, Math.PI * 2);
          ctx.fill();

          ctx.font = `600 9.5px ${tokens.fontMono}`;
          ctx.textAlign = x3 > padL + plotW - 110 ? "right" : "left";
          ctx.fillText(`-3dB: ${formatEngineering(result.f3dbHz, "Hz", 1)}`, x3 > padL + plotW - 110 ? x3 - 6 : x3 + 6, y3 - 4);
        }
      }
      ctx.restore();

      ctx.fillStyle = tokens.inkSecondary;
      ctx.textAlign = "left";
      ctx.font = `10px ${tokens.fontMono}`;
      ctx.fillText("Bode |H(jω)| dB & ∠H deg", padL + 6, y0 + 11);
    };

    const drawFftPsd = (top: number, height: number) => {
      const plotW = cssW - padL - padR;
      const plotH = Math.max(40, height - 42);
      const y0 = top + 12;

      if (!result || result.fftBins.length < 4) {
        ctx.fillStyle = tokens.muted;
        ctx.font = `12px ${tokens.fontMono}`;
        ctx.textAlign = "center";
        ctx.fillText("No transient waveform samples for FFT/PSD.", padL + plotW / 2, y0 + plotH / 2);
        return;
      }

      const bins = result.fftBins;
      const fStart = fftAxis === "log" ? Math.max(1, fftMinFreq) : Math.max(0, fftMinFreq);
      const fStop = Math.max(fStart + 20, fftMaxFreq);

      let xForFreq: (f: number) => number;
      let curLogA = 0;
      let curLogB = 0;
      let curFMin = fStart;
      let curFMax = fStop;

      if (fftAxis === "log") {
        const totalLogSpan = Math.log10(fStop) - Math.log10(fStart);
        const visLogSpan = totalLogSpan / Math.max(1, freqZoom);
        const maxPan = totalLogSpan - visLogSpan;
        const curPan = Math.max(0, Math.min(maxPan, panFrac * totalLogSpan));
        curLogA = Math.log10(fStart) + curPan;
        curLogB = curLogA + visLogSpan;
        curFMin = Math.pow(10, curLogA);
        curFMax = Math.pow(10, curLogB);
        xForFreq = (f: number) =>
          padL + ((Math.log10(Math.max(curFMin, f)) - curLogA) / (curLogB - curLogA)) * plotW;
      } else {
        const totalSpan = fStop - fStart;
        const visSpan = totalSpan / Math.max(1, freqZoom);
        const maxPan = totalSpan - visSpan;
        const curPan = Math.max(0, Math.min(maxPan, panFrac * totalSpan));
        curFMin = fStart + curPan;
        curFMax = curFMin + visSpan;
        xForFreq = (f: number) => padL + ((f - curFMin) / (curFMax - curFMin)) * plotW;
      }

      // Collect visible frequency bins (with tiny 1-bin border for edge continuity)
      const visibleBins: { freq: number; magDbv: number; psdDbvHz: number; magV: number }[] = [];
      for (let k = 1; k < bins.length; k++) {
        const b = bins[k]!;
        if (b.freq < curFMin * 0.9 || b.freq > curFMax * 1.05) continue;
        visibleBins.push({
          freq: b.freq,
          magDbv: b.magDbv,
          psdDbvHz: b.psdDbvHz,
          magV: Math.pow(10, b.magDbv / 20),
        });
      }

      // Compute Y scale (either dBV or Linear Volts)
      const dbMin = -110;
      const dbMax = 25;
      let linMaxV = 1.0;
      if (ampScale === "linear") {
        let peakV = 0.02;
        for (const vb of visibleBins) {
          if (vb.freq >= curFMin && vb.freq <= curFMax && vb.magV > peakV) peakV = vb.magV;
        }
        const raw = peakV * 1.18;
        const exp10 = Math.pow(10, Math.floor(Math.log10(raw)));
        const mant = raw / exp10;
        const niceMant = mant <= 1.2 ? 1.2 : mant <= 2 ? 2 : mant <= 2.5 ? 2.5 : mant <= 5 ? 5 : 10;
        linMaxV = niceMant * exp10;
      }

      const normYDbv = (db: number) =>
        y0 + (1 - Math.max(0, Math.min(1, (db - dbMin) / (dbMax - dbMin)))) * plotH;
      const normYLin = (v: number) =>
        y0 + (1 - Math.max(0, Math.min(1, v / linMaxV))) * plotH;

      // Horizontal grid lines and Left Y-Axis
      ctx.lineWidth = 1;
      if (ampScale === "dbv") {
        const dbTicks = [20, 0, -20, -40, -60, -80, -100];
        for (const db of dbTicks) {
          const y = normYDbv(db);
          ctx.strokeStyle = db === 0 ? tokens.plotAxis : tokens.plotGrid;
          if (db === 0) ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.moveTo(padL, y);
          ctx.lineTo(padL + plotW, y);
          ctx.stroke();
          ctx.setLineDash([]);

          ctx.strokeStyle = tokens.plotAxis;
          ctx.beginPath();
          ctx.moveTo(padL - 4, y);
          ctx.lineTo(padL, y);
          ctx.stroke();

          ctx.fillStyle = magColor;
          ctx.font = `9.5px ${tokens.fontMono}`;
          ctx.textAlign = "right";
          ctx.fillText(`${db > 0 ? "+" : ""}${db}`, padL - 6, y + 3.5);
        }
      } else {
        for (let i = 0; i <= 4; i++) {
          const vTick = (linMaxV * i) / 4;
          const y = normYLin(vTick);
          ctx.strokeStyle = i === 0 ? tokens.plotAxis : tokens.plotGrid;
          ctx.beginPath();
          ctx.moveTo(padL, y);
          ctx.lineTo(padL + plotW, y);
          ctx.stroke();

          ctx.strokeStyle = tokens.plotAxis;
          ctx.beginPath();
          ctx.moveTo(padL - 4, y);
          ctx.lineTo(padL, y);
          ctx.stroke();

          ctx.fillStyle = magColor;
          ctx.font = `9.5px ${tokens.fontMono}`;
          ctx.textAlign = "right";
          const lbl = vTick === 0 ? "0" : formatEngineering(vTick, "V", 1).replace(/\s+/g, "");
          ctx.fillText(lbl, padL - 6, y + 3.5);
        }
      }

      // Left Y-Axis solid baseline
      ctx.strokeStyle = tokens.plotAxis;
      ctx.beginPath();
      ctx.moveTo(padL, y0);
      ctx.lineTo(padL, y0 + plotH);
      ctx.stroke();

      ctx.save();
      ctx.translate(14, y0 + plotH / 2);
      ctx.rotate(-Math.PI / 2);
      ctx.textAlign = "center";
      ctx.fillStyle = magColor;
      ctx.font = `600 10px ${tokens.fontSans}`;
      ctx.fillText(ampScale === "dbv" ? "Magnitude (dBV)" : "Magnitude |X(f)| (Vrms)", 0, 0);
      ctx.restore();

      // Right Y-Axis solid baseline
      ctx.strokeStyle = tokens.plotAxis;
      ctx.beginPath();
      ctx.moveTo(padL + plotW, y0);
      ctx.lineTo(padL + plotW, y0 + plotH);
      ctx.stroke();

      ctx.save();
      ctx.translate(cssW - 12, y0 + plotH / 2);
      ctx.rotate(Math.PI / 2);
      ctx.textAlign = "center";
      ctx.fillStyle = ampScale === "dbv" ? phaseColor : tokens.muted;
      ctx.font = `600 10px ${tokens.fontSans}`;
      ctx.fillText(ampScale === "dbv" ? "PSD (dBV/√Hz)" : "Linear Amplitude", 0, 0);
      ctx.restore();

      // Bottom X-Axis solid baseline
      ctx.strokeStyle = tokens.plotAxis;
      ctx.beginPath();
      ctx.moveTo(padL, y0 + plotH);
      ctx.lineTo(padL + plotW, y0 + plotH);
      ctx.stroke();

      // Bottom Frequency Ticks
      if (fftAxis === "log") {
        const startExp = Math.floor(curLogA);
        const endExp = Math.ceil(curLogB);
        for (let exp = startExp; exp <= endExp; exp++) {
          const dec = Math.pow(10, exp);
          const decLog = Math.log10(dec);
          if (decLog >= curLogA - 0.03 && decLog <= curLogB + 0.03) {
            const x = xForFreq(dec);
            if (x >= padL && x <= padL + plotW) {
              ctx.strokeStyle = tokens.plotGrid;
              ctx.beginPath();
              ctx.moveTo(x, y0);
              ctx.lineTo(x, y0 + plotH);
              ctx.stroke();

              ctx.strokeStyle = tokens.plotAxis;
              ctx.beginPath();
              ctx.moveTo(x, y0 + plotH);
              ctx.lineTo(x, y0 + plotH + 5);
              ctx.stroke();

              ctx.fillStyle = tokens.plotLabel;
              ctx.font = `9.5px ${tokens.fontMono}`;
              ctx.textAlign = "center";
              ctx.fillText(formatCompactHz(dec), x, y0 + plotH + 15);
            }
          }
          for (let m = 2; m <= 9; m++) {
            const fSub = dec * m;
            const subLog = Math.log10(fSub);
            if (subLog >= curLogA && subLog <= curLogB) {
              const x = xForFreq(fSub);
              if (x >= padL && x <= padL + plotW) {
                ctx.strokeStyle = tokens.plotGrid;
                ctx.beginPath();
                ctx.moveTo(x, y0 + plotH);
                ctx.lineTo(x, y0 + plotH + 3);
                ctx.stroke();
              }
            }
          }
        }
      } else {
        const numTicks = 6;
        const step = (curFMax - curFMin) / numTicks;
        for (let i = 0; i <= numTicks; i++) {
          const f = curFMin + step * i;
          const x = padL + (i / numTicks) * plotW;
          ctx.strokeStyle = tokens.plotGrid;
          ctx.beginPath();
          ctx.moveTo(x, y0);
          ctx.lineTo(x, y0 + plotH);
          ctx.stroke();

          ctx.strokeStyle = tokens.plotAxis;
          ctx.beginPath();
          ctx.moveTo(x, y0 + plotH);
          ctx.lineTo(x, y0 + plotH + 5);
          ctx.stroke();

          ctx.fillStyle = tokens.plotLabel;
          ctx.font = `9.5px ${tokens.fontMono}`;
          ctx.textAlign = "center";
          ctx.fillText(formatEngineering(f, "Hz", 1), x, y0 + plotH + 15);
        }
      }

      ctx.fillStyle = tokens.inkSecondary;
      ctx.font = `600 10px ${tokens.fontSans}`;
      ctx.textAlign = "center";
      ctx.fillText(
        fftAxis === "log" ? "Frequency (Hz) · Logarithmic Scale" : "Frequency (Hz) · Linear Scale",
        padL + plotW / 2,
        y0 + plotH + 28,
      );

      // Workspace reference markers behind spectrum trace
      drawWorkspaceMarkers(y0, plotH, plotW, xForFreq, curFMin, curFMax);

      // Smooth sub-pixel continuous spectrum trace (zero integer-pixel teeth!)
      ctx.save();
      ctx.beginPath();
      ctx.rect(padL, y0, plotW, plotH);
      ctx.clip();

      if (ampScale === "dbv") {
        // 1) PSD trace
        const psdRawPts: Point2D[] = visibleBins.map(vb => ({ x: xForFreq(vb.freq), y: normYDbv(vb.psdDbvHz) }));
        const psdPts = decimatePeakEnvelope(psdRawPts, plotW);
        if (psdPts.length >= 2) {
          ctx.shadowColor = phaseGlow;
          ctx.shadowBlur = 2;
          ctx.strokeStyle = phaseColor;
          ctx.globalAlpha = 0.72;
          ctx.lineWidth = 1.35;
          ctx.lineJoin = "round";
          ctx.lineCap = "round";
          ctx.beginPath();
          drawSmoothCurvePath(ctx, psdPts);
          ctx.stroke();
          ctx.globalAlpha = 1;
        }

        // 2) Magnitude trace + subtle gradient area fill
        const magRawPts: Point2D[] = visibleBins.map(vb => ({ x: xForFreq(vb.freq), y: normYDbv(vb.magDbv) }));
        const magPts = decimatePeakEnvelope(magRawPts, plotW);
        if (magPts.length >= 2) {
          ctx.shadowBlur = 0;
          const grad = ctx.createLinearGradient(0, y0, 0, y0 + plotH);
          grad.addColorStop(0, magFillTop);
          grad.addColorStop(1, "transparent");
          ctx.fillStyle = grad;
          ctx.beginPath();
          drawSmoothCurvePath(ctx, magPts);
          ctx.lineTo(magPts[magPts.length - 1]!.x, y0 + plotH);
          ctx.lineTo(magPts[0]!.x, y0 + plotH);
          ctx.closePath();
          ctx.fill();

          ctx.shadowColor = magGlow;
          ctx.shadowBlur = 3.5;
          ctx.strokeStyle = magColor;
          ctx.lineWidth = 1.9;
          ctx.lineJoin = "round";
          ctx.lineCap = "round";
          ctx.beginPath();
          drawSmoothCurvePath(ctx, magPts);
          ctx.stroke();
        }
      } else {
        // Textbook Linear Magnitude Spectrum |X(f)| anchored at 0 V baseline
        const linRawPts: Point2D[] = visibleBins.map(vb => ({ x: xForFreq(vb.freq), y: normYLin(vb.magV) }));
        const linPts = decimatePeakEnvelope(linRawPts, plotW);
        if (linPts.length >= 2) {
          ctx.shadowBlur = 0;
          const grad = ctx.createLinearGradient(0, y0, 0, y0 + plotH);
          grad.addColorStop(0, magFillLinTop);
          grad.addColorStop(1, "transparent");
          ctx.fillStyle = grad;
          ctx.beginPath();
          drawSmoothCurvePath(ctx, linPts);
          ctx.lineTo(linPts[linPts.length - 1]!.x, y0 + plotH);
          ctx.lineTo(linPts[0]!.x, y0 + plotH);
          ctx.closePath();
          ctx.fill();

          ctx.shadowColor = magGlow;
          ctx.shadowBlur = 3.5;
          ctx.strokeStyle = magColor;
          ctx.lineWidth = 2.0;
          ctx.lineJoin = "round";
          ctx.lineCap = "round";
          ctx.beginPath();
          drawSmoothCurvePath(ctx, linPts);
          ctx.stroke();
        }

        // Sharp spectral stems for harmonic/carrier/sideband peaks
        ctx.shadowBlur = 0;
        ctx.strokeStyle = markerAccent;
        ctx.lineWidth = 1.8;
        for (const h of result.harmonics) {
          if (h.freqHz < curFMin || h.freqHz > curFMax) continue;
          const hx = xForFreq(h.freqHz);
          const hy = normYLin(h.vRms);
          if (hy < y0 + plotH - 4) {
            ctx.beginPath();
            ctx.moveTo(hx, y0 + plotH);
            ctx.lineTo(hx, hy);
            ctx.stroke();
          }
        }
      }
      ctx.restore();

      // Sub-bin Peak Marker with Parabolic Interpolation
      if (result.peakFftFreqHz && result.peakFftDbv !== null) {
        const px = xForFreq(result.peakFftFreqHz);
        if (px >= padL && px <= padL + plotW) {
          const peakV = Math.pow(10, result.peakFftDbv / 20);
          const py = ampScale === "dbv" ? normYDbv(result.peakFftDbv) : normYLin(peakV);
          ctx.save();
          ctx.beginPath();
          ctx.rect(padL, y0, plotW, plotH);
          ctx.clip();
          ctx.fillStyle = markerAccent;
          ctx.beginPath();
          ctx.moveTo(px, py - 6);
          ctx.lineTo(px + 4, py);
          ctx.lineTo(px, py + 6);
          ctx.lineTo(px - 4, py);
          ctx.closePath();
          ctx.fill();

          ctx.font = `600 9.5px ${tokens.fontMono}`;
          ctx.textAlign = px > padL + plotW - 110 ? "right" : "left";
          const labelX = px > padL + plotW - 110 ? px - 6 : px + 6;
          ctx.fillText(
            ampScale === "dbv"
              ? `f0: ${formatEngineering(result.peakFftFreqHz, "Hz", 1)}`
              : `f0: ${formatEngineering(result.peakFftFreqHz, "Hz", 1)} (${formatEngineering(peakV, "V", 2)})`,
            labelX,
            Math.max(y0 + 18, py - 4),
          );
          ctx.restore();
        }
      }

      const nfftTotal = bins.length * 2;
      ctx.fillStyle = tokens.inkSecondary;
      ctx.textAlign = "left";
      ctx.font = `10px ${tokens.fontMono}`;
      ctx.fillText(
        ampScale === "dbv"
          ? `${nfftTotal}-pt FFT dBV & PSD dBV/√Hz · ${windowFunc.toUpperCase()} window`
          : `${nfftTotal}-pt FFT Linear Magnitude (Vrms) · ${windowFunc.toUpperCase()} window`,
        padL + 6,
        y0 + 11,
      );
    };

    if (viewMode === "bode") {
      drawBode(0, cssH);
    } else if (viewMode === "fft") {
      drawFftPsd(0, cssH);
    } else {
      const half = Math.floor(cssH / 2);
      drawBode(0, half - 2);
      ctx.strokeStyle = tokens.borderStrong;
      ctx.beginPath();
      ctx.moveTo(0, half);
      ctx.lineTo(cssW, half);
      ctx.stroke();
      drawFftPsd(half + 2, cssH - half - 2);
    }

    // Interactive crosshairs & on-canvas readout badge
    if (hoverPos && result) {
      const hx = hoverPos.x;
      const hy = hoverPos.y;
      const plotW = cssW - padL - padR;

      if (hx >= padL && hx <= padL + plotW) {
        ctx.save();
        ctx.strokeStyle = tokens.plotAxis;
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(hx, 0);
        ctx.lineTo(hx, cssH);
        ctx.moveTo(padL, hy);
        ctx.lineTo(padL + plotW, hy);
        ctx.stroke();
        ctx.setLineDash([]);

        const inTopHalf = viewMode === "bode" || (viewMode === "split" && hy < cssH / 2);
        let badgeText = "";

        if (inTopHalf && result.bode.length > 0) {
          const frac = (hx - padL) / plotW;
          const totalLogSpan = Math.log10(bodeMaxFreq) - Math.log10(bodeMinFreq);
          const visLogSpan = totalLogSpan / Math.max(1, freqZoom);
          const maxPan = totalLogSpan - visLogSpan;
          const curPan = Math.max(0, Math.min(maxPan, panFrac * totalLogSpan));
          const logMin = Math.log10(bodeMinFreq) + curPan;
          const f = Math.pow(10, logMin + frac * visLogSpan);
          let nearest = result.bode[0]!;
          for (const pt of result.bode) {
            if (Math.abs(pt.freq - f) < Math.abs(nearest.freq - f)) nearest = pt;
          }
          const linGain = Math.pow(10, nearest.magDb / 20);
          badgeText = `f = ${formatEngineering(nearest.freq, "Hz", 1)}  |  |H| = ${nearest.magDb.toFixed(2)} dB (Av = ${linGain.toFixed(3)})  |  ∠H = ${nearest.phaseDeg.toFixed(1)}°`;
        } else if (result.fftBins.length > 1) {
          const frac = (hx - padL) / plotW;
          const fStart = fftAxis === "log" ? Math.max(1, fftMinFreq) : Math.max(0, fftMinFreq);
          const fStop = Math.max(fStart + 20, fftMaxFreq);
          let f: number;
          if (fftAxis === "log") {
            const totalLogSpan = Math.log10(fStop) - Math.log10(fStart);
            const visLogSpan = totalLogSpan / Math.max(1, freqZoom);
            const maxPan = totalLogSpan - visLogSpan;
            const curPan = Math.max(0, Math.min(maxPan, panFrac * totalLogSpan));
            const logMin = Math.log10(fStart) + curPan;
            f = Math.pow(10, logMin + frac * visLogSpan);
          } else {
            const totalSpan = fStop - fStart;
            const visSpan = totalSpan / Math.max(1, freqZoom);
            const maxPan = totalSpan - visSpan;
            const curPan = Math.max(0, Math.min(maxPan, panFrac * totalSpan));
            f = (fStart + curPan) + frac * visSpan;
          }

          let nearest = result.fftBins[1]!;
          if (snapPeak && result.harmonics.length > 0) {
            let bestHarm = result.harmonics[0]!;
            for (const h of result.harmonics) {
              if (Math.abs(h.freqHz - f) < Math.abs(bestHarm.freqHz - f)) bestHarm = h;
            }
            f = bestHarm.freqHz;
          }

          for (const b of result.fftBins) {
            if (b.freq > 0 && Math.abs(b.freq - f) < Math.abs(nearest.freq - f)) nearest = b;
          }
          const vRms = Math.pow(10, nearest.magDbv / 20);
          badgeText = `f = ${formatEngineering(nearest.freq, "Hz", 1)}  |  Mag = ${formatEngineering(vRms, "V", 2)} (${nearest.magDbv.toFixed(1)} dBV)  |  PSD = ${nearest.psdDbvHz.toFixed(1)} dBV/√Hz`;
        }

        if (badgeText) {
          ctx.font = `600 11px ${tokens.fontMono}`;
          const tw = ctx.measureText(badgeText).width;
          const padX = 8;
          const padY = 5;
          const bw = tw + padX * 2;
          const bh = 14 + padY * 2;
          let bx = hx + 12;
          let by = hy - bh - 8;
          if (bx + bw > cssW - 8) bx = hx - bw - 12;
          if (by < 8) by = hy + 14;

          ctx.fillStyle = tokens.raised;
          ctx.strokeStyle = tokens.focus;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.roundRect(bx, by, bw, bh, 5);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = tokens.ink;
          ctx.textAlign = "left";
          ctx.fillText(badgeText, bx + padX, by + bh - padY - 2);
        }

        ctx.restore();
      }
    }

    ctx.restore();
  }, [
    result,
    loading,
    viewMode,
    fftAxis,
    ampScale,
    bodeMinFreq,
    bodeMaxFreq,
    fftMinFreq,
    fftMaxFreq,
    workspaceContext,
    canvasHeight,
    containerWidth,
    windowFunc,
    hoverPos,
    snapPeak,
    freqZoom,
    panFrac,
    themeRev,
  ]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    setIsPanning(true);
    setPanStart({ x: e.clientX, pan: panFrac });
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas || !result) return;
    const rect = canvas.getBoundingClientRect();
    const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
    const y = Math.max(0, Math.min(rect.height, e.clientY - rect.top));
    setHoverPos({ x, y });

    if (isPanning && panStart) {
      const plotW = Math.max(100, rect.width - 116);
      const dx = e.clientX - panStart.x;
      const dPan = -(dx / plotW) * (1 / Math.max(1, freqZoom));
      setPanFrac(Math.max(0, Math.min(1 - 1 / freqZoom, panStart.pan + dPan)));
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    setIsPanning(false);
    setPanStart(null);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const handlePointerLeave = () => {
    setHoverPos(null);
    setIsPanning(false);
    setPanStart(null);
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.3 : 0.77;
    setFreqZoom(prev => Math.max(1.0, Math.min(50, prev * factor)));
  };

  const handleWindowChange = (w: WindowFunctionType) => {
    setWindowFunc(w);
    onRefresh(w);
  };

  return (
    <div className="cs-spectrum-panel">
      <div className="cs-spectrum-formulas">
        {viewMode !== "fft" && <LatexFormula tex={BODE_TEX} />}
        {viewMode !== "bode" && <LatexFormula tex={PSD_TEX} />}
      </div>
      <div className="cs-spectrum-toolbar">
        <label className="cs-inline-field">
          <span>Probe Net</span>
          <select
            aria-label="Spectrum probe net"
            value={probeNet}
            onChange={e => onChangeProbeNet(e.target.value)}
          >
            {netChoices.map(nc => (
              <option key={nc.net} value={nc.net}>{nc.label}</option>
            ))}
          </select>
        </label>

        {sourceChoices.length > 0 && (
          <label className="cs-inline-field">
            <span>AC Source</span>
            <select
              aria-label="AC sweep excitation source"
              value={refSourceId ?? sourceChoices[0]!.id}
              onChange={e => onChangeRefSource(e.target.value)}
            >
              {sourceChoices.map(sc => (
                <option key={sc.id} value={sc.id}>{sc.label}</option>
              ))}
            </select>
          </label>
        )}

        <div className="cs-seg-group" role="group" aria-label="Spectral plot mode">
          {(["bode", "fft", "split"] as const).map(m => (
            <button
              key={m}
              type="button"
              className={`cs-btn-sm ${viewMode === m ? "active" : ""}`}
              onClick={() => setViewMode(m)}
            >
              {m === "bode" ? "Bode (AC)" : m === "fft" ? "FFT / PSD" : "Split"}
            </button>
          ))}
        </div>

        {viewMode !== "bode" && (
          <div className="cs-seg-group" role="group" aria-label="FFT frequency axis scale">
            {(["log", "linear"] as const).map(ax => (
              <button
                key={ax}
                type="button"
                className={`cs-btn-sm ${fftAxis === ax ? "active" : ""}`}
                onClick={() => setFftAxis(ax)}
              >
                {ax === "log" ? "Log f" : "Lin f"}
              </button>
            ))}
          </div>
        )}

        {viewMode !== "bode" && (
          <div className="cs-seg-group" role="group" aria-label="FFT amplitude scale">
            {(["dbv", "linear"] as const).map(sc => (
              <button
                key={sc}
                type="button"
                className={`cs-btn-sm ${ampScale === sc ? "active" : ""}`}
                onClick={() => setAmpScale(sc)}
                title={sc === "dbv" ? "Logarithmic dBV + PSD" : "Linear voltage amplitude |X(f)|"}
              >
                {sc === "dbv" ? "dBV" : "Linear V"}
              </button>
            ))}
          </div>
        )}

        <label className="cs-inline-field">
          <span>Window</span>
          <select
            aria-label="FFT window function"
            value={windowFunc}
            onChange={e => handleWindowChange(e.target.value as WindowFunctionType)}
          >
            <option value="hann">Hann</option>
            <option value="blackman">Blackman-Harris (-92dB)</option>
            <option value="flattop">Flat-Top (Exact V)</option>
            <option value="rect">Rectangular</option>
          </select>
        </label>

        <div className="cs-seg-group" role="group" aria-label="Frequency spectrum zoom controls">
          <button
            type="button"
            className="cs-btn-sm"
            onClick={() => setFreqZoom(z => Math.min(50, z * 1.35))}
            title="Zoom in on frequency axis"
          >
            Zoom +
          </button>
          <button
            type="button"
            className="cs-btn-sm"
            onClick={() => setFreqZoom(z => Math.max(1.0, z / 1.35))}
            title="Zoom out on frequency axis"
          >
            Zoom −
          </button>
          <button
            type="button"
            className="cs-btn-sm"
            onClick={() => { setFreqZoom(1.0); setPanFrac(0); }}
            title="Reset frequency zoom to 1:1"
          >
            Reset 1:1
          </button>
          <span className="cs-zoom-badge cs-mono" title="Current frequency axis zoom">
            {freqZoom.toFixed(1)}x
          </span>
        </div>

        <button
          type="button"
          className={`cs-btn-sm ${snapPeak ? "active" : ""}`}
          onClick={() => setSnapPeak(s => !s)}
          title="Snap hover cursor to nearest spectral peak"
        >
          Snap Peak
        </button>

        <button type="button" className="cs-btn-sm" onClick={() => onRefresh(windowFunc)}>
          {loading ? "Sweeping…" : "Sweep"}
        </button>

        <button
          type="button"
          className="cs-btn-sm primary"
          onClick={handleExportImage}
          title="Download high-resolution publication PNG of Bode & FFT spectrum"
        >
          Export PNG
        </button>
      </div>

      {workspaceContext && (workspaceContext.sources.length > 0 || result?.fftBins.length) && (
        <div className="cs-workspace-inputs-bar" role="region" aria-label="Workspace input frequency bands">
          {workspaceContext.sources.length > 0 && (
            <div className="cs-freq-chip-list">
              <span className="cs-band-label">Workspace Inputs:</span>
              {workspaceContext.sources.map(s => (
                <button
                  key={s.id}
                  type="button"
                  className="cs-freq-chip"
                  onClick={() => {
                    if (s.kind === "carrier" && workspaceContext.carrierFreqHz) {
                      handleSelectBandFocus("carrier");
                    } else if (s.kind === "message") {
                      handleSelectBandFocus("baseband");
                    } else {
                      handleSelectBandFocus("harmonics");
                    }
                  }}
                  title="Focus frequency plot around this workspace input"
                >
                  {s.label}: {formatEngineering(s.freqHz, "Hz", 1)}
                  {s.secondaryFreqHz ? ` / fm ${formatEngineering(s.secondaryFreqHz, "Hz", 1)}` : ""}
                </button>
              ))}
            </div>
          )}

          <div className="cs-seg-group" role="group" aria-label="Frequency band focus">
            <button
              type="button"
              className={`cs-btn-sm ${bandFocus === "auto" ? "active" : ""}`}
              onClick={() => handleSelectBandFocus("auto")}
            >
              Auto Band
            </button>
            <button
              type="button"
              className={`cs-btn-sm ${bandFocus === "full" ? "active" : ""}`}
              onClick={() => handleSelectBandFocus("full")}
            >
              Full Span
            </button>
            {workspaceContext.modFreqHz && (
              <button
                type="button"
                className={`cs-btn-sm ${bandFocus === "baseband" ? "active" : ""}`}
                onClick={() => handleSelectBandFocus("baseband")}
              >
                Baseband
              </button>
            )}
            {workspaceContext.carrierFreqHz && (
              <button
                type="button"
                className={`cs-btn-sm ${bandFocus === "carrier" ? "active" : ""}`}
                onClick={() => handleSelectBandFocus("carrier")}
              >
                Carrier ± Sidebands
              </button>
            )}
            <button
              type="button"
              className={`cs-btn-sm ${bandFocus === "harmonics" ? "active" : ""}`}
              onClick={() => handleSelectBandFocus("harmonics")}
            >
              Harmonics (1–5x)
            </button>
          </div>
        </div>
      )}

      <canvas
        ref={canvasRef}
        className="cs-spectrum-canvas"
        style={{ height: `${canvasHeight}px`, cursor: isPanning ? "grabbing" : "crosshair" }}
        aria-label="Circuit spectral characteristics plot"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onPointerLeave={handlePointerLeave}
        onWheel={handleWheel}
      />

      <div className="cs-spectrum-metrics">
        <div className="cs-metric-box">
          <small>DC / Low-f Gain</small>
          <strong>{result?.dcGainDb !== null && result?.dcGainDb !== undefined ? `${result.dcGainDb.toFixed(2)} dB` : "—"}</strong>
        </div>
        <div className="cs-metric-box">
          <small>−3 dB Cutoff</small>
          <strong>{result?.f3dbHz ? formatEngineering(result.f3dbHz, "Hz", 1) : "—"}</strong>
        </div>
        <div className="cs-metric-box">
          <small>Bode Peak &amp; Q</small>
          <strong>
            {result?.peakBodeFreqHz && result?.peakBodeDb !== null
              ? `${formatEngineering(result.peakBodeFreqHz, "Hz", 1)}${qualityFactor ? ` (Q=${qualityFactor.toFixed(1)})` : ` (${result.peakBodeDb.toFixed(1)} dB)`}`
              : "—"}
          </strong>
        </div>
        <div className="cs-metric-box">
          <small>FFT Peak</small>
          <strong>
            {result?.peakFftFreqHz && result?.peakFftDbv !== null
              ? `${formatEngineering(result.peakFftFreqHz, "Hz", 1)} (${result.peakFftDbv.toFixed(1)} dBV)`
              : "—"}
          </strong>
        </div>
        <div className="cs-metric-box">
          <small>Noise Floor / SNR</small>
          <strong>
            {result?.noiseFloorDbv !== null && result?.noiseFloorDbv !== undefined
              ? `${result.noiseFloorDbv.toFixed(1)} dBV${result.snrDb !== null ? ` · ${result.snrDb.toFixed(1)} dB` : ""}`
              : "—"}
          </strong>
        </div>
        <div className="cs-metric-box">
          <small>THD</small>
          <strong>
            {result?.thdPercent !== null && result?.thdPercent !== undefined
              ? `${result.thdPercent.toFixed(2)} %`
              : "—"}
          </strong>
        </div>
        {result?.sinadDb !== null && result?.sinadDb !== undefined && (
          <div className="cs-metric-box">
            <small>SINAD / ENOB</small>
            <strong>{`${result.sinadDb.toFixed(1)} dB · ${result.enob?.toFixed(1) ?? "—"} bits`}</strong>
          </div>
        )}
        {result?.sfdrDb !== null && result?.sfdrDb !== undefined && (
          <div className="cs-metric-box">
            <small>SFDR (Dynamic Range)</small>
            <strong>{`${result.sfdrDb.toFixed(1)} dBc`}</strong>
          </div>
        )}
      </div>

      {result && result.harmonics.length > 0 && (
        <div className="cs-harmonics-wrap">
          <table className="cs-harmonics-table" aria-label="Harmonic spectrum breakdown">
            <thead>
              <tr>
                <th>Harmonic</th>
                <th>Frequency</th>
                <th>Amplitude</th>
                <th>Level</th>
                <th>Rel</th>
              </tr>
            </thead>
            <tbody>
              {result.harmonics.map(h => (
                <tr key={h.order}>
                  <td>f{h.order}</td>
                  <td>{formatEngineering(h.freqHz, "Hz", 1)}</td>
                  <td>{formatEngineering(h.vRms, "V", 2)}</td>
                  <td>{h.magDbv.toFixed(1)} dBV</td>
                  <td>{h.relDb.toFixed(1)} dBc</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
