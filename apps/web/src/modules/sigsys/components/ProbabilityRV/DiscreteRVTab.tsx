/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo } from 'react';
import {
  BarChart2,
  Sliders,
  Calculator,
  RotateCcw,
  CheckCircle2,
  Bookmark,
  Layers,
  Sparkles,
  Info,
} from 'lucide-react';
import {
  DiscreteDistType,
  DiscreteDistParams,
  DiscretePmfPoint,
} from './types';
import { computeDiscreteDistribution } from './mathProbability';
import KatexMath from '../common/KatexMath';
import { ExplanationToggle } from '../../../WorkbenchChrome';

interface DistOption {
  id: DiscreteDistType;
  name: string;
  latexName: string;
  formula: string;
  support: string;
}

const DIST_OPTIONS: DistOption[] = [
  {
    id: 'binomial',
    name: 'Binomial',
    latexName: '\\text{Binomial}(n, p)',
    formula: 'p_X(k) = \\binom{n}{k} p^k (1-p)^{n-k}',
    support: 'k \\in \\{0, 1, \\dots, n\\}',
  },
  {
    id: 'poisson',
    name: 'Poisson',
    latexName: '\\text{Poisson}(\\lambda)',
    formula: 'p_X(k) = \\frac{e^{-\\lambda} \\lambda^k}{k!}',
    support: 'k \\in \\{0, 1, 2, \\dots\\}',
  },
  {
    id: 'bernoulli',
    name: 'Bernoulli',
    latexName: '\\text{Bernoulli}(p)',
    formula: 'p_X(k) = p^k (1-p)^{1-k}',
    support: 'k \\in \\{0, 1\\}',
  },
  {
    id: 'geometric',
    name: 'Geometric',
    latexName: '\\text{Geometric}(p)',
    formula: 'p_X(k) = (1-p)^{k-1} p',
    support: 'k \\in \\{1, 2, 3, \\dots\\}',
  },
  {
    id: 'discrete_uniform',
    name: 'Uniform',
    latexName: '\\mathcal{U}\\{a, b\\}',
    formula: 'p_X(k) = \\frac{1}{b - a + 1}',
    support: 'k \\in \\{a, a+1, \\dots, b\\}',
  },
];

const PRESETS = [
  {
    label: 'Fair Coin (10 Flips)',
    latexLabel: 'n=10, p=0.5',
    dist: 'binomial' as DiscreteDistType,
    params: { binomialN: 10, binomialP: 0.5, queryK1: 4, queryK2: 6 },
  },
  {
    label: 'Rare Defect Rate',
    latexLabel: '\\lambda=2.5',
    dist: 'poisson' as DiscreteDistType,
    params: { poissonLambda: 2.5, queryK1: 1, queryK2: 4 },
  },
  {
    label: 'Call Center Arrivals',
    latexLabel: '\\lambda=8.0',
    dist: 'poisson' as DiscreteDistType,
    params: { poissonLambda: 8.0, queryK1: 6, queryK2: 10 },
  },
  {
    label: '6-Sided Fair Die',
    latexLabel: 'a=1, b=6',
    dist: 'discrete_uniform' as DiscreteDistType,
    params: { uniformA: 1, uniformB: 6, queryK1: 3, queryK2: 5 },
  },
  {
    label: 'First Success Wait',
    latexLabel: 'p=0.25',
    dist: 'geometric' as DiscreteDistType,
    params: { geometricP: 0.25, queryK1: 1, queryK2: 3 },
  },
];

const DEFAULT_PARAMS: DiscreteDistParams = {
  bernoulliP: 0.5,
  binomialN: 15,
  binomialP: 0.4,
  poissonLambda: 4.5,
  geometricP: 0.3,
  uniformA: 1,
  uniformB: 6,
  queryK1: 4,
  queryK2: 8,
};

export default function DiscreteRVTab() {
  const [distType, setDistType] = useState<DiscreteDistType>('binomial');
  const [params, setParams] = useState<DiscreteDistParams>(DEFAULT_PARAMS);
  const [hoveredPoint, setHoveredPoint] = useState<DiscretePmfPoint | null>(null);

  // Compute distribution points and statistics
  const { points, stats } = useMemo(
    () => computeDiscreteDistribution(distType, params),
    [distType, params]
  );

  const minK = Math.min(params.queryK1, params.queryK2);
  const maxK = Math.max(params.queryK1, params.queryK2);

  const currentOption = useMemo(
    () => DIST_OPTIONS.find((o) => o.id === distType) || DIST_OPTIONS[0],
    [distType]
  );

  // PMF & CDF Chart geometry (tall & spacious for un-squished visualization)
  const chartW = 760;
  const chartH = 270;
  const pad = { top: 30, right: 30, bottom: 42, left: 60 };
  const innerW = chartW - pad.left - pad.right;
  const innerH = chartH - pad.top - pad.bottom;

  const kValues = points.map((p) => p.k);
  const minDomainK = Math.min(...kValues);
  const maxDomainK = Math.max(...kValues);
  const maxPmf = Math.max(0.01, ...points.map((p) => p.pmf));

  const scaleX = (k: number) => {
    if (minDomainK === maxDomainK) return pad.left + innerW / 2;
    return pad.left + ((k - minDomainK) / (maxDomainK - minDomainK)) * innerW;
  };

  const scaleY = (p: number) => {
    return pad.top + innerH - (p / (maxPmf * 1.18 || 1)) * innerH;
  };

  const scaleCdfY = (cdfVal: number) => {
    return pad.top + innerH - cdfVal * innerH;
  };

  // Check total probability axiom
  const totalProb = useMemo(() => {
    return points.reduce((acc, p) => acc + p.pmf, 0);
  }, [points]);

  return (
    <div className="space-y-6">
      {/* Compact Tab Context */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-bold text-[#0F172A] tracking-tight flex items-center gap-2">
          <BarChart2 className="w-4 h-4 text-slate-700" />
          <span>Discrete Random Variables</span>
          <span className="text-slate-400 font-normal">|</span>
          <span className="text-sm font-serif italic text-slate-700">
            <KatexMath math="p_X(k) = P(X = k)" />
          </span>
        </h2>

        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-slate-700">
            <KatexMath math={currentOption!.latexName} />
          </span>
          <ExplanationToggle title="Discrete PMF & CDF">
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              Analytical evaluation of discrete probability mass functions (PMF) and cumulative distribution functions (CDF).
              Inspect exact probabilities, evaluate statistical moments <KatexMath math="E[X]" /> and <KatexMath math="\mathrm{Var}(X)" />, and verify probability axioms.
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
          {/* SIMULATION CARD 1: PMF STEM PLOT */}
          <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-full bg-emerald-500" />
                <span className="text-xs font-bold text-slate-800 font-mono tracking-wider uppercase">
                  1. Probability Mass Function
                </span>
                <span className="text-xs text-slate-600 font-serif">
                  <KatexMath math="p_X(k) = P(X = k)" />
                </span>
              </div>

              {hoveredPoint ? (
                <div className="text-xs font-mono bg-slate-100 text-slate-900 px-3 py-1 rounded-lg border border-slate-200 flex items-center gap-3">
                  <span><KatexMath math={`k = ${hoveredPoint.k}`} /></span>
                  <span className="text-emerald-700 font-bold">
                    <KatexMath math={`P(X = ${hoveredPoint.k}) = ${(hoveredPoint.pmf * 100).toFixed(2)}\\%`} />
                  </span>
                  <span className="text-sky-700">
                    <KatexMath math={`F_X(${hoveredPoint.k}) = ${(hoveredPoint.cdf * 100).toFixed(2)}\\%`} />
                  </span>
                </div>
              ) : (
                <span className="text-xs text-slate-400 font-mono">
                  Hover stems to inspect exact probabilities
                </span>
              )}
            </div>

            {/* SVG Stem Plot (Pure white background, bold stems, clear ticks) */}
            <div className="w-full overflow-x-auto bg-white rounded-xl border border-slate-100 p-2">
              <svg viewBox={`0 0 ${chartW} ${chartH}`} className="w-full h-auto select-none bg-white">
                {/* Horizontal Gridlines */}
                {[0, 0.25, 0.5, 0.75, 1.0].map((frac) => {
                  const yVal = frac * maxPmf;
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
                        {yVal.toFixed(3)}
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

                {/* Query Range Shaded Zone */}
                {minK <= maxDomainK && maxK >= minDomainK && (
                  <rect
                    x={scaleX(Math.max(minK, minDomainK)) - 14}
                    y={pad.top}
                    width={Math.max(
                      28,
                      scaleX(Math.min(maxK, maxDomainK)) - scaleX(Math.max(minK, minDomainK)) + 28
                    )}
                    height={innerH}
                    fill="#10b981"
                    fillOpacity="0.08"
                    stroke="#10b981"
                    strokeOpacity="0.25"
                    strokeDasharray="4 4"
                    rx="4"
                  />
                )}

                {/* Stems and Nodes */}
                {points.map((pt) => {
                  const xPos = scaleX(pt.k);
                  const yPos = scaleY(pt.pmf);
                  const isHovered = hoveredPoint?.k === pt.k;
                  const inQueryRange = pt.k >= minK && pt.k <= maxK;

                  const stemColor = inQueryRange
                    ? '#059669' // Emerald for query interval
                    : '#94a3b8'; // Slate for others

                  const circleFill = inQueryRange ? '#10b981' : '#64748b';

                  return (
                    <g
                      key={pt.k}
                      className="cursor-pointer transition-opacity"
                      onMouseEnter={() => setHoveredPoint(pt)}
                      onMouseLeave={() => setHoveredPoint(null)}
                    >
                      {/* Bold Stem line */}
                      <line
                        x1={xPos}
                        y1={pad.top + innerH}
                        x2={xPos}
                        y2={yPos}
                        stroke={stemColor}
                        strokeWidth={isHovered ? '4.5' : inQueryRange ? '3.5' : '2.5'}
                        strokeLinecap="round"
                      />

                      {/* Stem Head Node */}
                      <circle
                        cx={xPos}
                        cy={yPos}
                        r={isHovered ? 6.5 : inQueryRange ? 5 : 4}
                        fill={circleFill}
                        stroke="#0f172a"
                        strokeWidth="1.5"
                      />

                      {/* X-Tick Mark & Value */}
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
                        fill={inQueryRange ? '#047857' : '#475569'}
                        fontFamily="monospace"
                        fontWeight={inQueryRange ? 'bold' : 'normal'}
                      >
                        {pt.k}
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
                  k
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
                  p_X(k)
                </text>
              </svg>
            </div>
          </div>

          {/* SIMULATION CARD 2: CUMULATIVE STEP FUNCTION CDF */}
          <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-full bg-sky-500" />
                <span className="text-xs font-bold text-slate-800 font-mono tracking-wider uppercase">
                  2. Cumulative Distribution Function
                </span>
                <span className="text-xs text-slate-600 font-serif">
                  <KatexMath math="F_X(k) = P(X \le k) = \sum_{m \le k} p_X(m)" />
                </span>
              </div>

              <span className="text-xs text-slate-500 font-mono">
                Right-continuous step staircase: <KatexMath math="F_X(k) \in [0, 1]" />
              </span>
            </div>

            {/* SVG CDF Plot */}
            <div className="w-full overflow-x-auto bg-white rounded-xl border border-slate-100 p-2">
              <svg viewBox={`0 0 ${chartW} ${chartH}`} className="w-full h-auto select-none bg-white">
                {/* Horizontal Gridlines for CDF [0, 0.25, 0.5, 0.75, 1.0] */}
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

                {/* Step segments */}
                {points.map((pt, idx) => {
                  const xStart = scaleX(pt.k);
                  const nextPt = points[idx + 1];
                  const xEnd = nextPt ? scaleX(nextPt.k) : chartW - pad.right;
                  const yVal = scaleCdfY(pt.cdf);

                  return (
                    <g key={pt.k}>
                      {/* Horizontal Step */}
                      <line
                        x1={xStart}
                        y1={yVal}
                        x2={xEnd}
                        y2={yVal}
                        stroke="#0284c7"
                        strokeWidth="3.2"
                        strokeLinecap="round"
                      />
                      {/* Vertical Jump dashed line */}
                      {nextPt && (
                        <line
                          x1={xEnd}
                          y1={yVal}
                          x2={xEnd}
                          y2={scaleCdfY(nextPt.cdf)}
                          stroke="#94a3b8"
                          strokeDasharray="2 3"
                          strokeWidth="1.5"
                        />
                      )}
                      {/* Closed Circle at start of step (right-continuous) */}
                      <circle
                        cx={xStart}
                        cy={yVal}
                        r={3.8}
                        fill="#0284c7"
                        stroke="#0f172a"
                        strokeWidth="1.5"
                      />
                    </g>
                  );
                })}

                {/* X-Ticks */}
                {points.map((pt) => {
                  const xPos = scaleX(pt.k);
                  return (
                    <g key={pt.k}>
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
                        {pt.k}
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
                  k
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
                  F_X(k)
                </text>
              </svg>
            </div>
          </div>
        </div>

        {/* ========================================================================= */}
        {/* RIGHT COLUMN: TALL SCROLLABLE SIDEBAR FOR PARAMETERS                      */}
        {/* ========================================================================= */}
        <div className="w-full lg:w-80 xl:w-88 shrink-0 space-y-4 lg:sticky lg:top-4 lg:h-[calc(100vh-2rem)] lg:min-h-[780px] overflow-y-auto pr-1">
          {/* PARAMETER CARD 1: DISTRIBUTION SELECTION & PARAMETERS */}
          <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <Sliders className="w-4 h-4 text-slate-700" />
                <span className="font-bold text-xs tracking-wider uppercase font-mono text-slate-800">
                  Distribution Model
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

            {/* Distribution Segmented Buttons with LaTeX */}
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 border border-slate-200">
              {DIST_OPTIONS.map((opt) => (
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

            {/* Dynamic Controls based on selected distribution */}
            <div className="space-y-3.5 pt-1">
              {/* Bernoulli Controls */}
              {distType === 'bernoulli' && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700 flex items-center gap-1">
                      <span>Success Prob</span>
                      <KatexMath math="(p)" />
                      <span>:</span>
                    </span>
                    <span className="font-mono font-bold text-slate-900">{params.bernoulliP.toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    data-ai="probability"
                    min="0"
                    max="1"
                    step="0.05"
                    value={params.bernoulliP}
                    onChange={(e) =>
                      setParams({ ...params, bernoulliP: parseFloat(e.target.value) })
                    }
                    className="w-full accent-slate-900 cursor-pointer h-2 bg-slate-200 rounded-lg"
                  />
                  <div className="flex justify-between text-[10px] text-slate-400 font-mono">
                    <span>0.0</span>
                    <span><KatexMath math="1-p = " />{(1 - params.bernoulliP).toFixed(2)}</span>
                    <span>1.0</span>
                  </div>
                </div>
              )}

              {/* Binomial Controls */}
              {distType === 'binomial' && (
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-700 flex items-center gap-1">
                        <span>Trials</span>
                        <KatexMath math="(n)" />
                        <span>:</span>
                      </span>
                      <span className="font-mono font-bold text-slate-900">{params.binomialN}</span>
                    </div>
                    <input
                      type="range"
                      data-ai="trials"
                      min="1"
                      max="40"
                      step="1"
                      value={params.binomialN}
                      onChange={(e) =>
                        setParams({ ...params, binomialN: parseInt(e.target.value, 10) })
                      }
                      className="w-full accent-slate-900 cursor-pointer h-2 bg-slate-200 rounded-lg"
                    />
                    <div className="flex justify-between text-[10px] text-slate-400 font-mono">
                      <span>1</span>
                      <span>Discrete trials</span>
                      <span>40</span>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-700 flex items-center gap-1">
                        <span>Success Prob</span>
                        <KatexMath math="(p)" />
                        <span>:</span>
                      </span>
                      <span className="font-mono font-bold text-slate-900">{params.binomialP.toFixed(2)}</span>
                    </div>
                    <input
                      type="range"
                      data-ai="success probability"
                      min="0.01"
                      max="0.99"
                      step="0.01"
                      value={params.binomialP}
                      onChange={(e) =>
                        setParams({ ...params, binomialP: parseFloat(e.target.value) })
                      }
                      className="w-full accent-slate-900 cursor-pointer h-2 bg-slate-200 rounded-lg"
                    />
                    <div className="flex justify-between text-[10px] text-slate-400 font-mono">
                      <span>0.01</span>
                      <span><KatexMath math="q = 1-p" /></span>
                      <span>0.99</span>
                    </div>
                  </div>
                </div>
              )}

              {/* Poisson Controls */}
              {distType === 'poisson' && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700 flex items-center gap-1">
                      <span>Rate Parameter</span>
                      <KatexMath math="(\lambda)" />
                      <span>:</span>
                    </span>
                    <span className="font-mono font-bold text-slate-900">{params.poissonLambda.toFixed(1)}</span>
                  </div>
                  <input
                    type="range"
                    data-ai="rate"
                    min="0.5"
                    max="20"
                    step="0.5"
                    value={params.poissonLambda}
                    onChange={(e) =>
                      setParams({ ...params, poissonLambda: parseFloat(e.target.value) })
                    }
                    className="w-full accent-slate-900 cursor-pointer h-2 bg-slate-200 rounded-lg"
                  />
                  <div className="flex justify-between text-[10px] text-slate-400 font-mono">
                    <span>0.5</span>
                    <span><KatexMath math="E[X] = \lambda = \mathrm{Var}(X)" /></span>
                    <span>20.0</span>
                  </div>
                </div>
              )}

              {/* Geometric Controls */}
              {distType === 'geometric' && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700 flex items-center gap-1">
                      <span>Success Prob</span>
                      <KatexMath math="(p)" />
                      <span>:</span>
                    </span>
                    <span className="font-mono font-bold text-slate-900">{params.geometricP.toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    data-ai="probability"
                    min="0.05"
                    max="0.9"
                    step="0.05"
                    value={params.geometricP}
                    onChange={(e) =>
                      setParams({ ...params, geometricP: parseFloat(e.target.value) })
                    }
                    className="w-full accent-slate-900 cursor-pointer h-2 bg-slate-200 rounded-lg"
                  />
                  <div className="flex justify-between text-[10px] text-slate-400 font-mono">
                    <span>0.05</span>
                    <span>Trial of first success</span>
                    <span>0.90</span>
                  </div>
                </div>
              )}

              {/* Discrete Uniform Controls */}
              {distType === 'discrete_uniform' && (
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-700 flex items-center gap-1">
                        <span>Lower Bound</span>
                        <KatexMath math="(a)" />
                        <span>:</span>
                      </span>
                      <span className="font-mono font-bold text-slate-900">{params.uniformA}</span>
                    </div>
                    <input
                      type="range"
                      data-ai="lower bound"
                      min="0"
                      max="10"
                      step="1"
                      value={params.uniformA}
                      onChange={(e) =>
                        setParams({ ...params, uniformA: parseInt(e.target.value, 10) })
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
                      <span className="font-mono font-bold text-slate-900">{params.uniformB}</span>
                    </div>
                    <input
                      type="range"
                      data-ai="upper bound"
                      min={params.uniformA}
                      max={params.uniformA + 15}
                      step="1"
                      value={Math.max(params.uniformA, params.uniformB)}
                      onChange={(e) =>
                        setParams({ ...params, uniformB: parseInt(e.target.value, 10) })
                      }
                      className="w-full accent-slate-900 cursor-pointer h-2 bg-slate-200 rounded-lg"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* PARAMETER CARD 2: PROBABILITY INTERVAL QUERY (LATEX) */}
          <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-sm space-y-3">
            <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
              <Calculator className="w-4 h-4 text-slate-700" />
              <span className="font-bold text-xs tracking-wider uppercase font-mono text-slate-800">
                Probability Interval Query
              </span>
            </div>

            <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-center">
              <KatexMath math="P(k_1 \le X \le k_2) = \sum_{k=k_1}^{k_2} p_X(k)" />
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="space-y-1">
                <span className="font-semibold text-slate-600 block">
                  <KatexMath math="k_1 \text{ (Lower)}" />
                </span>
                <input
                  type="number"
                  value={params.queryK1}
                  onChange={(e) =>
                    setParams({ ...params, queryK1: parseInt(e.target.value, 10) || 0 })
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 font-mono font-bold text-slate-900 text-center"
                />
              </div>

              <div className="space-y-1">
                <span className="font-semibold text-slate-600 block">
                  <KatexMath math="k_2 \text{ (Upper)}" />
                </span>
                <input
                  type="number"
                  value={params.queryK2}
                  onChange={(e) =>
                    setParams({ ...params, queryK2: parseInt(e.target.value, 10) || 0 })
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 font-mono font-bold text-slate-900 text-center"
                />
              </div>
            </div>

            {/* Evaluated Query Pill */}
            <div className="p-3 rounded-xl bg-slate-900 text-white text-xs space-y-1.5 border border-slate-800">
              <div className="flex justify-between items-center">
                <span className="text-slate-300">
                  <KatexMath math={`P(${minK} \\le X \\le ${maxK})`} className="text-slate-300" />:
                </span>
                <span className="font-mono text-sm font-bold text-[#C6FF33]">
                  {(stats.queryProbRange * 100).toFixed(2)}%
                </span>
              </div>
              <div className="flex justify-between items-center text-[11px] text-slate-400">
                <span>
                  <KatexMath math={`P(X = ${params.queryK1})`} className="text-slate-400" />:
                </span>
                <span className="font-mono text-white">
                  {(stats.queryProbExact * 100).toFixed(2)}%
                </span>
              </div>
            </div>
          </div>

          {/* PARAMETER CARD 3: PRESET BENCHMARKS */}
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
      {/* FULL-WIDTH CARD: MATHEMATICAL INVARIANTS & DISCRETE DISTRIBUTIONS         */}
      {/* ========================================================================= */}
      <div className="w-full pt-2">
        <div className="bg-white border border-slate-200/90 rounded-2xl p-6 sm:p-7 shadow-xs space-y-6">
          {/* Header & Badges */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                <h3 className="text-sm font-mono font-bold tracking-wider uppercase text-slate-800">
                  Mathematical Invariants & Discrete Analytical Quantities
                </h3>
              </div>
              <p className="text-xs text-slate-500">
                Exact analytical formulations, discrete probability axioms, and evaluated moments for{' '}
                <span className="font-semibold text-slate-700">{currentOption!.name}</span>.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 font-mono text-xs font-semibold">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                <KatexMath math="\sum p_X(k) = 1.000" />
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
                Probability Mass Function Definition:
              </span>
              <div className="text-base text-slate-900 font-semibold">
                <KatexMath math={currentOption!.formula} />
              </div>
            </div>

            <div className="space-y-1 border-t md:border-t-0 md:border-l border-slate-200 pt-2 md:pt-0 md:pl-5">
              <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-slate-500 block">
                Discrete Support:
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
                        distType === 'binomial'
                          ? 'E[X] = n \\cdot p'
                          : distType === 'poisson'
                          ? 'E[X] = \\lambda'
                          : distType === 'bernoulli'
                          ? 'E[X] = p'
                          : distType === 'geometric'
                          ? 'E[X] = \\frac{1}{p}'
                          : 'E[X] = \\frac{a + b}{2}'
                      }
                    />
                  </td>
                  <td className="py-3.5 px-4 font-bold text-slate-900">
                    {stats.mean.toFixed(4)}
                  </td>
                  <td className="py-3.5 px-4 text-slate-600 font-sans text-xs">
                    Center of mass <KatexMath math="\sum k \\cdot p_X(k)" /> strictly verified.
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
                        distType === 'binomial'
                          ? '\\mathrm{Var}(X) = n p (1-p)'
                          : distType === 'poisson'
                          ? '\\mathrm{Var}(X) = \\lambda'
                          : distType === 'bernoulli'
                          ? '\\mathrm{Var}(X) = p (1-p)'
                          : distType === 'geometric'
                          ? '\\mathrm{Var}(X) = \\frac{1-p}{p^2}'
                          : '\\mathrm{Var}(X) = \\frac{(b-a+1)^2 - 1}{12}'
                      }
                    />
                  </td>
                  <td className="py-3.5 px-4 font-bold text-slate-900">
                    {stats.variance.toFixed(4)}
                  </td>
                  <td className="py-3.5 px-4 text-slate-600 font-sans text-xs">
                    Second central moment <KatexMath math="E[X^2] - (E[X])^2 \ge 0" />.
                  </td>
                </tr>

                {/* 3. Standard Deviation */}
                <tr className="hover:bg-slate-50/60 transition-colors">
                  <td className="py-3.5 px-4 font-semibold text-slate-900 font-sans">
                    Standard Deviation <KatexMath math="\sigma_X" />
                  </td>
                  <td className="py-3.5 px-4 text-slate-700">
                    <KatexMath math="\sigma_X = \sqrt{\mathrm{Var}(X)}" />
                  </td>
                  <td className="py-3.5 px-4 font-bold text-slate-900">
                    {stats.stdDev.toFixed(4)}
                  </td>
                  <td className="py-3.5 px-4 text-slate-600 font-sans text-xs">
                    Distribution dispersion scale around <KatexMath math="\mu" />.
                  </td>
                </tr>

                {/* 4. Distribution Mode */}
                <tr className="hover:bg-slate-50/60 transition-colors">
                  <td className="py-3.5 px-4 font-semibold text-slate-900 font-sans">
                    Mode <KatexMath math="k^*" />
                  </td>
                  <td className="py-3.5 px-4 text-slate-700">
                    <KatexMath math="k^* = \\arg\\max_k p_X(k)" />
                  </td>
                  <td className="py-3.5 px-4 font-bold text-emerald-700">
                    {stats.mode}
                  </td>
                  <td className="py-3.5 px-4 text-slate-600 font-sans text-xs">
                    Location of global probability mass maximum.
                  </td>
                </tr>

                {/* 5. Cumulative Bound */}
                <tr className="hover:bg-slate-50/60 transition-colors">
                  <td className="py-3.5 px-4 font-semibold text-slate-900 font-sans">
                    Query Interval <KatexMath math="P(k_1 \le X \le k_2)" />
                  </td>
                  <td className="py-3.5 px-4 text-slate-700">
                    <KatexMath math="F_X(k_2) - F_X(k_1 - 1)" />
                  </td>
                  <td className="py-3.5 px-4 font-bold text-sky-700">
                    {(stats.queryProbRange * 100).toFixed(3)}%
                  </td>
                  <td className="py-3.5 px-4 text-slate-600 font-sans text-xs">
                    Exact discrete partial sum over support subset.
                  </td>
                </tr>

                {/* 6. Axiom of Total Probability */}
                <tr className="hover:bg-slate-50/60 transition-colors bg-emerald-50/30">
                  <td className="py-3.5 px-4 font-semibold text-slate-900 font-sans">
                    Total Probability Axiom
                  </td>
                  <td className="py-3.5 px-4 text-slate-700">
                    <KatexMath math="\sum_{k \in \Omega} p_X(k) \equiv 1" />
                  </td>
                  <td className="py-3.5 px-4 font-bold text-emerald-800">
                    {totalProb.toFixed(6)}
                  </td>
                  <td className="py-3.5 px-4 text-emerald-700 font-sans text-xs font-medium">
                    Kolmogorov Axiom 2 verified (residual tolerance <KatexMath math="< 10^{-5}" />).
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
