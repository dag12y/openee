/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo } from 'react';
import FunctionStudio, { PeriodicityMode, PresetItem } from './FunctionStudio';
import PoleZeroPlot from './PoleZeroPlot';
import SignalPlot from './SignalPlot';
import MathFormulations from './MathFormulations';
import ThreeTransformSurface from './ThreeTransformSurface';
import KatexMath from './KatexMath';
import { ComplexNumber, ROCDefinition } from './types';
import { determineLaplaceROC, evaluateSPlaneTransferFunction } from './mathTransforms';
import { compileMathExpression } from './mathParser';
import { solveSymbolicLaplace } from './symbolicTransforms';
import {
  computeUnifiedLaplace,
  parseRationalTransferFunction,
  simulateContinuousRationalImpulse,
  simulateContinuousRationalStep,
} from '../../math/UnifiedMathEngine';
import {
  Sliders,
  Rotate3D,
  Activity,
  Layers,
  Sparkles,
  ShieldCheck,
  TrendingUp,
  Info,
  CheckCircle2,
  AlertCircle,
  FileCode,
} from 'lucide-react';

interface Props {
  isRunning?: boolean;
  speedMultiplier?: number;
  simTime?: number;
}

interface LaplacePreset {
  id: string;
  name: string;
  latexFormula: string;
  poles: ComplexNumber[];
  zeros: ComplexNumber[];
  gain: number;
  description: string;
  defaultSidedness: 'causal' | 'anti-causal' | 'bilateral';
  timeDomainExpression: string;
}

const LAPLACE_PRESETS: LaplacePreset[] = [
  {
    id: 'second-order-underdamped',
    name: '2nd-Order Resonator',
    latexFormula: 'H(s) = \\frac{\\omega_n^2}{s^2 + 2\\zeta\\omega_n s + \\omega_n^2}',
    poles: [
      { re: -0.6, im: 2.2 },
      { re: -0.6, im: -2.2 },
    ],
    zeros: [],
    gain: 5.2,
    description: 'Complex conjugate pole pair with resonant Q-factor overshoot',
    defaultSidedness: 'causal',
    timeDomainExpression: 'exp(-0.6 * t) * sin(2.2 * t) * u(t)',
  },
  {
    id: 'first-order-rc',
    name: '1st-Order Low-Pass (RC)',
    latexFormula: 'H(s) = \\frac{a}{s + a}',
    poles: [{ re: -1.5, im: 0 }],
    zeros: [],
    gain: 1.5,
    description: 'Exponential relaxation response h(t) = a · e^{-at} · u(t)',
    defaultSidedness: 'causal',
    timeDomainExpression: '1.5 * exp(-1.5 * t) * u(t)',
  },
  {
    id: 'critically-damped',
    name: 'Critically Damped (Repeated Pole)',
    latexFormula: 'H(s) = \\frac{1}{(s + a)^2}',
    poles: [
      { re: -1.8, im: 0 },
      { re: -1.8, im: 0 },
    ],
    zeros: [],
    gain: 1.0,
    description: 'Double real pole on negative real axis: h(t) = t · e^{-at} · u(t)',
    defaultSidedness: 'causal',
    timeDomainExpression: 't * exp(-1.8 * t) * u(t)',
  },
  {
    id: 'bandpass-rlc',
    name: '2nd-Order Bandpass (RLC)',
    latexFormula: 'H(s) = \\frac{2\\zeta\\omega_n s}{s^2 + 2\\zeta\\omega_n s + \\omega_n^2}',
    poles: [
      { re: -0.8, im: 2.5 },
      { re: -0.8, im: -2.5 },
    ],
    zeros: [{ re: 0, im: 0 }],
    gain: 1.6,
    description: 'Zero at origin blocks DC; tuned resonant peak around ω_n',
    defaultSidedness: 'causal',
    timeDomainExpression: 'exp(-0.8 * t) * cos(2.5 * t) * u(t)',
  },
  {
    id: 'butterworth-highpass',
    name: 'High-Pass Transfer Function',
    latexFormula: 'H(s) = \\frac{s^2}{s^2 + \\sqrt{2}s + 1}',
    poles: [
      { re: -0.707, im: 0.707 },
      { re: -0.707, im: -0.707 },
    ],
    zeros: [
      { re: 0, im: 0 },
      { re: 0, im: 0 },
    ],
    gain: 1.0,
    description: 'Double zero at origin s=0 with flat high-frequency passband',
    defaultSidedness: 'causal',
    timeDomainExpression: 'exp(-0.707 * t) * sin(0.707 * t) * u(t)',
  },
  {
    id: 'unstable-rhp',
    name: 'Unstable Right-Half Plane Pole',
    latexFormula: 'H(s) = \\frac{1}{s - 1.2}',
    poles: [{ re: 1.2, im: 0 }],
    zeros: [],
    gain: 1.0,
    description: 'Pole in RHP (σ > 0). If causal, impulse response explodes exponentially!',
    defaultSidedness: 'causal',
    timeDomainExpression: 'exp(1.2 * t) * u(t)',
  },
  {
    id: 'bilateral-decay',
    name: 'Bilateral Double-Sided Pulse',
    latexFormula: 'x(t) = e^{-2|t|} \\longleftrightarrow X(s) = \\frac{4}{4 - s^2}',
    poles: [
      { re: -2.0, im: 0 },
      { re: 2.0, im: 0 },
    ],
    zeros: [],
    gain: 4.0,
    description: 'Two-sided signal: ROC is a vertical strip -2 < Re{s} < +2',
    defaultSidedness: 'bilateral',
    timeDomainExpression: 'exp(-2 * abs(t))',
  },
];

const TIME_FUNCTION_PRESETS: PresetItem[] = [
  {
    label: 'Exponential Decay',
    expression: 'exp(-1.5 * t) * u(t)',
    description: 'F(s) = 1 / (s + 1.5), ROC: Re{s} > -1.5',
  },
  {
    label: 'Damped Sine Wave',
    expression: 'exp(-0.6 * t) * sin(2.5 * t) * u(t)',
    description: 'F(s) = 2.5 / ((s + 0.6)^2 + 2.5^2)',
  },
  {
    label: 'Critically Damped Pulse',
    expression: 't * exp(-2 * t) * u(t)',
    description: 'F(s) = 1 / (s + 2)^2, double pole at s = -2',
  },
  {
    label: 'Rectangular Window',
    expression: 'rect(t - 1)',
    description: 'F(s) = (1 - exp(-2s)) / s',
  },
  {
    label: 'Damped Cosine Wave',
    expression: 'exp(-0.8 * t) * cos(3 * t) * u(t)',
    description: 'F(s) = (s + 0.8) / ((s + 0.8)^2 + 3^2)',
  },
  {
    label: 'Bilateral Exponential',
    expression: 'exp(-2 * abs(t))',
    description: 'F(s) = 4 / (4 - s^2), ROC: -2 < Re{s} < +2',
  },
];

export default function LaplaceWorkbench({
  isRunning = true,
  speedMultiplier = 1,
  simTime = 0,
}: Props) {
  // Input mode: 'time-domain' or 'transfer-function'
  const [inputMode, setInputMode] = useState<'time-domain' | 'transfer-function'>('time-domain');

  // Time-domain function input state with interactive interval
  const [timeExprStr, setTimeExprStr] = useState<string>('exp(-0.6 * t) * sin(2.5 * t) * u(t)');
  const [timeTStart, setTimeTStart] = useState<number>(0.0);
  const [timeTEnd, setTimeTEnd] = useState<number>(8.0);
  const [timePeriodicityMode, setTimePeriodicityMode] = useState<PeriodicityMode>('aperiodic');

  // Transfer function mode state: custom rational formula or parametric presets
  const [tfSubMode, setTfSubMode] = useState<'custom' | 'presets' | 'resonator'>('custom');
  const [customTfStr, setCustomTfStr] = useState<string>('(s + 2) / (s^2 + 4*s + 13)');
  const [selectedPresetId, setSelectedPresetId] = useState<string>('second-order-underdamped');
  const [sidedness, setSidedness] = useState<'causal' | 'anti-causal' | 'bilateral'>('causal');
  const [dampingRatio, setDampingRatio] = useState<number>(0.3);
  const [naturalFreq, setNaturalFreq] = useState<number>(3.0);

  // Common UI state
  const [show3D, setShow3D] = useState<boolean>(false);
  const [timeHorizon, setTimeHorizon] = useState<number>(8.0);

  // Compile time-domain function
  const compiledTimeFn = useMemo(() => {
    return compileMathExpression(timeExprStr);
  }, [timeExprStr]);

  // Compute exact Laplace transform output formula from user's function BEFORE visualizing
  const symbolicLaplace = useMemo(() => {
    return solveSymbolicLaplace(timeExprStr);
  }, [timeExprStr]);

  // Compute unified rational Laplace transform from custom H(s) formula
  const unifiedCustomLaplace = useMemo(() => {
    return computeUnifiedLaplace(customTfStr);
  }, [customTfStr]);

  const activePreset = LAPLACE_PRESETS.find((p) => p.id === selectedPresetId) || LAPLACE_PRESETS[0];

  // Derive dynamic poles, zeros, gain, and formula based on active mode
  const {
    currentPoles,
    currentZeros,
    currentGain,
    outputFormulaDisplay,
    activeDescription,
    activeROC,
    inverseFormulaDisplay,
  } = useMemo(() => {
    if (inputMode === 'time-domain') {
      return {
        currentPoles: symbolicLaplace.poles,
        currentZeros: symbolicLaplace.zeros,
        currentGain: symbolicLaplace.gain,
        outputFormulaDisplay: symbolicLaplace.outputLatex,
        activeDescription: symbolicLaplace.propertiesLatex,
        activeROC: symbolicLaplace.roc,
        inverseFormulaDisplay: `f(t) = ${timeExprStr}`,
      };
    }

    // Transfer function mode: Custom H(s) formula powered by UnifiedMathEngine
    if (tfSubMode === 'custom') {
      return {
        currentPoles: unifiedCustomLaplace.poles,
        currentZeros: unifiedCustomLaplace.zeros,
        currentGain: unifiedCustomLaplace.gain,
        outputFormulaDisplay: unifiedCustomLaplace.outputLatex,
        activeDescription: `${unifiedCustomLaplace.propertiesLatex} · ${unifiedCustomLaplace.stabilityStatus}`,
        activeROC: unifiedCustomLaplace.roc,
        inverseFormulaDisplay: unifiedCustomLaplace.inverseLatex,
      };
    }

    // Resonator parametric tuning
    if (tfSubMode === 'resonator' || selectedPresetId === 'second-order-underdamped') {
      const wn = naturalFreq;
      const zeta = dampingRatio;
      const sigma = -zeta * wn;
      const wd = wn * Math.sqrt(Math.max(0, 1 - zeta * zeta));
      const poles: ComplexNumber[] = [
        { re: sigma, im: wd },
        { re: sigma, im: -wd },
      ];
      const roc = determineLaplaceROC(poles, sidedness);

      return {
        currentPoles: poles,
        currentZeros: [],
        currentGain: wn * wn,
        outputFormulaDisplay: `H(s) = \\frac{${(wn * wn).toFixed(1)}}{s^2 + ${(2 * zeta * wn).toFixed(2)}s + ${(wn * wn).toFixed(1)}}`,
        activeDescription: `Poles: s_{1,2} = ${sigma.toFixed(2)} \\pm j${wd.toFixed(2)}, \\quad \\omega_n = ${wn.toFixed(1)} \\text{ rad/s}, \\quad \\zeta = ${zeta.toFixed(2)}`,
        activeROC: roc,
        inverseFormulaDisplay: `h(t) = \\frac{${wn.toFixed(1)}}{\\sqrt{1-\\zeta^2}} e^{-${(zeta * wn).toFixed(2)}t} \\sin(${wd.toFixed(2)}t) u(t)`,
      };
    }

    const roc = determineLaplaceROC(activePreset!.poles, sidedness);
    return {
      currentPoles: activePreset!.poles,
      currentZeros: activePreset!.zeros,
      currentGain: activePreset!.gain,
      outputFormulaDisplay: activePreset!.latexFormula,
      activeDescription: activePreset!.description,
      activeROC: roc,
      inverseFormulaDisplay: `h(t) = ${activePreset!.timeDomainExpression}`,
    };
  }, [
    inputMode,
    symbolicLaplace,
    timeExprStr,
    tfSubMode,
    unifiedCustomLaplace,
    selectedPresetId,
    naturalFreq,
    dampingRatio,
    sidedness,
    activePreset,
  ]);

  // Frequency response along jw axis (s = jw)
  const freqResponse = useMemo(() => {
    const numPoints = 160;
    const wMax = 12.0;
    const omegaVals: number[] = [];
    const magVals: number[] = [];
    const phaseVals: number[] = [];

    for (let i = 0; i < numPoints; i++) {
      const w = -wMax + (2 * wMax * i) / (numPoints - 1);
      omegaVals.push(w);
      const res = evaluateSPlaneTransferFunction(currentPoles, currentZeros, currentGain, { re: 0, im: w });
      magVals.push(res.magnitude);
      phaseVals.push(res.phase);
    }

    return { omegaVals, magVals, phaseVals };
  }, [currentPoles, currentZeros, currentGain]);

  // Time domain response: evaluates user's exact function or simulates rational H(s) via RK4
  const timeResponse = useMemo(() => {
    const numPoints = 240;
    const tMax = timeHorizon;
    const tVals: number[] = [];
    const dt = tMax / (numPoints - 1);
    for (let i = 0; i < numPoints; i++) {
      tVals.push(i * dt);
    }

    if (inputMode === 'time-domain') {
      const impulseVals: number[] = [];
      const stepVals: number[] = [];
      let runningStep = 0;
      for (let i = 0; i < numPoints; i++) {
        const t = tVals[i]!;
        const val = compiledTimeFn.evalAt({ t, n: i });
        impulseVals.push(val);
        runningStep += val * dt;
        stepVals.push(runningStep);
      }
      return { tVals, impulseVals, stepVals };
    }

    // In custom transfer function mode: use RK4 simulation of controllable canonical form
    if (tfSubMode === 'custom') {
      const rat = parseRationalTransferFunction(customTfStr, 's');
      if (rat && rat.denCoeffs.length > 1) {
        const impulseVals = simulateContinuousRationalImpulse(rat.numCoeffs, rat.denCoeffs, tVals);
        const stepVals = simulateContinuousRationalStep(rat.numCoeffs, rat.denCoeffs, tVals);
        return { tVals, impulseVals, stepVals };
      }
    }

    const wn = naturalFreq;
    const zeta = dampingRatio;
    const impulseVals: number[] = [];
    const stepVals: number[] = [];

    for (let i = 0; i < numPoints; i++) {
      const t = tVals[i]!;

      if (tfSubMode === 'resonator' || selectedPresetId === 'second-order-underdamped') {
        if (sidedness === 'causal') {
          const wd = wn * Math.sqrt(Math.max(0.01, 1 - zeta * zeta));
          const val = (wn / Math.sqrt(1 - zeta * zeta)) * Math.exp(-zeta * wn * t) * Math.sin(wd * t);
          impulseVals.push(val);
          const stepVal =
            1 - Math.exp(-zeta * wn * t) * (Math.cos(wd * t) + (zeta / Math.sqrt(1 - zeta * zeta)) * Math.sin(wd * t));
          stepVals.push(stepVal);
        } else {
          impulseVals.push(0);
          stepVals.push(0);
        }
      } else if (selectedPresetId === 'bilateral-decay') {
        const val = Math.exp(-2 * Math.abs(t - 2));
        impulseVals.push(val);
        stepVals.push(0);
      } else if (currentPoles.length > 0) {
        const p0 = currentPoles[0]!;
        const val = Math.exp(p0.re * t) * Math.cos(p0.im * t);
        impulseVals.push(sidedness === 'causal' ? val : 0);
        stepVals.push(sidedness === 'causal' ? 1 - Math.exp(p0.re * t) : 0);
      } else {
        impulseVals.push(0);
        stepVals.push(0);
      }
    }

    return { tVals, impulseVals, stepVals };
  }, [
    inputMode,
    compiledTimeFn,
    tfSubMode,
    customTfStr,
    currentPoles,
    selectedPresetId,
    sidedness,
    naturalFreq,
    dampingRatio,
    timeHorizon,
  ]);

  return (
    <div className="space-y-6 animate-fade-in font-sans">
      {/* 1. Function Input Card */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-xs space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div>
            <h3 className="font-bold text-base text-[#0F172A] flex items-center gap-2">
              <span>Laplace Transform & Complex s-Plane Analyzer</span>
              <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                <KatexMath math="s = \sigma + j\omega" />
              </span>
            </h3>
            <p className="text-xs text-slate-500">
              Transform custom time-domain functions f(t) or configure s-domain transfer functions H(s) with live output formulas.
            </p>
          </div>

          {/* Mode Switcher */}
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-xl border border-slate-200 text-xs font-mono">
              <button
                type="button"
                onClick={() => setInputMode('time-domain')}
                className={`px-3 py-1.5 rounded-lg transition-all font-semibold ${
                  inputMode === 'time-domain'
                    ? 'bg-white text-black font-bold shadow-2xs'
                    : 'text-slate-600 hover:text-black'
                }`}
              >
                f(t) Function Input
              </button>
              <button
                type="button"
                onClick={() => setInputMode('transfer-function')}
                className={`px-3 py-1.5 rounded-lg transition-all font-semibold ${
                  inputMode === 'transfer-function'
                    ? 'bg-white text-black font-bold shadow-2xs'
                    : 'text-slate-600 hover:text-black'
                }`}
              >
                H(s) Transfer System
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShow3D(!show3D)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all border ${
                show3D
                  ? 'bg-[#0F172A] text-[#C6FF33] border-black shadow-xs'
                  : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-200'
              }`}
            >
              <Rotate3D className="w-3.5 h-3.5" />
              <span>{show3D ? '2D Projection' : '3D |H(s)| Surface'}</span>
            </button>
          </div>
        </div>

        {/* TIME-DOMAIN FUNCTION INPUT STUDIO */}
        {inputMode === 'time-domain' ? (
          <div className="space-y-4">
            <FunctionStudio
              value={timeExprStr}
              onChange={setTimeExprStr}
              tStart={timeTStart}
              tEnd={timeTEnd}
              onRegionChange={(newStart, newEnd) => {
                setTimeTStart(newStart);
                setTimeTEnd(newEnd);
                setTimeHorizon(Math.max(2.0, newEnd - newStart));
              }}
              periodicityMode={timePeriodicityMode}
              onPeriodicityModeChange={setTimePeriodicityMode}
              presets={TIME_FUNCTION_PRESETS}
              variableName="t"
              placeholder="exp(-0.6 * t) * sin(2.5 * t) * u(t)"
              label="Time-Domain Function f(t) & Integration Interval Studio"
            />
          </div>
        ) : (
          /* TRANSFER FUNCTION INPUT & PRESETS */
          <div className="space-y-4">
            {/* Sub-mode selector */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
              <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider font-mono">
                Transfer Function Input Mode:
              </span>
              <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg text-xs font-mono">
                <button
                  type="button"
                  onClick={() => setTfSubMode('custom')}
                  className={`px-2.5 py-1 rounded-md transition-all font-semibold ${
                    tfSubMode === 'custom' ? 'bg-white text-black font-bold shadow-2xs' : 'text-slate-600 hover:text-black'
                  }`}
                >
                  Custom H(s) Rational Formula
                </button>
                <button
                  type="button"
                  onClick={() => setTfSubMode('resonator')}
                  className={`px-2.5 py-1 rounded-md transition-all font-semibold ${
                    tfSubMode === 'resonator' ? 'bg-white text-black font-bold shadow-2xs' : 'text-slate-600 hover:text-black'
                  }`}
                >
                  Resonator (ζ, ω_n)
                </button>
                <button
                  type="button"
                  onClick={() => setTfSubMode('presets')}
                  className={`px-2.5 py-1 rounded-md transition-all font-semibold ${
                    tfSubMode === 'presets' ? 'bg-white text-black font-bold shadow-2xs' : 'text-slate-600 hover:text-black'
                  }`}
                >
                  Textbook Presets
                </button>
              </div>
            </div>

            {tfSubMode === 'custom' && (
              <div className="space-y-3 bg-slate-50 p-4 rounded-xl border border-slate-200">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <label htmlFor="custom-hs-input" className="text-xs font-bold font-mono text-slate-700">
                    Rational Transfer Function H(s) = N(s) / D(s):
                  </label>
                  <span className="text-[11px] font-mono text-slate-500">
                    Solved dynamically via Durand-Kerner polynomial root finding & RK4
                  </span>
                </div>
                <div className="flex gap-2">
                  <input
                    id="custom-hs-input"
                    type="text"
                    value={customTfStr}
                    onChange={(e) => setCustomTfStr(e.target.value)}
                    placeholder="(s + 2) / (s^2 + 4s + 13)"
                    className="flex-1 px-3.5 py-2 font-mono text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0F172A]"
                  />
                </div>
                {/* Quick preset chips */}
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <span className="text-[10px] font-mono font-bold text-slate-400 uppercase">Quick Systems:</span>
                  {[
                    { label: '2nd-Order Resonator', expr: '(s + 2) / (s^2 + 4*s + 13)' },
                    { label: 'Overdamped Real Poles', expr: '10 / (s^2 + 3*s + 2)' },
                    { label: 'Critically Damped', expr: '1 / (s^2 + 4*s + 4)' },
                    { label: 'Undamped Sine (jω poles)', expr: 's / (s^2 + 9)' },
                    { label: 'Butterworth Highpass', expr: '(s^2 + 1) / (s^2 + 1.414*s + 1)' },
                    { label: 'Unstable RHP Pole', expr: '1 / (s - 1.2)' },
                  ].map((chip) => (
                    <button
                      key={chip.label}
                      type="button"
                      onClick={() => setCustomTfStr(chip.expr)}
                      className={`px-2 py-0.5 rounded-md text-[11px] font-mono transition-all border ${
                        customTfStr === chip.expr
                          ? 'bg-[#C6FF33] text-black font-bold border-black/20'
                          : 'bg-white hover:bg-slate-100 text-slate-600 border-slate-200'
                      }`}
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {tfSubMode === 'presets' && (
              <div className="space-y-2">
                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider font-mono">
                  Select Canonical Transfer Function H(s):
                </span>
                <div className="flex flex-wrap gap-2">
                  {LAPLACE_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        setSelectedPresetId(preset.id);
                        setSidedness(preset.defaultSidedness);
                        setCustomTfStr(preset.latexFormula.replace(/.*=/, '').trim());
                      }}
                      className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-all border ${
                        selectedPresetId === preset.id
                          ? 'bg-[#C6FF33] text-black font-bold border-black/20 shadow-2xs'
                          : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                      }`}
                    >
                      {preset.name}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Sliders and Controls */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3 border-t border-slate-100">
          {inputMode === 'transfer-function' && (tfSubMode === 'resonator' || selectedPresetId === 'second-order-underdamped') && (
            <>
              <div className="space-y-1">
                <div className="flex justify-between text-xs font-mono">
                  <span className="text-slate-600 font-bold">Damping Ratio (ζ)</span>
                  <span className="font-bold text-black">{dampingRatio.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  data-ai="damping ratio"
                  min="0.05"
                  max="0.95"
                  step="0.05"
                  value={dampingRatio}
                  onChange={(e) => setDampingRatio(parseFloat(e.target.value))}
                  className="w-full accent-[#0F172A] cursor-pointer"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-xs font-mono">
                  <span className="text-slate-600 font-bold">Natural Frequency (ω_n)</span>
                  <span className="font-bold text-black">{naturalFreq.toFixed(1)} rad/s</span>
                </div>
                <input
                  type="range"
                  data-ai="natural frequency" data-unit="rad/s"
                  min="1.0"
                  max="6.0"
                  step="0.5"
                  value={naturalFreq}
                  onChange={(e) => setNaturalFreq(parseFloat(e.target.value))}
                  className="w-full accent-[#0F172A] cursor-pointer"
                />
              </div>
            </>
          )}

          {/* Time Horizon Slider */}
          <div className="space-y-1">
            <div className="flex justify-between text-xs font-mono">
              <span className="text-slate-600 font-bold">Time Horizon (Span)</span>
              <span className="font-bold text-black">{timeHorizon.toFixed(1)} s</span>
            </div>
            <input
              type="range"
              data-ai="time horizon" data-unit="s"
              min="4.0"
              max="24.0"
              step="1.0"
              value={timeHorizon}
              onChange={(e) => setTimeHorizon(parseFloat(e.target.value))}
              className="w-full accent-[#0F172A] cursor-pointer"
            />
            <span className="text-[10px] font-mono text-slate-400">
              Drag to pan or inspect long-term transient settling
            </span>
          </div>
        </div>
      </div>

      {/* 3. COMPUTED OUTPUT FORMULA BEFORE VISUALIZING GRAPHS */}
      <div className="bg-white border-2 border-slate-300 rounded-2xl p-5 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 pb-3">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-[#C6FF33] text-black font-extrabold flex items-center justify-center text-xs shadow-2xs">
              <FileCode className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-sm text-[#0F172A]">
                Laplace Transform Output Formula & Inverse Pair
              </h3>
              <p className="text-xs text-slate-500 font-mono">
                Exact closed-form s-plane formulas and inverse Laplace h(t) computed dynamically by Unified Math Engine
              </p>
            </div>
          </div>

          <span className="px-2.5 py-1 rounded-full text-[11px] font-mono font-bold bg-emerald-50 text-emerald-800 border border-emerald-200 self-start sm:self-auto">
            {activeROC.isStable ? 'BIBO Stable' : 'Unstable System'}
          </span>
        </div>

        {/* Dynamic Formula Display Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {/* Main F(s) Formula */}
          <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 space-y-1.5 md:col-span-2">
            <span className="text-[10px] font-mono font-bold text-slate-500 uppercase tracking-wider block">
              Transformed Laplace Equation F(s) = L&#123;f(t)&#125; or H(s):
            </span>
            <div className="bg-white p-2.5 rounded-lg border border-slate-200 shadow-2xs overflow-x-auto text-base text-[#0F172A]">
              <KatexMath math={outputFormulaDisplay} block />
            </div>
            <div className="bg-white/80 p-2 rounded-lg border border-slate-200 text-xs font-mono text-slate-700">
              <span className="font-bold text-slate-500">Inverse Transform: </span>
              <KatexMath math={inverseFormulaDisplay} />
            </div>
            <p className="text-xs text-slate-600 font-mono">
              <KatexMath math={activeDescription} />
            </p>
          </div>

          {/* Region of Convergence & Stability */}
          <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 space-y-1.5 flex flex-col justify-between">
            <div>
              <span className="text-[10px] font-mono font-bold text-slate-500 uppercase tracking-wider block">
                Region of Convergence (ROC):
              </span>
              <div className="bg-white p-2 rounded-lg border border-slate-200 text-sm font-bold text-slate-800">
                <KatexMath math={activeROC.description} />
              </div>
            </div>
            <div className="text-[11px] font-mono text-slate-600 bg-white/70 p-2 rounded border border-slate-200">
              <span>Stability: </span>
              <strong className={activeROC.isStable ? 'text-emerald-700' : 'text-rose-600'}>
                {activeROC.isStable ? 'Stable (jω inside ROC)' : 'Unstable (jω not in ROC)'}
              </strong>
            </div>
          </div>
        </div>
      </div>

      {/* 4. VISUALIZATION OF TRANSFORMED INPUT: TIME DOMAIN f(t) & STEP RESPONSE */}
      <div className="bg-white border-2 border-slate-300 rounded-2xl p-4 sm:p-5 shadow-xs space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-3 h-3 rounded-full bg-[#2563EB]" />
            <h3 className="font-bold text-sm text-[#0F172A] uppercase tracking-wider">
              Time-Domain Function f(t) & Step Response s(t)
            </h3>
          </div>
          <span className="text-xs font-mono text-slate-500 bg-slate-100 px-2.5 py-0.5 rounded-full border border-slate-200">
            Drag to pan · Scroll wheel to zoom · Snapping coordinate cursor
          </span>
        </div>

        <SignalPlot
          xValues={timeResponse.tVals}
          yValues={timeResponse.impulseVals}
          secondaryYValues={timeResponse.stepVals}
          title="Physical System Time Response f(t) and Running Step Response s(t)"
          subtitle={`Duration: [0, ${timeHorizon}s], Evaluated live from your input`}
          color="#2563EB"
          secondaryColor="#10B981"
          legendPrimary="Input Function f(t)"
          legendSecondary="Step Response s(t)"
          xLabel="Time t (s)"
          height={190}
          simTime={simTime}
        />
      </div>

      {/* 5. VISUALIZATION OF S-PLANE POLE-ZERO & FREQUENCY RESPONSE */}
      {show3D ? (
        <div className="space-y-2">
          <ThreeTransformSurface
            plane="s"
            poles={currentPoles}
            zeros={currentZeros}
            gain={currentGain}
            isRunning={isRunning}
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* S-Plane Pole-Zero Diagram with ROC */}
          <div className="lg:col-span-1">
            <PoleZeroPlot
              plane="s"
              poles={currentPoles}
              zeros={currentZeros}
              roc={activeROC}
              title="Complex s-Plane (Poles, Zeros & ROC)"
              size={290}
            />
          </div>

          {/* Frequency Response along jw axis */}
          <div className="lg:col-span-2">
            <SignalPlot
              xValues={freqResponse.omegaVals}
              yValues={freqResponse.magVals}
              title="Fourier Frequency Response along jω Axis: F(jω) = F(s)|_{s=jω}"
              subtitle={
                activeROC.containsBoundary
                  ? 'Fourier Transform exists (imaginary axis jω is inside ROC)'
                  : 'Fourier Transform diverges (imaginary axis jω outside ROC)'
              }
              color="#7C3AED"
              legendPrimary="Magnitude |F(jω)|"
              xLabel="Frequency ω (rad/s)"
              height={220}
              simTime={simTime}
            />
          </div>
        </div>
      )}

      {/* Mathematical Formulations Card */}
      <MathFormulations module="laplace-transform" />
    </div>
  );
}
