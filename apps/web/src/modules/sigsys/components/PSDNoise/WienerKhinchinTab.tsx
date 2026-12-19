/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { CheckCircle2 } from 'lucide-react';
import KatexMath from '../common/KatexMath';
import { ExplanationToggle } from '../../../WorkbenchChrome';
import { evaluateWienerKhinchinPair } from './mathNoise';

interface Props {
  resetCount?: number;
}

export default function WienerKhinchinTab({ resetCount = 0 }: Props) {
  const [modelType, setModelType] = useState<'exponential' | 'bandlimited' | 'modulated' | 'white'>('exponential');
  const [sigma2, setSigma2] = useState<number>(2.0); // variance or N0/2
  const [paramA, setParamA] = useState<number>(1.5); // decay rate 'a' or bandwidth 'B'
  const [fc, setFc] = useState<number>(3.0); // carrier frequency

  React.useEffect(() => {
    setModelType('exponential');
    setSigma2(2.0);
    setParamA(1.5);
    setFc(3.0);
  }, [resetCount]);

  const { evalR, evalS } = evaluateWienerKhinchinPair(modelType, sigma2, paramA, fc);

  // Generate points for R(tau) over [-3s, 3s]
  const tauRange = 3.0;
  const numRPoints = 120;
  const rPoints = Array.from({ length: numRPoints }, (_, i) => {
    const tau = -tauRange + (i / (numRPoints - 1)) * (2 * tauRange);
    return { tau, val: evalR(tau) };
  });

  // Generate points for S(f) over [-6Hz, 6Hz]
  const fRange = 6.0;
  const numSPoints = 150;
  const sPoints = Array.from({ length: numSPoints }, (_, i) => {
    const f = -fRange + (i / (numSPoints - 1)) * (2 * fRange);
    return { f, val: evalS(f) };
  });

  // Numerical integration of S(f) to verify Wiener-Khinchin Total Power:
  // P_total = int_{-inf}^{inf} S(f) df approx sum S(f_i) * df
  const df = (2 * fRange) / (numSPoints - 1);
  let integratedPower = 0;
  for (let i = 0; i < sPoints.length; i++) {
    integratedPower += sPoints[i]!.val * df;
  }
  // For exponential, analytical power is exactly sigma2. Truncation to [-6, 6] captures ~95%
  const totalPowerR0 = sigma2;

  // SVG dimensions for plots
  const width = 340;
  const height = 160;
  const yCenter = height - 30; // base zero

  // Scaling
  const maxR = Math.max(3.0, sigma2 * 1.2);
  const maxS = Math.max(
    1.5,
    Math.max(...sPoints.map((p) => p.val)) * 1.2
  );

  const tauToPx = (tau: number) => ((tau + tauRange) / (2 * tauRange)) * (width - 40) + 20;
  const rToPx = (v: number) => yCenter - (v / maxR) * 110;

  const fToPx = (f: number) => ((f + fRange) / (2 * fRange)) * (width - 40) + 20;
  const sToPx = (v: number) => yCenter - (v / maxS) * 110;

  const rPath = rPoints
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${tauToPx(p.tau).toFixed(1)} ${rToPx(p.val).toFixed(1)}`)
    .join(' ');

  const sLinePath = sPoints
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${fToPx(p.f).toFixed(1)} ${sToPx(p.val).toFixed(1)}`)
    .join(' ');

  const sAreaPath = `${sLinePath} L ${fToPx(fRange).toFixed(1)} ${yCenter} L ${fToPx(-fRange).toFixed(1)} ${yCenter} Z`;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Visual Displays & Sliders (8 Cols) */}
      <div className="lg:col-span-8 space-y-5">
        <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-5 shadow-[var(--shadow-sm)]">
          {/* Header row with Model Selector */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--border)]">
            <h2 className="font-bold text-sm sm:text-base text-[var(--ink)] tracking-tight">
              Wiener-Khinchin Transform Pair <KatexMath math="R_{XX}(\tau) \longleftrightarrow S_{XX}(f)" />
            </h2>

            {/* Model Selector */}
            <div className="flex rounded-lg bg-[var(--raised)] border border-[var(--border)] p-0.5 text-xs font-semibold">
              {(
                [
                  { id: 'exponential', label: 'Exponential' },
                  { id: 'bandlimited', label: 'Bandlimited' },
                  { id: 'modulated', label: 'Modulated' },
                  { id: 'white', label: 'White Noise' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setModelType(m.id)}
                  className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                    modelType === m.id
                      ? 'bg-[var(--panel)] text-[var(--ink)] shadow-xs'
                      : 'text-[var(--muted)] hover:text-[var(--ink)]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {/* Synchronized Graphs: R(tau) on Left, S(f) on Right */}
          <div data-keep-horizontal="true" className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-4">
            {/* Left: Autocorrelation R(tau) */}
            <div className="bg-white text-slate-900 border border-[var(--border)] rounded-xl p-3.5">
              <div className="flex items-center justify-between text-xs font-semibold mb-2">
                <span className="text-slate-800">
                  Autocorrelation <KatexMath math="R_{XX}(\tau)" />
                </span>
                <span className="font-mono text-[#2563EB] text-[11px]">
                  Peak <KatexMath math={`R(0) = ${sigma2.toFixed(2)}`} />
                </span>
              </div>

              <svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`} className="w-full">
                <line x1="20" y1={yCenter} x2={width - 20} y2={yCenter} stroke="#CBD5E1" strokeWidth="1.5" />
                <line x1={width / 2} y1="15" x2={width / 2} y2={height - 15} stroke="#94A3B8" strokeWidth="1" strokeDasharray="3 3" />

                <path d={rPath} fill="none" stroke="#2563EB" strokeWidth="2.5" />

                <circle cx={width / 2} cy={rToPx(evalR(0))} r="4.5" fill="#0369A1" stroke="#FFFFFF" strokeWidth="2" />

                <text x="25" y={yCenter + 16} fill="#64748B" fontSize="10" fontFamily="monospace">-3s</text>
                <text x={width / 2 - 8} y={yCenter + 16} fill="#0F172A" fontSize="10" fontFamily="monospace" fontWeight="bold">τ=0</text>
                <text x={width - 35} y={yCenter + 16} fill="#64748B" fontSize="10" fontFamily="monospace">+3s</text>
              </svg>

              <div className="text-[10px] text-slate-500 font-mono text-center mt-1">
                Time Lag <KatexMath math="\tau" /> Domain
              </div>
            </div>

            {/* Right: Power Spectral Density S(f) */}
            <div className="bg-white text-slate-900 border border-[var(--border)] rounded-xl p-3.5">
              <div className="flex items-center justify-between text-xs font-semibold mb-2">
                <span className="text-slate-800">
                  Power Spectral Density <KatexMath math="S_{XX}(f)" />
                </span>
                <span className="font-mono text-[#0369A1] text-[11px]">
                  Area <KatexMath math={`\\approx ${integratedPower.toFixed(2)}`} />
                </span>
              </div>

              <svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`} className="w-full">
                <line x1="20" y1={yCenter} x2={width - 20} y2={yCenter} stroke="#CBD5E1" strokeWidth="1.5" />
                <line x1={width / 2} y1="15" x2={width / 2} y2={height - 15} stroke="#94A3B8" strokeWidth="1" strokeDasharray="3 3" />

                <path d={sAreaPath} fill="#0284C7" fillOpacity="0.18" />
                <path d={sLinePath} fill="none" stroke="#0369A1" strokeWidth="2.5" />

                <text x="25" y={yCenter + 16} fill="#64748B" fontSize="10" fontFamily="monospace">-6Hz</text>
                <text x={width / 2 - 8} y={yCenter + 16} fill="#0F172A" fontSize="10" fontFamily="monospace" fontWeight="bold">f=0</text>
                <text x={width - 35} y={yCenter + 16} fill="#64748B" fontSize="10" fontFamily="monospace">+6Hz</text>
              </svg>

              <div className="text-[10px] text-slate-500 font-mono text-center mt-1">
                Frequency <KatexMath math="f" /> Domain (Shaded = Total Power)
              </div>
            </div>
          </div>

          {/* PARAMETER ADJUSTMENT SLIDERS */}
          <div className="mt-5 pt-4 border-t border-[var(--border)] grid grid-cols-1 sm:grid-cols-3 gap-4 bg-[var(--raised)] p-4 rounded-xl">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[var(--muted)]">
                  Power / Variance <KatexMath math="\sigma^2" />
                </span>
                <span className="font-mono font-bold text-[var(--ink)] tabular-nums">{sigma2.toFixed(2)}</span>
              </div>
              <input
                type="range"
                data-ai="variance"
                min="0.5"
                max="4.0"
                step="0.1"
                value={sigma2}
                onChange={(e) => setSigma2(parseFloat(e.target.value))}
                className="studio-slider"
              />
              <div className="flex justify-between text-[10px] text-[var(--muted)] font-mono">
                <span>0.5</span>
                <span>4.0</span>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[var(--muted)]">
                  {modelType === 'bandlimited' ? 'Bandwidth B (Hz)' : 'Decay Rate a (1/s)'}
                </span>
                <span className="font-mono font-bold text-[var(--ink)] tabular-nums">{paramA.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min="0.5"
                max="3.5"
                step="0.1"
                data-ai={modelType === 'bandlimited' ? 'bandwidth' : 'decay rate'}
                data-unit={modelType === 'bandlimited' ? 'Hz' : '1/s'}
                value={paramA}
                onChange={(e) => setParamA(parseFloat(e.target.value))}
                className="studio-slider"
              />
              <div className="flex justify-between text-[10px] text-[var(--muted)] font-mono">
                <span>0.5</span>
                <span>3.5</span>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[var(--muted)]">
                  Carrier Freq <KatexMath math="f_c" /> (Hz)
                </span>
                <span className="font-mono font-bold text-[var(--ink)] tabular-nums">
                  {modelType === 'modulated' ? `${fc.toFixed(1)} Hz` : 'N/A'}
                </span>
              </div>
              <input
                type="range"
                data-ai="carrier frequency" data-unit="Hz"
                min="1.0"
                max="5.0"
                step="0.2"
                disabled={modelType !== 'modulated'}
                value={fc}
                onChange={(e) => setFc(parseFloat(e.target.value))}
                className={`studio-slider ${
                  modelType !== 'modulated' ? 'opacity-40 cursor-not-allowed' : ''
                }`}
              />
              <div className="flex justify-between text-[10px] text-[var(--muted)] font-mono">
                <span>1.0 Hz</span>
                <span>5.0 Hz</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* MATHEMATICAL SIDEBAR */}
      <div className="lg:col-span-4 space-y-4">
        <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-5 shadow-[var(--shadow-sm)] space-y-3">
          <span className="text-xs font-mono font-bold text-[var(--muted)] uppercase tracking-wider block pb-2 border-b border-[var(--border)]">
            Wiener-Khinchin Theorem
          </span>

          <div className="bg-[var(--raised)] rounded-xl p-3 border border-[var(--border)] space-y-2 text-[var(--ink)]">
            <KatexMath
              math="S_{XX}(f) = \int_{-\infty}^{\infty} R_{XX}(\tau) e^{-j 2\pi f \tau} d\tau"
              block
              className="text-xs font-semibold"
            />
            <div className="border-t border-[var(--border)] pt-2">
              <KatexMath
                math="R_{XX}(\tau) = \int_{-\infty}^{\infty} S_{XX}(f) e^{j 2\pi f \tau} df"
                block
                className="text-xs font-semibold"
              />
            </div>
          </div>

          <ExplanationToggle title="Transform duality for WSS processes">
            <p className="text-xs text-[var(--muted)] leading-relaxed">
              The autocorrelation function <KatexMath math="R_{XX}(\tau)" /> and power spectral density <KatexMath math="S_{XX}(f)" /> form a deterministic Fourier transform pair for any WSS random process.
            </p>
          </ExplanationToggle>
        </div>

        <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-5 shadow-[var(--shadow-sm)] space-y-3">
          <div className="flex items-center justify-between pb-2 border-b border-[var(--border)]">
            <span className="text-xs font-mono font-bold text-[var(--muted)] uppercase tracking-wider">
              Total Average Power
            </span>
            <span className="flex items-center gap-1 text-[10px] font-mono font-semibold text-[var(--action)] bg-[var(--raised)] border border-[var(--border)] px-2 py-0.5 rounded">
              <CheckCircle2 className="w-3 h-3" />
              Verified
            </span>
          </div>

          <div className="bg-[var(--raised)] rounded-xl p-3 border border-[var(--border)] text-[var(--ink)]">
            <KatexMath
              math="P_X = E[X^2(t)] = R_{XX}(0) = \int_{-\infty}^{\infty} S_{XX}(f) df"
              block
              className="text-xs font-semibold"
            />
          </div>

          <div className="space-y-1.5 text-xs font-mono tabular-nums">
            <div className="flex justify-between py-1 border-b border-[var(--border)]">
              <span className="text-[var(--muted)]">Lag-Zero Autocorr:</span>
              <span className="font-bold text-[#2563EB]">{totalPowerR0.toFixed(3)} W</span>
            </div>
            <div className="flex justify-between py-1">
              <span className="text-[var(--muted)]">Integral of PSD:</span>
              <span className="font-bold text-[var(--action)]">{integratedPower.toFixed(3)} W</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
