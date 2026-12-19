import React, { useRef, useEffect, useState } from 'react';
import { ZoomIn, ZoomOut, RotateCcw, Download, Eye, EyeOff } from 'lucide-react';
import { useSimulation } from '../context/SimulationContext';
import { getPlotThemeTokens, normalizeCanvasTraceColor } from '../../../plot-theme';

export interface TraceData {
  id: string;
  name: string;
  color: string;
  data: number[];
  lineDash?: number[];
  visible?: boolean;
  lineWidth?: number;
}

interface ScopeProps {
  title?: string;
  t: number[];
  traces: TraceData[];
  yLabel?: string;
  xLabel?: string;
  xUnitMultiplier?: number;
  height?: number;
  autoScaleY?: boolean;
  fixedYRange?: [number, number];
  showGrid?: boolean;
}

export const ScientificScopeCanvas: React.FC<ScopeProps> = ({
  title,
  t,
  traces,
  yLabel = 'Amplitude (V)',
  xLabel = 'Time (ms)',
  xUnitMultiplier = 1000,
  height = 240,
  autoScaleY = true,
  fixedYRange = [-5, 5],
  showGrid = true,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const { isSimulating, animTime, frame } = useSimulation();
  const [zoomLevel, setZoomLevel] = useState<number>(1);
  const [containerWidth, setContainerWidth] = useState<number>(600);
  const [themeTick, setThemeTick] = useState<number>(0);
  const [hoverInfo, setHoverInfo] = useState<{
    x: number;
    y: number;
    tVal: number;
    vals: { name: string; val: number; color: string }[];
  } | null>(null);
  const [traceVisibility, setTraceVisibility] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const onThemeChange = () => setThemeTick((v) => v + 1);
    window.addEventListener('openee-theme-change', onThemeChange);
    return () => window.removeEventListener('openee-theme-change', onThemeChange);
  }, []);

  useEffect(() => {
    setTraceVisibility((prev) => {
      const next: Record<string, boolean> = {};
      let changed = Object.keys(prev).length !== traces.length;
      traces.forEach((tr) => {
        const val = prev[tr.id] !== undefined ? prev[tr.id]! : tr.visible !== false;
        if (prev[tr.id] !== val) changed = true;
        next[tr.id] = val;
      });
      return changed ? next : prev;
    });
  }, [traces]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.contentRect.width > 0) {
          setContainerWidth(entry.contentRect.width);
        }
      }
    });
    ro.observe(canvas);
    return () => ro.disconnect();
  }, []);

  const toggleTrace = (id: string) => {
    setTraceVisibility((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !t || t.length === 0) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const theme = getPlotThemeTokens();
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const width = rect.width || containerWidth;
    const canvasHeight = height;

    canvas.width = width * dpr;
    canvas.height = canvasHeight * dpr;
    ctx.scale(dpr, dpr);

    const padLeft = 72;
    const padRight = 20;
    const padTop = 20;
    const padBottom = 46;

    const plotW = Math.max(10, width - padLeft - padRight);
    const plotH = Math.max(10, canvasHeight - padTop - padBottom);

    ctx.fillStyle = theme.panel;
    ctx.fillRect(0, 0, width, canvasHeight);

    ctx.fillStyle = theme.plotBg;
    ctx.fillRect(padLeft, padTop, plotW, plotH);

    let minY = fixedYRange[0];
    let maxY = fixedYRange[1];

    if (autoScaleY) {
      let dataMin = Infinity;
      let dataMax = -Infinity;
      traces.forEach((tr) => {
        if (traceVisibility[tr.id] === false) return;
        for (let i = 0; i < tr.data.length; i++) {
          const v = tr.data[i]!;
          if (!isNaN(v) && isFinite(v)) {
            if (v < dataMin) dataMin = v;
            if (v > dataMax) dataMax = v;
          }
        }
      });
      if (dataMin !== Infinity && dataMax !== -Infinity) {
        const span = Math.max(0.5, dataMax - dataMin);
        const margin = span * 0.14;
        minY = dataMin - margin;
        maxY = dataMax + margin;
      }
    }

    if (maxY <= minY) {
      maxY = minY + 1;
    }

    const totalT = (t[t.length - 1]! - t[0]!) / zoomLevel;
    const tMin = t[0]!;
    const tMax = tMin + totalT;

    const getX = (timeVal: number) => padLeft + ((timeVal - tMin) / (tMax - tMin || 1)) * plotW;
    const getY = (val: number) => padTop + plotH - ((val - minY) / (maxY - minY)) * plotH;

    if (showGrid) {
      ctx.strokeStyle = theme.plotGrid;
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);

      const ySteps = 4;
      ctx.fillStyle = theme.plotLabel;
      ctx.font = '10px "JetBrains Mono", monospace';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';

      for (let i = 0; i <= ySteps; i++) {
        const yVal = minY + (i / ySteps) * (maxY - minY);
        const yPixel = getY(yVal);
        ctx.beginPath();
        ctx.moveTo(padLeft, yPixel);
        ctx.lineTo(padLeft + plotW, yPixel);
        ctx.stroke();
        ctx.fillText(yVal.toFixed(1), padLeft - 8, yPixel);
      }

      const xSteps = 6;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';

      for (let i = 0; i <= xSteps; i++) {
        const tVal = tMin + (i / xSteps) * (tMax - tMin);
        const xPixel = getX(tVal);
        ctx.beginPath();
        ctx.moveTo(xPixel, padTop);
        ctx.lineTo(xPixel, padTop + plotH);
        ctx.stroke();

        const scaled = tVal * xUnitMultiplier;
        ctx.fillText(scaled.toFixed(2), xPixel, padTop + plotH + 6);
      }

      if (minY <= 0 && maxY >= 0) {
        const zeroY = getY(0);
        ctx.setLineDash([]);
        ctx.strokeStyle = theme.plotAxis;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(padLeft, zeroY);
        ctx.lineTo(padLeft + plotW, zeroY);
        ctx.stroke();
      }
    }

    ctx.setLineDash([]);
    ctx.strokeStyle = theme.border;
    ctx.lineWidth = 1;
    ctx.strokeRect(padLeft, padTop, plotW, plotH);

    ctx.save();
    ctx.beginPath();
    ctx.rect(padLeft, padTop, plotW, plotH);
    ctx.clip();

    traces.forEach((tr, trIdx) => {
      if (traceVisibility[tr.id] === false) return;
      if (!tr.data || tr.data.length === 0) return;

      ctx.beginPath();
      ctx.strokeStyle = normalizeCanvasTraceColor(tr.color, trIdx, theme);
      ctx.lineWidth = tr.lineWidth ?? (tr.lineDash ? 1.6 : 1.9);
      ctx.setLineDash(tr.lineDash || []);

      let started = false;
      const count = Math.min(t.length, tr.data.length);

      for (let i = 0; i < count; i++) {
        const curT = t[i]!;
        if (curT > tMax) break;
        const xPix = getX(curT);
        const yPix = getY(tr.data[i]!);

        if (!started) {
          ctx.moveTo(xPix, yPix);
          started = true;
        } else {
          ctx.lineTo(xPix, yPix);
        }
      }
      ctx.stroke();
    });

    if (hoverInfo && hoverInfo.x >= padLeft && hoverInfo.x <= padLeft + plotW) {
      ctx.strokeStyle = theme.action;
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(hoverInfo.x, padTop);
      ctx.lineTo(hoverInfo.x, padTop + plotH);
      ctx.stroke();
    }

    ctx.restore();

    ctx.fillStyle = theme.plotLabel;
    ctx.font = '500 10.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText(xLabel, padLeft + plotW / 2, canvasHeight - 6);

    ctx.save();
    ctx.translate(16, padTop + plotH / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(yLabel, 0, 0);
    ctx.restore();
  }, [
    t,
    traces,
    height,
    zoomLevel,
    autoScaleY,
    fixedYRange,
    showGrid,
    traceVisibility,
    hoverInfo,
    isSimulating,
    animTime,
    frame,
    containerWidth,
    xLabel,
    yLabel,
    xUnitMultiplier,
    themeTick,
  ]);

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas || !t || t.length === 0) return;

    const theme = getPlotThemeTokens();
    const rect = canvas.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;

    const padLeft = 72;
    const padRight = 20;
    const plotW = rect.width - padLeft - padRight;

    if (mouseX >= padLeft && mouseX <= padLeft + plotW) {
      const totalT = (t[t.length - 1]! - t[0]!) / zoomLevel;
      const fraction = (mouseX - padLeft) / plotW;
      const tVal = t[0]! + fraction * totalT;

      const idx = Math.min(
        t.length - 1,
        Math.max(0, Math.floor(((tVal - t[0]!) / (t[t.length - 1]! - t[0]! || 1)) * t.length))
      );

      const vals = traces
        .filter((tr) => traceVisibility[tr.id] !== false)
        .map((tr, trIdx) => ({
          name: tr.name,
          val: tr.data[idx] !== undefined ? tr.data[idx] : 0,
          color: normalizeCanvasTraceColor(tr.color, trIdx, theme),
        }));

      setHoverInfo({
        x: mouseX,
        y: mouseY,
        tVal,
        vals,
      });
    } else {
      setHoverInfo(null);
    }
  };

  const handleExportPNG = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement('a');
    link.download = `${title ? title.toLowerCase().replace(/[^a-z0-9]/g, '-') : 'modulab-scope'}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  };

  const theme = getPlotThemeTokens();

  return (
    <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-3.5 relative">
      {/* Compact Scope Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5 pb-2 border-b border-[var(--border)]">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          {title && <h3 className="text-xs font-bold text-[var(--ink)] whitespace-nowrap">{title}</h3>}
          <div className="flex flex-wrap items-center gap-1.5">
            {traces.map((tr, trIdx) => {
              const isVisible = traceVisibility[tr.id] !== false;
              const trCol = normalizeCanvasTraceColor(tr.color, trIdx, theme);
              return (
                <button
                  key={tr.id}
                  type="button"
                  onClick={() => toggleTrace(tr.id)}
                  className={`flex items-center gap-1.5 px-2 py-0.5 text-[11px] rounded border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    isVisible
                      ? 'bg-[var(--panel)] border-[var(--action)]/40 text-[var(--ink)] font-medium'
                      : 'bg-[var(--raised)] border-[var(--border)] text-[var(--muted)] opacity-60'
                  }`}
                  title={`Toggle ${tr.name}`}
                >
                  <span
                    className="w-2.5 h-0.5 inline-block shrink-0"
                    style={{ backgroundColor: trCol }}
                  />
                  <span>{tr.name}</span>
                  {isVisible ? <Eye className="w-2.5 h-2.5" /> : <EyeOff className="w-2.5 h-2.5" />}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <span className="text-[11px] font-mono text-[var(--muted)] mr-1 tabular-nums">
            {zoomLevel.toFixed(1)}x
          </span>
          <div className="flex items-center gap-0.5 bg-[var(--raised)] p-0.5 rounded-lg border border-[var(--border)]">
            <button
              type="button"
              onClick={() => setZoomLevel((z) => Math.min(z * 1.5, 10))}
              className="p-1 text-[var(--muted)] hover:text-[var(--action)] hover:bg-[var(--panel)] rounded transition-colors cursor-pointer"
              title="Zoom in Time"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoomLevel((z) => Math.max(z / 1.5, 1))}
              className="p-1 text-[var(--muted)] hover:text-[var(--action)] hover:bg-[var(--panel)] rounded transition-colors cursor-pointer"
              title="Zoom out Time"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoomLevel(1)}
              className="p-1 text-[var(--muted)] hover:text-[var(--action)] hover:bg-[var(--panel)] rounded transition-colors cursor-pointer"
              title="Reset Zoom"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleExportPNG}
              className="p-1 text-[var(--muted)] hover:text-[var(--action)] hover:bg-[var(--panel)] rounded transition-colors cursor-pointer"
              title="Export Snapshot PNG"
            >
              <Download className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Canvas Container */}
      <div className="relative w-full overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--plot-bg)]">
        <canvas
          ref={canvasRef}
          style={{ width: '100%', height: `${height}px` }}
          onMouseMove={handleMouseMove}
          onMouseLeave={() => setHoverInfo(null)}
          className="cursor-crosshair block no-dark-invert"
        />

        {hoverInfo && (
          <div
            className="absolute top-2 pointer-events-none bg-[var(--panel)] border border-[var(--border-strong)] shadow-md rounded-md p-2 text-[11px] font-mono z-20 tabular-nums"
            style={{
              left: Math.min(hoverInfo.x + 12, (canvasRef.current?.clientWidth || 300) - 185),
            }}
          >
            <div className="text-[var(--action-text)] font-semibold mb-1">
              {(hoverInfo.tVal * xUnitMultiplier).toFixed(3)} {xUnitMultiplier === 1000 ? 'ms' : 's'}
            </div>
            {hoverInfo.vals.map((v, i) => (
              <div key={i} className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-1 text-[var(--muted)]">
                  <span className="w-2.5 h-0.5 inline-block" style={{ backgroundColor: v.color }} />
                  {v.name}:
                </span>
                <span className="font-semibold text-[var(--ink)]">{v.val.toFixed(3)} V</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
