/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useRef, useCallback } from 'react';
import {
  CheckCircle2,
  AlertCircle,
  HelpCircle,
  Sparkles,
  ChevronDown,
  ChevronUp,
  Calculator,
  Sliders,
  MoveHorizontal,
  Maximize2,
  RotateCcw,
} from 'lucide-react';
import KatexMath from './KatexMath';
import { expressionToLatex, CompiledFunction, compileMathExpression } from './mathParser';

export interface PresetItem {
  label: string;
  expression: string;
  description: string;
  defaultTStart?: number;
  defaultTEnd?: number;
}

export type PeriodicityMode = 'periodic' | 'even' | 'odd' | 'aperiodic';

interface FunctionStudioProps {
  value: string;
  onChange: (val: string) => void;
  tStart: number;
  tEnd: number;
  onRegionChange: (tStart: number, tEnd: number) => void;
  periodicityMode?: PeriodicityMode;
  onPeriodicityModeChange?: (mode: PeriodicityMode) => void;
  variableName?: string; // 't' or 'n'
  placeholder?: string;
  label?: string;
  presets?: PresetItem[];
  allowKeypad?: boolean;
}

const STUDIO_PADDING = { top: 25, right: 25, bottom: 35, left: 35 } as const;

export default function FunctionStudio({
  value,
  onChange,
  tStart,
  tEnd,
  onRegionChange,
  periodicityMode = 'periodic',
  onPeriodicityModeChange,
  variableName = 't',
  placeholder = 'sin(pi * t)',
  label = 'Function Definition & Periodic Region',
  presets = [],
  allowKeypad = true,
}: FunctionStudioProps) {
  const [showKeypad, setShowKeypad] = useState<boolean>(false);
  const [showGuide, setShowGuide] = useState<boolean>(false);

  // Compile user expression for visual canvas
  const compiled = useMemo(() => {
    return compileMathExpression(value);
  }, [value]);

  const period = Math.max(0.1, tEnd - tStart);
  const omega0 = (2 * Math.PI) / period;

  // Insert token via keypad
  const insertToken = (token: string) => {
    onChange(value + token);
  };

  // Dragging State for Region Nodes
  const [draggingNode, setDraggingNode] = useState<'start' | 'end' | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  // Canvas bounds: show from (tStart - 1.2 * period) to (tEnd + 1.2 * period)
  const viewSpan = period * 3.4;
  const viewCenter = (tStart + tEnd) / 2;
  const viewMinX = viewCenter - viewSpan / 2;
  const viewMaxX = viewCenter + viewSpan / 2;

  const svgWidth = 480;
  const svgHeight = 220;
  const padding = STUDIO_PADDING;

  const mapX = useCallback(
    (x: number) => {
      return STUDIO_PADDING.left + ((x - viewMinX) / (viewMaxX - viewMinX)) * (svgWidth - STUDIO_PADDING.left - STUDIO_PADDING.right);
    },
    [viewMinX, viewMaxX, svgWidth]
  );

  const invMapX = useCallback(
    (px: number) => {
      const ratio = (px - STUDIO_PADDING.left) / (svgWidth - STUDIO_PADDING.left - STUDIO_PADDING.right);
      return viewMinX + ratio * (viewMaxX - viewMinX);
    },
    [viewMinX, viewMaxX, svgWidth]
  );

  // Sample points across view window for graphing
  const { points, minY, maxY } = useMemo(() => {
    const N = 260;
    const pts: { t: number; y: number; inRegion: boolean }[] = [];
    let minVal = -1.2;
    let maxVal = 1.2;

    const dt = (viewMaxX - viewMinX) / (N - 1);
    for (let i = 0; i < N; i++) {
      const t = viewMinX + i * dt;
      let evalT = t;

      // Apply periodicity mode
      if (periodicityMode === 'periodic') {
        const rel = ((t - tStart) % period + period) % period;
        evalT = tStart + rel;
      } else if (periodicityMode === 'even') {
        const rel = Math.abs(t - viewCenter);
        evalT = tStart + (rel % period);
      } else if (periodicityMode === 'odd') {
        evalT = t;
      } else if (periodicityMode === 'aperiodic') {
        if (t < tStart || t > tEnd) {
          evalT = NaN;
        }
      }

      const y = Number.isNaN(evalT) ? 0 : compiled.evalAt({ t: evalT, n: 0 });
      const inRegion = t >= tStart && t <= tEnd;

      pts.push({ t, y: Number.isFinite(y) ? y : 0, inRegion });
      if (y < minVal) minVal = y;
      if (y > maxVal) maxVal = y;
    }

    const margin = Math.max(0.3, (maxVal - minVal) * 0.18);
    return {
      points: pts,
      minY: minVal - margin,
      maxY: maxVal + margin,
    };
  }, [compiled, viewMinX, viewMaxX, tStart, tEnd, period, periodicityMode, viewCenter]);

  const mapY = useCallback(
    (y: number) => {
      if (maxY === minY) return svgHeight / 2;
      return svgHeight - STUDIO_PADDING.bottom - ((y - minY) / (maxY - minY)) * (svgHeight - STUDIO_PADDING.top - STUDIO_PADDING.bottom);
    },
    [minY, maxY, svgHeight]
  );

  const zeroY = mapY(0);

  // Build SVG Paths for fundamental region vs periodic continuation
  const { fundamentalPath, periodicExtensionPath } = useMemo(() => {
    let fund = '';
    let ext = '';
    let fundStarted = false;
    let extStarted = false;

    for (let i = 0; i < points.length; i++) {
      const pt = points[i]!;
      const sx = mapX(pt.t);
      const sy = mapY(pt.y);

      if (pt.inRegion) {
        if (!fundStarted) {
          fund += `M ${sx.toFixed(1)} ${sy.toFixed(1)}`;
          fundStarted = true;
        } else {
          fund += ` L ${sx.toFixed(1)} ${sy.toFixed(1)}`;
        }
      } else {
        if (!extStarted) {
          ext += `M ${sx.toFixed(1)} ${sy.toFixed(1)}`;
          extStarted = true;
        } else {
          ext += ` L ${sx.toFixed(1)} ${sy.toFixed(1)}`;
        }
      }
    }

    return { fundamentalPath: fund, periodicExtensionPath: ext };
  }, [points, mapX, mapY]);

  // Handle Dragging Node Movement
  const handlePointerDown = (node: 'start' | 'end') => (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDraggingNode(node);
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!draggingNode || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const mouseSvgX = ((e.clientX - rect.left) / rect.width) * svgWidth;
    let newT = invMapX(mouseSvgX);

    // Snap to 0.1 resolution
    newT = Math.round(newT * 10) / 10;

    if (draggingNode === 'start') {
      const clampedStart = Math.min(tEnd - 0.2, Math.max(-10, newT));
      onRegionChange(clampedStart, tEnd);
    } else if (draggingNode === 'end') {
      const clampedEnd = Math.max(tStart + 0.2, Math.min(10, newT));
      onRegionChange(tStart, clampedEnd);
    }
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (draggingNode) {
      setDraggingNode(null);
    }
  };

  const previewLatex = useMemo(() => {
    if (!value.trim()) return `x(${variableName}) = 0`;
    return `x(${variableName}) = ${expressionToLatex(value, variableName)}`;
  }, [value, variableName]);

  const startX = mapX(tStart);
  const endX = mapX(tEnd);

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4 font-sans select-none">
      {/* Header and Status */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-[#C6FF33] text-black font-extrabold flex items-center justify-center text-xs shadow-2xs border border-black/10">
            <MoveHorizontal className="w-4 h-4" />
          </div>
          <div>
            <h3 className="font-bold text-sm text-[#0F172A] flex items-center gap-2">
              <span>{label}</span>
              <span className="font-mono text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                Period T₀ = {period.toFixed(2)}s · ω₀ = {omega0.toFixed(2)} rad/s
              </span>
            </h3>
            <p className="text-xs text-slate-500">
              Type your function on the left; touch and drag the region nodes on the right to set the fundamental period.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs">
          {allowKeypad && (
            <button
              type="button"
              onClick={() => setShowKeypad(!showKeypad)}
              className="px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 font-semibold text-slate-700 flex items-center gap-1 transition-all"
            >
              <Calculator className="w-3.5 h-3.5" />
              <span>{showKeypad ? 'Hide Keypad' : 'Quick Keypad'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowGuide(!showGuide)}
            className="px-2.5 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 font-semibold text-slate-700 flex items-center gap-1 transition-all"
          >
            <HelpCircle className="w-3.5 h-3.5" />
            <span>Guide</span>
            {showGuide ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          </button>
        </div>
      </div>

      {/* 2-COLUMN RESPONSIVE LAYOUT: INPUT AREA (LEFT) + INTERACTIVE REGION VISUALIZER (RIGHT) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* LEFT COLUMN (Input Area & Region Controls - 6 cols) */}
        <div className="lg:col-span-6 space-y-3.5">
          {/* Main Expression Input Box */}
          <div className="relative">
            <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none font-mono text-xs font-bold text-slate-400">
              x({variableName}) =
            </div>
            <input
              type="text"
              value={value}
              onChange={(e) => onChange(e.target.value)}
              placeholder={placeholder}
              spellCheck={false}
              autoComplete="off"
              className={`w-full pl-20 pr-10 py-3 bg-slate-50 border-2 rounded-xl font-mono text-xs sm:text-sm text-[#0F172A] focus:outline-none transition-all ${
                compiled.valid
                  ? 'border-slate-300 focus:border-[#0F172A] focus:bg-white'
                  : 'border-rose-400 bg-rose-50/20 text-rose-900 focus:border-rose-500'
              }`}
            />
            <div className="absolute inset-y-0 right-0 pr-3 flex items-center">
              {compiled.valid ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-600" />
              ) : (
                <AlertCircle className="w-5 h-5 text-rose-500" />
              )}
            </div>
          </div>

          {/* Rendered Math Formula Preview */}
          <div className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs">
            <div className="flex items-center gap-2 overflow-x-auto scrollbar-none py-0.5">
              <span className="text-[10px] font-mono font-bold text-slate-400 uppercase tracking-wider shrink-0">
                Formula:
              </span>
              <div className="text-sm font-serif">
                <KatexMath math={previewLatex} />
              </div>
            </div>

            {value.trim() && (
              <button
                type="button"
                onClick={() => onChange('')}
                className="text-[11px] font-mono text-slate-400 hover:text-rose-600 px-2 py-0.5 rounded transition-colors shrink-0"
              >
                Clear
              </button>
            )}
          </div>

          {/* Error Message */}
          {!compiled.valid && compiled.error && (
            <div className="flex items-start gap-2 px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
              <div>{compiled.error}</div>
            </div>
          )}

          {/* Quick Keypad */}
          {allowKeypad && showKeypad && (
            <div className="p-3 bg-slate-100/90 border border-slate-200 rounded-xl space-y-2 text-xs">
              <div className="flex flex-wrap gap-1.5 font-mono">
                {[variableName, 'pi', 'e', '(', ')', '+', '-', '*', '/', '^2', '^'].map((tok) => (
                  <button
                    key={tok}
                    type="button"
                    onClick={() => insertToken(tok)}
                    className="px-2.5 py-1 rounded bg-white border border-slate-200 hover:bg-slate-50 font-bold text-slate-800 shadow-2xs"
                  >
                    {tok === 'pi' ? 'π' : tok}
                  </button>
                ))}
                {['sin(t)', 'cos(t)', 'exp(-t)', 'u(t)', 'rect(t)', 'tri(t)', 'sinc(t)', 'sqrt(t)'].map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => insertToken(f)}
                    className="px-2 py-1 rounded bg-white border border-slate-200 hover:bg-[#C6FF33] font-semibold text-slate-700 shadow-2xs text-[11px]"
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Interactive Fundamental Region Numeric Steppers */}
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-slate-700">Fundamental Periodic Region [T_start, T_end]:</span>
              <span className="font-mono text-slate-500 font-bold">
                T₀ = {period.toFixed(2)}s (f₀ = {(1 / period).toFixed(2)} Hz)
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs font-mono">
              <div className="space-y-1">
                <span className="text-slate-500 text-[11px] block">Start (t_start):</span>
                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    step="0.1"
                    value={tStart}
                    onChange={(e) => onRegionChange(parseFloat(e.target.value) || 0, tEnd)}
                    className="w-full px-2 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-bold text-black"
                  />
                  <span className="text-slate-400 text-xs">s</span>
                </div>
              </div>

              <div className="space-y-1">
                <span className="text-slate-500 text-[11px] block">End (t_end):</span>
                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    step="0.1"
                    value={tEnd}
                    onChange={(e) => onRegionChange(tStart, parseFloat(e.target.value) || 1)}
                    className="w-full px-2 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-bold text-black"
                  />
                  <span className="text-slate-400 text-xs">s</span>
                </div>
              </div>
            </div>

            {/* Periodicity Mode Selection */}
            {onPeriodicityModeChange && (
              <div className="pt-1.5 border-t border-slate-200 space-y-1">
                <span className="text-[10px] font-mono uppercase text-slate-500 font-bold block">
                  Periodic Continuation Strategy:
                </span>
                <div className="grid grid-cols-3 gap-1 text-[11px] font-mono">
                  {[
                    { id: 'periodic', label: 'Periodic Tile' },
                    { id: 'even', label: 'Even Extension' },
                    { id: 'aperiodic', label: 'Aperiodic Cut' },
                  ].map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => onPeriodicityModeChange(m.id as PeriodicityMode)}
                      className={`py-1 rounded-lg border transition-all ${
                        periodicityMode === m.id
                          ? 'bg-[#0F172A] text-white font-bold border-black'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Presets List */}
          {presets.length > 0 && (
            <div className="space-y-1 pt-1">
              <span className="text-[10px] font-mono uppercase font-bold text-slate-400 flex items-center gap-1">
                <Sparkles className="w-3 h-3 text-black" />
                Quick Canonical Presets:
              </span>
              <div className="flex flex-wrap gap-1.5">
                {presets.map((p, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      onChange(p.expression);
                      if (p.defaultTStart !== undefined && p.defaultTEnd !== undefined) {
                        onRegionChange(p.defaultTStart, p.defaultTEnd);
                      }
                    }}
                    className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-all ${
                      value === p.expression
                        ? 'bg-[#C6FF33] text-black font-bold border-black/20 shadow-2xs'
                        : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* RIGHT COLUMN: INTERACTIVE VISUALIZER & DRAGGABLE REGION BUILDER (6 cols) */}
        <div className="lg:col-span-6 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-slate-800 flex items-center gap-1.5">
              <span>Touch Nodes & Interactive Periodic Region Canvas</span>
            </span>
            <span className="text-[10px] font-mono text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200 font-bold">
              Drag Red Handles to Resize Region
            </span>
          </div>

          {/* SVG Canvas Area with Draggable Handles */}
          <div className="relative bg-[#FAFBFC] border-2 border-slate-300 rounded-xl overflow-hidden shadow-2xs">
            <svg
              ref={svgRef}
              viewBox={`0 0 ${svgWidth} ${svgHeight}`}
              className="w-full h-auto select-none"
              style={{ maxHeight: '250px' }}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerLeave={handlePointerUp}
            >
              {/* Background Cartesian Grid */}
              {[-1, 1].map((lvl) => {
                const y = mapY(lvl);
                return (
                  <g key={`ygrid-${lvl}`}>
                    <line
                      x1={padding.left}
                      y1={y}
                      x2={svgWidth - padding.right}
                      y2={y}
                      stroke="#E2E8F0"
                      strokeWidth="1"
                      strokeDasharray="2 3"
                    />
                    <text x={padding.left - 5} y={y + 3} textAnchor="end" className="text-[9px] fill-slate-400 font-mono">
                      {lvl > 0 ? `+${lvl}` : lvl}
                    </text>
                  </g>
                );
              })}

              {/* Bold Zero Horizontal Axis */}
              <line
                x1={padding.left}
                y1={zeroY}
                x2={svgWidth - padding.right}
                y2={zeroY}
                stroke="#334155"
                strokeWidth="1.6"
              />

              {/* SHADED FUNDAMENTAL PERIOD REGION [tStart, tEnd] */}
              {startX < endX && (
                <rect
                  x={startX}
                  y={padding.top}
                  width={endX - startX}
                  height={svgHeight - padding.top - padding.bottom}
                  fill="#10B981"
                  fillOpacity="0.12"
                  stroke="#10B981"
                  strokeWidth="1.2"
                  strokeDasharray="4 2"
                />
              )}

              {/* Outside Periodic Continuation Curve (Dashed) */}
              {periodicExtensionPath && (
                <path
                  d={periodicExtensionPath}
                  fill="none"
                  stroke="#94A3B8"
                  strokeWidth="1.8"
                  strokeDasharray="4 3"
                  strokeLinecap="round"
                />
              )}

              {/* Fundamental Interval Signal Curve (Solid Vibrant Blue) */}
              {fundamentalPath && (
                <path
                  d={fundamentalPath}
                  fill="none"
                  stroke="#2563EB"
                  strokeWidth="2.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}

              {/* LEFT DRAGGABLE REGION BOUNDARY NODE (t_start) */}
              <g className="cursor-ew-resize">
                <line
                  x1={startX}
                  y1={padding.top}
                  x2={startX}
                  y2={svgHeight - padding.bottom}
                  stroke="#DC2626"
                  strokeWidth="2"
                />
                {/* Top Grip Handle */}
                <circle
                  cx={startX}
                  cy={padding.top + 6}
                  r="7"
                  fill="#DC2626"
                  stroke="#FFFFFF"
                  strokeWidth="2"
                  className="hover:scale-125 transition-transform drop-shadow"
                  onPointerDown={handlePointerDown('start')}
                />
                {/* Bottom Grip Handle */}
                <circle
                  cx={startX}
                  cy={svgHeight - padding.bottom - 6}
                  r="7"
                  fill="#DC2626"
                  stroke="#FFFFFF"
                  strokeWidth="2"
                  className="hover:scale-125 transition-transform drop-shadow"
                  onPointerDown={handlePointerDown('start')}
                />
                <text
                  x={startX}
                  y={svgHeight - padding.bottom + 16}
                  textAnchor="middle"
                  className="text-[10px] font-mono fill-rose-600 font-bold"
                >
                  t₁={tStart.toFixed(1)}s
                </text>
              </g>

              {/* RIGHT DRAGGABLE REGION BOUNDARY NODE (t_end) */}
              <g className="cursor-ew-resize">
                <line
                  x1={endX}
                  y1={padding.top}
                  x2={endX}
                  y2={svgHeight - padding.bottom}
                  stroke="#DC2626"
                  strokeWidth="2"
                />
                {/* Top Grip Handle */}
                <circle
                  cx={endX}
                  cy={padding.top + 6}
                  r="7"
                  fill="#DC2626"
                  stroke="#FFFFFF"
                  strokeWidth="2"
                  className="hover:scale-125 transition-transform drop-shadow"
                  onPointerDown={handlePointerDown('end')}
                />
                {/* Bottom Grip Handle */}
                <circle
                  cx={endX}
                  cy={svgHeight - padding.bottom - 6}
                  r="7"
                  fill="#DC2626"
                  stroke="#FFFFFF"
                  strokeWidth="2"
                  className="hover:scale-125 transition-transform drop-shadow"
                  onPointerDown={handlePointerDown('end')}
                />
                <text
                  x={endX}
                  y={svgHeight - padding.bottom + 16}
                  textAnchor="middle"
                  className="text-[10px] font-mono fill-rose-600 font-bold"
                >
                  t₂={tEnd.toFixed(1)}s
                </text>
              </g>

              {/* Interval Width Banner in Region */}
              {endX - startX > 60 && (
                <g>
                  <line
                    x1={startX + 5}
                    y1={padding.top + 18}
                    x2={endX - 5}
                    y2={padding.top + 18}
                    stroke="#059669"
                    strokeWidth="1.2"
                    markerEnd="url(#arrow)"
                  />
                  <text
                    x={(startX + endX) / 2}
                    y={padding.top + 14}
                    textAnchor="middle"
                    className="text-[9.5px] font-mono fill-emerald-800 font-bold"
                  >
                    T₀ = {period.toFixed(2)}s
                  </text>
                </g>
              )}
            </svg>

            {/* Region Canvas Bottom Legend Bar */}
            <div className="px-3 py-1.5 bg-white/95 border-t border-slate-200 flex items-center justify-between text-[11px] font-mono text-slate-600">
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#2563EB]" />
                  <span>Fundamental Segment</span>
                </div>
                <div className="flex items-center gap-1">
                  <span className="w-2.5 h-0.5 border-t border-dashed border-slate-400" />
                  <span>Periodic Tiling</span>
                </div>
              </div>
              <span className="text-slate-400 font-bold">Touch and drag handles</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
