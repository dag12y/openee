/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo } from 'react';
import PoleZeroPlot from './PoleZeroPlot';
import SignalPlot from './SignalPlot';
import MathFormulations from './MathFormulations';
import ThreeTransformSurface from './ThreeTransformSurface';
import KatexMath from './KatexMath';
import { ComplexNumber, ROCDefinition } from './types';
import { determineZROC, evaluateZPlaneTransferFunction } from './mathTransforms';
import {
  computeUnifiedZ,
  parseRationalTransferFunction,
  simulateRationalImpulseResponse,
} from '../../math/UnifiedMathEngine';
import {
  Rotate3D,
  Sliders,
  Sparkles,
  ShieldCheck,
  TrendingUp,
  Info,
  CircleDot,
  FileCode,
} from 'lucide-react';

interface Props {
  isRunning?: boolean;
  speedMultiplier?: number;
  simTime?: number;
}

interface ZPreset {
  id: string;
  name: string;
  formula: string;
  differenceEq: string;
  poles: ComplexNumber[];
  zeros: ComplexNumber[];
  gain: number;
  description: string;
  defaultSidedness: 'causal' | 'anti-causal' | 'bilateral';
}

const Z_PRESETS: ZPreset[] = [
  {
    id: 'resonator-iir',
    name: '2nd-Order Resonant IIR Filter',
    formula: 'H(z) = 1 / (1 - 2r cos(θ) z⁻¹ + r² z⁻²)',
    differenceEq: 'y[n] = 2r cos(θ) y[n-1] - r² y[n-2] + x[n]',
    poles: [
      { re: 0.8 * Math.cos(Math.PI / 4), im: 0.8 * Math.sin(Math.PI / 4) },
      { re: 0.8 * Math.cos(-Math.PI / 4), im: 0.8 * Math.sin(-Math.PI / 4) },
    ],
    zeros: [
      { re: 0, im: 0 },
      { re: 0, im: 0 },
    ],
    gain: 1.0,
    description: 'Narrowband discrete resonator at frequency Ω₀ = θ = π/4',
    defaultSidedness: 'causal',
  },
  {
    id: 'exp-decay-single',
    name: 'Exponential Sequence aⁿ u[n]',
    formula: 'X(z) = 1 / (1 - a z⁻¹) = z / (z - a)',
    differenceEq: 'y[n] = a · y[n-1] + x[n]',
    poles: [{ re: 0.75, im: 0 }],
    zeros: [{ re: 0, im: 0 }],
    gain: 1.0,
    description: 'Decaying causal sequence with real pole at z = a = 0.75',
    defaultSidedness: 'causal',
  },
  {
    id: 'moving-average-fir',
    name: '4-Point Moving Average (FIR Filter)',
    formula: 'H(z) = 0.25 (1 + z⁻¹ + z⁻² + z⁻³)',
    differenceEq: 'y[n] = 0.25 (x[n] + x[n-1] + x[n-2] + x[n-3])',
    poles: [
      { re: 0, im: 0 },
      { re: 0, im: 0 },
      { re: 0, im: 0 },
    ],
    zeros: [
      { re: -1, im: 0 },
      { re: 0, im: 1 },
      { re: 0, im: -1 },
    ],
    gain: 0.25,
    description: 'FIR Filter: all poles at the origin z = 0, always unconditionally stable!',
    defaultSidedness: 'causal',
  },
  {
    id: 'unstable-outside-circle',
    name: 'Unstable Filter (Pole Outside Unit Circle)',
    formula: 'H(z) = z / (z - 1.25)',
    differenceEq: 'y[n] = 1.25 y[n-1] + x[n]',
    poles: [{ re: 1.25, im: 0 }],
    zeros: [{ re: 0, im: 0 }],
    gain: 1.0,
    description: 'Pole radius |p| = 1.25 > 1. If causal, impulse response grows without bound!',
    defaultSidedness: 'causal',
  },
  {
    id: 'anti-causal-sequence',
    name: 'Anti-Causal Sequence -aⁿ u[-n-1]',
    formula: 'X(z) = z / (z - a), ROC: |z| < |a|',
    differenceEq: 'x[n] = -aⁿ for n ≤ -1',
    poles: [{ re: 1.4, im: 0 }],
    zeros: [{ re: 0, im: 0 }],
    gain: 1.0,
    description: 'Interior ROC |z| < 1.4 includes the unit circle, making it stable!',
    defaultSidedness: 'anti-causal',
  },
  {
    id: 'bilateral-annulus',
    name: 'Bilateral Sequence (Ring ROC)',
    formula: 'x[n] = (0.5)ⁿ u[n] + (1.5)ⁿ u[-n-1]',
    differenceEq: 'Two-sided infinite duration sequence',
    poles: [
      { re: 0.5, im: 0 },
      { re: 1.5, im: 0 },
    ],
    zeros: [{ re: 0, im: 0 }],
    gain: 1.0,
    description: 'Annular ROC 0.5 < |z| < 1.5 enclosing unit circle |z| = 1',
    defaultSidedness: 'bilateral',
  },
];

export default function ZTransformWorkbench({
  isRunning = true,
  speedMultiplier = 1,
  simTime = 0,
}: Props) {
  // Input mode: 'transfer-function' or 'sequence' or 'presets'
  const [inputMode, setInputMode] = useState<'transfer-function' | 'sequence' | 'presets'>('transfer-function');
  const [customHzStr, setCustomHzStr] = useState<string>('(z + 1) / (z^2 - 1.2*z + 0.72)');
  const [customSeqStr, setCustomSeqStr] = useState<string>('(0.8)^n * u[n]');

  const [selectedPresetId, setSelectedPresetId] = useState<string>('resonator-iir');
  const [sidedness, setSidedness] = useState<'causal' | 'anti-causal' | 'bilateral'>('causal');
  const [show3D, setShow3D] = useState<boolean>(false);
  const [poleRadius, setPoleRadius] = useState<number>(0.85);
  const [poleAngle, setPoleAngle] = useState<number>(0.25); // in fraction of pi: 0.25 = pi/4
  const [sequenceLength, setSequenceLength] = useState<number>(36); // allows seeing beyond what is shown (up to 60)

  const activePreset = Z_PRESETS.find((p) => p.id === selectedPresetId) || Z_PRESETS[0];

  // Compute unified Z transform from custom H(z) or custom sequence x[n]
  const unifiedZResult = useMemo(() => {
    if (inputMode === 'transfer-function') {
      return computeUnifiedZ(customHzStr);
    }
    if (inputMode === 'sequence') {
      return computeUnifiedZ(customSeqStr);
    }
    return computeUnifiedZ(activePreset!.formula);
  }, [inputMode, customHzStr, customSeqStr, activePreset]);

  // Derive dynamic poles, zeros, gain, and formula based on active mode
  const { currentPoles, currentZeros, currentGain, formulaDisplay, differenceEqDisplay, activeROC } = useMemo(() => {
    if (inputMode === 'transfer-function') {
      return {
        currentPoles: unifiedZResult.poles,
        currentZeros: unifiedZResult.zeros,
        currentGain: unifiedZResult.gain,
        formulaDisplay: unifiedZResult.outputLatex,
        differenceEqDisplay: unifiedZResult.differenceEqLatex,
        activeROC: unifiedZResult.roc,
      };
    }

    if (inputMode === 'sequence') {
      return {
        currentPoles: unifiedZResult.poles,
        currentZeros: unifiedZResult.zeros,
        currentGain: unifiedZResult.gain,
        formulaDisplay: unifiedZResult.outputLatex,
        differenceEqDisplay: unifiedZResult.differenceEqLatex,
        activeROC: unifiedZResult.roc,
      };
    }

    if (selectedPresetId === 'resonator-iir') {
      const r = poleRadius;
      const theta = poleAngle * Math.PI;
      const poles: ComplexNumber[] = [
        { re: r * Math.cos(theta), im: r * Math.sin(theta) },
        { re: r * Math.cos(-theta), im: r * Math.sin(-theta) },
      ];
      const roc = determineZROC(poles, sidedness);
      return {
        currentPoles: poles,
        currentZeros: activePreset!.zeros,
        currentGain: 1.0,
        formulaDisplay: `H(z) = 1 / (1 - ${(2 * r * Math.cos(theta)).toFixed(3)} z⁻¹ + ${(r * r).toFixed(3)} z⁻²)`,
        differenceEqDisplay: `y[n] = ${(2 * r * Math.cos(theta)).toFixed(2)} y[n-1] - ${(r * r).toFixed(2)} y[n-2] + x[n]`,
        activeROC: roc,
      };
    }
    if (selectedPresetId === 'exp-decay-single') {
      const a = poleRadius;
      const roc = determineZROC([{ re: a, im: 0 }], sidedness);
      return {
        currentPoles: [{ re: a, im: 0 }],
        currentZeros: [{ re: 0, im: 0 }],
        currentGain: 1.0,
        formulaDisplay: `X(z) = z / (z - ${a.toFixed(2)})`,
        differenceEqDisplay: `y[n] = ${a.toFixed(2)} y[n-1] + x[n]`,
        activeROC: roc,
      };
    }
    const roc = determineZROC(activePreset!.poles, sidedness);
    return {
      currentPoles: activePreset!.poles,
      currentZeros: activePreset!.zeros,
      currentGain: activePreset!.gain,
      formulaDisplay: activePreset!.formula,
      differenceEqDisplay: activePreset!.differenceEq,
      activeROC: roc,
    };
  }, [inputMode, unifiedZResult, selectedPresetId, poleRadius, poleAngle, sidedness, activePreset]);

  // Determine Z-plane Region of Convergence (ROC)
  const roc = useMemo(() => {
    if (inputMode === 'transfer-function' || inputMode === 'sequence') {
      return unifiedZResult.roc;
    }
    return determineZROC(currentPoles, sidedness);
  }, [inputMode, unifiedZResult, currentPoles, sidedness]);

  // Discrete-Time Frequency Response H(e^{jΩ}) around unit circle
  const dtftResponse = useMemo(() => {
    const numPoints = 160;
    const omegaVals: number[] = [];
    const magVals: number[] = [];

    for (let i = 0; i < numPoints; i++) {
      const w = -Math.PI + (2 * Math.PI * i) / (numPoints - 1);
      omegaVals.push(w);
      // Evaluate z on unit circle z = e^{j*w} = cos(w) + j*sin(w)
      const res = evaluateZPlaneTransferFunction(currentPoles, currentZeros, currentGain, {
        re: Math.cos(w),
        im: Math.sin(w),
      });
      magVals.push(res.magnitude);
    }

    return { omegaVals, magVals };
  }, [currentPoles, currentZeros, currentGain]);

  // Discrete Impulse Response h[n] across sequenceLength (powered by simulateRationalImpulseResponse or analytical formulas)
  const sequenceData = useMemo(() => {
    const N = sequenceLength;
    const nVals: number[] = [];
    let hVals: number[] = [];

    if (inputMode === 'transfer-function') {
      const rat = parseRationalTransferFunction(customHzStr, 'z');
      if (rat && rat.denCoeffs.length > 1) {
        hVals = simulateRationalImpulseResponse(rat.numCoeffs, rat.denCoeffs, N);
      } else {
        hVals = new Array(N).fill(0);
        hVals[0] = 1;
      }
    } else if (inputMode === 'sequence') {
      // Evaluate custom sequence expression across n = 0..N-1
      hVals = new Array(N).fill(0);
      const cleanSeq = customSeqStr.toLowerCase();
      for (let n = 0; n < N; n++) {
        if (cleanSeq.includes('^n')) {
          const match = cleanSeq.match(/\(([0-9.-]+)\)\^n|([0-9.]+)\^n/);
          const a = match ? parseFloat(match[1] ?? match[2] ?? '0.8') : 0.8;
          hVals[n] = Math.pow(a, n);
        } else if (cleanSeq.includes('n*') || cleanSeq.includes('n·')) {
          hVals[n] = n * Math.pow(0.6, n);
        } else {
          hVals[n] = n === 0 ? 1 : 0;
        }
      }
    } else {
      const r = poleRadius;
      const theta = poleAngle * Math.PI;

      for (let n = 0; n < N; n++) {
        if (selectedPresetId === 'resonator-iir') {
          if (sidedness === 'causal') {
            const val = theta !== 0 ? Math.pow(r, n) * (Math.sin((n + 1) * theta) / Math.sin(theta)) : (n + 1) * Math.pow(r, n);
            hVals.push(val);
          } else {
            hVals.push(0);
          }
        } else if (selectedPresetId === 'exp-decay-single') {
          hVals.push(sidedness === 'causal' ? Math.pow(r, n) : 0);
        } else if (selectedPresetId === 'moving-average-fir') {
          hVals.push(n < 4 ? 0.25 : 0);
        } else if (selectedPresetId === 'unstable-outside-circle') {
          hVals.push(sidedness === 'causal' ? Math.pow(1.25, n) : 0);
        } else {
          hVals.push(Math.pow(0.7, n) * Math.cos(0.5 * n));
        }
      }
    }

    for (let n = 0; n < N; n++) {
      nVals.push(n);
    }

    return { nVals, hVals };
  }, [inputMode, customHzStr, customSeqStr, selectedPresetId, poleRadius, poleAngle, sidedness, sequenceLength]);

  // Moving stem sample cursor based on simulation time
  const animatedSampleIndex = useMemo(() => {
    return Math.floor((simTime * 3) % sequenceLength);
  }, [simTime, sequenceLength]);

  return (
    <div className="space-y-6 animate-fade-in">
      {/* 1. Preset Transfer Functions Bar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h3 className="font-bold text-base text-[#0F172A] flex items-center gap-2">
              <span>Z-Transform & Complex z-Plane Analyzer</span>
              <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                z = r · e^{'{jΩ}'}
              </span>
            </h3>
            <p className="text-xs text-slate-500">
              Discrete-time sequence analysis, unit circle |z|=1, poles/zeros, and DTFT frequency response.
            </p>
          </div>

          <div className="flex items-center gap-2">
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
              <span>{show3D ? '2D Projection' : '3D |H(z)| Surface'}</span>
            </button>
          </div>
        </div>

        {/* Mode Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-xl text-xs font-mono">
            <button
              type="button"
              onClick={() => setInputMode('transfer-function')}
              className={`px-3 py-1.5 rounded-lg transition-all font-semibold ${
                inputMode === 'transfer-function' ? 'bg-white text-black font-bold shadow-2xs' : 'text-slate-600 hover:text-black'
              }`}
            >
              Custom H(z) Transfer System
            </button>
            <button
              type="button"
              onClick={() => setInputMode('sequence')}
              className={`px-3 py-1.5 rounded-lg transition-all font-semibold ${
                inputMode === 'sequence' ? 'bg-white text-black font-bold shadow-2xs' : 'text-slate-600 hover:text-black'
              }`}
            >
              Custom Sequence x[n]
            </button>
            <button
              type="button"
              onClick={() => setInputMode('presets')}
              className={`px-3 py-1.5 rounded-lg transition-all font-semibold ${
                inputMode === 'presets' ? 'bg-white text-black font-bold shadow-2xs' : 'text-slate-600 hover:text-black'
              }`}
            >
              Textbook Presets & Poles
            </button>
          </div>
        </div>

        {/* Input Mode Panels */}
        {inputMode === 'transfer-function' && (
          <div className="space-y-3 bg-slate-50 p-4 rounded-xl border border-slate-200">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <label htmlFor="custom-hz-input" className="text-xs font-bold font-mono text-slate-700">
                Rational Transfer Function H(z) = B(z) / A(z):
              </label>
              <span className="text-[11px] font-mono text-slate-500">
                Solved dynamically via Durand-Kerner root solver & difference equations
              </span>
            </div>
            <input
              id="custom-hz-input"
              type="text"
              value={customHzStr}
              onChange={(e) => setCustomHzStr(e.target.value)}
              placeholder="(z + 1) / (z^2 - 1.2*z + 0.72)"
              className="w-full px-3.5 py-2 font-mono text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0F172A]"
            />
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className="text-[10px] font-mono font-bold text-slate-400 uppercase">Quick Systems:</span>
              {[
                { label: 'Resonant IIR', expr: '(z + 1) / (z^2 - 1.2*z + 0.72)' },
                { label: 'Moving Average FIR', expr: '0.25 * (1 + z^-1 + z^-2 + z^-3)' },
                { label: 'Exponential Filter', expr: 'z / (z - 0.75)' },
                { label: 'Unstable Pole', expr: 'z / (z - 1.25)' },
              ].map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  onClick={() => setCustomHzStr(chip.expr)}
                  className={`px-2 py-0.5 rounded-md text-[11px] font-mono transition-all border ${
                    customHzStr === chip.expr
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

        {inputMode === 'sequence' && (
          <div className="space-y-3 bg-slate-50 p-4 rounded-xl border border-slate-200">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <label htmlFor="custom-seq-input" className="text-xs font-bold font-mono text-slate-700">
                Discrete Sequence x[n]:
              </label>
              <span className="text-[11px] font-mono text-slate-500">
                Evaluates z-transform and spectrum of custom discrete sequences
              </span>
            </div>
            <input
              id="custom-seq-input"
              type="text"
              value={customSeqStr}
              onChange={(e) => setCustomSeqStr(e.target.value)}
              placeholder="(0.8)^n * u[n]"
              className="w-full px-3.5 py-2 font-mono text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0F172A]"
            />
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className="text-[10px] font-mono font-bold text-slate-400 uppercase">Quick Sequences:</span>
              {[
                { label: 'Causal Decay (0.8)ⁿ', expr: '(0.8)^n * u[n]' },
                { label: 'Ramp n·(0.6)ⁿ', expr: 'n * (0.6)^n * u[n]' },
                { label: 'Kronecker Delta δ[n]', expr: 'delta[n]' },
              ].map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  onClick={() => setCustomSeqStr(chip.expr)}
                  className={`px-2 py-0.5 rounded-md text-[11px] font-mono transition-all border ${
                    customSeqStr === chip.expr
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

        {inputMode === 'presets' && (
          <div className="space-y-2">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider font-mono">
              Select Textbook Preset Filter:
            </span>
            <div className="flex flex-wrap gap-2">
              {Z_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    setSelectedPresetId(preset.id);
                    setSidedness(preset.defaultSidedness);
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

        {/* Formula & Difference Equation Display */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2">
          <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 md:col-span-2 space-y-1">
            <span className="text-[10px] font-mono text-slate-400 block uppercase font-bold">
              Z-Transform & Difference Equation:
            </span>
            <div className="bg-white p-2 rounded-lg border border-slate-200 overflow-x-auto text-sm">
              <KatexMath math={formulaDisplay} block />
            </div>
            <div className="text-xs font-mono text-slate-600 bg-white/70 p-2 rounded border border-slate-200">
              <span className="font-bold text-slate-500">Difference Eq: </span>
              <KatexMath math={differenceEqDisplay} />
            </div>
          </div>

          <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 flex flex-col justify-between">
            <span className="text-[10px] font-mono text-slate-400 uppercase">
              Sequence Sidedness (ROC):
            </span>
            <div className="grid grid-cols-3 gap-1 pt-1">
              {(['causal', 'anti-causal', 'bilateral'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setSidedness(mode)}
                  className={`py-1 text-[11px] font-mono capitalize rounded-lg transition-all border ${
                    sidedness === mode
                      ? 'bg-[#0F172A] text-white font-bold border-black'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {mode === 'causal' ? 'Causal (|z|>r)' : mode === 'anti-causal' ? 'Anti (|z|<r)' : 'Bilateral'}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Dynamic Pole Geometry Sliders & Sequence Length Control */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-slate-100">
          <div className="space-y-1">
            <div className="flex justify-between text-xs font-mono">
              <span className="text-slate-600 font-bold">Pole Radius (|p| = r)</span>
              <span
                className={`font-bold ${
                  poleRadius < 1 ? 'text-emerald-700' : 'text-rose-600'
                }`}
              >
                {poleRadius.toFixed(2)} {poleRadius < 1 ? '(Inside |z|=1)' : '(Outside |z|=1)'}
              </span>
            </div>
            <input
              type="range"
              data-ai="pole radius"
              min="0.2"
              max="1.3"
              step="0.05"
              value={poleRadius}
              onChange={(e) => setPoleRadius(parseFloat(e.target.value))}
              className="w-full accent-[#0F172A] cursor-pointer"
            />
            <span className="text-[10px] font-mono text-slate-400">
              {poleRadius < 1.0 ? '✓ Inside unit circle -> Causal stable' : '⚠ Outside unit circle -> Unstable'}
            </span>
          </div>

          <div className="space-y-1">
            <div className="flex justify-between text-xs font-mono">
              <span className="text-slate-600 font-bold">Resonant Angle (θ)</span>
              <span className="font-bold text-black font-mono">
                {(poleAngle * 180).toFixed(0)}° ({(poleAngle).toFixed(2)}π)
              </span>
            </div>
            <input
              type="range"
              data-ai="pole angle"
              min="0.05"
              max="0.95"
              step="0.05"
              value={poleAngle}
              onChange={(e) => setPoleAngle(parseFloat(e.target.value))}
              className="w-full accent-[#0F172A] cursor-pointer"
            />
            <span className="text-[10px] font-mono text-slate-400">
              Peak frequency Ω_peak ≈ {(poleAngle * Math.PI).toFixed(2)} rad/sample
            </span>
          </div>

          {/* Sequence Samples Slider (See Beyond What Is Shown!) */}
          <div className="space-y-1">
            <div className="flex justify-between text-xs font-mono">
              <span className="text-slate-600 font-bold">Sequence Horizon (N)</span>
              <span className="font-bold text-black">{sequenceLength} Samples</span>
            </div>
            <input
              type="range"
              data-ai="sequence length"
              min="15"
              max="60"
              step="5"
              value={sequenceLength}
              onChange={(e) => setSequenceLength(parseInt(e.target.value, 10))}
              className="w-full accent-[#0F172A] cursor-pointer"
            />
            <span className="text-[10px] font-mono text-slate-400">
              Expands sample count n = 0 to {sequenceLength - 1}
            </span>
          </div>
        </div>
      </div>

      {/* 3. DEDICATED GRAPH: ORIGINAL DISCRETE SEQUENCE x[n] BEFORE Z-TRANSFORM */}
      <div className="bg-white border-2 border-slate-300 rounded-2xl p-4 sm:p-5 shadow-xs space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-2.5 h-2.5 rounded-full bg-[#0F172A]" />
            <h3 className="font-bold text-sm text-[#0F172A] uppercase tracking-wider">
              Original Discrete-Time Sequence x[n] (Before Z-Transform)
            </h3>
          </div>
          <span className="text-xs font-mono text-slate-500 bg-slate-100 px-2.5 py-0.5 rounded-full border border-slate-200">
            Lollipop Stem Plot · n = 0 to {sequenceLength - 1} · Pan/Zoom enabled
          </span>
        </div>

        <SignalPlot
          xValues={sequenceData.nVals}
          yValues={sequenceData.hVals}
          isDiscrete={true}
          title="Pristine Discrete Sequence Samples x[n] = h[n]"
          subtitle={`Discrete-Time Impulse Response h[n], Moving Sample Index n = ${animatedSampleIndex}`}
          color="#0F172A"
          legendPrimary="Sequence x[n]"
          xLabel="Discrete Sample Index n"
          height={175}
          simTime={animatedSampleIndex}
        />
      </div>

      {/* 4. 3D Surface View or 2D Multi-Panel Display */}
      {show3D ? (
        <div className="space-y-2">
          <ThreeTransformSurface
            plane="z"
            poles={currentPoles}
            zeros={currentZeros}
            gain={currentGain}
            isRunning={isRunning}
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Z-Plane Complex Diagram */}
          <div className="lg:col-span-1">
            <PoleZeroPlot
              plane="z"
              poles={currentPoles}
              zeros={currentZeros}
              roc={roc}
              title="Complex z-Plane (Unit Circle & Poles)"
              size={290}
            />
          </div>

          {/* DTFT evaluated around unit circle */}
          <div className="lg:col-span-2">
            <SignalPlot
              xValues={dtftResponse.omegaVals}
              yValues={dtftResponse.magVals}
              title="DTFT Frequency Response: H(e^{jΩ}) = H(z)|_{z=e^{jΩ}}"
              subtitle={
                roc.containsBoundary
                  ? 'DTFT exists because Unit Circle |z|=1 lies within the ROC'
                  : 'DTFT does not converge'
              }
              color="#0284C7"
              legendPrimary="|H(e^{jΩ})| Magnitude"
              xLabel="Normalized Frequency Ω (rad/sample) from -π to +π"
              height={220}
              simTime={simTime}
            />
          </div>
        </div>
      )}

      {/* Mathematical Formulations Card */}
      <MathFormulations module="z-transform" />
    </div>
  );
}
