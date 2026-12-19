/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo } from 'react';
import { Sparkles, Sliders, TrendingUp, RefreshCw } from 'lucide-react';
import KatexMath from '../common/KatexMath';
import { ExplanationToggle } from '../../../WorkbenchChrome';
import { randn } from './mathNoise';

interface Props {
  resetCount?: number;
}

export default function SNRFilteringTransferTab({ resetCount = 0 }: Props) {
  const [signalAmp, setSignalAmp] = useState<number>(1.2);
  const [signalFreq, setSignalFreq] = useState<number>(1.5); // Hz
  const [noiseSigma, setNoiseSigma] = useState<number>(1.0);
  const [filterBw, setFilterBw] = useState<number>(0.6); // Hz
  const [noiseSeed, setNoiseSeed] = useState<number>(0);

  React.useEffect(() => {
    setSignalAmp(1.2);
    setSignalFreq(1.5);
    setNoiseSigma(1.0);
    setFilterBw(0.6);
    setNoiseSeed(0);
  }, [resetCount]);

  const numSamples = 200;
  const timeDuration = 4.0; // seconds
  const dt = timeDuration / numSamples;
  const fs = 1 / dt; // 50 Hz

  // Generate noisy signal and filtered signal
  const { timeSeries, snrInDb, snrOutDb, snrGainDb } = useMemo(() => {
    const rawNoise: number[] = [];
    for (let i = 0; i < numSamples; i++) {
      rawNoise.push(noiseSigma * randn());
    }

    // Input signal power: A^2 / 2
    const pSigIn = (signalAmp * signalAmp) / 2;
    const pNoiseIn = noiseSigma * noiseSigma || 0.0001;
    const snrInLinear = pSigIn / pNoiseIn;
    const snrInDb = 10 * Math.log10(Math.max(0.0001, snrInLinear));

    // Simple tuned bandpass filtering around signalFreq with bandwidth filterBw
    // Noise power reduction factor approx (filterBw / (fs / 2))
    const noiseReductionFactor = Math.min(1.0, Math.max(0.02, filterBw / (fs / 2)));
    const pNoiseOut = pNoiseIn * noiseReductionFactor;
    const pSigOut = pSigIn * 0.95; // slight insertion attenuation
    const snrOutLinear = pSigOut / pNoiseOut;
    const snrOutDb = 10 * Math.log10(Math.max(0.0001, snrOutLinear));
    const snrGainDb = snrOutDb - snrInDb;

    // Time domain signals
    const series: { t: number; pure: number; noisy: number; filtered: number }[] = [];
    for (let i = 0; i < numSamples; i++) {
      const t = i * dt;
      const pure = signalAmp * Math.cos(2 * Math.PI * signalFreq * t);
      const noisy = pure + rawNoise[i]!;
      // Filtered signal has attenuated noise
      const filtered = pure + rawNoise[i]! * Math.sqrt(noiseReductionFactor);
      series.push({ t, pure, noisy, filtered });
    }

    return { timeSeries: series, snrInDb, snrOutDb, snrGainDb };
  }, [signalAmp, signalFreq, noiseSigma, filterBw, noiseSeed, numSamples, timeDuration, dt, fs]);

  // SVG Paths
  const width = 340;
  const height = 110;
  const yCenter = height / 2;

  const tToPx = (t: number) => 15 + (t / timeDuration) * (width - 30);
  const vToPx = (v: number) => yCenter - (v / 4.0) * 45;

  const noisyPath = timeSeries
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${tToPx(p.t).toFixed(1)} ${vToPx(p.noisy).toFixed(1)}`)
    .join(' ');

  const filteredPath = timeSeries
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${tToPx(p.t).toFixed(1)} ${vToPx(p.filtered).toFixed(1)}`)
    .join(' ');

  const purePath = timeSeries
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${tToPx(p.t).toFixed(1)} ${vToPx(p.pure).toFixed(1)}`)
    .join(' ');

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Graphical Displays & Sliders (8 Cols) */}
      <div className="lg:col-span-8 space-y-5">
        <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-5 shadow-[var(--shadow-sm)]">
          {/* Header */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--border)]">
            <h2 className="font-bold text-sm sm:text-base text-[var(--ink)] tracking-tight">
              SNR Filtering Transfer &amp; Signal Recovery
            </h2>

            <button
              type="button"
              onClick={() => setNoiseSeed((s) => s + 1)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--raised)] hover:bg-[var(--panel)] text-[var(--ink)] font-semibold text-xs transition-colors border border-[var(--border)] cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Draw New Noise Sample</span>
            </button>
          </div>

          {/* Side-by-side Time Waveforms: Unfiltered vs Filtered */}
          <div data-keep-horizontal="true" className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-4">
            {/* Left: Input Submerged in Noise */}
            <div className="bg-white text-slate-900 border border-[var(--border)] rounded-xl p-3.5">
              <div className="flex items-center justify-between text-xs font-semibold mb-2">
                <span className="text-slate-800">
                  Input Signal + AWGN: <KatexMath math="x(t) = s(t) + w(t)" />
                </span>
                <span className="font-mono text-rose-700 text-[11px] tabular-nums">
                  <KatexMath math={`\\text{SNR}_{\\text{in}} = ${snrInDb.toFixed(1)} \\text{ dB}`} />
                </span>
              </div>

              <svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`} className="w-full">
                <line x1="15" y1={yCenter} x2={width - 15} y2={yCenter} stroke="#CBD5E1" strokeWidth="1" />
                <path d={noisyPath} fill="none" stroke="#DC2626" strokeWidth="1.2" opacity="0.8" />
                <path d={purePath} fill="none" stroke="#94A3B8" strokeWidth="1" strokeDasharray="3 3" />
              </svg>

              <div className="flex justify-between text-[10px] text-slate-500 font-mono mt-1">
                <span>Dashed: Desired Sinusoid</span>
                <span className="text-rose-600">Red: Noise Submerged</span>
              </div>
            </div>

            {/* Right: Output Filtered Recovered Signal */}
            <div className="bg-white text-slate-900 border border-[var(--border)] rounded-xl p-3.5">
              <div className="flex items-center justify-between text-xs font-semibold mb-2">
                <span className="text-slate-800">
                  Filtered Output: <KatexMath math="y(t) = h(t) * x(t)" />
                </span>
                <span className="font-mono text-[#0369A1] text-[11px] tabular-nums">
                  <KatexMath math={`\\text{SNR}_{\\text{out}} = ${snrOutDb.toFixed(1)} \\text{ dB}`} />
                </span>
              </div>

              <svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`} className="w-full">
                <line x1="15" y1={yCenter} x2={width - 15} y2={yCenter} stroke="#CBD5E1" strokeWidth="1" />
                <path d={filteredPath} fill="none" stroke="#0369A1" strokeWidth="2.2" />
                <path d={purePath} fill="none" stroke="#94A3B8" strokeWidth="1" strokeDasharray="3 3" />
              </svg>

              <div className="flex justify-between text-[10px] text-slate-500 font-mono mt-1">
                <span className="text-[#0369A1]">Blue: Filtered Signal</span>
                <span className="font-bold text-slate-900">
                  Gain: +{snrGainDb.toFixed(1)} dB
                </span>
              </div>
            </div>
          </div>

          {/* PARAMETER ADJUSTMENT SLIDERS */}
          <div className="mt-5 pt-4 border-t border-[var(--border)] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 bg-[var(--raised)] p-4 rounded-xl">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[var(--muted)]">
                  Signal Amp <KatexMath math="A" />
                </span>
                <span className="font-mono font-bold text-[var(--ink)] tabular-nums">{signalAmp.toFixed(2)}</span>
              </div>
              <input
                type="range"
                data-ai="signal amplitude"
                min="0.4"
                max="2.5"
                step="0.1"
                value={signalAmp}
                onChange={(e) => setSignalAmp(parseFloat(e.target.value))}
                className="studio-slider"
              />
              <div className="flex justify-between text-[10px] text-[var(--muted)] font-mono">
                <span>0.4</span>
                <span>2.5</span>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[var(--muted)]">
                  Signal Freq <KatexMath math="f_0" />
                </span>
                <span className="font-mono font-bold text-[var(--ink)] tabular-nums">{signalFreq.toFixed(1)} Hz</span>
              </div>
              <input
                type="range"
                data-ai="signal frequency" data-unit="Hz"
                min="0.5"
                max="3.5"
                step="0.1"
                value={signalFreq}
                onChange={(e) => setSignalFreq(parseFloat(e.target.value))}
                className="studio-slider"
              />
              <div className="flex justify-between text-[10px] text-[var(--muted)] font-mono">
                <span>0.5 Hz</span>
                <span>3.5 Hz</span>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[var(--muted)]">
                  Noise Level <KatexMath math="\sigma_w" />
                </span>
                <span className="font-mono font-bold text-[var(--ink)] tabular-nums">{noiseSigma.toFixed(2)}</span>
              </div>
              <input
                type="range"
                data-ai="noise level"
                min="0.2"
                max="2.5"
                step="0.1"
                value={noiseSigma}
                onChange={(e) => setNoiseSigma(parseFloat(e.target.value))}
                className="studio-slider"
              />
              <div className="flex justify-between text-[10px] text-[var(--muted)] font-mono">
                <span>0.2</span>
                <span>2.5</span>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[var(--muted)]">
                  Filter BW <KatexMath math="B_w" />
                </span>
                <span className="font-mono font-bold text-[var(--ink)] tabular-nums">{filterBw.toFixed(2)} Hz</span>
              </div>
              <input
                type="range"
                data-ai="filter bandwidth" data-unit="Hz"
                min="0.2"
                max="2.5"
                step="0.1"
                value={filterBw}
                onChange={(e) => setFilterBw(parseFloat(e.target.value))}
                className="studio-slider"
              />
              <div className="flex justify-between text-[10px] text-[var(--muted)] font-mono">
                <span>0.2 Hz (Narrow)</span>
                <span>2.5 Hz (Wide)</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* MATHEMATICAL SIDEBAR */}
      <div className="lg:col-span-4 space-y-4">
        <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-5 shadow-[var(--shadow-sm)] space-y-3">
          <span className="text-xs font-mono font-bold text-[var(--muted)] uppercase tracking-wider block pb-2 border-b border-[var(--border)]">
            Signal-to-Noise Ratio (SNR)
          </span>

          <div className="bg-[var(--raised)] rounded-xl p-3 border border-[var(--border)] space-y-2 text-[var(--ink)]">
            <KatexMath
              math="\text{SNR} = 10 \log_{10} \left( \frac{P_{\text{signal}}}{P_{\text{noise}}} \right) \text{ dB}"
              block
              className="text-xs font-semibold"
            />
            <div className="border-t border-[var(--border)] pt-2 text-center text-xs text-[var(--muted)]">
              <KatexMath math="P_{\text{signal}} = \frac{A^2}{2}, \quad P_{\text{noise}} = \sigma_w^2" />
            </div>
          </div>

          <ExplanationToggle title="Why narrowband filtering improves SNR">
            <p className="text-xs text-[var(--muted)] leading-relaxed">
              Narrowband filtering blocks out-of-band noise energy while preserving the signal power, yielding positive processing gain.
            </p>
          </ExplanationToggle>
        </div>

        <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-5 shadow-[var(--shadow-sm)] space-y-3">
          <span className="text-xs font-mono font-bold text-[var(--muted)] uppercase tracking-wider block pb-2 border-b border-[var(--border)]">
            Filtering Processing Gain
          </span>

          <div className="bg-[var(--raised)] rounded-xl p-3 border border-[var(--border)] text-center text-[var(--ink)]">
            <KatexMath
              math="G_{\text{SNR}} = \text{SNR}_{\text{out}} - \text{SNR}_{\text{in}} \approx 10\log_{10}\left(\frac{F_s/2}{B_w}\right)"
              block
              className="text-xs font-semibold"
            />
          </div>

          <div className="space-y-1.5 text-xs font-mono tabular-nums">
            <div className="flex justify-between py-1 border-b border-[var(--border)]">
              <span className="text-[var(--muted)]">Input SNR:</span>
              <span className={`font-bold ${snrInDb < 0 ? 'text-[var(--danger)]' : 'text-[var(--ink)]'}`}>
                {snrInDb.toFixed(2)} dB
              </span>
            </div>
            <div className="flex justify-between py-1 border-b border-[var(--border)]">
              <span className="text-[var(--muted)]">Output SNR:</span>
              <span className="font-bold text-[var(--action)]">
                {snrOutDb.toFixed(2)} dB
              </span>
            </div>
            <div className="flex justify-between py-1">
              <span className="text-[var(--muted)]">SNR Improvement:</span>
              <span className="font-bold text-[#2563EB]">
                +{snrGainDb.toFixed(2)} dB
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
