import { useEffect, useMemo, useRef, useState } from "react";
import { getPlotThemeTokens } from "../plot-theme";
import { formatEngineering } from "./catalog";
import type { ScopeChannelStats, ScopeSample } from "./types";

interface OscilloscopePanelProps {
  samples: readonly ScopeSample[];
  hasOscilloscope: boolean;
  ch1Connected: boolean;
  ch2Connected: boolean;
  canvasHeight?: number;
  workspaceMaxFreqHz?: number | undefined;
}

export type ScopeViewMode = "time" | "fft" | "split" | "xy";
export type TriggerSource = "free" | "ch1" | "ch2";
export type ScopeMathMode = "none" | "add" | "sub" | "mul";

const TIME_DIV_OPTIONS = [
  { label: "20 µs/div", value: 0.00002 },
  { label: "50 µs/div", value: 0.00005 },
  { label: "0.1 ms/div", value: 0.0001 },
  { label: "0.2 ms/div", value: 0.0002 },
  { label: "0.5 ms/div", value: 0.0005 },
  { label: "1 ms/div", value: 0.001 },
  { label: "2 ms/div", value: 0.002 },
  { label: "5 ms/div", value: 0.005 },
  { label: "10 ms/div", value: 0.01 },
  { label: "20 ms/div", value: 0.02 },
  { label: "50 ms/div", value: 0.05 },
];

const VOLTS_DIV_OPTIONS = [
  { label: "50 mV/div", value: 0.05 },
  { label: "0.1 V/div", value: 0.1 },
  { label: "0.2 V/div", value: 0.2 },
  { label: "0.5 V/div", value: 0.5 },
  { label: "1 V/div", value: 1 },
  { label: "2 V/div", value: 2 },
  { label: "5 V/div", value: 5 },
  { label: "10 V/div", value: 10 },
  { label: "20 V/div", value: 20 },
];

const FFT_WIN_N = 2048;
const FFT_PLOT_N = 8192;

function sampleUniformly(samples: readonly ScopeSample[], key: "ch1" | "ch2", t: number): number {
  if (samples.length === 0) return 0;
  if (samples.length === 1 || t <= samples[0]!.t) return samples[0]![key];
  const last = samples.length - 1;
  if (t >= samples[last]!.t) return samples[last]![key];
  let lo = 0;
  let hi = last;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (samples[mid]!.t <= t) lo = mid;
    else hi = mid;
  }
  const a = samples[lo]!;
  const b = samples[hi]!;
  const dt = b.t - a.t;
  const f = dt > 0 ? (t - a.t) / dt : 0;
  return a[key] + f * (b[key] - a[key]);
}

interface FftResult {
  freqs: Float64Array;
  magDbv: Float64Array;
  magLin: Float64Array;
  peakFreqHz: number | null;
  peakDbv: number;
  nyquistHz: number;
}

function computeFftSpectrum(samples: readonly ScopeSample[], key: "ch1" | "ch2"): FftResult | null {
  if (samples.length < 16) return null;
  const t0 = samples[0]!.t;
  const t1 = samples[samples.length - 1]!.t;
  const span = t1 - t0;
  if (span <= 1e-8) return null;

  const dt = span / FFT_WIN_N;
  const fs = 1 / dt;
  const re = new Float64Array(FFT_PLOT_N);
  const im = new Float64Array(FFT_PLOT_N);

  let mean = 0;
  for (let i = 0; i < FFT_WIN_N; i++) {
    const v = sampleUniformly(samples, key, t0 + i * dt);
    re[i] = v;
    mean += v;
  }
  mean /= FFT_WIN_N;

  // Apply Hann window (coherent gain = 0.5) on active samples; remaining 3x buffer stays zero-padded
  for (let i = 0; i < FFT_WIN_N; i++) {
    const w = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (FFT_WIN_N - 1)));
    re[i] = (re[i]! - mean) * w;
  }

  // Bit-reversal permutation
  for (let i = 1, j = 0; i < FFT_PLOT_N; i++) {
    let bit = FFT_PLOT_N >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const tr = re[i]!;
      re[i] = re[j]!;
      re[j] = tr;
    }
  }

  // Radix-2 Cooley-Tukey FFT on 4x zero-padded buffer for smooth interpolated spectral lobes
  for (let len = 2; len <= FFT_PLOT_N; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wLenRe = Math.cos(ang);
    const wLenIm = Math.sin(ang);
    for (let i = 0; i < FFT_PLOT_N; i += len) {
      let wRe = 1;
      let wIm = 0;
      const half = len >> 1;
      for (let j = 0; j < half; j++) {
        const uRe = re[i + j]!;
        const uIm = im[i + j]!;
        const vRe = re[i + j + half]! * wRe - im[i + j + half]! * wIm;
        const vIm = re[i + j + half]! * wIm + im[i + j + half]! * wRe;
        re[i + j] = uRe + vRe;
        im[i + j] = uIm + vIm;
        re[i + j + half] = uRe - vRe;
        im[i + j + half] = uIm - vIm;
        const nxtRe = wRe * wLenRe - wIm * wLenIm;
        wIm = wRe * wLenIm + wIm * wLenRe;
        wRe = nxtRe;
      }
    }
  }

  const bins = FFT_PLOT_N / 2;
  const freqs = new Float64Array(bins);
  const magDbv = new Float64Array(bins);
  const magLin = new Float64Array(bins);
  const scale = 2 / (FFT_WIN_N * 0.5 * Math.SQRT2); // RMS magnitude anchored to un-padded window energy

  let peakBin = 1;
  let peakVal = -1;
  for (let k = 0; k < bins; k++) {
    freqs[k] = (k * fs) / FFT_PLOT_N;
    const vRms = Math.hypot(re[k]!, im[k]!) * (k === 0 ? 1 / (FFT_WIN_N * 0.5) : scale);
    magLin[k] = vRms;
    const dbv = 20 * Math.log10(Math.max(1e-5, vRms));
    magDbv[k] = dbv;
    if (k >= 1 && vRms > peakVal) {
      peakVal = vRms;
      peakBin = k;
    }
  }

  let peakFreqHz: number | null = null;
  if (peakVal > 2e-3) {
    const a = peakBin > 1 ? magLin[peakBin - 1]! : magLin[peakBin]!;
    const b = magLin[peakBin]!;
    const c = peakBin + 1 < bins ? magLin[peakBin + 1]! : magLin[peakBin]!;
    const denom = a - 2 * b + c;
    const delta = Math.abs(denom) > 1e-12 ? Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / denom)) : 0;
    peakFreqHz = ((peakBin + delta) * fs) / FFT_PLOT_N;
  }

  return {
    freqs,
    magDbv,
    magLin,
    peakFreqHz,
    peakDbv: magDbv[peakBin] ?? -100,
    nyquistHz: fs * 0.5,
  };
}

export function computeChannelStats(
  samples: readonly ScopeSample[],
  key: "ch1" | "ch2",
  fallbackFreqSamples?: readonly ScopeSample[],
): ScopeChannelStats {
  if (samples.length === 0) {
    return { vMin: 0, vMax: 0, vpp: 0, vDc: 0, vRms: 0, freqHz: null, crestFactor: null };
  }
  let vMin = Infinity;
  let vMax = -Infinity;
  let intVal = 0;
  let intSq = 0;
  let span = 0;
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i]!;
    const v = s[key];
    if (v < vMin) vMin = v;
    if (v > vMax) vMax = v;
    if (i > 0) {
      const prev = samples[i - 1]!;
      const dt = Math.max(0, s.t - prev.t);
      span += dt;
      intVal += 0.5 * (v + prev[key]) * dt;
      intSq += 0.5 * (v * v + prev[key] * prev[key]) * dt;
    }
  }
  const vDc = span > 0 ? intVal / span : samples[0]![key];
  const vRms = span > 0 ? Math.sqrt(Math.max(0, intSq / span)) : Math.abs(vDc);
  const vpp = vMax - vMin;
  const crestFactor = vRms > 1e-4 ? Math.max(Math.abs(vMax), Math.abs(vMin)) / vRms : null;

  const estimateFreqHyst = (src: readonly ScopeSample[], refMin: number, refMax: number): number | null => {
    const swing = refMax - refMin;
    if (swing <= 0.015 || src.length < 10) return null;
    const mid = 0.5 * (refMin + refMax);
    const hyst = swing * 0.06;
    let armed = src[0]![key] < mid - hyst;
    const crossings: number[] = [];
    for (let i = 1; i < src.length; i++) {
      const a = src[i - 1]![key];
      const b = src[i]![key];
      if (!armed && b < mid - hyst) {
        armed = true;
      } else if (armed && a <= mid && b > mid) {
        const dt = src[i]!.t - src[i - 1]!.t;
        const frac = b !== a ? (mid - a) / (b - a) : 0;
        crossings.push(src[i - 1]!.t + frac * dt);
        armed = false;
      }
    }
    if (crossings.length >= 2) {
      const cSpan = crossings[crossings.length - 1]! - crossings[0]!;
      const periods = crossings.length - 1;
      if (cSpan > 1e-9) return periods / cSpan;
    }
    return null;
  };

  let freqHz = estimateFreqHyst(samples, vMin, vMax);
  const fftSource = fallbackFreqSamples && fallbackFreqSamples.length > samples.length ? fallbackFreqSamples : samples;
  if (freqHz === null && fallbackFreqSamples && fallbackFreqSamples.length > samples.length) {
    let fMin = Infinity;
    let fMax = -Infinity;
    for (const s of fallbackFreqSamples) {
      const v = s[key];
      if (v < fMin) fMin = v;
      if (v > fMax) fMax = v;
    }
    freqHz = estimateFreqHyst(fallbackFreqSamples, fMin, fMax);
  }
  const fft = computeFftSpectrum(fftSource, key);
  if (freqHz === null && fft?.peakFreqHz) {
    freqHz = fft.peakFreqHz;
  }

  return {
    vMin,
    vMax,
    vpp,
    vDc,
    vRms,
    freqHz,
    peakFreqHz: fft?.peakFreqHz ?? null,
    peakDbv: fft?.peakDbv ?? null,
    crestFactor,
  };
}

function findTriggerTime(samples: readonly ScopeSample[], key: "ch1" | "ch2", windowSec: number): number {
  if (samples.length < 2) return 0;
  const tEarliest = samples[0]!.t;
  const tLatest = samples[samples.length - 1]!.t;
  const totalSpan = tLatest - tEarliest;
  if (totalSpan <= windowSec) return tEarliest;

  let minV = Infinity;
  let maxV = -Infinity;
  for (let i = 0; i < samples.length; i++) {
    const v = samples[i]![key];
    if (v < minV) minV = v;
    if (v > maxV) maxV = v;
  }
  const swing = maxV - minV;
  if (swing < 0.02) return tLatest - windowSec;

  const mid = 0.5 * (minV + maxV);
  const hyst = swing * 0.08;
  const minTrig = tEarliest + windowSec * 0.5;
  const maxTrig = tLatest - windowSec * 0.5;

  // Deterministic forward rising-edge scan with Schmitt hysteresis so trigger locks without jitter
  let armed = false;
  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1]!;
    const b = samples[i]!;
    if (a[key] < mid - hyst) armed = true;
    if (b.t < minTrig) continue;
    if (a.t > maxTrig) break;
    if (armed && a[key] <= mid && b[key] > mid) {
      const dt = b.t - a.t;
      const frac = b[key] !== a[key] ? (mid - a[key]) / (b[key] - a[key]) : 0;
      return Math.max(minTrig, Math.min(maxTrig, a.t + frac * dt));
    }
  }
  return Math.max(tEarliest, Math.min(tLatest - windowSec * 0.5, minTrig));
}

export function OscilloscopePanel({
  samples,
  hasOscilloscope,
  ch1Connected,
  ch2Connected,
  canvasHeight = 320,
  workspaceMaxFreqHz,
}: OscilloscopePanelProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [timeDiv, setTimeDiv] = useState<number>(0.002);
  const [voltsDiv, setVoltsDiv] = useState<number>(2);
  const [viewMode, setViewMode] = useState<ScopeViewMode>("time");
  const [fftScale, setFftScale] = useState<"dbv" | "linear">("dbv");
  const [fftAxis, setFftAxis] = useState<"linear" | "log">("linear");
  const [trigSource, setTrigSource] = useState<TriggerSource>("ch1");
  const [mathMode, setMathMode] = useState<ScopeMathMode>("none");
  const [hold, setHold] = useState<boolean>(false);
  const [heldSamples, setHeldSamples] = useState<readonly ScopeSample[]>([]);

  // Interactive zoom & horizontal pan
  const [timeZoom, setTimeZoom] = useState<number>(1.0);
  const [panSec, setPanSec] = useState<number>(0);
  const [isPanning, setIsPanning] = useState<boolean>(false);
  const [panStart, setPanStart] = useState<{ x: number; pan: number } | null>(null);

  // Dual measurement cursors (Cursor A & Cursor B)
  const [cursorsEnabled, setCursorsEnabled] = useState<boolean>(false);
  const [cursorAFrac, setCursorAFrac] = useState<number>(0.3);
  const [cursorBFrac, setCursorBFrac] = useState<number>(0.7);
  const [draggingCursor, setDraggingCursor] = useState<"A" | "B" | null>(null);

  // Live hover inspection (crosshair & (x, y) readout)
  const [hoverPos, setHoverPos] = useState<{ x: number; y: number } | null>(null);
  const [containerWidth, setContainerWidth] = useState<number>(680);
  const [themeRev, setThemeRev] = useState<number>(0);
  const autoScaledOnceRef = useRef<boolean>(false);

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

  const sourceSamples = hold ? heldSamples : samples;

  const { displayedSamples, tStart, tWindow } = useMemo(() => {
    const baseWin = timeDiv * 10;
    const win = baseWin / Math.max(0.1, timeZoom);
    if (sourceSamples.length === 0) return { displayedSamples: [] as ScopeSample[], tStart: 0, tWindow: win };
    const tEarliest = sourceSamples[0]!.t;
    const tLatest = sourceSamples[sourceSamples.length - 1]!.t;
    const tSpan = tLatest - tEarliest;

    if (tSpan < win && tSpan > 1e-9) {
      // Seamlessly extend periodic steady waveform across 100% of requested time window
      const nOut = Math.min(3600, Math.max(600, Math.round(sourceSamples.length * (win / tSpan))));
      const tiled: ScopeSample[] = new Array(nOut);
      for (let i = 0; i < nOut; i++) {
        const dtWin = (win * i) / (nOut - 1);
        const tOut = tEarliest + dtWin;
        const wrappedOffset = (((dtWin + panSec) % tSpan) + tSpan) % tSpan;
        const tSrc = tEarliest + wrappedOffset;
        tiled[i] = {
          t: tOut,
          ch1: sampleUniformly(sourceSamples, "ch1", tSrc),
          ch2: sampleUniformly(sourceSamples, "ch2", tSrc),
        };
      }
      return { displayedSamples: tiled, tStart: tEarliest, tWindow: win };
    }

    let start: number;
    let tTrig: number | null = null;
    if (trigSource === "ch1" && ch1Connected) {
      tTrig = findTriggerTime(sourceSamples, "ch1", win);
    } else if (trigSource === "ch2" && ch2Connected) {
      tTrig = findTriggerTime(sourceSamples, "ch2", win);
    }
    if (tTrig !== null) {
      start = tTrig - win * 0.5 + panSec;
    } else {
      start = tLatest - win + panSec;
    }
    // Always keep the full [start, start + win] window inside [tEarliest, tLatest] so trace reaches 100% width
    start = Math.max(tEarliest, Math.min(tLatest - win, start));
    const end = start + win;
    const pad = (win / 10) * 0.1;
    return {
      displayedSamples: sourceSamples.filter(s => s.t >= start - pad && s.t <= end + pad),
      tStart: start,
      tWindow: win,
    };
  }, [sourceSamples, timeDiv, timeZoom, panSec, trigSource, ch1Connected, ch2Connected]);

  const ch1Stats = useMemo(
    () => computeChannelStats(displayedSamples, "ch1", sourceSamples),
    [displayedSamples, sourceSamples],
  );
  const ch2Stats = useMemo(
    () => computeChannelStats(displayedSamples, "ch2", sourceSamples),
    [displayedSamples, sourceSamples],
  );

  // Calculate phase shift between CH1 and CH2 when both are active
  const phaseDiffDeg = useMemo(() => {
    if (!ch1Connected || !ch2Connected || displayedSamples.length < 16) return null;
    const fRef = ch1Stats.freqHz ?? ch2Stats.freqHz;
    if (!fRef || fRef <= 0) return null;
    let sumCross = 0;
    let count = 0;
    for (let i = 0; i < displayedSamples.length; i++) {
      const s = displayedSamples[i]!;
      sumCross += s.ch1 * s.ch2;
      count++;
    }
    const meanCross = count > 0 ? sumCross / count : 0;
    const denom = ch1Stats.vRms * ch2Stats.vRms;
    if (denom < 1e-4) return null;
    const cosPhi = Math.max(-1, Math.min(1, meanCross / denom));
    return (Math.acos(cosPhi) * 180) / Math.PI;
  }, [ch1Connected, ch2Connected, displayedSamples, ch1Stats, ch2Stats]);

  const fftCh1 = useMemo(
    () => (ch1Connected && viewMode !== "time" && viewMode !== "xy" ? computeFftSpectrum(sourceSamples, "ch1") : null),
    [sourceSamples, ch1Connected, viewMode],
  );
  const fftCh2 = useMemo(
    () => (ch2Connected && viewMode !== "time" && viewMode !== "xy" ? computeFftSpectrum(sourceSamples, "ch2") : null),
    [sourceSamples, ch2Connected, viewMode],
  );

  const toggleHold = () => {
    if (!hold) {
      setHeldSamples(samples.slice());
      setHold(true);
    } else {
      setHold(false);
    }
  };

  useEffect(() => {
    if (!hasOscilloscope || samples.length < 16) {
      if (!hasOscilloscope || samples.length === 0) autoScaledOnceRef.current = false;
      return;
    }
    if (autoScaledOnceRef.current) return;
    let maxAbs = 0;
    for (const s of samples) {
      if (ch1Connected) maxAbs = Math.max(maxAbs, Math.abs(s.ch1));
      if (ch2Connected) maxAbs = Math.max(maxAbs, Math.abs(s.ch2));
    }
    if (maxAbs < 0.02) return;
    autoScaledOnceRef.current = true;

    const chosenV = VOLTS_DIV_OPTIONS.find(o => o.value >= maxAbs / 3.2)?.value ?? 20;
    setVoltsDiv(chosenV);

    const ch1Full = ch1Connected ? computeChannelStats(samples, "ch1") : null;
    const ch2Full = ch2Connected ? computeChannelStats(samples, "ch2") : null;
    const fRef = ch1Full?.freqHz ?? ch2Full?.freqHz ?? ch1Full?.peakFreqHz ?? ch2Full?.peakFreqHz;
    if (fRef && fRef > 1) {
      const targetTDiv = (3.5 / fRef) / 10;
      const chosenT = TIME_DIV_OPTIONS.reduce((best, o) =>
        Math.abs(o.value - targetTDiv) < Math.abs(best.value - targetTDiv) ? o : best,
      ).value;
      setTimeDiv(chosenT);
    }
  }, [hasOscilloscope, samples, ch1Connected, ch2Connected]);

  const handleAutoScale = () => {
    const src = hold ? heldSamples : samples;
    if (src.length === 0) return;
    let maxAbs = 0.05;
    for (const s of src) {
      if (ch1Connected) maxAbs = Math.max(maxAbs, Math.abs(s.ch1));
      if (ch2Connected) maxAbs = Math.max(maxAbs, Math.abs(s.ch2));
    }
    const targetVDiv = maxAbs / 3.2;
    const chosenV = VOLTS_DIV_OPTIONS.find(o => o.value >= targetVDiv)?.value ?? 20;
    setVoltsDiv(chosenV);

    const ch1Full = ch1Connected ? computeChannelStats(src, "ch1") : null;
    const ch2Full = ch2Connected ? computeChannelStats(src, "ch2") : null;
    const fRef = ch1Full?.freqHz ?? ch2Full?.freqHz ?? ch1Stats.freqHz ?? ch2Stats.freqHz;
    if (fRef && fRef > 1) {
      const targetTDiv = (3.5 / fRef) / 10;
      const chosenT = TIME_DIV_OPTIONS.reduce((best, o) =>
        Math.abs(o.value - targetTDiv) < Math.abs(best.value - targetTDiv) ? o : best,
      ).value;
      setTimeDiv(chosenT);
      setTimeZoom(1);
      setPanSec(0);
    } else {
      const span = src[src.length - 1]!.t - src[0]!.t;
      if (span > 0) {
        const targetTDiv = span / 10;
        const chosenT = TIME_DIV_OPTIONS.reduce((best, o) =>
          Math.abs(o.value - targetTDiv) < Math.abs(best.value - targetTDiv) ? o : best,
        ).value;
        setTimeDiv(chosenT);
        setTimeZoom(1);
        setPanSec(0);
      }
    }
  };

  // Export current oscilloscope screen as high-resolution PNG
  const handleExportImage = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    // Create a 2x-resolution export canvas with engineering title bar and telemetry box
    const expCanvas = document.createElement("canvas");
    const dpr = 2;
    const w = canvas.width || 800;
    const h = canvas.height || 440;
    const bannerH = 48 * dpr;
    const footerH = 44 * dpr;
    expCanvas.width = w;
    expCanvas.height = h + bannerH + footerH;
    const eCtx = expCanvas.getContext("2d");
    if (!eCtx) return;

    const tokens = getPlotThemeTokens();

    // Background
    eCtx.fillStyle = tokens.plotBg;
    eCtx.fillRect(0, 0, expCanvas.width, expCanvas.height);

    // Top Header Banner
    eCtx.fillStyle = tokens.panel;
    eCtx.fillRect(0, 0, expCanvas.width, bannerH);
    eCtx.strokeStyle = tokens.borderStrong;
    eCtx.beginPath();
    eCtx.moveTo(0, bannerH);
    eCtx.lineTo(expCanvas.width, bannerH);
    eCtx.stroke();

    eCtx.fillStyle = tokens.ink;
    eCtx.font = `600 ${14 * dpr}px ${tokens.fontSans}`;
    eCtx.fillText("OpenEE Lab · 2-Channel Virtual Oscilloscope", 14 * dpr, 28 * dpr);

    eCtx.fillStyle = tokens.muted;
    eCtx.font = `${10 * dpr}px ${tokens.fontMono}`;
    eCtx.textAlign = "right";
    const dateStr = new Date().toISOString().replace("T", " ").slice(0, 19) + " UTC";
    eCtx.fillText(dateStr, expCanvas.width - 14 * dpr, 28 * dpr);

    // Draw main scope canvas content
    eCtx.drawImage(canvas, 0, bannerH, w, h);

    // Bottom Telemetry Footer
    eCtx.fillStyle = tokens.panel;
    eCtx.fillRect(0, bannerH + h, expCanvas.width, footerH);
    eCtx.strokeStyle = tokens.borderStrong;
    eCtx.beginPath();
    eCtx.moveTo(0, bannerH + h);
    eCtx.lineTo(expCanvas.width, bannerH + h);
    eCtx.stroke();

    eCtx.textAlign = "left";
    eCtx.font = `${10.5 * dpr}px ${tokens.fontMono}`;

    // CH1 readout
    eCtx.fillStyle = tokens.plotTrace;
    const ch1Str = ch1Connected
      ? `CH1: ${ch1Stats.vpp.toFixed(2)} Vpp | ${ch1Stats.vRms.toFixed(2)} Vrms | ${ch1Stats.freqHz ? `${ch1Stats.freqHz.toFixed(1)} Hz` : "—"}`
      : "CH1: Open";
    eCtx.fillText(ch1Str, 14 * dpr, bannerH + h + 26 * dpr);

    // CH2 readout
    eCtx.fillStyle = tokens.inkSecondary;
    const ch2Str = ch2Connected
      ? `CH2: ${ch2Stats.vpp.toFixed(2)} Vpp | ${ch2Stats.vRms.toFixed(2)} Vrms | ${ch2Stats.freqHz ? `${ch2Stats.freqHz.toFixed(1)} Hz` : "—"}`
      : "CH2: Open";
    eCtx.fillText(ch2Str, 340 * dpr, bannerH + h + 26 * dpr);

    // Settings
    eCtx.fillStyle = tokens.muted;
    eCtx.textAlign = "right";
    const setStr = `${(timeDiv * 1000).toFixed(2)} ms/div · ${(voltsDiv).toFixed(1)} V/div · Trig: ${trigSource.toUpperCase()}`;
    eCtx.fillText(setStr, expCanvas.width - 14 * dpr, bannerH + h + 26 * dpr);

    // Trigger download
    const url = expCanvas.toDataURL("image/png");
    const a = document.createElement("a");
    a.href = url;
    a.download = `oscilloscope-capture-${Date.now()}.png`;
    a.click();
  };

  // Canvas render loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const tokens = getPlotThemeTokens();
    const ch1Color = tokens.plotTrace;
    const ch1Glow = tokens.isDark ? "rgba(247, 191, 139, 0.28)" : "rgba(184, 93, 11, 0.16)";
    const ch1FillTop = tokens.isDark ? "rgba(247, 191, 139, 0.20)" : "rgba(184, 93, 11, 0.14)";
    const ch2Color = tokens.inkSecondary;
    const ch2Glow = tokens.isDark ? "rgba(208, 214, 224, 0.22)" : "rgba(60, 65, 73, 0.16)";
    const ch2FillTop = tokens.isDark ? "rgba(208, 214, 224, 0.14)" : "rgba(60, 65, 73, 0.10)";
    const mathColor = tokens.focus;
    const mathGlow = "rgba(94, 105, 209, 0.34)";

    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const cssW = Math.max(300, Math.round(rect.width || 600));
    const cssH = canvasHeight;
    if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
    }

    ctx.save();
    ctx.scale(dpr, dpr);

    // Scope surface background
    ctx.fillStyle = tokens.plotBg;
    ctx.fillRect(0, 0, cssW, cssH);

    const drawGrid = (top: number, height: number, cols = 10, rows = 8) => {
      ctx.strokeStyle = tokens.plotGrid;
      ctx.lineWidth = 1;
      for (let c = 1; c < cols; c++) {
        const x = (c / cols) * cssW;
        ctx.beginPath();
        ctx.moveTo(x, top);
        ctx.lineTo(x, top + height);
        ctx.stroke();
      }
      for (let r = 1; r < rows; r++) {
        const y = top + (r / rows) * height;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(cssW, y);
        ctx.stroke();
      }

      // Center crosshairs
      const midY = top + height / 2;
      ctx.strokeStyle = tokens.plotAxis;
      ctx.beginPath();
      ctx.moveTo(0, midY);
      ctx.lineTo(cssW, midY);
      ctx.moveTo(cssW / 2, top);
      ctx.lineTo(cssW / 2, top + height);
      ctx.stroke();

      // Tick marks on center axes
      const tickSize = 3;
      for (let c = 1; c < cols * 5; c++) {
        const x = (c / (cols * 5)) * cssW;
        ctx.beginPath();
        ctx.moveTo(x, midY - tickSize);
        ctx.lineTo(x, midY + tickSize);
        ctx.stroke();
      }
      for (let r = 1; r < rows * 5; r++) {
        const y = top + (r / (rows * 5)) * height;
        ctx.beginPath();
        ctx.moveTo(cssW / 2 - tickSize, y);
        ctx.lineTo(cssW / 2 + tickSize, y);
        ctx.stroke();
      }
    };

    const drawTimeRegion = (top: number, height: number) => {
      drawGrid(top, height, 10, 8);
      const rows = 8;
      const midY = top + height / 2;

      // Crisp division labels along voltage and time axes
      ctx.fillStyle = tokens.plotLabel;
      ctx.font = `9.5px ${tokens.fontMono}`;
      ctx.textAlign = "left";
      for (const divOffset of [3, 2, 1, 0, -1, -2, -3]) {
        const y = midY - (divOffset * (height / rows));
        const vVal = divOffset * voltsDiv;
        const lbl = vVal === 0 ? "0V" : `${vVal > 0 ? "+" : ""}${Math.abs(vVal) < 1 ? vVal.toFixed(2) : vVal.toFixed(1)}V`;
        ctx.fillText(lbl, 6, y - 3);
      }
      ctx.textAlign = "center";
      for (let c = 1; c < 10; c += 2) {
        const x = (c / 10) * cssW;
        const tRel = (c / 10) * tWindow;
        ctx.fillText(formatEngineering(tRel, "s", 1), x, top + height - 5);
      }

      if (displayedSamples.length >= 2 && hasOscilloscope) {
        const pxPerVolt = (height / rows) / voltsDiv;

        const renderPointsTrace = (points: { x: number; y: number }[], strokeColor: string, glowColor: string) => {
          if (points.length < 2) return;
          const avgDx = (points[points.length - 1]!.x - points[0]!.x) / (points.length - 1);
          const denseCarrier = points.length > cssW * 1.6;
          ctx.strokeStyle = strokeColor;
          ctx.lineJoin = "round";
          ctx.lineCap = "round";
          ctx.shadowColor = glowColor;
          ctx.shadowBlur = denseCarrier ? 1.5 : 3.5;
          ctx.lineWidth = denseCarrier ? 1.25 : 1.9;
          ctx.beginPath();
          if (avgDx >= 2.2 && points.length >= 4) {
            // Smooth Catmull-Rom cubic spline interpolation for continuous bandlimited analog trace
            ctx.moveTo(points[0]!.x, points[0]!.y);
            for (let i = 0; i < points.length - 1; i++) {
              const p0 = i > 0 ? points[i - 1]! : points[i]!;
              const p1 = points[i]!;
              const p2 = points[i + 1]!;
              const p3 = i + 2 < points.length ? points[i + 2]! : p2;
              const cp1x = p1.x + (p2.x - p0.x) / 6;
              const cp1y = p1.y + (p2.y - p0.y) / 6;
              const cp2x = p2.x - (p3.x - p1.x) / 6;
              const cp2y = p2.y - (p3.y - p1.y) / 6;
              ctx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, p2.x, p2.y);
            }
          } else if (points.length > cssW * 5) {
            // Extreme zoom-out: peak-detect min/max envelope per pixel column
            const colBuckets = new Map<number, { entry: number; min: number; max: number; exit: number }>();
            for (const p of points) {
              const col = Math.round(p.x);
              const b = colBuckets.get(col);
              if (!b) colBuckets.set(col, { entry: p.y, min: p.y, max: p.y, exit: p.y });
              else {
                if (p.y < b.min) b.min = p.y;
                if (p.y > b.max) b.max = p.y;
                b.exit = p.y;
              }
            }
            const cols = Array.from(colBuckets.keys()).sort((a, b) => a - b);
            let started = false;
            for (const col of cols) {
              const b = colBuckets.get(col)!;
              if (!started) {
                ctx.moveTo(col, b.entry);
                started = true;
              } else {
                ctx.lineTo(col, b.entry);
              }
              ctx.lineTo(col, b.min);
              ctx.lineTo(col, b.max);
              ctx.lineTo(col, b.exit);
            }
          } else {
            // Direct sub-pixel anti-aliased analog polyline
            ctx.moveTo(points[0]!.x, points[0]!.y);
            for (let i = 1; i < points.length; i++) {
              ctx.lineTo(points[i]!.x, points[i]!.y);
            }
          }
          ctx.stroke();
        };

        const drawTrace = (key: "ch1" | "ch2", color: string, glowColor: string) => {
          ctx.save();
          ctx.beginPath();
          ctx.rect(0, top, cssW, height);
          ctx.clip();
          const pts: { x: number; y: number }[] = [];
          for (let i = 0; i < displayedSamples.length; i++) {
            const s = displayedSamples[i]!;
            const x = ((s.t - tStart) / tWindow) * cssW;
            const y = midY - s[key] * pxPerVolt;
            pts.push({ x, y });
          }
          renderPointsTrace(pts, color, glowColor);
          ctx.restore();
        };

        if (ch1Connected) drawTrace("ch1", ch1Color, ch1Glow);
        if (ch2Connected) drawTrace("ch2", ch2Color, ch2Glow);

        // Math trace (CH1 + CH2, CH1 - CH2, CH1 * CH2)
        if (mathMode !== "none" && ch1Connected && ch2Connected) {
          ctx.save();
          ctx.beginPath();
          ctx.rect(0, top, cssW, height);
          ctx.clip();
          const pts: { x: number; y: number }[] = [];
          for (let i = 0; i < displayedSamples.length; i++) {
            const s = displayedSamples[i]!;
            let mVal = 0;
            if (mathMode === "add") mVal = s.ch1 + s.ch2;
            else if (mathMode === "sub") mVal = s.ch1 - s.ch2;
            else if (mathMode === "mul") mVal = s.ch1 * s.ch2;
            const x = ((s.t - tStart) / tWindow) * cssW;
            const y = midY - mVal * pxPerVolt;
            pts.push({ x, y });
          }
          renderPointsTrace(pts, mathColor, mathGlow);
          ctx.restore();
        }

        // Draggable Measurement Cursors
        if (cursorsEnabled) {
          const xA = cursorAFrac * cssW;
          const xB = cursorBFrac * cssW;

          // Cursor A (accent dashed)
          ctx.strokeStyle = ch1Color;
          ctx.lineWidth = 1.5;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.moveTo(xA, top);
          ctx.lineTo(xA, top + height);
          ctx.stroke();

          // Cursor B (secondary dashed)
          ctx.strokeStyle = ch2Color;
          ctx.beginPath();
          ctx.moveTo(xB, top);
          ctx.lineTo(xB, top + height);
          ctx.stroke();
          ctx.setLineDash([]);

          // Cursor handle tags
          const tagTextColor = tokens.isDark ? "#08090a" : "#ffffff";
          ctx.font = `600 9px ${tokens.fontMono}`;
          ctx.textAlign = "center";
          ctx.fillStyle = ch1Color;
          ctx.fillRect(xA - 10, top + 2, 20, 14);
          ctx.fillStyle = tagTextColor;
          ctx.fillText("A", xA, top + 12);

          ctx.fillStyle = ch2Color;
          ctx.fillRect(xB - 10, top + 2, 20, 14);
          ctx.fillStyle = tagTextColor;
          ctx.fillText("B", xB, top + 12);
        }
      } else {
        ctx.fillStyle = tokens.muted;
        ctx.font = `12px ${tokens.fontMono}`;
        ctx.textAlign = "center";
        ctx.fillText(hasOscilloscope ? "Sampling circuit signals…" : "No Oscilloscope connected", cssW / 2, midY - 4);
      }
    };

    const drawFftRegion = (top: number, height: number) => {
      drawGrid(top, height, 10, 5);
      const ref = fftCh1 ?? fftCh2;
      if (!ref || !hasOscilloscope) {
        ctx.fillStyle = tokens.muted;
        ctx.font = `12px ${tokens.fontMono}`;
        ctx.textAlign = "center";
        ctx.fillText("FFT awaiting steady periodic samples…", cssW / 2, top + height / 2);
        return;
      }

      const dbMin = -100;
      const dbMax = 25;
      const refMax = Math.max(
        workspaceMaxFreqHz ?? 0,
        ch1Stats.peakFreqHz ?? 0,
        ch2Stats.peakFreqHz ?? 0,
        500,
      );
      const maxFreqPlot = Math.min(ref.nyquistHz, Math.max(1500, refMax * 2.4));
      const minFreqPlot = fftAxis === "log" ? Math.max(10, ref.freqs[1] ?? 10) : 0;
      const padL = 44;
      const plotW = Math.max(100, cssW - padL - 10);
      const yBot = top + height - 16;
      const plotH = Math.max(30, yBot - (top + 18));

      const xForFftFreq = (f: number) => {
        if (fftAxis === "log") {
          const l0 = Math.log10(minFreqPlot);
          const l1 = Math.log10(Math.max(minFreqPlot * 2, maxFreqPlot));
          return padL + ((Math.log10(Math.max(minFreqPlot, f)) - l0) / (l1 - l0)) * plotW;
        }
        return padL + (f / maxFreqPlot) * plotW;
      };

      // Determine linear max Vrms when Linear V mode is selected
      let linMaxV = 1;
      if (fftScale === "linear") {
        let pMax = 0.05;
        for (const sp of [fftCh1, fftCh2]) {
          if (!sp) continue;
          for (let k = 1; k < sp.freqs.length; k++) {
            const f = sp.freqs[k]!;
            if (f > maxFreqPlot) break;
            if (f >= minFreqPlot && sp.magLin[k]! > pMax) pMax = sp.magLin[k]!;
          }
        }
        linMaxV = pMax * 1.18;
      }

      const drawSpec = (spec: FftResult, color: string, fillTop: string, glow: string) => {
        const pts: { x: number; y: number }[] = [];
        for (let k = 1; k < spec.freqs.length; k++) {
          const f = spec.freqs[k]!;
          if (f > maxFreqPlot) break;
          if (f < minFreqPlot) continue;
          const x = xForFftFreq(f);
          const norm =
            fftScale === "dbv"
              ? Math.max(0, Math.min(1, (spec.magDbv[k]! - dbMin) / (dbMax - dbMin)))
              : Math.max(0, Math.min(1, spec.magLin[k]! / linMaxV));
          const y = yBot - norm * plotH;
          pts.push({ x, y });
        }
        if (pts.length < 2) return;

        // Peak-hold bucket reduction if bins exceed pixels
        let drawPts = pts;
        if (pts.length > plotW * 1.35) {
          const buckets = new Map<number, { x: number; y: number }>();
          for (const p of pts) {
            const b = Math.floor(p.x);
            const cur = buckets.get(b);
            if (!cur || p.y < cur.y) buckets.set(b, p);
          }
          drawPts = Array.from(buckets.entries())
            .sort((a, b) => a[0] - b[0])
            .map(([, p]) => p);
        }

        const traceSmooth = () => {
          ctx.moveTo(drawPts[0]!.x, drawPts[0]!.y);
          if (drawPts.length < 4) {
            for (let i = 1; i < drawPts.length; i++) ctx.lineTo(drawPts[i]!.x, drawPts[i]!.y);
            return;
          }
          for (let i = 0; i < drawPts.length - 1; i++) {
            const p0 = i > 0 ? drawPts[i - 1]! : drawPts[i]!;
            const p1 = drawPts[i]!;
            const p2 = drawPts[i + 1]!;
            const p3 = i + 2 < drawPts.length ? drawPts[i + 2]! : p2;
            const cp1x = p1.x + (p2.x - p0.x) / 6;
            const cp1y = p1.y + (p2.y - p0.y) / 6;
            const cp2x = p2.x - (p3.x - p1.x) / 6;
            const cp2y = p2.y - (p3.y - p1.y) / 6;
            ctx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, p2.x, p2.y);
          }
        };

        ctx.save();
        ctx.beginPath();
        ctx.rect(padL, top + 14, plotW, plotH + 4);
        ctx.clip();

        const grad = ctx.createLinearGradient(0, top + 18, 0, yBot);
        grad.addColorStop(0, fillTop);
        grad.addColorStop(1, "transparent");
        ctx.fillStyle = grad;
        ctx.beginPath();
        traceSmooth();
        ctx.lineTo(drawPts[drawPts.length - 1]!.x, yBot);
        ctx.lineTo(drawPts[0]!.x, yBot);
        ctx.closePath();
        ctx.fill();

        ctx.shadowColor = glow;
        ctx.shadowBlur = 3;
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.8;
        ctx.lineJoin = "round";
        ctx.lineCap = "round";
        ctx.beginPath();
        traceSmooth();
        ctx.stroke();
        ctx.restore();
      };

      if (fftCh1) drawSpec(fftCh1, ch1Color, ch1FillTop, ch1Glow);
      if (fftCh2) drawSpec(fftCh2, ch2Color, ch2FillTop, ch2Glow);

      // Left Y-axis ticks
      ctx.fillStyle = tokens.plotLabel;
      ctx.font = `9px ${tokens.fontMono}`;
      ctx.textAlign = "right";
      if (fftScale === "dbv") {
        for (const db of [20, 0, -20, -40, -60, -80, -100]) {
          const norm = (db - dbMin) / (dbMax - dbMin);
          const y = yBot - norm * plotH;
          if (y >= top + 16 && y <= yBot + 2) ctx.fillText(`${db}`, padL - 4, y + 3);
        }
      } else {
        for (let i = 0; i <= 4; i++) {
          const v = (linMaxV * i) / 4;
          const y = yBot - (i / 4) * plotH;
          ctx.fillText(v === 0 ? "0V" : formatEngineering(v, "V", 1).replace(/\s+/g, ""), padL - 4, y + 3);
        }
      }

      // Bottom frequency axis ticks
      ctx.textAlign = "center";
      if (fftAxis === "log") {
        const l0 = Math.log10(minFreqPlot);
        const l1 = Math.log10(Math.max(minFreqPlot * 2, maxFreqPlot));
        for (let exp = Math.floor(l0); exp <= Math.ceil(l1); exp++) {
          const dec = Math.pow(10, exp);
          if (dec >= minFreqPlot && dec <= maxFreqPlot) {
            const x = xForFftFreq(dec);
            ctx.fillText(formatEngineering(dec, "Hz", 0).replace(/\s+/g, ""), x, top + height - 4);
          }
        }
      } else {
        for (let c = 0; c <= 5; c++) {
          const f = (c / 5) * maxFreqPlot;
          const x = padL + (c / 5) * plotW;
          ctx.fillText(formatEngineering(f, "Hz", 1), c === 5 ? x - 14 : x, top + height - 4);
        }
      }

      ctx.fillStyle = tokens.inkSecondary;
      ctx.font = `10px ${tokens.fontMono}`;
      ctx.textAlign = "left";
      ctx.fillText(
        `${FFT_PLOT_N}-pt FFT · ${formatEngineering(minFreqPlot, "Hz", 0)}–${formatEngineering(maxFreqPlot, "Hz", 1)} · ${fftScale === "dbv" ? "dBV" : "Linear Vrms"}`,
        padL + 4,
        top + 13,
      );
    };

    const drawXyRegion = (top: number, height: number) => {
      drawGrid(top, height, 10, 8);
      const midX = cssW / 2;
      const midY = top + height / 2;
      const pxPerVoltX = (cssW / 10) / voltsDiv;
      const pxPerVoltY = (height / 8) / voltsDiv;

      if (displayedSamples.length >= 2 && ch1Connected && ch2Connected) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, top, cssW, height);
        ctx.clip();
        ctx.shadowColor = ch1Glow;
        ctx.shadowBlur = 4;
        ctx.strokeStyle = ch1Color;
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        let started = false;
        for (let i = 0; i < displayedSamples.length; i++) {
          const s = displayedSamples[i]!;
          const x = midX + s.ch1 * pxPerVoltX;
          const y = midY - s.ch2 * pxPerVoltY;
          if (!started) {
            ctx.moveTo(x, y);
            started = true;
          } else {
            ctx.lineTo(x, y);
          }
        }
        ctx.stroke();
        ctx.restore();

        ctx.fillStyle = tokens.inkSecondary;
        ctx.font = `11px ${tokens.fontMono}`;
        ctx.textAlign = "left";
        ctx.fillText(`Lissajous XY (X: CH1, Y: CH2)${phaseDiffDeg !== null ? ` · Δφ = ${phaseDiffDeg.toFixed(1)}°` : ""}`, 10, top + 16);
      } else {
        ctx.fillStyle = tokens.muted;
        ctx.font = `12px ${tokens.fontMono}`;
        ctx.textAlign = "center";
        ctx.fillText("XY mode requires both CH1 and CH2 connected", midX, midY);
      }
    };

    // Draw view mode content
    if (viewMode === "time") {
      drawTimeRegion(0, cssH);
    } else if (viewMode === "fft") {
      drawFftRegion(0, cssH);
    } else if (viewMode === "xy") {
      drawXyRegion(0, cssH);
    } else {
      const half = Math.floor(cssH / 2);
      drawTimeRegion(0, half - 1);
      ctx.strokeStyle = tokens.borderStrong;
      ctx.beginPath();
      ctx.moveTo(0, half);
      ctx.lineTo(cssW, half);
      ctx.stroke();
      drawFftRegion(half + 1, cssH - half - 1);
    }

    // Render interactive crosshair & hover readout tooltip
    if (hoverPos) {
      const hx = hoverPos.x;
      const hy = hoverPos.y;

      ctx.save();
      ctx.strokeStyle = tokens.plotAxis;
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(hx, 0);
      ctx.lineTo(hx, cssH);
      ctx.moveTo(0, hy);
      ctx.lineTo(cssW, hy);
      ctx.stroke();
      ctx.setLineDash([]);

      // Format inspection badge
      let badgeText = "";
      if (viewMode === "time" || (viewMode === "split" && hy < cssH / 2)) {
        const tCur = tStart + (hx / cssW) * tWindow;
        const v1 = ch1Connected ? sampleUniformly(displayedSamples, "ch1", tCur) : null;
        const v2 = ch2Connected ? sampleUniformly(displayedSamples, "ch2", tCur) : null;
        const tStr = formatEngineering(tCur, "s", 3);
        const parts = [`t = ${tStr}`];
        if (v1 !== null) parts.push(`CH1 = ${v1 >= 0 ? "+" : ""}${v1.toFixed(3)} V`);
        if (v2 !== null) parts.push(`CH2 = ${v2 >= 0 ? "+" : ""}${v2.toFixed(3)} V`);
        if (mathMode !== "none" && v1 !== null && v2 !== null) {
          const mVal = mathMode === "add" ? v1 + v2 : mathMode === "sub" ? v1 - v2 : v1 * v2;
          parts.push(`M = ${mVal.toFixed(3)}`);
        }
        badgeText = parts.join("  |  ");
      } else if (viewMode === "fft" || (viewMode === "split" && hy >= cssH / 2)) {
        const ref = fftCh1 ?? fftCh2;
        if (ref) {
          const refMax = Math.max(
            workspaceMaxFreqHz ?? 0,
            ch1Stats.peakFreqHz ?? 0,
            ch2Stats.peakFreqHz ?? 0,
            500,
          );
          const maxF = Math.min(ref.nyquistHz, Math.max(1500, refMax * 2.4));
          const minF = fftAxis === "log" ? Math.max(10, ref.freqs[1] ?? 10) : 0;
          const padL = 44;
          const plotW = Math.max(100, cssW - padL - 10);
          const frac = Math.max(0, Math.min(1, (hx - padL) / plotW));
          const fCur =
            fftAxis === "log"
              ? Math.pow(10, Math.log10(minF) + frac * (Math.log10(Math.max(minF * 2, maxF)) - Math.log10(minF)))
              : frac * maxF;
          const k = Math.min(ref.freqs.length - 1, Math.max(0, Math.round((fCur / ref.nyquistHz) * (ref.freqs.length - 1))));
          const db1 = fftCh1 ? fftCh1.magDbv[k] : null;
          const db2 = fftCh2 ? fftCh2.magDbv[k] : null;
          const v1 = fftCh1 ? fftCh1.magLin[k] : null;
          const v2 = fftCh2 ? fftCh2.magLin[k] : null;
          const parts = [`f = ${formatEngineering(fCur, "Hz", 1)}`];
          if (db1 !== null && db1 !== undefined && v1 !== null && v1 !== undefined) {
            parts.push(fftScale === "dbv" ? `CH1 = ${db1.toFixed(1)} dBV` : `CH1 = ${formatEngineering(v1, "V", 2)}`);
          }
          if (db2 !== null && db2 !== undefined && v2 !== null && v2 !== undefined) {
            parts.push(fftScale === "dbv" ? `CH2 = ${db2.toFixed(1)} dBV` : `CH2 = ${formatEngineering(v2, "V", 2)}`);
          }
          badgeText = parts.join("  |  ");
        }
      } else if (viewMode === "xy") {
        const v1 = ((hx - cssW / 2) / (cssW / 10)) * voltsDiv;
        const v2 = -((hy - cssH / 2) / (cssH / 8)) * voltsDiv;
        badgeText = `X(CH1) = ${v1.toFixed(2)} V  |  Y(CH2) = ${v2.toFixed(2)} V`;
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
        if (bx + bw > cssW - 6) bx = hx - bw - 12;
        if (by < 6) by = hy + 14;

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

    ctx.restore();
  }, [
    displayedSamples,
    tStart,
    tWindow,
    hasOscilloscope,
    ch1Connected,
    ch2Connected,
    timeDiv,
    voltsDiv,
    canvasHeight,
    containerWidth,
    viewMode,
    fftScale,
    fftAxis,
    workspaceMaxFreqHz,
    mathMode,
    cursorsEnabled,
    cursorAFrac,
    cursorBFrac,
    hoverPos,
    fftCh1,
    fftCh2,
    ch1Stats,
    ch2Stats,
    phaseDiffDeg,
    themeRev,
  ]);

  // Pointer event handlers for crosshairs and cursor drag
  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const frac = Math.max(0, Math.min(1, x / rect.width));
    if (cursorsEnabled) {
      const distA = Math.abs(frac - cursorAFrac);
      const distB = Math.abs(frac - cursorBFrac);
      if (distA < 0.05) {
        setDraggingCursor("A");
        e.currentTarget.setPointerCapture(e.pointerId);
        return;
      } else if (distB < 0.05) {
        setDraggingCursor("B");
        e.currentTarget.setPointerCapture(e.pointerId);
        return;
      }
    }

    // Canvas drag-to-pan across timebase
    setIsPanning(true);
    setPanStart({ x: e.clientX, pan: panSec });
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
    const y = Math.max(0, Math.min(rect.height, e.clientY - rect.top));
    setHoverPos({ x, y });

    if (draggingCursor) {
      const frac = Math.max(0.02, Math.min(0.98, x / rect.width));
      if (draggingCursor === "A") setCursorAFrac(frac);
      else if (draggingCursor === "B") setCursorBFrac(frac);
    } else if (isPanning && panStart) {
      const dx = e.clientX - panStart.x;
      const dt = -(dx / rect.width) * tWindow;
      setPanSec(panStart.pan + dt);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    setDraggingCursor(null);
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
    setDraggingCursor(null);
    setIsPanning(false);
    setPanStart(null);
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.25 : 0.8;
    setTimeZoom(z => Math.max(0.2, Math.min(50, z * factor)));
  };

  // Cursor delta stats
  const cursorStats = useMemo(() => {
    if (!cursorsEnabled || displayedSamples.length === 0) return null;
    const tA = tStart + cursorAFrac * tWindow;
    const tB = tStart + cursorBFrac * tWindow;
    const dt = Math.abs(tB - tA);
    const invDt = dt > 1e-12 ? 1 / dt : 0;
    const v1A = ch1Connected ? sampleUniformly(displayedSamples, "ch1", tA) : 0;
    const v1B = ch1Connected ? sampleUniformly(displayedSamples, "ch1", tB) : 0;
    const v2A = ch2Connected ? sampleUniformly(displayedSamples, "ch2", tA) : 0;
    const v2B = ch2Connected ? sampleUniformly(displayedSamples, "ch2", tB) : 0;
    return {
      tA,
      tB,
      dt,
      invDt,
      v1A,
      v1B,
      dv1: v1B - v1A,
      v2A,
      v2B,
      dv2: v2B - v2A,
    };
  }, [cursorsEnabled, displayedSamples, cursorAFrac, cursorBFrac, tStart, tWindow, ch1Connected, ch2Connected]);

  return (
    <div className="cs-scope-card">
      <div className="cs-scope-controls">
        <label className="cs-inline-field">
          <span>Time/div</span>
          <select
            aria-label="Oscilloscope time per division"
            value={timeDiv}
            onChange={e => setTimeDiv(Number(e.target.value))}
          >
            {TIME_DIV_OPTIONS.map(o => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </label>
        <label className="cs-inline-field">
          <span>Volts/div</span>
          <select
            aria-label="Oscilloscope volts per division"
            value={voltsDiv}
            onChange={e => setVoltsDiv(Number(e.target.value))}
          >
            {VOLTS_DIV_OPTIONS.map(o => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </label>
        <label className="cs-inline-field">
          <span>Trig</span>
          <select
            aria-label="Oscilloscope trigger source"
            value={trigSource}
            onChange={e => setTrigSource(e.target.value as TriggerSource)}
          >
            <option value="ch1">CH1 ↑</option>
            <option value="ch2">CH2 ↑</option>
            <option value="free">Free</option>
          </select>
        </label>
        <label className="cs-inline-field">
          <span>Math</span>
          <select
            aria-label="Oscilloscope math channel"
            value={mathMode}
            onChange={e => setMathMode(e.target.value as ScopeMathMode)}
          >
            <option value="none">None</option>
            <option value="add">CH1 + CH2</option>
            <option value="sub">CH1 − CH2</option>
            <option value="mul">CH1 × CH2</option>
          </select>
        </label>
        <div className="cs-seg-group" role="group" aria-label="Oscilloscope display mode">
          {(["time", "fft", "split", "xy"] as const).map(m => (
            <button
              key={m}
              type="button"
              className={`cs-btn-sm ${viewMode === m ? "active" : ""}`}
              onClick={() => setViewMode(m)}
            >
              {m === "time" ? "Time" : m === "fft" ? "FFT" : m === "split" ? "Split" : "XY (Lissajous)"}
            </button>
          ))}
        </div>
        {(viewMode === "fft" || viewMode === "split") && (
          <div className="cs-seg-group" role="group" aria-label="Oscilloscope FFT options">
            <button
              type="button"
              className={`cs-btn-sm ${fftScale === "dbv" ? "active" : ""}`}
              onClick={() => setFftScale("dbv")}
            >
              dBV
            </button>
            <button
              type="button"
              className={`cs-btn-sm ${fftScale === "linear" ? "active" : ""}`}
              onClick={() => setFftScale("linear")}
            >
              Lin V
            </button>
            <button
              type="button"
              className={`cs-btn-sm ${fftAxis === "linear" ? "active" : ""}`}
              onClick={() => setFftAxis("linear")}
            >
              Lin f
            </button>
            <button
              type="button"
              className={`cs-btn-sm ${fftAxis === "log" ? "active" : ""}`}
              onClick={() => setFftAxis("log")}
            >
              Log f
            </button>
          </div>
        )}
        <div className="cs-seg-group" role="group" aria-label="Oscilloscope zoom controls">
          <button
            type="button"
            className="cs-btn-sm"
            onClick={() => setTimeZoom(z => Math.min(50, z * 1.35))}
            title="Zoom in on timebase"
          >
            Zoom +
          </button>
          <button
            type="button"
            className="cs-btn-sm"
            onClick={() => setTimeZoom(z => Math.max(0.2, z / 1.35))}
            title="Zoom out on timebase"
          >
            Zoom −
          </button>
          <button
            type="button"
            className="cs-btn-sm"
            onClick={() => { setTimeZoom(1.0); setPanSec(0); }}
            title="Reset timebase zoom & pan to 1:1"
          >
            Reset 1:1
          </button>
          <span className="cs-zoom-badge cs-mono" title="Current horizontal timebase zoom">
            {timeZoom.toFixed(1)}x
          </span>
        </div>
        <div className="cs-comp-actions">
          <button
            type="button"
            className={`cs-btn-sm ${cursorsEnabled ? "active" : ""}`}
            onClick={() => setCursorsEnabled(c => !c)}
            title="Toggle measurement cursors (drag A/B lines)"
          >
            Cursors
          </button>
          <button type="button" className="cs-btn-sm" onClick={handleAutoScale} disabled={!hasOscilloscope}>
            Auto
          </button>
          <button
            type="button"
            className={`cs-btn-sm ${hold ? "active" : ""}`}
            onClick={toggleHold}
            disabled={!hasOscilloscope}
          >
            {hold ? "Resume" : "Hold"}
          </button>
          <button
            type="button"
            className="cs-btn-sm primary"
            onClick={handleExportImage}
            title="Download high-resolution PNG image of oscilloscope display"
          >
            Export PNG
          </button>
        </div>
      </div>

      {cursorsEnabled && cursorStats && (
        <div className="cs-scope-cursor-bar cs-mono" role="region" aria-label="Cursor measurement values">
          <span>
            <strong>Δt:</strong> {formatEngineering(cursorStats.dt, "s", 3)} (<strong>1/Δt:</strong> {formatEngineering(cursorStats.invDt, "Hz", 2)})
          </span>
          {ch1Connected && (
            <span>
              <strong>ΔV1:</strong> {cursorStats.dv1 >= 0 ? "+" : ""}{cursorStats.dv1.toFixed(3)} V
            </span>
          )}
          {ch2Connected && (
            <span>
              <strong>ΔV2:</strong> {cursorStats.dv2 >= 0 ? "+" : ""}{cursorStats.dv2.toFixed(3)} V
            </span>
          )}
          <span className="cs-cursor-hint">Drag tags A &amp; B on canvas</span>
        </div>
      )}

      <canvas
        ref={canvasRef}
        className="cs-scope-canvas"
        style={{ height: `${canvasHeight}px`, cursor: cursorsEnabled ? "ew-resize" : isPanning ? "grabbing" : "crosshair" }}
        aria-label="2-Channel Oscilloscope Waveform"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onPointerLeave={handlePointerLeave}
        onWheel={handleWheel}
      />

      <div className="cs-scope-readouts">
        <div className="cs-scope-ch cs-ch1">
          <span className="cs-ch-title">CH1</span>
          <span>{ch1Connected ? `${ch1Stats.vpp.toFixed(2)} Vpp` : "Unwired"}</span>
          <span>{ch1Connected ? `${ch1Stats.vRms.toFixed(2)} Vrms` : "—"}</span>
          <span>
            {ch1Connected && ch1Stats.freqHz
              ? `${formatEngineering(ch1Stats.freqHz, "Hz", 1)}`
              : ch1Connected && ch1Stats.peakFreqHz
                ? `${formatEngineering(ch1Stats.peakFreqHz, "Hz", 1)}`
                : "DC / —"}
          </span>
        </div>
        <div className="cs-scope-ch cs-ch2">
          <span className="cs-ch-title">CH2</span>
          <span>{ch2Connected ? `${ch2Stats.vpp.toFixed(2)} Vpp` : "Unwired"}</span>
          <span>{ch2Connected ? `${ch2Stats.vRms.toFixed(2)} Vrms` : "—"}</span>
          <span>
            {ch2Connected && ch2Stats.freqHz
              ? `${formatEngineering(ch2Stats.freqHz, "Hz", 1)}`
              : ch2Connected && ch2Stats.peakFreqHz
                ? `${formatEngineering(ch2Stats.peakFreqHz, "Hz", 1)}`
                : "DC / —"}
          </span>
        </div>
        {phaseDiffDeg !== null && (
          <div className="cs-scope-ch cs-phase-ch">
            <span className="cs-ch-title">Phase</span>
            <span>Δφ = {phaseDiffDeg.toFixed(1)}°</span>
            <span>Ratio = {(ch2Stats.vpp / Math.max(1e-4, ch1Stats.vpp)).toFixed(2)}</span>
            <span>CF: {ch1Stats.crestFactor?.toFixed(2) ?? "—"}</span>
          </div>
        )}
      </div>
    </div>
  );
}
