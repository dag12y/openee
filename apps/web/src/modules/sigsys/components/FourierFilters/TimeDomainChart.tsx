/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useId } from 'react';
import { SamplePoint, SignalParameters } from './types';
import KatexMath from '../FourierTransforms/KatexMath';

interface TimeDomainChartProps {
  samples: SamplePoint[];
  params: SignalParameters;
}

export default function TimeDomainChart({ samples, params }: TimeDomainChartProps) {
  const [hoverPoint, setHoverPoint] = useState<SamplePoint | null>(null);
  const [showContinuous, setShowContinuous] = useState<boolean>(true);
  const [showStems, setShowStems] = useState<boolean>(true);

  const clipId = useId();

  // Chart dimensions
  const width = 860;
  const height = 280;
  const padding = { top: 25, right: 30, bottom: 45, left: 60 };
  const innerWidth = width - padding.left - padding.right;
  const innerHeight = height - padding.top - padding.bottom;

  // Signal domains
  const tMin = 0;
  const tMax = Math.max(0.001, (params.sampleCount - 1) / params.samplingRate);

  // Vertical scale based on amplitude with margin
  const maxAmp = Math.max(0.1, Math.abs(params.amplitude));
  const yLimit = maxAmp * 1.25;

  const xScale = (t: number) => padding.left + ((t - tMin) / (tMax - tMin || 1)) * innerWidth;
  const yScale = (y: number) => padding.top + innerHeight / 2 - (y / yLimit) * (innerHeight / 2);

  // Generate dense continuous curve for visual clarity
  const continuousPointsCount = 400;
  const continuousPathPoints: string[] = [];
  for (let i = 0; i <= continuousPointsCount; i++) {
    const t = tMin + (i / continuousPointsCount) * (tMax - tMin);
    const val = params.amplitude * Math.sin(2 * Math.PI * params.frequency * t);
    const x = xScale(t);
    const y = yScale(val);
    continuousPathPoints.push(`${i === 0 ? 'M' : 'L'} ${x.toFixed(2)} ${y.toFixed(2)}`);
  }
  const continuousD = continuousPathPoints.join(' ');

  // Horizontal time ticks (5-6 ticks)
  const timeTicks: number[] = [];
  const tickCount = 6;
  for (let i = 0; i < tickCount; i++) {
    timeTicks.push(tMin + (i / (tickCount - 1)) * (tMax - tMin));
  }

  // Vertical amplitude ticks
  const ampTicks = [-maxAmp, -maxAmp / 2, 0, maxAmp / 2, maxAmp];

  return (
    <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-5 shadow-xs flex flex-col justify-between">
      {/* Chart Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[var(--border)]">
        <div>
          <h3 className="font-bold text-base text-[var(--ink)] tracking-tight flex items-center gap-2">
            <span>Time-Domain Signal:</span>
            <KatexMath math="x(t) = A \sin(2\pi f_0 t)" />
          </h3>
          <p className="text-xs text-[var(--muted)] mt-1 flex items-center gap-1.5 flex-wrap">
            <span>Sampled at intervals</span>
            <KatexMath math="T_s = \frac{1}{F_s}" />
            <span>= {(1 / params.samplingRate).toFixed(4)} s · Total Window</span>
            <KatexMath math="T_{\text{obs}} = \frac{N}{F_s}" />
            <span>= {((params.sampleCount) / params.samplingRate).toFixed(3)} s</span>
          </p>
        </div>

        {/* Display Toggles */}
        <div className="flex items-center gap-2 text-xs">
          <label className="flex items-center gap-1.5 cursor-pointer text-[var(--muted)] select-none">
            <input
              type="checkbox"
              checked={showContinuous}
              onChange={(e) => setShowContinuous(e.target.checked)}
              className="rounded border-[var(--border)] accent-[var(--action)] focus:ring-0"
            />
            <span>Continuous Curve</span>
          </label>
          <span className="text-[var(--border)]">|</span>
          <label className="flex items-center gap-1.5 cursor-pointer text-[var(--muted)] select-none">
            <input
              type="checkbox"
              checked={showStems}
              onChange={(e) => setShowStems(e.target.checked)}
              className="rounded border-[var(--border)] accent-[var(--action)] focus:ring-0"
            />
            <span>Discrete Samples (x[n])</span>
          </label>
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
            {timeTicks.map((t, idx) => (
              <line
                key={`grid-x-${idx}`}
                x1={xScale(t)}
                x2={xScale(t)}
                y1={padding.top}
                y2={padding.top + innerHeight}
              />
            ))}
            {ampTicks.map((y, idx) => (
              <line
                key={`grid-y-${idx}`}
                x1={padding.left}
                x2={padding.left + innerWidth}
                y1={yScale(y)}
                y2={yScale(y)}
              />
            ))}
          </g>

          {/* Zero Axis */}
          <line
            x1={padding.left}
            x2={padding.left + innerWidth}
            y1={yScale(0)}
            y2={yScale(0)}
            stroke="var(--border-strong)"
            strokeWidth="1.4"
            strokeDasharray="4 3"
          />

          {/* Continuous Waveform */}
          {showContinuous && (
            <path
              d={continuousD}
              fill="none"
              stroke="var(--plot-trace)"
              strokeWidth="2"
              clipPath={`url(#${clipId})`}
              className="opacity-85"
            />
          )}

          {/* Discrete Samples & Stems */}
          {showStems && (
            <g clipPath={`url(#${clipId})`}>
              {samples.map((s) => {
                const cx = xScale(s.time);
                const cy = yScale(s.value);
                const y0 = yScale(0);
                const isHovered = hoverPoint?.index === s.index;

                return (
                  <g
                    key={`stem-${s.index}`}
                    className="cursor-pointer transition-opacity"
                    onMouseEnter={() => setHoverPoint(s)}
                    onMouseLeave={() => setHoverPoint(null)}
                  >
                    <line
                      x1={cx}
                      x2={cx}
                      y1={y0}
                      y2={cy}
                      stroke={isHovered ? 'var(--action)' : 'var(--muted)'}
                      strokeWidth={isHovered ? '2' : '1.2'}
                      opacity={isHovered ? '1' : '0.65'}
                    />
                    <circle
                      cx={cx}
                      cy={cy}
                      r={isHovered ? 5.5 : samples.length > 150 ? 2.5 : 4}
                      fill={isHovered ? 'var(--action)' : 'var(--ink-secondary)'}
                      stroke="var(--page)"
                      strokeWidth="1.4"
                    />
                  </g>
                );
              })}
            </g>
          )}

          {/* X Axis ticks and labels */}
          <g>
            {timeTicks.map((t, idx) => (
              <g key={`xtick-${idx}`} transform={`translate(${xScale(t)}, ${padding.top + innerHeight})`}>
                <line y1="0" y2="5" stroke="var(--border-strong)" strokeWidth="1" />
                <text
                  y="18"
                  textAnchor="middle"
                  fill="var(--plot-label)"
                  className="text-[11px] font-mono tabular-nums"
                >
                  {t.toFixed(tMax < 0.1 ? 4 : 3)}
                </text>
              </g>
            ))}
          </g>

          {/* Y Axis ticks and labels */}
          <g>
            {ampTicks.map((y, idx) => (
              <g key={`ytick-${idx}`} transform={`translate(${padding.left}, ${yScale(y)})`}>
                <line x1="-5" x2="0" stroke="var(--border-strong)" strokeWidth="1" />
                <text
                  x="-10"
                  y="3.5"
                  textAnchor="end"
                  fill="var(--plot-label)"
                  className="text-[11px] font-mono tabular-nums"
                >
                  {y.toFixed(maxAmp >= 10 ? 0 : 2)}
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
            Time t (seconds)
          </text>

          <text
            transform={`rotate(-90) translate(-${padding.top + innerHeight / 2}, 18)`}
            textAnchor="middle"
            fill="var(--ink-secondary)"
            className="text-xs font-medium"
          >
            Amplitude x(t) (V)
          </text>

          {/* Hover Inspector Tooltip */}
          {hoverPoint && (
            <g
              transform={`translate(${Math.min(
                width - 150,
                Math.max(padding.left, xScale(hoverPoint.time) - 70)
              )}, ${Math.max(padding.top + 5, yScale(hoverPoint.value) - 45)})`}
            >
              <rect
                width="140"
                height="38"
                rx="6"
                fill="var(--raised)"
                stroke="var(--border-strong)"
                strokeWidth="1"
              />
              <text
                x="70"
                y="16"
                textAnchor="middle"
                fill="var(--action-text)"
                className="text-[10px] font-mono tabular-nums font-semibold"
              >
                Sample n = {hoverPoint.index}
              </text>
              <text
                x="70"
                y="30"
                textAnchor="middle"
                fill="var(--ink)"
                className="text-[11px] font-mono tabular-nums"
              >
                t = {hoverPoint.time.toFixed(4)}s · x = {hoverPoint.value.toFixed(3)}
              </text>
            </g>
          )}
        </svg>
      </div>

      {/* Chart Footer Badges */}
      <div className="mt-3 pt-3 border-t border-[var(--border)] flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums text-[var(--muted)]">
        <div className="flex items-center gap-3">
          <span>
            A = <strong className="text-[var(--ink)] font-semibold">{params.amplitude} V</strong>
          </span>
          <span>·</span>
          <span>
            f = <strong className="text-[var(--ink)] font-semibold">{params.frequency} Hz</strong>
          </span>
          <span>·</span>
          <span>
            F<sub>s</sub> = <strong className="text-[var(--ink)] font-semibold">{params.samplingRate} Hz</strong>
          </span>
          <span>·</span>
          <span>
            N = <strong className="text-[var(--ink)] font-semibold">{params.sampleCount}</strong>
          </span>
        </div>
        <div className="text-[var(--muted)]">
          Duration: <strong className="text-[var(--ink)]">{tMax.toFixed(4)} s</strong> ({(tMax * params.frequency).toFixed(1)} cycles)
        </div>
      </div>
    </div>
  );
}
