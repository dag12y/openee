/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { BookOpen, Waves, Cpu, ShieldCheck } from 'lucide-react';

export default function EducationalPanel() {
  return (
    <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-5 sm:p-6 shadow-xs space-y-4">
      {/* Header */}
      <div className="flex items-center gap-2 pb-3 border-b border-[var(--border)]">
        <BookOpen className="w-4 h-4 text-[var(--muted)]" />
        <h3 className="font-bold text-sm text-[var(--ink)] tracking-tight">
          Educational Insights: Time Domain vs. Frequency Domain &amp; The DFT
        </h3>
      </div>

      {/* Grid of Key Concepts */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
        {/* Concept 1 */}
        <div className="p-3.5 rounded-lg bg-[var(--raised)] border border-[var(--border)] space-y-1.5">
          <div className="flex items-center gap-1.5 font-bold text-[var(--ink)]">
            <span>1. Time Domain vs. Frequency Domain</span>
          </div>
          <p className="text-[var(--muted)] leading-relaxed">
            The <strong className="text-[var(--ink)]">time domain</strong> shows how a signal’s amplitude evolves from moment to moment. In contrast,
            the <strong className="text-[var(--ink)]">frequency domain</strong> decomposes the waveform into its constituent sinusoidal tones, revealing
            which frequencies exist and their relative strengths.
          </p>
        </div>

        {/* Concept 2 */}
        <div className="p-3.5 rounded-lg bg-[var(--raised)] border border-[var(--border)] space-y-1.5">
          <div className="flex items-center gap-1.5 font-bold text-[var(--ink)]">
            <Cpu className="w-3.5 h-3.5 text-[var(--muted)]" />
            <span>2. The DFT &amp; FFT Algorithm</span>
          </div>
          <p className="text-[var(--muted)] leading-relaxed">
            The <strong className="text-[var(--ink)]">Discrete Fourier Transform (DFT)</strong> is the mathematical transform that converts a discrete sequence
            of <em className="font-mono">N</em> samples into discrete frequency bins. The <strong className="text-[var(--ink)]">Fast Fourier Transform (FFT)</strong> is
            not a different transform, but an efficient algorithm that computes the DFT in <em className="font-mono">O(N log N)</em> operations instead of <em className="font-mono">O(N²)</em>.
          </p>
        </div>

        {/* Concept 3 */}
        <div className="p-3.5 rounded-lg bg-[var(--raised)] border border-[var(--border)] space-y-1.5">
          <div className="flex items-center gap-1.5 font-bold text-[var(--ink)]">
            <ShieldCheck className="w-3.5 h-3.5 text-[var(--muted)]" />
            <span>3. Nyquist Sampling &amp; Aliasing</span>
          </div>
          <p className="text-[var(--muted)] leading-relaxed">
            To uniquely reconstruct a signal without ambiguity, the sampling rate must exceed twice the highest frequency:{' '}
            <strong className="font-mono font-semibold text-[var(--ink)]">F<sub>s</sub> &gt; 2f<sub>max</sub></strong>. If this criterion is violated,
            high frequencies fold into lower ones as false ghost peaks (aliasing).
          </p>
        </div>

        {/* Concept 4 */}
        <div className="p-3.5 rounded-lg bg-[var(--raised)] border border-[var(--border)] space-y-1.5">
          <div className="flex items-center gap-1.5 font-bold text-[var(--ink)]">
            <Waves className="w-3.5 h-3.5 text-[var(--muted)]" />
            <span>4. Frequency-Bin Spacing (Δf)</span>
          </div>
          <p className="text-[var(--muted)] leading-relaxed">
            The separation between discrete frequency bins is strictly given by{' '}
            <strong className="font-mono font-semibold text-[var(--ink)]">Δf = F<sub>s</sub> / N = 1 / T<sub>obs</sub></strong>.
            To achieve finer spectral resolution (smaller Δf), one must increase the total observation duration <em className="font-mono">T<sub>obs</sub></em>.
          </p>
        </div>

        {/* Concept 5 */}
        <div className="p-3.5 rounded-lg bg-[var(--raised)] border border-[var(--border)] space-y-1.5">
          <div className="flex items-center gap-1.5 font-bold text-[var(--ink)]">
            <span>5. Single-Sided Normalization</span>
          </div>
          <p className="text-[var(--muted)] leading-relaxed">
            For real signals, negative frequency components mirror positive ones. Multiplying AC bins by{' '}
            <strong className="font-mono font-semibold text-[var(--ink)]">2/N</strong> recovers the true peak amplitude <em className="font-mono">A</em> of a cosine or sine tone in physical units.
          </p>
        </div>

        {/* Concept 6 */}
        <div className="p-3.5 rounded-lg bg-[var(--raised)] border border-[var(--border)] space-y-1.5">
          <div className="flex items-center gap-1.5 font-bold text-[var(--ink)]">
            <span>6. Finite Observation &amp; Leakage</span>
          </div>
          <p className="text-[var(--muted)] leading-relaxed">
            If a continuous frequency does not land exactly on an integer multiple of Δf, its energy is partitioned across neighboring bins
            due to rectangular window truncation (the picket-fence effect).
          </p>
        </div>
      </div>
    </div>
  );
}
