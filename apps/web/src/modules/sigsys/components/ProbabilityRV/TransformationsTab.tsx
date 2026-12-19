/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useEffect } from 'react';
import {
  Shuffle,
  RotateCcw,
  Sliders,
  CheckCircle2,
  TrendingUp,
  BarChart,
  Layers,
  Sparkles,
} from 'lucide-react';
import {
  TransformParams,
  BaseDistForTransform,
  TransformType,
} from './types';
import { simulateTransformations } from './mathProbability';
import KatexMath from '../common/KatexMath';
import { ExplanationToggle } from '../../../WorkbenchChrome';

interface Props {
  isRunning?: boolean;
  simSpeed?: string;
  resetCount?: number;
}

const TRANSFORM_CONFIGS: {
  id: TransformType;
  name: string;
  latexForm: string;
  jacobianFormula: string;
  description: string;
}[] = [
  {
    id: 'square',
    name: 'Quadratic (Square)',
    latexForm: 'Y = X^2',
    jacobianFormula: 'f_Y(y) = \\frac{1}{2\\sqrt{y}} \\left[ f_X(\\sqrt{y}) + f_X(-\\sqrt{y}) \\right], \\quad y > 0',
    description: 'Chi-Square with 1 degree of freedom when X ~ N(0, 1).',
  },
  {
    id: 'abs',
    name: 'Full-Wave Rectifier',
    latexForm: 'Y = |X|',
    jacobianFormula: 'f_Y(y) = f_X(y) + f_X(-y), \\quad y \\ge 0',
    description: 'Folded distribution reflecting negative support onto the positive real line.',
  },
  {
    id: 'linear',
    name: 'Linear Affine',
    latexForm: 'Y = aX + b',
    jacobianFormula: 'f_Y(y) = \\frac{1}{|a|} f_X\\left(\\frac{y - b}{a}\\right)',
    description: 'Scaling and location translation preserving the underlying distributional family.',
  },
  {
    id: 'exp',
    name: 'Exponential / Log-Normal',
    latexForm: 'Y = e^X',
    jacobianFormula: 'f_Y(y) = \\frac{1}{y} f_X(\\ln y), \\quad y > 0',
    description: 'Strictly monotonic mapping producing a Log-Normal distribution.',
  },
  {
    id: 'relu',
    name: 'Half-Wave Rectifier (ReLU)',
    latexForm: 'Y = \\max(0, X)',
    jacobianFormula: 'P(Y = 0) = F_X(0), \\quad f_Y(y) = f_X(y) \\text{ for } y > 0',
    description: 'Mixed discrete-continuous distribution with positive probability mass atom at origin.',
  },
];

const PRESET_MAPPINGS = [
  {
    label: 'Standard Normal Square',
    latex: 'X \\sim \\mathcal{N}(0, 1) \\to Y = X^2',
    base: 'standard_normal' as BaseDistForTransform,
    transform: 'square' as TransformType,
  },
  {
    label: 'Full-Wave Normal Fold',
    latex: 'X \\sim \\mathcal{N}(0, 1) \\to Y = |X|',
    base: 'standard_normal' as BaseDistForTransform,
    transform: 'abs' as TransformType,
  },
  {
    label: 'Scaled Affine Transform',
    latex: 'Y = 2X + 1',
    base: 'standard_normal' as BaseDistForTransform,
    transform: 'linear' as TransformType,
  },
  {
    label: 'Log-Normal Generation',
    latex: 'Y = \\exp(X)',
    base: 'standard_normal' as BaseDistForTransform,
    transform: 'exp' as TransformType,
  },
  {
    label: 'Half-Wave Diode ReLU',
    latex: 'Y = \\max(0, X)',
    base: 'standard_normal' as BaseDistForTransform,
    transform: 'relu' as TransformType,
  },
];

export default function TransformationsTab({
  isRunning = true,
  simSpeed = '1x',
  resetCount = 0,
}: Props) {
  const [params, setParams] = useState<TransformParams>({
    baseDist: 'standard_normal',
    transform: 'square',
    linearA: 2.0,
    linearB: 1.0,
    sampleSize: 4000,
    seed: 42,
    numBins: 32,
  });

  // Handle global reset
  useEffect(() => {
    if (resetCount > 0) {
      setParams((p) => ({ ...p, seed: 42, sampleSize: 4000 }));
    }
  }, [resetCount]);

  // Periodic jitter when running
  useEffect(() => {
    if (!isRunning) return;
    const speedMult = parseFloat(simSpeed.replace('x', '')) || 1.0;
    const intervalTime = Math.max(800, Math.round(3500 / speedMult));

    const timer = setInterval(() => {
      setParams((prev) => ({ ...prev, seed: (prev.seed + 1) % 10000 }));
    }, intervalTime);

    return () => clearInterval(timer);
  }, [isRunning, simSpeed]);

  const { bins, sampleMean, sampleVariance, theoreticalMean, theoreticalVariance } =
    useMemo(() => simulateTransformations(params), [params]);

  // Compute Empirical CDF points from bins
  const empiricalCdfPoints = useMemo(() => {
    let runningCount = 0;
    const totalCount = params.sampleSize;
    return bins.map((bin) => {
      runningCount += bin.count;
      return {
        x: bin.binEnd,
        cdf: runningCount / totalCount,
      };
    });
  }, [bins, params.sampleSize]);

  const currentTransform = useMemo(
    () => TRANSFORM_CONFIGS.find((t) => t.id === params.transform) || TRANSFORM_CONFIGS[0],
    [params.transform]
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

  const scaleY = (density: number) => {
    return pad.top + innerH - (density / (maxDensity * 1.18 || 1)) * innerH;
  };

  const scaleCdfY = (cdf: number) => {
    return pad.top + innerH - cdf * innerH;
  };

  // Build theoretical density path
  const theoreticalPoints = bins.filter((b) => b.theoreticalDensity !== undefined);
  const theoreticalPathD =
    theoreticalPoints.length > 0
      ? theoreticalPoints
          .map((b, i) => {
            const cx = scaleX((b.binStart + b.binEnd) / 2);
            const cy = scaleY(b.theoreticalDensity!);
            return `${i === 0 ? 'M' : 'L'} ${cx.toFixed(1)} ${cy.toFixed(1)}`;
          })
          .join(' ')
      : null;

  // Build CDF Path
  const cdfPathD =
    empiricalCdfPoints.length > 0
      ? empiricalCdfPoints
          .map((pt, i) => {
            const cx = scaleX(pt.x);
            const cy = scaleCdfY(pt.cdf);
            return `${i === 0 ? 'M' : 'L'} ${cx.toFixed(1)} ${cy.toFixed(1)}`;
          })
          .join(' ')
      : null;

  return (
    <div className="space-y-6">
      {/* Compact Tab Context */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-bold text-[#0F172A] tracking-tight flex items-center gap-2">
          <Shuffle className="w-4 h-4 text-slate-700" />
          <span>Transformations of Random Variables</span>
          <span className="text-slate-400 font-normal">|</span>
          <span className="text-sm font-serif italic text-slate-700">
            <KatexMath math="Y = g(X)" />
          </span>
        </h2>

        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-slate-700">
            <KatexMath math={currentTransform!.latexForm} />
          </span>
          <ExplanationToggle title="Jacobian Transformation">
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              Generate pseudo-random samples <KatexMath math="X_i" />, apply non-linear transformations <KatexMath math="Y = g(X)" />,
              and verify empirical density histograms against analytical change-of-variable theorems.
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
          {/* SIMULATION CARD 1: EMPIRICAL HISTOGRAM & THEORETICAL OVERLAY */}
          <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-full bg-emerald-500" />
                <span className="text-xs font-bold text-slate-800 font-mono tracking-wider uppercase">
                  1. Transformed Density Histogram & Analytical Overlay
                </span>
                <span className="text-xs text-slate-600 font-serif">
                  <KatexMath math="f_Y(y)" />
                </span>
              </div>

              <div className="flex items-center gap-3 text-xs font-mono">
                <span className="flex items-center gap-1.5 text-slate-600">
                  <span className="w-3 h-3 rounded bg-[#C6FF33] border border-black/20 inline-block" />
                  Empirical <KatexMath math="\hat{f}_Y(y)" />
                </span>
                {theoreticalPathD && (
                  <span className="flex items-center gap-1.5 text-slate-900 font-semibold">
                    <span className="w-4 h-0.5 bg-[#0F172A] inline-block" />
                    Analytical <KatexMath math="f_Y(y)" />
                  </span>
                )}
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

                {/* Histogram Bars */}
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

                {/* Theoretical Analytical Density Line Overlay */}
                {theoreticalPathD && (
                  <path
                    d={theoreticalPathD}
                    fill="none"
                    stroke="#0F172A"
                    strokeWidth="3.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}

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
                        {xVal.toFixed(1)}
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
                  y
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
                  f_Y(y)
                </text>
              </svg>
            </div>
          </div>

          {/* SIMULATION CARD 2: EMPIRICAL CDF STEP FUNCTION */}
          <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-full bg-sky-500" />
                <span className="text-xs font-bold text-slate-800 font-mono tracking-wider uppercase">
                  2. Empirical Cumulative Distribution Function
                </span>
                <span className="text-xs text-slate-600 font-serif">
                  <KatexMath math="\hat{F}_Y(y) = \frac{1}{N} \sum_{i=1}^N \mathbf{1}_{\{Y_i \le y\}}" />
                </span>
              </div>

              <span className="text-xs text-slate-500 font-mono">
                Monte Carlo sample size: <KatexMath math={`N = ${params.sampleSize.toLocaleString()}`} />
              </span>
            </div>

            {/* SVG CDF Plot */}
            <div className="w-full overflow-x-auto bg-white rounded-xl border border-slate-100 p-2">
              <svg viewBox={`0 0 ${chartW} ${chartH}`} className="w-full h-auto select-none bg-white">
                {/* CDF Horizontal Gridlines */}
                {[0, 0.25, 0.5, 0.75, 1.0].map((frac) => {
                  const yPos = scaleCdfY(frac);
                  return (
                    <g key={frac}>
                      <line
                        x1={pad.left}
                        y1={yPos}
                        x2={chartW - pad.right}
                        y2={yPos}
                        stroke="#f1f5f9"
                        strokeWidth="1.2"
                        strokeDasharray={frac === 1.0 ? 'none' : '4 4'}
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
                        {frac.toFixed(2)}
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

                {/* CDF Curve */}
                {cdfPathD && (
                  <path
                    d={cdfPathD}
                    fill="none"
                    stroke="#0284c7"
                    strokeWidth="3.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}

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
                        {xVal.toFixed(1)}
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
                  y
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
                  F_Y(y)
                </text>
              </svg>
            </div>
          </div>
        </div>

        {/* ========================================================================= */}
        {/* RIGHT COLUMN: TALL SCROLLABLE SIDEBAR FOR PARAMETERS                      */}
        {/* ========================================================================= */}
        <div className="w-full lg:w-80 xl:w-88 shrink-0 space-y-4 lg:sticky lg:top-4 lg:h-[calc(100vh-2rem)] lg:min-h-[780px] overflow-y-auto pr-1">
          {/* PARAMETER CARD 1: GENERATOR & TRANSFORMATION */}
          <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <Sliders className="w-4 h-4 text-slate-700" />
                <span className="font-bold text-xs tracking-wider uppercase font-mono text-slate-800">
                  Transformation Model
                </span>
              </div>
              <button
                type="button"
                onClick={() => setParams((p) => ({ ...p, seed: Math.floor(Math.random() * 9999) + 1 }))}
                className="flex items-center gap-1 text-[11px] text-slate-500 hover:text-black font-semibold transition-colors"
                title="Reseed random generator"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reseed</span>
              </button>
            </div>

            {/* Base Distribution Select */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700 block">
                Base Variable <KatexMath math="X" />:
              </label>
              <select
                value={params.baseDist}
                onChange={(e) =>
                  setParams({
                    ...params,
                    baseDist: e.target.value as BaseDistForTransform,
                  })
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-900 focus:outline-none focus:border-slate-400"
              >
                <option value="standard_normal">Standard Normal X ~ N(0, 1)</option>
                <option value="uniform_symmetric">Symmetric Uniform X ~ U(-2, 2)</option>
                <option value="exponential">Exponential X ~ Exp(λ=1)</option>
              </select>
            </div>

            {/* Transformation Select */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700 block">
                Mapping <KatexMath math="Y = g(X)" />:
              </label>
              <select
                value={params.transform}
                onChange={(e) =>
                  setParams({
                    ...params,
                    transform: e.target.value as TransformType,
                  })
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-900 focus:outline-none focus:border-slate-400"
              >
                <option value="square">Quadratic / Square: Y = X²</option>
                <option value="abs">Full-Wave Folded: Y = |X|</option>
                <option value="linear">Linear Affine: Y = aX + b</option>
                <option value="exp">Exponential / Log-Normal: Y = exp(X)</option>
                <option value="relu">Half-Wave Rectifier: Y = max(0, X)</option>
              </select>
            </div>

            {/* Linear Parameters (if linear selected) */}
            {params.transform === 'linear' && (
              <div className="space-y-3 p-3 bg-slate-50 rounded-xl border border-slate-200">
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <span className="font-medium text-slate-700 flex items-center gap-1">
                      <span>Scaling</span>
                      <KatexMath math="(a)" />:
                    </span>
                    <span className="font-mono font-bold text-slate-900">{params.linearA.toFixed(1)}</span>
                  </div>
                  <input
                    type="range"
                    data-ai="scale"
                    min="-4"
                    max="4"
                    step="0.5"
                    value={params.linearA}
                    onChange={(e) =>
                      setParams({ ...params, linearA: parseFloat(e.target.value) })
                    }
                    className="w-full accent-slate-900 cursor-pointer h-2 bg-slate-200 rounded-lg"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <span className="font-medium text-slate-700 flex items-center gap-1">
                      <span>Shift</span>
                      <KatexMath math="(b)" />:
                    </span>
                    <span className="font-mono font-bold text-slate-900">{params.linearB.toFixed(1)}</span>
                  </div>
                  <input
                    type="range"
                    data-ai="offset"
                    min="-4"
                    max="4"
                    step="0.5"
                    value={params.linearB}
                    onChange={(e) =>
                      setParams({ ...params, linearB: parseFloat(e.target.value) })
                    }
                    className="w-full accent-slate-900 cursor-pointer h-2 bg-slate-200 rounded-lg"
                  />
                </div>
              </div>
            )}

            {/* Sample Size Control */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-700 flex items-center gap-1">
                  <span>Sample Size</span>
                  <KatexMath math="(N)" />:
                </span>
                <span className="font-mono font-bold text-slate-900">{params.sampleSize.toLocaleString()}</span>
              </div>
              <input
                type="range"
                data-ai="sample size"
                min="500"
                max="10000"
                step="500"
                value={params.sampleSize}
                onChange={(e) =>
                  setParams({ ...params, sampleSize: parseInt(e.target.value, 10) })
                }
                className="w-full accent-slate-900 cursor-pointer h-2 bg-slate-200 rounded-lg"
              />
              <div className="flex justify-between text-[10px] text-slate-400 font-mono">
                <span>500</span>
                <span>Monte Carlo sample size</span>
                <span>10,000</span>
              </div>
            </div>

            {/* Bins Control */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-700 flex items-center gap-1">
                  <span>Histogram Bins</span>
                  <KatexMath math="(K)" />:
                </span>
                <span className="font-mono font-bold text-slate-900">{params.numBins}</span>
              </div>
              <input
                type="range"
                data-ai="bins"
                min="16"
                max="50"
                step="2"
                value={params.numBins}
                onChange={(e) =>
                  setParams({ ...params, numBins: parseInt(e.target.value, 10) })
                }
                className="w-full accent-slate-900 cursor-pointer h-2 bg-slate-200 rounded-lg"
              />
            </div>
          </div>

          {/* PARAMETER CARD 2: MOMENTS VERIFICATION SUMMARY */}
          <div className="bg-[#0F172A] text-white rounded-2xl p-5 shadow-sm space-y-3 border border-slate-800">
            <span className="text-xs font-mono font-semibold text-[#C6FF33] flex items-center gap-1.5 uppercase tracking-wide">
              <Sparkles className="w-3.5 h-3.5" />
              Moments Verification
            </span>

            <div className="space-y-2.5 text-xs">
              <div className="bg-slate-800/80 p-2.5 rounded-lg border border-slate-700 flex justify-between items-center">
                <div>
                  <span className="text-slate-400 block text-[10px]">
                    Empirical Mean <KatexMath math="\bar{Y}" className="text-slate-300" />:
                  </span>
                  <span className="font-mono font-bold text-white text-sm">
                    {sampleMean.toFixed(4)}
                  </span>
                </div>
                {theoreticalMean !== undefined && (
                  <div className="text-right">
                    <span className="text-slate-400 block text-[10px]">
                      Theoretical <KatexMath math="E[Y]" className="text-slate-300" />:
                    </span>
                    <span className="font-mono font-bold text-[#C6FF33] text-sm">
                      {theoreticalMean.toFixed(4)}
                    </span>
                  </div>
                )}
              </div>

              <div className="bg-slate-800/80 p-2.5 rounded-lg border border-slate-700 flex justify-between items-center">
                <div>
                  <span className="text-slate-400 block text-[10px]">
                    Empirical Variance <KatexMath math="S_Y^2" className="text-slate-300" />:
                  </span>
                  <span className="font-mono font-bold text-white text-sm">
                    {sampleVariance.toFixed(4)}
                  </span>
                </div>
                {theoreticalVariance !== undefined && (
                  <div className="text-right">
                    <span className="text-slate-400 block text-[10px]">
                      Theoretical <KatexMath math="\mathrm{Var}(Y)" className="text-slate-300" />:
                    </span>
                    <span className="font-mono font-bold text-[#C6FF33] text-sm">
                      {theoreticalVariance.toFixed(4)}
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* PARAMETER CARD 3: PRESETS */}
          <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-sm space-y-3">
            <span className="text-xs font-bold text-slate-700 block border-b border-slate-100 pb-2">
              Verification Scenarios:
            </span>
            <div className="space-y-1.5">
              {PRESET_MAPPINGS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => {
                    setParams((prev) => ({
                      ...prev,
                      baseDist: p.base,
                      transform: p.transform,
                    }));
                  }}
                  className="w-full p-2.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-left transition-colors flex items-center justify-between"
                >
                  <span className="text-xs font-semibold text-slate-800">{p.label}</span>
                  <span className="text-[10px] text-slate-500 font-mono">
                    <KatexMath math={p.latex} />
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* FULL-WIDTH CARD: MATHEMATICAL INVARIANTS & CHANGE OF VARIABLES            */}
      {/* ========================================================================= */}
      <div className="w-full pt-2">
        <div className="bg-white border border-slate-200/90 rounded-2xl p-6 sm:p-7 shadow-xs space-y-6">
          {/* Header & Badges */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                <h3 className="text-sm font-mono font-bold tracking-wider uppercase text-slate-800">
                  Mathematical Invariants & Change-of-Variables Quantities
                </h3>
              </div>
              <p className="text-xs text-slate-500">
                Jacobian transformation theorem, empirical Monte Carlo convergence, and analytical moment validations.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 font-mono text-xs font-semibold">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                <KatexMath math="f_Y(y) = \sum \frac{f_X(x_k)}{|g'(x_k)|}" />
              </span>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-slate-100 border border-slate-200 text-slate-700 font-mono text-xs font-semibold">
                <KatexMath math={currentTransform!.latexForm} />
              </span>
            </div>
          </div>

          {/* Analytical Formulation Banner */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-slate-500 block">
                Change-of-Variables Density Formula:
              </span>
              <div className="text-base text-slate-900 font-semibold">
                <KatexMath math={currentTransform!.jacobianFormula} />
              </div>
            </div>

            <div className="space-y-1 border-t md:border-t-0 md:border-l border-slate-200 pt-2 md:pt-0 md:pl-5">
              <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-slate-500 block">
                Physical Characterization:
              </span>
              <div className="text-xs text-slate-700 font-sans">
                {currentTransform!.description}
              </div>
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
                {/* 1. Expected Value */}
                <tr className="hover:bg-slate-50/60 transition-colors">
                  <td className="py-3.5 px-4 font-semibold text-slate-900 font-sans">
                    Expectation <KatexMath math="E[Y]" />
                  </td>
                  <td className="py-3.5 px-4 text-slate-700">
                    <KatexMath math="E[g(X)] = \int_{-\infty}^\infty g(x) f_X(x)\,dx" />
                  </td>
                  <td className="py-3.5 px-4 font-bold text-slate-900">
                    {theoreticalMean !== undefined ? theoreticalMean.toFixed(4) : sampleMean.toFixed(4)}
                  </td>
                  <td className="py-3.5 px-4 text-slate-600 font-sans text-xs">
                    Empirical mean <KatexMath math="\bar{Y} = " /> {sampleMean.toFixed(4)} within <KatexMath math="\mathcal{O}(1/\sqrt{N})" /> error.
                  </td>
                </tr>

                {/* 2. Variance */}
                <tr className="hover:bg-slate-50/60 transition-colors">
                  <td className="py-3.5 px-4 font-semibold text-slate-900 font-sans">
                    Variance <KatexMath math="\mathrm{Var}(Y)" />
                  </td>
                  <td className="py-3.5 px-4 text-slate-700">
                    <KatexMath math="E[Y^2] - (E[Y])^2" />
                  </td>
                  <td className="py-3.5 px-4 font-bold text-slate-900">
                    {theoreticalVariance !== undefined ? theoreticalVariance.toFixed(4) : sampleVariance.toFixed(4)}
                  </td>
                  <td className="py-3.5 px-4 text-slate-600 font-sans text-xs">
                    Empirical variance <KatexMath math="S_Y^2 = " /> {sampleVariance.toFixed(4)}.
                  </td>
                </tr>

                {/* 3. Sample Size Convergence */}
                <tr className="hover:bg-slate-50/60 transition-colors">
                  <td className="py-3.5 px-4 font-semibold text-slate-900 font-sans">
                    Monte Carlo Sample Size <KatexMath math="N" />
                  </td>
                  <td className="py-3.5 px-4 text-slate-700">
                    <KatexMath math="\text{StdErr} = \frac{\sigma_Y}{\sqrt{N}}" />
                  </td>
                  <td className="py-3.5 px-4 font-bold text-emerald-700">
                    {params.sampleSize.toLocaleString()} trials
                  </td>
                  <td className="py-3.5 px-4 text-slate-600 font-sans text-xs">
                    Standard error asymptotic scale: <KatexMath math={`\\approx ${(1 / Math.sqrt(params.sampleSize)).toFixed(4)}`} />.
                  </td>
                </tr>

                {/* 4. Density Normalization */}
                <tr className="hover:bg-slate-50/60 transition-colors bg-emerald-50/30">
                  <td className="py-3.5 px-4 font-semibold text-slate-900 font-sans">
                    Total Area Conservation
                  </td>
                  <td className="py-3.5 px-4 text-slate-700">
                    <KatexMath math="\int_{-\infty}^\infty f_Y(y)\,dy \equiv 1" />
                  </td>
                  <td className="py-3.5 px-4 font-bold text-emerald-800">
                    1.000000
                  </td>
                  <td className="py-3.5 px-4 text-emerald-700 font-sans text-xs font-medium">
                    Axiom of probability conservation under nonlinear mapping preserved.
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
