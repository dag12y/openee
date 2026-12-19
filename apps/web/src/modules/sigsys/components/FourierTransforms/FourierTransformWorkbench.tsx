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
import { compileMathExpression } from './mathParser';
import { computeContinuousFourierTransform, computeDTFT } from './mathTransforms';
import { solveSymbolicFourier } from './symbolicTransforms';
import {
  Layers,
  Info,
  Sliders,
  Sparkles,
  ArrowRight,
  TrendingUp,
  Cpu,
  CheckCircle2,
  FileCode,
} from 'lucide-react';

interface Props {
  isRunning?: boolean;
  speedMultiplier?: number;
  simTime?: number;
}

const FT_PRESETS: PresetItem[] = [
  {
    label: 'Causal Exponential',
    expression: 'exp(-2 * t) * u(t)',
    description: 'X(jω) = 1 / (2 + jω)',
  },
  {
    label: 'Rectangular Window',
    expression: 'rect(t)',
    description: 'X(jω) = sinc(ω / 2π)',
  },
  {
    label: 'Gaussian Bell',
    expression: 'gaussian(t)',
    description: 'X(jω) = √π · exp(-ω² / 4)',
  },
  {
    label: 'Damped Sinusoid',
    expression: 'exp(-t) * sin(4 * t) * u(t)',
    description: 'X(jω) = 4 / ((1 + jω)² + 16)',
  },
  {
    label: 'Triangular Pulse',
    expression: 'tri(t)',
    description: 'X(jω) = sinc²(ω / 4π)',
  },
  {
    label: 'Sinc Function (Band-Limited)',
    expression: 'sinc(2 * t)',
    description: 'Ideal brickwall rectangular spectrum in frequency domain',
  },
];

export default function FourierTransformWorkbench({
  isRunning = true,
  speedMultiplier = 1,
  simTime = 0,
}: Props) {
  const [exprStr, setExprStr] = useState<string>('exp(-2 * t) * u(t)');
  const [tStart, setTStart] = useState<number>(-7.0);
  const [tEnd, setTEnd] = useState<number>(7.0);
  const [periodicityMode, setPeriodicityMode] = useState<PeriodicityMode>('aperiodic');
  const [omegaMax, setOmegaMax] = useState<number>(20.0);
  const [windowType, setWindowType] = useState<'rectangular' | 'hann' | 'hamming' | 'blackman'>('rectangular');
  const [comparisonTab, setComparisonTab] = useState<'ctft' | 'dtft-dft'>('ctft');

  const timeSpan = Math.max(2.0, tEnd - tStart);

  // Compile user expression
  const compiled = useMemo(() => {
    return compileMathExpression(exprStr);
  }, [exprStr]);

  // Transform input symbolically to produce exact output formula BEFORE visualizing
  const symbolicResult = useMemo(() => {
    return solveSymbolicFourier(exprStr);
  }, [exprStr]);

  // Compute live continuous Fourier transform integral from user expression
  const ftResult = useMemo(() => {
    return computeContinuousFourierTransform(compiled, {
      timeSpan,
      timeSamples: 512,
      omegaMax,
      omegaPoints: 320,
      windowType,
    });
  }, [compiled, timeSpan, omegaMax, windowType]);

  // Compute DTFT of sampled version
  const dtftResult = useMemo(() => {
    const N = 50;
    const sampledSequence: number[] = [];
    const dt = timeSpan / N;
    for (let i = 0; i < N; i++) {
      const t = tStart + i * dt;
      sampledSequence.push(compiled.evalAt({ t, n: i }));
    }
    return computeDTFT(sampledSequence, -Math.floor(N / 2), 240);
  }, [compiled, timeSpan, tStart]);

  return (
    <div className="space-y-6 animate-fade-in font-sans">
      {/* 1. Function Input & Transform Parameters Studio */}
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
          presets={FT_PRESETS}
          variableName="t"
          placeholder="exp(-2 * t) * u(t) or rect(t) or sinc(2*t)"
          label="Continuous-Time Function x(t) & Integration Window Studio"
        />

        {/* Observation Parameters Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3 border-t border-slate-100">
          {/* Time Observation Span */}
          <div className="space-y-1.5 bg-slate-50 p-3 rounded-xl border border-slate-200">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-slate-700">Observation Window (T_obs = t₂ - t₁)</span>
              <span className="font-mono font-bold text-black">{timeSpan.toFixed(1)} s</span>
            </div>
            <input
              type="range"
              data-ai="time span" data-unit="s"
              min="2.0"
              max="36.0"
              step="1.0"
              value={timeSpan}
              onChange={(e) => {
                const newSpan = parseFloat(e.target.value);
                const center = (tStart + tEnd) / 2;
                setTStart(center - newSpan / 2);
                setTEnd(center + newSpan / 2);
              }}
              className="w-full accent-[#0F172A] cursor-pointer"
            />
            <div className="flex justify-between text-[10px] font-mono text-slate-400">
              <span>[{tStart.toFixed(1)}, +{tEnd.toFixed(1)}]s</span>
              <span>Δf = {(1 / timeSpan).toFixed(3)} Hz</span>
            </div>
          </div>

          {/* Maximum Frequency Limit */}
          <div className="space-y-1.5 bg-slate-50 p-3 rounded-xl border border-slate-200">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-slate-700">Frequency Range (ω_max)</span>
              <span className="font-mono font-bold text-black">±{omegaMax.toFixed(1)} rad/s</span>
            </div>
            <input
              type="range"
              data-ai="maximum frequency" data-unit="rad/s"
              min="5.0"
              max="50.0"
              step="1.0"
              value={omegaMax}
              onChange={(e) => setOmegaMax(parseFloat(e.target.value))}
              className="w-full accent-[#0F172A] cursor-pointer"
            />
            <div className="flex justify-between text-[10px] font-mono text-slate-400">
              <span>f_max = {(omegaMax / (2 * Math.PI)).toFixed(2)} Hz</span>
              <span>Span: {(2 * omegaMax).toFixed(1)} rad/s</span>
            </div>
          </div>

          {/* Windowing Function */}
          <div className="space-y-1.5 bg-slate-50 p-3 rounded-xl border border-slate-200">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-slate-700">Spectral Windowing</span>
              <span className="font-mono text-[11px] text-slate-500 capitalize">{windowType}</span>
            </div>
            <div className="grid grid-cols-2 gap-1.5 pt-1">
              {(['rectangular', 'hann', 'hamming', 'blackman'] as const).map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => setWindowType(w)}
                  className={`px-2 py-1 rounded-lg text-xs font-mono capitalize transition-all border ${
                    windowType === w
                      ? 'bg-[#C6FF33] text-black font-bold border-black/20 shadow-2xs'
                      : 'bg-white hover:bg-slate-100 text-slate-600 border-slate-200'
                  }`}
                >
                  {w}
                </button>
              ))}
            </div>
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
                Fourier Transform Output Formula X(jω)
              </h3>
              <p className="text-xs text-slate-500 font-mono">
                Exact transformed frequency-domain equations computed from your input function x(t)
              </p>
            </div>
          </div>

          <span className="px-2.5 py-1 rounded-full text-[11px] font-mono font-bold bg-emerald-50 text-emerald-800 border border-emerald-200 self-start sm:self-auto">
            {symbolicResult.isRecognized ? 'Analytical Transform Solved' : 'Quadrature Transform Evaluated'}
          </span>
        </div>

        {/* Formula Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {/* Main X(jw) Formula */}
          <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 space-y-1.5 md:col-span-2 lg:col-span-1">
            <span className="text-[10px] font-mono font-bold text-slate-500 uppercase tracking-wider block">
              Output Transform Equation X(jω):
            </span>
            <div className="bg-white p-2.5 rounded-lg border border-slate-200 shadow-2xs overflow-x-auto text-sm text-[#0F172A]">
              <KatexMath math={symbolicResult.outputLatex} block />
            </div>
            <p className="text-[11px] text-slate-600 font-mono">
              <KatexMath math={symbolicResult.propertiesLatex} />
            </p>
          </div>

          {/* Magnitude Formula */}
          <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 space-y-1.5">
            <span className="text-[10px] font-mono font-bold text-slate-500 uppercase tracking-wider block">
              Magnitude Spectrum Formula |X(jω)|:
            </span>
            <div className="bg-white p-2.5 rounded-lg border border-slate-200 shadow-2xs overflow-x-auto text-sm text-[#0F172A]">
              <KatexMath math={symbolicResult.magnitudeLatex} block />
            </div>
            <p className="text-[11px] text-slate-600 font-mono">
              Continuous amplitude across frequency ω
            </p>
          </div>

          {/* Phase Formula */}
          <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 space-y-1.5">
            <span className="text-[10px] font-mono font-bold text-slate-500 uppercase tracking-wider block">
              Phase Spectrum Formula ∠X(jω):
            </span>
            <div className="bg-white p-2.5 rounded-lg border border-slate-200 shadow-2xs overflow-x-auto text-sm text-[#0F172A]">
              <KatexMath math={symbolicResult.phaseLatex} block />
            </div>
            <p className="text-[11px] text-slate-600 font-mono">
              Phase angle in radians
            </p>
          </div>
        </div>
      </div>

      {/* 4. VISUALIZATION OF TRANSFORMED INPUT: TIME DOMAIN x(t) */}
      <div className="bg-white border-2 border-slate-300 rounded-2xl p-4 sm:p-5 shadow-xs space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-3 h-3 rounded-full bg-[#2563EB]" />
            <h3 className="font-bold text-sm text-[#0F172A] uppercase tracking-wider">
              Time-Domain Signal x(t)
            </h3>
          </div>
          <span className="text-xs font-mono text-slate-500 bg-slate-100 px-2.5 py-0.5 rounded-full border border-slate-200">
            Drag to pan · Scroll wheel to zoom · Snapping coordinate cursor
          </span>
        </div>

        <SignalPlot
          xValues={ftResult.timeValues}
          yValues={ftResult.rawOriginalSignal}
          title="Transformed Signal x(t)"
          subtitle={`Window Duration: [-${(timeSpan / 2).toFixed(1)}, +${(timeSpan / 2).toFixed(1)}]s, Sampling dt = ${(ftResult.samplingPeriod * 1000).toFixed(2)}ms`}
          color="#2563EB"
          legendPrimary="Input Signal x(t)"
          xLabel="Time t (s)"
          height={180}
          simTime={simTime}
        />
      </div>

      {/* 5. VISUALIZATION OF TRANSFORMED INPUT: FREQUENCY SPECTRUM |X(jw)| */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <SignalPlot
          xValues={ftResult.timeValues}
          yValues={ftResult.timeSignal}
          title={windowType === 'rectangular' ? 'Observation Windowed Signal' : `Windowed Signal: x(t) · ${windowType}`}
          subtitle={`Window Duration: ${timeSpan}s (T_obs)`}
          color="#2563EB"
          legendPrimary={windowType === 'rectangular' ? 'x(t)' : `x(t) · ${windowType}`}
          xLabel="Time t (s)"
          height={220}
          simTime={simTime}
        />

        <SpectrumPlot
          continuousSpectrum={ftResult.spectrum}
          title="Continuous Fourier Spectrum |X(jω)| = |∫ x(t) e^{-jωt} dt|"
        />
      </div>

      {/* 6. Comparison Drawer: CTFT vs DTFT vs DFT */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-slate-100 border border-slate-200 text-slate-800 flex items-center justify-center font-bold text-xs">
              <Layers className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-sm text-[#0F172A]">
                Transform Comparison Matrix: CTFT vs DTFT vs DFT
              </h3>
              <p className="text-xs text-slate-500">
                Compare frequency variables, periodicities, and discrete sampling theorems.
              </p>
            </div>
          </div>

          <div className="flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 font-mono text-xs">
            <button
              type="button"
              onClick={() => setComparisonTab('ctft')}
              className={`px-3 py-1 rounded-md transition-all font-semibold ${
                comparisonTab === 'ctft' ? 'bg-white font-bold text-black shadow-2xs' : 'text-slate-600'
              }`}
            >
              Theory Matrix
            </button>
            <button
              type="button"
              onClick={() => setComparisonTab('dtft-dft')}
              className={`px-3 py-1 rounded-md transition-all font-semibold ${
                comparisonTab === 'dtft-dft' ? 'bg-white font-bold text-black shadow-2xs' : 'text-slate-600'
              }`}
            >
              Sampled DTFT Plot
            </button>
          </div>
        </div>

        {comparisonTab === 'ctft' ? (
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-3">Transform</th>
                  <th className="py-2.5 px-3">Time Domain</th>
                  <th className="py-2.5 px-3">Frequency Domain</th>
                  <th className="py-2.5 px-3">Periodicity</th>
                  <th className="py-2.5 px-3">Definition Equation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono text-[11px]">
                <tr className="hover:bg-slate-50/50">
                  <td className="py-2.5 px-3 font-bold text-[#0F172A]">CTFT</td>
                  <td className="py-2.5 px-3 text-slate-600">Continuous <KatexMath math="t \in \mathbb{R}" /></td>
                  <td className="py-2.5 px-3 text-slate-600">Continuous <KatexMath math="\omega \in \mathbb{R}" /></td>
                  <td className="py-2.5 px-3 text-slate-500">Aperiodic</td>
                  <td className="py-2.5 px-3 text-slate-800">
                    <KatexMath math="X(j\omega) = \int_{-\infty}^\infty x(t) e^{-j\omega t} dt" />
                  </td>
                </tr>
                <tr className="hover:bg-slate-50/50">
                  <td className="py-2.5 px-3 font-bold text-[#0F172A]">DTFT</td>
                  <td className="py-2.5 px-3 text-slate-600">Discrete <KatexMath math="n \in \mathbb{Z}" /></td>
                  <td className="py-2.5 px-3 text-slate-600">Continuous <KatexMath math="\Omega \in [-\pi, \pi]" /></td>
                  <td className="py-2.5 px-3 text-emerald-700 font-semibold">Periodic with <KatexMath math="2\pi" /></td>
                  <td className="py-2.5 px-3 text-slate-800">
                    <KatexMath math="X(e^{j\Omega}) = \sum_{n=-\infty}^\infty x[n] e^{-j\Omega n}" />
                  </td>
                </tr>
                <tr className="hover:bg-slate-50/50">
                  <td className="py-2.5 px-3 font-bold text-[#0F172A]">DFT (FFT)</td>
                  <td className="py-2.5 px-3 text-slate-600">Discrete <KatexMath math="n \in [0, N-1]" /></td>
                  <td className="py-2.5 px-3 text-slate-600">Discrete <KatexMath math="k \in [0, N-1]" /></td>
                  <td className="py-2.5 px-3 text-emerald-700 font-semibold">Periodic with <KatexMath math="N" /></td>
                  <td className="py-2.5 px-3 text-slate-800">
                    <KatexMath math="X[k] = \sum_{n=0}^{N-1} x[n] e^{-j 2\pi k n / N}" />
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="text-xs text-slate-600">
              Discrete-Time Fourier Transform <KatexMath math="X(e^{j\Omega})" /> of sampled sequence <KatexMath math="x[n]" /> evaluated continuously over normalized frequency <KatexMath math="\Omega \in [-\pi, +\pi]" />:
            </div>
            <SignalPlot
              xValues={dtftResult.omega}
              yValues={dtftResult.magnitude}
              title="DTFT Magnitude Spectrum |X(e^{jΩ})|"
              subtitle="Continuous discrete-time spectrum periodic with 2π"
              color="#2563EB"
              xLabel="Normalized Frequency Ω (rad/sample)"
              height={180}
              simTime={simTime}
            />
          </div>
        )}
      </div>

      {/* Mathematical Formulations Card */}
      <MathFormulations module="fourier-transform" />
    </div>
  );
}
