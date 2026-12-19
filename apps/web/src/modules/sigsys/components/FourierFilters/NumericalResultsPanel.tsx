/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { FourierAnalysisResult, SignalParameters } from './types';
import KatexMath from '../FourierTransforms/KatexMath';
import { AlertTriangle, CheckCircle2, HelpCircle, Activity, Info } from 'lucide-react';

interface NumericalResultsPanelProps {
  params: SignalParameters;
  analysis: FourierAnalysisResult;
}

export default function NumericalResultsPanel({ params, analysis }: NumericalResultsPanelProps) {
  const {
    frequencyResolution,
    observationDuration,
    dominantFrequency,
    peakMagnitude,
    peakBinIndex,
    isNyquistSatisfied,
    nyquistFrequency,
    isFrequencyOnGrid,
    aliasedFrequency,
    algorithmUsed,
  } = analysis;

  const freqDiff = Math.abs(dominantFrequency - params.frequency);
  const hasSpectralLeakage = !isFrequencyOnGrid && isNyquistSatisfied;
  const period = 1 / (params.frequency || 1e-6);
  const totalCycles = observationDuration * params.frequency;
  const peakToPeak = 2 * params.amplitude;
  const angularFreq = 2 * Math.PI * params.frequency;

  return (
    <div className="w-full bg-[var(--panel)] border border-[var(--border)] rounded-xl p-6 sm:p-7 shadow-sm space-y-6">
      {/* Panel Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-[var(--border)] gap-3">
        <div>
          <h3 className="font-bold text-sm sm:text-base tracking-wide text-[var(--ink)] font-mono uppercase">
            Mathematical Invariants &amp; Spectral Quantities
          </h3>
          <p className="text-xs sm:text-sm text-[var(--muted)] mt-1">
            Analytical formulations, discrete sampling relations, and evaluated Fourier transform metrics.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="px-3 py-1.5 rounded-lg bg-[var(--raised)] border border-[var(--border)] text-[var(--muted)] font-mono text-xs font-semibold">
            {algorithmUsed}
          </span>
          {isNyquistSatisfied ? (
            <span className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--raised)] border border-[var(--border)] text-[var(--action)] font-mono text-xs font-semibold">
              <CheckCircle2 className="w-4 h-4 text-[var(--action)]" />
              <span>Nyquist Satisfied</span>
            </span>
          ) : (
            <span className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/15 border border-amber-500/35 text-amber-700 dark:text-amber-300 font-mono text-xs font-semibold">
              <AlertTriangle className="w-4 h-4 text-amber-500" />
              <span>Aliasing Present</span>
            </span>
          )}
        </div>
      </div>

      {/* Primary Mathematical Transform Definition Banner */}
      <div className="p-5 rounded-lg bg-[var(--raised)] border border-[var(--border)] flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="space-y-2 min-w-0">
          <span className="text-[11px] font-mono uppercase tracking-wider text-[var(--muted)] font-bold block">
            Discrete Fourier Transform (DFT) Definition:
          </span>
          <div className="overflow-x-auto py-1 text-[var(--ink)]">
            <KatexMath
              math="X[k] = \sum_{n=0}^{N-1} x[n] \cdot e^{-j \frac{2\pi}{N} k n}, \quad k = 0, 1, \dots, N-1"
              className="text-sm sm:text-base font-medium text-[var(--ink)]"
            />
          </div>
        </div>
        <div className="text-left lg:text-right border-t lg:border-t-0 lg:border-l border-[var(--border)] pt-3 lg:pt-0 lg:pl-6 shrink-0">
          <span className="text-[11px] font-mono uppercase tracking-wider text-[var(--muted)] font-bold block">
            Sampling Relation
          </span>
          <div className="py-1 text-[var(--ink)]">
            <KatexMath
              math="t_n = n \cdot T_s = \frac{n}{F_s}"
              className="text-xs sm:text-sm font-semibold text-[var(--ink)]"
            />
          </div>
        </div>
      </div>

      {/* Nyquist Warning Banner (if violated) */}
      {!isNyquistSatisfied && (
        <div className="p-4 sm:p-5 rounded-lg bg-amber-500/10 border border-amber-500/35 text-amber-800 dark:text-amber-300 flex items-start gap-3.5">
          <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
          <div className="space-y-1.5 text-xs sm:text-sm">
            <h4 className="font-bold text-sm sm:text-base text-[var(--ink)] flex items-center gap-2">
              <span>Nyquist-Shannon Criterion Violated:</span>
              <KatexMath math={`F_s < 2 f_0`} className="font-bold" />
            </h4>
            <div className="leading-relaxed space-y-1">
              <p>
                Sampling frequency <KatexMath math={`F_s = ${params.samplingRate.toFixed(1)}\\text{ Hz}`} /> is strictly less than twice the continuous frequency <KatexMath math={`2f_0 = ${(2 * params.frequency).toFixed(1)}\\text{ Hz}`} />.
              </p>
              <p>
                Continuous oscillation folds into the principal Nyquist interval <KatexMath math={`[0, \\, \\frac{F_s}{2}] = [0, \\, ${nyquistFrequency.toFixed(1)}\\text{ Hz}]`} /> at an apparent aliased frequency:
              </p>
              <div className="py-1">
                <KatexMath
                  math={`f_{\\text{alias}} = |f_0 - m F_s| = ${aliasedFrequency?.toFixed(2)}\\text{ Hz}`}
                  className="font-bold text-[var(--ink)] bg-[var(--panel)] px-2.5 py-1 rounded border border-amber-500/40 inline-block"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Grid Alignment / Picket-Fence Notice */}
      {hasSpectralLeakage && (
        <div className="p-4 sm:p-5 rounded-lg bg-[var(--raised)] border border-[var(--border)] text-[var(--muted)] text-xs sm:text-sm flex items-start gap-3.5">
          <HelpCircle className="w-5 h-5 text-[var(--action)] shrink-0 mt-0.5" />
          <div className="space-y-1.5">
            <div className="font-bold text-sm text-[var(--ink)] flex items-center gap-2">
              <span>Spectral Leakage &amp; Picket-Fence Effect:</span>
              <KatexMath
                math={`k \\Delta f < f_0 < (k+1) \\Delta f`}
                className="text-[var(--ink)]"
              />
            </div>
            <p className="leading-relaxed">
              The continuous frequency <KatexMath math={`f_0 = ${params.frequency.toFixed(2)}\\text{ Hz}`} /> falls between discrete frequency bins <KatexMath math={`k = ${Math.floor(params.frequency / frequencyResolution)}`} /> (<KatexMath math={`${(Math.floor(params.frequency / frequencyResolution) * frequencyResolution).toFixed(2)}\\text{ Hz}`} />) and <KatexMath math={`k = ${Math.ceil(params.frequency / frequencyResolution)}`} /> (<KatexMath math={`${(Math.ceil(params.frequency / frequencyResolution) * frequencyResolution).toFixed(2)}\\text{ Hz}`} />), dispersing energy with offset <KatexMath math={`\\delta = ${freqDiff.toFixed(3)}\\text{ Hz}`} />.
            </p>
          </div>
        </div>
      )}

      {/* LATEX MATHEMATICAL VERIFICATION MATRIX TABLE */}
      <div className="overflow-x-auto rounded-lg border border-[var(--border)] w-full">
        <table className="w-full text-left text-xs sm:text-sm border-collapse min-w-[760px]">
          <thead>
            <tr className="bg-[var(--raised)] border-b border-[var(--border)] font-mono uppercase text-[11px] text-[var(--muted)]">
              <th className="py-3.5 px-5 font-bold w-[22%]">Quantity</th>
              <th className="py-3.5 px-5 font-bold w-[26%]">Analytical Formulation</th>
              <th className="py-3.5 px-5 font-bold w-[22%]">Evaluated Metric</th>
              <th className="py-3.5 px-5 font-bold w-[30%]">Mathematical Invariant / Diagnostic</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)] text-[var(--ink)]">
            {/* Row 1: Amplitude */}
            <tr className="hover:bg-[var(--raised)]/60 transition-colors">
              <td className="py-3.5 px-5 font-semibold">Signal Amplitude</td>
              <td className="py-3.5 px-5">
                <KatexMath math="x(t) = A \sin(2\pi f_0 t)" />
              </td>
              <td className="py-3.5 px-5 font-mono font-bold">
                <KatexMath math={`A = ${params.amplitude.toFixed(2)}\\text{ V}`} />
              </td>
              <td className="py-3.5 px-5 text-[var(--muted)]">
                <div className="flex items-center gap-2">
                  <span>Peak-to-Peak:</span>
                  <KatexMath math={`V_{\\text{p-p}} = 2A = ${peakToPeak.toFixed(2)}\\text{ V}`} />
                </div>
              </td>
            </tr>

            {/* Row 2: Frequency */}
            <tr className="hover:bg-[var(--raised)]/60 transition-colors">
              <td className="py-3.5 px-5 font-semibold">Input Frequency</td>
              <td className="py-3.5 px-5">
                <KatexMath math="T_0 = \frac{1}{f_0}, \quad \omega_0 = 2\pi f_0" />
              </td>
              <td className="py-3.5 px-5 font-mono font-bold">
                <KatexMath math={`f_0 = ${params.frequency.toFixed(2)}\\text{ Hz}`} />
              </td>
              <td className="py-3.5 px-5 text-[var(--muted)]">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span>Period: <KatexMath math={`T_0 = ${period.toFixed(4)}\\text{ s}`} /></span>
                  <span className="opacity-40">|</span>
                  <span>Angular: <KatexMath math={`\\omega_0 = ${angularFreq.toFixed(2)}\\text{ rad/s}`} /></span>
                </div>
              </td>
            </tr>

            {/* Row 3: Sampling Frequency & Nyquist */}
            <tr className="hover:bg-[var(--raised)]/60 transition-colors">
              <td className="py-3.5 px-5 font-semibold">Sampling Rate &amp; Nyquist</td>
              <td className="py-3.5 px-5">
                <KatexMath math="f_{\text{Nyquist}} = \frac{F_s}{2} \ge f_{\max}" />
              </td>
              <td className="py-3.5 px-5 font-mono font-bold">
                <div className="space-y-0.5">
                  <KatexMath math={`F_s = ${params.samplingRate.toFixed(1)}\\text{ Hz}`} />
                  <div className="text-[11px] font-normal text-[var(--muted)]">
                    <KatexMath math={`f_{\\text{Nyq}} = ${nyquistFrequency.toFixed(1)}\\text{ Hz}`} />
                  </div>
                </div>
              </td>
              <td className="py-3.5 px-5">
                {isNyquistSatisfied ? (
                  <span className="inline-flex items-center gap-1.5 text-[var(--action)] font-medium">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[var(--action)]" />
                    <span>Criterion satisfied (<KatexMath math={`F_s \\ge 2 f_0`} />)</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-amber-600 dark:text-amber-400 font-medium">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
                    <span>Aliasing active: folded to <KatexMath math={`${aliasedFrequency?.toFixed(2)}\\text{ Hz}`} /></span>
                  </span>
                )}
              </td>
            </tr>

            {/* Row 4: Sample Count N */}
            <tr className="hover:bg-[var(--raised)]/60 transition-colors">
              <td className="py-3.5 px-5 font-semibold">Discrete Sample Count</td>
              <td className="py-3.5 px-5">
                <KatexMath math="n \in \{0, 1, 2, \dots, N-1\}" />
              </td>
              <td className="py-3.5 px-5 font-mono font-bold">
                <KatexMath math={`N = ${params.sampleCount}`} />
              </td>
              <td className="py-3.5 px-5 text-[var(--muted)]">
                <span>Sampling step <KatexMath math={`T_s = \\frac{1}{F_s} = ${(1 / params.samplingRate).toFixed(4)}\\text{ s}`} /></span>
              </td>
            </tr>

            {/* Row 5: Observation Duration Window */}
            <tr className="hover:bg-[var(--raised)]/60 transition-colors">
              <td className="py-3.5 px-5 font-semibold">Observation Window</td>
              <td className="py-3.5 px-5">
                <KatexMath math="T_{\text{obs}} = \frac{N}{F_s} = N \cdot T_s" />
              </td>
              <td className="py-3.5 px-5 font-mono font-bold">
                <KatexMath math={`T_{\\text{obs}} = ${observationDuration.toFixed(3)}\\text{ s}`} />
              </td>
              <td className="py-3.5 px-5 text-[var(--muted)]">
                <div className="flex items-center gap-2">
                  <span>Captured cycles:</span>
                  <KatexMath math={`M = f_0 \\cdot T_{\\text{obs}} = ${totalCycles.toFixed(2)}`} />
                </div>
              </td>
            </tr>

            {/* Row 6: Frequency Resolution */}
            <tr className="hover:bg-[var(--raised)]/60 transition-colors">
              <td className="py-3.5 px-5 font-semibold">Spectral Bin Spacing</td>
              <td className="py-3.5 px-5">
                <KatexMath math="\Delta f = \frac{F_s}{N} = \frac{1}{T_{\text{obs}}}" />
              </td>
              <td className="py-3.5 px-5 font-mono font-bold">
                <KatexMath math={`\\Delta f = ${frequencyResolution.toFixed(3)}\\text{ Hz}`} />
              </td>
              <td className="py-3.5 px-5 text-[var(--muted)]">
                <span>Rayleigh discrete frequency resolution limit</span>
              </td>
            </tr>

            {/* Row 7: Dominant Peak Detection */}
            <tr className="hover:bg-[var(--raised)]/60 transition-colors">
              <td className="py-3.5 px-5 font-semibold">Dominant Peak Detected</td>
              <td className="py-3.5 px-5">
                <KatexMath math="f_{\text{peak}} = k^* \cdot \Delta f, \quad k^* = \arg\max_k |X[k]|" />
              </td>
              <td className="py-3.5 px-5 font-mono font-bold">
                <div className="space-y-0.5">
                  <KatexMath math={`f_{\\text{detected}} = ${dominantFrequency.toFixed(3)}\\text{ Hz}`} />
                  <div className="text-[11px] font-normal text-[var(--muted)]">
                    <KatexMath math={`|X[k^*]| = ${peakMagnitude.toFixed(3)}`} />
                  </div>
                </div>
              </td>
              <td className="py-3.5 px-5">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-2 py-0.5 rounded bg-[var(--action)] text-[var(--on-action)] font-mono font-semibold text-[10px]">
                    Bin <KatexMath math={`k^* = ${peakBinIndex}`} />
                  </span>
                  {freqDiff < 1e-4 ? (
                    <span className="text-[var(--action)] font-medium">
                      Exact grid alignment (<KatexMath math={`f_{\\text{peak}} = f_0`} />)
                    </span>
                  ) : (
                    <span className="text-[var(--muted)]">
                      Discretization offset: <KatexMath math={`\\delta = ${freqDiff.toFixed(3)}\\text{ Hz}`} />
                    </span>
                  )}
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
