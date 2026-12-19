/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo } from 'react';
import { RefreshCw, Activity, BarChart2 } from 'lucide-react';
import KatexMath from '../common/KatexMath';
import { ExplanationToggle } from '../../../WorkbenchChrome';
import { generateAWGN, computeSampleAutocorrelation } from './mathNoise';

interface Props {
  resetCount?: number;
}

export default function AWGNTab({ resetCount = 0 }: Props) {
  const [n0, setN0] = useState<number>(1.0); // W/Hz (two-sided N0/2 = 0.5)
  const [fs, setFs] = useState<number>(100); // Hz
  const [sampleCount, setSampleCount] = useState<number>(300);
  const [mean, setMean] = useState<number>(0.0);
  const [regenSeed, setRegenSeed] = useState<number>(0);

  React.useEffect(() => {
    setN0(1.0);
    setFs(100);
    setSampleCount(300);
    setMean(0.0);
    setRegenSeed(0);
  }, [resetCount]);

  // Theoretical noise variance in discrete sampling: sigma^2 = N0 * (Fs / 2)
  const theoreticalSigma2 = (n0 * fs) / 2;
  const theoreticalSigma = Math.sqrt(theoreticalSigma2);

  // Generate AWGN samples
  const samples = useMemo(() => {
    // regenSeed triggers new random draw
    return generateAWGN(sampleCount, theoreticalSigma, mean);
  }, [sampleCount, theoreticalSigma, mean, regenSeed]);

  // Calculate empirical statistics
  const { empiricalMean, empiricalVar } = useMemo(() => {
    let sum = 0;
    for (let i = 0; i < samples.length; i++) sum += samples[i]!;
    const avg = sum / samples.length;
    let varSum = 0;
    for (let i = 0; i < samples.length; i++) {
      const diff = samples[i]! - avg;
      varSum += diff * diff;
    }
    return { empiricalMean: avg, empiricalVar: varSum / samples.length };
  }, [samples]);

  // Empirical Autocorrelation (max lag 15)
  const autocorr = useMemo(() => {
    return computeSampleAutocorrelation(samples, 15);
  }, [samples]);

  // Histogram calculation for PDF comparison
  const numBins = 24;
  const minVal = -3.5 * theoreticalSigma + mean;
  const maxVal = 3.5 * theoreticalSigma + mean;
  const binWidth = (maxVal - minVal) / numBins;

  const histogram = useMemo(() => {
    const bins = new Array(numBins).fill(0);
    for (const s of samples) {
      if (s >= minVal && s <= maxVal) {
        const binIdx = Math.min(numBins - 1, Math.floor((s - minVal) / binWidth));
        bins[binIdx]++;
      }
    }
    // Normalize to PDF area: sum (counts/N) / binWidth
    return bins.map((c, i) => {
      const x = minVal + (i + 0.5) * binWidth;
      const pdfEmpirical = c / (samples.length * binWidth);
      const pdfTheory =
        (1 / (theoreticalSigma * Math.sqrt(2 * Math.PI))) *
        Math.exp(-0.5 * Math.pow((x - mean) / theoreticalSigma, 2));
      return { x, pdfEmpirical, pdfTheory };
    });
  }, [samples, theoreticalSigma, mean, minVal, maxVal, binWidth, numBins]);

  // SVG Paths
  const timeWidth = 320;
  const timeHeight = 110;
  const timeY0 = timeHeight / 2;

  const timePath = samples
    .slice(0, 150)
    .map((s, i) => {
      const px = 15 + (i / 149) * (timeWidth - 30);
      const py = timeY0 - (s / (3.5 * theoreticalSigma || 1)) * 40;
      return `${i === 0 ? 'M' : 'L'} ${px.toFixed(1)} ${py.toFixed(1)}`;
    })
    .join(' ');

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Graphical Displays & Sliders (8 Cols) */}
      <div className="lg:col-span-8 space-y-5">
        <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-5 shadow-[var(--shadow-sm)]">
          {/* Header */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--border)]">
            <h2 className="font-bold text-sm sm:text-base text-[var(--ink)] tracking-tight">
              Additive White Gaussian Noise (AWGN) Simulation
            </h2>

            <button
              type="button"
              onClick={() => setRegenSeed((s) => s + 1)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--raised)] hover:bg-[var(--panel)] text-[var(--ink)] font-semibold text-xs transition-colors border border-[var(--border)] cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Resample Noise Realization</span>
            </button>
          </div>

          {/* Three Synchronized Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-4">
            {/* 1. Time-Domain Noise Waveform */}
            <div className="bg-white text-slate-900 border border-[var(--border)] rounded-xl p-3.5">
              <div className="flex items-center justify-between text-xs font-semibold mb-2">
                <span className="text-slate-800">Time Realization <KatexMath math="w[n]" /></span>
                <span className="font-mono text-slate-500 text-[11px]">150 samples</span>
              </div>
              <svg width="100%" height={timeHeight} viewBox={`0 0 ${timeWidth} ${timeHeight}`} className="w-full">
                <line x1="15" y1={timeY0} x2={timeWidth - 15} y2={timeY0} stroke="#CBD5E1" strokeWidth="1" />
                <path d={timePath} fill="none" stroke="#0F172A" strokeWidth="1.2" />
              </svg>
              <div className="text-[10px] text-slate-500 font-mono text-center mt-1">
                Zero-Memory White Noise Sequence
              </div>
            </div>

            {/* 2. Sample Histogram vs Gaussian PDF Curve */}
            <div className="bg-white text-slate-900 border border-[var(--border)] rounded-xl p-3.5">
              <div className="flex items-center justify-between text-xs font-semibold mb-2">
                <span className="text-slate-800">Amplitude PDF <KatexMath math="f_W(w)" /></span>
                <span className="text-[#0369A1] font-mono text-[11px]">Bell Curve Match</span>
              </div>
              <svg width="100%" height={timeHeight} viewBox={`0 0 ${timeWidth} ${timeHeight}`} className="w-full">
                <line x1="15" y1={timeHeight - 15} x2={timeWidth - 15} y2={timeHeight - 15} stroke="#CBD5E1" strokeWidth="1" />

                {/* Histogram Bars */}
                {histogram.map((bin, i) => {
                  const barX = 20 + (i / numBins) * (timeWidth - 40);
                  const barW = (timeWidth - 40) / numBins - 1;
                  const maxPdf = (1 / (theoreticalSigma * Math.sqrt(2 * Math.PI))) * 1.3 || 1;
                  const barH = Math.min(timeHeight - 25, (bin.pdfEmpirical / maxPdf) * (timeHeight - 25));
                  const barY = timeHeight - 15 - barH;

                  return (
                    <rect
                      key={i}
                      x={barX}
                      y={barY}
                      width={Math.max(1, barW)}
                      height={barH}
                      fill="#7DD3FC"
                      stroke="#0369A1"
                      strokeWidth="0.6"
                    />
                  );
                })}

                {/* Theoretical Curve Overlay */}
                <path
                  d={histogram
                    .map((bin, i) => {
                      const px = 20 + ((i + 0.5) / numBins) * (timeWidth - 40);
                      const maxPdf = (1 / (theoreticalSigma * Math.sqrt(2 * Math.PI))) * 1.3 || 1;
                      const py = timeHeight - 15 - (bin.pdfTheory / maxPdf) * (timeHeight - 25);
                      return `${i === 0 ? 'M' : 'L'} ${px.toFixed(1)} ${py.toFixed(1)}`;
                    })
                    .join(' ')}
                  fill="none"
                  stroke="#0F172A"
                  strokeWidth="2"
                />
              </svg>
              <div className="flex justify-between text-[10px] text-slate-500 font-mono mt-1">
                <span className="text-[#0369A1]">Blue: Empirical Bins</span>
                <span className="text-slate-800">Dark: Theoretical Gaussian</span>
              </div>
            </div>
          </div>

          {/* 3. Autocorrelation delta spike plot */}
          <div className="mt-4 bg-white text-slate-900 border border-[var(--border)] rounded-xl p-3.5">
            <div className="flex items-center justify-between text-xs font-semibold mb-2">
              <span className="text-slate-800">
                Sample Autocorrelation <KatexMath math="\hat{R}_{WW}[k]" />
              </span>
              <span className="text-[#0369A1] font-mono text-[11px]">Delta Spike at Lag 0</span>
            </div>
            <svg width="100%" height="90" viewBox="0 0 540 90" className="w-full">
              <line x1="20" y1="75" x2="520" y2="75" stroke="#CBD5E1" strokeWidth="1" />
              {autocorr.map((item, idx) => {
                const px = 25 + (idx / (autocorr.length - 1)) * 490;
                const maxR = autocorr.find((a) => a.lag === 0)?.r || 1;
                const py = 75 - (Math.max(0, item.r) / maxR) * 60;

                return (
                  <g key={item.lag}>
                    <line x1={px} y1="75" x2={px} y2={py} stroke={item.lag === 0 ? '#0F172A' : '#94A3B8'} strokeWidth={item.lag === 0 ? 3 : 1.5} />
                    <circle cx={px} cy={py} r={item.lag === 0 ? 4 : 2} fill={item.lag === 0 ? '#0369A1' : '#64748B'} stroke="#0F172A" strokeWidth="1" />
                  </g>
                );
              })}
            </svg>
            <div className="text-[10px] text-slate-500 font-mono text-center mt-0.5">
              Lag index <KatexMath math="k \in [-15, +15]" /> (Independent samples yield <KatexMath math="\hat{R}[k] \approx 0" /> for <KatexMath math="k \neq 0" />)
            </div>
          </div>

          {/* PARAMETER ADJUSTMENT SLIDERS */}
          <div className="mt-5 pt-4 border-t border-[var(--border)] grid grid-cols-1 sm:grid-cols-3 gap-4 bg-[var(--raised)] p-4 rounded-xl">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[var(--muted)]">
                  Noise Density <KatexMath math="N_0" /> (W/Hz)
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
                  Sampling Rate <KatexMath math="F_s" /> (Hz)
                </span>
                <span className="font-mono font-bold text-[var(--ink)] tabular-nums">{fs} Hz</span>
              </div>
              <input
                type="range"
                data-ai="sampling frequency" data-unit="Hz"
                min="20"
                max="200"
                step="10"
                value={fs}
                onChange={(e) => setFs(parseInt(e.target.value, 10))}
                className="studio-slider"
              />
              <div className="flex justify-between text-[10px] text-[var(--muted)] font-mono">
                <span>20 Hz</span>
                <span>200 Hz</span>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[var(--muted)]">
                  DC Offset / Mean <KatexMath math="\mu_w" />
                </span>
                <span className="font-mono font-bold text-[var(--ink)] tabular-nums">{mean.toFixed(1)}</span>
              </div>
              <input
                type="range"
                data-ai="mean"
                min="-2.0"
                max="2.0"
                step="0.2"
                value={mean}
                onChange={(e) => setMean(parseFloat(e.target.value))}
                className="studio-slider"
              />
              <div className="flex justify-between text-[10px] text-[var(--muted)] font-mono">
                <span>-2.0</span>
                <span>+2.0</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* MATHEMATICAL SIDEBAR */}
      <div className="lg:col-span-4 space-y-4">
        <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-5 shadow-[var(--shadow-sm)] space-y-3">
          <span className="text-xs font-mono font-bold text-[var(--muted)] uppercase tracking-wider block pb-2 border-b border-[var(--border)]">
            AWGN Characterization
          </span>

          <div className="bg-[var(--raised)] rounded-xl p-3 border border-[var(--border)] space-y-2 text-[var(--ink)]">
            <KatexMath
              math="S_{WW}(f) = \frac{N_0}{2} \quad \forall f \in (-\infty, \infty)"
              block
              className="text-xs font-semibold"
            />
            <div className="border-t border-[var(--border)] pt-2">
              <KatexMath
                math="R_{WW}(\tau) = \frac{N_0}{2} \delta(\tau)"
                block
                className="text-xs font-semibold"
              />
            </div>
          </div>

          <ExplanationToggle title="Spectral density vs. sampled variance">
            <p className="text-xs text-[var(--muted)] leading-relaxed">
              AWGN has infinite total theoretical power and flat spectral density <KatexMath math="N_0/2" /> across all frequencies. In digital simulation, bandwidth is limited by <KatexMath math="F_s/2" />.
            </p>
          </ExplanationToggle>
        </div>

        <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-5 shadow-[var(--shadow-sm)] space-y-3">
          <span className="text-xs font-mono font-bold text-[var(--muted)] uppercase tracking-wider block pb-2 border-b border-[var(--border)]">
            Statistical Validation
          </span>

          <div className="space-y-2 text-xs font-mono tabular-nums">
            <div className="flex justify-between py-1 border-b border-[var(--border)]">
              <span className="text-[var(--muted)]">Theoretical <KatexMath math="\sigma^2 = N_0 \frac{F_s}{2}" />:</span>
              <span className="font-bold text-[var(--ink)]">{theoreticalSigma2.toFixed(2)}</span>
            </div>

            <div className="flex justify-between py-1 border-b border-[var(--border)]">
              <span className="text-[var(--muted)]">Empirical Variance <KatexMath math="s^2" />:</span>
              <span className="font-bold text-[var(--action)]">{empiricalVar.toFixed(2)}</span>
            </div>

            <div className="flex justify-between py-1 border-b border-[var(--border)]">
              <span className="text-[var(--muted)]">Theoretical <KatexMath math="\sigma" />:</span>
              <span className="font-bold text-[var(--ink)]">{theoreticalSigma.toFixed(2)}</span>
            </div>

            <div className="flex justify-between py-1">
              <span className="text-[var(--muted)]">Sample Mean <KatexMath math="\bar{w}" />:</span>
              <span className="font-bold text-[var(--ink)]">{empiricalMean.toFixed(3)}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
