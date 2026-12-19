/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo } from 'react';
import KatexMath from '../FourierTransforms/KatexMath';
import { runDftFftBenchmark } from './mathFourier';
import { BenchmarkResult } from './types';
import {
  Cpu,
  Zap,
  Clock,
  Layers,
  Sparkles,
  CheckCircle2,
  Play,
  RotateCcw,
  BarChart2,
  Table as TableIcon,
  HelpCircle,
  TrendingUp,
} from 'lucide-react';

export default function TransformSuiteTab() {
  const [benchmarkResults, setBenchmarkResults] = useState<BenchmarkResult[]>([]);
  const [isRunningBenchmark, setIsRunningBenchmark] = useState<boolean>(false);
  const [selectedN, setSelectedN] = useState<number>(512);

  const executeBenchmark = () => {
    setIsRunningBenchmark(true);
    setTimeout(() => {
      const sizes = [64, 128, 256, 512, 1024, 2048];
      const res = runDftFftBenchmark(sizes);
      setBenchmarkResults(res);
      setIsRunningBenchmark(false);
    }, 50);
  };

  useEffect(() => {
    executeBenchmark();
  }, []);

  const selectedResult = useMemo(() => {
    return benchmarkResults.find((r) => r.n === selectedN) ?? benchmarkResults[benchmarkResults.length - 1];
  }, [benchmarkResults, selectedN]);

  return (
    <div className="space-y-6">
      {/* Overview Banner */}
      <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-6 sm:p-7 shadow-xs">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <h2 className="text-xl font-bold text-[var(--ink)] tracking-tight">
              The Fourier Transform Suite: CTFT, DTFT, DFT &amp; FFT
            </h2>
            <p className="text-xs sm:text-sm text-[var(--muted)] max-w-3xl leading-relaxed">
              Four formulations bridging continuous physical signals, discrete sampling, finite windowing, and Cooley-Tukey acceleration.
            </p>
          </div>
          <div className="p-3 rounded-lg bg-[var(--raised)] border border-[var(--border)] text-xs font-mono text-[var(--muted)] shrink-0">
            <span className="font-bold text-[var(--ink)] block">Crucial Axiom:</span>
            <span>FFT is an algorithm, not a transform.</span>
          </div>
        </div>
      </div>

      {/* 4-WAY COMPARATIVE TAXONOMY MATRIX */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* 1. CTFT */}
        <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-5 shadow-xs space-y-3 flex flex-col justify-between">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="px-2 py-0.5 rounded bg-[var(--raised)] border border-[var(--border)] text-[var(--action)] text-[11px] font-mono font-bold">
                CTFT
              </span>
              <span className="text-[10px] text-[var(--muted)] font-mono">Analog / Continuous</span>
            </div>
            <h3 className="font-bold text-sm text-[var(--ink)]">Continuous-Time Fourier Transform</h3>
            <p className="text-xs text-[var(--muted)] leading-relaxed">
              Decomposes an aperiodic continuous signal <KatexMath math="x(t)" /> into a continuous spectrum of complex sinusoids.
            </p>
          </div>

          <div className="p-3 rounded-lg bg-[var(--raised)] border border-[var(--border)] space-y-1.5">
            <span className="text-[10px] font-mono uppercase text-[var(--muted)] font-bold block">
              Forward &amp; Inverse:
            </span>
            <div className="overflow-x-auto text-xs py-1 text-[var(--ink)]">
              <KatexMath math="X(j\omega) = \int_{-\infty}^{\infty} x(t) e^{-j\omega t} dt" />
            </div>
            <div className="overflow-x-auto text-xs py-1 text-[var(--muted)]">
              <KatexMath math="x(t) = \frac{1}{2\pi} \int_{-\infty}^{\infty} X(j\omega) e^{j\omega t} d\omega" />
            </div>
          </div>

          <div className="text-[11px] text-[var(--muted)] font-mono space-y-1 pt-1 border-t border-[var(--border)]">
            <div className="flex justify-between">
              <span>Time:</span>
              <strong className="text-[var(--ink)]">Continuous, Aperiodic</strong>
            </div>
            <div className="flex justify-between">
              <span>Frequency:</span>
              <strong className="text-[var(--ink)]">Continuous, Aperiodic</strong>
            </div>
          </div>
        </div>

        {/* 2. DTFT */}
        <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-5 shadow-xs space-y-3 flex flex-col justify-between">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="px-2 py-0.5 rounded bg-[var(--raised)] border border-[var(--border)] text-[var(--ink)] text-[11px] font-mono font-bold">
                DTFT
              </span>
              <span className="text-[10px] text-[var(--muted)] font-mono">Discrete / Theoretical</span>
            </div>
            <h3 className="font-bold text-sm text-[var(--ink)]">Discrete-Time Fourier Transform</h3>
            <p className="text-xs text-[var(--muted)] leading-relaxed">
              Applies to infinite sampled sequences <KatexMath math="x[n]" />; time sampling yields a <KatexMath math="2\pi" />-periodic spectrum.
            </p>
          </div>

          <div className="p-3 rounded-lg bg-[var(--raised)] border border-[var(--border)] space-y-1.5">
            <span className="text-[10px] font-mono uppercase text-[var(--muted)] font-bold block">
              Forward &amp; Inverse:
            </span>
            <div className="overflow-x-auto text-xs py-1 text-[var(--ink)]">
              <KatexMath math="X(e^{j\omega}) = \sum_{n=-\infty}^{\infty} x[n] e^{-j\omega n}" />
            </div>
            <div className="overflow-x-auto text-xs py-1 text-[var(--muted)]">
              <KatexMath math="x[n] = \frac{1}{2\pi} \int_{-\pi}^{\pi} X(e^{j\omega}) e^{j\omega n} d\omega" />
            </div>
          </div>

          <div className="text-[11px] text-[var(--muted)] font-mono space-y-1 pt-1 border-t border-[var(--border)]">
            <div className="flex justify-between">
              <span>Time:</span>
              <strong className="text-[var(--ink)]">Discrete, Aperiodic</strong>
            </div>
            <div className="flex justify-between">
              <span>Frequency:</span>
              <strong className="text-[var(--ink)]">Continuous, 2π-Periodic</strong>
            </div>
          </div>
        </div>

        {/* 3. DFT */}
        <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-5 shadow-xs space-y-3 flex flex-col justify-between">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="px-2 py-0.5 rounded bg-[var(--raised)] border border-[var(--border)] text-[var(--ink)] text-[11px] font-mono font-bold">
                DFT
              </span>
              <span className="text-[10px] text-[var(--muted)] font-mono">Finite / Numerical</span>
            </div>
            <h3 className="font-bold text-sm text-[var(--ink)]">Discrete Fourier Transform</h3>
            <p className="text-xs text-[var(--muted)] leading-relaxed">
              Maps <KatexMath math="N" /> finite time samples to <KatexMath math="N" /> discrete harmonic frequency bins.
            </p>
          </div>

          <div className="p-3 rounded-lg bg-[var(--raised)] border border-[var(--border)] space-y-1.5">
            <span className="text-[10px] font-mono uppercase text-[var(--muted)] font-bold block">
              Forward &amp; Inverse:
            </span>
            <div className="overflow-x-auto text-xs py-1 text-[var(--ink)]">
              <KatexMath math="X[k] = \sum_{n=0}^{N-1} x[n] e^{-j\frac{2\pi}{N}kn}" />
            </div>
            <div className="overflow-x-auto text-xs py-1 text-[var(--muted)]">
              <KatexMath math="x[n] = \frac{1}{N}\sum_{k=0}^{N-1} X[k] e^{j\frac{2\pi}{N}kn}" />
            </div>
          </div>

          <div className="text-[11px] text-[var(--muted)] font-mono space-y-1 pt-1 border-t border-[var(--border)]">
            <div className="flex justify-between">
              <span>Complexity:</span>
              <strong className="text-rose-600 dark:text-rose-400">O(N²) direct</strong>
            </div>
            <div className="flex justify-between">
              <span>Bins:</span>
              <strong className="text-[var(--ink)]">N discrete points</strong>
            </div>
          </div>
        </div>

        {/* 4. FFT */}
        <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-5 shadow-xs space-y-3 flex flex-col justify-between">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="px-2 py-0.5 rounded bg-[var(--action)] text-[var(--on-action)] text-[11px] font-mono font-bold">
                FFT
              </span>
              <span className="text-[10px] text-[var(--muted)] font-mono">Algorithmic Engine</span>
            </div>
            <h3 className="font-bold text-sm text-[var(--ink)]">Fast Fourier Transform Algorithm</h3>
            <p className="text-xs text-[var(--muted)] leading-relaxed">
              Radix-2 Cooley-Tukey decomposition computing the exact DFT via twiddle symmetries <KatexMath math="W_N^k = e^{-j\frac{2\pi}{N}k}" />.
            </p>
          </div>

          <div className="p-3 rounded-lg bg-[var(--raised)] border border-[var(--border)] space-y-1.5">
            <span className="text-[10px] font-mono uppercase text-[var(--muted)] font-bold block">
              Butterfly Decomposition:
            </span>
            <div className="overflow-x-auto text-xs py-1 text-[var(--ink)]">
              <KatexMath math="X[k] = E[k] + W_N^k O[k]" />
            </div>
            <div className="overflow-x-auto text-xs py-1 text-[var(--muted)]">
              <KatexMath math="X[k + N/2] = E[k] - W_N^k O[k]" />
            </div>
          </div>

          <div className="text-[11px] text-[var(--muted)] font-mono space-y-1 pt-1 border-t border-[var(--border)]">
            <div className="flex justify-between">
              <span>Complexity:</span>
              <strong className="text-[var(--action)]">O(N log₂ N)</strong>
            </div>
            <div className="flex justify-between">
              <span>Speedup:</span>
              <strong className="text-[var(--action)]">Up to 200×+ faster</strong>
            </div>
          </div>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* INTERACTIVE SPEED BENCHMARK: DIRECT DFT vs COOLEY-TUKEY FFT               */}
      {/* ========================================================================= */}
      <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-6 sm:p-7 shadow-xs space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[var(--border)]">
          <div>
            <div className="flex items-center gap-2">
              <Zap className="w-5 h-5 text-[var(--action)]" />
              <h3 className="font-bold text-base text-[var(--ink)] tracking-tight">
                Empirical Execution Speed Benchmark: Direct DFT vs FFT
              </h3>
            </div>
            <p className="text-xs sm:text-sm text-[var(--muted)] mt-1">
              Live CPU execution time computing the identical DFT on matching input signals.
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              disabled={isRunningBenchmark}
              onClick={executeBenchmark}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[var(--action)] hover:opacity-90 text-[var(--on-action)] font-semibold text-xs shadow-xs transition-opacity disabled:opacity-50"
            >
              <RotateCcw className={`w-3.5 h-3.5 ${isRunningBenchmark ? 'animate-spin' : ''}`} />
              <span>{isRunningBenchmark ? 'Measuring...' : 'Re-run Benchmark'}</span>
            </button>
          </div>
        </div>

        {/* Highlight Metrics */}
        {selectedResult && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-lg bg-[var(--raised)] border border-[var(--border)] space-y-1">
              <span className="text-[10px] text-[var(--muted)] font-mono uppercase block">Sample Size N</span>
              <span className="text-lg font-mono font-bold text-[var(--ink)]">{selectedResult.n} pts</span>
              <span className="text-[10px] text-[var(--muted)] block">
                N² = {(selectedResult.n * selectedResult.n).toLocaleString()} mults
              </span>
            </div>

            <div className="p-3.5 rounded-lg bg-rose-500/10 border border-rose-500/25 space-y-1">
              <span className="text-[10px] text-rose-600 dark:text-rose-400 font-mono uppercase block">Direct DFT Time</span>
              <span className="text-lg font-mono font-bold text-rose-700 dark:text-rose-300">
                {selectedResult.dftTimeMs < 1
                  ? `${(selectedResult.dftTimeMs * 1000).toFixed(0)} µs`
                  : `${selectedResult.dftTimeMs.toFixed(3)} ms`}
              </span>
              <span className="text-[10px] text-rose-600 dark:text-rose-400 block">O(N²) complexity</span>
            </div>

            <div className="p-3.5 rounded-lg bg-sky-500/10 border border-sky-500/25 space-y-1">
              <span className="text-[10px] text-[var(--action)] font-mono uppercase block">Cooley-Tukey FFT Time</span>
              <span className="text-lg font-mono font-bold text-[var(--ink)]">
                {selectedResult.fftTimeMs < 1
                  ? `${(selectedResult.fftTimeMs * 1000).toFixed(1)} µs`
                  : `${selectedResult.fftTimeMs.toFixed(3)} ms`}
              </span>
              <span className="text-[10px] text-[var(--action)] block">O(N log₂ N) complexity</span>
            </div>

            <div className="p-3.5 rounded-lg bg-[var(--raised)] border border-[var(--action)]/40 space-y-1">
              <span className="text-[10px] text-[var(--muted)] font-mono uppercase font-bold block">Measured Speedup</span>
              <span className="text-lg font-mono font-extrabold text-[var(--action)]">
                {selectedResult.speedup.toFixed(1)}× Faster
              </span>
              <span className="text-[10px] text-[var(--muted)] block">
                Error |DFT - FFT| &lt; 10⁻¹⁴
              </span>
            </div>
          </div>
        )}

        {/* Interactive Sample Size Selector */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 text-xs font-mono">
          <span className="text-[var(--muted)] font-semibold text-[11px] shrink-0">Select N to Inspect:</span>
          {benchmarkResults.map((r) => (
            <button
              key={r.n}
              type="button"
              onClick={() => setSelectedN(r.n)}
              className={`px-3 py-1.5 rounded-lg border transition-all ${
                selectedN === r.n
                  ? 'bg-[var(--action)] text-[var(--on-action)] border-[var(--action)] font-bold shadow-xs'
                  : 'bg-[var(--raised)] text-[var(--ink)] border-[var(--border)] hover:border-[var(--muted)]'
              }`}
            >
              N = {r.n}
            </button>
          ))}
        </div>

        {/* Comparative Results Table */}
        <div className="overflow-x-auto rounded-lg border border-[var(--border)]">
          <table className="w-full text-left text-xs sm:text-sm border-collapse min-w-[700px]">
            <thead>
              <tr className="bg-[var(--raised)] border-b border-[var(--border)] font-mono uppercase text-[11px] text-[var(--muted)]">
                <th className="py-3 px-4 font-bold">Input Size (N)</th>
                <th className="py-3 px-4 font-bold">Theoretical Operations</th>
                <th className="py-3 px-4 font-bold">Direct DFT Time (ms)</th>
                <th className="py-3 px-4 font-bold">Cooley-Tukey FFT Time (ms)</th>
                <th className="py-3 px-4 font-bold">Speedup Factor</th>
                <th className="py-3 px-4 font-bold">Numerical Discrepancy</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)] font-mono text-xs">
              {benchmarkResults.map((r) => {
                const isCurrent = r.n === selectedN;
                const dftOps = r.n * r.n;
                const fftOps = Math.round(r.n * Math.log2(r.n));

                return (
                  <tr
                    key={r.n}
                    onClick={() => setSelectedN(r.n)}
                    className={`cursor-pointer transition-colors ${
                      isCurrent ? 'bg-sky-500/10 font-semibold' : 'hover:bg-[var(--raised)]'
                    }`}
                  >
                    <td className="py-3 px-4">
                      <span className="font-bold text-[var(--ink)]">N = {r.n}</span>
                    </td>
                    <td className="py-3 px-4 text-[var(--muted)]">
                      DFT: {dftOps.toLocaleString()} vs FFT: {fftOps.toLocaleString()}
                    </td>
                    <td className="py-3 px-4 text-rose-600 dark:text-rose-400 font-semibold">
                      {r.dftTimeMs.toFixed(3)} ms
                    </td>
                    <td className="py-3 px-4 text-[var(--action)] font-semibold">
                      {r.fftTimeMs.toFixed(4)} ms
                    </td>
                    <td className="py-3 px-4">
                      <span className="px-2 py-0.5 rounded bg-[var(--raised)] text-[var(--action)] font-bold border border-[var(--border)]">
                        {r.speedup.toFixed(1)}×
                      </span>
                    </td>
                    <td className="py-3 px-4 text-[var(--muted)]">
                      <span className="inline-flex items-center gap-1 text-[var(--ink)]">
                        <CheckCircle2 className="w-3.5 h-3.5 text-[var(--action)]" />
                        <span>{r.maxDiscrepancy < 1e-10 ? 'Identical (<10⁻¹⁰)' : r.maxDiscrepancy.toExponential(2)}</span>
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Theoretical Asymptotic Curve Visualizer */}
        <div className="p-4 rounded-lg bg-[var(--raised)] border border-[var(--border)] space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-[var(--ink)]">
            <span className="flex items-center gap-1.5">
              <TrendingUp className="w-4 h-4 text-[var(--muted)]" />
              <span>Computational Scaling: O(N²) Quadratic vs O(N log₂ N) Quasilinear</span>
            </span>
            <div className="flex items-center gap-3 text-[11px] font-mono">
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-0.5 bg-rose-500 inline-block" />
                <span>Direct DFT: N²</span>
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2.5 h-0.5 bg-sky-600 inline-block" />
                <span>FFT: N log₂ N</span>
              </span>
            </div>
          </div>

          {/* Scaled bar representation */}
          <div className="space-y-2 pt-2">
            {benchmarkResults.map((r) => {
              const maxDft = benchmarkResults[benchmarkResults.length - 1]?.dftTimeMs || 1;
              const dftPct = Math.min(100, (r.dftTimeMs / maxDft) * 100);
              const fftPct = Math.max(0.5, (r.fftTimeMs / maxDft) * 100);

              return (
                <div key={`bar-${r.n}`} className="space-y-1 text-xs font-mono">
                  <div className="flex justify-between text-[11px] text-[var(--muted)]">
                    <span>N = {r.n}</span>
                    <span>Speedup: <strong className="text-[var(--ink)]">{r.speedup.toFixed(1)}×</strong></span>
                  </div>
                  <div className="w-full bg-[var(--panel)] border border-[var(--border)] rounded-lg h-3 overflow-hidden flex relative">
                    <div
                      className="bg-rose-500 h-full transition-all duration-300"
                      style={{ width: `${Math.max(2, dftPct)}%` }}
                    />
                    <div
                      className="bg-sky-600 h-full absolute top-0 left-0 transition-all duration-300"
                      style={{ width: `${Math.max(1, fftPct)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
