import React, { useEffect, useRef } from 'react';
import type { FFTSpectrum } from '../modulab/dsp/types';

export interface WaveformCanvasProps {
  primary: Float32Array;
  secondary?: Float32Array | null;
  envelope?: Float32Array | null;
  primaryColor?: string;
  secondaryColor?: string;
  envelopeColor?: string;
  label?: string;
  xLabel?: string;
  yMax?: number;
  height?: number;
  compact?: boolean;
}

/**
 * Crisp high-DPI 2D oscilloscope canvas using OpenEE Lab CSS tokens.
 * Zero external plotting dependency; supports primary + secondary overlay + AM envelope.
 */
export const WaveformCanvas: React.FC<WaveformCanvasProps> = ({
  primary,
  secondary = null,
  envelope = null,
  primaryColor = '#0284c7',
  secondaryColor = '#10b981',
  envelopeColor = '#f59e0b',
  label,
  xLabel,
  yMax,
  height = 84,
  compact = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(120, canvas.clientWidth || 260);
    const h = height;
    if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const styles = getComputedStyle(document.documentElement);
    const isDark = document.documentElement.dataset.theme === 'dark';
    const bg = styles.getPropertyValue('--raised').trim() || (isDark ? '#111827' : '#f8fafc');
    const gridColor = isDark ? 'rgba(148,163,184,0.16)' : 'rgba(15,23,42,0.09)';
    const zeroColor = isDark ? 'rgba(148,163,184,0.34)' : 'rgba(15,23,42,0.22)';
    const textColor = styles.getPropertyValue('--muted').trim() || (isDark ? '#94a3b8' : '#64748b');

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Subtle oscilloscope grid
    ctx.strokeStyle = gridColor;
    ctx.lineWidth = 1;
    for (let i = 1; i < 4; i++) {
      const gx = (w * i) / 4;
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, h);
      ctx.stroke();
    }
    for (let j = 1; j < 4; j++) {
      const gy = (h * j) / 4;
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(w, gy);
      ctx.stroke();
    }

    const midY = h * 0.5;
    ctx.strokeStyle = zeroColor;
    ctx.beginPath();
    ctx.moveTo(0, midY);
    ctx.lineTo(w, midY);
    ctx.stroke();

    // Auto-scale safely
    let peak = yMax ?? 0.25;
    if (yMax === undefined) {
      for (let i = 0; i < primary.length; i++) {
        const a = Math.abs(primary[i] ?? 0);
        if (a > peak) peak = a;
      }
      if (secondary) {
        for (let i = 0; i < secondary.length; i++) {
          const a = Math.abs(secondary[i] ?? 0);
          if (a > peak) peak = a;
        }
      }
      if (envelope) {
        for (let i = 0; i < envelope.length; i++) {
          const a = Math.abs(envelope[i] ?? 0);
          if (a > peak) peak = a;
        }
      }
      peak *= 1.15;
    }
    const padY = compact ? 6 : 10;
    const scaleY = (h * 0.5 - padY) / Math.max(0.05, peak);

    const drawSeries = (data: Float32Array, color: string, lineWidth: number, dashed = false) => {
      const n = data.length;
      if (n < 2) return;
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = lineWidth;
      if (dashed) ctx.setLineDash([4, 3]);
      ctx.beginPath();
      const stride = Math.max(1, Math.floor(n / Math.max(120, w * 1.5)));
      let first = true;
      for (let i = 0; i < n; i += stride) {
        const x = (i / (n - 1)) * w;
        const y = midY - (data[i] ?? 0) * scaleY;
        if (first) {
          ctx.moveTo(x, y);
          first = false;
        } else {
          ctx.lineTo(x, y);
        }
      }
      ctx.stroke();
      ctx.restore();
    };

    if (secondary) drawSeries(secondary, secondaryColor, 1.15);
    drawSeries(primary, primaryColor, 1.55);
    if (envelope) drawSeries(envelope, envelopeColor, 1.0, true);

    if (label || xLabel) {
      ctx.font = '600 9.5px "JetBrains Mono", ui-monospace, monospace';
      ctx.fillStyle = textColor;
      if (label) {
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(label, 6, 4);
      }
      if (xLabel) {
        ctx.textAlign = 'right';
        ctx.textBaseline = 'bottom';
        ctx.fillText(xLabel, w - 5, h - 3);
      }
    }
  }, [primary, secondary, envelope, primaryColor, secondaryColor, envelopeColor, label, xLabel, yMax, height, compact]);

  return (
    <canvas
      ref={canvasRef}
      style={{ width: '100%', height: `${height}px`, display: 'block' }}
      className="rounded border border-[var(--border)]"
      aria-label={label ?? 'Signal waveform oscilloscope'}
    />
  );
};

export interface SpectrumCanvasProps {
  spectrum: FFTSpectrum;
  maxFreqHz?: number;
  carrierFreqHz?: number;
  height?: number;
  label?: string;
}

/**
 * Compact magnitude spectrum analyzer (dB) bound to `computeRadix2FFT` output.
 */
export const SpectrumCanvas: React.FC<SpectrumCanvasProps> = ({
  spectrum,
  maxFreqHz = 22000,
  carrierFreqHz,
  height = 84,
  label = 'RF SPECTRUM (dB)',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(120, canvas.clientWidth || 260);
    const h = height;
    if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const styles = getComputedStyle(document.documentElement);
    const isDark = document.documentElement.dataset.theme === 'dark';
    const bg = styles.getPropertyValue('--raised').trim() || (isDark ? '#111827' : '#f8fafc');
    const gridColor = isDark ? 'rgba(148,163,184,0.14)' : 'rgba(15,23,42,0.08)';
    const textColor = styles.getPropertyValue('--muted').trim() || (isDark ? '#94a3b8' : '#64748b');

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const padBottom = 14;
    const plotH = h - padBottom;

    // Grid
    ctx.strokeStyle = gridColor;
    ctx.lineWidth = 1;
    for (let f = 5000; f < maxFreqHz; f += 5000) {
      const x = (f / maxFreqHz) * w;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, plotH);
      ctx.stroke();
    }

    // Optional carrier marker
    if (carrierFreqHz !== undefined && carrierFreqHz <= maxFreqHz) {
      const cx = (carrierFreqHz / maxFreqHz) * w;
      ctx.save();
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.55)';
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(cx, 0);
      ctx.lineTo(cx, plotH);
      ctx.stroke();
      ctx.restore();
    }

    // Plot magnitude in dB [-70 .. 0]
    const freqs = spectrum.frequencies;
    const mags = spectrum.magnitudesDb;
    const minDb = -68;
    const maxDb = 2;

    ctx.beginPath();
    ctx.strokeStyle = '#6d28d9';
    ctx.lineWidth = 1.4;
    let started = false;
    for (let i = 0; i < freqs.length; i++) {
      const f = freqs[i] ?? 0;
      if (f > maxFreqHz) break;
      const x = (f / maxFreqHz) * w;
      const db = Math.max(minDb, Math.min(maxDb, mags[i] ?? minDb));
      const y = plotH - ((db - minDb) / (maxDb - minDb)) * (plotH - 10) - 2;
      if (!started) {
        ctx.moveTo(x, y);
        started = true;
      } else {
        ctx.lineTo(x, y);
      }
    }
    ctx.stroke();

    // Frequency axis labels
    ctx.font = '600 9px "JetBrains Mono", ui-monospace, monospace';
    ctx.fillStyle = textColor;
    ctx.textBaseline = 'bottom';
    ctx.textAlign = 'left';
    ctx.fillText('0 kHz', 4, h - 2);
    ctx.textAlign = 'center';
    ctx.fillText(`${Math.round(maxFreqHz / 2000)} kHz`, w * 0.5, h - 2);
    ctx.textAlign = 'right';
    ctx.fillText(`${Math.round(maxFreqHz / 1000)} kHz`, w - 4, h - 2);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(label, 6, 4);
  }, [spectrum, maxFreqHz, carrierFreqHz, height, label]);

  return (
    <canvas
      ref={canvasRef}
      style={{ width: '100%', height: `${height}px`, display: 'block' }}
      className="rounded border border-[var(--border)]"
      aria-label={label}
    />
  );
};
