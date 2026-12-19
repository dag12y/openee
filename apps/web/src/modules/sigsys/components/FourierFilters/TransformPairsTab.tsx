/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useId } from 'react';
import { TransformPairId } from './types';
import { ExplanationToggle } from '../../../WorkbenchChrome';
import KatexMath from '../FourierTransforms/KatexMath';
import { BookOpen, Sliders, RotateCcw, ArrowLeftRight } from 'lucide-react';

interface PairMeta {
  id: TransformPairId;
  title: string;
  shortTitle: string;
  timeFormula: string;
  freqFormula: string;
  summary: string;
}

const TRANSFORM_PAIRS: PairMeta[] = [
  {
    id: 'rect-sinc',
    title: 'Rectangular Pulse ↔ Sinc Function',
    shortTitle: 'Rect ↔ Sinc',
    timeFormula: 'x(t) = A \\cdot \\text{rect}\\!\\left(\\frac{t}{\\tau}\\right)',
    freqFormula: 'X(f) = A\\tau \\, \\text{sinc}(f\\tau) = A\\tau \\frac{\\sin(\\pi f \\tau)}{\\pi f \\tau}',
    summary: 'Sharp time localization over width τ produces infinite oscillatory sinc sidelobes with first nulls at f = ±1/τ.',
  },
  {
    id: 'gaussian-gaussian',
    title: 'Gaussian Function ↔ Gaussian Function',
    shortTitle: 'Gaussian ↔ Gaussian',
    timeFormula: 'x(t) = A \\exp\\!\\left(-\\frac{t^2}{2\\sigma^2}\\right)',
    freqFormula: 'X(f) = A\\sigma\\sqrt{2\\pi}\\exp\\!\\left(-2\\pi^2\\sigma^2 f^2\\right)',
    summary: 'The Gaussian is its own Fourier transform and uniquely achieves the lower bound of the time-bandwidth uncertainty principle.',
  },
  {
    id: 'exp-lorentzian',
    title: 'Decaying Exponential ↔ Complex Lorentzian',
    shortTitle: 'Exponential ↔ Lorentzian',
    timeFormula: 'x(t) = A\\,e^{-at}\\,u(t), \\quad a > 0',
    freqFormula: 'X(j\\omega) = \\frac{A}{a + j\\omega} = \\frac{Aa}{a^2+\\omega^2} - j\\frac{A\\omega}{a^2+\\omega^2}',
    summary: 'A causal one-sided exponential decay maps to a complex Lorentzian spectrum whose −3 dB bandwidth equals the decay rate a.',
  },
  {
    id: 'impulse-constant',
    title: 'Dirac Impulse δ(t) ↔ Constant 1',
    shortTitle: 'Impulse δ(t) ↔ Constant',
    timeFormula: 'x(t) = A\\,\\delta(t)',
    freqFormula: 'X(f) = A \\quad (\\text{constant } 1 \\text{ when } A = 1)',
    summary: 'Infinitesimal concentration at t = 0 requires equal spectral contribution across all frequencies from −∞ to +∞.',
  },
  {
    id: 'sinusoid-impulses',
    title: 'Cosine / Sine Waves ↔ Frequency Impulses',
    shortTitle: 'Cos / Sin ↔ Impulses',
    timeFormula: 'x(t) = A\\cos(2\\pi f_0 t) \\;\\text{ or }\\; A\\sin(2\\pi f_0 t)',
    freqFormula: 'X_{\\cos}(f) = \\frac{A}{2}[\\delta(f-f_0)+\\delta(f+f_0)], \\quad X_{\\sin}(f) = \\frac{A}{2j}[\\delta(f-f_0)-\\delta(f+f_0)]',
    summary: 'Pure eternal sinusoids concentrate all spectral energy into conjugate-symmetric Dirac impulses at ±f₀.',
  },
];

export default function TransformPairsTab() {
  const [selectedPair, setSelectedPair] = useState<TransformPairId>('rect-sinc');

  // Interactive parameters per pair
  const [amplitude, setAmplitude] = useState<number>(1.0);
  const [tau, setTau] = useState<number>(1.0);              // Rect pulse width (s)
  const [showSincMag, setShowSincMag] = useState<boolean>(false);
  const [sigma, setSigma] = useState<number>(0.45);         // Gaussian std dev (s)
  const [decayA, setDecayA] = useState<number>(1.5);        // Exponential decay rate (1/s)
  const [lorentzView, setLorentzView] = useState<'mag' | 'reim' | 'phase'>('mag');
  const [impulseEps, setImpulseEps] = useState<number>(0.0); // 0 = ideal Dirac delta
  const [sinusoidType, setSinusoidType] = useState<'cos' | 'sin'>('cos');
  const [sinFreq, setSinFreq] = useState<number>(2.0);      // Hz
  const [sinFreqView, setSinFreqView] = useState<'signed' | 'mag'>('signed');

  // Hover inspection positions (normalized [0, 1] across plot innerWidth)
  const [hoverTimeX, setHoverTimeX] = useState<number | null>(null);
  const [hoverFreqX, setHoverFreqX] = useState<number | null>(null);

  const timeClipId = useId();
  const freqClipId = useId();

  const pairMeta = useMemo(
    () => TRANSFORM_PAIRS.find((p) => p.id === selectedPair) ?? TRANSFORM_PAIRS[0],
    [selectedPair]
  );

  const handleResetPair = () => {
    setAmplitude(1.0);
    setTau(1.0);
    setSigma(0.45);
    setDecayA(1.5);
    setImpulseEps(0.0);
    setSinFreq(2.0);
    setSinusoidType('cos');
    setLorentzView('mag');
    setShowSincMag(false);
    setSinFreqView('signed');
  };

  // Fixed coordinate domains per pair so stretching/compressing in time visibly transforms frequency
  const domains = useMemo(() => {
    switch (selectedPair) {
      case 'rect-sinc':
        return { tMin: -4, tMax: 4, fMin: -6, fMax: 6, freqAxisLabel: 'Frequency f (Hz)' };
      case 'gaussian-gaussian':
        return { tMin: -4, tMax: 4, fMin: -3, fMax: 3, freqAxisLabel: 'Frequency f (Hz)' };
      case 'exp-lorentzian':
        return { tMin: -1, tMax: 5, fMin: -15, fMax: 15, freqAxisLabel: 'Angular Frequency ω (rad/s)' };
      case 'impulse-constant':
        return { tMin: -2, tMax: 2, fMin: -6, fMax: 6, freqAxisLabel: 'Frequency f (Hz)' };
      case 'sinusoid-impulses':
        return { tMin: -1.5, tMax: 1.5, fMin: -6, fMax: 6, freqAxisLabel: 'Frequency f (Hz)' };
    }
  }, [selectedPair]);

  // SVG dimensions for side-by-side synchronized plots
  const width = 560;
  const height = 270;
  const padding = { top: 24, right: 24, bottom: 42, left: 58 };
  const innerWidth = width - padding.left - padding.right;
  const innerHeight = height - padding.top - padding.bottom;

  // Evaluate time-domain curve
  const timeData = useMemo(() => {
    const { tMin, tMax } = domains;
    const numPts = 440;
    const pts: { t: number; y: number }[] = [];

    for (let i = 0; i <= numPts; i++) {
      const t = tMin + (i / numPts) * (tMax - tMin);
      let y = 0;

      if (selectedPair === 'rect-sinc') {
        y = Math.abs(t) <= tau / 2 ? amplitude : 0;
      } else if (selectedPair === 'gaussian-gaussian') {
        y = amplitude * Math.exp(-(t * t) / (2 * sigma * sigma));
      } else if (selectedPair === 'exp-lorentzian') {
        y = t >= 0 ? amplitude * Math.exp(-decayA * t) : 0;
      } else if (selectedPair === 'impulse-constant') {
        if (impulseEps > 0) {
          y = Math.abs(t) <= impulseEps / 2 ? amplitude / impulseEps : 0;
        } else {
          y = 0;
        }
      } else if (selectedPair === 'sinusoid-impulses') {
        y =
          sinusoidType === 'cos'
            ? amplitude * Math.cos(2 * Math.PI * sinFreq * t)
            : amplitude * Math.sin(2 * Math.PI * sinFreq * t);
      }

      pts.push({ t, y });
    }

    let yMin = 0;
    let yMax = amplitude * 1.25;

    if (selectedPair === 'sinusoid-impulses') {
      yMin = -2.8;
      yMax = 2.8;
    } else if (selectedPair === 'impulse-constant') {
      yMin = -0.3;
      yMax = impulseEps > 0 ? Math.max(3.2, (amplitude / impulseEps) * 1.15) : 3.2;
    } else {
      yMin = -0.25;
      yMax = 2.9;
    }

    return { pts, yMin, yMax };
  }, [selectedPair, domains, amplitude, tau, sigma, decayA, impulseEps, sinusoidType, sinFreq]);

  // Evaluate frequency-domain curve
  const freqData = useMemo(() => {
    const { fMin, fMax } = domains;
    const numPts = 480;
    const pts: { f: number; y: number; y2?: number }[] = [];

    for (let i = 0; i <= numPts; i++) {
      const f = fMin + (i / numPts) * (fMax - fMin);
      let y = 0;
      let y2: number | undefined;

      if (selectedPair === 'rect-sinc') {
        const arg = Math.PI * f * tau;
        y = Math.abs(arg) < 1e-8 ? amplitude * tau : (amplitude * tau * Math.sin(arg)) / arg;
        y2 = Math.abs(y);
      } else if (selectedPair === 'gaussian-gaussian') {
        const peak = amplitude * sigma * Math.sqrt(2 * Math.PI);
        y = peak * Math.exp(-2 * Math.PI * Math.PI * sigma * sigma * f * f);
      } else if (selectedPair === 'exp-lorentzian') {
        const w = f; // domains fMin..fMax is angular frequency omega for Lorentzian
        const denom = decayA * decayA + w * w;
        if (lorentzView === 'mag') {
          y = amplitude / Math.sqrt(denom);
        } else if (lorentzView === 'reim') {
          y = (amplitude * decayA) / denom;       // Real (Absorption)
          y2 = (-amplitude * w) / denom;          // Imag (Dispersion)
        } else {
          y = -Math.atan2(w, decayA);             // Phase in radians
        }
      } else if (selectedPair === 'impulse-constant') {
        if (impulseEps > 0) {
          const arg = Math.PI * f * impulseEps;
          y = Math.abs(arg) < 1e-8 ? amplitude : (amplitude * Math.sin(arg)) / arg;
        } else {
          y = amplitude;
        }
      } else if (selectedPair === 'sinusoid-impulses') {
        y = 0;
      }

      pts.push(y2 !== undefined ? { f, y, y2 } : { f, y });
    }

    let yMin = -0.5;
    let yMax = 4.0;

    if (selectedPair === 'rect-sinc') {
      yMin = -1.6;
      yMax = 5.5;
    } else if (selectedPair === 'gaussian-gaussian') {
      yMin = -0.3;
      yMax = 5.5;
    } else if (selectedPair === 'exp-lorentzian') {
      if (lorentzView === 'phase') {
        yMin = -Math.PI / 2 - 0.3;
        yMax = Math.PI / 2 + 0.3;
      } else if (lorentzView === 'reim') {
        yMin = -3.0;
        yMax = 3.5;
      } else {
        yMin = -0.3;
        yMax = 4.0;
      }
    } else if (selectedPair === 'impulse-constant') {
      yMin = -0.8;
      yMax = 3.2;
    } else if (selectedPair === 'sinusoid-impulses') {
      yMin = sinFreqView === 'mag' ? -0.2 : -1.6;
      yMax = 1.6;
    }

    return { pts, yMin, yMax };
  }, [selectedPair, domains, amplitude, tau, sigma, decayA, lorentzView, impulseEps, sinFreqView]);

  const txScale = (t: number) =>
    padding.left + ((t - domains.tMin) / (domains.tMax - domains.tMin)) * innerWidth;
  const tyScale = (y: number) =>
    padding.top + innerHeight - ((y - timeData.yMin) / (timeData.yMax - timeData.yMin)) * innerHeight;

  const fxScale = (f: number) =>
    padding.left + ((f - domains.fMin) / (domains.fMax - domains.fMin)) * innerWidth;
  const fyScale = (y: number) =>
    padding.top + innerHeight - ((y - freqData.yMin) / (freqData.yMax - freqData.yMin)) * innerHeight;

  const timePathD = useMemo(() => {
    return timeData.pts
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${txScale(p.t).toFixed(2)} ${tyScale(p.y).toFixed(2)}`)
      .join(' ');
  }, [timeData]);

  const freqPathD = useMemo(() => {
    return freqData.pts
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${fxScale(p.f).toFixed(2)} ${fyScale(p.y).toFixed(2)}`)
      .join(' ');
  }, [freqData]);

  const freqPath2D = useMemo(() => {
    if (!freqData.pts[0] || freqData.pts[0].y2 === undefined) return '';
    return freqData.pts
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${fxScale(p.f).toFixed(2)} ${fyScale(p.y2 ?? 0).toFixed(2)}`)
      .join(' ');
  }, [freqData]);

  // Axis ticks
  const timeXTicks = useMemo(() => {
    const ticks: number[] = [];
    const count = 7;
    for (let i = 0; i < count; i++) {
      ticks.push(domains.tMin + (i / (count - 1)) * (domains.tMax - domains.tMin));
    }
    return ticks;
  }, [domains]);

  const freqXTicks = useMemo(() => {
    const ticks: number[] = [];
    const count = 7;
    for (let i = 0; i < count; i++) {
      ticks.push(domains.fMin + (i / (count - 1)) * (domains.fMax - domains.fMin));
    }
    return ticks;
  }, [domains]);

  const timeYTicks = useMemo(() => {
    const ticks: number[] = [];
    const count = 5;
    for (let i = 0; i < count; i++) {
      ticks.push(timeData.yMin + (i / (count - 1)) * (timeData.yMax - timeData.yMin));
    }
    return ticks;
  }, [timeData]);

  const freqYTicks = useMemo(() => {
    const ticks: number[] = [];
    const count = 5;
    for (let i = 0; i < count; i++) {
      ticks.push(freqData.yMin + (i / (count - 1)) * (freqData.yMax - freqData.yMin));
    }
    return ticks;
  }, [freqData]);

  // Hover readouts
  const hoveredTimeSample = useMemo(() => {
    if (hoverTimeX === null) return null;
    const idx = Math.min(timeData.pts.length - 1, Math.max(0, Math.round(hoverTimeX * (timeData.pts.length - 1))));
    return timeData.pts[idx];
  }, [hoverTimeX, timeData]);

  const hoveredFreqSample = useMemo(() => {
    if (hoverFreqX === null) return null;
    const idx = Math.min(freqData.pts.length - 1, Math.max(0, Math.round(hoverFreqX * (freqData.pts.length - 1))));
    return freqData.pts[idx];
  }, [hoverFreqX, freqData]);

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-6 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <h2 className="text-lg sm:text-xl font-bold text-[var(--ink)] tracking-tight">
            Common Fourier Transform Pairs Library
          </h2>
          <p className="text-xs sm:text-sm text-[var(--muted)] max-w-3xl leading-relaxed">
            Canonical analytical Fourier transform pairs with synchronized time-domain and frequency-domain plots.
          </p>
        </div>

        <button
          type="button"
          onClick={handleResetPair}
          className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[var(--raised)] hover:border-[var(--muted)] text-[var(--ink)] font-semibold text-xs border border-[var(--border)] transition-colors self-start lg:self-auto shrink-0"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Reset Pair Defaults</span>
        </button>
      </div>

      {/* Pair Selector Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
        {TRANSFORM_PAIRS.map((pair, idx) => {
          const isActive = selectedPair === pair.id;
          return (
            <button
              key={pair.id}
              type="button"
              onClick={() => setSelectedPair(pair.id)}
              className={`p-3.5 rounded-xl border text-left transition-all flex flex-col justify-between gap-1.5 ${
                isActive
                  ? 'bg-[var(--action)] text-[var(--on-action)] border-[var(--action)] shadow-sm'
                  : 'bg-[var(--panel)] text-[var(--ink)] border-[var(--border)] hover:bg-[var(--raised)]'
              }`}
            >
              <span
                className={`text-[10px] font-mono font-bold ${
                  isActive ? 'opacity-85' : 'text-[var(--muted)]'
                }`}
              >
                PAIR 0{idx + 1}
              </span>
              <span className="text-xs font-bold leading-snug">{pair.shortTitle}</span>
            </button>
          );
        })}
      </div>

      {/* Formula & Interactive Parameter Deck */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Analytical Pair Equations Card (7 cols) */}
        <div className="lg:col-span-7 bg-[var(--panel)] border border-[var(--border)] rounded-xl p-5 shadow-xs flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--border)]">
            <div className="flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-[var(--muted)]" />
              <h3 className="font-bold text-sm sm:text-base text-[var(--ink)]">{pairMeta!.title}</h3>
            </div>
            <span className="text-[11px] font-mono text-[var(--muted)] hidden sm:inline">Analytical CTFT Pair</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-11 gap-3 items-center">
            <div className="sm:col-span-5 p-3.5 rounded-lg bg-[var(--raised)] border border-[var(--border)] space-y-1">
              <span className="text-[10px] font-mono font-bold uppercase text-[var(--action)] block">
                Time Domain x(t)
              </span>
              <div className="overflow-x-auto py-1 text-xs sm:text-sm text-[var(--ink)]">
                <KatexMath math={pairMeta!.timeFormula} />
              </div>
            </div>

            <div className="sm:col-span-1 flex items-center justify-center">
              <div className="w-8 h-8 rounded-lg bg-[var(--raised)] border border-[var(--border)] flex items-center justify-center text-[var(--ink)]">
                <ArrowLeftRight className="w-4 h-4" />
              </div>
            </div>

            <div className="sm:col-span-5 p-3.5 rounded-lg bg-[var(--raised)] border border-[var(--border)] space-y-1">
              <span className="text-[10px] font-mono font-bold uppercase text-[var(--action)] block">
                Frequency Domain X(f) / X(jω)
              </span>
              <div className="overflow-x-auto py-1 text-xs sm:text-sm text-[var(--ink)]">
                <KatexMath math={pairMeta!.freqFormula} />
              </div>
            </div>
          </div>

          <ExplanationToggle title="Physical Meaning">
            <p className="text-xs text-[var(--muted)] leading-relaxed">{pairMeta!.summary}</p>
          </ExplanationToggle>
        </div>

        {/* Pair-Specific Interactive Controls & Live Scaling Readouts (5 cols) */}
        <div className="lg:col-span-5 bg-[var(--panel)] border border-[var(--border)] rounded-xl p-5 shadow-xs flex flex-col justify-between gap-4">
          <div className="flex items-center gap-2 pb-2 border-b border-[var(--border)]">
            <Sliders className="w-4 h-4 text-[var(--muted)]" />
            <h3 className="font-bold text-xs uppercase tracking-wider font-mono text-[var(--ink)]">
              Interactive Pair Parameters
            </h3>
          </div>

          <div className="space-y-3.5">
            {/* Amplitude control (shared cleanly across all pairs) */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[var(--muted)]">
                  Amplitude <KatexMath math="(A)" />:
                </span>
                <span className="font-mono font-bold text-[var(--ink)] tabular-nums">{amplitude.toFixed(2)}</span>
              </div>
              <input
                type="range"
                data-ai="amplitude"
                min="0.5"
                max="2.5"
                step="0.1"
                value={amplitude}
                onChange={(e) => setAmplitude(parseFloat(e.target.value))}
                className="studio-slider w-full"
              />
            </div>

            {/* Pair 1: Pulse width tau */}
            {selectedPair === 'rect-sinc' && (
              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[var(--muted)]">
                    Pulse Width <KatexMath math="(\tau)" />:
                  </span>
                  <span className="font-mono font-bold text-[var(--ink)] tabular-nums">{tau.toFixed(2)} s</span>
                </div>
                <input
                  type="range"
                  data-ai="pulse width" data-unit="s"
                  min="0.25"
                  max="4.0"
                  step="0.05"
                  value={tau}
                  onChange={(e) => setTau(parseFloat(e.target.value))}
                  className="studio-slider w-full"
                />
                <div className="flex justify-between text-[10px] font-mono text-[var(--muted)]">
                  <span>0.25 s (Narrow → Wide Sinc)</span>
                  <span>4.0 s (Wide → Sharp Sinc)</span>
                </div>
              </div>
            )}

            {/* Pair 2: Gaussian spread sigma */}
            {selectedPair === 'gaussian-gaussian' && (
              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[var(--muted)]">
                    Gaussian Time Spread <KatexMath math="(\sigma)" />:
                  </span>
                  <span className="font-mono font-bold text-[var(--ink)] tabular-nums">{sigma.toFixed(2)} s</span>
                </div>
                <input
                  type="range"
                  data-ai="sigma"
                  min="0.15"
                  max="1.5"
                  step="0.05"
                  value={sigma}
                  onChange={(e) => setSigma(parseFloat(e.target.value))}
                  className="studio-slider w-full"
                />
                <div className="flex justify-between text-[10px] font-mono text-[var(--muted)]">
                  <span>0.15 s (Narrow Time)</span>
                  <span>1.50 s (Broad Time)</span>
                </div>
              </div>
            )}

            {/* Pair 3: Decay rate a */}
            {selectedPair === 'exp-lorentzian' && (
              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[var(--muted)]">
                    Decay Rate <KatexMath math="(a)" />:
                  </span>
                  <span className="font-mono font-bold text-[var(--ink)] tabular-nums">{decayA.toFixed(2)} s⁻¹</span>
                </div>
                <input
                  type="range"
                  data-ai="decay rate"
                  min="0.3"
                  max="5.0"
                  step="0.1"
                  value={decayA}
                  onChange={(e) => setDecayA(parseFloat(e.target.value))}
                  className="studio-slider w-full"
                />
                <div className="flex justify-between text-[10px] font-mono text-[var(--muted)]">
                  <span>0.3 s⁻¹ (Slow Decay)</span>
                  <span>5.0 s⁻¹ (Fast Decay)</span>
                </div>
              </div>
            )}

            {/* Pair 4: Impulse delta(t) limit epsilon */}
            {selectedPair === 'impulse-constant' && (
              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[var(--muted)]">
                    Pulse-Limit Width <KatexMath math="(\epsilon \to 0)" />:
                  </span>
                  <span className="font-mono font-bold text-[var(--ink)] tabular-nums">
                    {impulseEps === 0 ? '0.00 s (Ideal δ(t))' : `${impulseEps.toFixed(2)} s`}
                  </span>
                </div>
                <input
                  type="range"
                  data-ai="impulse width"
                  min="0"
                  max="0.5"
                  step="0.02"
                  value={impulseEps}
                  onChange={(e) => setImpulseEps(parseFloat(e.target.value))}
                  className="studio-slider w-full"
                />
                <div className="flex justify-between text-[10px] font-mono text-[var(--muted)]">
                  <span>0 (Ideal δ(t) ↔ A)</span>
                  <span>0.5 s (Finite Sinc Limit)</span>
                </div>
              </div>
            )}

            {/* Pair 5: Cosine / Sine selector & frequency f0 */}
            {selectedPair === 'sinusoid-impulses' && (
              <>
                <div className="flex items-center gap-1 p-1 bg-[var(--raised)] border border-[var(--border)] rounded-lg text-xs font-medium">
                  <button
                    type="button"
                    onClick={() => setSinusoidType('cos')}
                    className={`flex-1 py-1.5 rounded-md transition-colors ${
                      sinusoidType === 'cos'
                        ? 'bg-[var(--action)] text-[var(--on-action)] font-bold shadow-xs'
                        : 'text-[var(--muted)] hover:text-[var(--ink)]'
                    }`}
                  >
                    Cosine: cos(2πf₀t)
                  </button>
                  <button
                    type="button"
                    onClick={() => setSinusoidType('sin')}
                    className={`flex-1 py-1.5 rounded-md transition-colors ${
                      sinusoidType === 'sin'
                        ? 'bg-[var(--action)] text-[var(--on-action)] font-bold shadow-xs'
                        : 'text-[var(--muted)] hover:text-[var(--ink)]'
                    }`}
                  >
                    Sine: sin(2πf₀t)
                  </button>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-[var(--muted)]">
                      Wave Frequency <KatexMath math="(f_0)" />:
                    </span>
                    <span className="font-mono font-bold text-[var(--ink)] tabular-nums">{sinFreq.toFixed(2)} Hz</span>
                  </div>
                  <input
                    type="range"
                    data-ai="frequency" data-unit="Hz"
                    min="0.5"
                    max="5.0"
                    step="0.25"
                    value={sinFreq}
                    onChange={(e) => setSinFreq(parseFloat(e.target.value))}
                    className="studio-slider w-full"
                  />
                </div>
              </>
            )}
          </div>

          {/* Live Analytical Invariants Summary Strip */}
          <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[var(--border)] text-[11px] font-mono tabular-nums">
            {selectedPair === 'rect-sinc' && (
              <>
                <div className="p-2 rounded-lg bg-[var(--raised)] border border-[var(--border)]">
                  <span className="text-[var(--muted)] block text-[10px]">1st Null</span>
                  <strong className="text-[var(--ink)]">±{(1 / tau).toFixed(2)} Hz</strong>
                </div>
                <div className="p-2 rounded-lg bg-[var(--raised)] border border-[var(--border)]">
                  <span className="text-[var(--muted)] block text-[10px]">Main Lobe</span>
                  <strong className="text-[var(--ink)]">{(2 / tau).toFixed(2)} Hz</strong>
                </div>
                <div className="p-2 rounded-lg bg-[var(--raised)] border border-[var(--border)]">
                  <span className="text-[var(--muted)] block text-[10px]">Peak X(0)</span>
                  <strong className="text-[var(--action)]">{(amplitude * tau).toFixed(2)}</strong>
                </div>
              </>
            )}
            {selectedPair === 'gaussian-gaussian' && (
              <>
                <div className="p-2 rounded-lg bg-[var(--raised)] border border-[var(--border)]">
                  <span className="text-[var(--muted)] block text-[10px]">Freq σ_f</span>
                  <strong className="text-[var(--ink)]">{(1 / (2 * Math.PI * sigma)).toFixed(3)} Hz</strong>
                </div>
                <div className="p-2 rounded-lg bg-[var(--raised)] border border-[var(--border)]">
                  <span className="text-[var(--muted)] block text-[10px]">σ_t · σ_f</span>
                  <strong className="text-[var(--ink)]">1/(2π)</strong>
                </div>
                <div className="p-2 rounded-lg bg-[var(--raised)] border border-[var(--border)]">
                  <span className="text-[var(--muted)] block text-[10px]">Peak X(0)</span>
                  <strong className="text-[var(--action)]">{(amplitude * sigma * Math.sqrt(2 * Math.PI)).toFixed(2)}</strong>
                </div>
              </>
            )}
            {selectedPair === 'exp-lorentzian' && (
              <>
                <div className="p-2 rounded-lg bg-[var(--raised)] border border-[var(--border)]">
                  <span className="text-[var(--muted)] block text-[10px]">Time τ_c</span>
                  <strong className="text-[var(--ink)]">{(1 / decayA).toFixed(2)} s</strong>
                </div>
                <div className="p-2 rounded-lg bg-[var(--raised)] border border-[var(--border)]">
                  <span className="text-[var(--muted)] block text-[10px]">−3 dB ω_c</span>
                  <strong className="text-[var(--ink)]">{decayA.toFixed(2)} rad/s</strong>
                </div>
                <div className="p-2 rounded-lg bg-[var(--raised)] border border-[var(--border)]">
                  <span className="text-[var(--muted)] block text-[10px]">DC X(0)</span>
                  <strong className="text-[var(--action)]">{(amplitude / decayA).toFixed(2)}</strong>
                </div>
              </>
            )}
            {selectedPair === 'impulse-constant' && (
              <>
                <div className="p-2 rounded-lg bg-[var(--raised)] border border-[var(--border)]">
                  <span className="text-[var(--muted)] block text-[10px]">Area</span>
                  <strong className="text-[var(--ink)]">{amplitude.toFixed(2)}</strong>
                </div>
                <div className="p-2 rounded-lg bg-[var(--raised)] border border-[var(--border)]">
                  <span className="text-[var(--muted)] block text-[10px]">Support</span>
                  <strong className="text-[var(--ink)]">{impulseEps === 0 ? '0 s' : `${impulseEps.toFixed(2)} s`}</strong>
                </div>
                <div className="p-2 rounded-lg bg-[var(--raised)] border border-[var(--border)]">
                  <span className="text-[var(--muted)] block text-[10px]">Bandwidth</span>
                  <strong className="text-[var(--action)]">{impulseEps === 0 ? '∞ Hz' : `${(1 / impulseEps).toFixed(1)} Hz`}</strong>
                </div>
              </>
            )}
            {selectedPair === 'sinusoid-impulses' && (
              <>
                <div className="p-2 rounded-lg bg-[var(--raised)] border border-[var(--border)]">
                  <span className="text-[var(--muted)] block text-[10px]">Period T₀</span>
                  <strong className="text-[var(--ink)]">{(1 / sinFreq).toFixed(3)} s</strong>
                </div>
                <div className="p-2 rounded-lg bg-[var(--raised)] border border-[var(--border)]">
                  <span className="text-[var(--muted)] block text-[10px]">Impulses</span>
                  <strong className="text-[var(--ink)]">±{sinFreq.toFixed(2)} Hz</strong>
                </div>
                <div className="p-2 rounded-lg bg-[var(--raised)] border border-[var(--border)]">
                  <span className="text-[var(--muted)] block text-[10px]">Weight</span>
                  <strong className="text-[var(--action)]">
                    {sinusoidType === 'cos' ? `+${(amplitude / 2).toFixed(2)}` : `∓j${(amplitude / 2).toFixed(2)}`}
                  </strong>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* SYNCHRONIZED SIDE-BY-SIDE TIME & FREQUENCY PLOTS */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* LEFT PLOT: TIME DOMAIN x(t) */}
        <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[var(--border)]">
            <h3 className="font-bold text-sm sm:text-base text-[var(--ink)] flex items-center gap-2">
              <span>Time-Domain Signal</span>
              <KatexMath math="x(t)" />
            </h3>
            <span className="text-[11px] font-mono text-[var(--muted)] tabular-nums">
              {hoveredTimeSample
                ? `t = ${hoveredTimeSample.t.toFixed(2)} s · x = ${hoveredTimeSample.y.toFixed(3)}`
                : `t ∈ [${domains.tMin}, ${domains.tMax}] s`}
            </span>
          </div>

          <div className="bg-white text-slate-900 rounded-lg border border-[var(--border)] p-1">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="w-full h-auto overflow-visible select-none cursor-crosshair"
            onMouseMove={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const svgX = ((e.clientX - rect.left) / rect.width) * width;
              const norm = (svgX - padding.left) / innerWidth;
              if (norm >= 0 && norm <= 1) setHoverTimeX(norm);
              else setHoverTimeX(null);
            }}
            onMouseLeave={() => setHoverTimeX(null)}
          >
            <defs>
              <clipPath id={timeClipId}>
                <rect x={padding.left} y={padding.top} width={innerWidth} height={innerHeight} />
              </clipPath>
            </defs>

            {/* Grid */}
            <g stroke="#F1F5F9" strokeWidth="1">
              {timeXTicks.map((t, i) => (
                <line key={`tgx-${i}`} x1={txScale(t)} x2={txScale(t)} y1={padding.top} y2={padding.top + innerHeight} />
              ))}
              {timeYTicks.map((y, i) => (
                <line key={`tgy-${i}`} x1={padding.left} x2={padding.left + innerWidth} y1={tyScale(y)} y2={tyScale(y)} />
              ))}
            </g>

            {/* Zero Axes */}
            <line
              x1={padding.left}
              x2={padding.left + innerWidth}
              y1={tyScale(0)}
              y2={tyScale(0)}
              stroke="#94A3B8"
              strokeWidth="1.2"
              strokeDasharray="4 3"
            />
            {domains.tMin < 0 && domains.tMax > 0 && (
              <line
                x1={txScale(0)}
                x2={txScale(0)}
                y1={padding.top}
                y2={padding.top + innerHeight}
                stroke="#CBD5E1"
                strokeWidth="1.2"
              />
            )}

            {/* Time Signal Path or Ideal Dirac Arrow */}
            <g clipPath={`url(#${timeClipId})`}>
              {selectedPair === 'impulse-constant' && impulseEps === 0 ? (
                <>
                  {/* Zero baseline line */}
                  <line
                    x1={padding.left}
                    x2={padding.left + innerWidth}
                    y1={tyScale(0)}
                    y2={tyScale(0)}
                    stroke="#0284C7"
                    strokeWidth="2.2"
                  />
                  {/* Dirac Impulse Arrow at t = 0 */}
                  <line
                    x1={txScale(0)}
                    x2={txScale(0)}
                    y1={tyScale(0)}
                    y2={tyScale(amplitude)}
                    stroke="#0284C7"
                    strokeWidth="3"
                  />
                  <polygon
                    points={`${txScale(0)},${tyScale(amplitude) - 2} ${txScale(0) - 6},${tyScale(amplitude) + 10} ${txScale(0) + 6},${tyScale(amplitude) + 10}`}
                    fill="#0284C7"
                  />
                  <text
                    x={txScale(0) + 10}
                    y={tyScale(amplitude) + 8}
                    className="fill-sky-700 text-xs font-mono font-bold"
                  >
                    {amplitude.toFixed(1)}·δ(t)
                  </text>
                </>
              ) : (
                <path d={timePathD} fill="none" stroke="#0284C7" strokeWidth="2.4" />
              )}
            </g>

            {/* Hover crosshair */}
            {hoveredTimeSample && (
              <g>
                <line
                  x1={txScale(hoveredTimeSample.t)}
                  x2={txScale(hoveredTimeSample.t)}
                  y1={padding.top}
                  y2={padding.top + innerHeight}
                  stroke="#0F172A"
                  strokeWidth="1"
                  strokeDasharray="3 3"
                  opacity="0.5"
                />
                {!(selectedPair === 'impulse-constant' && impulseEps === 0) && (
                  <circle
                    cx={txScale(hoveredTimeSample.t)}
                    cy={tyScale(hoveredTimeSample.y)}
                    r="4.5"
                    fill="#0369A1"
                    stroke="#0F172A"
                    strokeWidth="1.5"
                  />
                )}
              </g>
            )}

            {/* Ticks */}
            {timeXTicks.map((t, i) => (
              <g key={`txt-${i}`} transform={`translate(${txScale(t)}, ${padding.top + innerHeight})`}>
                <line y1="0" y2="4" stroke="#64748B" />
                <text y="16" textAnchor="middle" className="fill-slate-500 text-[10px] font-mono">
                  {t.toFixed(1)}
                </text>
              </g>
            ))}
            {timeYTicks.map((y, i) => (
              <g key={`tyt-${i}`} transform={`translate(${padding.left}, ${tyScale(y)})`}>
                <line x1="-4" x2="0" stroke="#64748B" />
                <text x="-8" y="3.5" textAnchor="end" className="fill-slate-500 text-[10px] font-mono">
                  {y.toFixed(1)}
                </text>
              </g>
            ))}

            <text x={padding.left + innerWidth / 2} y={height - 8} textAnchor="middle" className="fill-slate-700 text-xs font-semibold">
              Time t (seconds)
            </text>
            <text
              transform={`rotate(-90) translate(-${padding.top + innerHeight / 2}, 16)`}
              textAnchor="middle"
              className="fill-slate-700 text-xs font-semibold"
            >
              Amplitude x(t)
            </text>
          </svg>
          </div>
        </div>

        {/* RIGHT PLOT: FREQUENCY DOMAIN X(f) / X(jω) */}
        <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-5 shadow-xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[var(--border)]">
            <h3 className="font-bold text-sm sm:text-base text-[var(--ink)] flex items-center gap-2">
              <span>Frequency-Domain Spectrum</span>
              <KatexMath math={selectedPair === 'exp-lorentzian' ? 'X(j\\omega)' : 'X(f)'} />
            </h3>

            {/* Pair-specific view toggles */}
            {selectedPair === 'rect-sinc' && (
              <label className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--muted)] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={showSincMag}
                  onChange={(e) => setShowSincMag(e.target.checked)}
                  className="rounded border-[var(--border)] accent-[var(--action)] focus:ring-0"
                />
                <span>Overlay |X(f)|</span>
              </label>
            )}

            {selectedPair === 'exp-lorentzian' && (
              <div className="flex items-center gap-1 p-0.5 bg-[var(--raised)] border border-[var(--border)] rounded-lg text-[11px] font-medium">
                <button
                  type="button"
                  onClick={() => setLorentzView('mag')}
                  className={`px-2 py-0.5 rounded-md transition-colors ${lorentzView === 'mag' ? 'bg-[var(--action)] text-[var(--on-action)] font-bold shadow-xs' : 'text-[var(--muted)] hover:text-[var(--ink)]'}`}
                >
                  |X(jω)|
                </button>
                <button
                  type="button"
                  onClick={() => setLorentzView('reim')}
                  className={`px-2 py-0.5 rounded-md transition-colors ${lorentzView === 'reim' ? 'bg-[var(--action)] text-[var(--on-action)] font-bold shadow-xs' : 'text-[var(--muted)] hover:text-[var(--ink)]'}`}
                >
                  Re &amp; Im
                </button>
                <button
                  type="button"
                  onClick={() => setLorentzView('phase')}
                  className={`px-2 py-0.5 rounded-md transition-colors ${lorentzView === 'phase' ? 'bg-[var(--action)] text-[var(--on-action)] font-bold shadow-xs' : 'text-[var(--muted)] hover:text-[var(--ink)]'}`}
                >
                  ∠X(jω)
                </button>
              </div>
            )}

            {selectedPair === 'sinusoid-impulses' && (
              <div className="flex items-center gap-1 p-0.5 bg-[var(--raised)] border border-[var(--border)] rounded-lg text-[11px] font-medium">
                <button
                  type="button"
                  onClick={() => setSinFreqView('signed')}
                  className={`px-2 py-0.5 rounded-md transition-colors ${sinFreqView === 'signed' ? 'bg-[var(--action)] text-[var(--on-action)] font-bold shadow-xs' : 'text-[var(--muted)] hover:text-[var(--ink)]'}`}
                >
                  {sinusoidType === 'cos' ? 'Re{X(f)}' : 'Im{X(f)}'}
                </button>
                <button
                  type="button"
                  onClick={() => setSinFreqView('mag')}
                  className={`px-2 py-0.5 rounded-md transition-colors ${sinFreqView === 'mag' ? 'bg-[var(--action)] text-[var(--on-action)] font-bold shadow-xs' : 'text-[var(--muted)] hover:text-[var(--ink)]'}`}
                >
                  |X(f)|
                </button>
              </div>
            )}

            {selectedPair !== 'rect-sinc' && selectedPair !== 'exp-lorentzian' && selectedPair !== 'sinusoid-impulses' && (
              <span className="text-[11px] font-mono text-[var(--muted)] tabular-nums">
                {hoveredFreqSample
                  ? `f = ${hoveredFreqSample.f.toFixed(2)} Hz · X = ${hoveredFreqSample.y.toFixed(3)}`
                  : `f ∈ [${domains.fMin}, ${domains.fMax}] Hz`}
              </span>
            )}
          </div>

          <div className="bg-white text-slate-900 rounded-lg border border-[var(--border)] p-1">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="w-full h-auto overflow-visible select-none cursor-crosshair"
            onMouseMove={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const svgX = ((e.clientX - rect.left) / rect.width) * width;
              const norm = (svgX - padding.left) / innerWidth;
              if (norm >= 0 && norm <= 1) setHoverFreqX(norm);
              else setHoverFreqX(null);
            }}
            onMouseLeave={() => setHoverFreqX(null)}
          >
            <defs>
              <clipPath id={freqClipId}>
                <rect x={padding.left} y={padding.top} width={innerWidth} height={innerHeight} />
              </clipPath>
            </defs>

            {/* Grid */}
            <g stroke="#F1F5F9" strokeWidth="1">
              {freqXTicks.map((f, i) => (
                <line key={`fgx-${i}`} x1={fxScale(f)} x2={fxScale(f)} y1={padding.top} y2={padding.top + innerHeight} />
              ))}
              {freqYTicks.map((y, i) => (
                <line key={`fgy-${i}`} x1={padding.left} x2={padding.left + innerWidth} y1={fyScale(y)} y2={fyScale(y)} />
              ))}
            </g>

            {/* Zero Axes */}
            <line
              x1={padding.left}
              x2={padding.left + innerWidth}
              y1={fyScale(0)}
              y2={fyScale(0)}
              stroke="#94A3B8"
              strokeWidth="1.2"
              strokeDasharray="4 3"
            />
            <line
              x1={fxScale(0)}
              x2={fxScale(0)}
              y1={padding.top}
              y2={padding.top + innerHeight}
              stroke="#CBD5E1"
              strokeWidth="1.2"
            />

            {/* Main Frequency Plot */}
            <g clipPath={`url(#${freqClipId})`}>
              {selectedPair === 'sinusoid-impulses' ? (
                <>
                  {/* Baseline */}
                  <line
                    x1={padding.left}
                    x2={padding.left + innerWidth}
                    y1={fyScale(0)}
                    y2={fyScale(0)}
                    stroke="#0369A1"
                    strokeWidth="2"
                  />
                  {/* Impulses at -f0 and +f0 */}
                  {(() => {
                    const weight = amplitude / 2;
                    const negVal =
                      sinFreqView === 'mag'
                        ? weight
                        : sinusoidType === 'cos'
                        ? weight
                        : weight; // +j A/2 at -f0
                    const posVal =
                      sinFreqView === 'mag'
                        ? weight
                        : sinusoidType === 'cos'
                        ? weight
                        : -weight; // -j A/2 at +f0
                    const color =
                      sinFreqView === 'mag'
                        ? '#0369A1'
                        : sinusoidType === 'cos'
                        ? '#0369A1'
                        : '#E11D48';

                    const renderArrow = (fPos: number, val: number, label: string) => {
                      const cx = fxScale(fPos);
                      const y0 = fyScale(0);
                      const yTip = fyScale(val);
                      const isUp = val >= 0;
                      return (
                        <g key={label}>
                          <line x1={cx} x2={cx} y1={y0} y2={yTip} stroke={color} strokeWidth="2.8" />
                          <polygon
                            points={
                              isUp
                                ? `${cx},${yTip - 2} ${cx - 5.5},${yTip + 9} ${cx + 5.5},${yTip + 9}`
                                : `${cx},${yTip + 2} ${cx - 5.5},${yTip - 9} ${cx + 5.5},${yTip - 9}`
                            }
                            fill={color}
                          />
                          <text
                            x={cx}
                            y={isUp ? yTip - 8 : yTip + 16}
                            textAnchor="middle"
                            className="text-[11px] font-mono font-bold"
                            fill={color}
                          >
                            {label}
                          </text>
                        </g>
                      );
                    };

                    const negLabel =
                      sinFreqView === 'mag' || sinusoidType === 'cos'
                        ? `${weight.toFixed(2)} δ(f+${sinFreq.toFixed(1)})`
                        : `+j${weight.toFixed(2)} δ(f+${sinFreq.toFixed(1)})`;
                    const posLabel =
                      sinFreqView === 'mag' || sinusoidType === 'cos'
                        ? `${weight.toFixed(2)} δ(f-${sinFreq.toFixed(1)})`
                        : `-j${weight.toFixed(2)} δ(f-${sinFreq.toFixed(1)})`;

                    return (
                      <>
                        {renderArrow(-sinFreq, negVal, negLabel)}
                        {renderArrow(sinFreq, posVal, posLabel)}
                      </>
                    );
                  })()}
                </>
              ) : (
                <>
                  {/* Secondary overlay (e.g. |sinc| or Im{Lorentzian}) */}
                  {((selectedPair === 'rect-sinc' && showSincMag) ||
                    (selectedPair === 'exp-lorentzian' && lorentzView === 'reim')) && (
                    <path
                      d={freqPath2D}
                      fill="none"
                      stroke={selectedPair === 'exp-lorentzian' ? '#E11D48' : '#0F172A'}
                      strokeWidth="2"
                      strokeDasharray={selectedPair === 'rect-sinc' ? '4 3' : undefined}
                    />
                  )}
                  <path d={freqPathD} fill="none" stroke="#0369A1" strokeWidth="2.4" />
                </>
              )}
            </g>

            {/* Hover crosshair for continuous frequency curves */}
            {hoveredFreqSample && selectedPair !== 'sinusoid-impulses' && (
              <g>
                <line
                  x1={fxScale(hoveredFreqSample.f)}
                  x2={fxScale(hoveredFreqSample.f)}
                  y1={padding.top}
                  y2={padding.top + innerHeight}
                  stroke="#0F172A"
                  strokeWidth="1"
                  strokeDasharray="3 3"
                  opacity="0.5"
                />
                <circle
                  cx={fxScale(hoveredFreqSample.f)}
                  cy={fyScale(hoveredFreqSample.y)}
                  r="4.5"
                  fill="#0369A1"
                  stroke="#0F172A"
                  strokeWidth="1.5"
                />
              </g>
            )}

            {/* Ticks */}
            {freqXTicks.map((f, i) => (
              <g key={`fxt-${i}`} transform={`translate(${fxScale(f)}, ${padding.top + innerHeight})`}>
                <line y1="0" y2="4" stroke="#64748B" />
                <text y="16" textAnchor="middle" className="fill-slate-500 text-[10px] font-mono">
                  {f.toFixed(1)}
                </text>
              </g>
            ))}
            {freqYTicks.map((y, i) => (
              <g key={`fyt-${i}`} transform={`translate(${padding.left}, ${fyScale(y)})`}>
                <line x1="-4" x2="0" stroke="#64748B" />
                <text x="-8" y="3.5" textAnchor="end" className="fill-slate-500 text-[10px] font-mono">
                  {y.toFixed(1)}
                </text>
              </g>
            ))}

            <text x={padding.left + innerWidth / 2} y={height - 8} textAnchor="middle" className="fill-slate-700 text-xs font-semibold">
              {domains.freqAxisLabel}
            </text>
            <text
              transform={`rotate(-90) translate(-${padding.top + innerHeight / 2}, 16)`}
              textAnchor="middle"
              className="fill-slate-700 text-xs font-semibold"
            >
              {selectedPair === 'exp-lorentzian'
                ? lorentzView === 'mag'
                  ? '|X(jω)|'
                  : lorentzView === 'reim'
                  ? 'Re (blue) / Im (rose)'
                  : '∠X(jω) (rad)'
                : selectedPair === 'sinusoid-impulses' && sinFreqView === 'signed' && sinusoidType === 'sin'
                ? 'Im{X(f)}'
                : 'Spectrum X(f)'}
            </text>
          </svg>
          </div>

          {/* Hover readout footer when header had toggles */}
          {(selectedPair === 'rect-sinc' || selectedPair === 'exp-lorentzian' || selectedPair === 'sinusoid-impulses') && (
            <div className="pt-2 border-t border-[var(--border)] flex items-center justify-between text-[11px] font-mono text-[var(--muted)] tabular-nums">
              {hoveredFreqSample && selectedPair !== 'sinusoid-impulses' ? (
                <span>
                  {selectedPair === 'exp-lorentzian' ? 'ω' : 'f'} ={' '}
                  <strong className="text-[var(--ink)]">{hoveredFreqSample.f.toFixed(2)}</strong> · Value ={' '}
                  <strong className="text-[var(--action)]">{hoveredFreqSample.y.toFixed(3)}</strong>
                  {selectedPair === 'exp-lorentzian' && lorentzView === 'reim' && hoveredFreqSample.y2 !== undefined && (
                    <span>
                      {' '}
                      · Im = <strong className="text-rose-600 dark:text-rose-400">{hoveredFreqSample.y2.toFixed(3)}</strong>
                    </span>
                  )}
                </span>
              ) : (
                <span>
                  {selectedPair === 'sinusoid-impulses'
                    ? `Conjugate-symmetric impulses located at f = ±${sinFreq.toFixed(2)} Hz`
                    : 'Move cursor over plot to inspect analytical values'}
                </span>
              )}
              {selectedPair === 'exp-lorentzian' && lorentzView === 'reim' && (
                <span className="flex items-center gap-2">
                  <span className="text-[#0369A1] dark:text-sky-400 font-semibold">― Re</span>
                  <span className="text-rose-600 dark:text-rose-400 font-semibold">― Im</span>
                </span>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
