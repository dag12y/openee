import React, { useState, useMemo } from 'react';
import { WaveformType, generateWaveform, computeFFT } from '../services/dsp';
import { ScientificScopeCanvas } from '../components/ScientificScopeCanvas';
import { SpectrumAnalyzerCanvas } from '../components/SpectrumAnalyzerCanvas';
import { useSimulation } from '../context/SimulationContext';
import { RotateCcw } from 'lucide-react';

export const SignalGeneratorView: React.FC = () => {
  const { animTime } = useSimulation();

  // Message parameters
  const [msgWaveType, setMsgWaveType] = useState<WaveformType>('sine');
  const [Am, setAm] = useState<number>(2.0);
  const [fm, setFm] = useState<number>(1000); // 1 kHz
  const [phiM, setPhiM] = useState<number>(0);
  const [dcOffsetM, setDcOffsetM] = useState<number>(0);

  // Carrier parameters
  const [Ac, setAc] = useState<number>(4.0);
  const [fc, setFc] = useState<number>(10000); // 10 kHz
  const [phiC, setPhiC] = useState<number>(0);
  const [dcOffsetC, setDcOffsetC] = useState<number>(0);

  // System parameters
  const [fs, setFs] = useState<number>(100000); // 100 kHz
  const [duration, setDuration] = useState<number>(0.004); // 4 ms

  // Calculate message and carrier
  const { message, carrier, metrics } = useMemo(() => {
    const msg = generateWaveform(msgWaveType, fm, Am, (phiM * Math.PI) / 180, dcOffsetM, fs, duration, animTime);
    const car = generateWaveform('cosine', fc, Ac, (phiC * Math.PI) / 180, dcOffsetC, fs, duration, animTime);

    // Calculate electrical metrics
    let sumM2 = 0;
    let peakM = 0;
    let minM = Infinity;
    let maxM = -Infinity;

    for (let i = 0; i < msg.samples.length; i++) {
      const v = msg.samples[i]!;
      sumM2 += v * v;
      if (Math.abs(v) > peakM) peakM = Math.abs(v);
      if (v < minM) minM = v;
      if (v > maxM) maxM = v;
    }
    const rmsM = Math.sqrt(sumM2 / (msg.samples.length || 1));
    const vppM = maxM - minM;
    const periodM = 1 / (fm || 1);
    const numCyclesM = duration * fm;

    let sumC2 = 0;
    for (let i = 0; i < car.samples.length; i++) {
      sumC2 += car.samples[i]! * car.samples[i]!;
    }
    const rmsC = Math.sqrt(sumC2 / (car.samples.length || 1));
    const periodC = 1 / (fc || 1);

    return {
      message: msg,
      carrier: car,
      metrics: {
        msgRms: rmsM,
        msgVpp: vppM,
        msgPeriodMs: periodM * 1000,
        msgCycles: numCyclesM,
        carRms: rmsC,
        carPeriodUs: periodC * 1000000,
        sampleCount: msg.samples.length,
      },
    };
  }, [msgWaveType, Am, fm, phiM, dcOffsetM, Ac, fc, phiC, dcOffsetC, fs, duration, animTime]);

  // FFT for message and carrier (independent of animTime so live play doesn't recompute FFTs every frame)
  const msgSpectrum = useMemo(
    () => computeFFT(generateWaveform(msgWaveType, fm, Am, (phiM * Math.PI) / 180, dcOffsetM, fs, duration, 0).samples, fs, 'hanning'),
    [msgWaveType, fm, Am, phiM, dcOffsetM, fs, duration]
  );
  const carSpectrum = useMemo(
    () => computeFFT(generateWaveform('cosine', fc, Ac, (phiC * Math.PI) / 180, dcOffsetC, fs, duration, 0).samples, fs, 'hanning'),
    [fc, Ac, phiC, dcOffsetC, fs, duration]
  );

  const handleResetDefaults = () => {
    setMsgWaveType('sine');
    setAm(2.0);
    setFm(1000);
    setPhiM(0);
    setDcOffsetM(0);
    setAc(4.0);
    setFc(10000);
    setPhiC(0);
    setDcOffsetC(0);
    setFs(100000);
    setDuration(0.004);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Compact Action Strip */}
      <div className="flex items-center justify-end">
        <button
          type="button"
          onClick={handleResetDefaults}
          className="openee-ctl-btn"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Reset Parameters</span>
        </button>
      </div>

      {/* Grid: Controls and Waveform Scopes */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Controls Deck (Left 4 cols) */}
        <div className="lg:col-span-4 space-y-4">
          {/* Message Signal Controls */}
          <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-4 space-y-4">
            <div className="flex items-center justify-between border-b border-[var(--border)] pb-2">
              <h3 className="text-sm font-semibold text-[var(--ink)]">
                Message Signal m(t)
              </h3>
              <span className="text-[11px] font-mono text-[var(--muted)]">Baseband</span>
            </div>

            {/* Waveform Selector */}
            <div>
              <label className="block text-xs font-medium text-[var(--ink)] mb-1.5">
                Waveform Shape
              </label>
              <div className="grid grid-cols-3 gap-1.5">
                {(['sine', 'cosine', 'square', 'triangle', 'sawtooth'] as WaveformType[]).map(
                  (type) => (
                    <button
                      key={type}
                      type="button"
                      onClick={() => setMsgWaveType(type)}
                      className={`px-2 py-1 text-xs capitalize rounded-lg border transition-colors cursor-pointer ${
                        msgWaveType === type
                          ? 'bg-[var(--action)] text-[var(--on-action)] border-[var(--action)] font-semibold'
                          : 'bg-[var(--raised)] border-[var(--border)] text-[var(--muted)] hover:text-[var(--ink)]'
                      }`}
                    >
                      {type}
                    </button>
                  )
                )}
              </div>
            </div>

            {/* Am */}
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-[var(--muted)]">Amplitude (Am):</span>
                <span className="font-mono font-semibold text-[var(--ink)] tabular-nums">{Am.toFixed(2)} V</span>
              </div>
              <input
                type="range"
                data-ai="message amplitude" data-unit="V"
                min="0.1"
                max="10"
                step="0.1"
                value={Am}
                onChange={(e) => setAm(parseFloat(e.target.value))}
                className="studio-slider w-full cursor-pointer"
              />
            </div>

            {/* fm */}
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-[var(--muted)]">Frequency (fm):</span>
                <span className="font-mono font-semibold text-[var(--ink)] tabular-nums">{fm} Hz</span>
              </div>
              <input
                type="range"
                data-ai="message frequency" data-unit="Hz"
                min="100"
                max="5000"
                step="50"
                value={fm}
                onChange={(e) => setFm(parseFloat(e.target.value))}
                className="studio-slider w-full cursor-pointer"
              />
            </div>

            {/* Phase */}
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-[var(--muted)]">Phase (φm):</span>
                <span className="font-mono font-semibold text-[var(--ink)] tabular-nums">{phiM}°</span>
              </div>
              <input
                type="range"
                data-ai="message phase" data-unit="°"
                min="0"
                max="360"
                step="15"
                value={phiM}
                onChange={(e) => setPhiM(parseFloat(e.target.value))}
                className="studio-slider w-full cursor-pointer"
              />
            </div>

            {/* DC Offset */}
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-[var(--muted)]">DC Offset:</span>
                <span className="font-mono font-semibold text-[var(--ink)] tabular-nums">{dcOffsetM.toFixed(1)} V</span>
              </div>
              <input
                type="range"
                data-ai="dc offset" data-unit="V"
                min="-5"
                max="5"
                step="0.5"
                value={dcOffsetM}
                onChange={(e) => setDcOffsetM(parseFloat(e.target.value))}
                className="studio-slider w-full cursor-pointer"
              />
            </div>
          </div>

          {/* Carrier Signal Controls */}
          <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-4 space-y-4">
            <div className="flex items-center justify-between border-b border-[var(--border)] pb-2">
              <h3 className="text-sm font-semibold text-[var(--ink)]">
                Carrier Signal c(t)
              </h3>
              <span className="text-[11px] font-mono text-[var(--muted)]">RF Local Osc</span>
            </div>

            {/* Ac */}
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-[var(--muted)]">Carrier Amplitude (Ac):</span>
                <span className="font-mono font-semibold text-[var(--ink)] tabular-nums">{Ac.toFixed(2)} V</span>
              </div>
              <input
                type="range"
                data-ai="carrier amplitude" data-unit="V"
                min="0.5"
                max="10"
                step="0.5"
                value={Ac}
                onChange={(e) => setAc(parseFloat(e.target.value))}
                className="studio-slider w-full cursor-pointer"
              />
            </div>

            {/* fc */}
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-[var(--muted)]">Carrier Frequency (fc):</span>
                <span className="font-mono font-semibold text-[var(--ink)] tabular-nums">{(fc / 1000).toFixed(1)} kHz</span>
              </div>
              <input
                type="range"
                data-ai="carrier frequency" data-unit="Hz"
                min="5000"
                max="30000"
                step="500"
                value={fc}
                onChange={(e) => setFc(parseFloat(e.target.value))}
                className="studio-slider w-full cursor-pointer"
              />
            </div>

            {/* Carrier Phase */}
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-[var(--muted)]">Carrier Phase (φc):</span>
                <span className="font-mono font-semibold text-[var(--ink)] tabular-nums">{phiC}°</span>
              </div>
              <input
                type="range"
                data-ai="carrier phase" data-unit="°"
                min="0"
                max="360"
                step="15"
                value={phiC}
                onChange={(e) => setPhiC(parseFloat(e.target.value))}
                className="studio-slider w-full cursor-pointer"
              />
            </div>
          </div>

          {/* Timebase / Sampling */}
          <div className="bg-[var(--raised)] border border-[var(--border)] rounded-xl p-4 text-xs space-y-2.5">
            <h4 className="font-semibold text-[var(--ink)]">Timebase & Sampling Rate</h4>
            <div className="grid grid-cols-2 gap-2 text-[11px] font-mono">
              <div className="bg-[var(--panel)] p-2 rounded border border-[var(--border)]">
                <span className="text-[var(--muted)] block">Sampling Freq (fs)</span>
                <span className="font-bold text-[var(--action)] tabular-nums">{(fs / 1000).toFixed(0)} kHz</span>
              </div>
              <div className="bg-[var(--panel)] p-2 rounded border border-[var(--border)]">
                <span className="text-[var(--muted)] block">Duration</span>
                <span className="font-bold text-[var(--action)] tabular-nums">{(duration * 1000).toFixed(1)} ms</span>
              </div>
            </div>
          </div>
        </div>

        {/* Display Scopes & Metrics (Right 8 cols) */}
        <div className="lg:col-span-8 space-y-5">
          {/* Electrical Measurement Cards Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-[var(--panel)] p-3 rounded-xl border border-[var(--border)]">
              <span className="text-[11px] text-[var(--muted)] block">Message RMS</span>
              <span className="text-base font-mono font-bold text-[var(--ink)] tabular-nums">
                {metrics.msgRms.toFixed(3)} <span className="text-xs font-normal">V</span>
              </span>
            </div>
            <div className="bg-[var(--panel)] p-3 rounded-xl border border-[var(--border)]">
              <span className="text-[11px] text-[var(--muted)] block">Message Vp-p</span>
              <span className="text-base font-mono font-bold text-[var(--ink)] tabular-nums">
                {metrics.msgVpp.toFixed(2)} <span className="text-xs font-normal">V</span>
              </span>
            </div>
            <div className="bg-[var(--panel)] p-3 rounded-xl border border-[var(--border)]">
              <span className="text-[11px] text-[var(--muted)] block">Message Period Tm</span>
              <span className="text-base font-mono font-bold text-[var(--ink)] tabular-nums">
                {metrics.msgPeriodMs.toFixed(2)} <span className="text-xs font-normal">ms</span>
              </span>
            </div>
            <div className="bg-[var(--panel)] p-3 rounded-xl border border-[var(--border)]">
              <span className="text-[11px] text-[var(--muted)] block">Carrier Period Tc</span>
              <span className="text-base font-mono font-bold text-[var(--action)] tabular-nums">
                {metrics.carPeriodUs.toFixed(1)} <span className="text-xs font-normal">μs</span>
              </span>
            </div>
          </div>

          {/* Time Domain Oscilloscope */}
          <ScientificScopeCanvas
            title="Time-Domain Oscilloscope: Message & Carrier Overlay"
            t={message.t}
            traces={[
              {
                id: 'message',
                name: `m(t): ${msgWaveType} (${fm} Hz)`,
                color: '#2563EB',
                data: message.samples,
              },
              {
                id: 'carrier',
                name: `c(t): ${(fc / 1000).toFixed(1)} kHz`,
                color: '#D97706',
                data: carrier.samples,
              },
            ]}
            height={260}
          />

          {/* Spectral Domain */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <SpectrumAnalyzerCanvas
              title="Message Spectrum M(f)"
              spectrum={msgSpectrum}
              height={220}
            />
            <SpectrumAnalyzerCanvas
              title="Carrier Spectrum C(f)"
              spectrum={carSpectrum}
              height={220}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
