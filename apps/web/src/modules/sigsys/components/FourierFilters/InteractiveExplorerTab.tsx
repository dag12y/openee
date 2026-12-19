/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { SignalParameters, FourierAnalysisResult } from './types';
import TimeDomainChart from './TimeDomainChart';
import FrequencySpectrumChart from './FrequencySpectrumChart';
import ComplexSpectrumPanel from './ComplexSpectrumPanel';
import NumericalResultsPanel from './NumericalResultsPanel';
import EducationalPanel from './EducationalPanel';
import { ExplanationToggle } from '../../../WorkbenchChrome';
import KatexMath from '../FourierTransforms/KatexMath';
import {
  Sliders,
  RotateCcw,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  Play,
  TrendingUp,
  Bookmark,
} from 'lucide-react';

interface Props {
  params: SignalParameters;
  analysis: FourierAnalysisResult;
  onUpdateParam: (key: keyof SignalParameters, value: number) => void;
  onResetParams: () => void;
  onApplyPreset: (name: string, preset: SignalParameters) => void;
}

export default function InteractiveExplorerTab({
  params,
  analysis,
  onUpdateParam,
  onResetParams,
  onApplyPreset,
}: Props) {
  const [spectrumMode, setSpectrumMode] = useState<'single-sided' | 'two-sided'>('single-sided');
  const [hoveredBinIndex, setHoveredBinIndex] = useState<number | null>(null);

  return (
    <div className="space-y-6">
      {/* ========================================================================= */}
      {/* MAIN 2-COLUMN WORKBENCH: SIMULATION CARDS (LEFT) + PARAMETERS (RIGHT)     */}
      {/* ========================================================================= */}
      <div className="flex flex-col lg:flex-row gap-6 items-start w-full">
        {/* ========================================================================= */}
        {/* LEFT COLUMN: VERTICALLY ARRANGED TALL SIMULATION CARDS (PURE WHITE)        */}
        {/* ========================================================================= */}
        <div className="flex-1 min-w-0 space-y-6 w-full">
          {/* SIMULATION CARD 1: TIME DOMAIN SIGNAL & SAMPLING */}
          <TimeDomainChart samples={analysis.samples} params={params} />

          {/* SIMULATION CARD 2: FREQUENCY SPECTRUM MAGNITUDE |X(f)| */}
          <FrequencySpectrumChart
            analysis={analysis}
            params={params}
            spectrumMode={spectrumMode}
            onSpectrumModeChange={setSpectrumMode}
            hoveredBinIndex={hoveredBinIndex}
            onHoverBinIndexChange={setHoveredBinIndex}
          />

          {/* SIMULATION CARD 3 (SECTION 2.C): EXPANDED COMPLEX SPECTRUM & ESD */}
          <ComplexSpectrumPanel
            analysis={analysis}
            params={params}
            spectrumMode={spectrumMode}
            onSpectrumModeChange={setSpectrumMode}
            hoveredBinIndex={hoveredBinIndex}
            onHoverBinIndexChange={setHoveredBinIndex}
          />
        </div>

        {/* ========================================================================= */}
        {/* RIGHT COLUMN: TALL SCROLLABLE SIDEBAR FOR PARAMETERS                      */}
        {/* ========================================================================= */}
        <div className="w-full lg:w-80 xl:w-88 shrink-0 space-y-4 lg:sticky lg:top-4 overflow-y-auto pr-1">
          {/* PARAMETER CARD 1: INTERACTIVE SIGNAL PARAMETERS */}
          <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-[var(--border)]">
              <div className="flex items-center gap-2">
                <Sliders className="w-4 h-4 text-[var(--muted)]" />
                <span className="font-bold text-xs tracking-wider uppercase font-mono text-[var(--ink)]">
                  Signal Parameters
                </span>
              </div>
              <button
                type="button"
                onClick={onResetParams}
                className="flex items-center gap-1 text-[11px] text-[var(--muted)] hover:text-[var(--ink)] font-semibold transition-colors"
                title="Reset to defaults"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset</span>
              </button>
            </div>

            {/* 1. Amplitude Control */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[var(--muted)] flex items-center gap-1">
                  <span>Amplitude</span>
                  <KatexMath math="(A)" />
                  <span>:</span>
                </span>
                <span className="font-mono font-bold text-[var(--ink)]">{params.amplitude.toFixed(2)} V</span>
              </div>
              <input
                type="range"
                data-ai="amplitude" data-unit="V"
                min="0.1"
                max="5"
                step="0.1"
                value={params.amplitude}
                onChange={(e) => onUpdateParam('amplitude', parseFloat(e.target.value))}
                className="studio-slider w-full"
              />
              <div className="flex items-center justify-between text-[10px] text-[var(--muted)] font-mono">
                <span>0.1 V</span>
                <input
                  type="number"
                  min="0.01"
                  max="20"
                  step="0.1"
                  value={params.amplitude}
                  onChange={(e) => onUpdateParam('amplitude', parseFloat(e.target.value) || 0.1)}
                  className="w-16 px-1.5 py-0.5 rounded border border-[var(--border)] bg-[var(--raised)] text-right text-xs font-mono font-semibold text-[var(--ink)]"
                  aria-label="Amplitude exact value in volts"
                />
                <span>5.0 V</span>
              </div>
            </div>

            {/* 2. Signal Frequency Control */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[var(--muted)] flex items-center gap-1">
                  <span>Frequency</span>
                  <KatexMath math="(f_0)" />
                  <span>:</span>
                </span>
                <span className="font-mono font-bold text-[var(--ink)]">{params.frequency.toFixed(1)} Hz</span>
              </div>
              <input
                type="range"
                data-ai="frequency" data-unit="Hz"
                min="1"
                max="70"
                step="0.5"
                value={params.frequency}
                onChange={(e) => onUpdateParam('frequency', parseFloat(e.target.value))}
                className="studio-slider w-full"
              />
              <div className="flex items-center justify-between text-[10px] text-[var(--muted)] font-mono">
                <span>1.0 Hz</span>
                <input
                  type="number"
                  min="0.1"
                  max="200"
                  step="0.5"
                  value={params.frequency}
                  onChange={(e) => onUpdateParam('frequency', parseFloat(e.target.value) || 1)}
                  className="w-16 px-1.5 py-0.5 rounded border border-[var(--border)] bg-[var(--raised)] text-right text-xs font-mono font-semibold text-[var(--ink)]"
                  aria-label="Signal frequency in Hertz"
                />
                <span>70 Hz</span>
              </div>
            </div>

            {/* 3. Sampling Frequency Control */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[var(--muted)] flex items-center gap-1">
                  <span>Sampling Rate</span>
                  <KatexMath math="(F_s)" />
                  <span>:</span>
                  {analysis.isNyquistSatisfied ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-[var(--action)] inline ml-1" />
                  ) : (
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-500 inline ml-1" />
                  )}
                </span>
                <span
                  className={`font-mono font-bold ${
                    analysis.isNyquistSatisfied ? 'text-[var(--ink)]' : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  {params.samplingRate.toFixed(0)} Hz
                </span>
              </div>
              <input
                type="range"
                data-ai="sampling frequency" data-unit="Hz"
                min="10"
                max="250"
                step="5"
                value={params.samplingRate}
                onChange={(e) => onUpdateParam('samplingRate', parseFloat(e.target.value))}
                className="studio-slider w-full"
              />
              <div className="flex items-center justify-between text-[10px] text-[var(--muted)] font-mono">
                <span>10 Hz</span>
                <input
                  type="number"
                  min="2"
                  max="1000"
                  step="1"
                  value={params.samplingRate}
                  onChange={(e) => onUpdateParam('samplingRate', parseFloat(e.target.value) || 10)}
                  className="w-16 px-1.5 py-0.5 rounded border border-[var(--border)] bg-[var(--raised)] text-right text-xs font-mono font-semibold text-[var(--ink)]"
                  aria-label="Sampling rate in Hertz"
                />
                <span>250 Hz</span>
              </div>
            </div>

            {/* 4. Number of Samples Control */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[var(--muted)] flex items-center gap-1">
                  <span>Sample Count</span>
                  <KatexMath math="(N)" />
                  <span>:</span>
                </span>
                <span className="font-mono font-bold text-[var(--ink)]">{params.sampleCount} pts</span>
              </div>
              <input
                type="range"
                data-ai="sample count"
                min="16"
                max="256"
                step="1"
                value={params.sampleCount}
                onChange={(e) => onUpdateParam('sampleCount', parseInt(e.target.value, 10))}
                className="studio-slider w-full"
              />
              <div className="flex items-center justify-between text-[10px] text-[var(--muted)] font-mono">
                <span>16</span>
                <div className="flex items-center gap-1">
                  {[64, 100, 128, 256].map((cnt) => (
                    <button
                      key={cnt}
                      type="button"
                      onClick={() => onUpdateParam('sampleCount', cnt)}
                      className={`px-1.5 py-0.5 rounded text-[10px] border transition-colors ${
                        params.sampleCount === cnt
                          ? 'bg-[var(--action)] text-[var(--on-action)] border-[var(--action)] font-bold'
                          : 'bg-[var(--raised)] text-[var(--muted)] border-[var(--border)] hover:text-[var(--ink)]'
                      }`}
                    >
                      {cnt}
                    </button>
                  ))}
                </div>
                <span>256</span>
              </div>
            </div>
          </div>

          {/* PARAMETER CARD 2: ALL REQUIRED VERIFICATION BENCHMARKS */}
          <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-5 shadow-sm space-y-3">
            <span className="text-xs font-bold text-[var(--ink)] block border-b border-[var(--border)] pb-2">
              Verification Test Benchmarks:
            </span>
            <div className="grid grid-cols-2 gap-2 text-xs">
              {/* Test A */}
              <button
                type="button"
                onClick={() =>
                  onApplyPreset('Test A: 10 Hz Standard Sine', {
                    amplitude: 1.0,
                    frequency: 10.0,
                    samplingRate: 100.0,
                    sampleCount: 100,
                  })
                }
                className={`p-2 rounded-lg border text-left font-medium transition-colors ${
                  params.amplitude === 1 &&
                  params.frequency === 10 &&
                  params.samplingRate === 100 &&
                  params.sampleCount === 100
                    ? 'bg-[var(--action)] text-[var(--on-action)] border-[var(--action)] font-bold'
                    : 'bg-[var(--raised)] hover:border-[var(--muted)] text-[var(--ink)] border-[var(--border)]'
                }`}
              >
                <span className="block font-bold">Test A</span>
                <span
                  className={`text-[10px] font-mono ${
                    params.amplitude === 1 &&
                    params.frequency === 10 &&
                    params.samplingRate === 100 &&
                    params.sampleCount === 100
                      ? 'opacity-85'
                      : 'text-[var(--muted)]'
                  }`}
                >
                  10 Hz Standard
                </span>
              </button>

              {/* Test B */}
              <button
                type="button"
                onClick={() =>
                  onApplyPreset('Test B: 20 Hz Sine Wave', {
                    amplitude: 1.0,
                    frequency: 20.0,
                    samplingRate: 100.0,
                    sampleCount: 100,
                  })
                }
                className={`p-2 rounded-lg border text-left font-medium transition-colors ${
                  params.amplitude === 1 &&
                  params.frequency === 20 &&
                  params.samplingRate === 100 &&
                  params.sampleCount === 100
                    ? 'bg-[var(--action)] text-[var(--on-action)] border-[var(--action)] font-bold'
                    : 'bg-[var(--raised)] hover:border-[var(--muted)] text-[var(--ink)] border-[var(--border)]'
                }`}
              >
                <span className="block font-bold">Test B</span>
                <span
                  className={`text-[10px] font-mono ${
                    params.amplitude === 1 &&
                    params.frequency === 20 &&
                    params.samplingRate === 100 &&
                    params.sampleCount === 100
                      ? 'opacity-85'
                      : 'text-[var(--muted)]'
                  }`}
                >
                  20 Hz Fast
                </span>
              </button>

              {/* Test C */}
              <button
                type="button"
                onClick={() =>
                  onApplyPreset('Test C: Amplitude Change (A = 2.0 V)', {
                    amplitude: 2.0,
                    frequency: 10.0,
                    samplingRate: 100.0,
                    sampleCount: 100,
                  })
                }
                className={`p-2 rounded-lg border text-left font-medium transition-colors ${
                  params.amplitude === 2 &&
                  params.frequency === 10 &&
                  params.samplingRate === 100 &&
                  params.sampleCount === 100
                    ? 'bg-[var(--action)] text-[var(--on-action)] border-[var(--action)] font-bold'
                    : 'bg-[var(--raised)] hover:border-[var(--muted)] text-[var(--ink)] border-[var(--border)]'
                }`}
              >
                <span className="block font-bold">Test C</span>
                <span
                  className={`text-[10px] font-mono ${
                    params.amplitude === 2 &&
                    params.frequency === 10 &&
                    params.samplingRate === 100 &&
                    params.sampleCount === 100
                      ? 'opacity-85'
                      : 'text-[var(--muted)]'
                  }`}
                >
                  A = 2.0 V
                </span>
              </button>

              {/* Test D: Spectral Leakage (10.5 Hz) */}
              <button
                type="button"
                onClick={() =>
                  onApplyPreset('Test D: Spectral Leakage (10.5 Hz)', {
                    amplitude: 1.0,
                    frequency: 10.5,
                    samplingRate: 100.0,
                    sampleCount: 100,
                  })
                }
                className={`p-2 rounded-lg border text-left font-medium transition-colors ${
                  params.amplitude === 1 &&
                  params.frequency === 10.5 &&
                  params.samplingRate === 100 &&
                  params.sampleCount === 100
                    ? 'bg-[var(--action)] text-[var(--on-action)] border-[var(--action)] font-bold'
                    : 'bg-[var(--raised)] hover:border-[var(--muted)] text-[var(--ink)] border-[var(--border)]'
                }`}
              >
                <span className="block font-bold">Test D</span>
                <span
                  className={`text-[10px] font-mono ${
                    params.amplitude === 1 &&
                    params.frequency === 10.5 &&
                    params.samplingRate === 100 &&
                    params.sampleCount === 100
                      ? 'opacity-85'
                      : 'text-[var(--action)]'
                  }`}
                >
                  10.5 Hz Leakage
                </span>
              </button>

              {/* Test E: Aliasing (60 Hz sampled at 100 Hz) */}
              <button
                type="button"
                onClick={() =>
                  onApplyPreset('Test E: Aliasing (60 Hz at Fs = 100 Hz)', {
                    amplitude: 1.0,
                    frequency: 60.0,
                    samplingRate: 100.0,
                    sampleCount: 100,
                  })
                }
                className={`p-2 rounded-lg border text-left font-medium transition-colors ${
                  params.frequency === 60 && params.samplingRate === 100
                    ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40 font-bold'
                    : 'bg-[var(--raised)] hover:border-[var(--muted)] text-[var(--ink)] border-[var(--border)]'
                }`}
              >
                <span className="block font-bold">Test E</span>
                <span className="text-[10px] text-amber-600 dark:text-amber-400 font-mono">60 Hz Aliasing</span>
              </button>

              {/* Test F: Nyquist Violation (10 Hz at Fs = 15 Hz) */}
              <button
                type="button"
                onClick={() =>
                  onApplyPreset('Test F: Nyquist Violation (Fs = 15 Hz)', {
                    amplitude: 1.0,
                    frequency: 10.0,
                    samplingRate: 15.0,
                    sampleCount: 60,
                  })
                }
                className={`p-2 rounded-lg border text-left font-medium transition-colors ${
                  params.samplingRate === 15 && params.frequency === 10
                    ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40 font-bold'
                    : 'bg-[var(--raised)] hover:border-[var(--muted)] text-[var(--ink)] border-[var(--border)]'
                }`}
              >
                <span className="block font-bold">Test F</span>
                <span className="text-[10px] text-amber-600 dark:text-amber-400 font-mono">Fs = 15 Hz Fold</span>
              </button>
            </div>
          </div>

          {/* PARAMETER CARD 3: REAL-TIME SPECTRAL METRICS */}
          <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-5 shadow-sm space-y-3">
            <span className="font-bold text-xs tracking-wider uppercase font-mono text-[var(--ink)] block border-b border-[var(--border)] pb-2">
              Spectral Resolution
            </span>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="p-2.5 rounded-lg bg-[var(--raised)] border border-[var(--border)] space-y-1">
                <span className="text-[10px] text-[var(--muted)] block">
                  <KatexMath math="\Delta f = \frac{F_s}{N}" />
                </span>
                <span className="text-sm font-mono font-bold text-[var(--ink)] block">
                  {analysis.frequencyResolution.toFixed(3)} Hz
                </span>
              </div>

              <div className="p-2.5 rounded-lg bg-[var(--raised)] border border-[var(--border)] space-y-1">
                <span className="text-[10px] text-[var(--muted)] block">
                  <KatexMath math="f_{\text{Nyq}} = \frac{F_s}{2}" />
                </span>
                <span className="text-sm font-mono font-bold text-[var(--ink)] block">
                  {analysis.nyquistFrequency.toFixed(1)} Hz
                </span>
              </div>

              <div className="p-2.5 rounded-lg bg-[var(--raised)] border border-[var(--border)] space-y-1">
                <span className="text-[10px] text-[var(--muted)] block">
                  <KatexMath math="T_{\text{obs}} = \frac{N}{F_s}" />
                </span>
                <span className="text-sm font-mono font-bold text-[var(--ink)] block">
                  {analysis.observationDuration.toFixed(3)} s
                </span>
              </div>

              <div className="p-2.5 rounded-lg bg-[var(--raised)] border border-[var(--border)] space-y-1">
                <span className="text-[10px] text-[var(--muted)] block">
                  <KatexMath math="f_{\text{peak}} = k^* \Delta f" />
                </span>
                <span className="text-sm font-mono font-bold text-[var(--action)] block">
                  {analysis.dominantFrequency.toFixed(2)} Hz
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* FULL-WIDTH CARD: MATHEMATICAL INVARIANTS & SPECTRAL QUANTITIES */}
      <div className="w-full pt-2">
        <NumericalResultsPanel params={params} analysis={analysis} />
      </div>

      <ExplanationToggle title="Time Domain vs. Frequency Domain & DFT">
        <EducationalPanel />
      </ExplanationToggle>
    </div>
  );
}
