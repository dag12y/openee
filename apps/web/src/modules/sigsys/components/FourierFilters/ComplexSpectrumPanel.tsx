/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useId, useMemo } from 'react';
import { FourierAnalysisResult, SignalParameters } from './types';
import KatexMath from '../FourierTransforms/KatexMath';
import { ShieldCheck, Eye, EyeOff } from 'lucide-react';

interface ComplexSpectrumPanelProps {
  analysis: FourierAnalysisResult;
  params: SignalParameters;
  spectrumMode: 'single-sided' | 'two-sided';
  onSpectrumModeChange: (mode: 'single-sided' | 'two-sided') => void;
  hoveredBinIndex: number | null;
  onHoverBinIndexChange: (binIndex: number | null) => void;
}

interface DisplayComplexBin {
  binIndex: number;
  frequency: number;
  magnitude: number;
  real: number;
  imag: number;
  esd: number;
  isSignificant: boolean;
  rawPhase: number;
  gatedPhase: number | null;
  unwrappedPhase: number | null;
}

export default function ComplexSpectrumPanel({
  analysis,
  params,
  spectrumMode,
  onSpectrumModeChange,
  hoveredBinIndex,
  onHoverBinIndexChange,
}: ComplexSpectrumPanelProps) {
  const [gateNoise, setGateNoise] = useState<boolean>(true);
  const [unwrapPhase, setUnwrapPhase] = useState<boolean>(false);
  const [phaseUnit, setPhaseUnit] = useState<'rad' | 'deg'>('rad');

  const phaseClipId = useId();
  const esdClipId = useId();
  const realClipId = useId();
  const imagClipId = useId();

  const { spectrum, nyquistFrequency, dominantFrequency, peakMagnitude, totalSignalEnergy } = analysis;

  // Build synchronized single-sided or two-sided complex spectrum bins
  const displayBins = useMemo<DisplayComplexBin[]>(() => {
    if (spectrumMode === 'single-sided') {
      return spectrum.map((b) => ({
        binIndex: b.binIndex,
        frequency: b.frequency,
        magnitude: b.magnitude,
        real: b.realNorm,
        imag: b.imagNorm,
        esd: b.esd,
        isSignificant: b.isSignificant,
        rawPhase: b.phase,
        gatedPhase: b.gatedPhase,
        unwrappedPhase: b.unwrappedPhase,
      }));
    }

    // Two-sided conjugate-symmetric spectrum [-Fs/2, +Fs/2]
    // For real signals: X(-f) = X*(f) => Re(-f) = Re(f), Im(-f) = -Im(f), Phase(-f) = -Phase(f)
    const negBins: DisplayComplexBin[] = [];
    const posBins: DisplayComplexBin[] = [];

    spectrum.forEach((b) => {
      posBins.push({
        binIndex: b.binIndex,
        frequency: b.frequency,
        magnitude: b.twoSidedMag,
        real: b.twoSidedReal,
        imag: b.twoSidedImag,
        esd: b.twoSidedEsd,
        isSignificant: b.isSignificant,
        rawPhase: b.phase,
        gatedPhase: b.gatedPhase,
        unwrappedPhase: b.unwrappedPhase,
      });

      if (b.binIndex > 0 && b.frequency < nyquistFrequency) {
        negBins.unshift({
          binIndex: -b.binIndex,
          frequency: -b.frequency,
          magnitude: b.twoSidedMag,
          real: b.twoSidedReal,
          imag: -b.twoSidedImag,
          esd: b.twoSidedEsd,
          isSignificant: b.isSignificant,
          rawPhase: -b.phase,
          gatedPhase: b.gatedPhase !== null ? -b.gatedPhase : null,
          unwrappedPhase: b.unwrappedPhase !== null ? -b.unwrappedPhase : null,
        });
      }
    });

    return [...negBins, ...posBins];
  }, [spectrum, spectrumMode, nyquistFrequency]);

  const fMin = spectrumMode === 'single-sided' ? 0 : -nyquistFrequency;
  const fMax = nyquistFrequency;

  // Shared SVG geometry for crisp 2x2 grid cards
  const width = 560;
  const height = 230;
  const padding = { top: 20, right: 22, bottom: 38, left: 56 };
  const innerWidth = width - padding.left - padding.right;
  const innerHeight = height - padding.top - padding.bottom;

  const xScale = (f: number) => padding.left + ((f - fMin) / (fMax - fMin || 1)) * innerWidth;

  const freqTicks = useMemo(() => {
    const count = spectrumMode === 'single-sided' ? 6 : 7;
    const ticks: number[] = [];
    for (let i = 0; i < count; i++) {
      ticks.push(fMin + (i / (count - 1)) * (fMax - fMin));
    }
    return ticks;
  }, [fMin, fMax, spectrumMode]);

  // Active hovered bin details for live cross-plot inspector
  const activeBin = useMemo(() => {
    if (hoveredBinIndex === null) return null;
    return displayBins.find((b) => b.binIndex === hoveredBinIndex) ?? null;
  }, [displayBins, hoveredBinIndex]);

  // Helper to get phase value to plot
  const getPhaseVal = (bin: DisplayComplexBin): number | null => {
    if (gateNoise) {
      if (!bin.isSignificant) return null;
      const rad = unwrapPhase ? bin.unwrappedPhase : bin.gatedPhase;
      if (rad === null) return null;
      return phaseUnit === 'deg' ? (rad * 180) / Math.PI : rad;
    }
    const rad = bin.rawPhase;
    return phaseUnit === 'deg' ? (rad * 180) / Math.PI : rad;
  };

  // Phase Y domain
  const phaseExtent = useMemo(() => {
    if (!unwrapPhase || !gateNoise) {
      return phaseUnit === 'deg' ? 190 : Math.PI * 1.1;
    }
    let maxAbs = phaseUnit === 'deg' ? 180 : Math.PI;
    displayBins.forEach((b) => {
      const v = getPhaseVal(b);
      if (v !== null && Math.abs(v) > maxAbs) maxAbs = Math.abs(v);
    });
    return maxAbs * 1.1;
  }, [displayBins, unwrapPhase, gateNoise, phaseUnit]);

  const phaseYScale = (val: number) =>
    padding.top + innerHeight / 2 - (val / phaseExtent) * (innerHeight / 2);

  const phaseTicks = useMemo(() => {
    if (!unwrapPhase || !gateNoise) {
      return phaseUnit === 'deg' ? [-180, -90, 0, 90, 180] : [-Math.PI, -Math.PI / 2, 0, Math.PI / 2, Math.PI];
    }
    const step = phaseExtent / 2;
    return [-phaseExtent, -step, 0, step, phaseExtent];
  }, [unwrapPhase, gateNoise, phaseUnit, phaseExtent]);

  const formatPhaseTick = (val: number) => {
    if (phaseUnit === 'deg') return `${val.toFixed(0)}°`;
    if (Math.abs(val) < 1e-6) return '0';
    if (Math.abs(val - Math.PI) < 0.02) return 'π';
    if (Math.abs(val + Math.PI) < 0.02) return '-π';
    if (Math.abs(val - Math.PI / 2) < 0.02) return 'π/2';
    if (Math.abs(val + Math.PI / 2) < 0.02) return '-π/2';
    return `${val.toFixed(1)}`;
  };

  // Real & Imaginary symmetric vertical limits
  const reImLimit = useMemo(() => {
    let maxAbs = Math.max(0.1, params.amplitude * (spectrumMode === 'two-sided' ? 0.5 : 1.0));
    displayBins.forEach((b) => {
      if (Math.abs(b.real) > maxAbs) maxAbs = Math.abs(b.real);
      if (Math.abs(b.imag) > maxAbs) maxAbs = Math.abs(b.imag);
    });
    return maxAbs * 1.25;
  }, [displayBins, params.amplitude, spectrumMode]);

  const signedYScale = (val: number) =>
    padding.top + innerHeight / 2 - (val / reImLimit) * (innerHeight / 2);

  const reImTicks = [-reImLimit, -reImLimit / 2, 0, reImLimit / 2, reImLimit];

  // ESD vertical limit
  const esdMax = useMemo(() => {
    let maxVal = Math.max(0.05, Math.pow(Math.max(peakMagnitude, params.amplitude), 2) * (spectrumMode === 'two-sided' ? 0.25 : 1));
    displayBins.forEach((b) => {
      if (b.esd > maxVal) maxVal = b.esd;
    });
    return maxVal * 1.2;
  }, [displayBins, peakMagnitude, params.amplitude, spectrumMode]);

  const esdYScale = (val: number) =>
    padding.top + innerHeight - (Math.max(0, val) / esdMax) * innerHeight;

  const esdTicks = [0, esdMax * 0.25, esdMax * 0.5, esdMax * 0.75, esdMax];

  const totalSpectralEsd = useMemo(() => {
    return spectrum.reduce((acc, b) => acc + b.esd, 0);
  }, [spectrum]);

  return (
    <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-5 shadow-xs space-y-5">
      {/* Complex Spectrum Header & Synchronized Controls */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 pb-4 border-b border-[var(--border)]">
        <div className="space-y-1">
          <h3 className="font-bold text-base text-[var(--ink)] tracking-tight">
            Expanded Complex Spectrum &amp; Energy Spectral Density
          </h3>
          <p className="text-xs text-[var(--muted)] flex items-center gap-1.5 flex-wrap">
            <span>Inspecting</span>
            <KatexMath math="\angle X(f)" />
            <span>phase,</span>
            <KatexMath math="\text{Re}\{X(f)\}" />
            <span>,</span>
            <KatexMath math="\text{Im}\{X(f)\}" />
            <span>, and ESD</span>
            <KatexMath math="|X(f)|^2" />
            <span>synchronized across all bins.</span>
          </p>
        </div>

        {/* Synchronized Spectrum & Phase Controls */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {/* Single / Two-sided sync */}
          <div className="flex items-center gap-1 p-1 bg-[var(--raised)] border border-[var(--border)] rounded-lg font-medium">
            <button
              type="button"
              onClick={() => onSpectrumModeChange('single-sided')}
              className={`px-2.5 py-1 rounded-md transition-all whitespace-nowrap ${
                spectrumMode === 'single-sided'
                  ? 'bg-[var(--action)] text-[var(--on-action)] shadow-xs font-semibold'
                  : 'text-[var(--muted)] hover:text-[var(--ink)]'
              }`}
            >
              Single-Sided
            </button>
            <button
              type="button"
              onClick={() => onSpectrumModeChange('two-sided')}
              className={`px-2.5 py-1 rounded-md transition-all whitespace-nowrap ${
                spectrumMode === 'two-sided'
                  ? 'bg-[var(--action)] text-[var(--on-action)] shadow-xs font-semibold'
                  : 'text-[var(--muted)] hover:text-[var(--ink)]'
              }`}
            >
              Two-Sided (±Fs/2)
            </button>
          </div>

          {/* Phase Noise Gate Toggle */}
          <button
            type="button"
            onClick={() => setGateNoise((g) => !g)}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border font-medium transition-colors whitespace-nowrap ${
              gateNoise
                ? 'bg-[var(--raised)] text-[var(--action)] border-[var(--action)]/40'
                : 'bg-[var(--raised)] text-[var(--muted)] border-[var(--border)] hover:text-[var(--ink)]'
            }`}
            title="Suppress random floating-point atan2 phase noise where |X(f)| is near zero"
          >
            {gateNoise ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            <span>Noise Gate {gateNoise ? 'ON' : 'OFF'}</span>
          </button>

          {/* Phase Unwrap Toggle */}
          <button
            type="button"
            onClick={() => setUnwrapPhase((u) => !u)}
            disabled={!gateNoise}
            className={`px-2.5 py-1.5 rounded-lg border font-medium transition-colors whitespace-nowrap disabled:opacity-40 ${
              unwrapPhase && gateNoise
                ? 'bg-[var(--action)] text-[var(--on-action)] border-[var(--action)]'
                : 'bg-[var(--raised)] text-[var(--ink)] border-[var(--border)] hover:border-[var(--muted)]'
            }`}
            title="Unwrap 2π discontinuities across active spectral bins"
          >
            {unwrapPhase ? 'Unwrapped' : 'Wrapped [-π, π]'}
          </button>

          {/* Radians / Degrees Toggle */}
          <div className="flex items-center gap-0.5 p-0.5 bg-[var(--raised)] border border-[var(--border)] rounded-lg font-mono text-[11px]">
            <button
              type="button"
              onClick={() => setPhaseUnit('rad')}
              className={`px-2 py-1 rounded-md transition-colors ${
                phaseUnit === 'rad' ? 'bg-[var(--action)] text-[var(--on-action)] font-bold shadow-xs' : 'text-[var(--muted)] hover:text-[var(--ink)]'
              }`}
            >
              rad
            </button>
            <button
              type="button"
              onClick={() => setPhaseUnit('deg')}
              className={`px-2 py-1 rounded-md transition-colors ${
                phaseUnit === 'deg' ? 'bg-[var(--action)] text-[var(--on-action)] font-bold shadow-xs' : 'text-[var(--muted)] hover:text-[var(--ink)]'
              }`}
            >
              deg
            </button>
          </div>
        </div>
      </div>

      {/* Live Synchronized Bin Inspector Strip */}
      <div className="px-4 py-2.5 rounded-lg bg-[var(--raised)] border border-[var(--border)] flex flex-wrap items-center justify-between gap-3 text-xs font-mono tabular-nums">
        {activeBin ? (
          <>
            <div className="flex items-center gap-2 font-bold text-[var(--ink)]">
              <span className="px-2 py-0.5 rounded bg-[var(--action)] text-[var(--on-action)]">
                k = {activeBin.binIndex}
              </span>
              <span>f = {activeBin.frequency.toFixed(2)} Hz</span>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[var(--muted)]">
              <span>
                |X| = <strong className="text-[var(--ink)]">{activeBin.magnitude.toFixed(4)}</strong>
              </span>
              <span>
                ∠X ={' '}
                <strong className="text-indigo-600 dark:text-indigo-400">
                  {(() => {
                    const p = getPhaseVal(activeBin);
                    return p === null
                      ? 'gated (|X|≈0)'
                      : `${p.toFixed(3)} ${phaseUnit === 'deg' ? '°' : 'rad'}`;
                  })()}
                </strong>
              </span>
              <span>
                Re = <strong className="text-sky-600 dark:text-sky-400">{activeBin.real.toFixed(4)}</strong>
              </span>
              <span>
                Im = <strong className="text-rose-600 dark:text-rose-400">{activeBin.imag.toFixed(4)}</strong>
              </span>
              <span>
                |X|² = <strong className="text-amber-600 dark:text-amber-400">{activeBin.esd.toFixed(4)}</strong>
              </span>
            </div>
          </>
        ) : (
          <div className="flex flex-wrap items-center justify-between w-full gap-2 text-[var(--muted)]">
            <span>Hover any frequency bin across any spectrum plot to inspect synchronized complex values.</span>
            <span className="flex items-center gap-1.5 text-[var(--action)] font-semibold">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>
                Phase gate: |X(f)| &ge; {analysis.phaseThreshold.toExponential(1)}
              </span>
            </span>
          </div>
        )}
      </div>

      {/* 2x2 SYNCHRONIZED COMPLEX & ESD GRID */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        {/* 1. PHASE SPECTRUM ∠X(f) */}
        <div className="rounded-xl border border-[var(--border)] p-4 bg-[var(--raised)] space-y-2">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--border)]">
            <div className="flex items-center gap-2">
              <h4 className="font-bold text-sm text-[var(--ink)] flex items-center gap-1.5">
                <span>Phase Spectrum</span>
                <KatexMath math="\angle X(f)" />
              </h4>
            </div>
            <span className="text-[11px] font-mono text-[var(--muted)]">
              {gateNoise ? (unwrapPhase ? 'Noise-Gated · Unwrapped' : 'Noise-Gated') : 'Raw atan2'}
            </span>
          </div>

          <div className="bg-white text-slate-900 rounded-lg border border-[var(--border)] p-1">
          <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto overflow-visible select-none">
            <defs>
              <clipPath id={phaseClipId}>
                <rect x={padding.left} y={padding.top} width={innerWidth} height={innerHeight} />
              </clipPath>
            </defs>

            {/* Grid */}
            <g stroke="#F1F5F9" strokeWidth="1">
              {freqTicks.map((f, i) => (
                <line key={`pgx-${i}`} x1={xScale(f)} x2={xScale(f)} y1={padding.top} y2={padding.top + innerHeight} />
              ))}
              {phaseTicks.map((p, i) => (
                <line key={`pgy-${i}`} x1={padding.left} x2={padding.left + innerWidth} y1={phaseYScale(p)} y2={phaseYScale(p)} />
              ))}
            </g>

            {/* Zero Phase Baseline */}
            <line
              x1={padding.left}
              x2={padding.left + innerWidth}
              y1={phaseYScale(0)}
              y2={phaseYScale(0)}
              stroke="#94A3B8"
              strokeWidth="1.2"
              strokeDasharray="4 3"
            />

            {/* Synchronized Hover Vertical Cursor */}
            {activeBin && (
              <line
                x1={xScale(activeBin.frequency)}
                x2={xScale(activeBin.frequency)}
                y1={padding.top}
                y2={padding.top + innerHeight}
                stroke="#0F172A"
                strokeWidth="1"
                strokeDasharray="3 3"
                opacity="0.45"
              />
            )}

            {/* Phase Stems */}
            <g clipPath={`url(#${phaseClipId})`}>
              {displayBins.map((bin) => {
                const bx = xScale(bin.frequency);
                const by0 = phaseYScale(0);
                const pVal = getPhaseVal(bin);
                const isHovered = hoveredBinIndex === bin.binIndex;

                return (
                  <g
                    key={`pbin-${bin.binIndex}`}
                    className="cursor-pointer"
                    onMouseEnter={() => onHoverBinIndexChange(bin.binIndex)}
                    onMouseLeave={() => onHoverBinIndexChange(null)}
                  >
                    {/* Invisible wider hover target */}
                    <rect x={bx - 4} y={padding.top} width={8} height={innerHeight} fill="transparent" />
                    {pVal === null ? (
                      <circle
                        cx={bx}
                        cy={by0}
                        r={isHovered ? 3.5 : 1.5}
                        fill={isHovered ? '#0F172A' : '#CBD5E1'}
                      />
                    ) : (
                      <>
                        <line
                          x1={bx}
                          x2={bx}
                          y1={by0}
                          y2={phaseYScale(pVal)}
                          stroke={isHovered ? '#0F172A' : '#4F46E5'}
                          strokeWidth={isHovered ? 2.5 : displayBins.length > 90 ? 1.2 : 1.8}
                        />
                        <circle
                          cx={bx}
                          cy={phaseYScale(pVal)}
                          r={isHovered ? 4.8 : displayBins.length > 90 ? 2.2 : 3.2}
                          fill={isHovered ? '#0369A1' : '#4F46E5'}
                          stroke={isHovered ? '#0F172A' : '#FFFFFF'}
                          strokeWidth="1.2"
                        />
                      </>
                    )}
                  </g>
                );
              })}
            </g>

            {/* X & Y Ticks */}
            {freqTicks.map((f, i) => (
              <g key={`pxt-${i}`} transform={`translate(${xScale(f)}, ${padding.top + innerHeight})`}>
                <line y1="0" y2="4" stroke="#64748B" />
                <text y="15" textAnchor="middle" className="fill-slate-500 text-[10px] font-mono">
                  {f.toFixed(Math.abs(fMax) < 10 ? 1 : 0)}
                </text>
              </g>
            ))}
            {phaseTicks.map((p, i) => (
              <g key={`pyt-${i}`} transform={`translate(${padding.left}, ${phaseYScale(p)})`}>
                <line x1="-4" x2="0" stroke="#64748B" />
                <text x="-8" y="3.5" textAnchor="end" className="fill-slate-500 text-[10px] font-mono">
                  {formatPhaseTick(p)}
                </text>
              </g>
            ))}

            <text x={padding.left + innerWidth / 2} y={height - 6} textAnchor="middle" className="fill-slate-600 text-[11px] font-semibold">
              Frequency (Hz)
            </text>
            <text
              transform={`rotate(-90) translate(-${padding.top + innerHeight / 2}, 15)`}
              textAnchor="middle"
              className="fill-slate-600 text-[11px] font-semibold"
            >
              Phase ({phaseUnit})
            </text>
          </svg>
          </div>
        </div>

        {/* 2. ENERGY SPECTRAL DENSITY (ESD) |X(f)|^2 */}
        <div className="rounded-xl border border-[var(--border)] p-4 bg-[var(--raised)] space-y-2">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--border)]">
            <h4 className="font-bold text-sm text-[var(--ink)] flex items-center gap-1.5">
              <span>Energy Spectral Density (ESD)</span>
              <KatexMath math="|X(f)|^2" />
            </h4>
            <span className="text-[11px] font-mono text-amber-600 dark:text-amber-400 font-semibold tabular-nums">
              Σ|x[n]|² = {totalSignalEnergy.toFixed(2)}
            </span>
          </div>

          <div className="bg-white text-slate-900 rounded-lg border border-[var(--border)] p-1">
          <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto overflow-visible select-none">
            <defs>
              <clipPath id={esdClipId}>
                <rect x={padding.left} y={padding.top} width={innerWidth} height={innerHeight} />
              </clipPath>
            </defs>

            <g stroke="#F1F5F9" strokeWidth="1">
              {freqTicks.map((f, i) => (
                <line key={`egx-${i}`} x1={xScale(f)} x2={xScale(f)} y1={padding.top} y2={padding.top + innerHeight} />
              ))}
              {esdTicks.map((v, i) => (
                <line key={`egy-${i}`} x1={padding.left} x2={padding.left + innerWidth} y1={esdYScale(v)} y2={esdYScale(v)} />
              ))}
            </g>

            <line
              x1={padding.left}
              x2={padding.left + innerWidth}
              y1={esdYScale(0)}
              y2={esdYScale(0)}
              stroke="#94A3B8"
              strokeWidth="1.2"
            />

            {activeBin && (
              <line
                x1={xScale(activeBin.frequency)}
                x2={xScale(activeBin.frequency)}
                y1={padding.top}
                y2={padding.top + innerHeight}
                stroke="#0F172A"
                strokeWidth="1"
                strokeDasharray="3 3"
                opacity="0.45"
              />
            )}

            <g clipPath={`url(#${esdClipId})`}>
              {displayBins.map((bin) => {
                const bx = xScale(bin.frequency);
                const by0 = esdYScale(0);
                const by = esdYScale(bin.esd);
                const isHovered = hoveredBinIndex === bin.binIndex;
                const isDominant = Math.abs(Math.abs(bin.frequency) - dominantFrequency) < 1e-4 && bin.esd > 1e-4;

                return (
                  <g
                    key={`ebin-${bin.binIndex}`}
                    className="cursor-pointer"
                    onMouseEnter={() => onHoverBinIndexChange(bin.binIndex)}
                    onMouseLeave={() => onHoverBinIndexChange(null)}
                  >
                    <rect x={bx - 4} y={padding.top} width={8} height={innerHeight} fill="transparent" />
                    <line
                      x1={bx}
                      x2={bx}
                      y1={by0}
                      y2={by}
                      stroke={isHovered ? '#0F172A' : isDominant ? '#D97706' : '#F59E0B'}
                      strokeWidth={isHovered || isDominant ? 2.4 : displayBins.length > 90 ? 1.1 : 1.7}
                    />
                    <circle
                      cx={bx}
                      cy={by}
                      r={isHovered ? 4.8 : isDominant ? 4 : displayBins.length > 90 ? 1.8 : 2.8}
                      fill={isHovered ? '#0369A1' : isDominant ? '#D97706' : '#F59E0B'}
                      stroke={isHovered ? '#0F172A' : '#FFFFFF'}
                      strokeWidth="1.1"
                    />
                  </g>
                );
              })}
            </g>

            {freqTicks.map((f, i) => (
              <g key={`ext-${i}`} transform={`translate(${xScale(f)}, ${padding.top + innerHeight})`}>
                <line y1="0" y2="4" stroke="#64748B" />
                <text y="15" textAnchor="middle" className="fill-slate-500 text-[10px] font-mono">
                  {f.toFixed(Math.abs(fMax) < 10 ? 1 : 0)}
                </text>
              </g>
            ))}
            {esdTicks.map((v, i) => (
              <g key={`eyt-${i}`} transform={`translate(${padding.left}, ${esdYScale(v)})`}>
                <line x1="-4" x2="0" stroke="#64748B" />
                <text x="-8" y="3.5" textAnchor="end" className="fill-slate-500 text-[10px] font-mono">
                  {v >= 10 ? v.toFixed(1) : v.toFixed(2)}
                </text>
              </g>
            ))}

            <text x={padding.left + innerWidth / 2} y={height - 6} textAnchor="middle" className="fill-slate-600 text-[11px] font-semibold">
              Frequency (Hz)
            </text>
            <text
              transform={`rotate(-90) translate(-${padding.top + innerHeight / 2}, 15)`}
              textAnchor="middle"
              className="fill-slate-600 text-[11px] font-semibold"
            >
              ESD |X(f)|² (V²)
            </text>
          </svg>
          </div>
        </div>

        {/* 3. REAL COMPONENT Re{X(f)} */}
        <div className="rounded-xl border border-[var(--border)] p-4 bg-[var(--raised)] space-y-2">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--border)]">
            <h4 className="font-bold text-sm text-[var(--ink)] flex items-center gap-1.5">
              <span>Real Component</span>
              <KatexMath math="\text{Re}\{X(f)\}" />
            </h4>
            <span className="text-[11px] font-mono text-[var(--action)] font-semibold">
              {spectrumMode === 'two-sided' ? 'Even Symmetry: Re(-f) = Re(f)' : 'Cosine Projection'}
            </span>
          </div>

          <div className="bg-white text-slate-900 rounded-lg border border-[var(--border)] p-1">
          <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto overflow-visible select-none">
            <defs>
              <clipPath id={realClipId}>
                <rect x={padding.left} y={padding.top} width={innerWidth} height={innerHeight} />
              </clipPath>
            </defs>

            <g stroke="#F1F5F9" strokeWidth="1">
              {freqTicks.map((f, i) => (
                <line key={`rgx-${i}`} x1={xScale(f)} x2={xScale(f)} y1={padding.top} y2={padding.top + innerHeight} />
              ))}
              {reImTicks.map((v, i) => (
                <line key={`rgy-${i}`} x1={padding.left} x2={padding.left + innerWidth} y1={signedYScale(v)} y2={signedYScale(v)} />
              ))}
            </g>

            <line
              x1={padding.left}
              x2={padding.left + innerWidth}
              y1={signedYScale(0)}
              y2={signedYScale(0)}
              stroke="#94A3B8"
              strokeWidth="1.2"
              strokeDasharray="4 3"
            />

            {activeBin && (
              <line
                x1={xScale(activeBin.frequency)}
                x2={xScale(activeBin.frequency)}
                y1={padding.top}
                y2={padding.top + innerHeight}
                stroke="#0F172A"
                strokeWidth="1"
                strokeDasharray="3 3"
                opacity="0.45"
              />
            )}

            <g clipPath={`url(#${realClipId})`}>
              {displayBins.map((bin) => {
                const bx = xScale(bin.frequency);
                const by0 = signedYScale(0);
                const by = signedYScale(bin.real);
                const isHovered = hoveredBinIndex === bin.binIndex;

                return (
                  <g
                    key={`rbin-${bin.binIndex}`}
                    className="cursor-pointer"
                    onMouseEnter={() => onHoverBinIndexChange(bin.binIndex)}
                    onMouseLeave={() => onHoverBinIndexChange(null)}
                  >
                    <rect x={bx - 4} y={padding.top} width={8} height={innerHeight} fill="transparent" />
                    <line
                      x1={bx}
                      x2={bx}
                      y1={by0}
                      y2={by}
                      stroke={isHovered ? '#0F172A' : '#0284C7'}
                      strokeWidth={isHovered ? 2.4 : displayBins.length > 90 ? 1.1 : 1.7}
                    />
                    <circle
                      cx={bx}
                      cy={by}
                      r={isHovered ? 4.8 : displayBins.length > 90 ? 1.8 : 2.8}
                      fill={isHovered ? '#0369A1' : '#0284C7'}
                      stroke={isHovered ? '#0F172A' : '#FFFFFF'}
                      strokeWidth="1.1"
                    />
                  </g>
                );
              })}
            </g>

            {freqTicks.map((f, i) => (
              <g key={`rxt-${i}`} transform={`translate(${xScale(f)}, ${padding.top + innerHeight})`}>
                <line y1="0" y2="4" stroke="#64748B" />
                <text y="15" textAnchor="middle" className="fill-slate-500 text-[10px] font-mono">
                  {f.toFixed(Math.abs(fMax) < 10 ? 1 : 0)}
                </text>
              </g>
            ))}
            {reImTicks.map((v, i) => (
              <g key={`ryt-${i}`} transform={`translate(${padding.left}, ${signedYScale(v)})`}>
                <line x1="-4" x2="0" stroke="#64748B" />
                <text x="-8" y="3.5" textAnchor="end" className="fill-slate-500 text-[10px] font-mono">
                  {v.toFixed(2)}
                </text>
              </g>
            ))}

            <text x={padding.left + innerWidth / 2} y={height - 6} textAnchor="middle" className="fill-slate-600 text-[11px] font-semibold">
              Frequency (Hz)
            </text>
            <text
              transform={`rotate(-90) translate(-${padding.top + innerHeight / 2}, 15)`}
              textAnchor="middle"
              className="fill-slate-600 text-[11px] font-semibold"
            >
              Re{'{X(f)}'} (V)
            </text>
          </svg>
          </div>
        </div>

        {/* 4. IMAGINARY COMPONENT Im{X(f)} */}
        <div className="rounded-xl border border-[var(--border)] p-4 bg-[var(--raised)] space-y-2">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--border)]">
            <h4 className="font-bold text-sm text-[var(--ink)] flex items-center gap-1.5">
              <span>Imaginary Component</span>
              <KatexMath math="\text{Im}\{X(f)\}" />
            </h4>
            <span className="text-[11px] font-mono text-rose-600 dark:text-rose-400 font-semibold">
              {spectrumMode === 'two-sided' ? 'Odd Symmetry: Im(-f) = -Im(f)' : 'Sine Projection (-j)'}
            </span>
          </div>

          <div className="bg-white text-slate-900 rounded-lg border border-[var(--border)] p-1">
          <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto overflow-visible select-none">
            <defs>
              <clipPath id={imagClipId}>
                <rect x={padding.left} y={padding.top} width={innerWidth} height={innerHeight} />
              </clipPath>
            </defs>

            <g stroke="#F1F5F9" strokeWidth="1">
              {freqTicks.map((f, i) => (
                <line key={`igx-${i}`} x1={xScale(f)} x2={xScale(f)} y1={padding.top} y2={padding.top + innerHeight} />
              ))}
              {reImTicks.map((v, i) => (
                <line key={`igy-${i}`} x1={padding.left} x2={padding.left + innerWidth} y1={signedYScale(v)} y2={signedYScale(v)} />
              ))}
            </g>

            <line
              x1={padding.left}
              x2={padding.left + innerWidth}
              y1={signedYScale(0)}
              y2={signedYScale(0)}
              stroke="#94A3B8"
              strokeWidth="1.2"
              strokeDasharray="4 3"
            />

            {activeBin && (
              <line
                x1={xScale(activeBin.frequency)}
                x2={xScale(activeBin.frequency)}
                y1={padding.top}
                y2={padding.top + innerHeight}
                stroke="#0F172A"
                strokeWidth="1"
                strokeDasharray="3 3"
                opacity="0.45"
              />
            )}

            <g clipPath={`url(#${imagClipId})`}>
              {displayBins.map((bin) => {
                const bx = xScale(bin.frequency);
                const by0 = signedYScale(0);
                const by = signedYScale(bin.imag);
                const isHovered = hoveredBinIndex === bin.binIndex;

                return (
                  <g
                    key={`ibin-${bin.binIndex}`}
                    className="cursor-pointer"
                    onMouseEnter={() => onHoverBinIndexChange(bin.binIndex)}
                    onMouseLeave={() => onHoverBinIndexChange(null)}
                  >
                    <rect x={bx - 4} y={padding.top} width={8} height={innerHeight} fill="transparent" />
                    <line
                      x1={bx}
                      x2={bx}
                      y1={by0}
                      y2={by}
                      stroke={isHovered ? '#0F172A' : '#E11D48'}
                      strokeWidth={isHovered ? 2.4 : displayBins.length > 90 ? 1.1 : 1.7}
                    />
                    <circle
                      cx={bx}
                      cy={by}
                      r={isHovered ? 4.8 : displayBins.length > 90 ? 1.8 : 2.8}
                      fill={isHovered ? '#0369A1' : '#E11D48'}
                      stroke={isHovered ? '#0F172A' : '#FFFFFF'}
                      strokeWidth="1.1"
                    />
                  </g>
                );
              })}
            </g>

            {freqTicks.map((f, i) => (
              <g key={`ixt-${i}`} transform={`translate(${xScale(f)}, ${padding.top + innerHeight})`}>
                <line y1="0" y2="4" stroke="#64748B" />
                <text y="15" textAnchor="middle" className="fill-slate-500 text-[10px] font-mono">
                  {f.toFixed(Math.abs(fMax) < 10 ? 1 : 0)}
                </text>
              </g>
            ))}
            {reImTicks.map((v, i) => (
              <g key={`iyt-${i}`} transform={`translate(${padding.left}, ${signedYScale(v)})`}>
                <line x1="-4" x2="0" stroke="#64748B" />
                <text x="-8" y="3.5" textAnchor="end" className="fill-slate-500 text-[10px] font-mono">
                  {v.toFixed(2)}
                </text>
              </g>
            ))}

            <text x={padding.left + innerWidth / 2} y={height - 6} textAnchor="middle" className="fill-slate-600 text-[11px] font-semibold">
              Frequency (Hz)
            </text>
            <text
              transform={`rotate(-90) translate(-${padding.top + innerHeight / 2}, 15)`}
              textAnchor="middle"
              className="fill-slate-600 text-[11px] font-semibold"
            >
              Im{'{X(f)}'} (V)
            </text>
          </svg>
          </div>
        </div>
      </div>

      {/* Footer note */}
      <div className="pt-2 border-t border-[var(--border)] flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-[var(--muted)]">
        <span>
          Total Single-Sided Spectral Energy Σ|X<sub>k</sub>|² ={' '}
          <strong className="text-[var(--ink)]">{totalSpectralEsd.toFixed(3)} V²</strong>
        </span>
        <span>
          Euler Decomposition: <strong className="text-[var(--ink)]">X(f) = Re{'{X}'} + j·Im{'{X}'} = |X|·e^(j∠X)</strong>
        </span>
      </div>
    </div>
  );
}
