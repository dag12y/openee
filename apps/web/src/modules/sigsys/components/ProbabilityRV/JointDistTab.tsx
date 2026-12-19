/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo } from 'react';
import {
  Layers,
  Sliders,
  Sparkles,
  RotateCcw,
  CheckCircle2,
  Bookmark,
  Activity,
} from 'lucide-react';
import { BivariateGaussianParams } from './types';
import {
  computeBivariateStats,
  standardNormalPdf,
} from './mathProbability';
import ThreeBivariateGaussian from './ThreeBivariateGaussian';
import KatexMath from '../common/KatexMath';
import { ExplanationToggle } from '../../../WorkbenchChrome';

interface Props {
  isRunning?: boolean;
  simSpeed?: string;
  resetCount?: number;
}

const PRESETS = [
  {
    label: 'Standard Independent (ρ = 0)',
    latexLabel: '\\rho = 0, \\sigma_X=\\sigma_Y=1',
    params: { meanX: 0, meanY: 0, stdX: 1.0, stdY: 1.0, rho: 0.0, sliceX: 0.0 },
  },
  {
    label: 'Strong Positive Correlation',
    latexLabel: '\\rho = 0.85',
    params: { meanX: 0, meanY: 0, stdX: 1.2, stdY: 1.4, rho: 0.85, sliceX: 1.0 },
  },
  {
    label: 'Negative Correlation Tilt',
    latexLabel: '\\rho = -0.75',
    params: { meanX: 0, meanY: 0, stdX: 1.5, stdY: 1.0, rho: -0.75, sliceX: -1.0 },
  },
  {
    label: 'Anisotropic Ellipse',
    latexLabel: '\\sigma_X=2.0, \\sigma_Y=0.8',
    params: { meanX: 0, meanY: 0, stdX: 2.0, stdY: 0.8, rho: 0.5, sliceX: 1.5 },
  },
];

const DEFAULT_PARAMS: BivariateGaussianParams = {
  meanX: 0,
  meanY: 0,
  stdX: 1.2,
  stdY: 1.5,
  rho: 0.65,
  sliceX: 1.0,
};

export default function JointDistTab({
  isRunning = true,
  simSpeed = '1x',
  resetCount = 0,
}: Props) {
  const [params, setParams] = useState<BivariateGaussianParams>(DEFAULT_PARAMS);

  const speedMult = useMemo(() => {
    return parseFloat(simSpeed.replace('x', '')) || 1.0;
  }, [simSpeed]);

  const stats = useMemo(() => computeBivariateStats(params), [params]);

  // 2D Contour SVG Geometry
  const contourW = 380;
  const contourH = 270;
  const cPad = 38;
  const cInnerW = contourW - 2 * cPad;
  const cInnerH = contourH - 2 * cPad;

  const xSpan = 4 * params.stdX;
  const ySpan = 4 * params.stdY;

  const scale2DX = (x: number) =>
    cPad + ((x - (params.meanX - xSpan)) / (2 * xSpan)) * cInnerW;
  const scale2DY = (y: number) =>
    cPad + cInnerH - ((y - (params.meanY - ySpan)) / (2 * ySpan)) * cInnerH;

  // Generate 1-sigma, 2-sigma, 3-sigma covariance ellipses
  const ellipsePaths = useMemo(() => {
    const sigmas = [1, 2, 3];
    return sigmas.map((kSigma) => {
      const steps = 72;
      const pts: string[] = [];
      for (let i = 0; i <= steps; i++) {
        const theta = (i / steps) * 2 * Math.PI;
        const u = kSigma * Math.cos(theta);
        const v = kSigma * Math.sin(theta);

        const x = params.meanX + params.stdX * u;
        const y =
          params.meanY +
          params.rho * params.stdY * u +
          params.stdY * Math.sqrt(Math.max(0.001, 1 - params.rho * params.rho)) * v;

        const px = scale2DX(x);
        const py = scale2DY(y);
        pts.push(`${i === 0 ? 'M' : 'L'} ${px.toFixed(1)} ${py.toFixed(1)}`);
      }
      return { kSigma, d: pts.join(' ') + ' Z' };
    });
  }, [params]);

  // Conditional Distribution Curve Y | X = sliceX
  const condCurvePts = useMemo(() => {
    const yMin = stats.conditionalMeanY - 3.5 * stats.conditionalStdY;
    const yMax = stats.conditionalMeanY + 3.5 * stats.conditionalStdY;
    const steps = 60;
    const pts: { y: number; pdf: number }[] = [];
    for (let i = 0; i <= steps; i++) {
      const y = yMin + (i / steps) * (yMax - yMin);
      const z = (y - stats.conditionalMeanY) / stats.conditionalStdY;
      const pdf = standardNormalPdf(z) / stats.conditionalStdY;
      pts.push({ y, pdf });
    }
    return pts;
  }, [stats]);

  const maxCondPdf = Math.max(0.1, ...condCurvePts.map((p) => p.pdf));
  const condW = 380;
  const condH = 270;
  const condPad = 38;
  const condInnerW = condW - 2 * condPad;
  const condInnerH = condH - 2 * condPad;

  const scaleCondX = (yVal: number) => {
    const yMin = stats.conditionalMeanY - 3.5 * stats.conditionalStdY;
    const yMax = stats.conditionalMeanY + 3.5 * stats.conditionalStdY;
    return condPad + ((yVal - yMin) / (yMax - yMin || 1)) * condInnerW;
  };

  const scaleCondY = (pdf: number) => {
    return condPad + condInnerH - (pdf / (maxCondPdf * 1.18 || 1)) * condInnerH;
  };

  const condPathD = condCurvePts
    .map(
      (pt, i) =>
        `${i === 0 ? 'M' : 'L'} ${scaleCondX(pt.y).toFixed(1)} ${scaleCondY(
          pt.pdf
        ).toFixed(1)}`
    )
    .join(' ');

  return (
    <div className="space-y-6">
      {/* Compact Tab Context */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-bold text-[#0F172A] tracking-tight flex items-center gap-2">
          <Layers className="w-4 h-4 text-slate-700" />
          <span>Joint &amp; Conditional Bivariate Distributions</span>
          <span className="text-slate-400 font-normal">|</span>
          <span className="text-sm font-serif italic text-slate-700">
            <KatexMath math="f_{X,Y}(x, y)" />
          </span>
        </h2>

        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold text-slate-700">
            <KatexMath math={`\\rho = ${params.rho.toFixed(2)}`} />
          </span>
          <ExplanationToggle title="Bivariate Gaussian Model">
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              Explore 3D bivariate Gaussian surfaces, correlation parameter <KatexMath math="\rho" />, covariance matrices <KatexMath math="\mathbf{\Sigma}" />,
              isodensity contour ellipses, and conditional distributions <KatexMath math="f_{Y \mid X}(y \mid x_0)" />.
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
          {/* SIMULATION CARD 1: 3D BIVARIATE GAUSSIAN SURFACE */}
          <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-full bg-emerald-500" />
                <span className="text-xs font-bold text-slate-800 font-mono tracking-wider uppercase">
                  1. 3D Bivariate Gaussian Surface f_XY(x, y)
                </span>
              </div>
              <span className="text-xs text-slate-500 font-mono">
                Click and drag to rotate in 3D space
              </span>
            </div>

            <div className="w-full bg-white rounded-xl border border-slate-100 overflow-hidden">
              <ThreeBivariateGaussian
                params={params}
                isRunning={isRunning}
                speedMultiplier={speedMult}
              />
            </div>
          </div>

          {/* SIMULATION CARD 2: 2D CONTOUR ELLIPSES & CONDITIONAL SLICE */}
          <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-full bg-sky-500" />
                <span className="text-xs font-bold text-slate-800 font-mono tracking-wider uppercase">
                  2. 2D Isodensity Contours & Conditional Slice PDF
                </span>
                <span className="text-xs text-slate-600 font-serif">
                  <KatexMath math="f_{Y \mid X}(y \mid x_0)" />
                </span>
              </div>

              <div className="text-xs font-mono bg-slate-100 text-slate-900 px-3 py-1 rounded-lg border border-slate-200">
                <KatexMath math={`x_0 = ${params.sliceX.toFixed(2)}`} />
              </div>
            </div>

            <div data-keep-horizontal="true" className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {/* 2D Contour Ellipses */}
              <div className="bg-white border border-slate-100 rounded-xl p-3 space-y-2">
                <span className="text-[11px] font-bold text-slate-700 block font-mono">
                  Isodensity Contours <KatexMath math="(1\sigma, 2\sigma, 3\sigma)" />:
                </span>
                <div className="w-full flex justify-center bg-white">
                  <svg viewBox={`0 0 ${contourW} ${contourH}`} className="w-full h-auto select-none bg-white">
                    {/* Axes */}
                    <line
                      x1={scale2DX(params.meanX - xSpan)}
                      y1={scale2DY(params.meanY)}
                      x2={scale2DX(params.meanX + xSpan)}
                      y2={scale2DY(params.meanY)}
                      stroke="#0f172a"
                      strokeWidth="1.8"
                    />
                    <line
                      x1={scale2DX(params.meanX)}
                      y1={scale2DY(params.meanY - ySpan)}
                      x2={scale2DX(params.meanX)}
                      y2={scale2DY(params.meanY + ySpan)}
                      stroke="#0f172a"
                      strokeWidth="1.8"
                    />

                    {/* Ellipses */}
                    {ellipsePaths.map((el) => (
                      <path
                        key={el.kSigma}
                        d={el.d}
                        fill="none"
                        stroke={el.kSigma === 1 ? '#10b981' : el.kSigma === 2 ? '#0284c7' : '#94a3b8'}
                        strokeWidth={el.kSigma === 1 ? '3.2' : '2.2'}
                        strokeDasharray={el.kSigma === 3 ? '4 4' : undefined}
                      />
                    ))}

                    {/* Slice X marker line */}
                    <line
                      x1={scale2DX(params.sliceX)}
                      y1={cPad}
                      x2={scale2DX(params.sliceX)}
                      y2={contourH - cPad}
                      stroke="#ef4444"
                      strokeDasharray="4 4"
                      strokeWidth="2.2"
                    />

                    <text
                      x={scale2DX(params.sliceX)}
                      y={cPad - 8}
                      textAnchor="middle"
                      fontSize="10"
                      fill="#ef4444"
                      fontWeight="bold"
                      fontFamily="monospace"
                    >
                      x₀ = {params.sliceX.toFixed(1)}
                    </text>
                  </svg>
                </div>
              </div>

              {/* Conditional Density Slice */}
              <div className="bg-white border border-slate-100 rounded-xl p-3 space-y-2">
                <span className="text-[11px] font-bold text-slate-700 block font-mono">
                  Conditional Slice <KatexMath math={`f(Y \\mid X = ${params.sliceX.toFixed(1)})`} />:
                </span>
                <div className="w-full flex justify-center bg-white">
                  <svg viewBox={`0 0 ${condW} ${condH}`} className="w-full h-auto select-none bg-white">
                    <line
                      x1={condPad}
                      y1={condPad + condInnerH}
                      x2={condW - condPad}
                      y2={condPad + condInnerH}
                      stroke="#0f172a"
                      strokeWidth="1.8"
                    />
                    <path
                      d={condPathD}
                      fill="none"
                      stroke="#ef4444"
                      strokeWidth="3.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </div>

                <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px] font-mono space-y-1">
                  <div className="flex justify-between text-slate-700">
                    <span>Conditional Mean <KatexMath math="E[Y \mid X]" />:</span>
                    <span className="font-bold text-slate-900">{stats.conditionalMeanY.toFixed(3)}</span>
                  </div>
                  <div className="flex justify-between text-slate-700">
                    <span>Conditional Variance <KatexMath math="\mathrm{Var}(Y \mid X)" />:</span>
                    <span className="font-bold text-slate-900">{stats.conditionalVarY.toFixed(3)}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* ========================================================================= */}
        {/* RIGHT COLUMN: TALL SCROLLABLE SIDEBAR FOR PARAMETERS                      */}
        {/* ========================================================================= */}
        <div className="w-full lg:w-80 xl:w-88 shrink-0 space-y-4 lg:sticky lg:top-4 lg:h-[calc(100vh-2rem)] lg:min-h-[780px] overflow-y-auto pr-1">
          {/* PARAMETER CARD 1: BIVARIATE PARAMETERS */}
          <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <Sliders className="w-4 h-4 text-slate-700" />
                <span className="font-bold text-xs tracking-wider uppercase font-mono text-slate-800">
                  Joint Parameters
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

            {/* Correlation rho */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-700 flex items-center gap-1">
                  <span>Correlation</span>
                  <KatexMath math="(\rho)" />:
                </span>
                <span className="font-mono font-bold text-slate-900">{params.rho.toFixed(2)}</span>
              </div>
              <input
                type="range"
                data-ai="correlation"
                min="-0.95"
                max="0.95"
                step="0.05"
                value={params.rho}
                onChange={(e) =>
                  setParams({ ...params, rho: parseFloat(e.target.value) })
                }
                className="w-full accent-slate-900 cursor-pointer h-2 bg-slate-200 rounded-lg"
              />
              <div className="flex justify-between text-[10px] text-slate-400 font-mono">
                <span>-0.95</span>
                <span>Tilt / Dependency</span>
                <span>+0.95</span>
              </div>
            </div>

            {/* Standard Deviations */}
            <div className="space-y-3 pt-2 border-t border-slate-100">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-700 flex items-center gap-1">
                    <span>Spread</span>
                    <KatexMath math="(\sigma_X)" />:
                  </span>
                  <span className="font-mono font-bold text-slate-900">{params.stdX.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  data-ai="x deviation"
                  min="0.5"
                  max="2.5"
                  step="0.1"
                  value={params.stdX}
                  onChange={(e) =>
                    setParams({ ...params, stdX: parseFloat(e.target.value) })
                  }
                  className="w-full accent-slate-900 cursor-pointer h-2 bg-slate-200 rounded-lg"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-700 flex items-center gap-1">
                    <span>Spread</span>
                    <KatexMath math="(\sigma_Y)" />:
                  </span>
                  <span className="font-mono font-bold text-slate-900">{params.stdY.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  data-ai="y deviation"
                  min="0.5"
                  max="2.5"
                  step="0.1"
                  value={params.stdY}
                  onChange={(e) =>
                    setParams({ ...params, stdY: parseFloat(e.target.value) })
                  }
                  className="w-full accent-slate-900 cursor-pointer h-2 bg-slate-200 rounded-lg"
                />
              </div>
            </div>

            {/* Slice X0 */}
            <div className="space-y-1.5 pt-2 border-t border-slate-100">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-700 flex items-center gap-1">
                  <span>Conditioning Slice</span>
                  <KatexMath math="(x_0)" />:
                </span>
                <span className="font-mono font-bold text-slate-900">{params.sliceX.toFixed(2)}</span>
              </div>
              <input
                type="range"
                data-ai="slice"
                min={params.meanX - 3 * params.stdX}
                max={params.meanX + 3 * params.stdX}
                step="0.1"
                value={params.sliceX}
                onChange={(e) =>
                  setParams({ ...params, sliceX: parseFloat(e.target.value) })
                }
                className="w-full accent-slate-900 cursor-pointer h-2 bg-slate-200 rounded-lg"
              />
            </div>
          </div>

          {/* PARAMETER CARD 2: COVARIANCE MATRIX SIGMA */}
          <div className="bg-[#0F172A] text-white rounded-2xl p-5 shadow-sm space-y-3 border border-slate-800">
            <span className="text-xs font-mono font-semibold text-[#C6FF33] uppercase tracking-wide flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5" />
              Covariance Matrix <KatexMath math="\mathbf{\Sigma}" className="text-[#C6FF33]" />
            </span>

            <div className="p-3 bg-black/60 rounded-xl border border-slate-800 font-mono text-center text-xs space-y-1.5">
              <div className="flex justify-around text-slate-400">
                <span>[ <KatexMath math="\sigma_X^2" className="text-slate-400" /></span>
                <span><KatexMath math="\mathrm{Cov}(X,Y)" className="text-slate-400" /> ]</span>
              </div>
              <div className="flex justify-around font-bold text-white text-sm">
                <span>{(params.stdX * params.stdX).toFixed(2)}</span>
                <span className="text-[#C6FF33]">{stats.covariance.toFixed(2)}</span>
              </div>
              <div className="flex justify-around text-slate-400 pt-1 border-t border-slate-800">
                <span>[ <KatexMath math="\mathrm{Cov}(X,Y)" className="text-slate-400" /></span>
                <span><KatexMath math="\sigma_Y^2" className="text-slate-400" /> ]</span>
              </div>
              <div className="flex justify-around font-bold text-white text-sm">
                <span className="text-[#C6FF33]">{stats.covariance.toFixed(2)}</span>
                <span>{(params.stdY * params.stdY).toFixed(2)}</span>
              </div>
            </div>

            <p className="text-[10px] text-slate-400 font-mono text-center">
              <KatexMath math="\mathrm{Cov}(X, Y) = \rho \cdot \sigma_X \sigma_Y = " className="text-slate-400" /> {stats.covariance.toFixed(3)}
            </p>
          </div>

          {/* PARAMETER CARD 3: PRESETS */}
          <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-sm space-y-3">
            <span className="text-xs font-bold text-slate-700 block border-b border-slate-100 pb-2">
              Verification Scenarios:
            </span>
            <div className="space-y-1.5">
              {PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => setParams(preset.params)}
                  className="w-full p-2.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-left transition-colors flex items-center justify-between"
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
      {/* FULL-WIDTH CARD: MATHEMATICAL INVARIANTS & BIVARIATE GAUSSIAN             */}
      {/* ========================================================================= */}
      <div className="w-full pt-2">
        <div className="bg-white border border-slate-200/90 rounded-2xl p-6 sm:p-7 shadow-xs space-y-6">
          {/* Header & Badges */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                <h3 className="text-sm font-mono font-bold tracking-wider uppercase text-slate-800">
                  Mathematical Invariants & Bivariate Analytical Quantities
                </h3>
              </div>
              <p className="text-xs text-slate-500">
                Joint Gaussian probability density function, conditional expectation theorem, and covariance matrix invariants.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 font-mono text-xs font-semibold">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                <KatexMath math="\det(\mathbf{\Sigma}) > 0" />
              </span>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-slate-100 border border-slate-200 text-slate-700 font-mono text-xs font-semibold">
                <KatexMath math={`\\rho = ${params.rho.toFixed(2)}`} />
              </span>
            </div>
          </div>

          {/* Analytical Formulation Banner */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-slate-500 block">
                Joint Bivariate Normal PDF Definition:
              </span>
              <div className="text-sm text-slate-900 font-semibold overflow-x-auto">
                <KatexMath math="f_{X,Y}(x,y) = \frac{1}{2\pi \sigma_X \sigma_Y \sqrt{1-\rho^2}} \exp\left( -\frac{1}{2(1-\rho^2)}\left[ \frac{(x-\mu_X)^2}{\sigma_X^2} - \frac{2\rho(x-\mu_X)(y-\mu_Y)}{\sigma_X \sigma_Y} + \frac{(y-\mu_Y)^2}{\sigma_Y^2} \right] \right)" />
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
                {/* 1. Correlation */}
                <tr className="hover:bg-slate-50/60 transition-colors">
                  <td className="py-3.5 px-4 font-semibold text-slate-900 font-sans">
                    Pearson Correlation <KatexMath math="\rho" />
                  </td>
                  <td className="py-3.5 px-4 text-slate-700">
                    <KatexMath math="\rho = \frac{\mathrm{Cov}(X,Y)}{\sigma_X \sigma_Y} \in [-1, 1]" />
                  </td>
                  <td className="py-3.5 px-4 font-bold text-slate-900">
                    {params.rho.toFixed(4)}
                  </td>
                  <td className="py-3.5 px-4 text-slate-600 font-sans text-xs">
                    Degree of linear interdependence strictly bounded by Cauchy-Schwarz.
                  </td>
                </tr>

                {/* 2. Covariance */}
                <tr className="hover:bg-slate-50/60 transition-colors">
                  <td className="py-3.5 px-4 font-semibold text-slate-900 font-sans">
                    Covariance <KatexMath math="\mathrm{Cov}(X,Y)" />
                  </td>
                  <td className="py-3.5 px-4 text-slate-700">
                    <KatexMath math="\rho \cdot \sigma_X \sigma_Y" />
                  </td>
                  <td className="py-3.5 px-4 font-bold text-slate-900">
                    {stats.covariance.toFixed(4)}
                  </td>
                  <td className="py-3.5 px-4 text-slate-600 font-sans text-xs">
                    Off-diagonal element of symmetric covariance matrix <KatexMath math="\mathbf{\Sigma}" />.
                  </td>
                </tr>

                {/* 3. Conditional Expectation */}
                <tr className="hover:bg-slate-50/60 transition-colors">
                  <td className="py-3.5 px-4 font-semibold text-slate-900 font-sans">
                    Conditional Mean <KatexMath math="E[Y \mid X = x_0]" />
                  </td>
                  <td className="py-3.5 px-4 text-slate-700">
                    <KatexMath math="\mu_Y + \rho \frac{\sigma_Y}{\sigma_X}(x_0 - \mu_X)" />
                  </td>
                  <td className="py-3.5 px-4 font-bold text-emerald-700">
                    {stats.conditionalMeanY.toFixed(4)}
                  </td>
                  <td className="py-3.5 px-4 text-slate-600 font-sans text-xs">
                    Optimal minimum mean square error (MMSE) linear regression estimator.
                  </td>
                </tr>

                {/* 4. Conditional Variance */}
                <tr className="hover:bg-slate-50/60 transition-colors">
                  <td className="py-3.5 px-4 font-semibold text-slate-900 font-sans">
                    Conditional Variance <KatexMath math="\mathrm{Var}(Y \mid X = x_0)" />
                  </td>
                  <td className="py-3.5 px-4 text-slate-700">
                    <KatexMath math="\sigma_Y^2 (1 - \rho^2)" />
                  </td>
                  <td className="py-3.5 px-4 font-bold text-slate-900">
                    {stats.conditionalVarY.toFixed(4)}
                  </td>
                  <td className="py-3.5 px-4 text-slate-600 font-sans text-xs">
                    Homoscedastic residual uncertainty invariant to slice location <KatexMath math="x_0" />.
                  </td>
                </tr>

                {/* 5. Matrix Determinant */}
                <tr className="hover:bg-slate-50/60 transition-colors bg-emerald-50/30">
                  <td className="py-3.5 px-4 font-semibold text-slate-900 font-sans">
                    Covariance Determinant <KatexMath math="\det(\mathbf{\Sigma})" />
                  </td>
                  <td className="py-3.5 px-4 text-slate-700">
                    <KatexMath math="\sigma_X^2 \sigma_Y^2 (1 - \rho^2)" />
                  </td>
                  <td className="py-3.5 px-4 font-bold text-emerald-800">
                    {(params.stdX ** 2 * params.stdY ** 2 * (1 - params.rho ** 2)).toFixed(4)}
                  </td>
                  <td className="py-3.5 px-4 text-emerald-700 font-sans text-xs font-medium">
                    Strict positive-definiteness holds for all <KatexMath math="|\rho| < 1" />.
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
