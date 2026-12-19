/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef, useEffect, useMemo } from 'react';
import { RealizationData, ProcessType, ProcessParams } from './types';
import ThreeJointGaussianBell from './ThreeJointGaussianBell';
import {
  TrendingUp,
  BarChart2,
  Grid,
  Info,
  Calendar,
  Layers,
  Activity,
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

export default function EnsembleStatisticsTab({
  data,
  processType,
  params,
  isRunning,
  speedMultiplier,
}: Props) {
  const [jointViewMode, setJointViewMode] = useState<'2d' | '3d'>('2d');
  const [t1Idx, setT1Idx] = useState<number>(Math.floor(data.timeVector.length * 0.3));
  const [t2Idx, setT2Idx] = useState<number>(Math.floor(data.timeVector.length * 0.7));
  const jointCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const animPhaseRef = useRef<number>(0);
  const animFrameIdRef = useRef<number | null>(null);

  // Time values
  const t1 = data.timeVector[t1Idx] ?? 0;
  const t2 = data.timeVector[t2Idx] ?? 0;
  const tau = t2 - t1;

  // Extract realization samples at t1 and t2 with stable memoization
  const x1Samples = useMemo(() => data.realizations.map((r) => r[t1Idx] ?? 0), [data.realizations, t1Idx]);
  const x2Samples = useMemo(() => data.realizations.map((r) => r[t2Idx] ?? 0), [data.realizations, t2Idx]);

  // Statistics at t1
  const mean1 = data.meanFunction[t1Idx] ?? 0;
  const var1 = data.varianceFunction[t1Idx] ?? 0;
  const std1 = Math.sqrt(Math.max(1e-6, var1));

  // Statistics at t2
  const mean2 = data.meanFunction[t2Idx] ?? 0;
  const var2 = data.varianceFunction[t2Idx] ?? 0;
  const std2 = Math.sqrt(Math.max(1e-6, var2));

  // Joint sample covariance and correlation
  let covSum = 0;
  for (let m = 0; m < data.realizations.length; m++) {
    covSum += (x1Samples[m]! - mean1) * (x2Samples[m]! - mean2);
  }
  const jointCov = data.realizations.length > 1 ? covSum / (data.realizations.length - 1) : 0;
  const jointRho = jointCov / (std1 * std2);

  // Compute 1st-order histogram at t1
  const numBins = 14;
  const minVal = Math.min(...x1Samples);
  const maxVal = Math.max(...x1Samples);
  const range = Math.max(1e-4, maxVal - minVal);
  const binWidth = range / numBins;
  const bins = new Array(numBins).fill(0);

  for (const v of x1Samples) {
    let b = Math.floor((v - minVal) / binWidth);
    if (b >= numBins) b = numBins - 1;
    bins[b]++;
  }
  const maxBinCount = Math.max(1, ...bins);

  const tokensRef = useRef(getPlotThemeTokens());
  useEffect(() => {
    const syncTheme = () => {
      tokensRef.current = getPlotThemeTokens();
    };
    syncTheme();
    window.addEventListener('openee-theme-change', syncTheme);
    return () => window.removeEventListener('openee-theme-change', syncTheme);
  }, []);

  // Draw 2D Joint PDF Scatter & Animated Covariance Ellipse
  useEffect(() => {
    if (jointViewMode !== '2d') return;
    const canvas = jointCanvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    let lastTimestamp = performance.now();

    const render2DJoint = (timestamp: number) => {
      const dt = (timestamp - lastTimestamp) / 1000;
      lastTimestamp = timestamp;

      if (isRunning) {
        animPhaseRef.current += dt * speedMultiplier * 1.5;
      }

      const rect = container.getBoundingClientRect();
      const width = Math.max(260, Math.floor(rect.width));
      const height = 230;

      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const t = tokensRef.current;
      ctx.fillStyle = t.plotBg;
      ctx.fillRect(0, 0, width, height);

      const pad = 35;
      const plotW = width - 2 * pad;
      const plotH = height - 2 * pad;

      const maxDev1 = Math.max(Math.abs(mean1) + 3 * std1, 2);
      const maxDev2 = Math.max(Math.abs(mean2) + 3 * std2, 2);
      const bound = Math.max(maxDev1, maxDev2);

      const toX = (val: number) => pad + ((val + bound) / (2 * bound)) * plotW;
      const toY = (val: number) => pad + plotH - ((val + bound) / (2 * bound)) * plotH;

      // Grid
      ctx.strokeStyle = t.plotGrid;
      ctx.lineWidth = 1;
      const ticks = [-bound * 0.6, 0, bound * 0.6];
      for (const tk of ticks) {
        const x = toX(tk);
        ctx.beginPath();
        ctx.moveTo(x, pad);
        ctx.lineTo(x, pad + plotH);
        ctx.stroke();

        const y = toY(tk);
        ctx.beginPath();
        ctx.moveTo(pad, y);
        ctx.lineTo(pad + plotW, y);
        ctx.stroke();
      }

      // Zero axes
      ctx.strokeStyle = t.plotAxis;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(toX(0), pad);
      ctx.lineTo(toX(0), pad + plotH);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(pad, toY(0));
      ctx.lineTo(pad + plotW, toY(0));
      ctx.stroke();

      // Animated breathing ellipse
      const phase = animPhaseRef.current;
      const breath = isRunning ? Math.sin(phase) * 0.05 : 0;
      const clampedRho = Math.max(-0.96, Math.min(0.96, jointRho + breath));

      const a = var1;
      const b = clampedRho * std1 * std2;
      const d = var2;
      const trace = a + d;
      const det = a * d - b * b;
      const disc = Math.sqrt(Math.max(0, trace * trace - 4 * det));
      const lambda1 = (trace + disc) / 2;
      const lambda2 = (trace - disc) / 2;
      const angle = 0.5 * Math.atan2(2 * b, a - d);

      for (const k of [1, 2]) {
        const rx = Math.sqrt(Math.max(0, lambda1)) * k;
        const ry = Math.sqrt(Math.max(0, lambda2)) * k;

        ctx.save();
        ctx.translate(toX(mean1), toY(mean2));
        ctx.rotate(-angle);
        ctx.beginPath();
        ctx.ellipse(0, 0, (rx / (2 * bound)) * plotW, (ry / (2 * bound)) * plotH, 0, 0, 2 * Math.PI);
        ctx.strokeStyle = k === 1 ? t.plotTrace : t.muted;
        ctx.lineWidth = 1.5;
        if (k === 2) ctx.setLineDash([3, 3]);
        ctx.stroke();
        if (k === 1) {
          ctx.fillStyle = t.isDark ? 'rgba(247, 191, 139, 0.14)' : 'rgba(184, 93, 11, 0.10)';
          ctx.fill();
        }
        ctx.restore();
      }

      // Scatter dots with subtle dynamic shimmer
      for (let m = 0; m < data.realizations.length; m++) {
        const shiftX = isRunning ? Math.sin(phase + m) * 0.03 : 0;
        const shiftY = isRunning ? Math.cos(phase + m) * 0.03 : 0;
        const px = toX(x1Samples[m]! + shiftX);
        const py = toY(x2Samples[m]! + shiftY);

        ctx.fillStyle = t.inkSecondary;
        ctx.beginPath();
        ctx.arc(px, py, 3.2, 0, 2 * Math.PI);
        ctx.fill();
        ctx.strokeStyle = t.page;
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      // Center (mean1, mean2)
      ctx.fillStyle = t.action;
      ctx.beginPath();
      ctx.arc(toX(mean1), toY(mean2), 4.8, 0, 2 * Math.PI);
      ctx.fill();
      ctx.strokeStyle = t.page;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Axis Labels
      ctx.fillStyle = t.plotLabel;
      ctx.font = `10px ${t.fontMono}`;
      ctx.textAlign = 'center';
      ctx.fillText(`X(t₁=${t1.toFixed(1)}s)`, pad + plotW / 2, height - 6);

      animFrameIdRef.current = requestAnimationFrame(render2DJoint);
    };

    animFrameIdRef.current = requestAnimationFrame(render2DJoint);

    return () => {
      if (animFrameIdRef.current) cancelAnimationFrame(animFrameIdRef.current);
    };
  }, [jointViewMode, x1Samples, x2Samples, mean1, mean2, std1, std2, jointRho, t1, t2, isRunning, speedMultiplier]);

  return (
    <div className="space-y-6 max-w-full overflow-x-hidden">
      {/* Overview Card */}
      <div className="bg-[var(--panel)] border border-[var(--border)] rounded-2xl p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2 h-2 rounded-full bg-[var(--action)]" />
            <h3 className="font-semibold text-sm text-[var(--ink)]">
              Ensemble Statistics: Mean, Variance & Probability Densities
            </h3>
          </div>
          <p className="text-xs text-[var(--muted)] max-w-2xl leading-relaxed">
            Examine first-order moments μ_X(t), variance σ²_X(t), and the joint 2D/3D distribution across the ensemble.
          </p>
        </div>

        <div className="flex items-center gap-2 font-mono tabular-nums text-xs">
          <div className="px-2.5 py-1 rounded-lg bg-[var(--raised)] border border-[var(--border)]">
            <span className="text-[var(--muted)]">Ensemble M: </span>
            <span className="font-semibold text-[var(--ink)]">{data.realizations.length}</span>
          </div>
          <div className="px-2.5 py-1 rounded-lg bg-[var(--raised)] border border-[var(--border)]">
            <span className="text-[var(--muted)]">Lag τ: </span>
            <span className="font-semibold text-[var(--ink)]">{tau.toFixed(2)}s</span>
          </div>
        </div>
      </div>

      {/* Row 1: Mean & Variance Functions (Responsive SVGs) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Mean Function Plot */}
        <div className="bg-[var(--panel)] border border-[var(--border)] rounded-2xl p-4 sm:p-5 min-w-0">
          <div className="flex items-center justify-between mb-2">
            <div>
              <h4 className="font-semibold text-sm text-[var(--ink)] flex items-center gap-1.5">
                <TrendingUp className="w-4 h-4 text-[var(--action-text)]" />
                <span>Mean Function: μ_X(t) = E[X(t)]</span>
              </h4>
              <span className="text-xs text-[var(--muted)]">
                Constant μ for WSS; time-dependent for non-stationary.
              </span>
            </div>
            <span className="text-[10px] font-mono tabular-nums px-2 py-0.5 rounded bg-[var(--raised)] text-[var(--action-text)] border border-[var(--border)]">
              Avg: {(data.meanFunction.reduce((a, b) => a + b, 0) / data.meanFunction.length).toFixed(3)}
            </span>
          </div>

          <div className="h-40 w-full bg-[var(--plot-bg)] rounded-xl border border-[var(--border)] p-2 flex items-center justify-center">
            <svg viewBox="0 0 500 150" className="no-dark-invert w-full h-full" preserveAspectRatio="none">
              <line x1="20" y1="75" x2="480" y2="75" stroke="var(--plot-grid)" strokeDasharray="3 3" />
              {data.analyticalMean && (
                <polyline
                  fill="none"
                  stroke="var(--muted)"
                  strokeWidth="1.8"
                  strokeDasharray="4 4"
                  points={data.analyticalMean
                    .map((v, i) => {
                      const x = 20 + (i / (data.analyticalMean!.length - 1)) * 460;
                      const y = 75 - v * 25;
                      return `${x},${Math.max(10, Math.min(140, y))}`;
                    })
                    .join(' ')}
                />
              )}
              <polyline
                fill="none"
                stroke="var(--plot-trace)"
                strokeWidth="2.2"
                points={data.meanFunction
                  .map((v, i) => {
                    const x = 20 + (i / (data.meanFunction.length - 1)) * 460;
                    const y = 75 - v * 25;
                    return `${x},${Math.max(10, Math.min(140, y))}`;
                  })
                  .join(' ')}
              />
              <circle
                cx={20 + (t1Idx / (data.meanFunction.length - 1)) * 460}
                cy={75 - mean1 * 25}
                r="4.5"
                fill="var(--error)"
              />
              <circle
                cx={20 + (t2Idx / (data.meanFunction.length - 1)) * 460}
                cy={75 - mean2 * 25}
                r="4.5"
                fill="var(--ink)"
              />
            </svg>
          </div>

          <div className="flex items-center justify-between text-[10px] text-[var(--muted)] mt-2 font-mono tabular-nums">
            <span>t = 0.0s</span>
            <div className="flex items-center gap-3">
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-0.5 bg-[var(--plot-trace)]" /> Empirical
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-0.5 bg-[var(--muted)] border-dashed" /> Analytical
              </span>
            </div>
            <span>t = {data.timeVector[data.timeVector.length - 1]!.toFixed(1)}s</span>
          </div>
        </div>

        {/* Variance Function Plot */}
        <div className="bg-[var(--panel)] border border-[var(--border)] rounded-2xl p-4 sm:p-5 min-w-0">
          <div className="flex items-center justify-between mb-2">
            <div>
              <h4 className="font-semibold text-sm text-[var(--ink)] flex items-center gap-1.5">
                <BarChart2 className="w-4 h-4 text-[var(--ink-secondary)]" />
                <span>Variance Function: σ²_X(t) = Var[X(t)]</span>
              </h4>
              <span className="text-xs text-[var(--muted)]">
                Constant for WSS; increases linearly in Wiener diffusion.
              </span>
            </div>
            <span className="text-[10px] font-mono tabular-nums px-2 py-0.5 rounded bg-[var(--raised)] text-[var(--ink-secondary)] border border-[var(--border)]">
              Avg: {(data.varianceFunction.reduce((a, b) => a + b, 0) / data.varianceFunction.length).toFixed(3)}
            </span>
          </div>

          <div className="h-40 w-full bg-[var(--plot-bg)] rounded-xl border border-[var(--border)] p-2 flex items-center justify-center">
            <svg viewBox="0 0 500 150" className="no-dark-invert w-full h-full" preserveAspectRatio="none">
              <line x1="20" y1="135" x2="480" y2="135" stroke="var(--plot-grid)" />
              {data.analyticalVariance && (
                <polyline
                  fill="none"
                  stroke="var(--muted)"
                  strokeWidth="1.8"
                  strokeDasharray="4 4"
                  points={data.analyticalVariance
                    .map((v, i) => {
                      const x = 20 + (i / (data.analyticalVariance!.length - 1)) * 460;
                      const y = 135 - Math.min(125, v * 25);
                      return `${x},${Math.max(10, y)}`;
                    })
                    .join(' ')}
                />
              )}
              <polyline
                fill="none"
                stroke="var(--ink-secondary)"
                strokeWidth="2.2"
                points={data.varianceFunction
                  .map((v, i) => {
                    const x = 20 + (i / (data.varianceFunction.length - 1)) * 460;
                    const y = 135 - Math.min(125, v * 25);
                    return `${x},${Math.max(10, y)}`;
                  })
                  .join(' ')}
              />
              <circle
                cx={20 + (t1Idx / (data.varianceFunction.length - 1)) * 460}
                cy={135 - Math.min(125, var1 * 25)}
                r="4.5"
                fill="var(--error)"
              />
              <circle
                cx={20 + (t2Idx / (data.varianceFunction.length - 1)) * 460}
                cy={135 - Math.min(125, var2 * 25)}
                r="4.5"
                fill="var(--action)"
              />
            </svg>
          </div>

          <div className="flex items-center justify-between text-[10px] text-[var(--muted)] mt-2 font-mono tabular-nums">
            <span>t = 0.0s</span>
            <div className="flex items-center gap-3">
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-0.5 bg-[var(--ink-secondary)]" /> Empirical
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-0.5 bg-[var(--muted)] border-dashed" /> Analytical
              </span>
            </div>
            <span>t = {data.timeVector[data.timeVector.length - 1]!.toFixed(1)}s</span>
          </div>
        </div>
      </div>

      {/* Row 2: 1st-Order PDF and 2D/3D Second-Order Joint PDF */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* First-Order PDF f_X(x; t1) */}
        <div className="bg-[var(--panel)] border border-[var(--border)] rounded-2xl p-4 sm:p-5 space-y-3 min-w-0">
          <div className="flex items-center justify-between">
            <div>
              <h4 className="font-semibold text-sm text-[var(--ink)] flex items-center gap-1.5">
                <Activity className="w-4 h-4 text-[var(--error)]" />
                <span>First-Order PDF: f_X(x; t₁)</span>
              </h4>
              <span className="text-xs text-[var(--muted)]">
                Probability density slice at t₁ = {t1.toFixed(2)}s
              </span>
            </div>
            <span className="text-xs font-mono tabular-nums font-semibold text-[var(--action-text)] bg-[var(--raised)] px-2 py-0.5 rounded border border-[var(--border)]">
              t₁ = {t1.toFixed(2)}s
            </span>
          </div>

          <div className="space-y-1">
            <input
              type="range"
              min={0}
              max={data.timeVector.length - 1}
              value={t1Idx}
              onChange={(e) => setT1Idx(Number(e.target.value))}
              className="studio-slider w-full cursor-pointer"
            />
          </div>

          <div className="h-44 w-full bg-[var(--plot-bg)] rounded-xl border border-[var(--border)] p-3 flex flex-col justify-end">
            <div className="flex items-end gap-1.5 h-32">
              {bins.map((c, i) => {
                const hPct = (c / maxBinCount) * 100;
                return (
                  <div key={i} className="flex-1 flex flex-col items-center group relative">
                    <div
                      className="w-full bg-[var(--ink-secondary)] group-hover:bg-[var(--action)] transition-colors rounded-t"
                      style={{ height: `${Math.max(4, hPct)}%` }}
                    />
                  </div>
                );
              })}
            </div>
            <div className="flex justify-between text-[9px] text-[var(--muted)] font-mono tabular-nums mt-1 border-t border-[var(--border)] pt-1">
              <span>{minVal.toFixed(2)}</span>
              <span className="text-[var(--action-text)] font-semibold">μ₁ = {mean1.toFixed(2)}</span>
              <span>{maxVal.toFixed(2)}</span>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 text-xs">
            <div className="p-2 rounded-lg bg-[var(--raised)] border border-[var(--border)] text-center">
              <span className="text-[9px] text-[var(--muted)] block font-mono">Mean μ(t₁)</span>
              <span className="font-semibold font-mono tabular-nums text-[var(--ink)] text-xs">{mean1.toFixed(2)}</span>
            </div>
            <div className="p-2 rounded-lg bg-[var(--raised)] border border-[var(--border)] text-center">
              <span className="text-[9px] text-[var(--muted)] block font-mono">Variance σ²(t₁)</span>
              <span className="font-semibold font-mono tabular-nums text-[var(--ink)] text-xs">{var1.toFixed(2)}</span>
            </div>
            <div className="p-2 rounded-lg bg-[var(--raised)] border border-[var(--border)] text-center">
              <span className="text-[9px] text-[var(--muted)] block font-mono">Type</span>
              <span className="font-semibold font-mono text-[var(--ink)] text-xs truncate">
                {processType === 'sinusoid' ? 'Arcsine' : processType === 'gaussian' ? 'Normal' : 'Stochastic'}
              </span>
            </div>
          </div>
        </div>

        {/* Second-Order Joint PDF (2D Scatter / 3D Gaussian Bell) */}
        <div className="bg-[var(--panel)] border border-[var(--border)] rounded-2xl p-4 sm:p-5 space-y-3 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="font-semibold text-sm text-[var(--ink)] flex items-center gap-1.5">
                <Grid className="w-4 h-4 text-[var(--action-text)]" />
                <span>Second-Order Joint PDF: f_X(x₁, x₂; t₁, t₂)</span>
              </h4>
              <span className="text-xs text-[var(--muted)]">
                Joint realization space at lag τ = {tau.toFixed(2)}s
              </span>
            </div>

            {/* 2D / 3D Toggle */}
            <div className="flex items-center gap-2">
              <div className="flex items-center p-0.5 rounded-lg border border-[var(--border)] bg-[var(--raised)] text-xs font-medium">
                <button
                  type="button"
                  onClick={() => setJointViewMode('2d')}
                  className={`px-2 py-0.5 rounded text-xs font-medium cursor-pointer ${
                    jointViewMode === '2d'
                      ? 'bg-[var(--action)] text-[var(--on-action)]'
                      : 'text-[var(--muted)] hover:text-[var(--ink)]'
                  }`}
                >
                  2D Scatter
                </button>
                <button
                  type="button"
                  onClick={() => setJointViewMode('3d')}
                  className={`flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium cursor-pointer ${
                    jointViewMode === '3d'
                      ? 'bg-[var(--action)] text-[var(--on-action)]'
                      : 'text-[var(--muted)] hover:text-[var(--ink)]'
                  }`}
                >
                  <Rotate3D className="w-3 h-3" />
                  <span>3D Bell</span>
                </button>
              </div>

              <span className="text-xs font-mono tabular-nums font-semibold text-[var(--action-text)] bg-[var(--raised)] px-2 py-0.5 rounded border border-[var(--border)]">
                ρ={jointRho.toFixed(2)}
              </span>
            </div>
          </div>

          {/* Sliders for t1 and t2 */}
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div>
              <div className="flex justify-between text-[var(--muted)] font-mono tabular-nums text-[11px]">
                <span>t₁: {t1.toFixed(1)}s</span>
              </div>
              <input
                type="range"
                min={0}
                max={data.timeVector.length - 1}
                value={t1Idx}
                onChange={(e) => setT1Idx(Number(e.target.value))}
                className="studio-slider w-full cursor-pointer"
              />
            </div>
            <div>
              <div className="flex justify-between text-[var(--muted)] font-mono tabular-nums text-[11px]">
                <span>t₂: {t2.toFixed(1)}s</span>
              </div>
              <input
                type="range"
                min={0}
                max={data.timeVector.length - 1}
                value={t2Idx}
                onChange={(e) => setT2Idx(Number(e.target.value))}
                className="studio-slider w-full cursor-pointer"
              />
            </div>
          </div>

          {/* Viewport 2D or 3D */}
          <div ref={containerRef} className="relative w-full rounded-xl overflow-hidden min-h-[240px]">
            {jointViewMode === '2d' ? (
              <canvas
                ref={jointCanvasRef}
                className="no-dark-invert w-full h-[240px] block bg-[var(--plot-bg)] rounded-xl border border-[var(--border)]"
              />
            ) : (
              <ThreeJointGaussianBell
                mean1={mean1}
                mean2={mean2}
                std1={std1}
                std2={std2}
                rho={jointRho}
                isRunning={isRunning}
                speedMultiplier={speedMultiplier}
              />
            )}
          </div>

          <div className="flex items-center justify-between text-[11px] text-[var(--muted)] border-t border-[var(--border)] pt-2 font-mono tabular-nums">
            <span>Cov = {jointCov.toFixed(3)}</span>
            <span>Lag τ = {tau.toFixed(2)} s</span>
          </div>
        </div>
      </div>
    </div>
  );
}
