/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo } from 'react';
import FunctionStudio, { PeriodicityMode, PresetItem } from './FunctionStudio';
import SignalPlot from './SignalPlot';
import SpectrumPlot from './SpectrumPlot';
import MathFormulations from './MathFormulations';
import KatexMath from './KatexMath';
import FourierEpicycles from './FourierEpicycles';
import { compileMathExpression } from './mathParser';
import { computeFourierSeries } from './mathTransforms';
import { computeWolframFourierSeries } from './wolframMathEngine';
import { FourierSeriesHarmonic } from './types';
import {
  Sliders,
  Sparkles,
  Info,
  CheckCircle2,
  AlertTriangle,
  ZoomIn,
  TrendingUp,
  RotateCcw,
  Eye,
  Activity,
  Layers,
  Circle,
  FileCode,
  Copy,
  Check,
} from 'lucide-react';

interface Props {
  isRunning?: boolean;
  speedMultiplier?: number;
  simTime?: number;
}

const FS_PRESETS: PresetItem[] = [
  {
    label: 'Square Wave',
    expression: 'square(t)',
    description: 'Odd harmonics: b_n = 4 / (n * pi)',
  },
  {
    label: 'Sawtooth Wave',
    expression: 'saw(t)',
    description: 'Linear ramp over period T=2',
  },
  {
    label: 'Triangle Wave',
    expression: 'triangle(t)',
    description: 'Continuous slope with 1/n^2 decay rate',
  },
  {
    label: 'Half-Wave Rectified',
    expression: 'sin(pi * t) > 0 ? sin(pi * t) : 0',
    description: 'Periodic diode rectifier output',
  },
  {
    label: 'Harmonic Chord Mix',
    expression: 'sin(pi*t) + 0.5*sin(3*pi*t) + 0.25*sin(5*pi*t)',
    description: 'Multi-tone orthogonal harmonic combination',
  },
  {
    label: 'Damped Oscillation',
    expression: 'exp(-0.8 * (t % 2)) * sin(3 * pi * t)',
    description: 'Repeating exponentially decaying sinusoid',
  },
];

type RepresentationTab = 'trig' | 'compact' | 'complex' | 'sequence';

export default function FourierSeriesWorkbench({
  isRunning = true,
  speedMultiplier = 1,
  simTime = 0,
}: Props) {
  const [exprStr, setExprStr] = useState<string>('square(t)');
  const [tStart, setTStart] = useState<number>(0.0);
  const [tEnd, setTEnd] = useState<number>(2.0);
  const [periodicityMode, setPeriodicityMode] = useState<PeriodicityMode>('periodic');
  const [harmonicsN, setHarmonicsN] = useState<number>(15);
  const [applyLanczos, setApplyLanczos] = useState<boolean>(false);
  const [showGibbsZoom, setShowGibbsZoom] = useState<boolean>(true);
  const [periodsShown, setPeriodsShown] = useState<number>(3);
  const [repTab, setRepTab] = useState<RepresentationTab>('trig');
  const [showEulerCircles, setShowEulerCircles] = useState<boolean>(true);
  const [copiedFormula, setCopiedFormula] = useState<boolean>(false);

  // Period determined by user's draggable boundary nodes [tStart, tEnd]
  const period = Math.max(0.1, tEnd - tStart);
  const omega0 = (2 * Math.PI) / period;

  // Compile expression
  const compiled = useMemo(() => {
    return compileMathExpression(exprStr);
  }, [exprStr]);

  // Compute Wolfram-grade Fourier series with exact numerical coefficients & expanded series
  const wolframFS = useMemo(() => {
    return computeWolframFourierSeries(compiled, tStart, tEnd, harmonicsN, applyLanczos);
  }, [compiled, tStart, tEnd, harmonicsN, applyLanczos]);

  // Backwards-compatible fsResult for existing plots and subcomponents
  const fsResult = useMemo(() => {
    return computeFourierSeries(compiled, {
      period,
      harmonicsCount: harmonicsN,
      samplePoints: 512,
      applyLanczos,
      numPeriods: periodsShown,
      centerAtZero: true,
    });
  }, [compiled, period, harmonicsN, applyLanczos, periodsShown]);

  // High-fidelity Multi-Period Signal aligned with user's selected [tStart, tEnd]
  const multiPeriodData = useMemo(() => {
    const T = Math.max(0.01, tEnd - tStart);
    const numPoints = 600;
    const totalSpan = periodsShown * T;
    const center = (tStart + tEnd) / 2;
    const tMin = center - totalSpan / 2;
    const tMax = center + totalSpan / 2;
    const dt = (tMax - tMin) / (numPoints - 1);

    const extTime: number[] = new Array(numPoints);
    const extOrig: number[] = new Array(numPoints);
    const extRecon: number[] = new Array(numPoints);
    const extError: number[] = new Array(numPoints);

    const a0 = wolframFS.a0;
    const harms = wolframFS.harmonics;
    const w0 = omega0;

    for (let i = 0; i < numPoints; i++) {
      const t = tMin + i * dt;
      extTime[i] = t;

      // Periodic extension of x(t) over user fundamental interval [tStart, tEnd]
      const offset = t - tStart;
      const wrapped = ((offset % T) + T) % T;
      const periodicT = tStart + wrapped;
      const origVal = compiled.evalAt({ t: periodicT, n: 0 });
      extOrig[i] = origVal;

      // Real-time Fourier Series synthesis S_N(t)
      let reconVal = a0;
      for (const h of harms) {
        const sigma = applyLanczos
          ? Math.sin((Math.PI * h.n) / (harmonicsN + 1)) / ((Math.PI * h.n) / (harmonicsN + 1))
          : 1;
        reconVal += sigma * (h.an * Math.cos(h.n * w0 * t) + h.bn * Math.sin(h.n * w0 * t));
      }
      extRecon[i] = reconVal;
      extError[i] = origVal - reconVal;
    }

    return { extTime, extOrig, extRecon, extError };
  }, [compiled, tStart, tEnd, periodsShown, wolframFS, applyLanczos, harmonicsN, omega0]);

  // Gibbs Zoom Data
  const gibbsZoomData = useMemo(() => {
    if (!fsResult.hasDiscontinuity) return null;
    const M = multiPeriodData.extTime.length;
    let maxJump = 0;
    let jumpIdx = Math.floor(M / 2);
    for (let i = 1; i < M; i++) {
      const diff = Math.abs(multiPeriodData.extOrig[i]! - multiPeriodData.extOrig[i - 1]!);
      if (diff > maxJump) {
        maxJump = diff;
        jumpIdx = i;
      }
    }
    const windowSize = 35;
    const start = Math.max(0, jumpIdx - windowSize);
    const end = Math.min(M, jumpIdx + windowSize);

    return {
      t: multiPeriodData.extTime.slice(start, end),
      orig: multiPeriodData.extOrig.slice(start, end),
      recon: multiPeriodData.extRecon.slice(start, end),
    };
  }, [fsResult.hasDiscontinuity, multiPeriodData]);

  const powerCapturedPercent = wolframFS.powerCapturedPercent;

  // Closed-form Series Form S_N(t) AND actual numerical approximation for ANY user function
  const seriesFormulations = useMemo(() => {
    const clean = exprStr.replace(/\s+/g, '').toLowerCase();

    // Default general formulations populated by wolframMathEngine
    let res = {
      trig: {
        formula: wolframFS.trigFormula,
        approx: wolframFS.trigExpanded,
        coefficients: wolframFS.coefficientGeneralLaw,
        notes: wolframFS.symmetryDescription,
      },
      compact: {
        formula: wolframFS.compactFormula,
        approx: wolframFS.compactExpanded,
        coefficients: `C_0 = a_0 \\approx ${wolframFS.a0.toFixed(3)}, \\quad C_n = \\sqrt{a_n^2 + b_n^2} = 2|c_n|, \\quad \\theta_n = \\operatorname{atan2}(-b_n, a_n)`,
        notes: `Harmonic amplitude-phase polar form with \\omega_0 = ${omega0.toFixed(2)} rad/s.`,
      },
      complex: {
        formula: wolframFS.complexFormula,
        approx: wolframFS.complexExpanded,
        coefficients: `c_n = \\frac{1}{2}(a_n - j b_n), \\quad c_0 = a_0 \\approx ${wolframFS.a0.toFixed(3)}, \\quad c_{-n} = c_n^*`,
        notes: `Two-sided exponential series. Negative and positive frequencies paired via Euler's identity.`,
      },
      sequence: {
        formula: wolframFS.sequenceFormula,
        approx: `\\{a_n\\}_{n=0}^{4} = \\{ ${wolframFS.a0.toFixed(3)}, ${wolframFS.harmonics.slice(0, 4).map((h: FourierSeriesHarmonic) => h.an.toFixed(3)).join(', ')}, \\dots \\}`,
        coefficients: `\\{b_n\\}_{n=1}^{4} = \\{ ${wolframFS.harmonics.slice(0, 4).map((h: FourierSeriesHarmonic) => h.bn.toFixed(3)).join(', ')}, \\dots \\}`,
        notes: `Sequence representations over indices n \\in [-${harmonicsN}, +${harmonicsN}].`,
      },
    };

    // If canonical preset is selected, enhance the closed-form summation formula
    if (clean.includes('square') || clean.includes('t<1?1:-1') || clean.includes('sgn(sin')) {
      res.trig.formula = `S_N(t) = \\frac{4}{\\pi} \\sum_{k=1}^{\\lceil N/2 \\rceil} \\frac{\\sin((2k-1)\\omega_0 t)}{2k-1}`;
      res.compact.formula = `S_N(t) = \\sum_{k=1}^{\\lceil N/2 \\rceil} C_{2k-1} \\cos\\left((2k-1)\\omega_0 t - \\frac{\\pi}{2}\\right)`;
      res.complex.formula = `S_N(t) = \\sum_{\\substack{n=-N \\\\ n \\neq 0 \\text{ odd}}}^{N} \\left(\\frac{-2j}{n\\pi}\\right) e^{j n \\omega_0 t}`;
    } else if (clean.includes('saw') || clean.includes('sawtooth')) {
      res.trig.formula = `S_N(t) = \\frac{2}{\\pi} \\sum_{n=1}^{N} \\frac{(-1)^{n+1}}{n} \\sin(n \\omega_0 t)`;
      res.compact.formula = `S_N(t) = \\sum_{n=1}^{N} \\frac{2}{n\\pi} \\cos\\left(n\\omega_0 t + (-1)^n \\frac{\\pi}{2}\\right)`;
      res.complex.formula = `S_N(t) = \\sum_{\\substack{n=-N \\\\ n \\neq 0}}^{N} \\left[\\frac{j(-1)^n}{n\\pi}\\right] e^{j n \\omega_0 t}`;
    } else if (clean.includes('tri') || clean.includes('triangle')) {
      res.trig.formula = `S_N(t) = \\frac{8}{\\pi^2} \\sum_{k=1}^{\\lceil N/2 \\rceil} \\frac{\\cos((2k-1)\\omega_0 t)}{(2k-1)^2}`;
      res.compact.formula = `S_N(t) = \\sum_{k=1}^{\\lceil N/2 \\rceil} \\frac{8}{(2k-1)^2 \\pi^2} \\cos((2k-1)\\omega_0 t)`;
      res.complex.formula = `S_N(t) = \\sum_{\\substack{n=-N \\\\ n \\text{ odd}}}^{N} \\frac{4}{(n\\pi)^2} e^{j n \\omega_0 t}`;
    }

    return res;
  }, [exprStr, wolframFS, harmonicsN, omega0]);

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedFormula(true);
    setTimeout(() => setCopiedFormula(false), 2000);
  };

  return (
    <div className="space-y-6 animate-fade-in font-sans">
      {/* 1. Top Configuration & Function Input Studio Card (Visualized next to input area with touch handles) */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-xs space-y-5">
        <FunctionStudio
          value={exprStr}
          onChange={setExprStr}
          tStart={tStart}
          tEnd={tEnd}
          onRegionChange={(newStart, newEnd) => {
            setTStart(newStart);
            setTEnd(newEnd);
          }}
          periodicityMode={periodicityMode}
          onPeriodicityModeChange={setPeriodicityMode}
          presets={FS_PRESETS}
          variableName="t"
          placeholder="square(t) or sin(2*pi*t) + 0.5*cos(4*pi*t)"
          label="Signal Input & Interactive Periodic Region Studio"
        />

        {/* Global Parameter Controls */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3 border-t border-slate-100">
          {/* Period T */}
          <div className="space-y-1.5 bg-slate-50 p-3 rounded-xl border border-slate-200">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-slate-700">Period (T₀ = t₂ - t₁)</span>
              <span className="font-mono font-bold text-black">{period.toFixed(2)} s</span>
            </div>
            <input
              type="range"
              data-ai="period" data-unit="s"
              min="0.5"
              max="6.0"
              step="0.1"
              value={period}
              onChange={(e) => {
                const newP = parseFloat(e.target.value);
                setTEnd(tStart + newP);
              }}
              className="w-full accent-[#0F172A] cursor-pointer"
            />
            <div className="flex justify-between text-[10px] font-mono text-slate-400">
              <span>f₀ = {(1 / period).toFixed(2)} Hz</span>
              <span>ω₀ = {omega0.toFixed(2)} rad/s</span>
            </div>
          </div>

          {/* Periods Shown */}
          <div className="space-y-1.5 bg-slate-50 p-3 rounded-xl border border-slate-200">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-slate-700">Periods Shown</span>
              <span className="font-mono font-bold text-[#0F172A]">{periodsShown} Periods</span>
            </div>
            <div className="grid grid-cols-4 gap-1 pt-1">
              {[1, 2, 3, 5].map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setPeriodsShown(k)}
                  className={`py-1 text-xs font-mono font-semibold rounded-lg transition-all border ${
                    periodsShown === k
                      ? 'bg-[#0F172A] text-white border-black shadow-2xs'
                      : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200'
                  }`}
                >
                  {k}T₀
                </button>
              ))}
            </div>
            <span className="text-[10px] font-mono text-slate-400 block pt-0.5">
              Expands time axis for periodic verification
            </span>
          </div>

          {/* Options */}
          <div className="space-y-1.5 bg-slate-50 p-3 rounded-xl border border-slate-200 flex flex-col justify-between">
            <span className="text-xs font-bold text-slate-700">Simulation Displays</span>
            <div className="space-y-1">
              <label className="flex items-center gap-2 cursor-pointer text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={showEulerCircles}
                  onChange={(e) => setShowEulerCircles(e.target.checked)}
                  className="rounded accent-[#0F172A] w-4 h-4 cursor-pointer"
                />
                <span className="font-semibold text-black">Euler Phasor Epicycles</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={applyLanczos}
                  onChange={(e) => setApplyLanczos(e.target.checked)}
                  className="rounded accent-[#0F172A] w-4 h-4 cursor-pointer"
                />
                <span>Lanczos σ-smoothing</span>
              </label>
            </div>
          </div>
        </div>
      </div>

      {/* 3. FOURIER SERIES REPRESENTATIONS IN SERIES FORM S_N(t) & ACTUAL COMPUTED APPROXIMATION */}
      <div className="bg-white border-2 border-slate-300 rounded-2xl p-5 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-3">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-[#C6FF33] text-black font-extrabold flex items-center justify-center text-xs shadow-2xs">
                <FileCode className="w-4 h-4" />
              </div>
              <h3 className="font-bold text-sm text-[#0F172A]">
                Fourier Series Formulation in Series Form & Exact Approximation
              </h3>
            </div>
            <p className="text-xs text-slate-500 font-mono">
              Theoretical closed series summation equation S_N(t) and actual computed numerical approximation for your input
            </p>
          </div>

          {/* Form Switcher Tabs */}
          <div className="flex items-center flex-wrap gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs font-mono">
            {[
              { id: 'trig', label: 'Trigonometric Series' },
              { id: 'compact', label: 'Compact Harmonic' },
              { id: 'complex', label: 'Complex Exponential' },
              { id: 'sequence', label: 'Sequence Form' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setRepTab(tab.id as RepresentationTab)}
                className={`px-2.5 py-1.5 rounded-lg transition-all font-semibold ${
                  repTab === tab.id
                    ? 'bg-white text-black font-bold shadow-2xs'
                    : 'text-slate-600 hover:text-black'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Pure Series Form S_N(t) & Computed Numerical Approximation Display */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Theoretical Closed Series Formulation S_N(t) */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-mono font-bold text-slate-700 uppercase tracking-wider block">
                Closed Series Form Formulation S_N(t):
              </span>
              <span className="text-[10px] font-mono text-slate-400">Summation form</span>
            </div>
            <div className="bg-white p-3 rounded-lg border border-slate-200 shadow-2xs overflow-x-auto text-sm text-[#0F172A]">
              <KatexMath math={seriesFormulations[repTab].formula} block />
            </div>
            <p className="text-[11px] text-slate-500 font-mono">
              {seriesFormulations[repTab].notes}
            </p>
          </div>

          {/* Actual Computed Numerical Series Approximation for THIS User Function */}
          <div className="p-4 rounded-xl bg-indigo-50/50 border border-indigo-200 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-mono font-bold text-indigo-900 uppercase tracking-wider">
                Computed Series Approximation for x(t):
              </span>
              <button
                type="button"
                onClick={() => copyToClipboard(seriesFormulations[repTab].approx)}
                className="text-xs font-mono flex items-center gap-1 text-indigo-700 hover:text-indigo-900 bg-white px-2 py-0.5 rounded border border-indigo-300"
              >
                {copiedFormula ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                <span>{copiedFormula ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
            <div className="bg-white p-3 rounded-lg border border-indigo-200 shadow-2xs overflow-x-auto text-sm text-[#0F172A]">
              <KatexMath math={seriesFormulations[repTab].approx} block />
            </div>
            <div className="text-[11px] text-indigo-700 font-mono">
              Leading non-zero terms computed numerically for N = {harmonicsN} harmonics over [{tStart.toFixed(1)}, {tEnd.toFixed(1)}]s.
            </div>
          </div>
        </div>

        {/* Analytical Coefficients & Symmetry Law */}
        <div className="p-4 rounded-xl bg-emerald-50/50 border border-emerald-200 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-mono font-bold text-emerald-800 uppercase tracking-wider">
              Harmonic Coefficient Laws & Fundamental Angular Frequency:
            </span>
            <div className="text-[11px] font-mono text-emerald-800 font-semibold">
              <KatexMath math={`\\omega_0 = \\frac{2\\pi}{T_0} = ${omega0.toFixed(2)} \\text{ rad/s}`} />
            </div>
          </div>
          <div className="bg-white p-3 rounded-lg border border-emerald-200 shadow-2xs overflow-x-auto text-sm text-[#0F172A]">
            <KatexMath math={seriesFormulations[repTab].coefficients} block />
          </div>
        </div>
      </div>

      {/* 4. EULER ROTATING CIRCLES & PHASOR EPICYCLES SIMULATOR */}
      {showEulerCircles && (
        <FourierEpicycles
          harmonics={wolframFS.harmonics}
          a0={wolframFS.a0}
          period={period}
          simTime={simTime}
          isRunning={isRunning}
          speedMultiplier={speedMultiplier}
        />
      )}

      {/* 5. ORIGINAL FUNCTION x(t) BEFORE FOURIER SERIES */}
      <div className="bg-white border-2 border-slate-300 rounded-2xl p-4 sm:p-5 shadow-xs space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-3 h-3 rounded-full bg-[#2563EB]" />
            <h3 className="font-bold text-sm text-[#0F172A] uppercase tracking-wider">
              Original Continuous Periodic Function x(t)
            </h3>
          </div>
          <span className="text-xs font-mono text-slate-500 bg-slate-100 px-2.5 py-0.5 rounded-full border border-slate-200">
            Drag to pan · Scroll wheel to zoom · Hover to trace points
          </span>
        </div>

        <SignalPlot
          xValues={multiPeriodData.extTime}
          yValues={multiPeriodData.extOrig}
          title="Target Signal x(t) with Multi-Period Extension"
          subtitle={`Periodic Identity: x(t + T₀) = x(t), T₀ = ${period.toFixed(2)}s, Region: [${multiPeriodData.extTime[0]!.toFixed(1)}, ${multiPeriodData.extTime[multiPeriodData.extTime.length - 1]!.toFixed(1)}]s`}
          color="#2563EB"
          legendPrimary="Target x(t)"
          xLabel="Time t (s)"
          height={180}
          simTime={simTime}
        />
      </div>

      {/* 6. DEDICATED HARMONICS CONTROL BAR POSITIONED DIRECTLY ABOVE THE RECONSTRUCTION GRAPH */}
      <div className="bg-[#0F172A] text-white border-2 border-slate-800 rounded-2xl p-4 sm:p-5 shadow-md space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#C6FF33] text-black font-extrabold flex items-center justify-center text-sm shadow-xs shrink-0">
              N
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-sm text-white">Interactive Harmonics Control for Synthesis S_N(t)</span>
                <span className="font-mono text-xs px-2.5 py-0.5 rounded-full bg-[#C6FF33] text-black font-extrabold">
                  N = {harmonicsN} Harmonics
                </span>
              </div>
              <p className="text-[11px] text-slate-400 font-mono">
                Slide up to 40 harmonics to watch S_N(t) converge and Gibbs overshoot sharpen in real time
              </p>
            </div>
          </div>

          {/* Quick Harmonic Preset Jump Buttons */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[10px] font-mono text-slate-400 mr-1 uppercase">Quick N:</span>
            {[1, 3, 5, 9, 15, 25, 40].map((val) => (
              <button
                key={val}
                type="button"
                onClick={() => setHarmonicsN(val)}
                className={`px-2.5 py-1 rounded-lg text-xs font-mono font-bold transition-all border ${
                  harmonicsN === val
                    ? 'bg-[#C6FF33] text-black border-[#C6FF33] shadow-xs'
                    : 'bg-slate-800 hover:bg-slate-700 text-slate-300 border-slate-700'
                }`}
              >
                {val}
              </button>
            ))}
          </div>
        </div>

        {/* Continuous Slider for N: 1 to 40 */}
        <div className="space-y-1 pt-1">
          <div className="flex items-center justify-between text-xs font-mono text-slate-300">
            <span>Fundamental (N = 1)</span>
            <span className="font-bold text-[#C6FF33]">Active: N = {harmonicsN} of 40 harmonics</span>
            <span>High Fidelity (N = 40)</span>
          </div>
          <input
            type="range"
            data-ai="harmonics"
            min="1"
            max="40"
            step="1"
            value={harmonicsN}
            onChange={(e) => setHarmonicsN(parseInt(e.target.value, 10))}
            className="w-full accent-[#C6FF33] h-2 bg-slate-700 rounded-lg cursor-pointer"
          />
        </div>
      </div>

      {/* 7. RECONSTRUCTED FOURIER SERIES SYNTHESIS S_N(t) & ERROR */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <SignalPlot
          xValues={multiPeriodData.extTime}
          yValues={multiPeriodData.extOrig}
          secondaryYValues={multiPeriodData.extRecon}
          title={`Harmonic Synthesis S_${harmonicsN}(t) [${harmonicsN} Harmonics Active]`}
          subtitle="Target x(t) [Blue] vs Series Sum S_N(t) [Red]"
          color="#2563EB"
          secondaryColor="#DC2626"
          legendPrimary="Target x(t)"
          legendSecondary={`S_${harmonicsN}(t)`}
          xLabel="Time t (s)"
          height={220}
          simTime={simTime}
        />

        <SignalPlot
          xValues={multiPeriodData.extTime}
          yValues={multiPeriodData.extError}
          title="Reconstruction Error e_N(t) = x(t) - S_N(t)"
          subtitle={`Mean Squared Error (MSE): ${wolframFS.mse.toExponential(3)}`}
          color="#7C3AED"
          legendPrimary="Error e(t)"
          xLabel="Time t (s)"
          height={220}
          simTime={simTime}
        />
      </div>

      {/* 8. METRICS & PARSEVAL'S POWER CONSERVATION VERIFICATION */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-xs">
          <span className="text-[11px] font-mono text-slate-400 block uppercase">DC Component (a₀)</span>
          <span className="text-lg font-bold text-[#0F172A] font-mono">{wolframFS.a0.toFixed(4)}</span>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-xs">
          <span className="text-[11px] font-mono text-slate-400 block uppercase">Captured Power</span>
          <div className="flex items-center gap-1.5">
            <span className="text-lg font-bold text-emerald-700 font-mono">
              {powerCapturedPercent.toFixed(2)}%
            </span>
            <span className="text-[10px] text-slate-400 font-mono">(Parseval)</span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-xs">
          <span className="text-[11px] font-mono text-slate-400 block uppercase">Mean Squared Error</span>
          <span className="text-lg font-bold text-slate-800 font-mono">
            {wolframFS.mse.toFixed(4)}
          </span>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-xs">
          <span className="text-[11px] font-mono text-slate-400 block uppercase">Total Harmonic Distortion</span>
          <span className="text-lg font-bold text-slate-800 font-mono">
            {fsResult.thdPercent.toFixed(1)}%
          </span>
        </div>
      </div>

      {/* 9. GIBBS PHENOMENON DISCONTINUITY MICRO-ANALYSIS */}
      {fsResult.hasDiscontinuity && (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-amber-100 border border-amber-300 text-amber-800 flex items-center justify-center font-bold text-xs">
                <ZoomIn className="w-4 h-4" />
              </div>
              <div>
                <h3 className="font-bold text-sm text-[#0F172A] flex items-center gap-2">
                  <span>Wilbraham-Gibbs Phenomenon Discontinuity Micro-Analysis</span>
                  <span className="text-[11px] font-mono font-semibold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                    Overshoot ~{fsResult.gibbsOvershootRatio ? fsResult.gibbsOvershootRatio.toFixed(1) : '8.9'}%
                  </span>
                </h3>
                <p className="text-xs text-slate-500">
                  Jump discontinuity detected in periodic signal x(t).
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowGibbsZoom(!showGibbsZoom)}
              className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 transition-colors"
            >
              {showGibbsZoom ? 'Hide Micro-Zoom' : 'Show Micro-Zoom'}
            </button>
          </div>

          {showGibbsZoom && gibbsZoomData && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
              <SignalPlot
                xValues={gibbsZoomData.t}
                yValues={gibbsZoomData.orig}
                secondaryYValues={gibbsZoomData.recon}
                title="Microscopic Edge Zoom near Discontinuity"
                subtitle="Persistent ringing overshoot invariant with N"
                color="#2563EB"
                secondaryColor="#DC2626"
                legendPrimary="Ideal Jump"
                legendSecondary={`S_${harmonicsN}(t)`}
                xLabel="t (s)"
                height={170}
              />

              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-2.5 text-slate-700 leading-relaxed font-sans">
                <div className="font-bold text-slate-900 flex items-center gap-1.5">
                  <Info className="w-4 h-4 text-slate-600" />
                  <span>The Wilbraham-Gibbs Invariance Theorem:</span>
                </div>
                <p>
                  As the number of harmonics <code className="font-mono font-bold">N → ∞</code>, the
                  peak overshoot at a jump discontinuity does <strong>NOT vanish</strong>. It converges to the exact theoretical Wilbraham constant:
                </p>
                <div className="p-2.5 bg-white rounded-lg border border-slate-200 text-center font-bold">
                  <KatexMath math="\Delta x_{\text{peak}} = \frac{2}{\pi} \operatorname{Si}(\pi) - 1 \approx 8.9490\% \text{ of jump step}" block />
                </div>
                <p className="text-slate-500 text-[11px]">
                  While the energy of the error converges to zero in the <KatexMath math="L^2" /> norm, point-wise convergence fails uniformly at the discontinuity point!
                </p>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 10. FREQUENCY DOMAIN SPECTRUM & HARMONICS TABLE */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <SpectrumPlot
          harmonics={wolframFS.harmonics}
          title="Discrete Fourier Spectrum |c_n| & ∠c_n"
        />

        {/* Harmonics Coefficient Table */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between mb-3">
            <h4 className="text-xs font-bold text-[#0F172A]">Fourier Harmonic Coefficients Table</h4>
            <span className="text-[10px] font-mono text-slate-400">
              <KatexMath math="c_n = \frac{1}{2}(a_n - j b_n)" />
            </span>
          </div>

          <div className="overflow-x-auto max-h-[180px] overflow-y-auto rounded-lg border border-slate-100">
            <table className="w-full text-[11px] font-mono text-left">
              <thead className="bg-slate-50 text-slate-600 sticky top-0 border-b border-slate-200">
                <tr>
                  <th className="py-1.5 px-2">n</th>
                  <th className="py-1.5 px-2">Freq (Hz)</th>
                  <th className="py-1.5 px-2">aₙ (Cosine)</th>
                  <th className="py-1.5 px-2">bₙ (Sine)</th>
                  <th className="py-1.5 px-2">|cₙ| Mag</th>
                  <th className="py-1.5 px-2">∠cₙ Phase</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                <tr className="bg-slate-50/50 font-bold">
                  <td className="py-1 px-2">0 (DC)</td>
                  <td className="py-1 px-2">0.00</td>
                  <td className="py-1 px-2">{wolframFS.a0.toFixed(4)}</td>
                  <td className="py-1 px-2">0.0000</td>
                  <td className="py-1 px-2">{Math.abs(wolframFS.a0).toFixed(4)}</td>
                  <td className="py-1 px-2">{wolframFS.a0 >= 0 ? '0.00' : 'π'}</td>
                </tr>
                {wolframFS.harmonics.slice(0, 30).map((h: FourierSeriesHarmonic) => (
                  <tr key={h.n} className="hover:bg-slate-50">
                    <td className="py-1 px-2 font-bold text-slate-800">{h.n}</td>
                    <td className="py-1 px-2 text-slate-600">{h.freq.toFixed(2)}</td>
                    <td className="py-1 px-2 text-slate-700">{h.an.toFixed(4)}</td>
                    <td className="py-1 px-2 text-slate-700">{h.bn.toFixed(4)}</td>
                    <td className="py-1 px-2 font-semibold text-black">{h.magnitude.toFixed(4)}</td>
                    <td className="py-1 px-2 text-slate-500">{(h.phase * (180 / Math.PI)).toFixed(1)}°</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Mathematical Formulations Card */}
      <MathFormulations module="fourier-series" />
    </div>
  );
}
