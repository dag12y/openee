/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { Cpu, ArrowRight, Activity, Filter } from 'lucide-react';
import KatexMath from '../common/KatexMath';
import { ExplanationToggle } from '../../../WorkbenchChrome';
import { getFilterPowerResponse, getEquivalentNoiseBandwidth } from './mathNoise';

interface Props {
  resetCount?: number;
}

export default function LTIStochasticFilteringTab({ resetCount = 0 }: Props) {
  const [filterType, setFilterType] = useState<'rc-lowpass' | 'butterworth-2' | 'ideal-lowpass' | 'bandpass'>('rc-lowpass');
  const [fc, setFc] = useState<number>(2.5); // Hz cutoff
  const [n0, setN0] = useState<number>(1.2); // W/Hz
  const [qFactor, setQFactor] = useState<number>(4.0); // for bandpass

  React.useEffect(() => {
    setFilterType('rc-lowpass');
    setFc(2.5);
    setN0(1.2);
    setQFactor(4.0);
  }, [resetCount]);

  const { bn, formula: bnFormula } = getEquivalentNoiseBandwidth(filterType, fc, qFactor);
  const outputNoisePower = n0 * bn;

  // Generate frequency series over [-8Hz, 8Hz]
  const fMax = 8.0;
  const numPoints = 150;
  const freqSeries = Array.from({ length: numPoints }, (_, i) => {
    const f = -fMax + (i / (numPoints - 1)) * (2 * fMax);
    const sxx = n0 / 2; // two-sided white input
    const h2 = getFilterPowerResponse(filterType, fc, f, qFactor);
    const syy = h2 * sxx;
    return { f, sxx, h2, syy };
  });

  // SVG dimensions for compact triple spectrum
  const width = 280;
  const height = 120;
  const yBase = height - 20;

  const fToPx = (f: number) => ((f + fMax) / (2 * fMax)) * (width - 40) + 20;
  const valToPx = (v: number, maxV: number) => yBase - (v / (maxV || 1)) * (height - 35);

  // 1. S_XX path
  const sxxPath = freqSeries
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${fToPx(p.f).toFixed(1)} ${valToPx(p.sxx, 1.5).toFixed(1)}`)
    .join(' ');

  // 2. |H(f)|^2 path
  const h2Path = freqSeries
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${fToPx(p.f).toFixed(1)} ${valToPx(p.h2, 1.2).toFixed(1)}`)
    .join(' ');

  // 3. S_YY path
  const syyLine = freqSeries
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${fToPx(p.f).toFixed(1)} ${valToPx(p.syy, 1.2).toFixed(1)}`)
    .join(' ');
  const syyArea = `${syyLine} L ${fToPx(fMax).toFixed(1)} ${yBase} L ${fToPx(-fMax).toFixed(1)} ${yBase} Z`;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Graphical Displays & Sliders (8 Cols) */}
      <div className="lg:col-span-8 space-y-5">
        <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-5 shadow-[var(--shadow-sm)]">
          {/* Header row & Filter selector */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--border)]">
            <h2 className="font-bold text-sm sm:text-base text-[var(--ink)] tracking-tight">
              Spectral Transfer: <KatexMath math="S_{YY}(f) = |H(f)|^2 S_{XX}(f)" />
            </h2>

            {/* Filter Type Pills */}
            <div className="flex rounded-lg bg-[var(--raised)] border border-[var(--border)] p-0.5 text-xs font-semibold">
              {(
                [
                  { id: 'rc-lowpass', label: '1st-Ord RC' },
                  { id: 'butterworth-2', label: 'Butterworth 2nd' },
                  { id: 'ideal-lowpass', label: 'Ideal Brickwall' },
                  { id: 'bandpass', label: 'Resonant BP' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilterType(f.id)}
                  className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                    filterType === f.id
                      ? 'bg-[var(--panel)] text-[var(--ink)] shadow-xs'
                      : 'text-[var(--muted)] hover:text-[var(--ink)]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {/* Triple Spectrum Cascade */}
          <div data-keep-horizontal="true" className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-4 items-center">
            {/* Card 1: Input PSD S_XX(f) */}
            <div className="bg-white text-slate-900 border border-[var(--border)] rounded-xl p-3">
              <div className="flex items-center justify-between text-xs font-semibold mb-1">
                <span className="text-slate-800">1. Input <KatexMath math="S_{XX}(f)" /></span>
                <span className="text-slate-500 font-mono text-[11px]">{n0 / 2} W/Hz</span>
              </div>
              <svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`} className="w-full">
                <line x1="20" y1={yBase} x2={width - 20} y2={yBase} stroke="#CBD5E1" strokeWidth="1" />
                <line x1={width / 2} y1="10" x2={width / 2} y2={yBase} stroke="#94A3B8" strokeWidth="1" strokeDasharray="2 2" />
                <path d={sxxPath} fill="none" stroke="#2563EB" strokeWidth="2.5" />
              </svg>
              <div className="text-[10px] text-slate-500 font-mono text-center mt-1">
                Flat AWGN Input Floor
              </div>
            </div>

            {/* Card 2: Filter Power Gain |H(f)|^2 */}
            <div className="bg-white text-slate-900 border border-[var(--border)] rounded-xl p-3">
              <div className="flex items-center justify-between text-xs font-semibold mb-1">
                <span className="text-slate-800">2. Gain <KatexMath math="|H(f)|^2" /></span>
                <span className="text-amber-600 font-mono text-[11px]"><KatexMath math={`f_c = ${fc.toFixed(1)}`} /></span>
              </div>
              <svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`} className="w-full">
                <line x1="20" y1={yBase} x2={width - 20} y2={yBase} stroke="#CBD5E1" strokeWidth="1" />
                <line x1={width / 2} y1="10" x2={width / 2} y2={yBase} stroke="#94A3B8" strokeWidth="1" strokeDasharray="2 2" />
                <path d={h2Path} fill="none" stroke="#D97706" strokeWidth="2.5" />
              </svg>
              <div className="text-[10px] text-slate-500 font-mono text-center mt-1">
                System Transfer Function
              </div>
            </div>

            {/* Card 3: Output PSD S_YY(f) */}
            <div className="bg-white text-slate-900 border border-[var(--border)] rounded-xl p-3">
              <div className="flex items-center justify-between text-xs font-semibold mb-1">
                <span className="text-slate-800">3. Output <KatexMath math="S_{YY}(f)" /></span>
                <span className="text-[#0369A1] font-mono text-[11px]">Filtered</span>
              </div>
              <svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`} className="w-full">
                <line x1="20" y1={yBase} x2={width - 20} y2={yBase} stroke="#CBD5E1" strokeWidth="1" />
                <line x1={width / 2} y1="10" x2={width / 2} y2={yBase} stroke="#94A3B8" strokeWidth="1" strokeDasharray="2 2" />
                <path d={syyArea} fill="#0284C7" fillOpacity="0.18" />
                <path d={syyLine} fill="none" stroke="#0369A1" strokeWidth="2.5" />
              </svg>
              <div className="text-[10px] text-slate-500 font-mono text-center mt-1">
                Output Power Spectral Density
              </div>
            </div>
          </div>

          {/* PARAMETER ADJUSTMENT SLIDERS */}
          <div className="mt-5 pt-4 border-t border-[var(--border)] grid grid-cols-1 sm:grid-cols-3 gap-4 bg-[var(--raised)] p-4 rounded-xl">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[var(--muted)]">
                  Cutoff <KatexMath math="f_c" /> (Hz)
                </span>
                <span className="font-mono font-bold text-[var(--ink)] tabular-nums">{fc.toFixed(1)} Hz</span>
              </div>
              <input
                type="range"
                data-ai="cutoff frequency" data-unit="Hz"
                min="0.5"
                max="5.0"
                step="0.1"
                value={fc}
                onChange={(e) => setFc(parseFloat(e.target.value))}
                className="studio-slider"
              />
              <div className="flex justify-between text-[10px] text-[var(--muted)] font-mono">
                <span>0.5 Hz</span>
                <span>5.0 Hz</span>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[var(--muted)]">
                  Input Noise <KatexMath math="N_0" /> (W/Hz)
                </span>
                <span className="font-mono font-bold text-[var(--ink)] tabular-nums">{n0.toFixed(2)}</span>
              </div>
              <input
                type="range"
                data-ai="noise density" data-unit="W/Hz"
                min="0.2"
                max="3.0"
                step="0.1"
                value={n0}
                onChange={(e) => setN0(parseFloat(e.target.value))}
                className="studio-slider"
              />
              <div className="flex justify-between text-[10px] text-[var(--muted)] font-mono">
                <span>0.2 W/Hz</span>
                <span>3.0 W/Hz</span>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[var(--muted)]">
                  Filter Quality <KatexMath math="Q" />
                </span>
                <span className="font-mono font-bold text-[var(--ink)] tabular-nums">{qFactor.toFixed(1)}</span>
              </div>
              <input
                type="range"
                data-ai="quality factor"
                min="1.0"
                max="10.0"
                step="0.5"
                disabled={filterType !== 'bandpass'}
                value={qFactor}
                onChange={(e) => setQFactor(parseFloat(e.target.value))}
                className={`studio-slider ${
                  filterType !== 'bandpass' ? 'opacity-40 cursor-not-allowed' : ''
                }`}
              />
              <div className="flex justify-between text-[10px] text-[var(--muted)] font-mono">
                <span>1.0</span>
                <span>10.0</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* MATHEMATICAL SIDEBAR */}
      <div className="lg:col-span-4 space-y-4">
        <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-5 shadow-[var(--shadow-sm)] space-y-3">
          <span className="text-xs font-mono font-bold text-[var(--muted)] uppercase tracking-wider block pb-2 border-b border-[var(--border)]">
            LTI Spectral Transfer
          </span>

          <div className="bg-[var(--raised)] rounded-xl p-3 border border-[var(--border)] space-y-2 text-[var(--ink)]">
            <KatexMath
              math="S_{YY}(f) = |H(f)|^2 S_{XX}(f)"
              block
              className="text-sm font-semibold"
            />
            <div className="border-t border-[var(--border)] pt-2">
              <KatexMath
                math="R_{YY}(\tau) = R_{XX}(\tau) * h(\tau) * h(-\tau)"
                block
                className="text-xs text-[var(--muted)]"
              />
            </div>
          </div>

          <ExplanationToggle title="How LTI filtering shapes noise PSD">
            <p className="text-xs text-[var(--muted)] leading-relaxed">
              The power spectral density is shaped directly by the squared magnitude response of the LTI filter.
            </p>
          </ExplanationToggle>
        </div>

        <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-5 shadow-[var(--shadow-sm)] space-y-3">
          <span className="text-xs font-mono font-bold text-[var(--muted)] uppercase tracking-wider block pb-2 border-b border-[var(--border)]">
            Equivalent Noise Bandwidth
          </span>

          <div className="bg-[var(--raised)] rounded-xl p-3 border border-[var(--border)] space-y-2 text-[var(--ink)]">
            <KatexMath
              math="B_n = \frac{1}{2|H_{\max}|^2} \int_{-\infty}^{\infty} |H(f)|^2 df"
              block
              className="text-xs font-semibold"
            />
            <div className="border-t border-[var(--border)] pt-2 text-center text-xs text-[var(--action)] font-mono">
              <KatexMath math={bnFormula} />
            </div>
          </div>

          <div className="space-y-1.5 text-xs font-mono tabular-nums">
            <div className="flex justify-between py-1 border-b border-[var(--border)]">
              <span className="text-[var(--muted)]">3-dB Cutoff <KatexMath math="f_c" />:</span>
              <span className="font-bold text-[var(--ink)]">{fc.toFixed(2)} Hz</span>
            </div>
            <div className="flex justify-between py-1 border-b border-[var(--border)]">
              <span className="text-[var(--muted)]">Noise Bandwidth <KatexMath math="B_n" />:</span>
              <span className="font-bold text-[var(--ink)]">{bn.toFixed(2)} Hz</span>
            </div>
            <div className="flex justify-between py-1">
              <span className="text-[var(--muted)]">Output Noise Power <KatexMath math="\sigma_Y^2 = N_0 B_n" />:</span>
              <span className="font-bold text-[var(--action)]">{outputNoisePower.toFixed(2)} W</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
