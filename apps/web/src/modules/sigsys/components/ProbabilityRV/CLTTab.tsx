/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useEffect } from 'react';
import {
  TrendingUp,
  RotateCcw,
  Sliders,
  CheckCircle2,
  Sparkles,
  Zap,
} from 'lucide-react';
import {
  CLTParams,
  BaseDistributionCLT,
} from './types';
import { simulateCentralLimitTheorem } from './mathProbability';
import KatexMath from '../common/KatexMath';
import { ExplanationToggle } from '../../../WorkbenchChrome';

interface Props {
  isRunning?: boolean;
  simSpeed?: string;
  resetCount?: number;
}

const BASE_DIST_CONFIGS: {
  id: BaseDistributionCLT;
  name: string;
  latexName: string;
  shapeDescription: string;
}[] = [
  {
    id: 'exponential',
    name: 'Exponential (Skewed)',
    latexName: 'X_i \\sim \\text{Exp}(\\lambda=1)',
    shapeDescription: 'Heavily right-skewed single tail; observe skewness vanish rapidly as n increases.',
  },
  {
    id: 'bimodal',
    name: 'Bimodal Twin-Peak',
    latexName: 'X_i \\sim \\text{Bimodal Mixture}',
    shapeDescription: 'Two distinct separated modes; demonstrates the CLT unifying dual peaks into a single bell.',
  },
  {
    id: 'uniform',
    name: 'Continuous Uniform',
    latexName: 'X_i \\sim \\mathcal{U}(0, 6)',
    shapeDescription: 'Flat box distribution; transitions through Irwin-Hall into near-perfect Gaussian by n = 5.',
  },
  {
    id: 'bernoulli',
    name: 'Bernoulli (Coin Flip)',
    latexName: 'X_i \\sim \\text{Bernoulli}(p=0.3)',
    shapeDescription: 'Discrete coin flip; foundational de Moivre-Laplace theorem demonstration.',
  },
  {
    id: 'poisson',
    name: 'Poisson Rate',
    latexName: 'X_i \\sim \\text{Poisson}(\\lambda=3)',
    shapeDescription: 'Discrete count variable converging smoothly to continuous Gaussian.',
  },
];

const QUICK_N_SIZES = [1, 2, 5, 10, 30, 50];

export default function CLTTab({
  isRunning = true,
  simSpeed = '1x',
  resetCount = 0,
}: Props) {
  const [params, setParams] = useState<CLTParams>({
    baseDist: 'exponential',
    sampleSizeN: 1,
    numExperimentsM: 4000,
    seed: 101,
    uniformA: 0,
    uniformB: 6,
    expLambda: 1.0,
    bernP: 0.3,
    poissonLambda: 3.0,
  });

  // Handle global reset
  useEffect(() => {
    if (resetCount > 0) {
      setParams((p) => ({ ...p, sampleSizeN: 1, seed: 101 }));
    }
  }, [resetCount]);

  // Periodic jitter when running
  useEffect(() => {
    if (!isRunning) return;
    const speedMult = parseFloat(simSpeed.replace('x', '')) || 1.0;
    const intervalTime = Math.max(900, Math.round(3500 / speedMult));

    const timer = setInterval(() => {
      setParams((prev) => ({ ...prev, seed: (prev.seed + 1) % 10000 }));
    }, intervalTime);

    return () => clearInterval(timer);
  }, [isRunning, simSpeed]);

  const { bins, stats } = useMemo(
    () => simulateCentralLimitTheorem(params),
    [params]
  );

  const currentConfig = useMemo(
    () => BASE_DIST_CONFIGS.find((c) => c.id === params.baseDist) || BASE_DIST_CONFIGS[0],
    [params.baseDist]
  );

  // SVG Chart Geometry (spacious, tall & pure white)
  const chartW = 760;
  const chartH = 270;
  const pad = { top: 30, right: 30, bottom: 42, left: 60 };
  const innerW = chartW - pad.left - pad.right;
  const innerH = chartH - pad.top - pad.bottom;

  const minX = bins.length > 0 ? bins[0]!.binStart : 0;
  const maxX = bins.length > 0 ? bins[bins.length - 1]!.binEnd : 10;
  const maxDensity = Math.max(
    0.1,
    ...bins.map((b) => Math.max(b.empiricalDensity, b.theoreticalDensity || 0))
  );

  const scaleX = (x: number) => {
    return pad.left + ((x - minX) / (maxX - minX || 1)) * innerW;
  };

  const scaleY = (d: number) => {
    return pad.top + innerH - (d / (maxDensity * 1.18 || 1)) * innerH;
  };

  // Build Gaussian Fit Overlay Curve path
  const gaussianCurveD = useMemo(() => {
    return bins
      .filter((b) => b.theoreticalDensity !== undefined)
      .map(
        (b, i) =>
          `${i === 0 ? 'M' : 'L'} ${scaleX(b.binCenter).toFixed(1)} ${scaleY(
            b.theoreticalDensity!
          ).toFixed(1)}`
      )
      .join(' ');
  }, [bins, maxDensity]);

  return (
    <div className="space-y-6">
      {/* Compact Tab Context */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-bold text-[#0F172A] tracking-tight flex items-center gap-2">
          <TrendingUp className="w-4 h-4 text-slate-700" />
          <span>Central Limit Theorem Explorer</span>
          <span className="text-slate-400 font-normal">|</span>
          <span className="text-sm font-serif italic text-slate-700">
            <KatexMath math="\bar{X}_n \xrightarrow{d} \mathcal{N}\left(\mu, \frac{\sigma^2}{n}\right)" />
          </span>
        </h2>

        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
            <KatexMath math={`n = ${params.sampleSizeN}`} />
            <span className="text-slate-400">|</span>
            <KatexMath math={currentConfig!.latexName} />
          </span>
          <ExplanationToggle title="Asymptotic Normality">
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              Observe how the distribution of sample averages <KatexMath math="\bar{X}_n = \frac{1}{n}\sum_{i=1}^n X_i" /> transforms from arbitrary source distributions into a pure Gaussian bell curve with standard error <KatexMath math="\sigma / \sqrt{n}" />.
            </p>
          </ExplanationToggle>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* MAIN 2-COLUMN WORKBENCH: SIMULATION CARDS (LEFT) + PARAMETERS (RIGHT)     */}
      {/* ========================================================================= */}
      <div className="flex flex-col lg:flex-row gap-6 items-start w-full">
        {/* ========================================================================= */}
        {/* LEFT COLUMN: VERTICALLY ARRANGED TALL SIMULATION CARDS (PURE WHITE)        */}
        {/* ========================================================================= */}
        <div className="flex-1 min-w-0 space-y-6 w-full">
          {/* SIMULATION CARD 1: SAMPLING DISTRIBUTION OF X_BAR */}
          <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-full bg-emerald-500" />
                <span className="text-xs font-bold text-slate-800 font-mono tracking-wider uppercase">
                  1. Sampling Distribution of Sample Means
                </span>
                <span className="text-xs text-slate-600 font-serif">
                  <KatexMath math="\bar{X}_n = \frac{1}{n} \sum_{i=1}^n X_i" />
                </span>
              </div>

              <div className="flex items-center gap-3 text-xs font-mono">
                <span className="flex items-center gap-1.5 text-slate-600">
                  <span className="w-3 h-3 rounded bg-[#C6FF33] border border-black/20 inline-block" />
                  Sample Means (<KatexMath math={`M = ${params.numExperimentsM.toLocaleString()}`} />)
                </span>
                <span className="flex items-center gap-1.5 text-slate-900 font-semibold">
                  <span className="w-4 h-0.5 bg-[#0F172A] inline-block" />
                  <KatexMath math="\mathcal{N}(\mu, \sigma^2/n)" /> Fit
                </span>
              </div>
            </div>

            {/* SVG Histogram (Pure white background, bold bars & curve) */}
            <div className="w-full overflow-x-auto bg-white rounded-xl border border-slate-100 p-2">
              <svg viewBox={`0 0 ${chartW} ${chartH}`} className="w-full h-auto select-none bg-white">
                {/* Horizontal Gridlines */}
                {[0, 0.25, 0.5, 0.75, 1.0].map((frac) => {
                  const yVal = frac * maxDensity;
                  const yPos = scaleY(yVal);
                  return (
                    <g key={frac}>
                      <line
                        x1={pad.left}
                        y1={yPos}
                        x2={chartW - pad.right}
                        y2={yPos}
                        stroke="#f1f5f9"
                        strokeWidth="1.2"
                        strokeDasharray="4 4"
                      />
                      <text
                        x={pad.left - 10}
                        y={yPos + 4}
                        textAnchor="end"
                        fontSize="10"
                        fill="#64748b"
                        fontFamily="monospace"
                        fontWeight="500"
                      >
                        {yVal.toFixed(2)}
                      </text>
                    </g>
                  );
                })}

                {/* X-Axis Baseline */}
                <line
                  x1={pad.left}
                  y1={pad.top + innerH}
                  x2={chartW - pad.right}
                  y2={pad.top + innerH}
                  stroke="#0f172a"
                  strokeWidth="2"
                />

                {/* Empirical Bins for Sample Means */}
                {bins.map((bin, i) => {
                  const x1 = scaleX(bin.binStart);
                  const x2 = scaleX(bin.binEnd);
                  const barW = Math.max(1, x2 - x1 - 1.5);
                  const yPos = scaleY(bin.empiricalDensity);
                  const barH = pad.top + innerH - yPos;

                  return (
                    <rect
                      key={i}
                      x={x1}
                      y={yPos}
                      width={barW}
                      height={Math.max(0, barH)}
                      fill="#C6FF33"
                      fillOpacity="0.85"
                      stroke="#84CC16"
                      strokeWidth="1.5"
                      rx="2"
                    />
                  );
                })}

                {/* Overlaid Theoretical Normal Bell Curve N(mu, sigma^2/n) */}
                {gaussianCurveD && (
                  <path
                    d={gaussianCurveD}
                    fill="none"
                    stroke="#0F172A"
                    strokeWidth="3.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}

                {/* Mean Line marker */}
                <line
                  x1={scaleX(stats.theoreticalCLTMean)}
                  y1={pad.top}
                  x2={scaleX(stats.theoreticalCLTMean)}
                  y2={pad.top + innerH}
                  stroke="#ea580c"
                  strokeDasharray="4 4"
                  strokeWidth="2"
                />

                {/* X-Ticks */}
                {[0, 0.2, 0.4, 0.6, 0.8, 1.0].map((frac) => {
                  const xVal = minX + frac * (maxX - minX);
                  const xPos = scaleX(xVal);
                  return (
                    <g key={frac}>
                      <line
                        x1={xPos}
                        y1={pad.top + innerH}
                        x2={xPos}
                        y2={pad.top + innerH + 5}
                        stroke="#0f172a"
                        strokeWidth="1.5"
                      />
                      <text
                        x={xPos}
                        y={pad.top + innerH + 18}
                        textAnchor="middle"
                        fontSize="10"
                        fill="#475569"
                        fontFamily="monospace"
                      >
                        {xVal.toFixed(2)}
                      </text>
                    </g>
                  );
                })}

                {/* Axis Labels */}
                <text
                  x={chartW - pad.right + 8}
                  y={pad.top + innerH + 4}
                  textAnchor="start"
                  fontSize="11"
                  fill="#0f172a"
                  fontFamily="sans-serif"
                  fontWeight="bold"
                >
                  x̄
                </text>
                <text
                  x={pad.left - 12}
                  y={pad.top - 10}
                  textAnchor="end"
                  fontSize="11"
                  fill="#0f172a"
                  fontFamily="sans-serif"
                  fontWeight="bold"
                >
                  f(x̄)
                </text>
              </svg>
            </div>
          </div>
        </div>

        {/* ========================================================================= */}
        {/* RIGHT COLUMN: TALL SCROLLABLE SIDEBAR FOR PARAMETERS                      */}
        {/* ========================================================================= */}
        <div className="w-full lg:w-80 xl:w-88 shrink-0 space-y-4 lg:sticky lg:top-4 lg:h-[calc(100vh-2rem)] lg:min-h-[780px] overflow-y-auto pr-1">
          {/* PARAMETER CARD 1: PARENT DISTRIBUTION & SAMPLE SIZE */}
          <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <Sliders className="w-4 h-4 text-slate-700" />
                <span className="font-bold text-xs tracking-wider uppercase font-mono text-slate-800">
                  CLT Controls
                </span>
              </div>
              <button
                type="button"
                onClick={() => setParams((p) => ({ ...p, seed: Math.floor(Math.random() * 9999) + 1 }))}
                className="flex items-center gap-1 text-[11px] text-slate-500 hover:text-black font-semibold transition-colors"
                title="Reseed simulation"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reseed</span>
              </button>
            </div>

            {/* Parent Distribution Select */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700 block">
                Parent Population Distribution:
              </label>
              <select
                value={params.baseDist}
                onChange={(e) =>
                  setParams({
                    ...params,
                    baseDist: e.target.value as BaseDistributionCLT,
                  })
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-900 focus:outline-none focus:border-slate-400"
              >
                {BASE_DIST_CONFIGS.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-slate-500 leading-snug">
                {currentConfig!.shapeDescription}
              </p>
            </div>

            {/* Sample Size n Slider */}
            <div className="space-y-2 pt-2 border-t border-slate-100">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-700 flex items-center gap-1">
                  <span>Sample Size</span>
                  <KatexMath math="(n)" />:
                </span>
                <span className="font-mono font-bold bg-[#C6FF33] text-black px-2.5 py-0.5 rounded-md border border-black/15 shadow-2xs text-xs">
                  n = {params.sampleSizeN}
                </span>
              </div>
              <input
                type="range"
                data-ai="sample size"
                min="1"
                max="50"
                step="1"
                value={params.sampleSizeN}
                onChange={(e) =>
                  setParams({ ...params, sampleSizeN: parseInt(e.target.value, 10) })
                }
                className="w-full accent-slate-900 cursor-pointer h-2 bg-slate-200 rounded-lg"
              />

              {/* Quick N Jump Buttons */}
              <div className="flex items-center gap-1 pt-1 flex-wrap">
                <span className="text-[10px] text-slate-400 font-mono">Jump n:</span>
                {QUICK_N_SIZES.map((val) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setParams({ ...params, sampleSizeN: val })}
                    className={`px-2 py-0.5 rounded text-[11px] font-mono transition-colors ${
                      params.sampleSizeN === val
                        ? 'bg-slate-900 text-white font-bold'
                        : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                    }`}
                  >
                    {val}
                  </button>
                ))}
              </div>
            </div>

            {/* Number of Experiments M Slider */}
            <div className="space-y-1.5 pt-2 border-t border-slate-100">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-700 flex items-center gap-1">
                  <span>Simulations</span>
                  <KatexMath math="(M)" />:
                </span>
                <span className="font-mono font-bold text-slate-900">
                  {params.numExperimentsM.toLocaleString()}
                </span>
              </div>
              <input
                type="range"
                data-ai="experiments"
                min="500"
                max="8000"
                step="500"
                value={params.numExperimentsM}
                onChange={(e) =>
                  setParams({
                    ...params,
                    numExperimentsM: parseInt(e.target.value, 10),
                  })
                }
                className="w-full accent-slate-900 cursor-pointer h-2 bg-slate-200 rounded-lg"
              />
            </div>
          </div>

          {/* PARAMETER CARD 2: CLT LAW FORMULATION */}
          <div className="bg-[#0F172A] text-white rounded-2xl p-5 shadow-sm space-y-3 border border-slate-800">
            <span className="font-mono text-[#C6FF33] font-bold text-xs uppercase tracking-wide flex items-center gap-1.5">
              <Zap className="w-3.5 h-3.5" />
              Central Limit Law
            </span>
            <p className="text-slate-300 leading-relaxed text-[11px]">
              For i.i.d. variables with mean <KatexMath math="\mu" className="text-slate-200" /> and variance <KatexMath math="\sigma^2" className="text-slate-200" />:
            </p>
            <div className="bg-slate-800/80 p-2.5 rounded-lg border border-slate-700 font-mono text-xs text-center text-[#C6FF33]">
              <KatexMath math="\bar{X}_n \xrightarrow{d} \mathcal{N}\left(\mu, \frac{\sigma^2}{n}\right)" className="text-[#C6FF33]" />
            </div>
            <p className="text-slate-400 text-[10px] leading-relaxed">
              Standard error <KatexMath math="\text{SE} = \frac{\sigma}{\sqrt{n}}" className="text-slate-400" /> contracts asymptotically, squeezing the distribution tightly around <KatexMath math="\mu" className="text-slate-400" />.
            </p>
          </div>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* FULL-WIDTH CARD: MATHEMATICAL INVARIANTS & CLT CONVERGENCE                */}
      {/* ========================================================================= */}
      <div className="w-full pt-2">
        <div className="bg-white border border-slate-200/90 rounded-2xl p-6 sm:p-7 shadow-xs space-y-6">
          {/* Header & Badges */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                <h3 className="text-sm font-mono font-bold tracking-wider uppercase text-slate-800">
                  Mathematical Invariants & CLT Analytical Quantities
                </h3>
              </div>
              <p className="text-xs text-slate-500">
                Asymptotic convergence theorem validation, moment scaling laws, and standard error contraction metrics.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 font-mono text-xs font-semibold">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                <KatexMath math="\mathrm{Var}(\bar{X}_n) = \frac{\sigma^2}{n}" />
              </span>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-slate-100 border border-slate-200 text-slate-700 font-mono text-xs font-semibold">
                <KatexMath math={`n = ${params.sampleSizeN}`} />
              </span>
            </div>
          </div>

          {/* Full-Width Analytical Table */}
          <div className="w-full overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50/90 border-b border-slate-200 text-slate-600 font-mono uppercase text-[11px]">
                  <th className="py-3 px-4 font-bold">Quantity</th>
                  <th className="py-3 px-4 font-bold">Analytical Formulation</th>
                  <th className="py-3 px-4 font-bold">Evaluated Metric</th>
                  <th className="py-3 px-4 font-bold">Mathematical Invariant / Diagnostic</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono">
                {/* 1. Parent Mean */}
                <tr className="hover:bg-slate-50/60 transition-colors">
                  <td className="py-3.5 px-4 font-semibold text-slate-900 font-sans">
                    Expectation <KatexMath math="E[\bar{X}_n]" />
                  </td>
                  <td className="py-3.5 px-4 text-slate-700">
                    <KatexMath math="E[\bar{X}_n] = \mu_{\text{parent}}" />
                  </td>
                  <td className="py-3.5 px-4 font-bold text-slate-900">
                    {stats.theoreticalCLTMean.toFixed(4)}
                  </td>
                  <td className="py-3.5 px-4 text-slate-600 font-sans text-xs">
                    Unbiased estimator: empirical sample mean <KatexMath math="\bar{x} = " /> {stats.empiricalCLTMean.toFixed(4)}.
                  </td>
                </tr>

                {/* 2. Variance */}
                <tr className="hover:bg-slate-50/60 transition-colors">
                  <td className="py-3.5 px-4 font-semibold text-slate-900 font-sans">
                    Variance <KatexMath math="\mathrm{Var}(\bar{X}_n)" />
                  </td>
                  <td className="py-3.5 px-4 text-slate-700">
                    <KatexMath math="\frac{\sigma^2_{\text{parent}}}{n}" />
                  </td>
                  <td className="py-3.5 px-4 font-bold text-slate-900">
                    {(stats.theoreticalCLTStdError ** 2).toFixed(5)}
                  </td>
                  <td className="py-3.5 px-4 text-slate-600 font-sans text-xs">
                    Empirical variance <KatexMath math="S^2 = " /> {stats.empiricalCLTVariance.toFixed(5)} (scales strictly with <KatexMath math="1/n" />).
                  </td>
                </tr>

                {/* 3. Standard Error */}
                <tr className="hover:bg-slate-50/60 transition-colors">
                  <td className="py-3.5 px-4 font-semibold text-slate-900 font-sans">
                    Standard Error <KatexMath math="\text{SE}" />
                  </td>
                  <td className="py-3.5 px-4 text-slate-700">
                    <KatexMath math="\text{SE} = \frac{\sigma}{\sqrt{n}}" />
                  </td>
                  <td className="py-3.5 px-4 font-bold text-emerald-700">
                    {stats.theoreticalCLTStdError.toFixed(4)}
                  </td>
                  <td className="py-3.5 px-4 text-slate-600 font-sans text-xs">
                    Width of sampling distribution narrows by factor of <KatexMath math="\sqrt{n}" />.
                  </td>
                </tr>

                {/* 4. Skewness Reduction */}
                <tr className="hover:bg-slate-50/60 transition-colors bg-emerald-50/30">
                  <td className="py-3.5 px-4 font-semibold text-slate-900 font-sans">
                    Asymptotic Normality Invariant
                  </td>
                  <td className="py-3.5 px-4 text-slate-700">
                    <KatexMath math="\text{Skew}(\bar{X}_n) = \frac{\gamma_1}{\sqrt{n}} \to 0" />
                  </td>
                  <td className="py-3.5 px-4 font-bold text-emerald-800">
                    {params.sampleSizeN >= 30 ? 'Near Gaussian' : params.sampleSizeN >= 10 ? 'Moderate Bell' : 'Early Phase'}
                  </td>
                  <td className="py-3.5 px-4 text-emerald-700 font-sans text-xs font-medium">
                    Berry-Esseen bound guarantees rapid convergence to <KatexMath math="\mathcal{N}(0, 1)" />.
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
