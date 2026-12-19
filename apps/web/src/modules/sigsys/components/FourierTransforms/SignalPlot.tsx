/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState, useRef, useCallback } from 'react';
import {
  ZoomIn,
  ZoomOut,
  ArrowLeft,
  ArrowRight,
  RotateCcw,
  Maximize2,
  Crosshair,
  Sliders,
} from 'lucide-react';

interface SignalPlotProps {
  xValues: number[];
  yValues: number[];
  secondaryYValues?: number[];
  xLabel?: string;
  yLabel?: string;
  title?: string;
  subtitle?: string;
  color?: string;
  secondaryColor?: string;
  legendPrimary?: string;
  legendSecondary?: string;
  isDiscrete?: boolean;
  highlightIndex?: number;
  height?: number;
  yDomain?: [number, number];
  simTime?: number; // animated simulation time cursor
  showControls?: boolean;
  onRangeChange?: (xMin: number, xMax: number) => void;
  latexExpression?: string;
}

export default function SignalPlot({
  xValues,
  yValues,
  secondaryYValues,
  xLabel = 't',
  yLabel = 'x(t)',
  title,
  subtitle,
  color = '#2563EB', // Desmos-like vibrant royal blue
  secondaryColor = '#DC2626', // Desmos red
  legendPrimary = 'Signal',
  legendSecondary = 'Reconstructed',
  isDiscrete = false,
  height = 220,
  yDomain,
  simTime,
  showControls = true,
  latexExpression,
}: SignalPlotProps) {
  // Desmos pan and zoom state
  const [zoomLevel, setZoomLevel] = useState<number>(1.0);
  const [panOffsetX, setPanOffsetX] = useState<number>(0.0);
  const [panOffsetY, setPanOffsetY] = useState<number>(0.0);
  const [hoverData, setHoverData] = useState<{
    x: number;
    y: number;
    secY?: number;
    svgX: number;
    svgY: number;
  } | null>(null);

  // Dragging / Panning refs
  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef<{ clientX: number; clientY: number; initPanX: number; initPanY: number } | null>(null);

  const baseMinX = xValues.length > 0 ? xValues[0] : 0;
  const baseMaxX = xValues.length > 0 ? xValues[xValues.length - 1] : 1;
  const baseSpanX = Math.max(1e-4, baseMaxX! - baseMinX!);

  // Compute active view window with Desmos zoom & pan
  const { viewMinX, viewMaxX, minY, maxY, svgWidth, svgHeight, padding } = useMemo(() => {
    const w = 680;
    const h = height;
    const p = { top: 22, right: 30, bottom: 32, left: 52 };

    if (xValues.length === 0 || yValues.length === 0) {
      return { viewMinX: 0, viewMaxX: 1, minY: -1, maxY: 1, svgWidth: w, svgHeight: h, padding: p };
    }

    const currentSpanX = baseSpanX / zoomLevel;
    const centerX = (baseMinX! + baseMaxX!) / 2 + panOffsetX * baseSpanX;
    const vMinX = centerX - currentSpanX / 2;
    const vMaxX = centerX + currentSpanX / 2;

    let calcMinY = Infinity;
    let calcMaxY = -Infinity;

    for (let i = 0; i < yValues.length; i++) {
      if (yValues[i]! < calcMinY) calcMinY = yValues[i]!;
      if (yValues[i]! > calcMaxY) calcMaxY = yValues[i]!;
      if (secondaryYValues && secondaryYValues[i] !== undefined) {
        if (secondaryYValues[i]! < calcMinY) calcMinY = secondaryYValues[i]!;
        if (secondaryYValues[i]! > calcMaxY) calcMaxY = secondaryYValues[i]!;
      }
    }

    if (yDomain) {
      calcMinY = yDomain[0];
      calcMaxY = yDomain[1];
    } else {
      const margin = Math.max(0.2, (calcMaxY - calcMinY) * 0.16);
      calcMinY -= margin;
      calcMaxY += margin;
      if (Math.abs(calcMaxY - calcMinY) < 1e-4) {
        calcMinY -= 1;
        calcMaxY += 1;
      }
    }

    const spanY = (calcMaxY - calcMinY) / zoomLevel;
    const centerY = (calcMinY + calcMaxY) / 2 + panOffsetY * (calcMaxY - calcMinY);

    return {
      viewMinX: vMinX,
      viewMaxX: vMaxX,
      minY: centerY - spanY / 2,
      maxY: centerY + spanY / 2,
      svgWidth: w,
      svgHeight: h,
      padding: p,
    };
  }, [xValues, yValues, secondaryYValues, height, yDomain, zoomLevel, panOffsetX, panOffsetY, baseSpanX, baseMinX, baseMaxX]);

  const mapX = useCallback(
    (x: number) => {
      if (viewMaxX === viewMinX) return padding.left;
      return padding.left + ((x - viewMinX) / (viewMaxX - viewMinX)) * (svgWidth - padding.left - padding.right);
    },
    [viewMinX, viewMaxX, svgWidth, padding]
  );

  const mapY = useCallback(
    (y: number) => {
      if (maxY === minY) return svgHeight / 2;
      return svgHeight - padding.bottom - ((y - minY) / (maxY - minY)) * (svgHeight - padding.top - padding.bottom);
    },
    [minY, maxY, svgHeight, padding]
  );

  const zeroY = mapY(0);
  const zeroX = mapX(0);

  // Continuous curve paths
  const primaryPath = useMemo(() => {
    if (xValues.length === 0) return '';
    let started = false;
    let path = '';
    for (let i = 0; i < xValues.length; i++) {
      const x = xValues[i]!;
      if (x >= viewMinX - baseSpanX * 0.2 && x <= viewMaxX + baseSpanX * 0.2) {
        const sx = mapX(x);
        const sy = mapY(yValues[i]!);
        if (!started) {
          path += `M ${sx.toFixed(1)} ${sy.toFixed(1)}`;
          started = true;
        } else {
          path += ` L ${sx.toFixed(1)} ${sy.toFixed(1)}`;
        }
      }
    }
    return path;
  }, [xValues, yValues, viewMinX, viewMaxX, mapX, mapY, baseSpanX]);

  const secondaryPath = useMemo(() => {
    if (!secondaryYValues || secondaryYValues.length === 0) return '';
    let started = false;
    let path = '';
    for (let i = 0; i < xValues.length; i++) {
      const x = xValues[i]!;
      if (x >= viewMinX - baseSpanX * 0.2 && x <= viewMaxX + baseSpanX * 0.2) {
        const sx = mapX(x);
        const sy = mapY(secondaryYValues[i]!);
        if (!started) {
          path += `M ${sx.toFixed(1)} ${sy.toFixed(1)}`;
          started = true;
        } else {
          path += ` L ${sx.toFixed(1)} ${sy.toFixed(1)}`;
        }
      }
    }
    return path;
  }, [xValues, secondaryYValues, viewMinX, viewMaxX, mapX, mapY, baseSpanX]);

  // Desmos-style smart grid ticks (Major and Minor)
  const { majorXTicks, minorXTicks, majorYTicks, minorYTicks } = useMemo(() => {
    const xSpan = viewMaxX - viewMinX;
    let xStep = 1;
    if (xSpan > 10) xStep = 2;
    else if (xSpan > 4) xStep = 1;
    else if (xSpan > 1.8) xStep = 0.5;
    else if (xSpan > 0.8) xStep = 0.25;
    else xStep = 0.1;

    const majorX: number[] = [];
    const minorX: number[] = [];
    const startX = Math.floor(viewMinX / xStep) * xStep;
    for (let v = startX; v <= viewMaxX + xStep; v += xStep) {
      if (v >= viewMinX && v <= viewMaxX) majorX.push(v);
      const half = v + xStep / 2;
      if (half >= viewMinX && half <= viewMaxX) minorX.push(half);
    }

    const ySpan = maxY - minY;
    let yStep = 1;
    if (ySpan > 10) yStep = 2;
    else if (ySpan > 4) yStep = 1;
    else if (ySpan > 1.5) yStep = 0.5;
    else if (ySpan > 0.6) yStep = 0.25;
    else yStep = 0.1;

    const majorY: number[] = [];
    const minorY: number[] = [];
    const startY = Math.floor(minY / yStep) * yStep;
    for (let v = startY; v <= maxY + yStep; v += yStep) {
      if (v >= minY && v <= maxY) majorY.push(v);
      const half = v + yStep / 2;
      if (half >= minY && half <= maxY) minorY.push(half);
    }

    return {
      majorXTicks: majorX,
      minorXTicks: minorX,
      majorYTicks: majorY,
      minorYTicks: minorY,
    };
  }, [viewMinX, viewMaxX, minY, maxY]);

  // Animated sweep cursor line
  const animCursorX = useMemo(() => {
    if (simTime === undefined) return null;
    const span = viewMaxX - viewMinX;
    if (span <= 0) return null;
    const rel = (((simTime - viewMinX) % span) + span) % span;
    const tSweep = viewMinX + rel;
    return mapX(tSweep);
  }, [simTime, viewMinX, viewMaxX, mapX]);

  // Zoom / Pan handlers
  const handleZoomIn = () => setZoomLevel((z) => Math.min(10.0, z * 1.35));
  const handleZoomOut = () => setZoomLevel((z) => Math.max(0.3, z / 1.35));
  const handleResetView = () => {
    setZoomLevel(1.0);
    setPanOffsetX(0.0);
    setPanOffsetY(0.0);
  };

  // Direct mouse drag for Desmos-like interactive canvas panning
  const handleMouseDown = (e: React.MouseEvent<SVGSVGElement>) => {
    setIsDragging(true);
    dragStartRef.current = {
      clientX: e.clientX,
      clientY: e.clientY,
      initPanX: panOffsetX,
      initPanY: panOffsetY,
    };
  };

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();

    if (isDragging && dragStartRef.current) {
      const dx = e.clientX - dragStartRef.current.clientX;
      const dy = e.clientY - dragStartRef.current.clientY;
      const xFactor = (baseSpanX / zoomLevel) / rect.width;
      const yFactor = ((maxY - minY) / zoomLevel) / rect.height;

      setPanOffsetX(dragStartRef.current.initPanX - dx * xFactor * 0.08);
      setPanOffsetY(dragStartRef.current.initPanY + dy * yFactor * 0.08);
      return;
    }

    // Coordinate hover snapping
    const mouseSvgX = ((e.clientX - rect.left) / rect.width) * svgWidth;
    if (mouseSvgX >= padding.left && mouseSvgX <= svgWidth - padding.right) {
      const ratio = (mouseSvgX - padding.left) / (svgWidth - padding.left - padding.right);
      const dataX = viewMinX + ratio * (viewMaxX - viewMinX);

      let closestIdx = 0;
      let minDiff = Infinity;
      for (let i = 0; i < xValues.length; i++) {
        const diff = Math.abs(xValues[i]! - dataX);
        if (diff < minDiff) {
          minDiff = diff;
          closestIdx = i;
        }
      }

      setHoverData({
        x: xValues[closestIdx] ?? dataX,
        y: yValues[closestIdx] ?? 0,
        ...(secondaryYValues ? { secY: secondaryYValues[closestIdx]! } : {}),
        svgX: mouseSvgX,
        svgY: mapY(yValues[closestIdx] ?? 0),
      });
    }
  };

  const handleMouseUp = () => {
    setIsDragging(false);
    dragStartRef.current = null;
  };

  // Wheel zoom centered on cursor
  const handleWheel = (e: React.WheelEvent<SVGSVGElement>) => {
    e.preventDefault();
    if (e.deltaY < 0) {
      setZoomLevel((z) => Math.min(10.0, z * 1.15));
    } else {
      setZoomLevel((z) => Math.max(0.3, z / 1.15));
    }
  };

  const isDefaultPrimary =
    !color ||
    ['#2563eb', '#0284c7', '#0369a1', '#0ea5e9', '#38bdf8', '#7045b8'].includes(color.trim().toLowerCase());
  const isDefaultSecondary =
    !secondaryColor || ['#dc2626', '#ef4444', '#e11d48'].includes(secondaryColor.trim().toLowerCase());
  const resolvedPrimaryColor = isDefaultPrimary ? 'var(--plot-trace)' : color;
  const resolvedSecondaryColor = isDefaultSecondary ? 'var(--ink-secondary)' : secondaryColor;

  return (
    <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-3 sm:p-4 flex flex-col justify-between select-none">
      {/* Top Header: Badges, Legends, and Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-2">
          {title && <h4 className="text-xs font-semibold text-[var(--ink)]">{title}</h4>}
          {subtitle && (
            <span className="text-[11px] text-[var(--muted)] font-mono tabular-nums hidden sm:inline">
              {subtitle}
            </span>
          )}
        </div>

        <div className="flex items-center gap-3">
          {/* Curve Legend */}
          <div className="flex items-center gap-2.5 text-[11px] font-mono tabular-nums">
            <div className="flex items-center gap-1.5 bg-[var(--raised)] px-2 py-0.5 rounded-full border border-[var(--border)]">
              <span
                className="w-2.5 h-2.5 rounded-full inline-block"
                style={{ backgroundColor: resolvedPrimaryColor }}
              />
              <span className="font-semibold text-[var(--ink)]">{legendPrimary}</span>
            </div>
            {secondaryYValues && (
              <div className="flex items-center gap-1.5 bg-[var(--raised)] px-2 py-0.5 rounded-full border border-[var(--border)]">
                <span
                  className="w-2.5 h-2.5 rounded-full inline-block"
                  style={{ backgroundColor: resolvedSecondaryColor }}
                />
                <span className="font-semibold text-[var(--ink)]">{legendSecondary}</span>
              </div>
            )}
          </div>

          {/* Zoom and Pan Toolbar */}
          {showControls && (
            <div className="flex items-center gap-0.5 p-0.5 rounded-lg border border-[var(--border)] bg-[var(--raised)] text-[var(--muted)]">
              <button
                type="button"
                onClick={handleZoomIn}
                title="Zoom In (+)"
                className="p-1 hover:bg-[var(--hover-tint)] hover:text-[var(--ink)] rounded transition-colors cursor-pointer"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleZoomOut}
                title="Zoom Out (-)"
                className="p-1 hover:bg-[var(--hover-tint)] hover:text-[var(--ink)] rounded transition-colors cursor-pointer"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleResetView}
                title="Reset to Origin View"
                className="p-1 hover:bg-[var(--hover-tint)] hover:text-[var(--ink)] rounded transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              {zoomLevel !== 1.0 && (
                <span className="text-[10px] font-mono tabular-nums font-semibold px-1.5 py-0.5 text-[var(--ink)] bg-[var(--panel)] rounded border border-[var(--border)]">
                  {zoomLevel.toFixed(1)}x
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      {/* SVG Canvas with Linear Grid & Dragging Capability */}
      <div className="relative w-full overflow-hidden bg-[var(--plot-bg)] rounded-lg border border-[var(--border)]">
        <svg
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          className={`no-dark-invert w-full h-auto select-none ${isDragging ? 'cursor-grabbing' : 'cursor-crosshair'}`}
          preserveAspectRatio="none"
          style={{ maxHeight: `${height}px` }}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onMouseLeave={() => {
            setIsDragging(false);
            setHoverData(null);
          }}
          onWheel={handleWheel}
        >
          {/* 1. Minor Grid Lines */}
          {minorYTicks.map((val, idx) => {
            const y = mapY(val);
            if (y < padding.top || y > svgHeight - padding.bottom) return null;
            return (
              <line
                key={`min-y-${idx}`}
                x1={padding.left}
                y1={y}
                x2={svgWidth - padding.right}
                y2={y}
                stroke="var(--plot-grid)"
                strokeWidth="0.7"
                opacity="0.65"
              />
            );
          })}
          {minorXTicks.map((val, idx) => {
            const x = mapX(val);
            if (x < padding.left || x > svgWidth - padding.right) return null;
            return (
              <line
                key={`min-x-${idx}`}
                x1={x}
                y1={padding.top}
                x2={x}
                y2={svgHeight - padding.bottom}
                stroke="var(--plot-grid)"
                strokeWidth="0.7"
                opacity="0.65"
              />
            );
          })}

          {/* 2. Major Grid Lines */}
          {majorYTicks.map((val, idx) => {
            const y = mapY(val);
            if (y < padding.top || y > svgHeight - padding.bottom) return null;
            return (
              <g key={`maj-y-${idx}`}>
                <line
                  x1={padding.left}
                  y1={y}
                  x2={svgWidth - padding.right}
                  y2={y}
                  stroke="var(--plot-grid)"
                  strokeWidth="1.1"
                />
                <text
                  x={padding.left - 6}
                  y={y + 3.5}
                  textAnchor="end"
                  fill="var(--plot-label)"
                  className="text-[9.5px] font-mono tabular-nums font-medium"
                >
                  {val.toFixed(Math.abs(val) < 0.05 ? 0 : 1)}
                </text>
              </g>
            );
          })}

          {majorXTicks.map((val, idx) => {
            const x = mapX(val);
            if (x < padding.left || x > svgWidth - padding.right) return null;
            return (
              <g key={`maj-x-${idx}`}>
                <line
                  x1={x}
                  y1={padding.top}
                  x2={x}
                  y2={svgHeight - padding.bottom}
                  stroke="var(--plot-grid)"
                  strokeWidth="1.1"
                />
                <text
                  x={x}
                  y={svgHeight - padding.bottom + 14}
                  textAnchor="middle"
                  fill="var(--plot-label)"
                  className="text-[9.5px] font-mono tabular-nums font-medium"
                >
                  {isDiscrete ? Math.round(val) : val.toFixed(Math.abs(val) < 0.05 ? 0 : 1)}
                </text>
              </g>
            );
          })}

          {/* 3. Cartesian Axes (x=0 and y=0) */}
          {zeroY >= padding.top && zeroY <= svgHeight - padding.bottom && (
            <line
              x1={padding.left}
              y1={zeroY}
              x2={svgWidth - padding.right}
              y2={zeroY}
              stroke="var(--border-strong)"
              strokeWidth="1.4"
            />
          )}
          {zeroX >= padding.left && zeroX <= svgWidth - padding.right && (
            <line
              x1={zeroX}
              y1={padding.top}
              x2={zeroX}
              y2={svgHeight - padding.bottom}
              stroke="var(--border-strong)"
              strokeWidth="1.4"
            />
          )}

          {/* 4. Primary Continuous Curve */}
          {!isDiscrete && primaryPath && (
            <path
              d={primaryPath}
              fill="none"
              stroke={resolvedPrimaryColor}
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {/* 5. Secondary Continuous Curve (Reconstruction / Target) */}
          {!isDiscrete && secondaryPath && (
            <path
              d={secondaryPath}
              fill="none"
              stroke={resolvedSecondaryColor}
              strokeWidth="1.8"
              strokeDasharray="4 3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {/* 6. Discrete Lollipop Stems if discrete mode */}
          {isDiscrete &&
            xValues.map((x, idx) => {
              const sx = mapX(x);
              const sy = mapY(yValues[idx]!);
              if (sx < padding.left || sx > svgWidth - padding.right) return null;
              return (
                <g key={`stem-${idx}`}>
                  <line
                    x1={sx}
                    y1={zeroY}
                    x2={sx}
                    y2={sy}
                    stroke={resolvedPrimaryColor}
                    strokeWidth="1.6"
                  />
                  <circle cx={sx} cy={sy} r="3" fill={resolvedPrimaryColor} />
                </g>
              );
            })}

          {/* 7. Live Simulation Time Cursor */}
          {animCursorX !== null && animCursorX >= padding.left && animCursorX <= svgWidth - padding.right && (
            <g>
              <line
                x1={animCursorX}
                y1={padding.top}
                x2={animCursorX}
                y2={svgHeight - padding.bottom}
                stroke="var(--action)"
                strokeWidth="2"
                strokeDasharray="3 3"
              />
              <circle
                cx={animCursorX}
                cy={zeroY}
                r="3.5"
                fill="var(--action)"
                stroke="var(--page)"
                strokeWidth="1.5"
              />
            </g>
          )}

          {/* 8. Snapping Cursor & Follower Dot */}
          {hoverData && (
            <g>
              <line
                x1={hoverData.svgX}
                y1={padding.top}
                x2={hoverData.svgX}
                y2={svgHeight - padding.bottom}
                stroke="var(--muted)"
                strokeWidth="1"
                strokeDasharray="3 3"
              />
              <circle
                cx={mapX(hoverData.x)}
                cy={mapY(hoverData.y)}
                r="4.5"
                fill={resolvedPrimaryColor}
                stroke="var(--page)"
                strokeWidth="1.75"
              />
              {secondaryYValues && hoverData.secY !== undefined && (
                <circle
                  cx={mapX(hoverData.x)}
                  cy={mapY(hoverData.secY)}
                  r="4"
                  fill={resolvedSecondaryColor}
                  stroke="var(--page)"
                  strokeWidth="1.5"
                />
              )}
            </g>
          )}
        </svg>

        {/* Floating Coordinate Tooltip */}
        {hoverData && (
          <div
            className="absolute z-10 pointer-events-none px-2.5 py-1 rounded-lg bg-[var(--raised)] text-[var(--ink)] text-[11px] font-mono tabular-nums border border-[var(--border-strong)] flex items-center gap-2 transform -translate-x-1/2 -translate-y-full"
            style={{
              left: `${(hoverData.svgX / svgWidth) * 100}%`,
              top: `${Math.max(28, (hoverData.svgY / svgHeight) * 100 - 8)}%`,
              boxShadow: 'var(--shadow-sm)',
            }}
          >
            <span>
              {xLabel}: <strong>{hoverData.x.toFixed(3)}</strong>
            </span>
            <span className="text-[var(--muted)]">|</span>
            <span style={{ color: resolvedPrimaryColor }}>
              {yLabel}: <strong>{hoverData.y.toFixed(3)}</strong>
            </span>
            {secondaryYValues && hoverData.secY !== undefined && (
              <>
                <span className="text-[var(--muted)]">|</span>
                <span style={{ color: resolvedSecondaryColor }}>
                  Recon: <strong>{hoverData.secY.toFixed(3)}</strong>
                </span>
              </>
            )}
          </div>
        )}

        {/* Axis Label Badges */}
        <div className="absolute bottom-1 right-2 pointer-events-none text-[10px] font-mono font-semibold text-[var(--muted)] bg-[var(--panel)]/90 px-1 rounded">
          {xLabel}
        </div>
        <div className="absolute top-1 left-2 pointer-events-none text-[10px] font-mono font-semibold text-[var(--muted)] bg-[var(--panel)]/90 px-1 rounded">
          {yLabel}
        </div>
      </div>
    </div>
  );
}
