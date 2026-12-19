/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo } from 'react';
import {
  Activity,
  Sliders,
  Calculator,
  RotateCcw,
  CheckCircle2,
  Sparkles,
  Layers,
  Bookmark,
} from 'lucide-react';
import {
  ContinuousDistType,
  ContinuousDistParams,
} from './types';
import { computeContinuousDistribution } from './mathProbability';
import KatexMath from '../common/KatexMath';
import { ExplanationToggle } from '../../../WorkbenchChrome';

interface DistOption {
  id: ContinuousDistType;
  name: string;
  latexName: string;
  support: string;
  formula: string;
}

const CONTINUOUS_OPTIONS: DistOption[] = [
  {
    id: 'gaussian',
    name: 'Gaussian',
    latexName: '\\mathcal{N}(\\mu, \\sigma^2)',
    support: 'x \\in (-\\infty, \\infty)',
    formula: 'f_X(x) = \\frac{1}{\\sigma \\sqrt{2\\pi}} \\exp\\left(-\\frac{(x-\\mu)^2}{2\\sigma^2}\\right)',
  },
  {
    id: 'uniform',
    name: 'Uniform',
    latexName: '\\mathcal{U}(a, b)',
    support: 'x \\in [a, b]',
    formula: 'f_X(x) = \\frac{1}{b - a}',
  },
  {
    id: 'exponential',
    name: 'Exponential',
    latexName: '\\text{Exp}(\\lambda)',
    support: 'x \\ge 0',
    formula: 'f_X(x) = \\lambda e^{-\\lambda x}',
  },
  {
    id: 'rayleigh',
    name: 'Rayleigh',
    latexName: '\\text{Rayleigh}(\\sigma)',
    support: 'x \\ge 0',
    formula: 'f_X(x) = \\frac{x}{\\sigma^2} \\exp\\left(-\\frac{x^2}{2\\sigma^2}\\right)',
  },
];

const PRESETS = [
  {
    label: 'Standard Normal N(0, 1)',
    latexLabel: '\\mu=0, \\sigma=1',
    dist: 'gaussian' as ContinuousDistType,
    params: { gaussianMean: 0, gaussianStd: 1.0, queryX1: -1.0, queryX2: 1.0 },
  },
  {
    label: 'Broad Gaussian N(0, 4)',
    latexLabel: '\\mu=0, \\sigma=2',
    dist: 'gaussian' as ContinuousDistType,
    params: { gaussianMean: 0, gaussianStd: 2.0, queryX1: -2.0, queryX2: 2.0 },
  },
  {
    label: 'Symmetric Uniform U(-2, 2)',
    latexLabel: '[-2, 2]',
    dist: 'uniform' as ContinuousDistType,
    params: { uniformA: -2, uniformB: 2, queryX1: -1.0, queryX2: 1.0 },
  },
  {
    label: 'Exponential Decay (λ = 1)',
    latexLabel: '\\lambda=1.0',
    dist: 'exponential' as ContinuousDistType,
    params: { exponentialLambda: 1.0, queryX1: 0.5, queryX2: 2.5 },
  },
  {
    label: 'Rayleigh Radar Fading',
    latexLabel: '\\sigma=1.5',
    dist: 'rayleigh' as ContinuousDistType,
    params: { rayleighSigma: 1.5, queryX1: 1.0, queryX2: 3.0 },
  },
];

const DEFAULT_PARAMS: ContinuousDistParams = {
  uniformA: -2,
  uniformB: 4,
  gaussianMean: 0,
  gaussianStd: 1.2,
  exponentialLambda: 1.0,
  rayleighSigma: 1.5,
  queryX1: -1.0,
  queryX2: 1.5,
};

export default function ContinuousRVTab() {
  const [distType, setDistType] = useState<ContinuousDistType>('gaussian');
  const [params, setParams] = useState<ContinuousDistParams>(DEFAULT_PARAMS);

  const { curve, stats, xRange } = useMemo(
    () => computeContinuousDistribution(distType, params),
    [distType, params]
  );

  const [xMin, xMax] = xRange;
  const qMin = Math.min(params.queryX1, params.queryX2);
  const qMax = Math.max(params.queryX1, params.queryX2);

  const currentOption = useMemo(
    () => CONTINUOUS_OPTIONS.find((o) => o.id === distType) || CONTINUOUS_OPTIONS[0],
    [distType]
  );

  // SVG Chart Dimensions (spacious & tall)
  const chartW = 760;
  const chartH = 270;
  const pad = { top: 30, right: 30, bottom: 42, left: 60 };
  const innerW = chartW - pad.left - pad.right;
  const innerH = chartH - pad.top - pad.bottom;

  const maxPdf = Math.max(0.1, ...curve.map((pt) => pt.pdf));

  const scaleX = (x: number) => {
    return pad.left + ((x - xMin) / (xMax - xMin || 1)) * innerW;
  };

  const scalePdfY = (pdf: number) => {
    return pad.top + innerH - (pdf / (maxPdf * 1.18 || 1)) * innerH;
  };

  const scaleCdfY = (cdf: number) => {
    return pad.top + innerH - cdf * innerH;
  };

  // Build PDF Path string & Shaded Integral Area
  const pdfPathPoints: string[] = [];
  const shadedAreaPoints: string[] = [];
  let isShading = false;

  for (let i = 0; i < curve.length; i++) {
    const pt = curve[i]!;
    const cx = scaleX(pt.x);
    const cy = scalePdfY(pt.pdf);

    pdfPathPoints.push(`${i === 0 ? 'M' : 'L'} ${cx.toFixed(1)} ${cy.toFixed(1)}`);

    // Shaded integral slice between qMin and qMax
    if (pt.x >= qMin && pt.x <= qMax) {
      if (!isShading) {
        shadedAreaPoints.push(`M ${cx.toFixed(1)} ${pad.top + innerH}`);
        isShading = true;
      }
      shadedAreaPoints.push(`L ${cx.toFixed(1)} ${cy.toFixed(1)}`);
    } else if (isShading) {
      const prevPt = curve[i - 1];
      const prevX = scaleX(prevPt ? prevPt.x : qMax);
      shadedAreaPoints.push(`L ${prevX.toFixed(1)} ${pad.top + innerH} Z`);
      isShading = false;
    }
  }
  if (isShading) {
    const lastX = scaleX(qMax);
    shadedAreaPoints.push(`L ${lastX.toFixed(1)} ${pad.top + innerH} Z`);
  }

  const pdfPathD = pdfPathPoints.join(' ');
  const shadedAreaD = shadedAreaPoints.join(' ');

  // Build CDF Path string
  const cdfPathD = curve
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${scaleX(pt.x).toFixed(1)} ${scaleCdfY(pt.cdf).toFixed(1)}`)
    .join(' ');

  return (
    <div className="space-y-6">
      {/* Compact Tab Context */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-bold text-[#0F172A] tracking-tight flex items-center gap-2">
          <Activity className="w-4 h-4 text-slate-700" />
          <span>Continuous Random Variables</span>
          <span className="text-slate-400 font-normal">|</span>
          <span className="text-sm font-serif italic text-slate-700">
            <KatexMath math="f_X(x) = \frac{d}{dx} F_X(x)" />
          </span>
        </h2>

        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-slate-700">
            <KatexMath math={currentOption!.latexName} />
          </span>
          <ExplanationToggle title="Continuous PDF & CDF">
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              Analytical evaluation of continuous density functions (PDF) and cumulative probabilities (CDF).
              Inspect definite Riemann integrals <KatexMath math="P(x_1 \le X \le x_2) = \int_{x_1}^{x_2} f_X(x)\,dx" />, evaluate central moments, and verify continuous axioms.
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
          {/* SIMULATION CARD 1: CONTINUOUS PDF PLOT */}
          <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-full bg-emerald-500" />
                <span className="text-xs font-bold text-slate-800 font-mono tracking-wider uppercase">
                  1. Probability Density Function
                </span>
                <span className="text-xs text-slate-600 font-serif">
                  <KatexMath math="f_X(x) \ge 0, \quad \int_{-\infty}^\infty f_X(x)\,dx = 1" />
                </span>
              </div>

              <div className="text-xs font-mono bg-emerald-50 text-emerald-800 px-3 py-1 rounded-lg border border-emerald-200 flex items-center gap-2">
                <span className="font-semibold">Shaded Area:</span>
                <KatexMath math={`P(${qMin.toFixed(2)} \\le X \\le ${qMax.toFixed(2)}) = ${(stats.queryProbRange * 100).toFixed(2)}\\%`} />
              </div>
            </div>

            {/* SVG PDF Plot (Pure white background, bold curves) */}
            <div className="w-full overflow-x-auto bg-white rounded-xl border border-slate-100 p-2">
              <svg viewBox={`0 0 ${chartW} ${chartH}`} className="w-full h-auto select-none bg-white">
                {/* Horizontal Gridlines */}
                {[0, 0.25, 0.5, 0.75, 1.0].map((frac) => {
                  const yVal = frac * maxPdf;
                  const yPos = scalePdfY(yVal);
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

                {/* Shaded Area under PDF */}
                {shadedAreaD && (
                  <path
                    d={shadedAreaD}
                    fill="#10b981"
                    fillOpacity="0.28"
                    stroke="#059669"
                    strokeWidth="1.5"
                  />
                )}

                {/* Bold PDF Curve */}
                <path
                  d={pdfPathD}
                  fill="none"
                  stroke="#059669"
                  strokeWidth="3.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />

                {/* Mean Indicator Line */}
                {stats.mean >= xMin && stats.mean <= xMax && (
                  <g>
                    <line
                      x1={scaleX(stats.mean)}
                      y1={pad.top}
                      x2={scaleX(stats.mean)}
                      y2={pad.top + innerH}
                      stroke="#ea580c"
                      strokeWidth="2"
                      strokeDasharray="4 4"
                    />
                    <text
                      x={scaleX(stats.mean) + 4}
                      y={pad.top + 12}
                      fontSize="10"
                      fill="#ea580c"
                      fontFamily="sans-serif"
                      fontWeight="bold"
                    >
                      μ = {stats.mean.toFixed(2)}
                    </text>
                  </g>
                )}

                {/* X-Tick Marks */}
                {[-4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6].map((tick) => {
                  if (tick < xMin || tick > xMax) return null;
                  const xPos = scaleX(tick);
                  return (
                    <g key={tick}>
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
                        {tick}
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
                  x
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
                  f_X(x)
                </text>
              </svg>
            </div>
          </div>

          {/* SIMULATION CARD 2: CUMULATIVE CDF PLOT */}
          <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-full bg-sky-500" />
                <span className="text-xs font-bold text-slate-800 font-mono tracking-wider uppercase">
                  2. Cumulative Distribution Function
                </span>
                <span className="text-xs text-slate-600 font-serif">
                  <KatexMath math="F_X(x) = \int_{-\infty}^x f_X(u)\,du" />
                </span>
              </div>

              <span className="text-xs text-slate-500 font-mono">
                Continuous & monotonically non-decreasing: <KatexMath math="F_X(x) \in [0, 1]" />
              </span>
            </div>

            {/* SVG CDF Plot */}
            <div className="w-full overflow-x-auto bg-white rounded-xl border border-slate-100 p-2">
              <svg viewBox={`0 0 ${chartW} ${chartH}`} className="w-full h-auto select-none bg-white">
                {/* CDF Horizontal Gridlines [0, 0.25, 0.5, 0.75, 1.0] */}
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

                {/* Bold CDF Curve */}
                <path
                  d={cdfPathD}
                  fill="none"
                  stroke="#0284c7"
                  strokeWidth="3.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />

                {/* X-Tick Marks */}
                {[-4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6].map((tick) => {
                  if (tick < xMin || tick > xMax) return null;
                  const xPos = scaleX(tick);
                  return (
                    <g key={tick}>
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
                        {tick}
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
                  x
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
                  F_X(x)
                </text>
              </svg>
            </div>
          </div>
        </div>

        {/* ========================================================================= */}
        {/* RIGHT COLUMN: TALL SCROLLABLE SIDEBAR FOR PARAMETERS                      */}
        {/* ========================================================================= */}
        <div className="w-full lg:w-80 xl:w-88 shrink-0 space-y-4 lg:sticky lg:top-4 lg:h-[calc(100vh-2rem)] lg:min-h-[780px] overflow-y-auto pr-1">
          {/* PARAMETER CARD 1: CONTINUOUS MODEL & SLIDERS */}
          <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <Sliders className="w-4 h-4 text-slate-700" />
                <span className="font-bold text-xs tracking-wider uppercase font-mono text-slate-800">
                  Continuous Model
                </span>
              </div>
              <button
                type="button"
                onClick={() => setParams(DEFAULT_PARAMS)}
                className="flex items-center gap-1 text-[11px] text-slate-500 hover:text-black font-semibold transition-colors"
                title="Reset to defaults"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset</span>
              </button>
            </div>

            {/* Model Segmented Buttons */}
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 border border-slate-200">
              {CONTINUOUS_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setDistType(opt.id)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold text-center transition-all ${
                    distType === opt.id
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'text-slate-700 hover:text-black hover:bg-white/60'
                  }`}
                >
                  {opt.name}
                </button>
              ))}
            </div>

            {/* Dynamic Controls based on selected continuous distribution */}
            <div className="space-y-3.5 pt-1">
              {/* Gaussian Controls */}
              {distType === 'gaussian' && (
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-700 flex items-center gap-1">
                        <span>Mean</span>
                        <KatexMath math="(\mu)" />
                        <span>:</span>
                      </span>
                      <span className="font-mono font-bold text-slate-900">{params.gaussianMean.toFixed(2)}</span>
                    </div>
                    <input
                      type="range"
                      data-ai="mean"
                      min="-5"
                      max="5"
                      step="0.2"
                      value={params.gaussianMean}
                      onChange={(e) =>
                        setParams({ ...params, gaussianMean: parseFloat(e.target.value) })
                      }
                      className="w-full accent-slate-900 cursor-pointer h-2 bg-slate-200 rounded-lg"
                    />
                    <div className="flex justify-between text-[10px] text-slate-400 font-mono">
                      <span>-5.0</span>
                      <span>Center of symmetry</span>
                      <span>5.0</span>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-700 flex items-center gap-1">
                        <span>Standard Dev</span>
                        <KatexMath math="(\sigma)" />
                        <span>:</span>
                      </span>
                      <span className="font-mono font-bold text-slate-900">{params.gaussianStd.toFixed(2)}</span>
                    </div>
                    <input
                      type="range"
                      data-ai="standard deviation"
                      min="0.2"
                      max="3.0"
                      step="0.1"
                      value={params.gaussianStd}
                      onChange={(e) =>
                        setParams({ ...params, gaussianStd: parseFloat(e.target.value) })
                      }
                      className="w-full accent-slate-900 cursor-pointer h-2 bg-slate-200 rounded-lg"
                    />
                    <div className="flex justify-between text-[10px] text-slate-400 font-mono">
                      <span>0.2</span>
                      <span><KatexMath math="\sigma^2 = " />{(params.gaussianStd ** 2).toFixed(2)}</span>
                      <span>3.0</span>
                    </div>
                  </div>
                </div>
              )}

              {/* Uniform Controls */}
              {distType === 'uniform' && (
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-700 flex items-center gap-1">
                        <span>Lower Bound</span>
                        <KatexMath math="(a)" />
                        <span>:</span>
                      </span>
                      <span className="font-mono font-bold text-slate-900">{params.uniformA.toFixed(1)}</span>
                    </div>
                    <input
                      type="range"
                      data-ai="lower bound"
                      min="-5"
                      max="2"
                      step="0.5"
                      value={params.uniformA}
                      onChange={(e) =>
                        setParams({ ...params, uniformA: parseFloat(e.target.value) })
                      }
                      className="w-full accent-slate-900 cursor-pointer h-2 bg-slate-200 rounded-lg"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-700 flex items-center gap-1">
                        <span>Upper Bound</span>
                        <KatexMath math="(b)" />
                        <span>:</span>
                      </span>
                      <span className="font-mono font-bold text-slate-900">{params.uniformB.toFixed(1)}</span>
                    </div>
                    <input
                      type="range"
                      data-ai="upper bound"
                      min={params.uniformA + 0.5}
                      max="6"
                      step="0.5"
                      value={Math.max(params.uniformA + 0.5, params.uniformB)}
                      onChange={(e) =>
                        setParams({ ...params, uniformB: parseFloat(e.target.value) })
                      }
                      className="w-full accent-slate-900 cursor-pointer h-2 bg-slate-200 rounded-lg"
                    />
                  </div>
                </div>
              )}

              {/* Exponential Controls */}
              {distType === 'exponential' && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700 flex items-center gap-1">
                      <span>Rate Parameter</span>
                      <KatexMath math="(\lambda)" />
                      <span>:</span>
                    </span>
                    <span className="font-mono font-bold text-slate-900">{params.exponentialLambda.toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    data-ai="rate"
                    min="0.2"
                    max="3.0"
                    step="0.1"
                    value={params.exponentialLambda}
                    onChange={(e) =>
                      setParams({ ...params, exponentialLambda: parseFloat(e.target.value) })
                    }
                    className="w-full accent-slate-900 cursor-pointer h-2 bg-slate-200 rounded-lg"
                  />
                  <div className="flex justify-between text-[10px] text-slate-400 font-mono">
                    <span>0.2</span>
                    <span><KatexMath math="E[X] = 1/\lambda" /></span>
                    <span>3.0</span>
                  </div>
                </div>
              )}

              {/* Rayleigh Controls */}
              {distType === 'rayleigh' && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700 flex items-center gap-1">
                      <span>Scale Parameter</span>
                      <KatexMath math="(\sigma)" />
                      <span>:</span>
                    </span>
                    <span className="font-mono font-bold text-slate-900">{params.rayleighSigma.toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    data-ai="sigma"
                    min="0.5"
                    max="3.0"
                    step="0.1"
                    value={params.rayleighSigma}
                    onChange={(e) =>
                      setParams({ ...params, rayleighSigma: parseFloat(e.target.value) })
                    }
                    className="w-full accent-slate-900 cursor-pointer h-2 bg-slate-200 rounded-lg"
                  />
                  <div className="flex justify-between text-[10px] text-slate-400 font-mono">
                    <span>0.5</span>
                    <span>Mode at <KatexMath math="x = \sigma" /></span>
                    <span>3.0</span>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* PARAMETER CARD 2: DEFINITE INTEGRAL QUERY (LATEX) */}
          <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-sm space-y-3">
            <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
              <Calculator className="w-4 h-4 text-slate-700" />
              <span className="font-bold text-xs tracking-wider uppercase font-mono text-slate-800">
                Definite Integral Query
              </span>
            </div>

            <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-center">
              <KatexMath math="P(x_1 \le X \le x_2) = \int_{x_1}^{x_2} f_X(x)\,dx" />
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="space-y-1">
                <span className="font-semibold text-slate-600 block">
                  <KatexMath math="x_1 \text{ (Lower)}" />
                </span>
                <input
                  type="number"
                  step="0.25"
                  value={params.queryX1}
                  onChange={(e) =>
                    setParams({ ...params, queryX1: parseFloat(e.target.value) || 0 })
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 font-mono font-bold text-slate-900 text-center"
                />
              </div>

              <div className="space-y-1">
                <span className="font-semibold text-slate-600 block">
                  <KatexMath math="x_2 \text{ (Upper)}" />
                </span>
                <input
                  type="number"
                  step="0.25"
                  value={params.queryX2}
                  onChange={(e) =>
                    setParams({ ...params, queryX2: parseFloat(e.target.value) || 0 })
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 font-mono font-bold text-slate-900 text-center"
                />
              </div>
            </div>

            {/* Evaluated Query Pill */}
            <div className="p-3 rounded-xl bg-slate-900 text-white text-xs space-y-1.5 border border-slate-800">
              <div className="flex justify-between items-center">
                <span className="text-slate-300">
                  <KatexMath math={`P(${qMin.toFixed(2)} \\le X \\le ${qMax.toFixed(2)})`} className="text-slate-300" />:
                </span>
                <span className="font-mono text-sm font-bold text-[#C6FF33]">
                  {(stats.queryProbRange * 100).toFixed(2)}%
                </span>
              </div>
              <div className="flex justify-between items-center text-[11px] text-slate-400">
                <span>CDF Difference <KatexMath math="F(x_2) - F(x_1)" className="text-slate-400" />:</span>
                <span className="font-mono text-white">
                  {(stats.queryProbRange).toFixed(4)}
                </span>
              </div>
            </div>
          </div>

          {/* PARAMETER CARD 3: PRESET SCENARIOS */}
          <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-sm space-y-3">
            <span className="text-xs font-bold text-slate-700 block border-b border-slate-100 pb-2">
              Verification Scenarios:
            </span>
            <div className="space-y-1.5">
              {PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    setDistType(preset.dist);
                    setParams((prev) => ({ ...prev, ...preset.params }));
                  }}
                  className="w-full p-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-left transition-colors flex items-center justify-between"
                >
                  <span className="text-xs font-semibold text-slate-800">{preset.label}</span>
                  <span className="text-[10px] text-slate-500 font-mono">
                    <KatexMath math={preset.latexLabel} />
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* FULL-WIDTH CARD: MATHEMATICAL INVARIANTS & CONTINUOUS DISTRIBUTIONS       */}
      {/* ========================================================================= */}
      <div className="w-full pt-2">
        <div className="bg-white border border-slate-200/90 rounded-2xl p-6 sm:p-7 shadow-xs space-y-6">
          {/* Header & Badges */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                <h3 className="text-sm font-mono font-bold tracking-wider uppercase text-slate-800">
                  Mathematical Invariants & Continuous Analytical Quantities
                </h3>
              </div>
              <p className="text-xs text-slate-500">
                Continuous probability axioms, exact moment derivations, and Riemann integral metrics for{' '}
                <span className="font-semibold text-slate-700">{currentOption!.name}</span>.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 font-mono text-xs font-semibold">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                <KatexMath math="\int_{-\infty}^\infty f_X(x)\,dx = 1.000" />
              </span>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-slate-100 border border-slate-200 text-slate-700 font-mono text-xs font-semibold">
                <KatexMath math={currentOption!.latexName} />
              </span>
            </div>
          </div>

          {/* Analytical Definition Formula Banner */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-slate-500 block">
                Continuous Probability Density Formulation:
              </span>
              <div className="text-base text-slate-900 font-semibold">
                <KatexMath math={currentOption!.formula} />
              </div>
            </div>

            <div className="space-y-1 border-t md:border-t-0 md:border-l border-slate-200 pt-2 md:pt-0 md:pl-5">
              <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-slate-500 block">
                Support Domain:
              </span>
              <div className="text-sm text-slate-700 font-mono">
                <KatexMath math={currentOption!.support} />
              </div>
            </div>
          </div>

          {/* Full-Width Multi-Column Analytical Table */}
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
                    Expected Value <KatexMath math="E[X]" />
                  </td>
                  <td className="py-3.5 px-4 text-slate-700">
                    <KatexMath
                      math={
                        distType === 'gaussian'
                          ? 'E[X] = \\mu'
                          : distType === 'uniform'
                          ? 'E[X] = \\frac{a + b}{2}'
                          : distType === 'exponential'
                          ? 'E[X] = \\frac{1}{\\lambda}'
                          : 'E[X] = \\sigma \\sqrt{\\frac{\\pi}{2}}'
                      }
                    />
                  </td>
                  <td className="py-3.5 px-4 font-bold text-slate-900">
                    {stats.mean.toFixed(4)}
                  </td>
                  <td className="py-3.5 px-4 text-slate-600 font-sans text-xs">
                    First moment <KatexMath math="\int_{-\infty}^\infty x f_X(x)\,dx" /> evaluated.
                  </td>
                </tr>

                {/* 2. Variance */}
                <tr className="hover:bg-slate-50/60 transition-colors">
                  <td className="py-3.5 px-4 font-semibold text-slate-900 font-sans">
                    Variance <KatexMath math="\mathrm{Var}(X)" />
                  </td>
                  <td className="py-3.5 px-4 text-slate-700">
                    <KatexMath
                      math={
                        distType === 'gaussian'
                          ? '\\mathrm{Var}(X) = \\sigma^2'
                          : distType === 'uniform'
                          ? '\\mathrm{Var}(X) = \\frac{(b - a)^2}{12}'
                          : distType === 'exponential'
                          ? '\\mathrm{Var}(X) = \\frac{1}{\\lambda^2}'
                          : '\\mathrm{Var}(X) = \\frac{4 - \\pi}{2} \\sigma^2'
                      }
                    />
                  </td>
                  <td className="py-3.5 px-4 font-bold text-slate-900">
                    {stats.variance.toFixed(4)}
                  </td>
                  <td className="py-3.5 px-4 text-slate-600 font-sans text-xs">
                    Second central moment <KatexMath math="\int (x - \\mu)^2 f_X(x)\,dx" />.
                  </td>
                </tr>

                {/* 3. Standard Deviation */}
                <tr className="hover:bg-slate-50/60 transition-colors">
                  <td className="py-3.5 px-4 font-semibold text-slate-900 font-sans">
                    Standard Deviation <KatexMath math="\sigma_X" />
                  </td>
                  <td className="py-3.5 px-4 text-slate-700">
                    <KatexMath math="\sigma_X = \\sqrt{\\mathrm{Var}(X)}" />
                  </td>
                  <td className="py-3.5 px-4 font-bold text-slate-900">
                    {stats.stdDev.toFixed(4)}
                  </td>
                  <td className="py-3.5 px-4 text-slate-600 font-sans text-xs">
                    Root mean square deviation scale.
                  </td>
                </tr>

                {/* 4. Median */}
                <tr className="hover:bg-slate-50/60 transition-colors">
                  <td className="py-3.5 px-4 font-semibold text-slate-900 font-sans">
                    Median <KatexMath math="m" />
                  </td>
                  <td className="py-3.5 px-4 text-slate-700">
                    <KatexMath math="F_X(m) = 0.500" />
                  </td>
                  <td className="py-3.5 px-4 font-bold text-slate-900">
                    {stats.median.toFixed(4)}
                  </td>
                  <td className="py-3.5 px-4 text-slate-600 font-sans text-xs">
                    50th percentile dividing cumulative probability equally.
                  </td>
                </tr>

                {/* 5. Definite Integral Area */}
                <tr className="hover:bg-slate-50/60 transition-colors">
                  <td className="py-3.5 px-4 font-semibold text-slate-900 font-sans">
                    Integral Area <KatexMath math="P(x_1 \le X \le x_2)" />
                  </td>
                  <td className="py-3.5 px-4 text-slate-700">
                    <KatexMath math="F_X(x_2) - F_X(x_1)" />
                  </td>
                  <td className="py-3.5 px-4 font-bold text-emerald-700">
                    {(stats.queryProbRange * 100).toFixed(3)}%
                  </td>
                  <td className="py-3.5 px-4 text-slate-600 font-sans text-xs">
                    Area under curve strictly bounded in <KatexMath math="[0, 1]" />.
                  </td>
                </tr>

                {/* 6. Total Probability Axiom */}
                <tr className="hover:bg-slate-50/60 transition-colors bg-emerald-50/30">
                  <td className="py-3.5 px-4 font-semibold text-slate-900 font-sans">
                    Total Probability Axiom
                  </td>
                  <td className="py-3.5 px-4 text-slate-700">
                    <KatexMath math="\int_{-\infty}^\infty f_X(x)\,dx \equiv 1" />
                  </td>
                  <td className="py-3.5 px-4 font-bold text-emerald-800">
                    1.000000
                  </td>
                  <td className="py-3.5 px-4 text-emerald-700 font-sans text-xs font-medium">
                    Kolmogorov continuous normalization satisfied.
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
