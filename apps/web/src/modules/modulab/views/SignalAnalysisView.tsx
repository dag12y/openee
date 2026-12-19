import React, { useState, useMemo } from 'react';
import {
  generateWaveform,
  simulateAM,
  simulateFM,
  simulatePSK,
  computeFFT,
  WaveformType,
} from '../services/dsp';
import { ScientificScopeCanvas } from '../components/ScientificScopeCanvas';
import { SpectrumAnalyzerCanvas } from '../components/SpectrumAnalyzerCanvas';
import { useSimulation } from '../context/SimulationContext';
import { OpenEEUnderlineTabs } from '../../WorkbenchChrome';

export const SignalAnalysisView: React.FC = () => {
  const { animTime } = useSimulation();
  const [selectedSignal, setSelectedSignal] = useState<'AM' | 'FM' | 'BPSK' | 'SquareHarmonics'>('AM');
  const [carrierFreq, setCarrierFreq] = useState<number>(10000); // 10 kHz
  const [messageFreq, setMessageFreq] = useState<number>(1000); // 1 kHz
  const [windowType, setWindowType] = useState<'hanning' | 'hamming' | 'rectangular'>('hanning');

  const fs = 100000;
  const duration = 0.005;

  const { t, samples, name } = useMemo(() => {
    if (selectedSignal === 'AM') {
      const sim = simulateAM({ Ac: 4, fc: carrierFreq, Am: 2.5, fm: messageFreq, mu: 0.8, fs, duration, timeOffset: animTime });
      return { t: sim.t, samples: sim.modulated, name: 'AM Signal' };
    } else if (selectedSignal === 'FM') {
      const sim = simulateFM({ Ac: 4, fc: carrierFreq, Am: 2.5, fm: messageFreq, deltaF: 3000, fs, duration, timeOffset: animTime });
      return { t: sim.t, samples: sim.modulated, name: 'FM Signal' };
    } else if (selectedSignal === 'BPSK') {
      const sim = simulatePSK({ type: 'BPSK', bits: [1, 0, 1, 1, 0, 0, 1, 0, 1, 1], symbolRate: 1000, fc: carrierFreq, Ac: 3, fs, timeOffset: animTime });
      return { t: sim.t, samples: sim.modulated, name: 'BPSK Signal' };
    } else {
      // Square Wave Harmonics demonstration (Fourier Series)
      const sim = generateWaveform('square', messageFreq, 3, 0, 0, fs, duration, animTime);
      return { t: sim.t, samples: sim.samples, name: 'Square Wave (Odd Harmonics)' };
    }
  }, [selectedSignal, carrierFreq, messageFreq, animTime]);

  // Compute FFT with selectable window (only when signal parameters or window change)
  const spectrum = useMemo(() => {
    let staticSamples: number[];
    if (selectedSignal === 'AM') {
      staticSamples = simulateAM({ Ac: 4, fc: carrierFreq, Am: 2.5, fm: messageFreq, mu: 0.8, fs, duration, timeOffset: 0 }).modulated;
    } else if (selectedSignal === 'FM') {
      staticSamples = simulateFM({ Ac: 4, fc: carrierFreq, Am: 2.5, fm: messageFreq, deltaF: 3000, fs, duration, timeOffset: 0 }).modulated;
    } else if (selectedSignal === 'BPSK') {
      staticSamples = simulatePSK({ type: 'BPSK', bits: [1, 0, 1, 1, 0, 0, 1, 0, 1, 1], symbolRate: 1000, fc: carrierFreq, Ac: 3, fs, timeOffset: 0 }).modulated;
    } else {
      staticSamples = generateWaveform('square', messageFreq, 3, 0, 0, fs, duration, 0).samples;
    }
    return computeFFT(staticSamples, fs, windowType);
  }, [selectedSignal, carrierFreq, messageFreq, windowType]);

  // Calculate detailed electrical metrics
  const analysisMetrics = useMemo(() => {
    let sum = 0;
    let sumSq = 0;
    let peak = 0;
    let min = Infinity;
    let max = -Infinity;

    for (let i = 0; i < samples.length; i++) {
      const v = samples[i]!;
      sum += v;
      sumSq += v * v;
      if (Math.abs(v) > peak) peak = Math.abs(v);
      if (v < min) min = v;
      if (v > max) max = v;
    }

    const mean = sum / (samples.length || 1);
    const rms = Math.sqrt(sumSq / (samples.length || 1));
    const crestFactor = rms > 0 ? peak / rms : 0;
    const vpp = max - min;

    return {
      peak,
      vpp,
      rms,
      mean,
      crestFactor,
      fftBins: spectrum.frequencies.length,
      peakFreq: spectrum.peakFreq,
      estBw: spectrum.bandwidthEstimate,
    };
  }, [samples, spectrum]);

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Signal Tabs */}
      <OpenEEUnderlineTabs
        tabs={[
          { id: 'AM', label: 'AM' },
          { id: 'FM', label: 'FM' },
          { id: 'BPSK', label: 'BPSK' },
          { id: 'SquareHarmonics', label: 'Square Wave Harmonics' },
        ]}
        activeTab={selectedSignal}
        onChange={setSelectedSignal}
        ariaLabel="Signal analysis sources"
      />

      {/* Metrics Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
        <div className="bg-[var(--panel)] p-3.5 rounded-xl border border-[var(--border)]">
          <span className="text-[11px] text-[var(--muted)] block">Peak Voltage Vp</span>
          <span className="text-base font-mono font-bold text-[var(--ink)] tabular-nums">
            {analysisMetrics.peak.toFixed(2)} <span className="text-xs font-normal">V</span>
          </span>
        </div>
        <div className="bg-[var(--panel)] p-3.5 rounded-xl border border-[var(--border)]">
          <span className="text-[11px] text-[var(--muted)] block">Peak-to-Peak Vp-p</span>
          <span className="text-base font-mono font-bold text-[var(--ink)] tabular-nums">
            {analysisMetrics.vpp.toFixed(2)} <span className="text-xs font-normal">V</span>
          </span>
        </div>
        <div className="bg-[var(--panel)] p-3.5 rounded-xl border border-[var(--border)]">
          <span className="text-[11px] text-[var(--muted)] block">True RMS Value</span>
          <span className="text-base font-mono font-bold text-[var(--action)] tabular-nums">
            {analysisMetrics.rms.toFixed(3)} <span className="text-xs font-normal">V</span>
          </span>
        </div>
        <div className="bg-[var(--panel)] p-3.5 rounded-xl border border-[var(--border)]">
          <span className="text-[11px] text-[var(--muted)] block">Crest Factor</span>
          <span className="text-base font-mono font-bold text-[var(--ink)] tabular-nums">
            {analysisMetrics.crestFactor.toFixed(2)}
          </span>
        </div>
        <div className="bg-[var(--panel)] p-3.5 rounded-xl border border-[var(--border)]">
          <span className="text-[11px] text-[var(--muted)] block">Peak Frequency</span>
          <span className="text-base font-mono font-bold text-[var(--action)] tabular-nums">
            {(analysisMetrics.peakFreq / 1000).toFixed(2)} <span className="text-xs font-normal">kHz</span>
          </span>
        </div>
        <div className="bg-[var(--panel)] p-3.5 rounded-xl border border-[var(--border)]">
          <span className="text-[11px] text-[var(--muted)] block">Est Bandwidth</span>
          <span className="text-base font-mono font-bold text-[var(--ink)] tabular-nums">
            {(analysisMetrics.estBw / 1000).toFixed(2)} <span className="text-xs font-normal">kHz</span>
          </span>
        </div>
      </div>

      {/* Grid: Controls vs Visualizers */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 space-y-4">
          <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-4 space-y-4">
            <h3 className="text-sm font-semibold text-[var(--ink)] pb-2 border-b border-[var(--border)]">
              Analyzer Configuration
            </h3>

            <div>
              <label className="block text-xs font-medium text-[var(--ink)] mb-1.5">
                FFT Windowing Function
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {(['hanning', 'hamming', 'rectangular'] as const).map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => setWindowType(w)}
                    className={`py-1 text-xs capitalize rounded-lg border transition-colors cursor-pointer ${
                      windowType === w
                        ? 'bg-[var(--action)] text-[var(--on-action)] border-[var(--action)] font-semibold'
                        : 'bg-[var(--raised)] border-[var(--border)] text-[var(--muted)] hover:text-[var(--ink)]'
                    }`}
                  >
                    {w}
                  </button>
                ))}
              </div>
              <span className="text-[11px] text-[var(--muted)] block mt-1">
                Hanning and Hamming minimize spectral leakage around peaks.
              </span>
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-[var(--muted)]">Carrier / Center Freq:</span>
                <span className="font-mono font-semibold text-[var(--action)] tabular-nums">
                  {(carrierFreq / 1000).toFixed(1)} kHz
                </span>
              </div>
              <input
                type="range"
                data-ai="carrier frequency" data-unit="Hz"
                min="5000"
                max="25000"
                step="500"
                value={carrierFreq}
                onChange={(e) => setCarrierFreq(parseInt(e.target.value))}
                className="studio-slider w-full cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-[var(--muted)]">Fundamental / Message Freq:</span>
                <span className="font-mono font-semibold text-[var(--action)] tabular-nums">{messageFreq} Hz</span>
              </div>
              <input
                type="range"
                data-ai="message frequency" data-unit="Hz"
                min="200"
                max="2500"
                step="100"
                value={messageFreq}
                onChange={(e) => setMessageFreq(parseInt(e.target.value))}
                className="studio-slider w-full cursor-pointer"
              />
            </div>
          </div>
        </div>

        <div className="lg:col-span-8 space-y-5">
          <ScientificScopeCanvas
            title={`Time-Domain Trace: ${name}`}
            t={t}
            traces={[
              {
                id: 'sig',
                name,
                color: '#0369A1',
                data: samples,
              },
            ]}
            height={270}
          />

          <SpectrumAnalyzerCanvas
            title={`High-Resolution FFT Spectrum (${windowType.toUpperCase()} Window)`}
            spectrum={spectrum}
            height={260}
          />
        </div>
      </div>
    </div>
  );
};
