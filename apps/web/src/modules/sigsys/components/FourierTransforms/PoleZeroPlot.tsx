/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo } from 'react';
import { ComplexNumber, PoleZero, ROCDefinition } from './types';
import { ShieldCheck, AlertTriangle } from 'lucide-react';

interface PoleZeroPlotProps {
  plane: 's' | 'z';
  poles: ComplexNumber[];
  zeros: ComplexNumber[];
  roc: ROCDefinition;
  onPolesChange?: (poles: ComplexNumber[]) => void;
  onZerosChange?: (zeros: ComplexNumber[]) => void;
  title?: string;
  size?: number;
}

export default function PoleZeroPlot({
  plane,
  poles,
  zeros,
  roc,
  title,
  size = 280,
}: PoleZeroPlotProps) {
  const isZPlane = plane === 'z';
  const range = isZPlane ? 2.0 : 4.0; // coordinate limits [-range, range]

  const width = size;
  const height = size;
  const padding = 25;
  const plotWidth = width - 2 * padding;
  const plotHeight = height - 2 * padding;

  const toSvgX = (re: number) => padding + ((re + range) / (2 * range)) * plotWidth;
  const toSvgY = (im: number) => padding + ((range - im) / (2 * range)) * plotHeight;

  const originX = toSvgX(0);
  const originY = toSvgY(0);
  const unitCircleRadius = isZPlane ? (1.0 / (2 * range)) * plotWidth : 0;

  // Max and min pole metrics
  const maxReal = poles.length > 0 ? Math.max(...poles.map((p) => p.re)) : 0;
  const minReal = poles.length > 0 ? Math.min(...poles.map((p) => p.re)) : 0;
  const maxRadius = poles.length > 0 ? Math.max(...poles.map((p) => Math.hypot(p.re, p.im))) : 0;
  const minRadius = poles.length > 0 ? Math.min(...poles.map((p) => Math.hypot(p.re, p.im))) : 0;

  return (
    <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-3 sm:p-4 flex flex-col justify-between">
      {/* Title & Stability Badge */}
      <div className="flex items-center justify-between mb-2 gap-2">
        <div>
          <h4 className="text-xs font-semibold text-[var(--ink)]">
            {title || (isZPlane ? 'Complex z-Plane (Unit Circle & Poles)' : 'Complex s-Plane (jω Axis & Poles)')}
          </h4>
          <span className="text-[10px] font-mono tabular-nums text-[var(--muted)]">
            {isZPlane ? 'z = r · e^{jΩ}' : 's = σ + jω'}
          </span>
        </div>

        <div
          className={`flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-mono font-semibold border ${
            roc.isStable
              ? 'bg-[var(--raised)] text-[var(--action-text)] border-[var(--border-strong)]'
              : 'bg-[var(--raised)] text-[var(--error)] border-[var(--error)]/40'
          }`}
        >
          {roc.isStable ? (
            <>
              <ShieldCheck className="w-3 h-3 text-[var(--action-text)]" />
              <span>BIBO STABLE</span>
            </>
          ) : (
            <>
              <AlertTriangle className="w-3 h-3 text-[var(--error)]" />
              <span>UNSTABLE</span>
            </>
          )}
        </div>
      </div>

      {/* SVG Complex Plane Canvas */}
      <div className="relative mx-auto w-full max-w-[280px] bg-[var(--plot-bg)] rounded-xl border border-[var(--border)] p-1 flex items-center justify-center">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          width={width}
          height={height}
          className="no-dark-invert w-full h-auto select-none"
        >
          <defs>
            {/* Diagonal ROC hatch pattern */}
            <pattern
              id={`rocHatch-${plane}`}
              width="8"
              height="8"
              patternTransform="rotate(45 0 0)"
              patternUnits="userSpaceOnUse"
            >
              <line x1="0" y1="0" x2="0" y2="8" stroke="var(--action)" strokeWidth="2" opacity="0.28" />
            </pattern>
          </defs>

          {/* Shaded Region of Convergence (ROC) */}
          {isZPlane ? (
            <>
              {roc.type === 'causal' && (
                <>
                  <rect
                    x={padding}
                    y={padding}
                    width={plotWidth}
                    height={plotHeight}
                    fill={`url(#rocHatch-${plane})`}
                    opacity="0.9"
                  />
                  <circle
                    cx={originX}
                    cy={originY}
                    r={Math.max(2, (maxRadius / (2 * range)) * plotWidth)}
                    fill="var(--plot-bg)"
                  />
                  <circle
                    cx={originX}
                    cy={originY}
                    r={Math.max(2, (maxRadius / (2 * range)) * plotWidth)}
                    fill="none"
                    stroke="var(--ink-secondary)"
                    strokeWidth="1.2"
                    strokeDasharray="3 3"
                  />
                </>
              )}

              {roc.type === 'anti-causal' && (
                <circle
                  cx={originX}
                  cy={originY}
                  r={(minRadius / (2 * range)) * plotWidth}
                  fill={`url(#rocHatch-${plane})`}
                  stroke="var(--ink-secondary)"
                  strokeWidth="1.2"
                  strokeDasharray="3 3"
                />
              )}

              {roc.type === 'bilateral' && (
                <>
                  <circle
                    cx={originX}
                    cy={originY}
                    r={(maxRadius / (2 * range)) * plotWidth}
                    fill={`url(#rocHatch-${plane})`}
                  />
                  <circle
                    cx={originX}
                    cy={originY}
                    r={(minRadius / (2 * range)) * plotWidth}
                    fill="var(--plot-bg)"
                  />
                </>
              )}

              {/* Unit Circle |z| = 1 */}
              <circle
                cx={originX}
                cy={originY}
                r={unitCircleRadius}
                fill="none"
                stroke="var(--plot-trace)"
                strokeWidth="1.8"
              />
              <text
                x={originX + unitCircleRadius + 3}
                y={originY + 11}
                fill="var(--action-text)"
                className="text-[9px] font-mono tabular-nums font-semibold"
              >
                |z|=1
              </text>
            </>
          ) : (
            <>
              {roc.type === 'causal' && (
                <rect
                  x={toSvgX(maxReal)}
                  y={padding}
                  width={Math.max(0, padding + plotWidth - toSvgX(maxReal))}
                  height={plotHeight}
                  fill={`url(#rocHatch-${plane})`}
                  opacity="0.9"
                />
              )}

              {roc.type === 'anti-causal' && (
                <rect
                  x={padding}
                  y={padding}
                  width={Math.max(0, toSvgX(minReal) - padding)}
                  height={plotHeight}
                  fill={`url(#rocHatch-${plane})`}
                  opacity="0.9"
                />
              )}

              {roc.type === 'bilateral' && (
                <rect
                  x={toSvgX(minReal)}
                  y={padding}
                  width={Math.max(0, toSvgX(maxReal) - toSvgX(minReal))}
                  height={plotHeight}
                  fill={`url(#rocHatch-${plane})`}
                  opacity="0.9"
                />
              )}

              {/* Vertical boundary lines through poles */}
              {poles.map((p, idx) => (
                <line
                  key={`vline-${idx}`}
                  x1={toSvgX(p.re)}
                  y1={padding}
                  x2={toSvgX(p.re)}
                  y2={padding + plotHeight}
                  stroke="var(--muted)"
                  strokeWidth="1"
                  strokeDasharray="2 2"
                />
              ))}

              {/* jw Imaginary axis highlighted */}
              <line
                x1={originX}
                y1={padding}
                x2={originX}
                y2={padding + plotHeight}
                stroke="var(--plot-trace)"
                strokeWidth="1.8"
              />
              <text
                x={originX + 3}
                y={padding + 12}
                fill="var(--action-text)"
                className="text-[9px] font-mono font-semibold"
              >
                jω axis
              </text>
            </>
          )}

          {/* Coordinate Axes (Real & Imaginary) */}
          <line
            x1={padding}
            y1={originY}
            x2={padding + plotWidth}
            y2={originY}
            stroke="var(--border-strong)"
            strokeWidth="1.2"
          />
          <line
            x1={originX}
            y1={padding}
            x2={originX}
            y2={padding + plotHeight}
            stroke="var(--border-strong)"
            strokeWidth="1.2"
          />

          {/* Axis labels */}
          <text
            x={padding + plotWidth - 4}
            y={originY - 5}
            textAnchor="end"
            fill="var(--plot-label)"
            className="text-[9px] font-mono font-semibold"
          >
            {isZPlane ? 'Re(z)' : 'σ'}
          </text>
          <text
            x={originX + 5}
            y={padding + 10}
            fill="var(--plot-label)"
            className="text-[9px] font-mono font-semibold"
          >
            {isZPlane ? 'Im(z)' : 'jω'}
          </text>

          {/* Render Zeros (Circles o) */}
          {zeros.map((z, idx) => {
            const zx = toSvgX(z.re);
            const zy = toSvgY(z.im);
            return (
              <g key={`zero-${idx}`}>
                <circle
                  cx={zx}
                  cy={zy}
                  r="5"
                  fill="var(--plot-bg)"
                  stroke="var(--ink-secondary)"
                  strokeWidth="2"
                />
              </g>
            );
          })}

          {/* Render Poles (Crosses x) */}
          {poles.map((p, idx) => {
            const px = toSvgX(p.re);
            const py = toSvgY(p.im);
            const arm = 5;
            return (
              <g key={`pole-${idx}`}>
                <line
                  x1={px - arm}
                  y1={py - arm}
                  x2={px + arm}
                  y2={py + arm}
                  stroke="var(--error)"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />
                <line
                  x1={px - arm}
                  y1={py + arm}
                  x2={px + arm}
                  y2={py - arm}
                  stroke="var(--error)"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />
              </g>
            );
          })}
        </svg>
      </div>

      {/* Description & ROC text */}
      <div className="mt-2.5 p-2 rounded-lg bg-[var(--raised)] border border-[var(--border)] text-[11px] font-mono tabular-nums text-[var(--muted)]">
        <span className="font-semibold text-[var(--ink)]">ROC: </span>
        <span>{roc.description}</span>
      </div>
    </div>
  );
}
