/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef, useId, useCallback } from 'react';
import { ExplanationToggle } from '../../../WorkbenchChrome';
import {
  Play,
  Pause,
  RotateCcw,
  Compass,
  Rotate3D,
  Columns2,
  Sliders,
  Info,
} from 'lucide-react';
import KatexMath from '../common/KatexMath';
import ThreeEulerCorkscrew from './ThreeEulerCorkscrew';

interface Props {
  isRunning?: boolean;
  simSpeed?: string;
  resetCount?: number;
}

type ViewMode = '2d-single-circle' | '3d-corkscrew' | 'both';

export default function EulerCircleTab({
  isRunning: globalRunning = true,
  simSpeed = '1x',
  resetCount = 0,
}: Props) {
  // Signal & Phasor Parameters
  const [amplitude, setAmplitude] = useState<number>(1.0);
  const [omega, setOmega] = useState<number>(1.4); // rad/s
  const [phaseDeg, setPhaseDeg] = useState<number>(0); // degrees
  const [isLocalPlaying, setIsLocalPlaying] = useState<boolean>(true);
  const [currentAngle, setCurrentAngle] = useState<number>(0); // radians ∈ [0, 2π)
  const [highlightPi, setHighlightPi] = useState<boolean>(false);

  // Default to the 2D Single-Circle Euler Simulation with instant switching to 3D or Both
  const [viewMode, setViewMode] = useState<ViewMode>('2d-single-circle');
  const [showProjections, setShowProjections] = useState<boolean>(true);

  // Animation & SVG pointer-scrubbing refs
  const angleRef = useRef<number>(0);
  const animFrameRef = useRef<number | null>(null);
  const lastTimeRef = useRef<number>(performance.now());
  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragZoneRef = useRef<'none' | 'circle' | 'horiz' | 'vert'>('none');

  const arrowMarkerId = useId();

  const speedFactor =
    simSpeed === '0.1x' ? 0.1 :
    simSpeed === '0.25x' ? 0.25 :
    simSpeed === '0.5x' ? 0.5 :
    simSpeed === '2x' ? 2 :
    simSpeed === '5x' ? 5 : 1;

  useEffect(() => {
    angleRef.current = 0;
    setCurrentAngle(0);
    setAmplitude(1.0);
    setOmega(1.4);
    setPhaseDeg(0);
    setHighlightPi(false);
  }, [resetCount]);

  // Continuous sweep loop (throttled ~24fps)
  useEffect(() => {
    const isPlaying = globalRunning && isLocalPlaying;
    if (!isPlaying) {
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
      lastTimeRef.current = performance.now();
      return;
    }

    let lastEmit = performance.now();
    const tick = (now: number) => {
      if (!document.hidden && now - lastEmit >= 42) {
        const dt = Math.min(0.1, (now - lastTimeRef.current) / 1000);
        lastTimeRef.current = now;
        lastEmit = now;

        const nextAngle = (angleRef.current + omega * dt * speedFactor) % (2 * Math.PI);
        angleRef.current = nextAngle;
        setCurrentAngle(nextAngle);
      } else if (document.hidden) {
        lastTimeRef.current = now;
      }

      animFrameRef.current = requestAnimationFrame(tick);
    };

    lastTimeRef.current = performance.now();
    animFrameRef.current = requestAnimationFrame(tick);

    return () => {
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
    };
  }, [globalRunning, isLocalPlaying, omega, speedFactor]);

  const handleSetAngle = useCallback((ang: number) => {
    const wrapped = ((ang % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    angleRef.current = wrapped;
    setCurrentAngle(wrapped);
  }, []);

  const handleResetAngle = useCallback(() => {
    setHighlightPi(false);
    angleRef.current = 0;
    setCurrentAngle(0);
  }, []);

  const handleTogglePiIdentity = useCallback(() => {
    setHighlightPi((prev) => {
      const next = !prev;
      if (next) {
        setIsLocalPlaying(false);
        angleRef.current = Math.PI;
        setCurrentAngle(Math.PI);
      }
      return next;
    });
  }, []);

  // =========================================================================
  // SINGLE-CIRCLE 2D EULER GEOMETRY (viewBox = 0 0 960 660)
  // Both sin(θ) (right) and cos(θ) (below) project from ONE Complex Circle!
  // =========================================================================
  const cx = 195;
  const cy = 175;
  const R0_PX = 88; // 1.0 unit radius in pixels (max 1.5 -> 132px fits cleanly)

  const sinStartX = 436;
  const sinWidth = 468; // 2π at x = 904

  const cosStartY = 396;
  const cosHeight = 224; // 2π at y = 620

  const quadCenterY = 508;
  const quadScaleY = 62;

  const phaseRad = (phaseDeg * Math.PI) / 180;
  const wrappedTheta = ((currentAngle % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
  const displayTheta = highlightPi ? Math.PI : wrappedTheta;
  const drawMax = highlightPi ? 2 * Math.PI : displayTheta;

  const totalPhase = displayTheta + phaseRad;
  const reVal = amplitude * Math.cos(totalPhase);
  const imVal = amplitude * Math.sin(totalPhase);

  // Active phasor tip inside the ONE unit circle
  const px = cx + reVal * R0_PX;
  const py = cy - imVal * R0_PX;

  // Active marker on Top-Right sin(θ) plot (same vertical coordinate py!)
  const activeSinX = sinStartX + (displayTheta / (2 * Math.PI)) * sinWidth;
  // Active marker on Bottom-Left cos(θ) plot (same horizontal coordinate px!)
  const activeCosY = cosStartY + (displayTheta / (2 * Math.PI)) * cosHeight;

  // Active markers on Bottom-Right combined quadrature plot
  const activeQuadCosY = quadCenterY - reVal * quadScaleY;
  const activeQuadSinY = quadCenterY - imVal * quadScaleY;

  // Full-period [0, 2π] ghost paths & progressive [0, drawMax] active paths
  const FULL_STEPS = 140;
  const sinFullPath = Array.from({ length: FULL_STEPS + 1 }, (_, i) => {
    const frac = i / FULL_STEPS;
    const u = frac * 2 * Math.PI;
    const x = sinStartX + frac * sinWidth;
    const y = cy - amplitude * Math.sin(u + phaseRad) * R0_PX;
    return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
  }).join(' ');

  const cosFullPath = Array.from({ length: FULL_STEPS + 1 }, (_, i) => {
    const frac = i / FULL_STEPS;
    const u = frac * 2 * Math.PI;
    const x = cx + amplitude * Math.cos(u + phaseRad) * R0_PX;
    const y = cosStartY + frac * cosHeight;
    return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
  }).join(' ');

  const quadCosFullPath = Array.from({ length: FULL_STEPS + 1 }, (_, i) => {
    const frac = i / FULL_STEPS;
    const u = frac * 2 * Math.PI;
    const x = sinStartX + frac * sinWidth;
    const y = quadCenterY - amplitude * Math.cos(u + phaseRad) * quadScaleY;
    return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
  }).join(' ');

  const quadSinFullPath = Array.from({ length: FULL_STEPS + 1 }, (_, i) => {
    const frac = i / FULL_STEPS;
    const u = frac * 2 * Math.PI;
    const x = sinStartX + frac * sinWidth;
    const y = quadCenterY - amplitude * Math.sin(u + phaseRad) * quadScaleY;
    return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
  }).join(' ');

  const progSteps = Math.max(2, Math.round((drawMax / (2 * Math.PI)) * FULL_STEPS));
  const sinProgPath =
    drawMax > 0.01
      ? Array.from({ length: progSteps + 1 }, (_, i) => {
          const u = (i / progSteps) * drawMax;
          const x = sinStartX + (u / (2 * Math.PI)) * sinWidth;
          const y = cy - amplitude * Math.sin(u + phaseRad) * R0_PX;
          return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
        }).join(' ')
      : '';

  const cosProgPath =
    drawMax > 0.01
      ? Array.from({ length: progSteps + 1 }, (_, i) => {
          const u = (i / progSteps) * drawMax;
          const x = cx + amplitude * Math.cos(u + phaseRad) * R0_PX;
          const y = cosStartY + (u / (2 * Math.PI)) * cosHeight;
          return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
        }).join(' ')
      : '';

  const quadCosProgPath =
    drawMax > 0.01
      ? Array.from({ length: progSteps + 1 }, (_, i) => {
          const u = (i / progSteps) * drawMax;
          const x = sinStartX + (u / (2 * Math.PI)) * sinWidth;
          const y = quadCenterY - amplitude * Math.cos(u + phaseRad) * quadScaleY;
          return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
        }).join(' ')
      : '';

  const quadSinProgPath =
    drawMax > 0.01
      ? Array.from({ length: progSteps + 1 }, (_, i) => {
          const u = (i / progSteps) * drawMax;
          const x = sinStartX + (u / (2 * Math.PI)) * sinWidth;
          const y = quadCenterY - amplitude * Math.sin(u + phaseRad) * quadScaleY;
          return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
        }).join(' ')
      : '';

  // Swept angle sector & arc inside the Single Unit Circle
  const arcR = Math.min(30, amplitude * R0_PX * 0.36);
  const arcSteps = 40;
  const angleArcPoints =
    displayTheta > 0.02
      ? Array.from({ length: arcSteps + 1 }, (_, i) => {
          const a = phaseRad + (i / arcSteps) * displayTheta;
          return `${(cx + arcR * Math.cos(a)).toFixed(1)},${(cy - arcR * Math.sin(a)).toFixed(1)}`;
        })
      : [];
  const angleArcPolyline = angleArcPoints.join(' ');
  const angleSectorPath =
    angleArcPoints.length > 1
      ? `M ${cx} ${cy} L ${angleArcPoints.join(' L ')} Z`
      : '';

  // Interactive Pointer Scrubbing directly on Circle, Sin Plot, or Cos Plot
  const updateFromSvgPointer = useCallback(
    (clientX: number, clientY: number, zone: 'circle' | 'horiz' | 'vert') => {
      const svg = svgRef.current;
      if (!svg) return;
      const rect = svg.getBoundingClientRect();
      const svgX = ((clientX - rect.left) / rect.width) * 960;
      const svgY = ((clientY - rect.top) / rect.height) * 660;

      setIsLocalPlaying(false);
      setHighlightPi(false);

      if (zone === 'circle') {
        const rawAngle = Math.atan2(cy - svgY, svgX - cx) - phaseRad;
        handleSetAngle(rawAngle);
      } else if (zone === 'horiz') {
        const frac = Math.max(0, Math.min(1, (svgX - sinStartX) / sinWidth));
        handleSetAngle(frac * 2 * Math.PI - 0.0001);
      } else if (zone === 'vert') {
        const frac = Math.max(0, Math.min(1, (svgY - cosStartY) / cosHeight));
        handleSetAngle(frac * 2 * Math.PI - 0.0001);
      }
    },
    [cosHeight, cosStartY, cy, cx, handleSetAngle, phaseRad, sinStartX, sinWidth]
  );

  const handleSvgPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const svgX = ((e.clientX - rect.left) / rect.width) * 960;
    const svgY = ((e.clientY - rect.top) / rect.height) * 660;

    let zone: 'circle' | 'horiz' | 'vert' = 'circle';
    if (svgX >= 390) {
      zone = 'horiz';
    } else if (svgY >= 350) {
      zone = 'vert';
    }
    dragZoneRef.current = zone;
    e.currentTarget.setPointerCapture(e.pointerId);
    updateFromSvgPointer(e.clientX, e.clientY, zone);
  };

  const handleSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (dragZoneRef.current === 'none') return;
    updateFromSvgPointer(e.clientX, e.clientY, dragZoneRef.current);
  };

  const handleSvgPointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (dragZoneRef.current !== 'none') {
      dragZoneRef.current = 'none';
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore if not captured
      }
    }
  };

  const isNearPi = highlightPi || Math.abs(displayTheta - Math.PI) < 0.12;

  return (
    <div className="space-y-6">
      {/* Top Mode Switcher Bar: 2D Single-Circle Euler | 3D Euler's Formula | Show Both */}
      <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-3 sm:p-4 shadow-[var(--shadow-sm)] flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
          <span className="text-xs font-semibold text-[var(--muted)] whitespace-nowrap">
            View Mode:
          </span>
          <div className="flex flex-wrap items-center bg-[var(--raised)] p-1 rounded-xl border border-[var(--border)] max-w-full">
            <button
              type="button"
              onClick={() => setViewMode('2d-single-circle')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                viewMode === '2d-single-circle'
                  ? 'bg-[var(--action)] text-[var(--on-action)] shadow-2xs'
                  : 'text-[var(--muted)] hover:text-[var(--ink)]'
              }`}
            >
              <Compass className="w-3.5 h-3.5" />
              <span>2D Single-Circle Euler</span>
            </button>

            <button
              type="button"
              onClick={() => setViewMode('3d-corkscrew')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                viewMode === '3d-corkscrew'
                  ? 'bg-[var(--action)] text-[var(--on-action)] shadow-2xs'
                  : 'text-[var(--muted)] hover:text-[var(--ink)]'
              }`}
            >
              <Rotate3D className="w-3.5 h-3.5" />
              <span>3D Euler&apos;s Formula</span>
            </button>

            <button
              type="button"
              onClick={() => setViewMode('both')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                viewMode === 'both'
                  ? 'bg-[var(--action)] text-[var(--on-action)] shadow-2xs'
                  : 'text-[var(--muted)] hover:text-[var(--ink)]'
              }`}
            >
              <Columns2 className="w-3.5 h-3.5" />
              <span>Show Both</span>
            </button>
          </div>
        </div>

        {/* Synchronized Playback & Quick Angle Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setHighlightPi(false);
              setIsLocalPlaying(!isLocalPlaying);
            }}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[var(--action)] text-[var(--on-action)] hover:opacity-90 font-semibold text-xs transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isLocalPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 fill-current" />}
            <span>{isLocalPlaying ? 'Pause' : 'Play Sweep'}</span>
          </button>

          <button
            type="button"
            onClick={handleTogglePiIdentity}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors border whitespace-nowrap shrink-0 cursor-pointer ${
              highlightPi
                ? 'bg-[var(--action)] text-[var(--on-action)] border-[var(--action)]'
                : 'bg-[var(--panel)] text-[var(--action)] border-[var(--border)] hover:bg-[var(--raised)]'
            }`}
            title="Highlight θ = π where e^{iπ} + 1 = 0"
          >
            e<sup className="text-[10px]">iπ</sup> + 1 = 0
          </button>

          <button
            type="button"
            onClick={() => setShowProjections(!showProjections)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors border whitespace-nowrap shrink-0 cursor-pointer ${
              showProjections
                ? 'bg-[var(--raised)] text-[var(--ink)] border-[var(--action)]'
                : 'bg-[var(--panel)] text-[var(--muted)] border-[var(--border)] hover:text-[var(--ink)]'
            }`}
          >
            Dashed Projections
          </button>

          <button
            type="button"
            onClick={handleResetAngle}
            className="p-1.5 rounded-lg border border-[var(--border)] bg-[var(--panel)] text-[var(--ink)] hover:bg-[var(--raised)] transition-colors shrink-0 cursor-pointer"
            title="Reset angle θ to 0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* 2D SINGLE-CIRCLE EULER'S FORMULA SIMULATION                               */}
      {/* Both sin(θ) (horizontal right) and cos(θ) (vertical down) from ONE circle */}
      {/* ========================================================================= */}
      {(viewMode === '2d-single-circle' || viewMode === 'both') && (
        <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-4 sm:p-6 shadow-[var(--shadow-sm)] space-y-4">
          {/* Header Formula & Live Readout */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-[var(--border)]">
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums text-[var(--muted)]">
              <span className="font-semibold text-[var(--action)]">
                θ = {displayTheta.toFixed(2)} rad ({(displayTheta / Math.PI).toFixed(2)}π)
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-semibold text-[#2563EB]">cos θ = {reVal.toFixed(3)}</span>
              <span aria-hidden="true">·</span>
              <span className="font-semibold text-[#BA4349]">sin θ = {imVal.toFixed(3)}</span>
            </div>

            <div className="flex items-center gap-2 text-base sm:text-xl font-semibold tracking-wide">
              <span className="text-xs font-bold tracking-widest text-[var(--muted)] mr-1.5">
                2D EULER:
              </span>
              {amplitude !== 1 && (
                <span className="text-[var(--ink)] tabular-nums">{amplitude.toFixed(2)}</span>
              )}
              <span className="text-[var(--action)]">
                e<sup className="text-xs">iθ</sup>
              </span>
              <span className="text-[var(--ink)]">=</span>
              <span className="text-[#2563EB]">cos θ</span>
              <span className="text-[var(--ink)]">+</span>
              <span className="text-[#BA4349]">i sin θ</span>
            </div>

            {/* Interactive Angle Scrubber */}
            <div className="flex items-center gap-2 min-w-[200px]">
              <span className="text-xs font-medium text-[var(--muted)] whitespace-nowrap">Scrub θ:</span>
              <input
                type="range"
                min="0"
                max={2 * Math.PI}
                step="0.01"
                value={displayTheta}
                onChange={(e) => {
                  setIsLocalPlaying(false);
                  setHighlightPi(false);
                  handleSetAngle(parseFloat(e.target.value));
                }}
                className="studio-slider"
              />
            </div>
          </div>

          {/* Interactive Single-Circle Orthographic Projection SVG */}
          <div className="w-full overflow-hidden rounded-xl bg-white p-2 border border-[var(--border)]">
            <svg
              ref={svgRef}
              viewBox="0 0 960 660"
              onPointerDown={handleSvgPointerDown}
              onPointerMove={handleSvgPointerMove}
              onPointerUp={handleSvgPointerUp}
              onPointerCancel={handleSvgPointerUp}
              className="w-full h-auto select-none block cursor-crosshair touch-none"
            >
              <defs>
                <marker
                  id={`${arrowMarkerId}-axis`}
                  viewBox="0 0 10 10"
                  refX="6"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#78827E" />
                </marker>
              </defs>

              {/* =============================================================== */}
              {/* QUADRANT 1 (TOP-LEFT): THE ONE COMPLEX UNIT CIRCLE (Re, Im)     */}
              {/* =============================================================== */}
              <rect
                x="24"
                y="14"
                width="342"
                height="322"
                rx="16"
                fill="#FFFFFF"
                stroke="#E5E4DE"
                strokeWidth="1.5"
              />
              <text x="42" y="36" fill="#111E27" fontSize="12" fontWeight="700">
                Complex Unit Circle (Re, Im)
              </text>
              <text x="348" y="36" fill="#64748B" fontSize="11" fontFamily="monospace" textAnchor="end">
                Drag circle to rotate
              </text>

              {/* Fixed Unit Reference Circle (r = 1.0) */}
              <circle
                cx={cx}
                cy={cy}
                r={R0_PX}
                fill="#F8FAFC"
                stroke="#94A3B8"
                strokeWidth="1.8"
              />

              {/* Scaled Amplitude Circle when A != 1 */}
              {Math.abs(amplitude - 1.0) > 0.03 && (
                <circle
                  cx={cx}
                  cy={cy}
                  r={amplitude * R0_PX}
                  fill="none"
                  stroke="#0369A1"
                  strokeWidth="1.5"
                  strokeOpacity="0.45"
                  strokeDasharray="4 4"
                />
              )}

              {/* Swept Angle Sector & Arc θ */}
              {angleSectorPath && (
                <path d={angleSectorPath} fill="#0369A1" fillOpacity="0.10" />
              )}
              {angleArcPolyline && (
                <polyline
                  points={angleArcPolyline}
                  fill="none"
                  stroke="#0369A1"
                  strokeWidth="2"
                />
              )}

              {/* Horizontal Re Axis & Vertical Im Axis */}
              <line
                x1="46"
                y1={cy}
                x2="342"
                y2={cy}
                stroke="#949C99"
                strokeWidth="1.5"
                markerEnd={`url(#${arrowMarkerId}-axis)`}
              />
              <text x="348" y={cy - 6} fill="#1E293B" fontSize="12" fontWeight="700" textAnchor="end">
                Re
              </text>

              <line
                x1={cx}
                y1="318"
                x2={cx}
                y2="46"
                stroke="#949C99"
                strokeWidth="1.5"
                markerEnd={`url(#${arrowMarkerId}-axis)`}
              />
              <text x={cx + 10} y="54" fill="#1E293B" fontSize="12" fontWeight="700">
                Im
              </text>

              {/* ±1 Unit Ticks on Circle Axes */}
              <line x1={cx + R0_PX} y1={cy - 4} x2={cx + R0_PX} y2={cy + 4} stroke="#64748B" strokeWidth="1.5" />
              <text x={cx + R0_PX} y={cy + 16} fill="#475569" fontSize="11" fontFamily="monospace" textAnchor="middle">
                1
              </text>
              <line x1={cx - R0_PX} y1={cy - 4} x2={cx - R0_PX} y2={cy + 4} stroke="#64748B" strokeWidth="1.5" />
              <text x={cx - R0_PX} y={cy + 16} fill="#475569" fontSize="11" fontFamily="monospace" textAnchor="middle">
                −1
              </text>
              <line x1={cx - 4} y1={cy - R0_PX} x2={cx + 4} y2={cy - R0_PX} stroke="#64748B" strokeWidth="1.5" />
              <text x={cx - 10} y={cy - R0_PX + 4} fill="#475569" fontSize="11" fontFamily="monospace" textAnchor="end">
                1
              </text>
              <line x1={cx - 4} y1={cy + R0_PX} x2={cx + 4} y2={cy + R0_PX} stroke="#64748B" strokeWidth="1.5" />
              <text x={cx - 10} y={cy + R0_PX + 4} fill="#475569" fontSize="11" fontFamily="monospace" textAnchor="end">
                −1
              </text>

              {/* Subtle guide from phasor tip to Im axis inside circle */}
              <line
                x1={px}
                y1={py}
                x2={cx}
                y2={py}
                stroke="#BA4349"
                strokeWidth="1.2"
                strokeOpacity="0.45"
                strokeDasharray="3 3"
              />
              {/* Im-axis intercept segment */}
              <line
                x1={cx}
                y1={cy}
                x2={cx}
                y2={py}
                stroke="#BA4349"
                strokeWidth="3"
                strokeOpacity="0.35"
                strokeLinecap="round"
              />
              <circle cx={cx} cy={py} r="3.5" fill="#BA4349" />

              {/* Right-Triangle Decomposition inside the Single Circle */}
              {/* 1. Blue Horizontal Leg: cos(θ) on Re axis */}
              <line
                x1={cx}
                y1={cy}
                x2={px}
                y2={cy}
                stroke="#3B5BA5"
                strokeWidth="4"
                strokeLinecap="round"
              />
              <circle cx={px} cy={cy} r="4" fill="#3B5BA5" />

              {/* 2. Red Vertical Leg: sin(θ) */}
              <line
                x1={px}
                y1={cy}
                x2={px}
                y2={py}
                stroke="#BA4349"
                strokeWidth="3.5"
                strokeLinecap="round"
              />

              {/* 3. Sky-Blue Euler Phasor Vector: A e^{iθ} */}
              <line
                x1={cx}
                y1={cy}
                x2={px}
                y2={py}
                stroke="#0369A1"
                strokeWidth="4"
                strokeLinecap="round"
              />
              <circle cx={cx} cy={cy} r="3.5" fill="#0F172A" />

              {/* =============================================================== */}
              {/* QUADRANT 2 (TOP-RIGHT): IMAGINARY PROJECTION -> sin(θ)          */}
              {/* Shares exact vertical center cy and scale R0_PX with circle!    */}
              {/* =============================================================== */}
              <rect
                x="396"
                y="14"
                width="540"
                height="322"
                rx="16"
                fill="#FFFFFF"
                stroke="#E5E4DE"
                strokeWidth="1.5"
              />
              <text x="416" y="36" fill="#BA4349" fontSize="13" fontWeight="700">
                Imaginary Projection: Im(e<tspan dy="-4" fontSize="9.5">iθ</tspan><tspan dy="4">) = sin θ</tspan>
              </text>
              <text x="918" y="36" fill="#BA4349" fontSize="12" fontFamily="monospace" fontWeight="700" textAnchor="end">
                sin θ = {imVal >= 0 ? `+${imVal.toFixed(2)}` : imVal.toFixed(2)}
              </text>

              {/* Top-Right Gridlines (+1, 0, -1 and π/2, π, 3π/2, 2π) */}
              <line x1={sinStartX} y1={cy - R0_PX} x2={sinStartX + sinWidth} y2={cy - R0_PX} stroke="#ECEBE5" strokeWidth="1.2" strokeDasharray="4 4" />
              <line x1={sinStartX} y1={cy + R0_PX} x2={sinStartX + sinWidth} y2={cy + R0_PX} stroke="#ECEBE5" strokeWidth="1.2" strokeDasharray="4 4" />
              {[0.25, 0.5, 0.75, 1.0].map((f, idx) => {
                const gx = sinStartX + f * sinWidth;
                const labels = ['π/2', 'π', '3π/2', '2π'];
                return (
                  <g key={f}>
                    <line x1={gx} y1={cy - R0_PX * 1.15} x2={gx} y2={cy + R0_PX * 1.15} stroke="#F1F0EA" strokeWidth="1.2" />
                    <line x1={gx} y1={cy - 4} x2={gx} y2={cy + 4} stroke="#949C99" strokeWidth="1.5" />
                    <text x={gx} y={cy + 17} fill="#475569" fontSize="11" fontFamily="monospace" textAnchor="middle">
                      {labels[idx]}
                    </text>
                  </g>
                );
              })}

              {/* Top-Right Axes */}
              <line x1={sinStartX} y1="50" x2={sinStartX} y2="306" stroke="#949C99" strokeWidth="1.5" />
              <line
                x1={sinStartX - 10}
                y1={cy}
                x2={sinStartX + sinWidth + 16}
                y2={cy}
                stroke="#949C99"
                strokeWidth="1.5"
                markerEnd={`url(#${arrowMarkerId}-axis)`}
              />
              <text x={sinStartX + sinWidth + 22} y={cy + 4} fill="#475569" fontSize="12" fontWeight="700">
                θ
              </text>
              <text x={sinStartX - 8} y={cy - R0_PX + 4} fill="#64748B" fontSize="10" fontFamily="monospace" textAnchor="end">
                1
              </text>
              <text x={sinStartX - 8} y={cy + R0_PX + 4} fill="#64748B" fontSize="10" fontFamily="monospace" textAnchor="end">
                −1
              </text>

              {/* Ghost Full-Period Sine Wave + Progressive Active Sine Wave */}
              <path d={sinFullPath} fill="none" stroke="#DFDED8" strokeWidth="2.2" strokeLinecap="round" />
              {sinProgPath && (
                <path d={sinProgPath} fill="none" stroke="#BA4349" strokeWidth="3.5" strokeLinecap="round" />
              )}

              {/* Vertical Stem on Sine Wave at Active θ */}
              <line
                x1={activeSinX}
                y1={cy}
                x2={activeSinX}
                y2={py}
                stroke="#BA4349"
                strokeWidth="2.2"
              />

              {/* =============================================================== */}
              {/* QUADRANT 3 (BOTTOM-LEFT): REAL PROJECTION -> cos(θ)             */}
              {/* Shares exact horizontal center cx and scale R0_PX with circle!  */}
              {/* =============================================================== */}
              <rect
                x="24"
                y="356"
                width="342"
                height="290"
                rx="16"
                fill="#FFFFFF"
                stroke="#E5E4DE"
                strokeWidth="1.5"
              />
              <text x="42" y="378" fill="#3B5BA5" fontSize="13" fontWeight="700">
                Real Projection: Re(e<tspan dy="-4" fontSize="9.5">iθ</tspan><tspan dy="4">) = cos θ</tspan>
              </text>
              <text x="348" y="378" fill="#3B5BA5" fontSize="12" fontFamily="monospace" fontWeight="700" textAnchor="end">
                {reVal >= 0 ? `+${reVal.toFixed(2)}` : reVal.toFixed(2)}
              </text>

              {/* Bottom-Left Gridlines (-1, 0, +1 vertically and π/2, π, 3π/2, 2π horizontally) */}
              <line x1={cx - R0_PX} y1={cosStartY} x2={cx - R0_PX} y2={cosStartY + cosHeight} stroke="#ECEBE5" strokeWidth="1.2" strokeDasharray="4 4" />
              <line x1={cx + R0_PX} y1={cosStartY} x2={cx + R0_PX} y2={cosStartY + cosHeight} stroke="#ECEBE5" strokeWidth="1.2" strokeDasharray="4 4" />
              {[0.25, 0.5, 0.75, 1.0].map((f, idx) => {
                const gy = cosStartY + f * cosHeight;
                const labels = ['π/2', 'π', '3π/2', '2π'];
                return (
                  <g key={f}>
                    <line x1={cx - R0_PX * 1.15} y1={gy} x2={cx + R0_PX * 1.15} y2={gy} stroke="#F1F0EA" strokeWidth="1.2" />
                    <line x1={cx - 4} y1={gy} x2={cx + 4} y2={gy} stroke="#949C99" strokeWidth="1.5" />
                    <text x={cx + 10} y={gy + 4} fill="#475569" fontSize="10" fontFamily="monospace">
                      {labels[idx]}
                    </text>
                  </g>
                );
              })}

              {/* Bottom-Left Axes (Re horizontal at θ = 0, θ running vertically downward) */}
              <line x1="56" y1={cosStartY} x2="334" y2={cosStartY} stroke="#949C99" strokeWidth="1.5" />
              <line
                x1={cx}
                y1={cosStartY - 8}
                x2={cx}
                y2={cosStartY + cosHeight + 14}
                stroke="#949C99"
                strokeWidth="1.5"
                markerEnd={`url(#${arrowMarkerId}-axis)`}
              />
              <text x={cx - 14} y={cosStartY + cosHeight + 18} fill="#475569" fontSize="12" fontWeight="700">
                θ
              </text>

              {/* Ghost Full-Period Cosine Wave + Progressive Active Cosine Wave */}
              <path d={cosFullPath} fill="none" stroke="#DFDED8" strokeWidth="2.2" strokeLinecap="round" />
              {cosProgPath && (
                <path d={cosProgPath} fill="none" stroke="#3B5BA5" strokeWidth="3.5" strokeLinecap="round" />
              )}

              {/* Horizontal Stem on Cosine Wave at Active θ */}
              <line
                x1={cx}
                y1={activeCosY}
                x2={px}
                y2={activeCosY}
                stroke="#3B5BA5"
                strokeWidth="2.2"
              />

              {/* =============================================================== */}
              {/* QUADRANT 4 (BOTTOM-RIGHT): COMBINED QUADRATURE WAVES & IDENTITY */}
              {/* =============================================================== */}
              <rect
                x="396"
                y="356"
                width="540"
                height="290"
                rx="16"
                fill="#FFFFFF"
                stroke="#E5E4DE"
                strokeWidth="1.5"
              />
              <text x="416" y="378" fill="#111E27" fontSize="12" fontWeight="700">
                Quadrature Phase Superposition: cos θ (Blue) &amp; sin θ (Red)
              </text>
              {isNearPi && Math.abs(phaseDeg) < 1 && Math.abs(amplitude - 1) < 0.05 ? (
                <text x="918" y="378" fill="#0369A1" fontSize="13" fontWeight="800" textAnchor="end">
                  θ = π  ⇒  e<tspan dy="-4" fontSize="9.5">iπ</tspan><tspan dy="4"> + 1 = 0</tspan>
                </text>
              ) : (
                <text x="918" y="378" fill="#64748B" fontSize="11" fontFamily="monospace" textAnchor="end">
                  90° (π/2) Phase Shift
                </text>
              )}

              {/* Combined Plot Grid */}
              <line x1={sinStartX} y1={quadCenterY - quadScaleY} x2={sinStartX + sinWidth} y2={quadCenterY - quadScaleY} stroke="#ECEBE5" strokeWidth="1" strokeDasharray="4 4" />
              <line x1={sinStartX} y1={quadCenterY + quadScaleY} x2={sinStartX + sinWidth} y2={quadCenterY + quadScaleY} stroke="#ECEBE5" strokeWidth="1" strokeDasharray="4 4" />
              {[0.25, 0.5, 0.75, 1.0].map((f, idx) => {
                const gx = sinStartX + f * sinWidth;
                const labels = ['π/2', 'π', '3π/2', '2π'];
                return (
                  <g key={f}>
                    <line x1={gx} y1={quadCenterY - quadScaleY * 1.25} x2={gx} y2={quadCenterY + quadScaleY * 1.25} stroke="#F1F0EA" strokeWidth="1" />
                    <text x={gx} y={quadCenterY + quadScaleY * 1.48} fill="#64748B" fontSize="10" fontFamily="monospace" textAnchor="middle">
                      {labels[idx]}
                    </text>
                  </g>
                );
              })}

              <line x1={sinStartX} y1={quadCenterY - quadScaleY * 1.3} x2={sinStartX} y2={quadCenterY + quadScaleY * 1.3} stroke="#949C99" strokeWidth="1.4" />
              <line
                x1={sinStartX - 10}
                y1={quadCenterY}
                x2={sinStartX + sinWidth + 16}
                y2={quadCenterY}
                stroke="#949C99"
                strokeWidth="1.4"
                markerEnd={`url(#${arrowMarkerId}-axis)`}
              />
              <text x={sinStartX + sinWidth + 22} y={quadCenterY + 4} fill="#475569" fontSize="12" fontWeight="700">
                θ
              </text>

              {/* Ghost & Active Superimposed cos(θ) and sin(θ) Waves */}
              <path d={quadCosFullPath} fill="none" stroke="#E2E6F3" strokeWidth="1.8" />
              <path d={quadSinFullPath} fill="none" stroke="#F2E2E3" strokeWidth="1.8" />
              {quadCosProgPath && (
                <path d={quadCosProgPath} fill="none" stroke="#3B5BA5" strokeWidth="2.8" strokeLinecap="round" />
              )}
              {quadSinProgPath && (
                <path d={quadSinProgPath} fill="none" stroke="#BA4349" strokeWidth="2.8" strokeLinecap="round" />
              )}

              {/* Vertical Phase-Sync Cursor Linking Top-Right sin(θ) to Bottom-Right */}
              {showProjections && (
                <line
                  x1={activeSinX}
                  y1={py}
                  x2={activeSinX}
                  y2={Math.max(activeQuadCosY, activeQuadSinY, quadCenterY)}
                  stroke="#94A3B8"
                  strokeWidth="1.4"
                  strokeDasharray="4 4"
                />
              )}

              <circle cx={activeSinX} cy={activeQuadCosY} r="4.8" fill="#3B5BA5" stroke="#FFFFFF" strokeWidth="1.8" />
              <circle cx={activeSinX} cy={activeQuadSinY} r="4.8" fill="#BA4349" stroke="#FFFFFF" strokeWidth="1.8" />

              {/* Bottom Formula Summary Strip inside Quadrant 4 */}
              <rect x="416" y="604" width="500" height="28" rx="8" fill="#F8FAFC" stroke="#E2E8F0" />
              <text x="666" y="622" fill="#0F172A" fontSize="11.5" fontFamily="monospace" fontWeight="700" textAnchor="middle">
                e^(i·{displayTheta.toFixed(2)}) = ({reVal >= 0 ? `+${reVal.toFixed(3)}` : reVal.toFixed(3)}) + i·({imVal >= 0 ? `+${imVal.toFixed(3)}` : imVal.toFixed(3)})   |   |e^(iθ)| = {amplitude.toFixed(2)}
              </text>

              {showProjections && (
                <>
                  <line
                    x1={px}
                    y1={py}
                    x2={activeSinX}
                    y2={py}
                    stroke="#BA4349"
                    strokeWidth="2.4"
                    strokeDasharray="7 5"
                  />
                  <line
                    x1={px}
                    y1={py}
                    x2={px}
                    y2={activeCosY}
                    stroke="#3B5BA5"
                    strokeWidth="2.4"
                    strokeDasharray="7 5"
                  />
                </>
              )}

              {/* Active Tip Markers */}
              <circle cx={px} cy={py} r="6.5" fill="#0369A1" stroke="#FFFFFF" strokeWidth="2.2" />
              <circle cx={activeSinX} cy={py} r="6" fill="#BA4349" stroke="#FFFFFF" strokeWidth="2" />
              <circle cx={px} cy={activeCosY} r="6" fill="#3B5BA5" stroke="#FFFFFF" strokeWidth="2" />
            </svg>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 3D EULER'S FORMULA VISUALIZATION                                          */}
      {/* ========================================================================= */}
      {(viewMode === '3d-corkscrew' || viewMode === 'both') && (
        <div className="space-y-4">
          <ThreeEulerCorkscrew
            amplitude={amplitude}
            omega={omega}
            phaseDeg={phaseDeg}
            currentAngle={currentAngle}
            isRunning={globalRunning && isLocalPlaying}
            simSpeed={simSpeed}
            onTogglePlay={() => {
              setHighlightPi(false);
              setIsLocalPlaying((prev) => !prev);
            }}
            onSetPlaying={setIsLocalPlaying}
            onAngleChange={(ang) => {
              setHighlightPi(false);
              handleSetAngle(ang);
            }}
            onResetAngle={handleResetAngle}
          />
        </div>
      )}

      {/* PARAMETER ADJUSTMENT CONTROLS */}
      <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-5 sm:p-6 shadow-[var(--shadow-sm)]">
        <div className="flex items-center gap-2 mb-4 pb-3 border-b border-[var(--border)]">
          <Sliders className="w-4 h-4 text-[var(--action)]" />
          <h4 className="font-bold text-sm text-[var(--ink)]">
            Interactive Signal &amp; Phasor Parameters
          </h4>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {/* Amplitude Slider */}
          <div className="space-y-2 bg-[var(--raised)] p-3.5 rounded-xl border border-[var(--border)]">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-[var(--ink)]">
                Amplitude <KatexMath math="A" />
              </span>
              <span className="font-mono tabular-nums font-extrabold text-[var(--ink)] bg-[var(--panel)] px-2 py-0.5 rounded border border-[var(--border)]">
                {amplitude.toFixed(2)}
              </span>
            </div>
            <input
              type="range"
              data-ai="amplitude"
              min="0.2"
              max="1.5"
              step="0.05"
              value={amplitude}
              onChange={(e) => setAmplitude(parseFloat(e.target.value))}
              className="studio-slider"
            />
            <div className="flex justify-between text-[10px] text-[var(--muted)] font-mono">
              <span>0.2</span>
              <span>1.0 (Unit)</span>
              <span>1.5</span>
            </div>
          </div>

          {/* Angular Frequency Slider */}
          <div className="space-y-2 bg-[var(--raised)] p-3.5 rounded-xl border border-[var(--border)]">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-[var(--ink)]">
                Angular Speed <KatexMath math="\omega_0" /> (rad/s)
              </span>
              <span className="font-mono tabular-nums font-extrabold text-[var(--ink)] bg-[var(--panel)] px-2 py-0.5 rounded border border-[var(--border)]">
                {omega.toFixed(2)}
              </span>
            </div>
            <input
              type="range"
              data-ai="angular speed" data-unit="rad/s"
              min="0.2"
              max="4.0"
              step="0.1"
              value={omega}
              onChange={(e) => setOmega(parseFloat(e.target.value))}
              className="studio-slider"
            />
            <div className="flex justify-between text-[10px] text-[var(--muted)] font-mono">
              <span>0.2 rad/s</span>
              <span>1.4 rad/s</span>
              <span>4.0 rad/s</span>
            </div>
          </div>

          {/* Initial Phase Slider */}
          <div className="space-y-2 bg-[var(--raised)] p-3.5 rounded-xl border border-[var(--border)]">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-[var(--ink)]">
                Phase Offset <KatexMath math="\phi_0" />
              </span>
              <span className="font-mono tabular-nums font-extrabold text-[var(--ink)] bg-[var(--panel)] px-2 py-0.5 rounded border border-[var(--border)]">
                {phaseDeg}°
              </span>
            </div>
            <input
              type="range"
              data-ai="phase offset" data-unit="°"
              min="-180"
              max="180"
              step="5"
              value={phaseDeg}
              onChange={(e) => setPhaseDeg(parseInt(e.target.value, 10))}
              className="studio-slider"
            />
            <div className="flex justify-between text-[10px] text-[var(--muted)] font-mono">
              <span>-180°</span>
              <span>0°</span>
              <span>+180°</span>
            </div>
          </div>

          {/* Instantaneous Angle & Fast Presets */}
          <div className="space-y-2 bg-[var(--raised)] p-3.5 rounded-xl border border-[var(--border)] flex flex-col justify-between">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-[var(--ink)]">Swept Angle θ</span>
              <span className="font-mono tabular-nums font-extrabold text-[var(--action)] bg-[var(--panel)] px-2.5 py-0.5 rounded border border-[var(--border)]">
                {displayTheta.toFixed(2)} rad
              </span>
            </div>

            <div className="grid grid-cols-4 gap-1.5 pt-1">
              {[
                { label: '0', val: 0 },
                { label: 'π/2', val: Math.PI / 2 },
                { label: 'π', val: Math.PI },
                { label: '3π/2', val: (3 * Math.PI) / 2 },
              ].map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    setIsLocalPlaying(false);
                    setHighlightPi(preset.label === 'π');
                    handleSetAngle(preset.val);
                  }}
                  className="py-1 rounded-md border border-[var(--border)] bg-[var(--panel)] hover:opacity-90 text-[var(--ink)] font-mono font-bold text-xs transition-colors whitespace-nowrap cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <div className="text-[10px] text-[var(--muted)] font-mono text-center">
              Period <KatexMath math="T_0 = \frac{2\pi}{\omega_0}" /> = {((2 * Math.PI) / omega).toFixed(2)}s
            </div>
          </div>
        </div>
      </div>

      <ExplanationToggle title="Single-Circle Geometric Meaning of Euler's Formula">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs leading-relaxed text-[var(--muted)]">
          <div className="bg-[var(--raised)] p-4 rounded-xl border border-[var(--border)] space-y-2">
            <span className="font-bold text-[var(--ink)] block text-xs">
              1. One Rotating Complex Phasor
            </span>
            <p className="text-[var(--muted)]">
              A single vector <KatexMath math="A e^{i\theta}" /> rotates counter-clockwise inside the complex unit circle. Its tip coordinates simultaneously define both <KatexMath math="\cos\theta" /> and <KatexMath math="\sin\theta" />.
            </p>
            <div className="font-mono text-[var(--ink)] bg-[var(--panel)] p-2 rounded border border-[var(--border)] text-center font-bold">
              <KatexMath math="e^{i\theta} = \cos\theta + i\sin\theta" />
            </div>
          </div>

          <div className="bg-[var(--raised)] p-4 rounded-xl border border-[var(--border)] space-y-2">
            <span className="font-bold text-[var(--ink)] block text-xs">
              2. Downward Projection: cos θ (Real)
            </span>
            <p className="text-[var(--muted)]">
              Dropping a vertical blue projection line straight down from the circle&apos;s phasor tip tracks its horizontal <KatexMath math="\text{Re}" /> coordinate, generating <KatexMath math="A\cos\theta" /> as <KatexMath math="\theta" /> advances downward.
            </p>
          </div>

          <div className="bg-[var(--raised)] p-4 rounded-xl border border-[var(--border)] space-y-2">
            <span className="font-bold text-[var(--ink)] block text-xs">
              3. Rightward Projection: sin θ (Imaginary)
            </span>
            <p className="text-[var(--muted)]">
              Extending a horizontal red projection line straight right from the exact same phasor tip tracks its vertical <KatexMath math="\text{Im}" /> coordinate, generating <KatexMath math="A\sin\theta" /> as <KatexMath math="\theta" /> advances rightward.
            </p>
          </div>
        </div>
      </ExplanationToggle>
    </div>
  );
}
