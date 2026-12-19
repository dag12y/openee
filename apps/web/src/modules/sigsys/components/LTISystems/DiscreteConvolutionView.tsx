/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useRef, useCallback } from 'react';
import { RotateCcw } from 'lucide-react';
import KatexMath from '../common/KatexMath';
import { DiscretePreset, DiscreteSignalParams } from './types';
import {
  DEFAULT_H_DISC,
  DEFAULT_X_DISC,
  DISC_MAX,
  DISC_MIN,
  computeDiscreteConvolution,
} from './mathLTI';

interface DiscreteConvolutionViewProps {
  xParams: DiscreteSignalParams;
  hParams: DiscreteSignalParams;
  onChangeX: (next: DiscreteSignalParams) => void;
  onChangeH: (next: DiscreteSignalParams) => void;
  nCurr: number;
  onScrubN: (nextN: number) => void;
}

const X_DISC_PRESETS: { id: DiscretePreset; label: string }[] = [
  { id: 'rect', label: 'Rect' },
  { id: 'double', label: 'Double' },
  { id: 'triangle', label: 'Triangle' },
  { id: 'sine', label: 'Sine' },
  { id: 'bipolar', label: 'Bipolar' },
  { id: 'impulse', label: 'Impulse δ[n]' },
];

const H_DISC_PRESETS: { id: DiscretePreset; label: string }[] = [
  { id: 'exp-decay', label: 'Exp Decay' },
  { id: 'rect', label: 'Rect' },
  { id: 'double', label: 'Double' },
  { id: 'triangle', label: 'Triangle' },
  { id: 'sine', label: 'Sine' },
  { id: 'bipolar', label: 'Bipolar' },
  { id: 'impulse', label: 'Impulse δ[n]' },
];

export default function DiscreteConvolutionView({
  xParams,
  hParams,
  onChangeX,
  onChangeH,
  nCurr,
  onScrubN,
}: DiscreteConvolutionViewProps) {
  const conv = useMemo(
    () => computeDiscreteConvolution(xParams, hParams, nCurr),
    [xParams, hParams, nCurr]
  );

  const topPlotW = 560;
  const topPlotH = 195;
  const outPlotW = 1140;
  const outPlotH = 210;
  const padL = 42;
  const padR = 18;
  const padT = 16;
  const padB = 26;

  const isScrubbingXRef = useRef(false);
  const isScrubbingYRef = useRef(false);

  const clientXToSample = useCallback(
    (svgEl: SVGSVGElement | null, clientX: number, vbWidth: number) => {
      if (!svgEl) return nCurr;
      const rect = svgEl.getBoundingClientRect();
      if (rect.width <= 0) return nCurr;
      const svgX = ((clientX - rect.left) / rect.width) * vbWidth;
      const plotSpan = vbWidth - padL - padR;
      const ratio = Math.max(0, Math.min(1, (svgX - padL) / plotSpan));
      const rawIdx = Math.round(DISC_MIN + ratio * (DISC_MAX - DISC_MIN));
      return Math.max(DISC_MIN, Math.min(DISC_MAX, rawIdx));
    },
    [nCurr]
  );

  const inputMaxMag = useMemo(() => {
    let m = 2;
    for (let i = 0; i < conv.indices.length; i++) {
      m = Math.max(
        m,
        Math.abs(conv.xSeq[i]!),
        Math.abs(conv.hSeq[i]!),
        Math.abs(conv.hShiftedSeq[i]!),
        Math.abs(conv.productSeq[i]!)
      );
    }
    return Math.ceil(m * 1.15);
  }, [conv]);

  const outputMaxMag = useMemo(() => {
    let m = 2;
    for (let i = 0; i < conv.ySeq.length; i++) {
      m = Math.max(m, Math.abs(conv.ySeq[i]!));
    }
    return Math.ceil(m * 1.15);
  }, [conv]);

  const mapXTop = (idx: number) =>
    padL + ((idx - DISC_MIN) / (DISC_MAX - DISC_MIN)) * (topPlotW - padL - padR);
  const mapYTop = (val: number) => {
    const mid = padT + (topPlotH - padT - padB) / 2;
    const halfH = (topPlotH - padT - padB) / 2;
    return mid - (val / inputMaxMag) * halfH;
  };
  const zeroYTop = mapYTop(0);

  const mapXOut = (idx: number) =>
    padL + ((idx - DISC_MIN) / (DISC_MAX - DISC_MIN)) * (outPlotW - padL - padR);
  const mapYOut = (val: number) => {
    const mid = padT + (outPlotH - padT - padB) / 2;
    const halfH = (outPlotH - padT - padB) / 2;
    return mid - (val / outputMaxMag) * halfH;
  };
  const zeroYOut = mapYOut(0);

  const indexTicks = [-12, -8, -4, 0, 4, 8, 12];

  const renderDiscreteAxes = (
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
        {indexTicks.map((tk) => {
          const px = mx(tk);
          return (
            <g key={`dk-${tk}`}>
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
            <g key={`dy-${idx}`}>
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
                {yv === 0 ? '0' : Number.isInteger(yv) ? yv.toString() : yv.toFixed(1)}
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

  const xUsesLength = xParams.preset !== 'impulse';
  const xUsesOmega = xParams.preset === 'sine';
  const hUsesLength = hParams.preset !== 'impulse';
  const hUsesDecay = hParams.preset === 'exp-decay';
  const hUsesOmega = hParams.preset === 'sine';

  return (
    <div className="space-y-4">
      {/* Top Row: Discrete Input x[k] & Discrete Impulse Response h[k] */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
        {/* 1) Discrete Input Signal x[k] */}
        <section className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-4 flex flex-col justify-between space-y-3 shadow-[var(--shadow-sm)]">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-baseline gap-2 min-w-0">
                <h2 className="text-sm font-semibold text-[var(--ink)] whitespace-nowrap">
                  Input <KatexMath math="x[k]" />
                </h2>
                <span className="text-[var(--border)]">·</span>
                <span className="text-xs text-[var(--muted)] truncate">
                  with <KatexMath math="h[n-k]" /> &amp; product
                </span>
              </div>
              <button
                type="button"
                onClick={() => onChangeX(DEFAULT_X_DISC)}
                title="Reset input sequence"
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--raised)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            </div>

            <div className="flex items-center gap-1 p-1 bg-[var(--raised)] border border-[var(--border)] rounded-lg overflow-x-auto">
              {X_DISC_PRESETS.map((p) => {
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
          </div>

          <div className="border border-[var(--border)] rounded-lg bg-white text-slate-900 overflow-hidden">
            <svg
              viewBox={`0 0 ${topPlotW} ${topPlotH}`}
              className="w-full h-auto block cursor-ew-resize touch-none select-none"
              aria-label="Discrete input and shifted impulse response plot; drag horizontally to scrub sample n"
              onPointerDown={(e) => {
                isScrubbingXRef.current = true;
                e.currentTarget.setPointerCapture(e.pointerId);
                onScrubN(clientXToSample(e.currentTarget, e.clientX, topPlotW));
              }}
              onPointerMove={(e) => {
                if (!isScrubbingXRef.current) return;
                onScrubN(clientXToSample(e.currentTarget, e.clientX, topPlotW));
              }}
              onPointerUp={() => {
                isScrubbingXRef.current = false;
              }}
              onPointerCancel={() => {
                isScrubbingXRef.current = false;
              }}
            >
              {renderDiscreteAxes(topPlotW, topPlotH, mapXTop, mapYTop, inputMaxMag, 'k')}

              {conv.indices.map((k, i) => {
                const prod = conv.productSeq[i]!;
                if (Math.abs(prod) < 1e-6) return null;
                const cx = mapXTop(k);
                const py = mapYTop(prod);
                const barTop = Math.min(zeroYTop, py);
                const barH = Math.max(1.5, Math.abs(py - zeroYTop));
                return (
                  <rect
                    key={`pbar-${k}`}
                    x={cx - 6}
                    y={barTop}
                    width={12}
                    height={barH}
                    rx={2}
                    fill="rgba(3, 105, 161, 0.22)"
                    stroke="#0369A1"
                    strokeWidth={1}
                  />
                );
              })}

              {conv.indices.map((k, i) => {
                const val = conv.xSeq[i]!;
                const cx = mapXTop(k);
                const cy = mapYTop(val);
                const nonZero = Math.abs(val) > 1e-6;
                return (
                  <g key={`xk-${k}`}>
                    {nonZero && (
                      <line
                        x1={cx}
                        y1={zeroYTop}
                        x2={cx}
                        y2={cy}
                        stroke="#0284C7"
                        strokeWidth={2.2}
                      />
                    )}
                    <circle
                      cx={cx}
                      cy={cy}
                      r={nonZero ? 3.8 : 2}
                      fill={nonZero ? '#0284C7' : '#CBD5E1'}
                    />
                  </g>
                );
              })}

              {conv.indices.map((k, i) => {
                const val = conv.hShiftedSeq[i]!;
                if (Math.abs(val) < 1e-6) return null;
                const cx = mapXTop(k) + 2;
                const cy = mapYTop(val);
                return (
                  <g key={`hshift-${k}`}>
                    <line
                      x1={cx}
                      y1={zeroYTop}
                      x2={cx}
                      y2={cy}
                      stroke="#D97706"
                      strokeWidth={1.9}
                      strokeDasharray="3.5 2.5"
                    />
                    <circle
                      cx={cx}
                      cy={cy}
                      r={3.6}
                      fill="#FFFFFF"
                      stroke="#D97706"
                      strokeWidth={2}
                    />
                  </g>
                );
              })}

              <g transform={`translate(${padL + 8}, ${padT + 10})`}>
                <circle cx={4} cy={0} r={3.5} fill="#0284C7" />
                <text x={12} y={3.5} fontSize="10" fill="#0F172A" className="font-mono">
                  x[k]
                </text>
                <circle
                  cx={52}
                  cy={0}
                  r={3.5}
                  fill="#FFFFFF"
                  stroke="#D97706"
                  strokeWidth={2}
                />
                <text x={60} y={3.5} fontSize="10" fill="#0F172A" className="font-mono">
                  h[n−k]
                </text>
                <rect
                  x={110}
                  y={-5}
                  width={10}
                  height={10}
                  fill="rgba(3, 105, 161, 0.24)"
                  stroke="#0369A1"
                />
                <text x={124} y={3.5} fontSize="10" fill="#0F172A" className="font-mono">
                  product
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
                  {xParams.amplitude}
                </span>
              </div>
              <input
                type="range"
                data-ai="input amplitude"
                min={-4}
                max={4}
                step={1}
                value={xParams.amplitude}
                onChange={(e) =>
                  onChangeX({ ...xParams, amplitude: parseInt(e.target.value, 10) })
                }
                className="studio-slider"
              />
            </label>

            <label className="block space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[var(--muted)]">Shift (n₀)</span>
                <span className="font-mono tabular-nums font-semibold text-[var(--ink)]">
                  {xParams.shift}
                </span>
              </div>
              <input
                type="range"
                data-ai="input shift"
                min={-8}
                max={8}
                step={1}
                value={xParams.shift}
                onChange={(e) =>
                  onChangeX({ ...xParams, shift: parseInt(e.target.value, 10) })
                }
                className="studio-slider"
              />
            </label>

            {xUsesLength && (
              <label className="block space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[var(--muted)]">Length (L)</span>
                  <span className="font-mono tabular-nums font-semibold text-[var(--ink)]">
                    {xParams.length}
                  </span>
                </div>
                <input
                  type="range"
                  data-ai="input length"
                  min={2}
                  max={11}
                  step={1}
                  value={xParams.length}
                  onChange={(e) =>
                    onChangeX({ ...xParams, length: parseInt(e.target.value, 10) })
                  }
                  className="studio-slider"
                />
              </label>
            )}

            {xUsesOmega && (
              <label className="block space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[var(--muted)]">Freq (Ω₀)</span>
                  <span className="font-mono tabular-nums font-semibold text-[var(--ink)]">
                    {xParams.omega.toFixed(1)} rad
                  </span>
                </div>
                <input
                  type="range"
                  data-ai="input frequency"
                  min={0.2}
                  max={2.4}
                  step={0.1}
                  value={xParams.omega}
                  onChange={(e) =>
                    onChangeX({ ...xParams, omega: parseFloat(e.target.value) })
                  }
                  className="studio-slider"
                />
              </label>
            )}
          </div>
        </section>

        {/* 2) Discrete Impulse Response h[k] */}
        <section className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-4 flex flex-col justify-between space-y-3 shadow-[var(--shadow-sm)]">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-baseline gap-2 min-w-0">
                <h2 className="text-sm font-semibold text-[var(--ink)] whitespace-nowrap">
                  Impulse Response <KatexMath math="h[k]" />
                </h2>
                <span className="text-[var(--border)]">·</span>
                <span className="text-xs text-[var(--muted)] truncate">
                  FIR Kernel
                </span>
              </div>
              <button
                type="button"
                onClick={() => onChangeH(DEFAULT_H_DISC)}
                title="Reset impulse response"
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium text-[var(--muted)] hover:text-[var(--ink)] hover:bg-[var(--raised)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            </div>

            <div className="flex items-center gap-1 p-1 bg-[var(--raised)] border border-[var(--border)] rounded-lg overflow-x-auto">
              {H_DISC_PRESETS.map((p) => {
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
          </div>

          <div className="border border-[var(--border)] rounded-lg bg-white text-slate-900 overflow-hidden">
            <svg
              viewBox={`0 0 ${topPlotW} ${topPlotH}`}
              className="w-full h-auto block select-none"
            >
              {renderDiscreteAxes(topPlotW, topPlotH, mapXTop, mapYTop, inputMaxMag, 'k')}

              {conv.indices.map((k, i) => {
                const val = conv.hSeq[i]!;
                const cx = mapXTop(k);
                const cy = mapYTop(val);
                const nonZero = Math.abs(val) > 1e-6;
                return (
                  <g key={`hk-${k}`}>
                    {nonZero && (
                      <line
                        x1={cx}
                        y1={zeroYTop}
                        x2={cx}
                        y2={cy}
                        stroke="#D97706"
                        strokeWidth={2.2}
                      />
                    )}
                    <circle
                      cx={cx}
                      cy={cy}
                      r={nonZero ? 3.8 : 2}
                      fill={nonZero ? '#D97706' : '#CBD5E1'}
                    />
                  </g>
                );
              })}

              <g transform={`translate(${padL + 8}, ${padT + 10})`}>
                <circle cx={4} cy={0} r={3.5} fill="#D97706" />
                <text x={12} y={3.5} fontSize="10" fill="#0F172A" className="font-mono">
                  h[k]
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
                  {hParams.amplitude}
                </span>
              </div>
              <input
                type="range"
                data-ai="response amplitude"
                min={-4}
                max={4}
                step={1}
                value={hParams.amplitude}
                onChange={(e) =>
                  onChangeH({ ...hParams, amplitude: parseInt(e.target.value, 10) })
                }
                className="studio-slider"
              />
            </label>

            <label className="block space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[var(--muted)]">Shift (n₀)</span>
                <span className="font-mono tabular-nums font-semibold text-[var(--ink)]">
                  {hParams.shift}
                </span>
              </div>
              <input
                type="range"
                data-ai="response shift"
                min={-8}
                max={8}
                step={1}
                value={hParams.shift}
                onChange={(e) =>
                  onChangeH({ ...hParams, shift: parseInt(e.target.value, 10) })
                }
                className="studio-slider"
              />
            </label>

            {hUsesLength && (
              <label className="block space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[var(--muted)]">Length (L)</span>
                  <span className="font-mono tabular-nums font-semibold text-[var(--ink)]">
                    {hParams.length}
                  </span>
                </div>
                <input
                  type="range"
                  data-ai="response length"
                  min={2}
                  max={11}
                  step={1}
                  value={hParams.length}
                  onChange={(e) =>
                    onChangeH({ ...hParams, length: parseInt(e.target.value, 10) })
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
                    {hParams.decayRate.toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  data-ai="decay rate"
                  min={0.1}
                  max={1.5}
                  step={0.05}
                  value={hParams.decayRate}
                  onChange={(e) =>
                    onChangeH({ ...hParams, decayRate: parseFloat(e.target.value) })
                  }
                  className="studio-slider"
                />
              </label>
            )}

            {hUsesOmega && (
              <label className="block space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[var(--muted)]">Freq (Ω₀)</span>
                  <span className="font-mono tabular-nums font-semibold text-[var(--ink)]">
                    {hParams.omega.toFixed(1)} rad
                  </span>
                </div>
                <input
                  type="range"
                  data-ai="response frequency"
                  min={0.2}
                  max={2.4}
                  step={0.1}
                  value={hParams.omega}
                  onChange={(e) =>
                    onChangeH({ ...hParams, omega: parseFloat(e.target.value) })
                  }
                  className="studio-slider"
                />
              </label>
            )}
          </div>
        </section>
      </div>

      {/* Bottom Full-Width Discrete Output Signal y[n] = (x * h)[n] */}
      <section className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-4 space-y-3 shadow-[var(--shadow-sm)]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-[var(--ink)]">
            Convolution Output{' '}
            <KatexMath math="y[n] = (x * h)[n] = \sum_{k=-\infty}^{\infty} x[k]\,h[n - k]" />
          </h2>

          <div className="flex items-center gap-3 text-xs font-mono tabular-nums text-[var(--muted)]">
            <span>n = {nCurr}</span>
            <span className="text-[var(--border)]">·</span>
            <span className="font-semibold text-[var(--action)]">
              y[{nCurr}] = {conv.yAtNCurr.toFixed(2)}
            </span>
          </div>
        </div>

        <div className="border border-[var(--border)] rounded-lg bg-white text-slate-900 overflow-hidden">
          <svg
            viewBox={`0 0 ${outPlotW} ${outPlotH}`}
            className="w-full h-auto block cursor-ew-resize touch-none select-none"
            aria-label="Discrete convolution output y[n] plot; drag horizontally to scrub sample n"
            onPointerDown={(e) => {
              isScrubbingYRef.current = true;
              e.currentTarget.setPointerCapture(e.pointerId);
              onScrubN(clientXToSample(e.currentTarget, e.clientX, outPlotW));
            }}
            onPointerMove={(e) => {
              if (!isScrubbingYRef.current) return;
              onScrubN(clientXToSample(e.currentTarget, e.clientX, outPlotW));
            }}
            onPointerUp={() => {
              isScrubbingYRef.current = false;
            }}
            onPointerCancel={() => {
              isScrubbingYRef.current = false;
            }}
          >
            {renderDiscreteAxes(outPlotW, outPlotH, mapXOut, mapYOut, outputMaxMag, 'n')}

            <line
              x1={mapXOut(nCurr)}
              y1={padT}
              x2={mapXOut(nCurr)}
              y2={outPlotH - padB}
              stroke="#0F172A"
              strokeWidth={1.4}
              strokeDasharray="3 3"
            />

            {conv.indices.map((n, i) => {
              const val = conv.ySeq[i]!;
              const cx = mapXOut(n);
              const cy = mapYOut(val);
              const isCurrent = n === nCurr;
              const isSwept = n <= nCurr;
              const nonZero = Math.abs(val) > 1e-6;

              const stemColor = isCurrent
                ? '#0369A1'
                : isSwept
                ? '#0284C7'
                : '#94A3B8';

              return (
                <g key={`yn-${n}`}>
                  {(nonZero || isCurrent) && (
                    <line
                      x1={cx}
                      y1={zeroYOut}
                      x2={cx}
                      y2={cy}
                      stroke={stemColor}
                      strokeWidth={isCurrent ? 3 : 2.1}
                    />
                  )}
                  <circle
                    cx={cx}
                    cy={cy}
                    r={isCurrent ? 5.8 : nonZero ? 3.8 : 2}
                    fill={
                      isCurrent
                        ? '#0369A1'
                        : nonZero
                        ? stemColor
                        : '#CBD5E1'
                    }
                    stroke={isCurrent ? '#FFFFFF' : undefined}
                    strokeWidth={isCurrent ? 2 : undefined}
                  />
                </g>
              );
            })}
          </svg>
        </div>
      </section>
    </div>
  );
}
