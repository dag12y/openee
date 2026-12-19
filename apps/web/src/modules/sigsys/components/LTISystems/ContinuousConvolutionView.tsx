/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useRef, useCallback } from 'react';
import { RotateCcw, Calculator, ChevronDown, ChevronUp, Sparkles } from 'lucide-react';
import KatexMath from '../common/KatexMath';
import {
  ContinuousSignalParams,
  HContinuousPreset,
  XContinuousPreset,
} from './types';
import {
  CONT_MAX,
  CONT_MIN,
  DEFAULT_H_CONT,
  DEFAULT_X_CONT,
  computeContinuousConvolution,
  getAnalyticConvolutionFormula,
} from './mathLTI';

interface ContinuousConvolutionViewProps {
  xParams: ContinuousSignalParams;
  hParams: ContinuousSignalParams;
  onChangeX: (next: ContinuousSignalParams) => void;
  onChangeH: (next: ContinuousSignalParams) => void;
  tCurr: number;
  onScrubT: (nextT: number) => void;
}

const X_PRESETS: { id: XContinuousPreset; label: string }[] = [
  { id: 'rect', label: 'Rect' },
  { id: 'double', label: 'Double' },
  { id: 'triangle', label: 'Triangle' },
  { id: 'sine', label: 'Sine' },
  { id: 'bipolar', label: 'Bipolar' },
  { id: 'impulse', label: 'Impulse δ' },
  { id: 'custom', label: 'Custom f(t)' },
];

const H_PRESETS: { id: HContinuousPreset; label: string }[] = [
  { id: 'exp-decay', label: 'Exp Decay' },
  { id: 'rect', label: 'Rect' },
  { id: 'impulse', label: 'Impulse δ' },
  { id: 'sinc', label: 'Sinc' },
  { id: 'triangle', label: 'Triangle' },
  { id: 'bipolar', label: 'Bipolar' },
  { id: 'custom', label: 'Custom h(t)' },
];

const QUICK_FORMULAS = [
  { label: 'e⁻ᵗ·u(t)', expr: 'exp(-t) * u(t)' },
  { label: '{Piecewise}', expr: '{0 <= t < 1: 2*t, 1 <= t <= 2: 2*(2-t), 0}' },
  { label: 'sinh(t)·rect(t)', expr: 'sinh(t) * rect(t/2)' },
  { label: 't·e⁻²ᵗ·u(t)', expr: 't * exp(-2*t) * u(t)' },
  { label: 'cos(πt)·rect(t)', expr: 'cos(pi*t) * rect(t/2)' },
];

function renderDiracStem(
  xPx: number,
  zeroY: number,
  tipY: number,
  color: string,
  dashed = false,
  label?: string
) {
  const isUp = tipY <= zeroY;
  const dir = isUp ? 1 : -1;
  const arrowSize = 6.5;
  const headBaseY = tipY + dir * arrowSize;

  return (
    <g>
      <line
        x1={xPx}
        y1={zeroY}
        x2={xPx}
        y2={tipY}
        stroke={color}
        strokeWidth={2.5}
        strokeDasharray={dashed ? '5 3' : undefined}
      />
      <polygon
        points={`${xPx},${tipY} ${xPx - 5},${headBaseY} ${xPx + 5},${headBaseY}`}
        fill={color}
      />
      {label && (
        <text
          x={xPx + 7}
          y={isUp ? Math.max(14, tipY + 4) : Math.min(zeroY + 48, tipY + 10)}
          fill={color}
          fontSize="11"
          fontWeight="700"
          className="font-mono select-none"
        >
          {label}
        </text>
      )}
    </g>
  );
}

export default function ContinuousConvolutionView({
  xParams,
  hParams,
  onChangeX,
  onChangeH,
  tCurr,
  onScrubT,
}: ContinuousConvolutionViewProps) {
  const conv = useMemo(
    () => computeContinuousConvolution(xParams, hParams, tCurr),
    [xParams, hParams, tCurr]
  );

  const topPlotW = 560;
  const topPlotH = 195;
  const padL = 42;
  const padR = 16;
  const padT = 16;
  const padB = 26;

  const outPlotW = 1140;
  const outPlotH = 210;

  const isScrubbingXRef = useRef(false);
  const isScrubbingYRef = useRef(false);

  const clientXToTime = useCallback(
    (svgEl: SVGSVGElement | null, clientX: number, vbWidth: number) => {
      if (!svgEl) return tCurr;
      const rect = svgEl.getBoundingClientRect();
      if (rect.width <= 0) return tCurr;
      const svgX = ((clientX - rect.left) / rect.width) * vbWidth;
      const plotSpan = vbWidth - padL - padR;
      const ratio = Math.max(0, Math.min(1, (svgX - padL) / plotSpan));
      const rawT = CONT_MIN + ratio * (CONT_MAX - CONT_MIN);
      return Math.round(rawT * 40) / 40;
    },
    [tCurr]
  );

  const inputMaxMag = useMemo(() => {
    let m = 1.5;
    for (let i = 0; i < conv.grid.length; i++) {
      m = Math.max(
        m,
        Math.abs(conv.xVals[i]!),
        Math.abs(conv.hVals[i]!),
        Math.abs(conv.hShiftedVals[i]!),
        Math.abs(conv.productVals[i]!)
      );
    }
    if (xParams.preset === 'impulse') m = Math.max(m, Math.abs(xParams.amplitude));
    if (hParams.preset === 'impulse') m = Math.max(m, Math.abs(hParams.amplitude));
    if (conv.siftedImpulse.active) m = Math.max(m, Math.abs(conv.siftedImpulse.weight));
    return Math.ceil(m * 1.2 * 2) / 2;
  }, [conv, xParams, hParams]);

  const outputMaxMag = useMemo(() => {
    let m = 1.5;
    if (conv.outputIsImpulse) {
      m = Math.max(m, Math.abs(conv.outputImpulseWeight));
    } else {
      for (let i = 0; i < conv.yVals.length; i++) {
        m = Math.max(m, Math.abs(conv.yVals[i]!));
      }
    }
    return Math.ceil(m * 1.2 * 2) / 2;
  }, [conv]);

  const mapXTop = (val: number) =>
    padL + ((val - CONT_MIN) / (CONT_MAX - CONT_MIN)) * (topPlotW - padL - padR);
  const mapYTop = (val: number) => {
    const mid = padT + (topPlotH - padT - padB) / 2;
    const halfH = (topPlotH - padT - padB) / 2;
    return mid - (val / inputMaxMag) * halfH;
  };
  const zeroYTop = mapYTop(0);

  const mapXOut = (val: number) =>
    padL + ((val - CONT_MIN) / (CONT_MAX - CONT_MIN)) * (outPlotW - padL - padR);
  const mapYOut = (val: number) => {
    const mid = padT + (outPlotH - padT - padB) / 2;
    const halfH = (outPlotH - padT - padB) / 2;
    return mid - (val / outputMaxMag) * halfH;
  };
  const zeroYOut = mapYOut(0);

  const buildPolyline = (
    xs: number[],
    ys: number[],
    mx: (v: number) => number,
    my: (v: number) => number
  ) => xs.map((x, i) => `${mx(x).toFixed(1)},${my(ys[i]!).toFixed(1)}`).join(' ');

  const buildAreaPath = (
    xs: number[],
    ys: number[],
    mx: (v: number) => number,
    my: (v: number) => number,
    baseY: number
  ) => {
    if (xs.length === 0) return '';
    const pts = xs.map((x, i) => `${mx(x).toFixed(1)},${my(ys[i]!).toFixed(1)}`);
    return `M ${mx(xs[0]!).toFixed(1)},${baseY.toFixed(1)} L ${pts.join(' L ')} L ${mx(
      xs[xs.length - 1]!
    ).toFixed(1)},${baseY.toFixed(1)} Z`;
  };

  const xPoly = useMemo(
    () => buildPolyline(conv.grid, conv.xVals, mapXTop, mapYTop),
    [conv.grid, conv.xVals, inputMaxMag]
  );
  const hShiftedPoly = useMemo(
    () => buildPolyline(conv.grid, conv.hShiftedVals, mapXTop, mapYTop),
    [conv.grid, conv.hShiftedVals, inputMaxMag]
  );
  const productAreaPath = useMemo(
    () => buildAreaPath(conv.grid, conv.productVals, mapXTop, mapYTop, zeroYTop),
    [conv.grid, conv.productVals, inputMaxMag, zeroYTop]
  );
  const hPoly = useMemo(
    () => buildPolyline(conv.grid, conv.hVals, mapXTop, mapYTop),
    [conv.grid, conv.hVals, inputMaxMag]
  );
  const yPoly = useMemo(
    () => buildPolyline(conv.grid, conv.yVals, mapXOut, mapYOut),
    [conv.grid, conv.yVals, outputMaxMag]
  );

  const yActivePoly = useMemo(() => {
    const subX: number[] = [];
    const subY: number[] = [];
    for (let i = 0; i < conv.grid.length; i++) {
      if (conv.grid[i]! <= tCurr + 1e-6) {
        subX.push(conv.grid[i]!);
        subY.push(conv.yVals[i]!);
      }
    }
    return subX.length > 1 ? buildPolyline(subX, subY, mapXOut, mapYOut) : '';
  }, [conv.grid, conv.yVals, tCurr, outputMaxMag]);

  const timeTicks = [-6, -4, -2, 0, 2, 4, 6];

  const renderGridAxes = (
    vbW: number,
    vbH: number,
    mx: (v: number) => number,
    my: (v: number) => number,
    maxMag: number,
    axisLabel: string
  ) => {
    const zY = my(0);
    const zX = mx(0);
    const yTicks = [-maxMag, -maxMag / 2, 0, maxMag / 2, maxMag];

    return (
      <g>
        {timeTicks.map((tk) => {
          const px = mx(tk);
          return (
            <g key={`xt-${tk}`}>
              <line
                x1={px}
                y1={padT}
                x2={px}
                y2={vbH - padB}
                stroke={tk === 0 ? '#CBD5E1' : '#F1F5F9'}
                strokeWidth={tk === 0 ? 1.2 : 1}
              />
              <text
                x={px}
                y={vbH - 8}
                textAnchor="middle"
                fontSize="10"
                fill="#64748B"
                className="font-mono select-none"
              >
                {tk}
              </text>
            </g>
          );
        })}

        {yTicks.map((yv, idx) => {
          const py = my(yv);
          return (
            <g key={`yt-${idx}`}>
              <line
                x1={padL}
                y1={py}
                x2={vbW - padR}
                y2={py}
                stroke={yv === 0 ? '#94A3B8' : '#F1F5F9'}
                strokeWidth={yv === 0 ? 1.3 : 1}
              />
              <text
                x={padL - 6}
                y={py + 3}
                textAnchor="end"
                fontSize="10"
                fill="#64748B"
                className="font-mono select-none"
              >
                {yv === 0 ? '0' : yv.toFixed(1)}
              </text>
            </g>
          );
        })}

        <line
          x1={zX}
          y1={padT}
          x2={zX}
          y2={vbH - padB}
          stroke="#CBD5E1"
          strokeWidth={1.1}
        />

        <text
          x={vbW - padR}
          y={zY - 6}
          textAnchor="end"
          fontSize="10.5"
          fontWeight="600"
          fill="#475569"
          className="font-mono select-none"
        >
          {axisLabel}
        </text>
      </g>
    );
  };

  const xUsesWidth = xParams.preset !== 'impulse';
  const xUsesFreq = xParams.preset === 'sine' || xParams.preset === 'sinc';
  const hUsesWidth = hParams.preset !== 'impulse';
  const hUsesDecay = hParams.preset === 'exp-decay';
  const hUsesFreq = hParams.preset === 'sinc' || hParams.preset === 'sine';

  return (
    <div className="space-y-4">
      {/* Top Row: Two Side-by-Side Input & System Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
        {/* 1) Input Signal x(tau) + Shifted h(t - tau) + Overlap */}
        <section className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-4 flex flex-col justify-between space-y-3 shadow-[var(--shadow-sm)]">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-baseline gap-2 min-w-0">
                <h2 className="text-sm font-semibold text-[var(--ink)] whitespace-nowrap">
                  Input <KatexMath math="x(\tau)" />
                </h2>
                <span className="text-[var(--border)]">·</span>
                <span className="text-xs text-[var(--muted)] truncate">
                  with <KatexMath math="h(t-\tau)" /> &amp; overlap
                </span>
              </div>
              <button
                type="button"
                onClick={() => onChangeX(DEFAULT_X_CONT)}
                title="Reset input signal"
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--raised)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            </div>

            {/* Waveform Presets */}
            <div className="flex items-center gap-1 p-1 bg-[var(--raised)] border border-[var(--border)] rounded-lg overflow-x-auto">
              {X_PRESETS.map((p) => {
                const active = xParams.preset === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onChangeX({ ...xParams, preset: p.id })}
                    className={`flex-1 px-2 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-[var(--action)] text-[var(--on-action)] shadow-2xs'
                        : 'text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--panel)]'
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>

            {xParams.preset === 'custom' && (
              <div className="space-y-2 pt-1">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-mono font-bold text-[var(--muted)]">x(t) =</span>
                  <input
                    type="text"
                    value={xParams.expression ?? 'exp(-t) * u(t)'}
                    onChange={(e) => onChangeX({ ...xParams, expression: e.target.value })}
                    placeholder="e.g. exp(-t) * u(t) or {0<=t<1: 2*t, 0}"
                    className="flex-1 bg-[var(--raised)] border border-[var(--border)] rounded-md px-2.5 py-1 text-xs font-mono text-[var(--ink)] focus:outline-none focus:border-[var(--action)]"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-1">
                  <span className="text-[10px] font-mono text-[var(--muted)]">Quick:</span>
                  {QUICK_FORMULAS.map((q, qIdx) => (
                    <button
                      key={qIdx}
                      type="button"
                      onClick={() => onChangeX({ ...xParams, expression: q.expr })}
                      className="px-1.5 py-0.5 rounded bg-[var(--raised)] hover:bg-[var(--border)] text-[10px] font-mono text-[var(--ink)] transition-colors cursor-pointer"
                    >
                      {q.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Interactive SVG Plot for x(tau) */}
          <div className="border border-[var(--border)] rounded-lg bg-white text-slate-900 overflow-hidden">
            <svg
              viewBox={`0 0 ${topPlotW} ${topPlotH}`}
              className="w-full h-auto block cursor-ew-resize touch-none select-none"
              aria-label="Input signal and shifted impulse response overlap plot; drag horizontally to scrub time t"
              onPointerDown={(e) => {
                isScrubbingXRef.current = true;
                e.currentTarget.setPointerCapture(e.pointerId);
                onScrubT(clientXToTime(e.currentTarget, e.clientX, topPlotW));
              }}
              onPointerMove={(e) => {
                if (!isScrubbingXRef.current) return;
                onScrubT(clientXToTime(e.currentTarget, e.clientX, topPlotW));
              }}
              onPointerUp={() => {
                isScrubbingXRef.current = false;
              }}
              onPointerCancel={() => {
                isScrubbingXRef.current = false;
              }}
            >
              {renderGridAxes(topPlotW, topPlotH, mapXTop, mapYTop, inputMaxMag, 'τ (s)')}

              {xParams.preset !== 'impulse' && hParams.preset !== 'impulse' && (
                <path
                  d={productAreaPath}
                  fill="rgba(3, 105, 161, 0.2)"
                  stroke="#0369A1"
                  strokeWidth={1.3}
                />
              )}

              {xParams.preset !== 'impulse' ? (
                <polyline
                  fill="none"
                  stroke="#0284C7"
                  strokeWidth={2.4}
                  strokeLinejoin="round"
                  points={xPoly}
                />
              ) : (
                xParams.shift >= CONT_MIN &&
                xParams.shift <= CONT_MAX &&
                renderDiracStem(
                  mapXTop(xParams.shift),
                  zeroYTop,
                  mapYTop(xParams.amplitude),
                  '#0284C7',
                  false,
                  `(${xParams.amplitude.toFixed(2)})`
                )
              )}

              {hParams.preset !== 'impulse' ? (
                <polyline
                  fill="none"
                  stroke="#D97706"
                  strokeWidth={2}
                  strokeDasharray="6 4"
                  strokeLinejoin="round"
                  points={hShiftedPoly}
                />
              ) : (
                (() => {
                  const tauImpulse = tCurr - hParams.shift;
                  if (tauImpulse < CONT_MIN || tauImpulse > CONT_MAX) return null;
                  return renderDiracStem(
                    mapXTop(tauImpulse),
                    zeroYTop,
                    mapYTop(hParams.amplitude),
                    '#D97706',
                    true,
                    `h(t−τ) (${hParams.amplitude.toFixed(2)})`
                  );
                })()
              )}

              {conv.siftedImpulse.active &&
                conv.siftedImpulse.tauPos >= CONT_MIN &&
                conv.siftedImpulse.tauPos <= CONT_MAX &&
                renderDiracStem(
                  mapXTop(conv.siftedImpulse.tauPos),
                  zeroYTop,
                  mapYTop(conv.siftedImpulse.weight),
                  '#0369A1',
                  false,
                  `sift: ${conv.siftedImpulse.weight.toFixed(2)}`
                )}

              <g transform={`translate(${padL + 8}, ${padT + 10})`}>
                <line x1={0} y1={0} x2={14} y2={0} stroke="#0284C7" strokeWidth={2.4} />
                <text x={18} y={3.5} fontSize="10" fill="#0F172A" className="font-mono">
                  x(τ)
                </text>
                <line
                  x1={54}
                  y1={0}
                  x2={68}
                  y2={0}
                  stroke="#D97706"
                  strokeWidth={2}
                  strokeDasharray="4 3"
                />
                <text x={72} y={3.5} fontSize="10" fill="#0F172A" className="font-mono">
                  h(t−τ)
                </text>
                <rect
                  x={122}
                  y={-5}
                  width={10}
                  height={10}
                  fill="rgba(3, 105, 161, 0.25)"
                  stroke="#0369A1"
                />
                <text x={136} y={3.5} fontSize="10" fill="#0F172A" className="font-mono">
                  overlap
                </text>
              </g>
            </svg>
          </div>

          {/* Applicable Sliders Only */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-4 gap-y-2.5 pt-1">
            <label className="block space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[var(--muted)]">
                  {xParams.preset === 'impulse' ? 'Weight (A)' : 'Amplitude (A)'}
                </span>
                <span className="font-mono tabular-nums font-semibold text-[var(--ink)]">
                  {xParams.amplitude.toFixed(2)}
                </span>
              </div>
              <input
                type="range"
                data-ai="input amplitude"
                min={-2.5}
                max={2.5}
                step={0.05}
                value={xParams.amplitude}
                onChange={(e) =>
                  onChangeX({ ...xParams, amplitude: parseFloat(e.target.value) })
                }
                className="studio-slider"
              />
            </label>

            <label className="block space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[var(--muted)]">Shift (t₀)</span>
                <span className="font-mono tabular-nums font-semibold text-[var(--ink)]">
                  {xParams.shift.toFixed(2)} s
                </span>
              </div>
              <input
                type="range"
                data-ai="input shift" data-unit="s"
                min={-4.0}
                max={4.0}
                step={0.05}
                value={xParams.shift}
                onChange={(e) =>
                  onChangeX({ ...xParams, shift: parseFloat(e.target.value) })
                }
                className="studio-slider"
              />
            </label>

            {xUsesWidth && (
              <label className="block space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[var(--muted)]">Width (W)</span>
                  <span className="font-mono tabular-nums font-semibold text-[var(--ink)]">
                    {xParams.width.toFixed(2)} s
                  </span>
                </div>
                <input
                  type="range"
                  data-ai="input width" data-unit="s"
                  min={0.4}
                  max={5.0}
                  step={0.1}
                  value={xParams.width}
                  onChange={(e) =>
                    onChangeX({ ...xParams, width: parseFloat(e.target.value) })
                  }
                  className="studio-slider"
                />
              </label>
            )}

            {xUsesFreq && (
              <label className="block space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[var(--muted)]">Freq (f)</span>
                  <span className="font-mono tabular-nums font-semibold text-[var(--ink)]">
                    {xParams.frequency.toFixed(2)} Hz
                  </span>
                </div>
                <input
                  type="range"
                  data-ai="input frequency" data-unit="Hz"
                  min={0.25}
                  max={3.0}
                  step={0.05}
                  value={xParams.frequency}
                  onChange={(e) =>
                    onChangeX({ ...xParams, frequency: parseFloat(e.target.value) })
                  }
                  className="studio-slider"
                />
              </label>
            )}
          </div>
        </section>

        {/* 2) Impulse Response h(tau) */}
        <section className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-4 flex flex-col justify-between space-y-3 shadow-[var(--shadow-sm)]">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-baseline gap-2 min-w-0">
                <h2 className="text-sm font-semibold text-[var(--ink)] whitespace-nowrap">
                  Impulse Response <KatexMath math="h(\tau)" />
                </h2>
                <span className="text-[var(--border)]">·</span>
                <span className="text-xs text-[var(--muted)] truncate">
                  LTI System Kernel
                </span>
              </div>
              <button
                type="button"
                onClick={() => onChangeH(DEFAULT_H_CONT)}
                title="Reset impulse response"
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--raised)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            </div>

            {/* Waveform Presets */}
            <div className="flex items-center gap-1 p-1 bg-[var(--raised)] border border-[var(--border)] rounded-lg overflow-x-auto">
              {H_PRESETS.map((p) => {
                const active = hParams.preset === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onChangeH({ ...hParams, preset: p.id })}
                    className={`flex-1 px-2 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-[var(--action)] text-[var(--on-action)] shadow-2xs'
                        : 'text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--panel)]'
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>

            {hParams.preset === 'custom' && (
              <div className="space-y-2 pt-1">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-mono font-bold text-[var(--muted)]">h(t) =</span>
                  <input
                    type="text"
                    value={hParams.expression ?? 'exp(-t) * u(t)'}
                    onChange={(e) => onChangeH({ ...hParams, expression: e.target.value })}
                    placeholder="e.g. exp(-t) * u(t) or rect(t/2)"
                    className="flex-1 bg-[var(--raised)] border border-[var(--border)] rounded-md px-2.5 py-1 text-xs font-mono text-[var(--ink)] focus:outline-none focus:border-[var(--action)]"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-1">
                  <span className="text-[10px] font-mono text-[var(--muted)]">Quick:</span>
                  {QUICK_FORMULAS.map((q, qIdx) => (
                    <button
                      key={qIdx}
                      type="button"
                      onClick={() => onChangeH({ ...hParams, expression: q.expr })}
                      className="px-1.5 py-0.5 rounded bg-[var(--raised)] hover:bg-[var(--border)] text-[10px] font-mono text-[var(--ink)] transition-colors cursor-pointer"
                    >
                      {q.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* SVG Plot for h(tau) */}
          <div className="border border-[var(--border)] rounded-lg bg-white text-slate-900 overflow-hidden">
            <svg
              viewBox={`0 0 ${topPlotW} ${topPlotH}`}
              className="w-full h-auto block select-none"
            >
              {renderGridAxes(topPlotW, topPlotH, mapXTop, mapYTop, inputMaxMag, 'τ (s)')}

              {hParams.preset !== 'impulse' ? (
                <>
                  <path
                    d={buildAreaPath(conv.grid, conv.hVals, mapXTop, mapYTop, zeroYTop)}
                    fill="rgba(217, 119, 6, 0.12)"
                  />
                  <polyline
                    fill="none"
                    stroke="#D97706"
                    strokeWidth={2.4}
                    strokeLinejoin="round"
                    points={hPoly}
                  />
                </>
              ) : (
                hParams.shift >= CONT_MIN &&
                hParams.shift <= CONT_MAX &&
                renderDiracStem(
                  mapXTop(hParams.shift),
                  zeroYTop,
                  mapYTop(hParams.amplitude),
                  '#D97706',
                  false,
                  `(${hParams.amplitude.toFixed(2)})`
                )
              )}

              <g transform={`translate(${padL + 8}, ${padT + 10})`}>
                <line x1={0} y1={0} x2={14} y2={0} stroke="#D97706" strokeWidth={2.4} />
                <text x={18} y={3.5} fontSize="10" fill="#0F172A" className="font-mono">
                  h(τ)
                </text>
              </g>
            </svg>
          </div>

          {/* Applicable Sliders Only */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-4 gap-y-2.5 pt-1">
            <label className="block space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[var(--muted)]">
                  {hParams.preset === 'impulse' ? 'Weight (A)' : 'Amplitude (A)'}
                </span>
                <span className="font-mono tabular-nums font-semibold text-[var(--ink)]">
                  {hParams.amplitude.toFixed(2)}
                </span>
              </div>
              <input
                type="range"
                data-ai="response amplitude"
                min={-2.5}
                max={2.5}
                step={0.05}
                value={hParams.amplitude}
                onChange={(e) =>
                  onChangeH({ ...hParams, amplitude: parseFloat(e.target.value) })
                }
                className="studio-slider"
              />
            </label>

            <label className="block space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[var(--muted)]">Shift (t₀)</span>
                <span className="font-mono tabular-nums font-semibold text-[var(--ink)]">
                  {hParams.shift.toFixed(2)} s
                </span>
              </div>
              <input
                type="range"
                data-ai="response shift" data-unit="s"
                min={-4.0}
                max={4.0}
                step={0.05}
                value={hParams.shift}
                onChange={(e) =>
                  onChangeH({ ...hParams, shift: parseFloat(e.target.value) })
                }
                className="studio-slider"
              />
            </label>

            {hUsesWidth && (
              <label className="block space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[var(--muted)]">Width (W)</span>
                  <span className="font-mono tabular-nums font-semibold text-[var(--ink)]">
                    {hParams.width.toFixed(2)} s
                  </span>
                </div>
                <input
                  type="range"
                  data-ai="response width" data-unit="s"
                  min={0.4}
                  max={5.0}
                  step={0.1}
                  value={hParams.width}
                  onChange={(e) =>
                    onChangeH({ ...hParams, width: parseFloat(e.target.value) })
                  }
                  className="studio-slider"
                />
              </label>
            )}

            {hUsesDecay && (
              <label className="block space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[var(--muted)]">Decay (α)</span>
                  <span className="font-mono tabular-nums font-semibold text-[var(--ink)]">
                    {hParams.decayRate.toFixed(2)} s⁻¹
                  </span>
                </div>
                <input
                  type="range"
                  data-ai="decay rate"
                  min={0.2}
                  max={3.0}
                  step={0.05}
                  value={hParams.decayRate}
                  onChange={(e) =>
                    onChangeH({ ...hParams, decayRate: parseFloat(e.target.value) })
                  }
                  className="studio-slider"
                />
              </label>
            )}

            {hUsesFreq && (
              <label className="block space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[var(--muted)]">Freq (f)</span>
                  <span className="font-mono tabular-nums font-semibold text-[var(--ink)]">
                    {hParams.frequency.toFixed(2)} Hz
                  </span>
                </div>
                <input
                  type="range"
                  data-ai="response frequency" data-unit="Hz"
                  min={0.25}
                  max={3.0}
                  step={0.05}
                  value={hParams.frequency}
                  onChange={(e) =>
                    onChangeH({ ...hParams, frequency: parseFloat(e.target.value) })
                  }
                  className="studio-slider"
                />
              </label>
            )}
          </div>
        </section>
      </div>

      {/* Bottom Full-Width Focal Output Signal Plot y(t) = (x * h)(t) */}
      <section className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-4 space-y-4 shadow-[var(--shadow-sm)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] pb-3">
          <h2 className="text-sm font-semibold text-[var(--ink)]">
            Convolution Output{' '}
            <KatexMath math="y(t) = (x * h)(t) = \int_{-\infty}^{\infty} x(\tau)\,h(t - \tau)\,d\tau" />
          </h2>

          <div className="flex items-center gap-3 text-xs font-mono tabular-nums text-[var(--muted)]">
            <span>t = {tCurr.toFixed(2)} s</span>
            <span className="text-[var(--border)]">·</span>
            <span className="font-semibold text-[var(--action)]">
              {conv.outputIsImpulse
                ? `y(t) = ${conv.outputImpulseWeight.toFixed(2)} δ(t − ${conv.outputImpulseTime.toFixed(2)})`
                : `y(t) = ${conv.yAtTCurr.toFixed(3)}`}
            </span>
          </div>
        </div>

        {/* Piecewise Output Formula Card */}
        <div className="p-3.5 bg-[var(--raised)] rounded-xl border border-[var(--border)] space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-mono font-bold text-[var(--muted)] uppercase tracking-wider">
              Piecewise Analytical Convolution Output y(t):
            </span>
          </div>
          <div className="bg-[var(--panel)] p-3 rounded-lg border border-[var(--border)] overflow-x-auto text-sm font-mono text-[var(--ink)]">
            <KatexMath
              math={getAnalyticConvolutionFormula(xParams, hParams)}
              block
            />
          </div>
        </div>

        <div className="border border-[var(--border)] rounded-lg bg-white text-slate-900 overflow-hidden">
          <svg
            viewBox={`0 0 ${outPlotW} ${outPlotH}`}
            className="w-full h-auto block cursor-ew-resize touch-none select-none"
            aria-label="Convolution output y(t) plot; drag horizontally to scrub time t"
            onPointerDown={(e) => {
              isScrubbingYRef.current = true;
              e.currentTarget.setPointerCapture(e.pointerId);
              onScrubT(clientXToTime(e.currentTarget, e.clientX, outPlotW));
            }}
            onPointerMove={(e) => {
              if (!isScrubbingYRef.current) return;
              onScrubT(clientXToTime(e.currentTarget, e.clientX, outPlotW));
            }}
            onPointerUp={() => {
              isScrubbingYRef.current = false;
            }}
            onPointerCancel={() => {
              isScrubbingYRef.current = false;
            }}
          >
            {renderGridAxes(outPlotW, outPlotH, mapXOut, mapYOut, outputMaxMag, 't (s)')}

            {!conv.outputIsImpulse ? (
              <>
                <polyline
                  fill="none"
                  stroke="#94A3B8"
                  strokeWidth={1.75}
                  strokeDasharray="4 4"
                  points={yPoly}
                />
                {yActivePoly && (
                  <polyline
                    fill="none"
                    stroke="#0369A1"
                    strokeWidth={2.8}
                    strokeLinejoin="round"
                    points={yActivePoly}
                  />
                )}
              </>
            ) : (
              conv.outputImpulseTime >= CONT_MIN &&
              conv.outputImpulseTime <= CONT_MAX &&
              renderDiracStem(
                mapXOut(conv.outputImpulseTime),
                zeroYOut,
                mapYOut(conv.outputImpulseWeight),
                '#0369A1',
                false,
                `(${conv.outputImpulseWeight.toFixed(2)}) δ(t − ${conv.outputImpulseTime.toFixed(2)})`
              )
            )}

            <line
              x1={mapXOut(tCurr)}
              y1={padT}
              x2={mapXOut(tCurr)}
              y2={outPlotH - padB}
              stroke="#0F172A"
              strokeWidth={1.5}
              strokeDasharray="3 3"
            />
            <circle
              cx={mapXOut(tCurr)}
              cy={mapYOut(conv.yAtTCurr)}
              r={5.5}
              fill="#0369A1"
              stroke="#FFFFFF"
              strokeWidth={2}
            />
          </svg>
        </div>
      </section>
    </div>
  );
}
