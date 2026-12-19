/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { Layers } from 'lucide-react';
import KatexMath from '../common/KatexMath';
import { ExplanationToggle } from '../../../WorkbenchChrome';
import { evaluateHarmonicSynthesis, decomposeEvenOdd } from './mathSignals';

interface Props {
  resetCount?: number;
}

export default function SignalSynthesisTab({ resetCount = 0 }: Props) {
  const [waveformType, setWaveformType] = useState<'square' | 'triangle' | 'sawtooth' | 'custom'>('square');
  const [f0, setF0] = useState<number>(1.0); // Hz
  const [numHarmonics, setNumHarmonics] = useState<number>(5);
  const [dcOffset, setDcOffset] = useState<number>(0.0);
  const [showEvenOdd, setShowEvenOdd] = useState<boolean>(false);

  const [h1, setH1] = useState<number>(1.0);
  const [h2, setH2] = useState<number>(0.5);
  const [h3, setH3] = useState<number>(0.25);
  const [h4, setH4] = useState<number>(0.12);

  React.useEffect(() => {
    setWaveformType('square');
    setF0(1.0);
    setNumHarmonics(5);
    setDcOffset(0.0);
    setShowEvenOdd(false);
  }, [resetCount]);

  const numPoints = 200;
  const tRange = 1.5;
  const customAmps = [h1, h2, h3, h4];

  const evalAt = (t: number) =>
    evaluateHarmonicSynthesis(t, waveformType, f0, numHarmonics, dcOffset, customAmps);

  const series = Array.from({ length: numPoints }, (_, i) => {
    const t = -tRange + (i / (numPoints - 1)) * (2 * tRange);
    const { x, even, odd } = decomposeEvenOdd(t, evalAt);
    return { t, x, even, odd };
  });

  const width = 540;
  const height = 200;
  const yCenter = height / 2;
  const yScale = 45;

  const xToPx = (t: number) => ((t + tRange) / (2 * tRange)) * (width - 40) + 20;
  const yToPx = (v: number) => yCenter - v * yScale;

  const totalPath = series
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xToPx(p.t).toFixed(1)} ${yToPx(p.x).toFixed(1)}`)
    .join(' ');

  const evenPath = series
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xToPx(p.t).toFixed(1)} ${yToPx(p.even).toFixed(1)}`)
    .join(' ');

  const oddPath = series
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xToPx(p.t).toFixed(1)} ${yToPx(p.odd).toFixed(1)}`)
    .join(' ');

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Visual Waveform & Sliders (8 Cols) */}
      <div className="lg:col-span-8 space-y-5">
        <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-5 shadow-[var(--shadow-sm)]">
          {/* Header */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--border)]">
            <h2 className="font-bold text-sm sm:text-base text-[var(--ink)] tracking-tight">
              Harmonic Signal Synthesis &amp; Superposition
            </h2>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex rounded-lg bg-[var(--raised)] border border-[var(--border)] p-0.5 text-xs font-semibold">
                {(['square', 'triangle', 'sawtooth', 'custom'] as const).map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setWaveformType(type)}
                    className={`capitalize px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                      waveformType === type
                        ? 'bg-[var(--panel)] text-[var(--ink)] shadow-xs'
                        : 'text-[var(--muted)] hover:text-[var(--ink)]'
                    }`}
                  >
                    {type}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setShowEvenOdd(!showEvenOdd)}
                className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold transition-colors border cursor-pointer ${
                  showEvenOdd
                    ? 'bg-[var(--action)] text-[var(--on-action)] border-[var(--action)]'
                    : 'bg-[var(--panel)] text-[var(--ink)] border-[var(--border)] hover:bg-[var(--raised)]'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Even/Odd Split</span>
              </button>
            </div>
          </div>

          {/* Waveform Graph */}
          <div className="pt-3">
            <div className="bg-white text-slate-900 border border-[var(--border)] rounded-xl p-4">
              <svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`} className="w-full overflow-visible">
                <line x1="20" y1={yCenter} x2={width - 20} y2={yCenter} stroke="#CBD5E1" strokeWidth="1.5" />
                <line x1={width / 2} y1="15" x2={width / 2} y2={height - 15} stroke="#94A3B8" strokeWidth="1" strokeDasharray="3 3" />

                <line x1="20" y1={yCenter - yScale} x2={width - 20} y2={yCenter - yScale} stroke="#E2E8F0" strokeWidth="1" strokeDasharray="2 2" />
                <line x1="20" y1={yCenter + yScale} x2={width - 20} y2={yCenter + yScale} stroke="#E2E8F0" strokeWidth="1" strokeDasharray="2 2" />

                <text x="25" y={yCenter - yScale - 4} fill="#94A3B8" fontSize="10" fontFamily="monospace">+1.0</text>
                <text x="25" y={yCenter + yScale + 12} fill="#94A3B8" fontSize="10" fontFamily="monospace">-1.0</text>
                <text x={width / 2 + 6} y="22" fill="#64748B" fontSize="10" fontFamily="monospace">t = 0</text>

                {showEvenOdd ? (
                  <>
                    <path d={evenPath} fill="none" stroke="#2563EB" strokeWidth="2" strokeDasharray="4 2" />
                    <path d={oddPath} fill="none" stroke="#DC2626" strokeWidth="2" strokeDasharray="4 2" />
                    <path d={totalPath} fill="none" stroke="#0F172A" strokeWidth="2.5" />
                  </>
                ) : (
                  <path d={totalPath} fill="none" stroke="#0369A1" strokeWidth="2.5" />
                )}
              </svg>

              {/* Legend */}
              <div className="flex flex-wrap items-center justify-between text-xs mt-2 pt-2 border-t border-slate-200 text-slate-600 font-mono">
                <div className="flex items-center gap-4">
                  <span className="flex items-center gap-1.5">
                    <span className={`w-3 h-0.5 ${showEvenOdd ? 'bg-slate-900' : 'bg-[#0369A1]'}`} />
                    <KatexMath math="x(t) = \sum A_k \cos(k\omega_0 t)" />
                  </span>
                  {showEvenOdd && (
                    <>
                      <span className="flex items-center gap-1.5 text-blue-700">
                        <span className="w-3 h-0.5 bg-blue-600" />
                        <KatexMath math="x_e(t)" /> (Even)
                      </span>
                      <span className="flex items-center gap-1.5 text-red-700">
                        <span className="w-3 h-0.5 bg-red-600" />
                        <KatexMath math="x_o(t)" /> (Odd)
                      </span>
                    </>
                  )}
                </div>
                <span>Range: [-1.5s, +1.5s]</span>
              </div>
            </div>
          </div>

          {/* PARAMETER ADJUSTMENT SLIDERS */}
          <div className="mt-5 pt-4 border-t border-[var(--border)] grid grid-cols-1 sm:grid-cols-3 gap-4 bg-[var(--raised)] p-4 rounded-xl">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[var(--muted)]">
                  Harmonics <KatexMath math="K" />
                </span>
                <span className="font-mono font-bold text-[var(--ink)] tabular-nums">{numHarmonics}</span>
              </div>
              <input
                type="range"
                data-ai="harmonics"
                min="1"
                max="25"
                step="1"
                value={numHarmonics}
                onChange={(e) => setNumHarmonics(parseInt(e.target.value, 10))}
                className="studio-slider"
              />
              <div className="flex justify-between text-[10px] text-[var(--muted)] font-mono">
                <span>1</span>
                <span>25</span>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[var(--muted)]">
                  Base Freq <KatexMath math="f_0" /> (Hz)
                </span>
                <span className="font-mono font-bold text-[var(--ink)] tabular-nums">{f0.toFixed(2)} Hz</span>
              </div>
              <input
                type="range"
                data-ai="base frequency" data-unit="Hz"
                min="0.2"
                max="3.0"
                step="0.1"
                value={f0}
                onChange={(e) => setF0(parseFloat(e.target.value))}
                className="studio-slider"
              />
              <div className="flex justify-between text-[10px] text-[var(--muted)] font-mono">
                <span>0.2 Hz</span>
                <span>3.0 Hz</span>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[var(--muted)]">
                  DC Offset <KatexMath math="A_0" />
                </span>
                <span className="font-mono font-bold text-[var(--ink)] tabular-nums">{dcOffset.toFixed(2)}</span>
              </div>
              <input
                type="range"
                data-ai="dc offset"
                min="-1.0"
                max="1.0"
                step="0.05"
                value={dcOffset}
                onChange={(e) => setDcOffset(parseFloat(e.target.value))}
                className="studio-slider"
              />
              <div className="flex justify-between text-[10px] text-[var(--muted)] font-mono">
                <span>-1.0</span>
                <span>+1.0</span>
              </div>
            </div>
          </div>

          {/* Custom Harmonic Weight Sliders */}
          {waveformType === 'custom' && (
            <div className="mt-3 p-3 bg-[var(--raised)] rounded-xl border border-[var(--border)] grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              {[
                { label: 'A_1', ord: '1st', val: h1, set: setH1 },
                { label: 'A_2', ord: '2nd', val: h2, set: setH2 },
                { label: 'A_3', ord: '3rd', val: h3, set: setH3 },
                { label: 'A_4', ord: '4th', val: h4, set: setH4 },
              ].map((item) => (
                <div key={item.label}>
                  <div className="flex justify-between text-[var(--muted)] mb-1">
                    <span><KatexMath math={item.label} /> ({item.ord})</span>
                    <span className="font-mono text-[var(--ink)] tabular-nums">{item.val.toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="1.5"
                    step="0.05"
                    value={item.val}
                    onChange={(e) => item.set(parseFloat(e.target.value))}
                    className="studio-slider"
                  />
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* MATHEMATICAL SIDEBAR */}
      <div className="lg:col-span-4 space-y-4">
        <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-5 shadow-[var(--shadow-sm)] space-y-3">
          <span className="text-xs font-mono font-bold text-[var(--muted)] uppercase tracking-wider block pb-2 border-b border-[var(--border)]">
            Harmonic Series
          </span>

          <div className="bg-[var(--raised)] rounded-xl p-3 border border-[var(--border)] text-[var(--ink)]">
            <KatexMath
              math="x(t) = A_0 + \sum_{k=1}^K A_k \cos(k\omega_0 t + \phi_k)"
              block
              className="text-xs font-semibold"
            />
          </div>

          <ExplanationToggle title="Convergence &amp; Gibbs phenomenon">
            <p className="text-xs text-[var(--muted)] leading-relaxed">
              As <KatexMath math="K \to \infty" />, the harmonic sum converges to the target periodic signal. Notice the Gibbs overshoot near jump discontinuities.
            </p>
          </ExplanationToggle>
        </div>

        {/* Even & Odd Decomposition Card */}
        <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-5 shadow-[var(--shadow-sm)] space-y-3">
          <span className="text-xs font-mono font-bold text-[var(--muted)] uppercase tracking-wider block pb-2 border-b border-[var(--border)]">
            Symmetry Decomposition
          </span>

          <div className="space-y-2 text-xs">
            <div className="bg-[var(--raised)] p-2.5 rounded-lg border border-[var(--border)] text-[var(--ink)]">
              <KatexMath math="x_e(t) = \frac{x(t) + x(-t)}{2}" block />
              <div className="text-[10px] text-[#2563EB] text-center mt-1">Symmetric: <KatexMath math="x_e(-t) = x_e(t)" /></div>
            </div>

            <div className="bg-[var(--raised)] p-2.5 rounded-lg border border-[var(--border)] text-[var(--ink)]">
              <KatexMath math="x_o(t) = \frac{x(t) - x(-t)}{2}" block />
              <div className="text-[10px] text-rose-600 text-center mt-1">Antisymmetric: <KatexMath math="x_o(-t) = -x_o(t)" /></div>
            </div>
          </div>

          <div className="p-2.5 bg-[var(--raised)] rounded-lg text-xs font-mono text-center text-[var(--ink)] border border-[var(--border)]">
            <KatexMath math="x(t) = x_e(t) + x_o(t)" />
          </div>
        </div>
      </div>
    </div>
  );
}
