/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import { Play, Pause, RotateCcw, Activity } from 'lucide-react';
import KatexMath from '../common/KatexMath';
import { evaluateComplexExponential } from './mathSignals';

interface Props {
  isRunning?: boolean;
  simSpeed?: string;
  resetCount?: number;
}

export default function ComplexExponentialTab({
  isRunning: globalRunning = true,
  simSpeed = '1x',
  resetCount = 0,
}: Props) {
  const [sigma, setSigma] = useState<number>(-0.3); // damping rate
  const [omega, setOmega] = useState<number>(3.0); // angular frequency
  const [amplitude, setAmplitude] = useState<number>(1.0);
  const [isLocalPlaying, setIsLocalPlaying] = useState<boolean>(true);
  const [currentTime, setCurrentTime] = useState<number>(0);

  const timeRef = useRef<number>(0);
  const animFrameRef = useRef<number | null>(null);
  const lastTimeRef = useRef<number>(performance.now());

  const maxTime = 4.0; // seconds

  const speedFactor =
    simSpeed === '0.1x' ? 0.1 :
    simSpeed === '0.25x' ? 0.25 :
    simSpeed === '0.5x' ? 0.5 :
    simSpeed === '2x' ? 2 :
    simSpeed === '5x' ? 5 : 1;

  useEffect(() => {
    timeRef.current = 0;
    setCurrentTime(0);
    setSigma(-0.3);
    setOmega(3.0);
    setAmplitude(1.0);
  }, [resetCount]);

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

        const nextTime = (timeRef.current + dt * 0.8 * speedFactor) % maxTime;
        timeRef.current = nextTime;
        setCurrentTime(nextTime);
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
  }, [globalRunning, isLocalPlaying, speedFactor]);

  // Compute spiral path points in complex plane up to maxTime
  const numSteps = 250;
  const spiralPoints = Array.from({ length: numSteps }, (_, i) => {
    const t = (i / (numSteps - 1)) * maxTime;
    return { t, ...evaluateComplexExponential(t, sigma, omega, amplitude) };
  });

  // Current instantaneous position
  const currentPos = evaluateComplexExponential(currentTime, sigma, omega, amplitude);

  // SVG dimensions for spiral complex plane
  const planeSize = 320;
  const planeCenter = planeSize / 2;
  const scale = 55; // 1 unit = 55px

  const toPx = (re: number, im: number) => ({
    x: planeCenter + re * scale,
    y: planeCenter - im * scale,
  });

  const spiralPath = spiralPoints
    .map((p, i) => {
      const { x, y } = toPx(p.re, p.im);
      return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(' ');

  const currentPx = toPx(currentPos.re, currentPos.im);

  // Time domain waveforms: Re(s(t)) and envelope ±e^{sigma t}
  const timeWidth = 360;
  const timeHeight = 140;
  const timeCenterY = timeHeight / 2;

  const timeRePath = spiralPoints
    .map((p, i) => {
      const px = 20 + (p.t / maxTime) * (timeWidth - 40);
      const py = timeCenterY - (p.re / 2.5) * 55;
      return `${i === 0 ? 'M' : 'L'} ${px.toFixed(1)} ${py.toFixed(1)}`;
    })
    .join(' ');

  const envPosPath = spiralPoints
    .map((p, i) => {
      const px = 20 + (p.t / maxTime) * (timeWidth - 40);
      const py = timeCenterY - (p.mag / 2.5) * 55;
      return `${i === 0 ? 'M' : 'L'} ${px.toFixed(1)} ${py.toFixed(1)}`;
    })
    .join(' ');

  const envNegPath = spiralPoints
    .map((p, i) => {
      const px = 20 + (p.t / maxTime) * (timeWidth - 40);
      const py = timeCenterY + (p.mag / 2.5) * 55;
      return `${i === 0 ? 'M' : 'L'} ${px.toFixed(1)} ${py.toFixed(1)}`;
    })
    .join(' ');

  const curTimeX = 20 + (currentTime / maxTime) * (timeWidth - 40);
  const curTimeY = timeCenterY - (currentPos.re / 2.5) * 55;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Graphical Display & Sliders (8 Cols) */}
      <div className="lg:col-span-8 space-y-5">
        <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-5 shadow-[var(--shadow-sm)]">
          {/* Header */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--border)]">
            <h2 className="font-bold text-sm sm:text-base text-[var(--ink)] tracking-tight">
              Complex Exponential Trajectory <KatexMath math="e^{(\sigma + j\omega)t}" />
            </h2>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsLocalPlaying(!isLocalPlaying)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--action)] text-[var(--on-action)] font-semibold text-xs hover:opacity-90 cursor-pointer"
              >
                {isLocalPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 fill-current" />}
                <span>{isLocalPlaying ? 'Pause' : 'Play'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  timeRef.current = 0;
                  setCurrentTime(0);
                }}
                className="p-1.5 rounded-lg border border-[var(--border)] bg-[var(--raised)] text-[var(--ink)] hover:opacity-90 text-xs cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Graphical Display */}
          <div data-keep-horizontal="true" className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-4 items-center">
            {/* Spiral Plane */}
            <div className="flex flex-col items-center bg-white text-slate-900 rounded-xl p-3 border border-[var(--border)]">
              <div className="text-[11px] font-mono text-slate-500 mb-1 flex items-center justify-between w-full px-2">
                <span>Spiral Orbit in <KatexMath math="\mathbb{C}" /></span>
                <span className="font-semibold text-slate-900">
                  {sigma < 0 ? 'Decaying Spiral' : sigma > 0 ? 'Growing Spiral' : 'Pure Circle'}
                </span>
              </div>

              <svg
                width={planeSize}
                height={planeSize}
                viewBox={`0 0 ${planeSize} ${planeSize}`}
                className="overflow-visible select-none max-w-full h-auto"
              >
                <line x1="20" y1={planeCenter} x2={planeSize - 20} y2={planeCenter} stroke="#64748B" strokeWidth="1.5" />
                <text x={planeSize - 16} y={planeCenter - 6} fill="#475569" fontSize="10" fontFamily="sans-serif" fontWeight="600">Re</text>

                <line x1={planeCenter} y1={planeSize - 20} x2={planeCenter} y2="20" stroke="#64748B" strokeWidth="1.5" />
                <text x={planeCenter + 6} y="22" fill="#475569" fontSize="10" fontFamily="sans-serif" fontWeight="600">Im</text>

                <circle cx={planeCenter} cy={planeCenter} r={scale} fill="none" stroke="#E2E8F0" strokeWidth="1" strokeDasharray="3 3" />

                <path d={spiralPath} fill="none" stroke="#0369A1" strokeWidth="2.5" />

                <line
                  x1={planeCenter}
                  y1={planeCenter}
                  x2={currentPx.x}
                  y2={currentPx.y}
                  stroke="#0F172A"
                  strokeWidth="2"
                />

                <circle cx={currentPx.x} cy={currentPx.y} r="5" fill="#0369A1" stroke="#FFFFFF" strokeWidth="2" />
              </svg>

              <div className="text-[10px] text-slate-500 font-mono mt-1 tabular-nums">
                Radius <KatexMath math={`|s(t)| = ${currentPos.mag.toFixed(2)}`} /> at <KatexMath math={`t = ${currentTime.toFixed(2)}\\text{s}`} />
              </div>
            </div>

            {/* Time-Domain Wave and Envelopes */}
            <div className="space-y-4">
              <div className="bg-white text-slate-900 border border-[var(--border)] rounded-xl p-3">
                <div className="flex items-center justify-between text-xs font-semibold mb-2">
                  <span className="text-slate-800">
                    Real Part: <KatexMath math="x(t) = e^{\sigma t}\cos(\omega t)" />
                  </span>
                  <span className="font-mono text-slate-900 text-[11px] tabular-nums">{currentPos.re.toFixed(2)}</span>
                </div>

                <svg width="100%" height={timeHeight} viewBox={`0 0 ${timeWidth} ${timeHeight}`} className="w-full">
                  <line x1="20" y1={timeCenterY} x2={timeWidth - 20} y2={timeCenterY} stroke="#CBD5E1" strokeWidth="1" />

                  <path d={envPosPath} fill="none" stroke="#94A3B8" strokeWidth="1.5" strokeDasharray="3 3" />
                  <path d={envNegPath} fill="none" stroke="#94A3B8" strokeWidth="1.5" strokeDasharray="3 3" />

                  <path d={timeRePath} fill="none" stroke="#0369A1" strokeWidth="2.5" />

                  <line x1={curTimeX} y1="15" x2={curTimeX} y2={timeHeight - 15} stroke="#0F172A" strokeWidth="1" strokeDasharray="2 2" />
                  <circle cx={curTimeX} cy={curTimeY} r="4.5" fill="#0369A1" stroke="#FFFFFF" strokeWidth="2" />
                </svg>

                <div className="flex items-center justify-between text-[11px] text-slate-500 font-mono mt-1">
                  <span>Damping Envelope: <KatexMath math="\pm e^{\sigma t}" /></span>
                  <span>Time: 0 to 4.0s</span>
                </div>
              </div>
            </div>
          </div>

          {/* PARAMETER ADJUSTMENT SLIDERS */}
          <div className="mt-5 pt-4 border-t border-[var(--border)] grid grid-cols-1 sm:grid-cols-3 gap-4 bg-[var(--raised)] p-4 rounded-xl">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[var(--muted)]">
                  Damping Rate <KatexMath math="\sigma" />
                </span>
                <span className="font-mono font-bold text-[var(--ink)] tabular-nums">{sigma.toFixed(2)}</span>
              </div>
              <input
                type="range"
                data-ai="growth rate"
                min="-1.0"
                max="1.0"
                step="0.05"
                value={sigma}
                onChange={(e) => setSigma(parseFloat(e.target.value))}
                className="studio-slider"
              />
              <div className="flex justify-between text-[10px] text-[var(--muted)] font-mono">
                <span>-1.0 (Decay)</span>
                <span>0 (Circle)</span>
                <span>+1.0 (Grow)</span>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[var(--muted)]">
                  Frequency <KatexMath math="\omega" /> (rad/s)
                </span>
                <span className="font-mono font-bold text-[var(--ink)] tabular-nums">{omega.toFixed(1)}</span>
              </div>
              <input
                type="range"
                data-ai="angular frequency" data-unit="rad/s"
                min="0.5"
                max="6.0"
                step="0.2"
                value={omega}
                onChange={(e) => setOmega(parseFloat(e.target.value))}
                className="studio-slider"
              />
              <div className="flex justify-between text-[10px] text-[var(--muted)] font-mono">
                <span>0.5 rad/s</span>
                <span>6.0 rad/s</span>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[var(--muted)]">Time Scrubber <KatexMath math="t" /></span>
                <span className="font-mono font-bold text-[var(--ink)] tabular-nums">{currentTime.toFixed(2)} s</span>
              </div>
              <input
                type="range"
                min="0"
                max={maxTime}
                step="0.05"
                value={currentTime}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  timeRef.current = val;
                  setCurrentTime(val);
                }}
                className="studio-slider"
              />
              <div className="flex justify-between text-[10px] text-[var(--muted)] font-mono">
                <span>0.0s</span>
                <span>{maxTime.toFixed(1)}s</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* MATHEMATICAL SIDEBAR */}
      <div className="lg:col-span-4 space-y-4">
        <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-5 shadow-[var(--shadow-sm)] space-y-3">
          <span className="text-xs font-mono font-bold text-[var(--muted)] uppercase tracking-wider block pb-2 border-b border-[var(--border)]">
            Complex Frequency
          </span>

          <div className="bg-[var(--raised)] rounded-xl p-3 border border-[var(--border)] space-y-2 text-[var(--ink)]">
            <KatexMath
              math="s(t) = e^{(\sigma + j\omega)t} = e^{\sigma t} e^{j\omega t}"
              block
              className="text-sm font-semibold"
            />
            <div className="border-t border-[var(--border)] pt-2">
              <KatexMath
                math="x(t) = \text{Re}\{s(t)\} = e^{\sigma t} \cos(\omega t)"
                block
                className="text-xs text-[var(--muted)]"
              />
            </div>
          </div>

          <div className="space-y-1.5 text-xs">
            <div className="flex items-center justify-between p-2 rounded-lg bg-[var(--raised)] border border-[var(--border)] text-[var(--ink)]">
              <span><KatexMath math="\sigma < 0" />: Left-half plane</span>
              <span className="font-semibold font-mono text-[var(--action)]">Damped (Stable)</span>
            </div>
            <div className="flex items-center justify-between p-2 rounded-lg bg-[var(--raised)] border border-[var(--border)] text-[var(--ink)]">
              <span><KatexMath math="\sigma = 0" />: Imaginary axis</span>
              <span className="font-semibold font-mono">Oscillatory (Circle)</span>
            </div>
            <div className="flex items-center justify-between p-2 rounded-lg bg-rose-500/10 border border-rose-500/30 text-[var(--ink)]">
              <span><KatexMath math="\sigma > 0" />: Right-half plane</span>
              <span className="font-semibold font-mono text-[var(--danger)]">Growing (Unstable)</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
