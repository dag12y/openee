/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useRef, useEffect } from 'react';
import { FourierSeriesHarmonic } from './types';
import KatexMath from './KatexMath';
import {
  RotateCcw,
  Play,
  Pause,
  Layers,
  Circle,
  Eye,
  Crosshair,
  Sliders,
  Sparkles,
  Info,
} from 'lucide-react';

interface FourierEpicyclesProps {
  harmonics: FourierSeriesHarmonic[];
  a0: number;
  period: number;
  simTime: number;
  isRunning?: boolean;
  speedMultiplier?: number;
}

export default function FourierEpicycles({
  harmonics,
  a0,
  period,
  simTime,
  isRunning = true,
}: FourierEpicyclesProps) {
  const [maxCircles, setMaxCircles] = useState<number>(20);
  const [showCircles, setShowCircles] = useState<boolean>(true);
  const [showVectors, setShowVectors] = useState<boolean>(true);
  const [showProjectionLine, setShowProjectionLine] = useState<boolean>(true);
  const [showTipTrail, setShowTipTrail] = useState<boolean>(true);
  const [viewMode, setViewMode] = useState<'chained' | 'bank'>('chained');

  const omega0 = (2 * Math.PI) / Math.max(0.01, period);

  // Filter significant harmonics up to maxCircles (supports 20+ circles)
  const activeHarmonics = useMemo(() => {
    return harmonics
      .slice(0, maxCircles)
      .filter((h) => h.magnitude > 0.002);
  }, [harmonics, maxCircles]);

  // Max magnitude for scaling epicycles coordinate system
  const maxScale = useMemo(() => {
    let sumRadii = Math.abs(a0);
    for (const h of activeHarmonics) {
      sumRadii += h.magnitude * 2; // single-sided amplitude Cn = 2 * |cn|
    }
    return Math.max(1.8, sumRadii * 1.25);
  }, [a0, activeHarmonics]);

  // Canvas dimensions
  const width = 760;
  const height = 340;
  const cx = 175; // center of epicycles in complex plane
  const cy = height / 2;
  const pixelsPerUnit = 75 / (maxScale / 2.2);

  // Compute epicycle joints at current simulation time
  const currentJoints = useMemo(() => {
    const joints: { x: number; y: number; r: number; n: number; mag: number; phase: number; angle: number }[] = [];
    let curX = cx;
    let curY = cy - a0 * pixelsPerUnit; // y-axis is inverted in SVG (up is negative y)

    joints.push({
      x: curX,
      y: curY,
      r: 0,
      n: 0,
      mag: a0,
      phase: 0,
      angle: 0,
    });

    for (const h of activeHarmonics) {
      // Harmonic polar representation: Cn = 2 * |cn|
      const radius = h.magnitude * 2 * pixelsPerUnit;
      const angle = -(h.n * omega0 * simTime + h.phase); // negative because SVG y is inverted
      const nextX = curX + radius * Math.cos(angle);
      const nextY = curY + radius * Math.sin(angle);

      joints.push({
        x: nextX,
        y: nextY,
        r: radius,
        n: h.n,
        mag: h.magnitude * 2,
        phase: h.phase,
        angle,
      });

      curX = nextX;
      curY = nextY;
    }

    return joints;
  }, [cx, cy, a0, pixelsPerUnit, activeHarmonics, omega0, simTime]);

  const tip = currentJoints[currentJoints.length - 1]!;

  // Real-time wave history array (recent points traced by tip) managed via ref to avoid state churn
  const trailPointsRef = useRef<{ t: number; y: number }[]>([]);
  const lastSimTimeRef = useRef<number>(-1);

  // Update trail history synchronously during render when simTime advances
  if (simTime !== lastSimTimeRef.current) {
    let signalY = a0;
    for (const h of activeHarmonics) {
      signalY += h.an * Math.cos(h.n * omega0 * simTime) + h.bn * Math.sin(h.n * omega0 * simTime);
    }
    const current = trailPointsRef.current;
    current.push({ t: simTime, y: signalY });
    if (current.length > 200) {
      current.shift();
    }
    lastSimTimeRef.current = simTime;
  }

  // Build SVG path for recent wave trace on the right side
  const waveGraphLeft = 360;
  const waveGraphRight = width - 25;
  const waveWidth = waveGraphRight - waveGraphLeft;

  const wavePath = useMemo(() => {
    const points = trailPointsRef.current;
    if (points.length === 0) return '';
    const span = Math.max(0.5, period * 1.5);
    const tCurrent = simTime;

    let path = '';
    let started = false;

    for (let i = 0; i < points.length; i++) {
      const pt = points[i]!;
      const age = tCurrent - pt.t;
      if (age < 0 || age > span) continue;

      const px = waveGraphLeft + (1 - age / span) * waveWidth;
      const py = cy - pt.y * pixelsPerUnit;

      if (!started) {
        path += `M ${px.toFixed(1)} ${py.toFixed(1)}`;
        started = true;
      } else {
        path += ` L ${px.toFixed(1)} ${py.toFixed(1)}`;
      }
    }
    return path;
  }, [simTime, period, waveGraphLeft, waveWidth, cy, pixelsPerUnit]);

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-xs space-y-4">
      {/* Header and Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded-lg bg-[#C6FF33] text-black font-extrabold flex items-center justify-center text-xs shadow-2xs">
              <Circle className="w-3.5 h-3.5" />
            </div>
            <h3 className="font-bold text-sm text-[#0F172A] flex items-center gap-2">
              <span>Euler Rotating Circles & Phasor Epicycles Simulation</span>
              <span className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                e^{'{j\\omega t}'} = \cos(\omega t) + j\sin(\omega t)
              </span>
            </h3>
          </div>
          <p className="text-xs text-slate-500">
            Visualizing Euler's identity: each harmonic forms a rotating phasor circle in the complex plane. Chained together, their rotating vector tips synthesize the exact continuous waveform.
          </p>
        </div>

        {/* View Mode & Toggles */}
        <div className="flex items-center flex-wrap gap-2 text-xs">
          <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg border border-slate-200 font-mono text-[11px]">
            <button
              type="button"
              onClick={() => setViewMode('chained')}
              className={`px-2.5 py-1 rounded-md transition-all font-semibold ${
                viewMode === 'chained' ? 'bg-white text-black shadow-2xs font-bold' : 'text-slate-600 hover:text-black'
              }`}
            >
              Chained Epicycles
            </button>
            <button
              type="button"
              onClick={() => setViewMode('bank')}
              className={`px-2.5 py-1 rounded-md transition-all font-semibold ${
                viewMode === 'bank' ? 'bg-white text-black shadow-2xs font-bold' : 'text-slate-600 hover:text-black'
              }`}
            >
              Harmonic Bank
            </button>
          </div>

          <div className="flex items-center gap-1.5 pl-2 border-l border-slate-200">
            <button
              type="button"
              onClick={() => setShowCircles(!showCircles)}
              className={`px-2 py-1 rounded-lg text-[11px] font-mono border transition-all ${
                showCircles ? 'bg-[#C6FF33]/30 border-black/30 font-bold text-black' : 'bg-slate-50 text-slate-500 border-slate-200'
              }`}
              title="Toggle circle outlines"
            >
              Circles
            </button>
            <button
              type="button"
              onClick={() => setShowVectors(!showVectors)}
              className={`px-2 py-1 rounded-lg text-[11px] font-mono border transition-all ${
                showVectors ? 'bg-[#C6FF33]/30 border-black/30 font-bold text-black' : 'bg-slate-50 text-slate-500 border-slate-200'
              }`}
              title="Toggle phasor vector arrows"
            >
              Vectors
            </button>
            <button
              type="button"
              onClick={() => setShowProjectionLine(!showProjectionLine)}
              className={`px-2 py-1 rounded-lg text-[11px] font-mono border transition-all ${
                showProjectionLine ? 'bg-[#C6FF33]/30 border-black/30 font-bold text-black' : 'bg-slate-50 text-slate-500 border-slate-200'
              }`}
              title="Toggle projection line to wave"
            >
              Trace Laser
            </button>
          </div>
        </div>
      </div>

      {/* Main Chained Epicycles Canvas */}
      {viewMode === 'chained' ? (
        <div className="relative w-full bg-[#FAFAFA] rounded-xl border border-slate-200 overflow-hidden shadow-2xs">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="w-full h-auto select-none"
            style={{ maxHeight: '340px' }}
          >
            <defs>
              <pattern id="epicycle-grid" width="20" height="20" patternUnits="userSpaceOnUse">
                <path d="M 20 0 L 0 0 0 20" fill="none" stroke="#F1F5F9" strokeWidth="1" />
              </pattern>
              <marker
                id="phasor-arrow"
                viewBox="0 0 10 10"
                refX="7"
                refY="5"
                markerWidth="5"
                markerHeight="5"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 9 5 L 0 9 z" fill="#0284C7" />
              </marker>
              <marker
                id="tip-arrow"
                viewBox="0 0 10 10"
                refX="7"
                refY="5"
                markerWidth="5"
                markerHeight="5"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 9 5 L 0 9 z" fill="#DC2626" />
              </marker>
            </defs>

            {/* Background Grid */}
            <rect width={width} height={height} fill="url(#epicycle-grid)" />

            {/* Complex Plane Axes (Left side) */}
            <line x1={20} y1={cy} x2={330} y2={cy} stroke="#CBD5E1" strokeWidth="1.2" strokeDasharray="3 3" />
            <line x1={cx} y1={20} x2={cx} y2={height - 20} stroke="#CBD5E1" strokeWidth="1.2" strokeDasharray="3 3" />
            <text x={325} y={cy - 6} textAnchor="end" className="text-[10px] font-mono fill-slate-400">
              Re (Real)
            </text>
            <text x={cx + 6} y={28} className="text-[10px] font-mono fill-slate-400">
              Im (Imag)
            </text>
            <text x={cx - 10} y={cy + 14} className="text-[9px] font-mono fill-slate-400 font-bold">
              (0,0)
            </text>

            {/* Waveform Canvas Axes (Right side) */}
            <line x1={waveGraphLeft} y1={cy} x2={waveGraphRight} y2={cy} stroke="#334155" strokeWidth="1.5" />
            <line x1={waveGraphLeft} y1={20} x2={waveGraphLeft} y2={height - 20} stroke="#334155" strokeWidth="1.5" />
            <text x={waveGraphRight - 5} y={cy - 6} textAnchor="end" className="text-[10px] font-mono fill-slate-500 font-bold">
              t →
            </text>
            <text x={waveGraphLeft + 6} y={28} className="text-[10px] font-mono fill-slate-500 font-bold">
              x(t)
            </text>

            {/* Sub-grid for waveform canvas */}
            {[-1, 1].map((lvl) => {
              const yPos = cy - lvl * pixelsPerUnit;
              return (
                <g key={lvl}>
                  <line
                    x1={waveGraphLeft}
                    y1={yPos}
                    x2={waveGraphRight}
                    y2={yPos}
                    stroke="#E2E8F0"
                    strokeWidth="1"
                    strokeDasharray="2 2"
                  />
                  <text
                    x={waveGraphLeft - 6}
                    y={yPos + 3}
                    textAnchor="end"
                    className="text-[9px] font-mono fill-slate-400"
                  >
                    {lvl > 0 ? `+${lvl}` : lvl}
                  </text>
                </g>
              );
            })}

            {/* Rotating Epicycles (Circles and Vectors) */}
            {activeHarmonics.map((h, idx) => {
              const centerJoint = currentJoints[idx];
              const nextJoint = currentJoints[idx + 1];
              if (!centerJoint || !nextJoint) return null;

              const colors = ['#0284C7', '#059669', '#D97706', '#7C3AED', '#DB2777', '#2563EB', '#0D9488'];
              const col = colors[idx % colors.length];

              return (
                <g key={`epicycle-${h.n}`}>
                  {/* Circle outline */}
                  {showCircles && (
                    <circle
                      cx={centerJoint.x}
                      cy={centerJoint.y}
                      r={nextJoint.r}
                      fill="none"
                      stroke={col}
                      strokeWidth="1.2"
                      strokeOpacity="0.38"
                    />
                  )}

                  {/* Phasor Vector arrow pointing to next joint */}
                  {showVectors && (
                    <line
                      x1={centerJoint.x}
                      y1={centerJoint.y}
                      x2={nextJoint.x}
                      y2={nextJoint.y}
                      stroke={col}
                      strokeWidth="2"
                      strokeLinecap="round"
                    />
                  )}

                  {/* Joint node */}
                  <circle
                    cx={centerJoint.x}
                    cy={centerJoint.y}
                    r={idx === 0 ? 3.5 : 2.5}
                    fill={idx === 0 ? '#0F172A' : col}
                  />
                </g>
              );
            })}

            {/* Final Tip (Euler Sum Tip) */}
            <circle cx={tip.x} cy={tip.y} r={4.5} fill="#DC2626" stroke="#FFFFFF" strokeWidth="1.5" />

            {/* Horizontal Laser Projection Line from Tip to Real-Time Wave Graph */}
            {showProjectionLine && (
              <g>
                <line
                  x1={tip.x}
                  y1={tip.y}
                  x2={waveGraphLeft + waveWidth}
                  y2={tip.y}
                  stroke="#DC2626"
                  strokeWidth="1.2"
                  strokeDasharray="3 3"
                  strokeOpacity="0.8"
                />
                <circle
                  cx={waveGraphLeft + waveWidth}
                  cy={tip.y}
                  r={4}
                  fill="#DC2626"
                  className="animate-ping"
                />
                <circle
                  cx={waveGraphLeft + waveWidth}
                  cy={tip.y}
                  r={3.5}
                  fill="#DC2626"
                />
              </g>
            )}

            {/* Synthesized Waveform Trace */}
            <path
              d={wavePath}
              fill="none"
              stroke="#0284C7"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>

          {/* Real-time coordinate & Euler phasor status banner */}
          <div className="absolute bottom-2 left-3 right-3 flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-white/90 backdrop-blur-xs border border-slate-200 text-[11px] font-mono text-slate-700 shadow-2xs">
            <div className="flex items-center gap-3">
              <span className="font-bold text-[#0F172A]">
                Phasor Tip Amplitude: <code className="text-rose-600 font-bold">{((cy - tip.y) / pixelsPerUnit).toFixed(3)}</code>
              </span>
              <span>
                Active Circles: <strong className="text-black">{activeHarmonics.length}</strong>
              </span>
              <span>
                Angular Velocity <KatexMath math="\omega_0" /> = <strong>{omega0.toFixed(2)} rad/s</strong>
              </span>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-slate-500 font-medium">Harmonics slider:</span>
              <input
                type="range"
                min="1"
                max={Math.min(30, Math.max(20, harmonics.length || 20))}
                value={maxCircles}
                onChange={(e) => setMaxCircles(parseInt(e.target.value, 10))}
                className="w-28 accent-[#0F172A] cursor-pointer"
              />
              <span className="font-bold text-black min-w-[20px] text-right">{maxCircles}</span>
            </div>
          </div>
        </div>
      ) : (
        /* Harmonic Bank View: Shows each harmonic's individual Euler circle spinning side by side! */
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
          {activeHarmonics.map((h, idx) => {
            const radius = Math.min(38, Math.max(10, h.magnitude * 2 * 35));
            const angle = -(h.n * omega0 * simTime + h.phase);
            const px = 45 + radius * Math.cos(angle);
            const py = 45 + radius * Math.sin(angle);

            return (
              <div
                key={h.n}
                className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex flex-col justify-between space-y-2"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-mono font-bold text-slate-800">
                    Harmonic #{h.n}
                  </span>
                  <span className="text-[10px] font-mono text-slate-500">
                    n·f₀ = {(h.freq).toFixed(1)} Hz
                  </span>
                </div>

                <div className="flex items-center gap-3">
                  <svg width="90" height="90" className="shrink-0 bg-white rounded-lg border border-slate-200">
                    {/* Circle axis */}
                    <line x1="45" y1="10" x2="45" y2="80" stroke="#E2E8F0" strokeWidth="1" strokeDasharray="2 2" />
                    <line x1="10" y1="45" x2="80" y2="45" stroke="#E2E8F0" strokeWidth="1" strokeDasharray="2 2" />

                    {/* Orbit circle */}
                    <circle cx="45" cy="45" r={radius} fill="none" stroke="#38BDF8" strokeWidth="1.5" />

                    {/* Vector arrow */}
                    <line x1="45" y1="45" x2={px} y2={py} stroke="#0284C7" strokeWidth="2" strokeLinecap="round" />
                    <circle cx={px} cy={py} r="3" fill="#DC2626" />
                    <circle cx="45" cy="45" r="2.5" fill="#0F172A" />
                  </svg>

                  <div className="space-y-1 text-[11px] font-mono">
                    <div>
                      Radius <KatexMath math={`C_${h.n}`} />: <strong>{(h.magnitude * 2).toFixed(3)}</strong>
                    </div>
                    <div>
                      Speed: <strong>{h.n}ω₀</strong>
                    </div>
                    <div className="text-[10px] text-slate-500">
                      Phase: {((h.phase * 180) / Math.PI).toFixed(0)}°
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
