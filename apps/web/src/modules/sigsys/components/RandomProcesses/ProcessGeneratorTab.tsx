/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef, useEffect } from 'react';
import {
  ProcessType,
  ProcessParams,
  RealizationData,
} from './types';
import ThreeEnsembleRibbon from './ThreeEnsembleRibbon';
import {
  Sparkles,
  RefreshCw,
  Eye,
  Sliders,
  TrendingUp,
  Activity,
  Layers,
  ChevronDown,
  Info,
  Rotate3D,
  Play,
  Pause,
} from 'lucide-react';
import { getPlotThemeTokens } from '../../../../plot-theme';

interface Props {
  processType: ProcessType;
  setProcessType: (t: ProcessType) => void;
  params: ProcessParams;
  setParams: React.Dispatch<React.SetStateAction<ProcessParams>>;
  data: RealizationData;
  onReseed: () => void;
  selectedRealizationIdx: number;
  setSelectedRealizationIdx: (idx: number) => void;
  isRunning: boolean;
  speedMultiplier: number;
}

export const PROCESS_OPTIONS: { id: ProcessType; label: string; tag: string; desc: string }[] = [
  {
    id: 'sinusoid',
    label: 'Random-Phase Sinusoid',
    tag: 'Harmonic WSS',
    desc: 'X(t) = A·cos(ω₀t + Θ), Θ ~ U[-π, π]. Mean is zero, variance is A²/2, strictly WSS.',
  },
  {
    id: 'binary-wave',
    label: 'Random Binary Wave',
    tag: 'Digital Random Pulse',
    desc: 'Rectangular pulses of period Tb with independent ±A bits and random time offset t₀.',
  },
  {
    id: 'gaussian',
    label: 'Gaussian Process (RBF)',
    tag: 'Continuous GP',
    desc: 'Jointly Gaussian with squared-exponential RBF covariance kernel K(t₁, t₂).',
  },
  {
    id: 'white-noise',
    label: 'White Noise',
    tag: 'Uncorrelated δ(τ)',
    desc: 'Zero-mean i.i.d. Gaussian white noise with flat spectral density and delta autocorrelation.',
  },
  {
    id: 'wiener',
    label: 'Random Walk & Wiener Process',
    tag: 'Non-Stationary Diffusion',
    desc: 'Brownian motion: W(0)=0, variance grows linearly with time Var(W(t)) = σ²·t.',
  },
  {
    id: 'poisson-shot',
    label: 'Poisson Process & Shot Noise',
    tag: 'Point Process & Filter',
    desc: 'Poisson event arrivals at rate λ driving linear impulse response filter h(t) = e^{-t/τ}.',
  },
  {
    id: 'markov',
    label: 'Markov Chain Dynamics',
    tag: 'Stochastic Transitions',
    desc: 'Discrete-state random transitions with transition probability matrix and steady-state vector.',
  },
  {
    id: 'arma',
    label: 'AR(1) / MA / ARMA Process',
    tag: 'Time-Series Filter',
    desc: 'Autoregressive and moving average discrete-time stochastic filter driven by white noise.',
  },
];

export default function ProcessGeneratorTab({
  processType,
  setProcessType,
  params,
  setParams,
  data,
  onReseed,
  selectedRealizationIdx,
  setSelectedRealizationIdx,
  isRunning,
  speedMultiplier,
}: Props) {
  const [viewMode, setViewMode] = useState<'2d' | '3d'>('2d');
  const [showMeanEnvelope, setShowMeanEnvelope] = useState(true);
  const [sliceTimeIdx, setSliceTimeIdx] = useState<number>(Math.floor(data.timeVector.length / 2));
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const animTimeRef = useRef<number>(0);
  const animFrameIdRef = useRef<number | null>(null);

  // Time slice value
  const currentTimeSlice = data.timeVector[sliceTimeIdx] ?? 0;
  const sliceValues = data.realizations.map((r) => r[sliceTimeIdx] ?? 0);
  const sliceMean = data.meanFunction[sliceTimeIdx] ?? 0;
  const sliceVar = data.varianceFunction[sliceTimeIdx] ?? 0;
  const sliceStd = Math.sqrt(Math.max(0, sliceVar));

  const sliceTimeIdxRef = useRef<number>(sliceTimeIdx);
  sliceTimeIdxRef.current = sliceTimeIdx;

  const tokensRef = useRef(getPlotThemeTokens());
  useEffect(() => {
    const syncTheme = () => {
      tokensRef.current = getPlotThemeTokens();
    };
    syncTheme();
    window.addEventListener('openee-theme-change', syncTheme);
    return () => window.removeEventListener('openee-theme-change', syncTheme);
  }, []);

  // Dynamic Animated 2D Canvas Loop
  useEffect(() => {
    if (viewMode !== '2d') return;
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    let lastTimestamp = performance.now();

    const render2D = (timestamp: number) => {
      const dt = (timestamp - lastTimestamp) / 1000;
      lastTimestamp = timestamp;

      if (isRunning) {
        animTimeRef.current += dt * speedMultiplier * 1.5;
      }

      const rect = container.getBoundingClientRect();
      const width = Math.max(300, Math.floor(rect.width));
      const height = 300;

      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const tTok = tokensRef.current;
      ctx.fillStyle = tTok.plotBg;
      ctx.fillRect(0, 0, width, height);

      // Plot layout padding
      const padX = 45;
      const padY = 25;
      const plotW = Math.max(10, width - padX - 15);
      const plotH = Math.max(10, height - padY - 25);

      // Find vertical range
      let yMin = Infinity;
      let yMax = -Infinity;
      for (const r of data.realizations) {
        for (const v of r) {
          if (v < yMin) yMin = v;
          if (v > yMax) yMax = v;
        }
      }
      if (!isFinite(yMin) || !isFinite(yMax) || yMin === yMax) {
        yMin = -2;
        yMax = 2;
      }
      const ySpan = yMax - yMin;
      yMin -= ySpan * 0.1;
      yMax += ySpan * 0.1;

      const tMin = data.timeVector[0]!;
      const tMax = data.timeVector[data.timeVector.length - 1]!;

      const toX = (t: number) => padX + ((t - tMin) / (tMax - tMin)) * plotW;
      const toY = (v: number) => padY + plotH - ((v - yMin) / (yMax - yMin)) * plotH;

      // Grid lines
      ctx.strokeStyle = tTok.plotGrid;
      ctx.lineWidth = 1;
      const xTicks = Math.min(6, Math.floor(width / 90));
      for (let i = 0; i <= xTicks; i++) {
        const t = tMin + (i / xTicks) * (tMax - tMin);
        const x = toX(t);
        ctx.beginPath();
        ctx.moveTo(x, padY);
        ctx.lineTo(x, padY + plotH);
        ctx.stroke();

        ctx.fillStyle = tTok.plotLabel;
        ctx.font = `10px ${tTok.fontMono}`;
        ctx.textAlign = 'center';
        ctx.fillText(`${t.toFixed(1)}s`, x, padY + plotH + 14);
      }

      const yTicks = 4;
      for (let i = 0; i <= yTicks; i++) {
        const v = yMin + (i / yTicks) * (yMax - yMin);
        const y = toY(v);
        ctx.beginPath();
        ctx.moveTo(padX, y);
        ctx.lineTo(padX + plotW, y);
        ctx.stroke();

        ctx.fillStyle = tTok.plotLabel;
        ctx.font = `10px ${tTok.fontMono}`;
        ctx.textAlign = 'right';
        ctx.fillText(v.toFixed(1), padX - 6, y + 3);
      }

      // Zero baseline
      if (yMin <= 0 && yMax >= 0) {
        ctx.strokeStyle = tTok.plotAxis;
        ctx.lineWidth = 1.2;
        ctx.setLineDash([4, 4]);
        const y0 = toY(0);
        ctx.beginPath();
        ctx.moveTo(padX, y0);
        ctx.lineTo(padX + plotW, y0);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      const phase = animTimeRef.current;

      // Confidence Tube (+- 1 sigma)
      if (showMeanEnvelope) {
        ctx.fillStyle = tTok.isDark ? 'rgba(247, 191, 139, 0.14)' : 'rgba(184, 93, 11, 0.11)';
        ctx.beginPath();
        for (let i = 0; i < data.timeVector.length; i++) {
          const t = data.timeVector[i]!;
          const mu = data.meanFunction[i]!;
          const sig = Math.sqrt(Math.max(0, data.varianceFunction[i]!));
          const x = toX(t);
          const y = toY(mu + sig);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        for (let i = data.timeVector.length - 1; i >= 0; i--) {
          const t = data.timeVector[i]!;
          const mu = data.meanFunction[i]!;
          const sig = Math.sqrt(Math.max(0, data.varianceFunction[i]!));
          const x = toX(t);
          const y = toY(mu - sig);
          ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.fill();
      }

      // Draw all background realizations with dynamic wave effect
      for (let m = 0; m < data.realizations.length; m++) {
        if (m === selectedRealizationIdx) continue;
        ctx.strokeStyle = tTok.isDark ? 'rgba(208, 214, 224, 0.18)' : 'rgba(60, 65, 73, 0.18)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        const r = data.realizations[m]!;
        for (let i = 0; i < r.length; i++) {
          const x = toX(data.timeVector[i]!);
          const wave = Math.sin(phase + (i / r.length) * 3 + m * 0.2) * 0.05;
          const y = toY(r[i]! + wave);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }

      // Draw Highlighted Realization (Warm Orange Linear Trace)
      if (selectedRealizationIdx < data.realizations.length) {
        const selR = data.realizations[selectedRealizationIdx]!;
        ctx.strokeStyle = tTok.plotTrace;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        for (let i = 0; i < selR.length; i++) {
          const x = toX(data.timeVector[i]!);
          const wave = Math.sin(phase + (i / selR.length) * 3 + selectedRealizationIdx * 0.2) * 0.05;
          const y = toY(selR[i]! + wave);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }

      // Mean Function Line
      if (showMeanEnvelope) {
        ctx.strokeStyle = tTok.ink;
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let i = 0; i < data.meanFunction.length; i++) {
          const x = toX(data.timeVector[i]!);
          const y = toY(data.meanFunction[i]!);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }

      // Draw Vertical Sweep Cursor Line
      const currentIdx = Math.max(0, Math.min(data.timeVector.length - 1, sliceTimeIdxRef.current));
      const curT = data.timeVector[currentIdx] ?? 0;
      const sliceX = toX(curT);
      ctx.strokeStyle = tTok.error;
      ctx.lineWidth = 1.8;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(sliceX, padY);
      ctx.lineTo(sliceX, padY + plotH);
      ctx.stroke();
      ctx.setLineDash([]);

      // Draw point markers on cursor line
      for (let m = 0; m < data.realizations.length; m++) {
        const val = data.realizations[m]![currentIdx]!;
        const ptY = toY(val);
        ctx.fillStyle = m === selectedRealizationIdx ? tTok.plotTrace : 'rgba(248, 113, 113, 0.7)';
        ctx.beginPath();
        ctx.arc(sliceX, ptY, m === selectedRealizationIdx ? 4.5 : 2.3, 0, 2 * Math.PI);
        ctx.fill();
      }

      animFrameIdRef.current = requestAnimationFrame(render2D);
    };

    animFrameIdRef.current = requestAnimationFrame(render2D);

    return () => {
      if (animFrameIdRef.current) cancelAnimationFrame(animFrameIdRef.current);
    };
  }, [
    viewMode,
    data,
    showMeanEnvelope,
    selectedRealizationIdx,
    isRunning,
    speedMultiplier,
  ]);

  const activeOption = PROCESS_OPTIONS.find((o) => o.id === processType) || PROCESS_OPTIONS[0];

  return (
    <div className="space-y-6 max-w-full overflow-x-hidden">
      {/* Top Selector Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {PROCESS_OPTIONS.map((opt) => {
          const isSel = processType === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => setProcessType(opt.id)}
              className={`text-left p-2.5 rounded-xl border transition-colors min-w-0 cursor-pointer ${
                isSel
                  ? 'border-[var(--action)] bg-[var(--raised)]'
                  : 'border-[var(--border)] bg-[var(--panel)] hover:border-[var(--border-strong)] hover:bg-[var(--hover-tint)]'
              }`}
            >
              <div className="flex items-center justify-between mb-0.5">
                <span className="font-semibold text-xs text-[var(--ink)] truncate">{opt.label}</span>
                {isSel && <span className="w-2 h-2 rounded-full bg-[var(--action)] shrink-0" />}
              </div>
              <span className="text-[10px] font-mono text-[var(--muted)] block truncate">{opt.tag}</span>
            </button>
          );
        })}
      </div>

      {/* Process Description Box */}
      <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="w-6 h-6 rounded-md bg-[var(--raised)] border border-[var(--border-strong)] flex items-center justify-center text-[var(--action-text)] shrink-0 mt-0.5">
            <Info className="w-3.5 h-3.5" />
          </div>
          <div className="min-w-0">
            <div className="font-semibold text-[var(--ink)] truncate">{activeOption!.label}</div>
            <p className="text-[var(--muted)] mt-0.5 text-xs line-clamp-2">{activeOption!.desc}</p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onReseed}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--raised)] hover:bg-[var(--hover-tint)] text-[var(--ink)] font-medium transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Re-Generate Ensemble</span>
          </button>
        </div>
      </div>

      {/* Main Realizations Viewport (Responsive, 2D Canvas / 3D Three.js) */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-5">
        {/* Viewport Card (3 cols) */}
        <div className="lg:col-span-3 bg-[var(--panel)] border border-[var(--border)] rounded-2xl p-4 sm:p-5 flex flex-col justify-between min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <h3 className="font-semibold text-sm text-[var(--ink)] flex items-center gap-2">
                <span>Realization Ensemble Viewport</span>
                <span className="text-xs font-mono tabular-nums font-normal text-[var(--muted)]">
                  (M = {data.realizations.length} paths)
                </span>
              </h3>
              <p className="text-xs text-[var(--muted)]">
                Overlay of stochastic paths X⁽ᵐ⁾(t) with mean μ(t) and instantaneous cursor slice.
              </p>
            </div>

            {/* 2D / 3D View Switcher & Controls */}
            <div className="flex items-center gap-2">
              <div className="flex items-center p-0.5 rounded-lg border border-[var(--border)] bg-[var(--raised)] text-xs font-medium">
                <button
                  type="button"
                  onClick={() => setViewMode('2d')}
                  className={`px-2.5 py-1 rounded-md transition-colors text-xs font-medium cursor-pointer ${
                    viewMode === '2d'
                      ? 'bg-[var(--action)] text-[var(--on-action)]'
                      : 'text-[var(--muted)] hover:text-[var(--ink)]'
                  }`}
                >
                  2D Oscilloscope
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('3d')}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded-md transition-colors text-xs font-medium cursor-pointer ${
                    viewMode === '3d'
                      ? 'bg-[var(--action)] text-[var(--on-action)]'
                      : 'text-[var(--muted)] hover:text-[var(--ink)]'
                  }`}
                >
                  <Rotate3D className="w-3.5 h-3.5" />
                  <span>3D Ribbons</span>
                </button>
              </div>

              {viewMode === '2d' && (
                <label className="hidden sm:flex items-center gap-1.5 cursor-pointer text-[var(--ink-secondary)] text-xs select-none">
                  <input
                    type="checkbox"
                    checked={showMeanEnvelope}
                    onChange={(e) => setShowMeanEnvelope(e.target.checked)}
                    className="rounded border-[var(--border)] accent-[var(--action)]"
                  />
                  <span>±1σ Tube</span>
                </label>
              )}
            </div>
          </div>

          {/* Render 2D Canvas or 3D Three.js */}
          <div ref={containerRef} className="relative w-full rounded-xl overflow-hidden min-h-[300px]">
            {viewMode === '2d' ? (
              <canvas
                ref={canvasRef}
                className="no-dark-invert w-full h-[300px] block bg-[var(--plot-bg)] rounded-xl border border-[var(--border)]"
              />
            ) : (
              <ThreeEnsembleRibbon
                data={data}
                selectedRealizationIdx={selectedRealizationIdx}
                isRunning={isRunning}
                speedMultiplier={speedMultiplier}
              />
            )}
          </div>

          {/* Time Slice Slider & Path Picker */}
          <div className="mt-3 pt-3 border-t border-[var(--border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex-1 space-y-1 min-w-0">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[var(--ink-secondary)] flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-[var(--error)] inline-block" />
                  Slice Cursor t₁:
                </span>
                <span className="font-mono tabular-nums font-semibold text-[var(--action-text)]">
                  {currentTimeSlice.toFixed(2)} s
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={data.timeVector.length - 1}
                value={sliceTimeIdx}
                onChange={(e) => setSliceTimeIdx(Number(e.target.value))}
                className="studio-slider w-full cursor-pointer"
              />
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <span className="text-xs text-[var(--muted)] font-medium">Highlight:</span>
              <select
                value={selectedRealizationIdx}
                onChange={(e) => setSelectedRealizationIdx(Number(e.target.value))}
                className="text-xs bg-[var(--raised)] border border-[var(--border)] rounded-lg px-2 py-1 font-mono tabular-nums text-[var(--ink)]"
              >
                {data.realizations.map((_, i) => (
                  <option key={i} value={i}>
                    Path #{i + 1}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Right Column: Instantaneous Statistics & Live Histogram (1 col) */}
        <div className="bg-[var(--panel)] border border-[var(--border)] rounded-2xl p-4 sm:p-5 flex flex-col justify-between space-y-3 min-w-0">
          <div>
            <div className="flex items-center justify-between border-b border-[var(--border)] pb-2">
              <h4 className="font-semibold text-xs uppercase tracking-wider text-[var(--muted)] font-mono tabular-nums">
                Slice at t₁ = {currentTimeSlice.toFixed(2)}s
              </h4>
              <span className="text-[10px] font-mono tabular-nums text-[var(--muted)]">
                N={data.realizations.length}
              </span>
            </div>

            {/* Metric Readouts */}
            <div className="grid grid-cols-2 gap-2 mt-2.5">
              <div className="p-2 rounded-xl bg-[var(--raised)] border border-[var(--border)]">
                <span className="text-[9px] text-[var(--muted)] block font-mono">Mean μ(t₁)</span>
                <span className="text-xs font-mono tabular-nums font-semibold text-[var(--ink)]">
                  {sliceMean.toFixed(3)}
                </span>
              </div>
              <div className="p-2 rounded-xl bg-[var(--raised)] border border-[var(--border)]">
                <span className="text-[9px] text-[var(--muted)] block font-mono">Variance σ²(t₁)</span>
                <span className="text-xs font-mono tabular-nums font-semibold text-[var(--ink)]">
                  {sliceVar.toFixed(3)}
                </span>
              </div>
              <div className="p-2 rounded-xl bg-[var(--raised)] border border-[var(--border)]">
                <span className="text-[9px] text-[var(--muted)] block font-mono">Std Dev σ(t₁)</span>
                <span className="text-xs font-mono tabular-nums font-semibold text-[var(--ink)]">
                  {sliceStd.toFixed(3)}
                </span>
              </div>
              <div className="p-2 rounded-xl bg-[var(--raised)] border border-[var(--border)]">
                <span className="text-[9px] text-[var(--muted)] block font-mono">Path #{selectedRealizationIdx + 1}</span>
                <span className="text-xs font-mono tabular-nums font-semibold text-[var(--action-text)]">
                  {sliceValues[selectedRealizationIdx]?.toFixed(3) ?? '--'}
                </span>
              </div>
            </div>

            {/* Instantaneous Distribution Histogram */}
            <div className="mt-3">
              <span className="text-[10px] font-medium text-[var(--muted)] block mb-1">
                Realization Spread at t₁:
              </span>
              <div className="space-y-1 bg-[var(--raised)] p-2 rounded-xl border border-[var(--border)]">
                {(() => {
                  const sorted = [...sliceValues].sort((a, b) => a - b);
                  const min = sorted[0] ?? -1;
                  const max = sorted[sorted.length - 1] ?? 1;
                  const numBins = 6;
                  const binCounts = new Array(numBins).fill(0);
                  const binRange = Math.max(1e-4, max - min);

                  for (const v of sliceValues) {
                    let b = Math.floor(((v - min) / binRange) * numBins);
                    if (b >= numBins) b = numBins - 1;
                    binCounts[b]++;
                  }
                  const maxC = Math.max(1, ...binCounts);

                  return binCounts.map((count, idx) => {
                    const binVal = min + (idx / numBins) * binRange;
                    const pct = (count / maxC) * 100;
                    return (
                      <div key={idx} className="flex items-center gap-1.5 text-[9px] font-mono tabular-nums">
                        <span className="w-8 text-right text-[var(--muted)]">
                          {binVal.toFixed(1)}
                        </span>
                        <div className="flex-1 h-2.5 bg-[var(--page)] rounded overflow-hidden">
                          <div
                            className="h-full bg-[var(--action)] rounded transition-all"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <span className="w-3 text-[var(--ink-secondary)]">{count}</span>
                      </div>
                    );
                  });
                })()}
              </div>
            </div>
          </div>

          <div className="p-2.5 bg-[var(--raised)] border border-[var(--border)] rounded-xl text-[10px] text-[var(--ink-secondary)] font-mono tabular-nums">
            <strong className="text-[var(--action-text)]">Observation:</strong> Watch how the cursor tracks along the signals with speed ({speedMultiplier}x).
          </div>
        </div>
      </div>

      {/* Model Parameter Dials */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-xs">
        <div className="flex items-center gap-2 mb-3 border-b border-slate-100 pb-2">
          <Sliders className="w-4 h-4 text-slate-700" />
          <h3 className="font-bold text-xs uppercase tracking-wider text-slate-600 font-mono">
            Model Parameters: {activeOption!.label}
          </h3>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
          <div>
            <label className="block text-slate-500 font-medium mb-1">
              Ensemble M: <span className="font-mono text-black font-bold">{params.numRealizations}</span>
            </label>
            <input
              type="range"
              data-ai="ensemble size"
              min={5}
              max={60}
              step={5}
              value={params.numRealizations}
              onChange={(e) => setParams((p) => ({ ...p, numRealizations: Number(e.target.value) }))}
              className="w-full accent-black cursor-pointer"
            />
          </div>

          <div>
            <label className="block text-slate-500 font-medium mb-1">
              Duration T: <span className="font-mono text-black font-bold">{params.duration} s</span>
            </label>
            <input
              type="range"
              data-ai="duration" data-unit="s"
              min={2}
              max={15}
              step={1}
              value={params.duration}
              onChange={(e) => setParams((p) => ({ ...p, duration: Number(e.target.value) }))}
              className="w-full accent-black cursor-pointer"
            />
          </div>

          {processType === 'sinusoid' && (
            <>
              <div>
                <label className="block text-slate-500 font-medium mb-1">
                  Frequency f₀: <span className="font-mono text-black font-bold">{params.sinusoidFreq} Hz</span>
                </label>
                <input
                  type="range"
                  data-ai="frequency" data-unit="Hz"
                  min={0.2}
                  max={4}
                  step={0.1}
                  value={params.sinusoidFreq}
                  onChange={(e) => setParams((p) => ({ ...p, sinusoidFreq: Number(e.target.value) }))}
                  className="w-full accent-black cursor-pointer"
                />
              </div>

              <div>
                <label className="block text-slate-500 font-medium mb-1">
                  Amplitude A: <span className="font-mono text-black font-bold">{params.sinusoidAmp}</span>
                </label>
                <input
                  type="range"
                  data-ai="amplitude"
                  min={0.5}
                  max={5}
                  step={0.5}
                  value={params.sinusoidAmp}
                  onChange={(e) => setParams((p) => ({ ...p, sinusoidAmp: Number(e.target.value) }))}
                  className="w-full accent-black cursor-pointer"
                />
              </div>
            </>
          )}

          {processType === 'gaussian' && (
            <>
              <div>
                <label className="block text-slate-500 font-medium mb-1">
                  Length Scale ℓ: <span className="font-mono text-black font-bold">{params.gpLengthScale}</span>
                </label>
                <input
                  type="range"
                  data-ai="length scale"
                  min={0.2}
                  max={3.0}
                  step={0.1}
                  value={params.gpLengthScale}
                  onChange={(e) => setParams((p) => ({ ...p, gpLengthScale: Number(e.target.value) }))}
                  className="w-full accent-black cursor-pointer"
                />
              </div>
              <div>
                <label className="block text-slate-500 font-medium mb-1">
                  Variance σ²: <span className="font-mono text-black font-bold">{params.gpVariance}</span>
                </label>
                <input
                  type="range"
                  data-ai="variance"
                  min={0.2}
                  max={4.0}
                  step={0.2}
                  value={params.gpVariance}
                  onChange={(e) => setParams((p) => ({ ...p, gpVariance: Number(e.target.value) }))}
                  className="w-full accent-black cursor-pointer"
                />
              </div>
            </>
          )}

          {processType === 'wiener' && (
            <>
              <div>
                <label className="block text-slate-500 font-medium mb-1">
                  Drift μ: <span className="font-mono text-black font-bold">{params.wienerDrift}</span>
                </label>
                <input
                  type="range"
                  data-ai="drift"
                  min={-1.5}
                  max={1.5}
                  step={0.1}
                  value={params.wienerDrift}
                  onChange={(e) => setParams((p) => ({ ...p, wienerDrift: Number(e.target.value) }))}
                  className="w-full accent-black cursor-pointer"
                />
              </div>
              <div>
                <label className="block text-slate-500 font-medium mb-1">
                  Diffusion σ: <span className="font-mono text-black font-bold">{params.wienerDiffusion}</span>
                </label>
                <input
                  type="range"
                  data-ai="diffusion"
                  min={0.2}
                  max={2.5}
                  step={0.1}
                  value={params.wienerDiffusion}
                  onChange={(e) => setParams((p) => ({ ...p, wienerDiffusion: Number(e.target.value) }))}
                  className="w-full accent-black cursor-pointer"
                />
              </div>
            </>
          )}

          {processType === 'poisson-shot' && (
            <>
              <div>
                <label className="block text-slate-500 font-medium mb-1">
                  Arrival Rate λ: <span className="font-mono text-black font-bold">{params.poissonRate}/s</span>
                </label>
                <input
                  type="range"
                  data-ai="rate"
                  min={1}
                  max={20}
                  step={1}
                  value={params.poissonRate}
                  onChange={(e) => setParams((p) => ({ ...p, poissonRate: Number(e.target.value) }))}
                  className="w-full accent-black cursor-pointer"
                />
              </div>
              <div>
                <label className="block text-slate-500 font-medium mb-1">
                  Decay τ: <span className="font-mono text-black font-bold">{params.shotDecay}s</span>
                </label>
                <input
                  type="range"
                  data-ai="decay rate"
                  min={0.1}
                  max={2.0}
                  step={0.1}
                  value={params.shotDecay}
                  onChange={(e) => setParams((p) => ({ ...p, shotDecay: Number(e.target.value) }))}
                  className="w-full accent-black cursor-pointer"
                />
              </div>
            </>
          )}

          {processType === 'markov' && (
            <>
              <div>
                <label className="block text-slate-500 font-medium mb-1">
                  P(0 → 1): <span className="font-mono text-black font-bold">{params.markovP01.toFixed(2)}</span>
                </label>
                <input
                  type="range"
                  data-ai="transition probability 01"
                  min={0.05}
                  max={0.95}
                  step={0.05}
                  value={params.markovP01}
                  onChange={(e) => setParams((p) => ({ ...p, markovP01: Number(e.target.value) }))}
                  className="w-full accent-black cursor-pointer"
                />
              </div>
              <div>
                <label className="block text-slate-500 font-medium mb-1">
                  P(1 → 0): <span className="font-mono text-black font-bold">{params.markovP10.toFixed(2)}</span>
                </label>
                <input
                  type="range"
                  data-ai="transition probability 10"
                  min={0.05}
                  max={0.95}
                  step={0.05}
                  value={params.markovP10}
                  onChange={(e) => setParams((p) => ({ ...p, markovP10: Number(e.target.value) }))}
                  className="w-full accent-black cursor-pointer"
                />
              </div>
            </>
          )}

          {processType === 'arma' && (
            <>
              <div>
                <label className="block text-slate-500 font-medium mb-1">
                  Model Type:
                </label>
                <select
                  value={params.armaType}
                  onChange={(e) => setParams((p) => ({ ...p, armaType: e.target.value as any }))}
                  className="w-full bg-slate-50 border border-slate-200 rounded p-1 font-mono text-xs"
                >
                  <option value="ar1">AR(1)</option>
                  <option value="ma1">MA(1)</option>
                  <option value="arma11">ARMA(1,1)</option>
                </select>
              </div>

              <div>
                <label className="block text-slate-500 font-medium mb-1">
                  AR φ₁: <span className="font-mono text-black font-bold">{params.arPhi1}</span>
                </label>
                <input
                  type="range"
                  data-ai="coefficient"
                  min={-0.95}
                  max={0.95}
                  step={0.05}
                  value={params.arPhi1}
                  onChange={(e) => setParams((p) => ({ ...p, arPhi1: Number(e.target.value) }))}
                  className="w-full accent-black cursor-pointer"
                />
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
