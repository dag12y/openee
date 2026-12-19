/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import { Play, Pause } from 'lucide-react';
import KatexMath from '../common/KatexMath';
import { ExplanationToggle } from '../../../WorkbenchChrome';

interface Props {
  isRunning?: boolean;
  simSpeed?: string;
  resetCount?: number;
}

export default function SinusoidalDecompositionTab({
  isRunning: globalRunning = true,
  simSpeed = '1x',
  resetCount = 0,
}: Props) {
  const [amplitude, setAmplitude] = useState<number>(1.2);
  const [omega, setOmega] = useState<number>(1.2);
  const [phaseDeg, setPhaseDeg] = useState<number>(0);
  const [targetType, setTargetType] = useState<'cosine' | 'sine'>('cosine');
  const [isLocalPlaying, setIsLocalPlaying] = useState<boolean>(true);
  const [currentAngle, setCurrentAngle] = useState<number>(0);

  const angleRef = useRef<number>(0);
  const animFrameRef = useRef<number | null>(null);
  const lastTimeRef = useRef<number>(performance.now());

  const speedFactor =
    simSpeed === '0.1x' ? 0.1 :
    simSpeed === '0.25x' ? 0.25 :
    simSpeed === '0.5x' ? 0.5 :
    simSpeed === '2x' ? 2 :
    simSpeed === '5x' ? 5 : 1;

  useEffect(() => {
    angleRef.current = 0;
    setCurrentAngle(0);
    setAmplitude(1.2);
    setOmega(1.2);
    setPhaseDeg(0);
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

  const theta = currentAngle + (phaseDeg * Math.PI) / 180;
  const halfAmp = amplitude / 2;

  const z1_re = halfAmp * Math.cos(theta);
  const z1_im = halfAmp * Math.sin(theta);

  const z2_re = halfAmp * Math.cos(-theta);
  const z2_im = halfAmp * Math.sin(-theta);

  const sum_re = targetType === 'cosine' ? z1_re + z2_re : 0;
  const sum_im = targetType === 'cosine' ? 0 : 2 * z1_im;

  const circleSize = 340;
  const center = circleSize / 2;
  const scale = 100;

  const p1X = center + z1_re * scale;
  const p1Y = center - z1_im * scale;

  const p2X = center + z2_re * scale;
  const p2Y = center - z2_im * scale;

  const resX = center + sum_re * scale;
  const resY = center - sum_im * scale;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Visual Canvas & Sliders (8 Cols) */}
      <div className="lg:col-span-8 space-y-5">
        <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-5 shadow-[var(--shadow-sm)]">
          {/* Header row */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--border)]">
            <h2 className="font-bold text-sm sm:text-base text-[var(--ink)] tracking-tight">
              Counter-Rotating Conjugate Phasors &amp; Decomposition
            </h2>

            <div className="flex items-center gap-2">
              <div className="flex rounded-lg bg-[var(--raised)] border border-[var(--border)] p-0.5 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setTargetType('cosine')}
                  className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                    targetType === 'cosine' ? 'bg-[var(--panel)] text-[var(--ink)] shadow-xs' : 'text-[var(--muted)] hover:text-[var(--ink)]'
                  }`}
                >
                  Cosine (<KatexMath math="\cos" />)
                </button>
                <button
                  type="button"
                  onClick={() => setTargetType('sine')}
                  className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                    targetType === 'sine' ? 'bg-[var(--panel)] text-[var(--ink)] shadow-xs' : 'text-[var(--muted)] hover:text-[var(--ink)]'
                  }`}
                >
                  Sine (<KatexMath math="\sin" />)
                </button>
              </div>

              <button
                type="button"
                onClick={() => setIsLocalPlaying(!isLocalPlaying)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--action)] text-[var(--on-action)] font-semibold text-xs hover:opacity-90 cursor-pointer"
              >
                {isLocalPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 fill-current" />}
                <span>{isLocalPlaying ? 'Pause' : 'Play'}</span>
              </button>
            </div>
          </div>

          {/* Graphical Display */}
          <div data-keep-horizontal="true" className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-4 items-center">
            <div className="flex flex-col items-center bg-white text-slate-900 rounded-xl p-3 border border-[var(--border)]">
              <div className="text-[11px] font-mono text-slate-500 mb-1 flex items-center justify-between w-full px-2">
                <span>Conjugate Pair Vectors in <KatexMath math="\mathbb{C}" /></span>
                <span className="text-slate-900 font-semibold tabular-nums">
                  <KatexMath math={`\\theta = ${(theta % (2 * Math.PI)).toFixed(2)} \\text{ rad}`} />
                </span>
              </div>

              <svg
                width={circleSize}
                height={circleSize}
                viewBox={`0 0 ${circleSize} ${circleSize}`}
                className="overflow-visible select-none max-w-full h-auto"
              >
                <defs>
                  <marker id="z1-arrow" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                    <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#2563EB" />
                  </marker>
                  <marker id="z2-arrow" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                    <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#D97706" />
                  </marker>
                  <marker id="sum-arrow" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                    <path d="M 0 1.5 L 9 5 L 0 8.5 z" fill="#0F172A" />
                  </marker>
                </defs>

                <circle cx={center} cy={center} r={halfAmp * scale} fill="none" stroke="#CBD5E1" strokeWidth="1" strokeDasharray="3 3" />
                <circle cx={center} cy={center} r={amplitude * scale} fill="none" stroke="#E2E8F0" strokeWidth="1.5" />

                <line x1="20" y1={center} x2={circleSize - 20} y2={center} stroke="#64748B" strokeWidth="1.5" />
                <text x={circleSize - 16} y={center - 6} fill="#475569" fontSize="10" fontFamily="sans-serif" fontWeight="600">Re</text>

                <line x1={center} y1={circleSize - 20} x2={center} y2="20" stroke="#64748B" strokeWidth="1.5" />
                <text x={center + 6} y="22" fill="#475569" fontSize="10" fontFamily="sans-serif" fontWeight="600">Im</text>

                <line x1={center} y1={center} x2={p1X} y2={p1Y} stroke="#2563EB" strokeWidth="2.5" markerEnd="url(#z1-arrow)" />
                <line x1={center} y1={center} x2={p2X} y2={p2Y} stroke="#D97706" strokeWidth="2.5" markerEnd="url(#z2-arrow)" />

                {targetType === 'cosine' ? (
                  <>
                    <line x1={p1X} y1={p1Y} x2={resX} y2={resY} stroke="#94A3B8" strokeWidth="1.5" strokeDasharray="3 3" />
                    <line x1={p2X} y1={p2Y} x2={resX} y2={resY} stroke="#94A3B8" strokeWidth="1.5" strokeDasharray="3 3" />
                  </>
                ) : (
                  <line x1={p1X} y1={p1Y} x2={resX} y2={resY} stroke="#94A3B8" strokeWidth="1.5" strokeDasharray="3 3" />
                )}

                <line x1={center} y1={center} x2={resX} y2={resY} stroke="#0F172A" strokeWidth="3.5" strokeLinecap="round" markerEnd="url(#sum-arrow)" />
                <circle cx={resX} cy={resY} r="5" fill="#0369A1" stroke="#FFFFFF" strokeWidth="2" />
              </svg>

              <div className="flex items-center justify-center gap-3 text-[11px] font-mono mt-1 text-slate-600">
                <span className="flex items-center gap-1">
                  <span className="w-2.5 h-0.5 bg-[#2563EB]" />
                  <KatexMath math="+\omega" /> (CCW)
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-2.5 h-0.5 bg-[#D97706]" />
                  <KatexMath math="-\omega" /> (CW)
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-2.5 h-0.5 bg-[#0F172A]" />
                  Sum Resultant
                </span>
              </div>
            </div>

            {/* Time-Domain Wave and Projection */}
            <div className="space-y-4">
              <div className="bg-white text-slate-900 border border-[var(--border)] rounded-xl p-3">
                <div className="flex items-center justify-between text-xs font-semibold mb-2">
                  <span className="text-slate-800">
                    Oscillation: <KatexMath math={targetType === 'cosine' ? 'A\\cos(\\omega t + \\phi)' : 'A\\sin(\\omega t + \\phi)'} />
                  </span>
                  <span className="font-mono text-slate-900 text-[11px] tabular-nums">
                    {(targetType === 'cosine' ? sum_re : sum_im).toFixed(2)}
                  </span>
                </div>

                <svg width="100%" height="110" viewBox="0 0 360 140" className="w-full">
                  <line x1="20" y1="70" x2="340" y2="70" stroke="#CBD5E1" strokeWidth="1" />
                  <line x1="20" y1="20" x2="340" y2="20" stroke="#E2E8F0" strokeWidth="1" strokeDasharray="3 3" />
                  <line x1="20" y1="120" x2="340" y2="120" stroke="#E2E8F0" strokeWidth="1" strokeDasharray="3 3" />

                  <path
                    d={Array.from({ length: 120 }, (_, i) => {
                      const t = (i / 119) * 4 * Math.PI;
                      const y =
                        targetType === 'cosine'
                          ? amplitude * Math.cos(t - theta)
                          : amplitude * Math.sin(t - theta);
                      const px = 20 + (i / 119) * 320;
                      const py = 70 - (y / 1.5) * 50;
                      return `${i === 0 ? 'M' : 'L'} ${px.toFixed(1)} ${py.toFixed(1)}`;
                    }).join(' ')}
                    fill="none"
                    stroke="#0F172A"
                    strokeWidth="2.5"
                  />

                  <circle
                    cx="20"
                    cy={70 - ((targetType === 'cosine' ? sum_re : sum_im) / 1.5) * 50}
                    r="4.5"
                    fill="#0369A1"
                    stroke="#FFFFFF"
                    strokeWidth="2"
                  />
                </svg>

                <div className="mt-2 p-2 bg-slate-50 rounded-lg border border-slate-200 text-[11px] text-slate-600 flex items-center justify-between">
                  <span>Imaginary Cancellation:</span>
                  <span className="font-mono font-semibold text-[#0369A1]">
                    <KatexMath math={`+j${Math.abs(z1_im).toFixed(2)} - j${Math.abs(z1_im).toFixed(2)} = 0`} />
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* PARAMETER ADJUSTMENT SLIDERS */}
          <div className="mt-5 pt-4 border-t border-[var(--border)] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 bg-[var(--raised)] p-4 rounded-xl">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[var(--muted)]">Amplitude <KatexMath math="A" /></span>
                <span className="font-mono font-bold text-[var(--ink)] tabular-nums">{amplitude.toFixed(2)}</span>
              </div>
              <input
                type="range"
                data-ai="amplitude"
                min="0.4"
                max="1.5"
                step="0.05"
                value={amplitude}
                onChange={(e) => setAmplitude(parseFloat(e.target.value))}
                className="studio-slider"
              />
              <div className="flex justify-between text-[10px] text-[var(--muted)] font-mono">
                <span>0.4</span>
                <span>1.5</span>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[var(--muted)]">Frequency <KatexMath math="\omega_0" /></span>
                <span className="font-mono font-bold text-[var(--ink)] tabular-nums">{omega.toFixed(2)}</span>
              </div>
              <input
                type="range"
                data-ai="angular frequency" data-unit="rad/s"
                min="0.2"
                max="3.0"
                step="0.1"
                value={omega}
                onChange={(e) => setOmega(parseFloat(e.target.value))}
                className="studio-slider"
              />
              <div className="flex justify-between text-[10px] text-[var(--muted)] font-mono">
                <span>0.2 rad/s</span>
                <span>3.0 rad/s</span>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[var(--muted)]">Phase <KatexMath math="\phi_0" /></span>
                <span className="font-mono font-bold text-[var(--ink)] tabular-nums">{phaseDeg}°</span>
              </div>
              <input
                type="range"
                data-ai="phase" data-unit="°"
                min="-180"
                max="180"
                step="5"
                value={phaseDeg}
                onChange={(e) => setPhaseDeg(parseInt(e.target.value, 10))}
                className="studio-slider"
              />
              <div className="flex justify-between text-[10px] text-[var(--muted)] font-mono">
                <span>-180°</span>
                <span>+180°</span>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[var(--muted)]">Scrub Angle <KatexMath math="\theta" /></span>
                <span className="font-mono font-bold text-[var(--ink)] tabular-nums">
                  {(((currentAngle * 180) / Math.PI) % 360).toFixed(0)}°
                </span>
              </div>
              <input
                type="range"
                min="0"
                max={2 * Math.PI}
                step="0.05"
                value={currentAngle}
                onChange={(e) => {
                  const val = parseFloat(e.target.value);
                  angleRef.current = val;
                  setCurrentAngle(val);
                }}
                className="studio-slider"
              />
              <div className="flex justify-between text-[10px] text-[var(--muted)] font-mono">
                <span>0°</span>
                <span>360°</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* MATHEMATICAL SIDEBAR */}
      <div className="lg:col-span-4 space-y-4">
        <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-5 shadow-[var(--shadow-sm)] space-y-3">
          <span className="text-xs font-mono font-bold text-[var(--muted)] uppercase tracking-wider block pb-2 border-b border-[var(--border)]">
            Euler Sinusoidal Decomposition
          </span>

          <div className="bg-[var(--raised)] rounded-xl p-3 border border-[var(--border)] space-y-2 text-[var(--ink)]">
            <KatexMath
              math="\cos(\omega t) = \frac{e^{j\omega t} + e^{-j\omega t}}{2}"
              block
              className="text-sm font-semibold"
            />
            <div className="border-t border-[var(--border)] pt-2">
              <KatexMath
                math="\sin(\omega t) = \frac{e^{j\omega t} - e^{-j\omega t}}{2j}"
                block
                className="text-sm font-semibold"
              />
            </div>
          </div>

          <ExplanationToggle title="Why conjugate phasors sum to real waves">
            <p className="text-xs text-[var(--muted)] leading-relaxed">
              Every real sinusoidal oscillation is the exact vector sum of two complex exponentials rotating in opposite directions at <KatexMath math="+\omega" /> and <KatexMath math="-\omega" />.
            </p>
          </ExplanationToggle>
        </div>

        {/* Live Vector Components */}
        <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-5 shadow-[var(--shadow-sm)] space-y-3">
          <span className="text-xs font-mono font-bold text-[var(--muted)] uppercase tracking-wider block pb-2 border-b border-[var(--border)]">
            Instantaneous Components
          </span>

          <div className="space-y-2 text-xs font-mono tabular-nums">
            <div className="flex justify-between py-1 border-b border-[var(--border)]">
              <span className="text-[#2563EB]">Phasor <KatexMath math="z_1(t)" /></span>
              <span className="text-[var(--ink)]">
                {z1_re.toFixed(2)} + j{z1_im.toFixed(2)}
              </span>
            </div>

            <div className="flex justify-between py-1 border-b border-[var(--border)]">
              <span className="text-amber-600">Phasor <KatexMath math="z_2(t)" /></span>
              <span className="text-[var(--ink)]">
                {z2_re.toFixed(2)} - j{Math.abs(z2_im).toFixed(2)}
              </span>
            </div>

            <div className="flex justify-between py-1 border-b border-[var(--border)]">
              <span className="text-[var(--muted)]">Real Sum <KatexMath math="\text{Re}\{z_1 + z_2\}" /></span>
              <span className="font-bold text-[var(--ink)]">{(z1_re + z2_re).toFixed(2)}</span>
            </div>

            <div className="flex justify-between py-1">
              <span className="text-[var(--muted)]">Imag Sum <KatexMath math="\text{Im}\{z_1 + z_2\}" /></span>
              <span className="font-bold text-[var(--action)]">{(z1_im + z2_im).toFixed(4)} (Zero)</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
