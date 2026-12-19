/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useId } from 'react';
import { FourierAnalysisResult, SignalParameters, SpectrumBin } from './types';
import KatexMath from '../FourierTransforms/KatexMath';

interface FrequencySpectrumChartProps {
  analysis: FourierAnalysisResult;
  params: SignalParameters;
  spectrumMode?: 'single-sided' | 'two-sided';
  onSpectrumModeChange?: (mode: 'single-sided' | 'two-sided') => void;
  hoveredBinIndex?: number | null;
  onHoverBinIndexChange?: (binIndex: number | null) => void;
}

export default function FrequencySpectrumChart({
  analysis,
  params,
  spectrumMode: controlledMode,
  onSpectrumModeChange,
  hoveredBinIndex: controlledHoverIndex,
  onHoverBinIndexChange,
}: FrequencySpectrumChartProps) {
  const [localHoverBin, setLocalHoverBin] = useState<SpectrumBin | null>(null);
  const [localSpectrumMode, setLocalSpectrumMode] = useState<'single-sided' | 'two-sided'>('single-sided');
  const clipId = useId();

  const spectrumMode = controlledMode ?? localSpectrumMode;
  const setSpectrumMode = (mode: 'single-sided' | 'two-sided') => {
    setLocalSpectrumMode(mode);
    onSpectrumModeChange?.(mode);
  };

  // Chart dimensions
  const width = 860;
  const height = 280;
  const padding = { top: 25, right: 30, bottom: 45, left: 60 };
  const innerWidth = width - padding.left - padding.right;
  const innerHeight = height - padding.top - padding.bottom;

  // Build spectrum dataset depending on single-sided or two-sided
  const { spectrum, frequencyResolution, dominantFrequency, peakMagnitude, nyquistFrequency } = analysis;

  let displayBins: { binIndex: number; frequency: number; magnitude: number }[] = [];
  let fMin = 0;
  let fMax = nyquistFrequency;

  if (spectrumMode === 'single-sided') {
    fMin = 0;
    fMax = nyquistFrequency;
    displayBins = spectrum.map((b) => ({
      binIndex: b.binIndex,
      frequency: b.frequency,
      magnitude: b.magnitude,
    }));
  } else {
    // Two-sided spectrum: -Fs/2 to +Fs/2
    fMin = -nyquistFrequency;
    fMax = nyquistFrequency;
    const n = params.sampleCount;
    const negBins: { binIndex: number; frequency: number; magnitude: number }[] = [];
    const posBins: { binIndex: number; frequency: number; magnitude: number }[] = [];

    spectrum.forEach((b) => {
      const twoSidedMag =
        b.binIndex === 0 || (n % 2 === 0 && b.binIndex === n / 2)
          ? b.magnitude
          : b.magnitude / 2;

      posBins.push({
        binIndex: b.binIndex,
        frequency: b.frequency,
        magnitude: twoSidedMag,
      });

      if (b.binIndex > 0 && b.frequency < nyquistFrequency) {
        negBins.unshift({
          binIndex: -b.binIndex,
          frequency: -b.frequency,
          magnitude: twoSidedMag,
        });
      }
    });

    displayBins = [...negBins, ...posBins];
  }

  // Vertical scale based on peak magnitude or input amplitude with margin
  const maxMag = Math.max(0.1, peakMagnitude, params.amplitude);
  const yLimit = maxMag * 1.25;

  const xScale = (f: number) => padding.left + ((f - fMin) / (fMax - fMin || 1)) * innerWidth;
  const yScale = (y: number) => padding.top + innerHeight - (Math.max(0, y) / yLimit) * innerHeight;

  // Horizontal frequency ticks
  const freqTicks: number[] = [];
  const tickCount = spectrumMode === 'single-sided' ? 7 : 9;
  for (let i = 0; i < tickCount; i++) {
    freqTicks.push(fMin + (i / (tickCount - 1)) * (fMax - fMin));
  }

  // Vertical magnitude ticks
  const magTicks = [0, yLimit * 0.25, yLimit * 0.5, yLimit * 0.75, yLimit];

  // Dominant peak pixel coordinates
  const peakX = xScale(dominantFrequency);
  const peakY = yScale(peakMagnitude);

  return (
    <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-5 shadow-xs flex flex-col justify-between">
      {/* Chart Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[var(--border)]">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="font-bold text-base text-[var(--ink)] tracking-tight flex items-center gap-2">
              <span>Frequency Spectrum:</span>
              <KatexMath math="|X(f)|" />
              <span>Magnitude</span>
            </h3>
            <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-[var(--raised)] border border-[var(--border)] text-[var(--muted)]">
              {analysis.algorithmUsed}
            </span>
          </div>
          <p className="text-xs text-[var(--muted)] mt-1 flex items-center gap-1.5 flex-wrap">
            <span>Bin resolution</span>
            <KatexMath math="\Delta f = \frac{F_s}{N}" />
            <span>= {frequencyResolution.toFixed(3)} Hz · Bandwidth:</span>
            <KatexMath math="[0, \, f_{\text{Nyq}}]" />
            <span>= [0, {nyquistFrequency.toFixed(1)} Hz]</span>
          </p>
        </div>

        {/* View Mode Toggle */}
        <div className="flex items-center gap-1.5 p-1 bg-[var(--raised)] border border-[var(--border)] rounded-lg text-xs font-medium">
          <button
            type="button"
            onClick={() => setSpectrumMode('single-sided')}
            className={`px-2.5 py-1 rounded-md transition-all ${
              spectrumMode === 'single-sided'
                ? 'bg-[var(--action)] text-[var(--on-action)] shadow-xs font-semibold'
                : 'text-[var(--muted)] hover:text-[var(--ink)]'
            }`}
          >
            Single-Sided (0 to Fs/2)
          </button>
          <button
            type="button"
            onClick={() => setSpectrumMode('two-sided')}
            className={`px-2.5 py-1 rounded-md transition-all ${
              spectrumMode === 'two-sided'
                ? 'bg-[var(--action)] text-[var(--on-action)] shadow-xs font-semibold'
                : 'text-[var(--muted)] hover:text-[var(--ink)]'
            }`}
          >
            Two-Sided (±Fs/2)
          </button>
        </div>
      </div>

      {/* SVG Canvas */}
      <div className="relative w-full overflow-hidden mt-3 select-none bg-[var(--plot-bg)] rounded-lg border border-[var(--border)]">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="no-dark-invert w-full h-auto overflow-visible font-sans"
        >
          <rect width="100%" height="100%" fill="var(--plot-bg)" />
          <defs>
            <clipPath id={clipId}>
              <rect
                x={padding.left}
                y={padding.top}
                width={innerWidth}
                height={innerHeight}
              />
            </clipPath>
          </defs>

          {/* Grid lines */}
          <g stroke="var(--plot-grid)" strokeWidth="1">
            {freqTicks.map((f, idx) => (
              <line
                key={`grid-f-${idx}`}
                x1={xScale(f)}
                x2={xScale(f)}
                y1={padding.top}
                y2={padding.top + innerHeight}
              />
            ))}
            {magTicks.map((y, idx) => (
              <line
                key={`grid-m-${idx}`}
                x1={padding.left}
                x2={padding.left + innerWidth}
                y1={yScale(y)}
                y2={yScale(y)}
              />
            ))}
          </g>

          {/* Baseline zero line */}
          <line
            x1={padding.left}
            x2={padding.left + innerWidth}
            y1={yScale(0)}
            y2={yScale(0)}
            stroke="var(--border-strong)"
            strokeWidth="1.4"
          />

          {/* Nyquist frequency boundary line */}
          {spectrumMode === 'single-sided' && (
            <g>
              <line
                x1={xScale(nyquistFrequency)}
                x2={xScale(nyquistFrequency)}
                y1={padding.top}
                y2={padding.top + innerHeight}
                stroke="var(--error)"
                strokeWidth="1.4"
                strokeDasharray="4 3"
              />
              <text
                x={xScale(nyquistFrequency) - 4}
                y={padding.top + 14}
                textAnchor="end"
                fill="var(--error)"
                className="text-[10px] font-mono tabular-nums font-semibold"
              >
                Nyquist (Fs/2 = {nyquistFrequency} Hz)
              </text>
            </g>
          )}

          {/* Discrete Frequency Stems / Bars */}
          <g clipPath={`url(#${clipId})`}>
            {displayBins.map((bin) => {
              const bx = xScale(bin.frequency);
              const by = yScale(bin.magnitude);
              const by0 = yScale(0);
              const isDominant =
                Math.abs(bin.frequency - dominantFrequency) < 1e-4 &&
                Math.abs(bin.magnitude - peakMagnitude) < 1e-3;
              const activeHoverIndex =
                controlledHoverIndex !== undefined ? controlledHoverIndex : localHoverBin?.binIndex ?? null;
              const isHovered = activeHoverIndex === bin.binIndex;

              return (
                <g
                  key={`bin-${bin.binIndex}`}
                  className="cursor-pointer"
                  onMouseEnter={() => {
                    onHoverBinIndexChange?.(bin.binIndex);
                    const matched = spectrum.find((s) => s.binIndex === Math.abs(bin.binIndex));
                    setLocalHoverBin(
                      matched
                        ? { ...matched, binIndex: bin.binIndex, frequency: bin.frequency, magnitude: bin.magnitude }
                        : null
                    );
                  }}
                  onMouseLeave={() => {
                    onHoverBinIndexChange?.(null);
                    setLocalHoverBin(null);
                  }}
                >
                  <line
                    x1={bx}
                    x2={bx}
                    y1={by0}
                    y2={by}
                    stroke={
                      isDominant
                        ? 'var(--plot-trace)'
                        : isHovered
                        ? 'var(--ink)'
                        : 'var(--muted)'
                    }
                    strokeWidth={isDominant ? '2.5' : displayBins.length > 100 ? '1' : '1.5'}
                  />
                  <circle
                    cx={bx}
                    cy={by}
                    r={isDominant ? 5.2 : isHovered ? 4.5 : displayBins.length > 80 ? 2 : 3}
                    fill={isDominant ? 'var(--action)' : isHovered ? 'var(--ink)' : 'var(--ink-secondary)'}
                    stroke="var(--page)"
                    strokeWidth="1.4"
                  />
                </g>
              );
            })}
          </g>

          {/* Dominant Peak Highlight Annotation */}
          {dominantFrequency >= 0 && peakMagnitude > 0.01 && (
            <g>
              <line
                x1={peakX}
                x2={peakX}
                y1={padding.top}
                y2={peakY}
                stroke="var(--action)"
                strokeWidth="1"
                strokeDasharray="2 2"
                opacity="0.55"
              />

              <g transform={`translate(${Math.min(width - 160, Math.max(padding.left, peakX - 60))}, ${Math.max(padding.top + 5, peakY - 38)})`}>
                <rect
                  width="120"
                  height="26"
                  rx="6"
                  fill="var(--raised)"
                  stroke="var(--border-strong)"
                  strokeWidth="1"
                />
                <text
                  x="60"
                  y="17"
                  textAnchor="middle"
                  fill="var(--action-text)"
                  className="text-[10px] font-mono tabular-nums font-semibold"
                >
                  Peak: {dominantFrequency.toFixed(1)} Hz ({peakMagnitude.toFixed(2)})
                </text>
              </g>
            </g>
          )}

          {/* X Axis ticks and labels */}
          <g>
            {freqTicks.map((f, idx) => (
              <g key={`fxtick-${idx}`} transform={`translate(${xScale(f)}, ${padding.top + innerHeight})`}>
                <line y1="0" y2="5" stroke="var(--border-strong)" strokeWidth="1" />
                <text
                  y="18"
                  textAnchor="middle"
                  fill="var(--plot-label)"
                  className="text-[11px] font-mono tabular-nums"
                >
                  {f.toFixed(fMax < 10 ? 2 : 0)}
                </text>
              </g>
            ))}
          </g>

          {/* Y Axis ticks and labels */}
          <g>
            {magTicks.map((y, idx) => (
              <g key={`fmytick-${idx}`} transform={`translate(${padding.left}, ${yScale(y)})`}>
                <line x1="-5" x2="0" stroke="var(--border-strong)" strokeWidth="1" />
                <text
                  x="-10"
                  y="3.5"
                  textAnchor="end"
                  fill="var(--plot-label)"
                  className="text-[11px] font-mono tabular-nums"
                >
                  {y.toFixed(2)}
                </text>
              </g>
            ))}
          </g>

          {/* Axes Titles */}
          <text
            x={padding.left + innerWidth / 2}
            y={height - 10}
            textAnchor="middle"
            fill="var(--ink-secondary)"
            className="text-xs font-medium"
          >
            Frequency (Hz)
          </text>

          <text
            transform={`rotate(-90) translate(-${padding.top + innerHeight / 2}, 18)`}
            textAnchor="middle"
            fill="var(--ink-secondary)"
            className="text-xs font-medium"
          >
            {spectrumMode === 'single-sided' ? 'Magnitude |X(f)| (Normalized V)' : 'Two-Sided Magnitude |X(f)|/N'}
          </text>

          {/* Hover Inspector Tooltip */}
          {(() => {
            const activeIdx = controlledHoverIndex !== undefined ? controlledHoverIndex : localHoverBin?.binIndex ?? null;
            const activeDisplayBin = activeIdx !== null ? displayBins.find((b) => b.binIndex === activeIdx) : null;
            if (!activeDisplayBin) return null;
            return (
              <g
                transform={`translate(${Math.min(
                  width - 160,
                  Math.max(padding.left, xScale(activeDisplayBin.frequency) - 75)
                )}, ${Math.max(padding.top + 5, yScale(activeDisplayBin.magnitude) - 45)})`}
              >
                <rect
                  width="150"
                  height="38"
                  rx="6"
                  fill="var(--raised)"
                  stroke="var(--border-strong)"
                  strokeWidth="1"
                />
                <text
                  x="75"
                  y="16"
                  textAnchor="middle"
                  fill="var(--action-text)"
                  className="text-[10px] font-mono tabular-nums font-semibold"
                >
                  Bin k = {activeDisplayBin.binIndex}
                </text>
                <text
                  x="75"
                  y="30"
                  textAnchor="middle"
                  fill="var(--ink)"
                  className="text-[11px] font-mono tabular-nums"
                >
                  f = {activeDisplayBin.frequency.toFixed(2)} Hz · Mag = {activeDisplayBin.magnitude.toFixed(3)}
                </text>
              </g>
            );
          })()}
        </svg>
      </div>

      {/* Chart Footer Badges */}
      <div className="mt-3 pt-3 border-t border-[var(--border)] flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums text-[var(--muted)]">
        <div className="flex items-center gap-2">
          <span>Dominant Frequency:</span>
          <span className="px-2 py-0.5 rounded bg-[var(--raised)] text-[var(--action-text)] border border-[var(--border)] font-semibold">
            {dominantFrequency.toFixed(2)} Hz
          </span>
          <span className="opacity-40">·</span>
          <span>Peak Magnitude:</span>
          <span className="text-[var(--ink)] font-semibold">{peakMagnitude.toFixed(3)}</span>
        </div>

        <div className="text-[var(--muted)]">
          Single-Sided Normalization: <strong className="text-[var(--ink)]">2·|X[k]|/N</strong> (DC &amp; Nyquist: |X|/N)
        </div>
      </div>
    </div>
  );
}
