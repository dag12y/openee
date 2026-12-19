/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo } from 'react';
import { FourierSeriesHarmonic, ContinuousSpectrumPoint } from './types';
import KatexMath from './KatexMath';

interface SpectrumPlotProps {
  harmonics?: FourierSeriesHarmonic[];
  continuousSpectrum?: ContinuousSpectrumPoint[];
  title?: string;
  showPhaseToggle?: boolean;
  showDbToggle?: boolean;
}

export default function SpectrumPlot({
  harmonics,
  continuousSpectrum,
  title = 'Frequency Domain Spectrum',
  showPhaseToggle = true,
  showDbToggle = true,
}: SpectrumPlotProps) {
  const [viewMode, setViewMode] = useState<'magnitude' | 'phase'>('magnitude');
  const [useDb, setUseDb] = useState(false);
  const [hoverData, setHoverData] = useState<{
    freq: number;
    val: number;
    n?: number;
    svgX: number;
    svgY: number;
  } | null>(null);

  const isDiscreteHarmonics = Boolean(harmonics && harmonics.length > 0);

  const { dataPoints, maxFreq, maxVal, minVal } = useMemo(() => {
    if (isDiscreteHarmonics && harmonics) {
      const pts = harmonics.map((h) => ({
        freq: h.freq,
        n: h.n,
        val: viewMode === 'magnitude' ? (useDb ? 20 * Math.log10(Math.max(1e-4, h.magnitude)) : h.magnitude) : h.phase,
      }));
      const maxFreq = Math.max(...pts.map((p) => p.freq), 1);
      const vals = pts.map((p) => p.val);
      const maxVal = Math.max(...vals, viewMode === 'magnitude' ? 0.5 : Math.PI);
      const minVal = viewMode === 'phase' ? -Math.PI : (useDb ? -40 : 0);
      return { dataPoints: pts, maxFreq, maxVal, minVal };
    } else if (continuousSpectrum && continuousSpectrum.length > 0) {
      const pts = continuousSpectrum.map((s) => ({
        freq: s.omega, // rad/s
        n: 0,
        val: viewMode === 'magnitude' ? (useDb ? s.magnitudeDb : s.magnitude) : s.phase,
      }));
      const maxFreq = Math.max(...pts.map((p) => Math.abs(p.freq)), 1);
      const vals = pts.map((p) => p.val);
      const maxVal = Math.max(...vals, viewMode === 'magnitude' ? 0.5 : Math.PI);
      const minVal = viewMode === 'phase' ? -Math.PI : (useDb ? -60 : 0);
      return { dataPoints: pts, maxFreq, maxVal, minVal };
    }
    return { dataPoints: [], maxFreq: 1, maxVal: 1, minVal: 0 };
  }, [isDiscreteHarmonics, harmonics, continuousSpectrum, viewMode, useDb]);

  const svgWidth = 580;
  const svgHeight = 180;
  const padding = { top: 18, right: 25, bottom: 30, left: 52 };

  const mapX = (freq: number) => {
    if (isDiscreteHarmonics) {
      return padding.left + (freq / maxFreq) * (svgWidth - padding.left - padding.right);
    }
    return padding.left + ((freq + maxFreq) / (2 * maxFreq)) * (svgWidth - padding.left - padding.right);
  };

  const mapY = (val: number) => {
    const range = Math.max(1e-5, maxVal - minVal);
    const clamped = Math.max(minVal, Math.min(maxVal, val));
    return svgHeight - padding.bottom - ((clamped - minVal) / range) * (svgHeight - padding.top - padding.bottom);
  };

  const zeroY = mapY(0);

  // Mouse hover coordinate tracking
  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const mouseSvgX = ((e.clientX - rect.left) / rect.width) * svgWidth;

    if (mouseSvgX >= padding.left && mouseSvgX <= svgWidth - padding.right) {
      let closestPt = dataPoints[0];
      let minDiff = Infinity;

      for (const pt of dataPoints) {
        const sx = mapX(pt.freq);
        const diff = Math.abs(sx - mouseSvgX);
        if (diff < minDiff) {
          minDiff = diff;
          closestPt = pt;
        }
      }

      if (closestPt) {
        setHoverData({
          freq: closestPt.freq,
          val: closestPt.val,
          n: closestPt.n,
          svgX: mapX(closestPt.freq),
          svgY: mapY(closestPt.val),
        });
      }
    }
  };

  return (
    <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-3 sm:p-4 space-y-2.5 select-none">
      {/* Top Controls: Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-xs font-semibold text-[var(--ink)]">{title}</h4>
          <span className="text-[10px] font-mono tabular-nums text-[var(--muted)]">
            {isDiscreteHarmonics ? (
              <span>Discrete Harmonics <KatexMath math={`n = 1 \\dots ${harmonics?.length || 0}`} /></span>
            ) : (
              <span>Continuous Spectrum <KatexMath math="|X(j\omega)|" /></span>
            )}
          </span>
        </div>

        <div className="flex items-center gap-1.5 text-xs">
          {showPhaseToggle && (
            <div className="flex rounded-lg border border-[var(--border)] bg-[var(--raised)] p-0.5 font-mono text-[11px]">
              <button
                type="button"
                onClick={() => setViewMode('magnitude')}
                className={`px-2.5 py-0.5 rounded-md transition-colors font-semibold cursor-pointer ${
                  viewMode === 'magnitude'
                    ? 'bg-[var(--panel)] font-semibold text-[var(--ink)]'
                    : 'text-[var(--muted)] hover:text-[var(--ink)]'
                }`}
              >
                Magnitude |X|
              </button>
              <button
                type="button"
                onClick={() => setViewMode('phase')}
                className={`px-2.5 py-0.5 rounded-md transition-colors font-semibold cursor-pointer ${
                  viewMode === 'phase'
                    ? 'bg-[var(--panel)] font-semibold text-[var(--ink)]'
                    : 'text-[var(--muted)] hover:text-[var(--ink)]'
                }`}
              >
                Phase ∠X
              </button>
            </div>
          )}

          {showDbToggle && viewMode === 'magnitude' && (
            <button
              type="button"
              onClick={() => setUseDb(!useDb)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-mono border transition-colors cursor-pointer ${
                useDb
                  ? 'bg-[var(--action)] text-[var(--on-action)] font-semibold border-[var(--action)]'
                  : 'bg-[var(--raised)] text-[var(--muted)] border-[var(--border)] hover:text-[var(--ink)]'
              }`}
            >
              {useDb ? 'Scale: dB' : 'Scale: Linear'}
            </button>
          )}
        </div>
      </div>

      {/* SVG Spectrum Rendering */}
      <div className="relative bg-[var(--plot-bg)] rounded-lg border border-[var(--border)] overflow-hidden">
        <svg
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          className="no-dark-invert w-full h-auto select-none cursor-crosshair"
          onMouseMove={handleMouseMove}
          onMouseLeave={() => setHoverData(null)}
        >
          {/* Horizontal Grid Lines */}
          {[0, 0.25, 0.5, 0.75, 1.0].map((frac, idx) => {
            const val = minVal + frac * (maxVal - minVal);
            const y = mapY(val);
            return (
              <g key={`ygrid-${idx}`}>
                <line
                  x1={padding.left}
                  y1={y}
                  x2={svgWidth - padding.right}
                  y2={y}
                  stroke="var(--plot-grid)"
                  strokeWidth="1"
                  strokeDasharray="2 3"
                />
                <text
                  x={padding.left - 6}
                  y={y + 3.5}
                  textAnchor="end"
                  fill="var(--plot-label)"
                  className="text-[9px] font-mono tabular-nums"
                >
                  {val.toFixed(1)}
                  {useDb ? ' dB' : ''}
                </text>
              </g>
            );
          })}

          {/* Zero Baseline */}
          <line
            x1={padding.left}
            y1={zeroY}
            x2={svgWidth - padding.right}
            y2={zeroY}
            stroke="var(--border-strong)"
            strokeWidth="1.4"
          />

          {/* Render Harmonics as Stems with Circular Caps */}
          {isDiscreteHarmonics ? (
            dataPoints.map((pt, idx) => {
              const x = mapX(pt.freq);
              const y = mapY(pt.val);
              const strokeColor = viewMode === 'magnitude' ? 'var(--plot-trace)' : 'var(--ink-secondary)';
              return (
                <g key={`harm-${idx}`}>
                  <line
                    x1={x}
                    y1={zeroY}
                    x2={x}
                    y2={y}
                    stroke={strokeColor}
                    strokeWidth="2.2"
                    strokeLinecap="round"
                  />
                  <circle
                    cx={x}
                    cy={y}
                    r="3.8"
                    fill={strokeColor}
                    stroke="var(--page)"
                    strokeWidth="1.5"
                  />
                </g>
              );
            })
          ) : (
            (() => {
              if (dataPoints.length === 0) return null;
              const pointsStr = dataPoints
                .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${mapX(pt.freq).toFixed(1)} ${mapY(pt.val).toFixed(1)}`)
                .join(' ');
              return (
                <path
                  d={pointsStr}
                  fill="none"
                  stroke={viewMode === 'magnitude' ? 'var(--plot-trace)' : 'var(--ink-secondary)'}
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              );
            })()
          )}

          {/* Snapping Cursor Indicator */}
          {hoverData && (
            <g>
              <line
                x1={hoverData.svgX}
                y1={padding.top}
                x2={hoverData.svgX}
                y2={svgHeight - padding.bottom}
                stroke="var(--muted)"
                strokeWidth="1"
                strokeDasharray="2 2"
              />
              <circle
                cx={hoverData.svgX}
                cy={hoverData.svgY}
                r="5"
                fill="var(--action)"
                stroke="var(--page)"
                strokeWidth="1.75"
              />
            </g>
          )}

          {/* Axis Title */}
          <text
            x={svgWidth - padding.right}
            y={svgHeight - 8}
            textAnchor="end"
            fill="var(--plot-label)"
            className="text-[9.5px] font-mono tabular-nums font-semibold"
          >
            {isDiscreteHarmonics ? 'f (Hz)' : 'ω (rad/s)'}
          </text>
        </svg>

        {/* Floating Tooltip */}
        {hoverData && (
          <div
            className="absolute z-10 pointer-events-none px-2.5 py-1 rounded-lg bg-[var(--raised)] text-[var(--ink)] text-[11px] font-mono tabular-nums border border-[var(--border-strong)] flex items-center gap-2 transform -translate-x-1/2 -translate-y-full"
            style={{
              left: `${(hoverData.svgX / svgWidth) * 100}%`,
              top: `${Math.max(24, (hoverData.svgY / svgHeight) * 100 - 6)}%`,
              boxShadow: 'var(--shadow-sm)',
            }}
          >
            {hoverData.n ? <span>n={hoverData.n} | </span> : null}
            <span>{hoverData.freq.toFixed(2)} {isDiscreteHarmonics ? 'Hz' : 'rad/s'}</span>
            <span className="text-[var(--muted)]">|</span>
            <span className="text-[var(--action-text)] font-bold">
              {viewMode === 'magnitude' ? '|X|=' : '∠='}{hoverData.val.toFixed(3)}{useDb ? ' dB' : ''}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
