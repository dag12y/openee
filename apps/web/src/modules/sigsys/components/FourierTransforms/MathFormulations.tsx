/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { BookOpen, ChevronDown, ChevronUp, Copy, Check } from 'lucide-react';
import { TransformModuleTab } from './types';
import KatexMath from './KatexMath';

interface MathFormulationsProps {
  module: TransformModuleTab;
}

export default function MathFormulations({ module }: MathFormulationsProps) {
  const [isExpanded, setIsExpanded] = useState<boolean>(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const handleCopy = (key: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-xs space-y-3 font-sans">
      <div className="flex items-center justify-between border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-[#C6FF33] text-black font-extrabold flex items-center justify-center text-xs shadow-xs border border-black/15">
            <BookOpen className="w-4 h-4" />
          </div>
          <div>
            <h3 className="font-bold text-sm text-[#0F172A]">
              Rigorous Mathematical Formulations & Theorems
            </h3>
            <p className="text-[11px] text-slate-500 font-mono">
              Theoretical foundation, transform pairs, analysis/synthesis equations, and convergence criteria.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setIsExpanded(!isExpanded)}
          className="flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-50 transition-colors text-slate-700"
        >
          <span>{isExpanded ? 'Collapse Formulations' : 'Expand Formulations'}</span>
          {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>
      </div>

      {isExpanded && (
        <div className="space-y-4 pt-1 animate-fade-in">
          {/* 1. FOURIER SERIES */}
          {module === 'fourier-series' && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {/* Trigonometric Form */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 flex flex-col justify-between">
                <div>
                  <span className="text-[10px] font-mono font-bold text-slate-500 uppercase tracking-wider block mb-1">
                    1. Trigonometric Synthesis Form
                  </span>
                  <div className="bg-white p-2.5 rounded-lg border border-slate-200 shadow-2xs overflow-x-auto text-xs">
                    <KatexMath math="x(t) = a_0 + \sum_{n=1}^\infty \left[ a_n \cos(n\omega_0 t) + b_n \sin(n\omega_0 t) \right]" block />
                  </div>
                </div>
                <p className="text-[11px] text-slate-600 leading-relaxed pt-1">
                  Orthogonal basis decomposition with fundamental frequency <KatexMath math="\omega_0 = 2\pi / T_0" />.
                </p>
              </div>

              {/* Analysis Integrals */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 flex flex-col justify-between">
                <div>
                  <span className="text-[10px] font-mono font-bold text-slate-500 uppercase tracking-wider block mb-1">
                    2. Analysis Integrals (Euler-Fourier)
                  </span>
                  <div className="bg-white p-2.5 rounded-lg border border-slate-200 shadow-2xs overflow-x-auto text-xs space-y-1">
                    <KatexMath math="a_0 = \frac{1}{T_0} \int_0^{T_0} x(t) dt" block />
                    <KatexMath math="a_n = \frac{2}{T_0} \int_0^{T_0} x(t)\cos(n\omega_0 t) dt, \quad b_n = \frac{2}{T_0} \int_0^{T_0} x(t)\sin(n\omega_0 t) dt" block />
                  </div>
                </div>
                <p className="text-[11px] text-slate-600 leading-relaxed pt-1">
                  Inner product orthogonality: <KatexMath math="\int_0^T \cos(m\omega_0 t)\cos(n\omega_0 t) dt = \frac{T}{2}\delta_{mn}" />.
                </p>
              </div>

              {/* Compact Harmonic Form */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 flex flex-col justify-between">
                <div>
                  <span className="text-[10px] font-mono font-bold text-slate-500 uppercase tracking-wider block mb-1">
                    3. Compact Harmonic (Polar) Form
                  </span>
                  <div className="bg-white p-2.5 rounded-lg border border-slate-200 shadow-2xs overflow-x-auto text-xs space-y-1">
                    <KatexMath math="x(t) = C_0 + \sum_{n=1}^\infty C_n \cos(n\omega_0 t + \theta_n)" block />
                    <KatexMath math="C_n = \sqrt{a_n^2 + b_n^2}, \quad \theta_n = \operatorname{atan2}(-b_n, a_n)" block />
                  </div>
                </div>
                <p className="text-[11px] text-slate-600 leading-relaxed pt-1">
                  Harmonic amplitude-phase representation directly corresponding to rotating Euler phasor magnitudes.
                </p>
              </div>

              {/* Complex Exponential Form */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 flex flex-col justify-between">
                <div>
                  <span className="text-[10px] font-mono font-bold text-slate-500 uppercase tracking-wider block mb-1">
                    4. Complex Exponential Form
                  </span>
                  <div className="bg-white p-2.5 rounded-lg border border-slate-200 shadow-2xs overflow-x-auto text-xs space-y-1">
                    <KatexMath math="x(t) = \sum_{n=-\infty}^\infty c_n e^{j n \omega_0 t}" block />
                    <KatexMath math="c_n = \frac{1}{T_0}\int_0^{T_0} x(t) e^{-j n \omega_0 t} dt = \frac{1}{2}(a_n - j b_n)" block />
                  </div>
                </div>
                <p className="text-[11px] text-slate-600 leading-relaxed pt-1">
                  Two-sided frequency representation where <KatexMath math="|c_n|" /> is the magnitude spectrum and <KatexMath math="c_{-n} = c_n^*" />.
                </p>
              </div>

              {/* Parseval's Power Theorem */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 flex flex-col justify-between">
                <div>
                  <span className="text-[10px] font-mono font-bold text-slate-500 uppercase tracking-wider block mb-1">
                    5. Parseval's Identity (Power Conservation)
                  </span>
                  <div className="bg-white p-2.5 rounded-lg border border-slate-200 shadow-2xs overflow-x-auto text-xs">
                    <KatexMath math="P_{\text{avg}} = \frac{1}{T}\int_0^T |x(t)|^2 dt = a_0^2 + \frac{1}{2}\sum_{n=1}^\infty (a_n^2 + b_n^2) = \sum_{n=-\infty}^\infty |c_n|^2" block />
                  </div>
                </div>
                <p className="text-[11px] text-slate-600 leading-relaxed pt-1">
                  Time-domain average signal power identically equals sum of all harmonic powers.
                </p>
              </div>

              {/* Wilbraham-Gibbs Phenomenon */}
              <div className="p-3.5 rounded-xl bg-amber-50/60 border border-amber-200 space-y-1.5 flex flex-col justify-between">
                <div>
                  <span className="text-[10px] font-mono font-bold text-amber-800 uppercase tracking-wider block mb-1">
                    6. Wilbraham-Gibbs Invariance Theorem
                  </span>
                  <div className="bg-white p-2.5 rounded-lg border border-amber-300 shadow-2xs overflow-x-auto text-xs text-amber-950">
                    <KatexMath math="\Delta x_{\text{overshoot}} = \frac{2}{\pi} \operatorname{Si}(\pi) - 1 \approx 8.9490\%" block />
                  </div>
                </div>
                <p className="text-[11px] text-amber-900 leading-relaxed pt-1">
                  Peak ringing overshoot near jump discontinuities does not disappear as <KatexMath math="N \to \infty" />, even though error energy <KatexMath math="E \to 0" />.
                </p>
              </div>
            </div>
          )}

          {/* 2. FOURIER TRANSFORM */}
          {module === 'fourier-transform' && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {/* Forward CTFT */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 flex flex-col justify-between">
                <div>
                  <span className="text-[10px] font-mono font-bold text-slate-500 uppercase tracking-wider block mb-1">
                    Continuous-Time Fourier Transform (CTFT)
                  </span>
                  <div className="bg-white p-2.5 rounded-lg border border-slate-200 shadow-2xs overflow-x-auto text-xs">
                    <KatexMath math="X(j\omega) = \int_{-\infty}^\infty x(t) e^{-j\omega t} dt" block />
                  </div>
                </div>
                <p className="text-[11px] text-slate-600 leading-relaxed pt-1">
                  Maps continuous aperiodic signals into a continuous complex spectrum across all real frequencies <KatexMath math="\omega \in (-\infty, \infty)" />.
                </p>
              </div>

              {/* Inverse CTFT */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 flex flex-col justify-between">
                <div>
                  <span className="text-[10px] font-mono font-bold text-slate-500 uppercase tracking-wider block mb-1">
                    Inverse CTFT (Synthesis Integral)
                  </span>
                  <div className="bg-white p-2.5 rounded-lg border border-slate-200 shadow-2xs overflow-x-auto text-xs">
                    <KatexMath math="x(t) = \frac{1}{2\pi} \int_{-\infty}^\infty X(j\omega) e^{j\omega t} d\omega" block />
                  </div>
                </div>
                <p className="text-[11px] text-slate-600 leading-relaxed pt-1">
                  Reconstructs the continuous time-domain waveform as an infinite superposition of complex sinusoids.
                </p>
              </div>

              {/* DTFT */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 flex flex-col justify-between">
                <div>
                  <span className="text-[10px] font-mono font-bold text-slate-500 uppercase tracking-wider block mb-1">
                    Discrete-Time Fourier Transform (DTFT)
                  </span>
                  <div className="bg-white p-2.5 rounded-lg border border-slate-200 shadow-2xs overflow-x-auto text-xs space-y-1">
                    <KatexMath math="X(e^{j\Omega}) = \sum_{n=-\infty}^\infty x[n] e^{-j\Omega n}" block />
                    <KatexMath math="x[n] = \frac{1}{2\pi} \int_{-\pi}^\pi X(e^{j\Omega}) e^{j\Omega n} d\Omega" block />
                  </div>
                </div>
                <p className="text-[11px] text-slate-600 leading-relaxed pt-1">
                  Normalized digital frequency <KatexMath math="\Omega \in [-\pi, \pi]" /> produces an inherently periodic spectrum with period <KatexMath math="2\pi" />.
                </p>
              </div>

              {/* Convolution Theorem */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 flex flex-col justify-between">
                <div>
                  <span className="text-[10px] font-mono font-bold text-slate-500 uppercase tracking-wider block mb-1">
                    Convolution & Modulation Theorems
                  </span>
                  <div className="bg-white p-2.5 rounded-lg border border-slate-200 shadow-2xs overflow-x-auto text-xs space-y-1">
                    <KatexMath math="x(t) * h(t) \longleftrightarrow X(j\omega) \cdot H(j\omega)" block />
                    <KatexMath math="x(t) \cdot p(t) \longleftrightarrow \frac{1}{2\pi} [X(j\omega) * P(j\omega)]" block />
                  </div>
                </div>
                <p className="text-[11px] text-slate-600 leading-relaxed pt-1">
                  Convolutions in the time domain map to point-wise multiplication in the frequency domain.
                </p>
              </div>

              {/* Plancherel Energy */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 flex flex-col justify-between">
                <div>
                  <span className="text-[10px] font-mono font-bold text-slate-500 uppercase tracking-wider block mb-1">
                    Plancherel-Parseval Energy Relation
                  </span>
                  <div className="bg-white p-2.5 rounded-lg border border-slate-200 shadow-2xs overflow-x-auto text-xs">
                    <KatexMath math="E = \int_{-\infty}^\infty |x(t)|^2 dt = \frac{1}{2\pi} \int_{-\infty}^\infty |X(j\omega)|^2 d\omega" block />
                  </div>
                </div>
                <p className="text-[11px] text-slate-600 leading-relaxed pt-1">
                  Energy spectral density <KatexMath math="S_{xx}(\omega) = |X(j\omega)|^2" /> quantifies energy per rad/s.
                </p>
              </div>

              {/* Duality & Rect-Sinc Pair */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 flex flex-col justify-between">
                <div>
                  <span className="text-[10px] font-mono font-bold text-slate-500 uppercase tracking-wider block mb-1">
                    Canonical Transform Pairs & Duality
                  </span>
                  <div className="bg-white p-2.5 rounded-lg border border-slate-200 shadow-2xs overflow-x-auto text-xs space-y-1">
                    <KatexMath math="\operatorname{rect}(t/T) \longleftrightarrow T \operatorname{sinc}\left(\frac{\omega T}{2\pi}\right)" block />
                    <KatexMath math="e^{-a t} u(t) \longleftrightarrow \frac{1}{a + j\omega}, \quad a > 0" block />
                  </div>
                </div>
                <p className="text-[11px] text-slate-600 leading-relaxed pt-1">
                  Time rectangular pulse produces frequency sinc; exponential decay produces Lorentzian Cauchy spectrum.
                </p>
              </div>
            </div>
          )}

          {/* 3. LAPLACE TRANSFORM */}
          {module === 'laplace-transform' && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {/* Bilateral & Unilateral */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 flex flex-col justify-between">
                <div>
                  <span className="text-[10px] font-mono font-bold text-slate-500 uppercase tracking-wider block mb-1">
                    Bilateral & Unilateral Laplace Transform
                  </span>
                  <div className="bg-white p-2.5 rounded-lg border border-slate-200 shadow-2xs overflow-x-auto text-xs space-y-1">
                    <KatexMath math="X(s) = \int_{-\infty}^\infty x(t) e^{-st} dt \quad (s = \sigma + j\omega)" block />
                    <KatexMath math="X_u(s) = \int_{0^-}^\infty x(t) e^{-st} dt" block />
                  </div>
                </div>
                <p className="text-[11px] text-slate-600 leading-relaxed pt-1">
                  Convergence factor <KatexMath math="e^{-\sigma t}" /> allows analysis of growing signals lacking a pure Fourier transform.
                </p>
              </div>

              {/* Connection to Fourier */}
              <div className="p-3.5 rounded-xl bg-emerald-50/60 border border-emerald-200 space-y-1.5 flex flex-col justify-between">
                <div>
                  <span className="text-[10px] font-mono font-bold text-emerald-800 uppercase tracking-wider block mb-1">
                    Connection to Continuous Fourier Transform
                  </span>
                  <div className="bg-white p-2.5 rounded-lg border border-emerald-300 shadow-2xs overflow-x-auto text-xs text-emerald-950">
                    <KatexMath math="X(j\omega) = X(s)\Big|_{s = j\omega} \quad \text{if } j\omega\text{-axis} \subset \operatorname{ROC}" block />
                  </div>
                </div>
                <p className="text-[11px] text-emerald-900 leading-relaxed pt-1">
                  The Fourier transform is the imaginary axis slice (<KatexMath math="\sigma = 0" />) of the s-plane surface.
                </p>
              </div>

              {/* Bromwich Inversion */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 flex flex-col justify-between">
                <div>
                  <span className="text-[10px] font-mono font-bold text-slate-500 uppercase tracking-wider block mb-1">
                    Inverse Laplace (Bromwich Contour)
                  </span>
                  <div className="bg-white p-2.5 rounded-lg border border-slate-200 shadow-2xs overflow-x-auto text-xs">
                    <KatexMath math="x(t) = \frac{1}{2\pi j} \int_{\sigma - j\infty}^{\sigma + j\infty} X(s) e^{st} ds" block />
                  </div>
                </div>
                <p className="text-[11px] text-slate-600 leading-relaxed pt-1">
                  Integrated along any vertical path <KatexMath math="s = \sigma + j\omega" /> lying strictly inside the Region of Convergence.
                </p>
              </div>

              {/* 2nd Order Resonator */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 flex flex-col justify-between">
                <div>
                  <span className="text-[10px] font-mono font-bold text-slate-500 uppercase tracking-wider block mb-1">
                    Standard 2nd-Order Resonator
                  </span>
                  <div className="bg-white p-2.5 rounded-lg border border-slate-200 shadow-2xs overflow-x-auto text-xs space-y-1">
                    <KatexMath math="H(s) = \frac{\omega_n^2}{s^2 + 2\zeta\omega_n s + \omega_n^2}" block />
                    <KatexMath math="s_{1,2} = -\zeta\omega_n \pm j\omega_n \sqrt{1 - \zeta^2}" block />
                  </div>
                </div>
                <p className="text-[11px] text-slate-600 leading-relaxed pt-1">
                  Underdamped for <KatexMath math="0 < \zeta < 1" /> with resonant frequency <KatexMath math="\omega_d = \omega_n\sqrt{1-\zeta^2}" />.
                </p>
              </div>

              {/* BIBO Stability */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 flex flex-col justify-between">
                <div>
                  <span className="text-[10px] font-mono font-bold text-slate-500 uppercase tracking-wider block mb-1">
                    BIBO Stability & ROC Theorem
                  </span>
                  <div className="bg-white p-2.5 rounded-lg border border-slate-200 shadow-2xs overflow-x-auto text-xs">
                    <KatexMath math="\text{BIBO Stable} \iff j\omega\text{-axis} \subset \operatorname{ROC}" block />
                  </div>
                </div>
                <p className="text-[11px] text-slate-600 leading-relaxed pt-1">
                  For causal systems, all poles must lie strictly in the open Left Half-Plane: <KatexMath math="\operatorname{Re}\{p_k\} < 0" />.
                </p>
              </div>

              {/* Initial & Final Value */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 flex flex-col justify-between">
                <div>
                  <span className="text-[10px] font-mono font-bold text-slate-500 uppercase tracking-wider block mb-1">
                    Initial & Final Value Theorems
                  </span>
                  <div className="bg-white p-2.5 rounded-lg border border-slate-200 shadow-2xs overflow-x-auto text-xs space-y-1">
                    <KatexMath math="x(0^+) = \lim_{s \to \infty} [s \cdot X(s)]" block />
                    <KatexMath math="x(\infty) = \lim_{s \to 0} [s \cdot X(s)] \quad (\text{if stable})" block />
                  </div>
                </div>
                <p className="text-[11px] text-slate-600 leading-relaxed pt-1">
                  Determines boundary initial conditions and steady-state responses without full inversion.
                </p>
              </div>
            </div>
          )}

          {/* 4. Z-TRANSFORM */}
          {module === 'z-transform' && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {/* Bilateral Z-Transform */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 flex flex-col justify-between">
                <div>
                  <span className="text-[10px] font-mono font-bold text-slate-500 uppercase tracking-wider block mb-1">
                    Bilateral & Unilateral Z-Transform
                  </span>
                  <div className="bg-white p-2.5 rounded-lg border border-slate-200 shadow-2xs overflow-x-auto text-xs space-y-1">
                    <KatexMath math="X(z) = \sum_{n=-\infty}^\infty x[n] z^{-n} \quad (z = r e^{j\Omega})" block />
                    <KatexMath math="X_u(z) = \sum_{n=0}^\infty x[n] z^{-n}" block />
                  </div>
                </div>
                <p className="text-[11px] text-slate-600 leading-relaxed pt-1">
                  Discrete counterpart of Laplace transform mapping delay operator <KatexMath math="x[n-k] \longleftrightarrow z^{-k} X(z)" /> into algebraic polynomials.
                </p>
              </div>

              {/* Unit Circle Evaluation */}
              <div className="p-3.5 rounded-xl bg-emerald-50/60 border border-emerald-200 space-y-1.5 flex flex-col justify-between">
                <div>
                  <span className="text-[10px] font-mono font-bold text-emerald-800 uppercase tracking-wider block mb-1">
                    Unit Circle & DTFT Connection
                  </span>
                  <div className="bg-white p-2.5 rounded-lg border border-emerald-300 shadow-2xs overflow-x-auto text-xs text-emerald-950">
                    <KatexMath math="X(e^{j\Omega}) = X(z)\Big|_{z = e^{j\Omega}} \quad \text{if } |z| = 1 \in \operatorname{ROC}" block />
                  </div>
                </div>
                <p className="text-[11px] text-emerald-900 leading-relaxed pt-1">
                  Evaluating <KatexMath math="X(z)" /> along the unit circle (<KatexMath math="r = 1" />) yields the Discrete-Time Fourier Transform.
                </p>
              </div>

              {/* Cauchy Inversion */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 flex flex-col justify-between">
                <div>
                  <span className="text-[10px] font-mono font-bold text-slate-500 uppercase tracking-wider block mb-1">
                    Inverse Z-Transform (Cauchy Integral)
                  </span>
                  <div className="bg-white p-2.5 rounded-lg border border-slate-200 shadow-2xs overflow-x-auto text-xs">
                    <KatexMath math="x[n] = \frac{1}{2\pi j} \oint_C X(z) z^{n-1} dz" block />
                  </div>
                </div>
                <p className="text-[11px] text-slate-600 leading-relaxed pt-1">
                  Contour integral along a counterclockwise closed path <KatexMath math="C" /> inside the annular ROC.
                </p>
              </div>

              {/* Pole Zero Geometry */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 flex flex-col justify-between">
                <div>
                  <span className="text-[10px] font-mono font-bold text-slate-500 uppercase tracking-wider block mb-1">
                    Pole-Zero Vector Geometry
                  </span>
                  <div className="bg-white p-2.5 rounded-lg border border-slate-200 shadow-2xs overflow-x-auto text-xs">
                    <KatexMath math="|H(e^{j\Omega})| = K \frac{\prod_{i=1}^M |e^{j\Omega} - z_i|}{\prod_{k=1}^N |e^{j\Omega} - p_k|}" block />
                  </div>
                </div>
                <p className="text-[11px] text-slate-600 leading-relaxed pt-1">
                  Frequency response magnitude is proportional to zero vector lengths divided by pole vector lengths.
                </p>
              </div>

              {/* Difference Equation Transfer */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 flex flex-col justify-between">
                <div>
                  <span className="text-[10px] font-mono font-bold text-slate-500 uppercase tracking-wider block mb-1">
                    Rational Transfer Function
                  </span>
                  <div className="bg-white p-2.5 rounded-lg border border-slate-200 shadow-2xs overflow-x-auto text-xs space-y-1">
                    <KatexMath math="H(z) = \frac{Y(z)}{X(z)} = \frac{\sum_{k=0}^M b_k z^{-k}}{1 + \sum_{k=1}^N a_k z^{-k}}" block />
                  </div>
                </div>
                <p className="text-[11px] text-slate-600 leading-relaxed pt-1">
                  Direct digital filter realization form; FIR when <KatexMath math="a_k = 0" />, IIR with recursive feedback.
                </p>
              </div>

              {/* Digital Stability */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 flex flex-col justify-between">
                <div>
                  <span className="text-[10px] font-mono font-bold text-slate-500 uppercase tracking-wider block mb-1">
                    Digital Filter Stability Theorem
                  </span>
                  <div className="bg-white p-2.5 rounded-lg border border-slate-200 shadow-2xs overflow-x-auto text-xs">
                    <KatexMath math="\text{Causal Stable} \iff \text{All poles } |p_k| < 1 \text{ (Inside Unit Circle)}" block />
                  </div>
                </div>
                <p className="text-[11px] text-slate-600 leading-relaxed pt-1">
                  If any pole lies on or outside the unit circle (<KatexMath math="|p_k| \ge 1" />), the impulse response diverges.
                </p>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
