/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useEffect, useRef } from 'react';
import { RealizationData, ProcessType, ProcessParams } from './types';
import {
  TrendingDown,
  TrendingUp,
  RotateCcw,
  Sparkles,
  Info,
  CheckCircle2,
  XCircle,
  Activity,
  Layers,
  Play,
  Pause,
} from 'lucide-react';

interface Props {
  data: RealizationData;
  processType: ProcessType;
  params: ProcessParams;
  setProcessType: (t: ProcessType) => void;
  selectedRealizationIdx: number;
  isRunning: boolean;
  speedMultiplier: number;
}

export default function ErgodicityTab({
  data,
  processType,
  params,
  setProcessType,
  selectedRealizationIdx,
  isRunning,
  speedMultiplier,
}: Props) {
  const [inspectPathIdx, setInspectPathIdx] = useState<number>(selectedRealizationIdx || 0);
  const [activeStep, setActiveStep] = useState<number>(data.timeVector.length);
  const animFrameIdRef = useRef<number | null>(null);

  // Compute full running cumulative time averages for the inspected path:
  // X_bar(T) = (1 / T) * int_0^T X(t) dt
  const runningTimeAverage = useMemo(() => {
    const path = data.realizations[inspectPathIdx] || data.realizations[0] || [];
    const N = path.length;
    const running: number[] = new Array(N);
    let runningSum = 0;
    for (let i = 0; i < N; i++) {
      runningSum += path[i]!;
      running[i] = runningSum / (i + 1);
    }
    return running;
  }, [data, inspectPathIdx]);

  // Overall ensemble average across all realizations
  const ensembleMean = useMemo(() => {
    const avg = data.meanFunction.reduce((a, b) => a + b, 0) / data.meanFunction.length;
    return avg;
  }, [data]);

  // Animated progressive accumulation (throttled ~20fps)
  useEffect(() => {
    if (!isRunning) return;
    let lastTime = performance.now();
    let lastEmit = lastTime;

    const stepLoop = (now: number) => {
      if (!document.hidden && now - lastEmit >= 48) {
        const dt = Math.min(0.1, (now - lastTime) / 1000);
        lastTime = now;
        lastEmit = now;
        setActiveStep((prev) => {
          const next = prev + dt * speedMultiplier * 15;
          return next > data.timeVector.length ? data.timeVector.length : next;
        });
      } else if (document.hidden) {
        lastTime = now;
      }

      animFrameIdRef.current = requestAnimationFrame(stepLoop);
    };

    animFrameIdRef.current = requestAnimationFrame(stepLoop);
    return () => {
      if (animFrameIdRef.current) cancelAnimationFrame(animFrameIdRef.current);
    };
  }, [isRunning, speedMultiplier, data.timeVector.length]);

  const visibleCount = Math.max(2, Math.min(data.timeVector.length, Math.floor(activeStep)));
  const currentAvg = runningTimeAverage[visibleCount - 1] ?? 0;
  const timeVsEnsembleError = Math.abs(currentAvg - ensembleMean);

  const isNonErgodicExample = processType === 'non-ergodic-dc';
  const isErgodic = !isNonErgodicExample && processType !== 'wiener';

  return (
    <div className="space-y-6 max-w-full overflow-x-hidden">
      {/* Overview Banner */}
      <div
        className={`rounded-2xl p-5 border shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4 transition-all ${
          isErgodic
            ? 'bg-emerald-50/70 border-emerald-200'
            : 'bg-amber-50/70 border-amber-200'
        }`}
      >
        <div className="space-y-1.5 min-w-0">
          <div className="flex items-center gap-2.5">
            {isErgodic ? (
              <span className="w-8 h-8 rounded-xl bg-emerald-600 text-white flex items-center justify-center font-bold shrink-0">
                <CheckCircle2 className="w-5 h-5" />
              </span>
            ) : (
              <span className="w-8 h-8 rounded-xl bg-amber-600 text-white flex items-center justify-center font-bold shrink-0">
                <XCircle className="w-5 h-5" />
              </span>
            )}

            <div className="min-w-0">
              <span className="text-[10px] font-mono uppercase tracking-wider text-slate-500 font-semibold">
                Ergodicity Analysis
              </span>
              <h3 className="text-base sm:text-lg font-bold text-[#0F172A] truncate">
                {isNonErgodicExample
                  ? 'Non-Ergodic Counterexample Loaded: X(t) = A'
                  : isErgodic
                  ? 'Ergodic in the Mean: Time Average → Ensemble Average'
                  : 'Non-Stationary Process: Not Ergodic'}
              </h3>
            </div>
          </div>

          <p className="text-xs text-slate-600 max-w-2xl leading-relaxed">
            {isNonErgodicExample
              ? 'X(t) = A (with A ~ N(0,1)) is strictly WSS with E[X(t)]=0. But each realization yields its own constant A_k, so time average ≠ ensemble mean!'
              : 'As observation duration T → ∞, the time average of a single realization converges with probability 1 to the ensemble average across all parallel realizations.'}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!isNonErgodicExample ? (
            <button
              type="button"
              onClick={() => {
                setProcessType('non-ergodic-dc');
                setActiveStep(data.timeVector.length);
              }}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold shadow-xs transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Load Non-Ergodic Example</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setProcessType('sinusoid');
                setActiveStep(data.timeVector.length);
              }}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0F172A] hover:bg-black text-[#C6FF33] text-xs font-semibold shadow-xs transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Return to Ergodic Sinusoid</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Convergence Plot Area */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-xs space-y-3 min-w-0">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h4 className="font-bold text-sm text-[#0F172A] flex items-center gap-2">
              <Activity className="w-4 h-4 text-emerald-600" />
              <span>Animated Convergence of Time Average: X̄(T) = (1/T) ∫₀ᵀ X(t) dt</span>
            </h4>
            <span className="text-xs text-slate-500">
              Watch Path #{inspectPathIdx + 1}'s running average converge toward the ensemble mean line μ_X.
            </span>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => setActiveStep(2)}
              className="px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-50 font-mono text-[11px]"
            >
              Replay Trace
            </button>
            <select
              value={inspectPathIdx}
              onChange={(e) => setInspectPathIdx(Number(e.target.value))}
              className="bg-slate-50 border border-slate-200 rounded-lg px-2 py-1 font-mono text-slate-800 text-xs"
            >
              {data.realizations.map((_, i) => (
                <option key={i} value={i}>
                  Path #{i + 1}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* SVG Convergence Chart (Responsive) */}
        <div className="h-56 w-full bg-slate-50 rounded-xl border border-slate-100 p-2 flex items-center justify-center">
          {(() => {
            const rawPath = data.realizations[inspectPathIdx] || [];
            const n = data.timeVector.length;

            let yMin = Math.min(...rawPath, ...runningTimeAverage, ensembleMean - 1);
            let yMax = Math.max(...rawPath, ...runningTimeAverage, ensembleMean + 1);
            const span = Math.max(1e-4, yMax - yMin);

            const toX = (i: number) => 35 + (i / (n - 1)) * 435;
            const toY = (v: number) => 155 - ((v - yMin) / span) * 130;

            const rawPoints = rawPath.map((v, i) => `${toX(i)},${toY(v)}`).join(' ');
            const runPoints = runningTimeAverage
              .slice(0, visibleCount)
              .map((v, i) => `${toX(i)},${toY(v)}`)
              .join(' ');

            return (
              <svg viewBox="0 0 500 170" className="w-full h-full" preserveAspectRatio="none">
                {/* Ensemble Mean Target Line */}
                <line
                  x1="35"
                  y1={toY(ensembleMean)}
                  x2="475"
                  y2={toY(ensembleMean)}
                  stroke="#10B981"
                  strokeWidth="2"
                  strokeDasharray="4 4"
                />
                <text
                  x="475"
                  y={toY(ensembleMean) + 3}
                  fill="#047857"
                  fontSize="9"
                  fontWeight="bold"
                  fontFamily="monospace"
                >
                  μ = {ensembleMean.toFixed(2)}
                </text>

                {/* Instantaneous Raw Realization (faint) */}
                <polyline fill="none" stroke="rgba(148, 163, 184, 0.4)" strokeWidth="1" points={rawPoints} />

                {/* Running Time Average (solid bold line) */}
                <polyline fill="none" stroke="#0F172A" strokeWidth="2.6" points={runPoints} />

                {/* Head Point */}
                <circle
                  cx={toX(visibleCount - 1)}
                  cy={toY(currentAvg)}
                  r="4.5"
                  fill="#C6FF33"
                  stroke="#0F172A"
                  strokeWidth="2"
                />
              </svg>
            );
          })()}
        </div>

        {/* Comparison Metric Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
          <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
            <span className="text-[9px] text-slate-400 block font-mono">Ensemble Mean E[X]</span>
            <span className="text-sm font-mono font-bold text-emerald-700">
              {ensembleMean.toFixed(4)}
            </span>
          </div>

          <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
            <span className="text-[9px] text-slate-400 block font-mono">
              Running Average X̄(T) (Path #{inspectPathIdx + 1})
            </span>
            <span className="text-sm font-mono font-bold text-slate-900">
              {currentAvg.toFixed(4)}
            </span>
          </div>

          <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
            <span className="text-[9px] text-slate-400 block font-mono">Convergence Discrepancy</span>
            <span
              className={`text-sm font-mono font-bold ${
                timeVsEnsembleError < 0.25 ? 'text-emerald-600' : 'text-amber-600'
              }`}
            >
              {timeVsEnsembleError.toFixed(4)}
            </span>
          </div>
        </div>
      </div>

      {/* Slutsky Theorem & Foundations */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-2 min-w-0">
          <h4 className="font-bold text-sm text-[#0F172A] flex items-center gap-1.5">
            <span className="w-5 h-5 rounded bg-[#C6FF33]/30 border border-[#C6FF33] flex items-center justify-center text-black font-bold text-[10px]">
              SL
            </span>
            <span>Slutsky's Ergodicity Theorem in the Mean</span>
          </h4>

          <p className="text-slate-600 leading-relaxed">
            A WSS process is ergodic in the mean iff its autocovariance C_X(τ) satisfies:
          </p>

          <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-100 font-mono text-[10px] text-slate-800">
            lim_{'{'}T → ∞{'}'} (1 / 2T) ∫_{'{-2T}'}^{'{2T}'} (1 - |τ| / 2T) C_X(τ) dτ = 0
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs space-y-2 min-w-0">
          <h4 className="font-bold text-sm text-[#0F172A] flex items-center gap-1.5">
            <span className="w-5 h-5 rounded bg-blue-50 border border-blue-200 text-blue-700 flex items-center justify-center font-bold text-[10px]">
              R
            </span>
            <span>Autocorrelation Ergodicity</span>
          </h4>

          <p className="text-slate-600 leading-relaxed">
            For autocorrelation ergodicity, the time average product converges to the true ensemble autocorrelation:
          </p>

          <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-100 font-mono text-[10px] text-slate-800">
            R̂_X(τ; T) = (1 / T) ∫₀ᵀ X(t) X(t+τ) dt → R_X(τ)
          </div>
        </div>
      </div>
    </div>
  );
}
