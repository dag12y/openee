/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useRef, useEffect } from 'react';
import { RealizationData, ProcessType, ProcessParams } from './types';
import {
  computeCorrelationMatrix,
  computeCrossCorrelation,
} from './mathUtils';
import ThreeAutocorrSurface from './ThreeAutocorrSurface';
import {
  GitCommit,
  Layers,
  Sliders,
  Activity,
  Maximize2,
  Share2,
  Zap,
  Rotate3D,
} from 'lucide-react';
import { getPlotThemeTokens } from '../../../../plot-theme';

interface Props {
  data: RealizationData;
  processType: ProcessType;
  params: ProcessParams;
  isRunning: boolean;
  speedMultiplier: number;
}

export default function CorrelationTab({
  data,
  processType,
  params,
  isRunning,
  speedMultiplier,
}: Props) {
  const [view3D, setView3D] = useState<boolean>(false);
  const [matrixView, setMatrixView] = useState<'R' | 'C' | 'rho'>('R');
  const [hoverCoord, setHoverCoord] = useState<{ i: number; j: number } | null>(null);

  // Cross-correlation controls
  const [coupledDelay, setCoupledDelay] = useState<number>(1.2);
  const [coupledGain, setCoupledGain] = useState<number>(0.85);
  const [coupledNoise, setCoupledNoise] = useState<number>(0.15);

  const corrData = useMemo(() => computeCorrelationMatrix(data), [data]);
  const crossData = useMemo(
    () => computeCrossCorrelation(data, coupledDelay, coupledGain, coupledNoise),
    [data, coupledDelay, coupledGain, coupledNoise]
  );

  const heatmapCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const animTimeRef = useRef<number>(0);
  const animFrameIdRef = useRef<number | null>(null);

  const currentMatrix =
    matrixView === 'R' ? corrData.R : matrixView === 'C' ? corrData.C : corrData.rho;

  const { minVal, maxVal } = useMemo(() => {
    let min = Infinity;
    let max = -Infinity;
    for (const row of currentMatrix) {
      for (const v of row) {
        if (v < min) min = v;
        if (v > max) max = v;
      }
    }
    if (!isFinite(min) || min === max) {
      min = -1;
      max = 1;
    }
    return { minVal: min, maxVal: max };
  }, [currentMatrix]);

  const hoverCoordRef = useRef<{ i: number; j: number } | null>(hoverCoord);
  hoverCoordRef.current = hoverCoord;

  const tokensRef = useRef(getPlotThemeTokens());
  useEffect(() => {
    const syncTheme = () => {
      tokensRef.current = getPlotThemeTokens();
    };
    syncTheme();
    window.addEventListener('openee-theme-change', syncTheme);
    return () => window.removeEventListener('openee-theme-change', syncTheme);
  }, []);

  // Animated 2D Heatmap Render Loop
  useEffect(() => {
    if (view3D) return;
    const canvas = heatmapCanvasRef.current;
    if (!canvas) return;

    let lastTimestamp = performance.now();

    const renderHeatmap = (timestamp: number) => {
      const dt = (timestamp - lastTimestamp) / 1000;
      lastTimestamp = timestamp;

      if (isRunning) {
        animTimeRef.current += dt * speedMultiplier * 1.5;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const t = tokensRef.current;
      const width = canvas.width;
      const height = canvas.height;
      ctx.clearRect(0, 0, width, height);

      const n = currentMatrix.length;
      if (n === 0) return;

      const cellW = width / n;
      const cellH = height / n;
      const phase = animTimeRef.current;

      // Linear palette ramp: obsidian (#0f1011) -> steel (#5c6472) -> warm orange (#f7bf8b)
      for (let i = 0; i < n; i++) {
        for (let j = 0; j < n; j++) {
          let val = currentMatrix[i]![j]!;
          if (isRunning) {
            val += Math.sin(phase + (i - j) * 0.3) * 0.04 * (maxVal - minVal);
          }
          const norm = Math.max(0, Math.min(1, (val - minVal) / (maxVal - minVal)));

          let r = 15;
          let g = 16;
          let b = 17;
          if (norm >= 0.5) {
            const p = (norm - 0.5) * 2;
            r = Math.round(92 + p * (247 - 92));
            g = Math.round(100 + p * (191 - 100));
            b = Math.round(114 + p * (139 - 114));
          } else {
            const p = norm * 2;
            r = Math.round(15 + p * (92 - 15));
            g = Math.round(16 + p * (100 - 16));
            b = Math.round(17 + p * (114 - 17));
          }

          ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
          ctx.fillRect(j * cellW, i * cellH, cellW + 0.5, cellH + 0.5);
        }
      }

      const hCoord = hoverCoordRef.current;
      if (hCoord && hCoord.i < n && hCoord.j < n) {
        ctx.strokeStyle = t.ink;
        ctx.lineWidth = 2;
        ctx.strokeRect(hCoord.j * cellW, hCoord.i * cellH, cellW, cellH);
      }

      animFrameIdRef.current = requestAnimationFrame(renderHeatmap);
    };

    animFrameIdRef.current = requestAnimationFrame(renderHeatmap);

    return () => {
      if (animFrameIdRef.current) cancelAnimationFrame(animFrameIdRef.current);
    };
  }, [view3D, currentMatrix, minVal, maxVal, isRunning, speedMultiplier]);

  const handleCanvasMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = heatmapCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const n = currentMatrix.length;
    const j = Math.floor((x / rect.width) * n);
    const i = Math.floor((y / rect.height) * n);
    if (i >= 0 && i < n && j >= 0 && j < n) {
      setHoverCoord({ i, j });
    }
  };

  const handleCanvasMouseLeave = () => {
    setHoverCoord(null);
  };

  return (
    <div className="space-y-6 max-w-full overflow-x-hidden">
      {/* Overview Header */}
      <div className="bg-[var(--panel)] border border-[var(--border)] rounded-2xl p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2 h-2 rounded-full bg-[var(--action)]" />
            <h3 className="font-semibold text-sm text-[var(--ink)]">
              Correlation & Covariance Structure Analysis
            </h3>
          </div>
          <p className="text-xs text-[var(--muted)] max-w-2xl leading-relaxed">
            The autocorrelation function R_X(t₁, t₂) = E[X(t₁)X(t₂)] quantifies second-order statistical coupling.
            For WSS signals, R depends solely on the time difference lag τ = t₂ - t₁.
          </p>
        </div>

        {/* 2D / 3D & Matrix Switcher */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center p-0.5 rounded-lg border border-[var(--border)] bg-[var(--raised)] text-xs font-medium">
            <button
              type="button"
              onClick={() => setView3D(false)}
              className={`px-2.5 py-1 rounded-md transition-colors font-medium cursor-pointer ${
                !view3D ? 'bg-[var(--action)] text-[var(--on-action)]' : 'text-[var(--muted)] hover:text-[var(--ink)]'
              }`}
            >
              2D Matrix
            </button>
            <button
              type="button"
              onClick={() => setView3D(true)}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-md transition-colors font-medium cursor-pointer ${
                view3D ? 'bg-[var(--action)] text-[var(--on-action)]' : 'text-[var(--muted)] hover:text-[var(--ink)]'
              }`}
            >
              <Rotate3D className="w-3.5 h-3.5" />
              <span>3D Surface</span>
            </button>
          </div>

          {!view3D && (
            <div className="flex items-center p-0.5 rounded-lg bg-[var(--raised)] border border-[var(--border)] text-xs font-mono">
              <button
                type="button"
                onClick={() => setMatrixView('R')}
                className={`px-2 py-1 rounded transition-colors text-[11px] font-semibold cursor-pointer ${
                  matrixView === 'R' ? 'bg-[var(--panel)] text-[var(--ink)]' : 'text-[var(--muted)] hover:text-[var(--ink)]'
                }`}
              >
                R(t₁, t₂)
              </button>
              <button
                type="button"
                onClick={() => setMatrixView('C')}
                className={`px-2 py-1 rounded transition-colors text-[11px] font-semibold cursor-pointer ${
                  matrixView === 'C' ? 'bg-[var(--panel)] text-[var(--ink)]' : 'text-[var(--muted)] hover:text-[var(--ink)]'
                }`}
              >
                C(t₁, t₂)
              </button>
              <button
                type="button"
                onClick={() => setMatrixView('rho')}
                className={`px-2 py-1 rounded transition-colors text-[11px] font-semibold cursor-pointer ${
                  matrixView === 'rho' ? 'bg-[var(--panel)] text-[var(--ink)]' : 'text-[var(--muted)] hover:text-[var(--ink)]'
                }`}
              >
                ρ(t₁, t₂)
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Row 1: 2D Heatmap / 3D Surface & 1D Stationary Slice R_X(tau) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Left Card: 2D Heatmap or 3D Surface */}
        <div className="bg-[var(--panel)] border border-[var(--border)] rounded-2xl p-4 sm:p-5 flex flex-col justify-between min-w-0">
          <div className="flex items-center justify-between mb-2">
            <div>
              <h4 className="font-semibold text-sm text-[var(--ink)]">
                {view3D
                  ? '3D Autocorrelation Ridge Surface: R_X(t₁, t₂)'
                  : matrixView === 'R'
                  ? '2D Autocorrelation R_X(t₁, t₂)'
                  : matrixView === 'C'
                  ? '2D Autocovariance C_X(t₁, t₂)'
                  : '2D Correlation Coeff ρ_X(t₁, t₂)'}
              </h4>
              <span className="text-xs text-[var(--muted)]">
                Notice the diagonal ridge for WSS signals (invariance along t₁ = t₂).
              </span>
            </div>

            {hoverCoord && !view3D && (
              <div className="text-[11px] font-mono tabular-nums bg-[var(--raised)] border border-[var(--border)] px-2 py-0.5 rounded text-[var(--ink)]">
                {currentMatrix[hoverCoord.i]![hoverCoord.j]!?.toFixed(2)}
              </div>
            )}
          </div>

          {/* Viewport: 2D Canvas or 3D Three.js */}
          <div className="relative w-full aspect-square max-h-[300px] mx-auto rounded-xl border border-[var(--border)] overflow-hidden bg-[var(--plot-bg)]">
            {view3D ? (
              <ThreeAutocorrSurface
                corrData={corrData}
                isRunning={isRunning}
                speedMultiplier={speedMultiplier}
              />
            ) : (
              <canvas
                ref={heatmapCanvasRef}
                width={300}
                height={300}
                onMouseMove={handleCanvasMouseMove}
                onMouseLeave={handleCanvasMouseLeave}
                className="no-dark-invert w-full h-full block cursor-crosshair"
              />
            )}
          </div>

          <div className="mt-2 flex items-center justify-between text-[10px] font-mono tabular-nums text-[var(--muted)]">
            <span>t₁: 0s → {data.timeVector[data.timeVector.length - 1]!.toFixed(1)}s</span>
            <div className="flex items-center gap-1">
              <span>{minVal.toFixed(1)}</span>
              <span className="w-12 h-1.5 rounded bg-gradient-to-r from-[#0f1011] via-[#5c6472] to-[#f7bf8b]" />
              <span>{maxVal.toFixed(1)}</span>
            </div>
            <span>t₂: 0s → {data.timeVector[data.timeVector.length - 1]!.toFixed(1)}s</span>
          </div>
        </div>

        {/* Right Card: 1D Stationary Autocorrelation R_X(tau) */}
        <div className="bg-[var(--panel)] border border-[var(--border)] rounded-2xl p-4 sm:p-5 flex flex-col justify-between min-w-0">
          <div className="flex items-center justify-between mb-2">
            <div>
              <h4 className="font-semibold text-sm text-[var(--ink)]">
                Stationary Autocorrelation: R_X(τ)
              </h4>
              <span className="text-xs text-[var(--muted)]">
                Averaged over all time pairs with lag τ = t₂ - t₁.
              </span>
            </div>
            <span className="text-xs font-mono tabular-nums px-2 py-0.5 rounded bg-[var(--raised)] border border-[var(--border-strong)] text-[var(--action-text)] font-semibold">
              R(0) = {corrData.R_tau[Math.floor(corrData.R_tau.length / 2)]?.toFixed(3) ?? '--'}
            </span>
          </div>

          <div className="h-56 w-full bg-[var(--plot-bg)] rounded-xl border border-[var(--border)] p-2 flex items-center justify-center">
            {(() => {
              const maxR = Math.max(...corrData.R_tau, 1);
              const minR = Math.min(...corrData.R_tau, -1);
              const rSpan = Math.max(1e-4, maxR - minR);
              const n = corrData.tauVector.length;

              const toX = (i: number) => 25 + (i / (n - 1)) * 450;
              const toY = (val: number) => 140 - ((val - minR) / rSpan) * 115;
              const yZero = toY(0);

              const points = corrData.R_tau
                .map((val, i) => `${toX(i)},${toY(val)}`)
                .join(' ');

              return (
                <svg viewBox="0 0 500 170" className="no-dark-invert w-full h-full" preserveAspectRatio="none">
                  <line x1="25" y1={yZero} x2="475" y2={yZero} stroke="var(--plot-grid)" strokeDasharray="3 3" />
                  <line x1={toX(Math.floor(n / 2))} y1="15" x2={toX(Math.floor(n / 2))} y2="155" stroke="var(--border-strong)" strokeDasharray="2 2" />

                  <polygon
                    fill="color-mix(in srgb, var(--plot-trace) 16%, transparent)"
                    points={`25,${yZero} ${points} 475,${yZero}`}
                  />
                  <polyline fill="none" stroke="var(--plot-trace)" strokeWidth="2.2" points={points} />

                  <circle
                    cx={toX(Math.floor(n / 2))}
                    cy={toY(corrData.R_tau[Math.floor(n / 2)]!)}
                    r="4.5"
                    fill="var(--action)"
                    stroke="var(--page)"
                    strokeWidth="1.75"
                  />
                </svg>
              );
            })()}
          </div>

          <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-[var(--muted)] mt-2">
            <span>τ = -{(params.duration / 2).toFixed(1)}s</span>
            <span className="font-semibold text-[var(--ink)]">τ = 0 (Peak Power)</span>
            <span>τ = +{(params.duration / 2).toFixed(1)}s</span>
          </div>
        </div>
      </div>

      {/* Row 2: Cross-Correlation with Coupled Channel Y(t) */}
      <div className="bg-[var(--panel)] border border-[var(--border)] rounded-2xl p-4 sm:p-5 space-y-3 min-w-0">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-[var(--border)] pb-2">
          <div>
            <h4 className="font-semibold text-sm text-[var(--ink)] flex items-center gap-2">
              <Share2 className="w-4 h-4 text-[var(--action-text)]" />
              <span>Cross-Correlation & Time-Delay Estimation: R_XY(τ) = E[X(t) Y(t+τ)]</span>
            </h4>
            <p className="text-xs text-[var(--muted)] mt-0.5">
              Simulates a coupled channel Y(t) = a·X(t - Δ) + W(t). The peak of R_XY(τ) reveals the propagation delay Δ!
            </p>
          </div>

          <span className="text-xs font-mono tabular-nums font-semibold text-[var(--action-text)] bg-[var(--raised)] px-2.5 py-1 rounded border border-[var(--border)] shrink-0">
            Channel Delay Δ = {coupledDelay.toFixed(2)} s
          </span>
        </div>

        {/* Sliders */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs bg-[var(--raised)] p-3 rounded-xl border border-[var(--border)]">
          <div>
            <label className="block text-[var(--muted)] font-medium mb-1">
              Delay Δ: <span className="font-mono tabular-nums text-[var(--ink)] font-semibold">{coupledDelay.toFixed(2)}s</span>
            </label>
            <input
              type="range"
              data-ai="delay"
              min={0.1}
              max={3.0}
              step={0.1}
              value={coupledDelay}
              onChange={(e) => setCoupledDelay(Number(e.target.value))}
              className="studio-slider w-full cursor-pointer"
            />
          </div>

          <div>
            <label className="block text-[var(--muted)] font-medium mb-1">
              Gain a: <span className="font-mono tabular-nums text-[var(--ink)] font-semibold">{coupledGain.toFixed(2)}</span>
            </label>
            <input
              type="range"
              data-ai="gain"
              min={0.1}
              max={1.5}
              step={0.05}
              value={coupledGain}
              onChange={(e) => setCoupledGain(Number(e.target.value))}
              className="studio-slider w-full cursor-pointer"
            />
          </div>

          <div>
            <label className="block text-[var(--muted)] font-medium mb-1">
              Noise σ_w: <span className="font-mono tabular-nums text-[var(--ink)] font-semibold">{coupledNoise.toFixed(2)}</span>
            </label>
            <input
              type="range"
              data-ai="noise level"
              min={0.05}
              max={0.8}
              step={0.05}
              value={coupledNoise}
              onChange={(e) => setCoupledNoise(Number(e.target.value))}
              className="studio-slider w-full cursor-pointer"
            />
          </div>
        </div>

        {/* Cross-Correlation Plot */}
        <div className="h-44 w-full bg-[var(--plot-bg)] rounded-xl border border-[var(--border)] p-2 flex items-center justify-center">
          {(() => {
            const maxR = Math.max(...crossData.R_xy, 1);
            const minR = Math.min(...crossData.R_xy, -1);
            const rSpan = Math.max(1e-4, maxR - minR);
            const n = crossData.tauVector.length;

            const toX = (i: number) => 25 + (i / (n - 1)) * 450;
            const toY = (val: number) => 135 - ((val - minR) / rSpan) * 110;
            const yZero = toY(0);

            let peakIdx = 0;
            let maxValFound = -Infinity;
            for (let i = 0; i < crossData.R_xy.length; i++) {
              if (crossData.R_xy[i]! > maxValFound) {
                maxValFound = crossData.R_xy[i]!;
                peakIdx = i;
              }
            }
            const estimatedLag = crossData.tauVector[peakIdx]!;

            const points = crossData.R_xy
              .map((val, i) => `${toX(i)},${toY(val)}`)
              .join(' ');

            return (
              <svg viewBox="0 0 500 150" className="no-dark-invert w-full h-full" preserveAspectRatio="none">
                <line x1="25" y1={yZero} x2="475" y2={yZero} stroke="var(--plot-grid)" strokeDasharray="3 3" />
                <polyline fill="none" stroke="var(--ink-secondary)" strokeWidth="2.2" points={points} />

                <circle
                  cx={toX(peakIdx)}
                  cy={toY(maxValFound)}
                  r="5"
                  fill="var(--action)"
                  stroke="var(--page)"
                  strokeWidth="1.75"
                />
                <text
                  x={toX(peakIdx)}
                  y={toY(maxValFound) - 8}
                  textAnchor="middle"
                  fill="var(--action-text)"
                  fontSize="10"
                  fontWeight="600"
                  fontFamily='"JetBrains Mono", monospace'
                >
                  τ_peak = {estimatedLag.toFixed(2)}s
                </text>
              </svg>
            );
          })()}
        </div>

        <div className="flex items-center justify-between text-xs text-[var(--muted)]">
          <div className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[var(--action)]" />
            <span className="text-[11px] font-medium">Delay Estimated from Peak:</span>
            <span className="font-mono tabular-nums font-semibold text-[var(--ink)] text-[11px]">
              {crossData.tauVector[crossData.R_xy.indexOf(Math.max(...crossData.R_xy))]?.toFixed(2)} s
            </span>
          </div>
          <span className="text-[10px] font-mono text-[var(--muted)]">
            Property: R_XY(τ) = R_YX(-τ)
          </span>
        </div>
      </div>
    </div>
  );
}
