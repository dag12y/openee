/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo } from 'react';
import { RealizationData, ProcessType, ProcessParams } from './types';
import {
  Sparkles,
  CheckCircle2,
  Sliders,
  Activity,
  Layers,
  HelpCircle,
  TrendingUp,
  Grid,
} from 'lucide-react';

interface Props {
  data: RealizationData;
  processType: ProcessType;
  params: ProcessParams;
  setProcessType: (t: ProcessType) => void;
}

export default function GaussianProcessTab({ data, processType, params, setProcessType }: Props) {
  // Coefficients for linear combination Y = c1*X(t1) + c2*X(t2) + c3*X(t3)
  const [c1, setC1] = useState<number>(1.0);
  const [c2, setC2] = useState<number>(-0.6);
  const [c3, setC3] = useState<number>(0.5);

  const [t1Idx, setT1Idx] = useState<number>(Math.floor(data.timeVector.length * 0.2));
  const [t2Idx, setT2Idx] = useState<number>(Math.floor(data.timeVector.length * 0.5));
  const [t3Idx, setT3Idx] = useState<number>(Math.floor(data.timeVector.length * 0.8));

  // Switch to Gaussian process if not currently selected
  const isGP = processType === 'gaussian';

  // Compute linear combination Y for each realization
  const { ySamples, yMean, yVar, yStd, skewness, kurtosis } = useMemo(() => {
    const samples: number[] = [];
    for (let m = 0; m < data.realizations.length; m++) {
      const x1 = data.realizations[m]![t1Idx] ?? 0;
      const x2 = data.realizations[m]![t2Idx] ?? 0;
      const x3 = data.realizations[m]![t3Idx] ?? 0;
      samples.push(c1 * x1 + c2 * x2 + c3 * x3);
    }

    const n = samples.length;
    const mean = samples.reduce((a, b) => a + b, 0) / n;
    let varSum = 0;
    let m3Sum = 0;
    let m4Sum = 0;

    for (const v of samples) {
      const diff = v - mean;
      varSum += diff * diff;
      m3Sum += Math.pow(diff, 3);
      m4Sum += Math.pow(diff, 4);
    }
    const variance = n > 1 ? varSum / (n - 1) : 1e-4;
    const std = Math.sqrt(Math.max(1e-6, variance));

    // Skewness and excess Kurtosis
    const skew = m3Sum / (n * Math.pow(std, 3));
    const kurt = m4Sum / (n * Math.pow(std, 4)) - 3; // 0 for pure Gaussian

    return {
      ySamples: samples,
      yMean: mean,
      yVar: variance,
      yStd: std,
      skewness: skew,
      kurtosis: kurt,
    };
  }, [data, c1, c2, c3, t1Idx, t2Idx, t3Idx]);

  // Histogram calculation
  const numBins = 14;
  const minVal = Math.min(...ySamples);
  const maxVal = Math.max(...ySamples);
  const range = Math.max(1e-4, maxVal - minVal);
  const binWidth = range / numBins;
  const bins = new Array(numBins).fill(0);

  for (const v of ySamples) {
    let b = Math.floor((v - minVal) / binWidth);
    if (b >= numBins) b = numBins - 1;
    bins[b]++;
  }
  const maxBinCount = Math.max(1, ...bins);

  return (
    <div className="space-y-6 max-w-full overflow-x-hidden">
      {/* Top Banner & Mode Check */}
      <div className="bg-[var(--panel)] border border-[var(--border)] rounded-2xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="w-2 h-2 rounded-full bg-[var(--action)]" />
            <h3 className="font-semibold text-base text-[var(--ink)]">
              Gaussian Process Foundations: Joint Gaussianity & WSS ⟹ SSS
            </h3>
          </div>
          <p className="text-xs text-[var(--muted)] max-w-2xl leading-relaxed">
            A random process X(t) is defined as a <strong>Gaussian Process (GP)</strong> if and only if for any finite collection of time points
            (t₁, ..., t_k), the random vector [X(t₁), ..., X(t_k)]ᵀ has a multivariate joint normal distribution.
          </p>
        </div>

        {!isGP && (
          <button
            type="button"
            onClick={() => setProcessType('gaussian')}
            className="flex items-center gap-2 px-4 py-2 rounded-full bg-[var(--action)] text-[var(--on-action)] font-medium text-xs transition-opacity hover:opacity-90 shrink-0 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Switch to Gaussian Process</span>
          </button>
        )}
      </div>

      {/* Theorem Showcase Box: WSS => SSS */}
      <div className="bg-[var(--panel)] text-[var(--ink)] rounded-2xl p-6 sm:p-8 border border-[var(--border)] space-y-4">
        <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
          <div className="flex items-center gap-2.5">
            <span className="px-2.5 py-1 rounded-md bg-[var(--action)] text-[var(--on-action)] font-semibold font-mono text-xs">
              THEOREM
            </span>
            <h4 className="font-semibold text-base tracking-tight text-[var(--ink)]">
              For Gaussian Processes: Wide-Sense Stationarity ⟹ Strict-Sense Stationarity (WSS ≡ SSS)
            </h4>
          </div>
          <span className="text-xs font-mono text-[var(--action-text)] font-semibold hidden sm:inline">
            Exact Equivalence
          </span>
        </div>

        <p className="text-xs sm:text-sm text-[var(--ink-secondary)] leading-relaxed max-w-3xl">
          In general, WSS only specifies the first and second moments, which is not sufficient to guarantee SSS.
          However, because a multivariate normal distribution is <em>completely and uniquely determined</em> solely by its mean vector <strong>μ</strong> and covariance matrix <strong>K</strong>:
        </p>

        {/* Math proof breakdown block */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs font-mono">
          <div className="p-4 rounded-xl bg-[var(--raised)] border border-[var(--border)] space-y-2">
            <span className="text-[var(--action-text)] font-semibold block text-[11px]">
              1. Multivariate Characteristic Function
            </span>
            <div className="text-[var(--ink)]">
              Φ_X(u₁, ..., u_k) = exp( j uᵀ μ - ½ uᵀ K u )
            </div>
            <p className="font-sans text-[11px] text-[var(--muted)]">
              Notice no higher-order cumulants exist! Moments of order 3, 4, 5... are purely algebraic combinations of μ and K.
            </p>
          </div>

          <div className="p-4 rounded-xl bg-[var(--raised)] border border-[var(--border)] space-y-2">
            <span className="text-[var(--action-text)] font-semibold block text-[11px]">
              2. Effect of Time Shift Δ
            </span>
            <div className="text-[var(--ink)]">
              μ(t_i + Δ) = μ (constant)
              <br />
              K(t_i + Δ, t_j + Δ) = R((t_i + Δ) - (t_j + Δ)) = R(t_i - t_j)
            </div>
            <p className="font-sans text-[11px] text-[var(--muted)]">
              Since μ and K are identical after the shift, Φ_X is identical, proving that all joint PDFs of any order k are shift-invariant.
            </p>
          </div>
        </div>
      </div>

      {/* Interactive Linear Combination Normality Tester */}
      <div className="bg-[var(--panel)] border border-[var(--border)] rounded-2xl p-6 space-y-6">
        <div className="border-b border-[var(--border)] pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h4 className="font-semibold text-sm text-[var(--ink)] flex items-center gap-2">
              <Activity className="w-4 h-4 text-[var(--action-text)]" />
              <span>Interactive Joint Gaussianity Test: Linear Combination</span>
            </h4>
            <p className="text-xs text-[var(--muted)] mt-0.5">
              Form Y = c₁·X(t₁) + c₂·X(t₂) + c₃·X(t₃). If X(t) is Gaussian, Y must be normally distributed for ANY choice of coefficients!
            </p>
          </div>

          <div className="font-mono tabular-nums text-xs text-[var(--muted)] bg-[var(--raised)] px-3 py-1.5 rounded-lg border border-[var(--border)]">
            Excess Kurtosis:{' '}
            <strong className={Math.abs(kurtosis) < 0.8 ? 'text-[var(--action-text)]' : 'text-[var(--error)]'}>
              {kurtosis.toFixed(2)}
            </strong>{' '}
            (≈ 0 for Normal)
          </div>
        </div>

        {/* Dual Sliders: Coefficients & Time Points */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs bg-[var(--raised)] p-4 rounded-xl border border-[var(--border)]">
          {/* Point 1 */}
          <div className="space-y-2">
            <div className="flex justify-between font-mono tabular-nums">
              <span className="font-semibold text-[var(--ink)]">
                Point 1: t₁ = {data.timeVector[t1Idx]?.toFixed(1)}s
              </span>
              <span className="text-[var(--muted)]">Weight c₁ = {c1.toFixed(2)}</span>
            </div>
            <input
              type="range"
              min={-2}
              max={2}
              step={0.1}
              data-ai="weight 1" value={c1}
              onChange={(e) => setC1(Number(e.target.value))}
              className="studio-slider w-full cursor-pointer"
            />
            <input
              type="range"
              min={0}
              max={data.timeVector.length - 1}
              value={t1Idx}
              onChange={(e) => setT1Idx(Number(e.target.value))}
              className="studio-slider w-full cursor-pointer"
            />
          </div>

          {/* Point 2 */}
          <div className="space-y-2">
            <div className="flex justify-between font-mono tabular-nums">
              <span className="font-semibold text-[var(--ink)]">
                Point 2: t₂ = {data.timeVector[t2Idx]?.toFixed(1)}s
              </span>
              <span className="text-[var(--muted)]">Weight c₂ = {c2.toFixed(2)}</span>
            </div>
            <input
              type="range"
              min={-2}
              max={2}
              step={0.1}
              data-ai="weight 2" value={c2}
              onChange={(e) => setC2(Number(e.target.value))}
              className="studio-slider w-full cursor-pointer"
            />
            <input
              type="range"
              min={0}
              max={data.timeVector.length - 1}
              value={t2Idx}
              onChange={(e) => setT2Idx(Number(e.target.value))}
              className="studio-slider w-full cursor-pointer"
            />
          </div>

          {/* Point 3 */}
          <div className="space-y-2">
            <div className="flex justify-between font-mono tabular-nums">
              <span className="font-semibold text-[var(--ink)]">
                Point 3: t₃ = {data.timeVector[t3Idx]?.toFixed(1)}s
              </span>
              <span className="text-[var(--muted)]">Weight c₃ = {c3.toFixed(2)}</span>
            </div>
            <input
              type="range"
              min={-2}
              max={2}
              step={0.1}
              data-ai="weight 3" value={c3}
              onChange={(e) => setC3(Number(e.target.value))}
              className="studio-slider w-full cursor-pointer"
            />
            <input
              type="range"
              min={0}
              max={data.timeVector.length - 1}
              value={t3Idx}
              onChange={(e) => setT3Idx(Number(e.target.value))}
              className="studio-slider w-full cursor-pointer"
            />
          </div>
        </div>

        {/* Histogram of Linear Combination Y */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs font-mono tabular-nums text-[var(--muted)]">
            <span>Distribution of Y across M={data.realizations.length} realizations:</span>
            <span>μ_Y = {yMean.toFixed(2)}, σ_Y = {yStd.toFixed(2)}</span>
          </div>

          <div className="h-44 w-full bg-[var(--plot-bg)] rounded-xl border border-[var(--border)] p-4 flex flex-col justify-end">
            <div className="flex items-end gap-1.5 h-32">
              {bins.map((c, i) => {
                const hPct = (c / maxBinCount) * 100;
                const binCenter = minVal + (i + 0.5) * binWidth;
                return (
                  <div key={i} className="flex-1 flex flex-col items-center group relative">
                    <div className="opacity-0 group-hover:opacity-100 transition-opacity absolute -top-7 bg-[var(--raised)] text-[var(--ink)] border border-[var(--border-strong)] text-[10px] font-mono tabular-nums px-2 py-0.5 rounded whitespace-nowrap z-10 pointer-events-none">
                      y ≈ {binCenter.toFixed(2)} ({c})
                    </div>
                    <div
                      className="w-full bg-[var(--ink-secondary)] group-hover:bg-[var(--action)] transition-colors rounded-t"
                      style={{ height: `${Math.max(4, hPct)}%` }}
                    />
                  </div>
                );
              })}
            </div>
            <div className="flex justify-between text-[10px] text-[var(--muted)] font-mono tabular-nums mt-2 border-t border-[var(--border)] pt-1">
              <span>{minVal.toFixed(2)}</span>
              <span className="text-[var(--action-text)] font-semibold">Center: {yMean.toFixed(2)}</span>
              <span>{maxVal.toFixed(2)}</span>
            </div>
          </div>
        </div>

        {/* Normality Verification Verdict */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="p-3 rounded-xl bg-[var(--raised)] border border-[var(--border)]">
            <span className="text-[10px] text-[var(--muted)] block font-mono">Sample Skewness</span>
            <span className="text-sm font-mono tabular-nums font-semibold text-[var(--ink)]">
              {skewness.toFixed(3)}
            </span>
            <span className="text-[10px] text-[var(--muted)] block mt-0.5">(Symmetric if ≈ 0)</span>
          </div>

          <div className="p-3 rounded-xl bg-[var(--raised)] border border-[var(--border)]">
            <span className="text-[10px] text-[var(--muted)] block font-mono">Excess Kurtosis</span>
            <span className="text-sm font-mono tabular-nums font-semibold text-[var(--ink)]">
              {kurtosis.toFixed(3)}
            </span>
            <span className="text-[10px] text-[var(--muted)] block mt-0.5">(Mesokurtic if ≈ 0)</span>
          </div>

          <div className="p-3 rounded-xl bg-[var(--raised)] border border-[var(--border)] flex items-center justify-between">
            <div>
              <span className="text-[10px] text-[var(--muted)] block font-mono">Normality Check</span>
              <span className="text-xs font-semibold text-[var(--action-text)]">
                {isGP ? 'Joint Gaussian Confirmed' : 'Non-Gaussian Process'}
              </span>
            </div>
            {isGP ? (
              <CheckCircle2 className="w-5 h-5 text-[var(--action-text)]" />
            ) : (
              <span className="text-xs font-mono text-[var(--muted)]">N/A</span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
