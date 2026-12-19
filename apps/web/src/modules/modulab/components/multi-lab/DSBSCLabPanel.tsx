import React, { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { Activity, Lock, Radio, CheckCircle2, AlertTriangle, Info } from 'lucide-react';
import { useAudioLab } from '../../context/AudioLabContext';
import { DEFAULT_DSBSC_CONFIG, simulateDSBSCSystem } from '../../dsp/dsbSc';
import { OscilloscopeCanvas } from '../am-lab/OscilloscopeCanvas';
import { SpectrumCanvas } from '../am-lab/SpectrumCanvas';
import { SharedLabHeader } from './SharedLabHeader';
import { ExplanationToggle } from '../../../WorkbenchChrome';

export const DSBSCLabPanel: React.FC = () => {
  const {
    rawMessage64,
    carrierFreqHz,
    carrierAmpV,
    bandlimitMessage,
    messageLpfCutoffHz,
    channel,
    playback,
    setAudioTracks,
    togglePlay,
    seek,
  } = useAudioLab();

  // DSB-SC Coherent vs Costas Controls
  const [rxView, setRxView] = useState<'compare' | 'coherent' | 'costas'>('compare');
  const [localPhaseErrorDeg, setLocalPhaseErrorDeg] = useState<number>(0);
  const [localFreqOffsetHz, setLocalFreqOffsetHz] = useState<number>(0);
  const [receiverLpfCutoffHz, setReceiverLpfCutoffHz] = useState<number>(3500);

  const [costasInitialPhaseDeg, setCostasInitialPhaseDeg] = useState<number>(50);
  const [costasInitialFreqOffsetHz, setCostasInitialFreqOffsetHz] = useState<number>(15);
  const [costasLoopGain, setCostasLoopGain] = useState<number>(1.0);
  const [costasArmLpfCutoffHz, setCostasArmLpfCutoffHz] = useState<number>(3500);

  const deferredInput = useDeferredValue({
    rawMessage64,
    carrierFreqHz,
    carrierAmpV,
    bandlimitMessage,
    messageLpfCutoffHz,
    localPhaseErrorDeg,
    localFreqOffsetHz,
    receiverLpfCutoffHz,
    costasInitialPhaseDeg,
    costasInitialFreqOffsetHz,
    costasLoopGain,
    costasArmLpfCutoffHz,
    channel,
  });

  const sim = useMemo(() => {
    return simulateDSBSCSystem(deferredInput.rawMessage64, {
      ...DEFAULT_DSBSC_CONFIG,
      carrierFreqHz: deferredInput.carrierFreqHz,
      carrierAmpV: deferredInput.carrierAmpV,
      bandlimitMessage: deferredInput.bandlimitMessage,
      messageLpfCutoffHz: deferredInput.messageLpfCutoffHz,
      messageBWHz: deferredInput.messageLpfCutoffHz,
      localPhaseErrorDeg: deferredInput.localPhaseErrorDeg,
      localFreqOffsetHz: deferredInput.localFreqOffsetHz,
      receiverLpfCutoffHz: deferredInput.receiverLpfCutoffHz,
      costasInitialPhaseDeg: deferredInput.costasInitialPhaseDeg,
      costasInitialFreqOffsetHz: deferredInput.costasInitialFreqOffsetHz,
      costasLoopGain: deferredInput.costasLoopGain,
      costasArmLpfCutoffHz: deferredInput.costasArmLpfCutoffHz,
      channel: deferredInput.channel,
    });
  }, [deferredInput]);

  useEffect(() => {
    setAudioTracks({
      original: sim.originalMessage,
      carrier: sim.carrier,
      dsbSc: sim.modulated,
      received: sim.received,
      product: sim.product,
      coherentRecovered: sim.coherentRecovered,
      costasRecovered: sim.costasRecovered,
    });
  }, [sim, setAudioTracks]);

  const isQuadNull = Math.abs(localPhaseErrorDeg) === 90 && localFreqOffsetHz === 0;

  return (
    <div className="space-y-4 font-body text-[var(--ink)]">
      <SharedLabHeader
        title="DSB-SC Transmitter, Coherent Detector & Costas Carrier Recovery"
        badge="SUPPRESSED CARRIER · 100% POWER EFFICIENCY"
        channelSnrDb={sim.channelSnrDb}
      />

      {/* Transmitter Waveform & Spectrum */}
      <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-4 space-y-4 shadow-[var(--shadow-sm)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] pb-3">
          <div className="flex items-center gap-2">
            <Radio className="w-4 h-4 text-[var(--action)]" />
            <h3 className="font-heading text-sm font-bold text-[var(--ink)]">
              Transmitter &amp; Channel Stage: s(t) = A_c m(t) cos(2πf_c t)
            </h3>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
            <span className="px-2 py-0.5 rounded bg-[var(--raised)] text-[var(--muted)] tabular-nums">
              Carrier Power: 0.00 W (Suppressed)
            </span>
            <span className="px-2 py-0.5 rounded bg-[var(--raised)] border border-[var(--border)] text-[var(--action)] font-semibold tabular-nums">
              Sideband Power: {sim.sidebandPowerW.toFixed(4)} W (100%)
            </span>
            <span className="px-2 py-0.5 rounded bg-[var(--raised)] text-[var(--muted)] tabular-nums">
              BW: {(sim.occupiedBandwidthHz / 1000).toFixed(2)} kHz (2B)
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
          <div className="xl:col-span-6 space-y-3">
            <OscilloscopeCanvas
              title="Baseband Message m(t)"
              formula="m(t) bandlimited & normalized ([-0.9, +0.9] V)"
              data={sim.originalMessage}
              color="#0284C7"
              height={150}
              isPlaying={playback.isPlaying && playback.activeTrack === 'original'}
              playbackTimeSec={playback.currentTimeSec}
              onTogglePlay={() => togglePlay('original')}
              onSeek={seek}
            />
            <OscilloscopeCanvas
              title="DSB-SC Modulated Signal s(t)"
              formula="s(t) = A_c · m(t) · cos(2πf_c t)  [180° phase reversals at m(t)=0]"
              data={sim.modulated}
              color="#7C3AED"
              overlays={[{ label: '+Envelope', color: '#0284C7', data: sim.originalMessage, dashed: true }]}
              height={165}
              defaultZoom={20}
              isPlaying={playback.isPlaying && playback.activeTrack === 'dsbSc'}
              playbackTimeSec={playback.currentTimeSec}
              onTogglePlay={() => togglePlay('dsbSc')}
              onSeek={seek}
              badgeText="Zero Carrier"
            />
          </div>

          <div className="xl:col-span-6 space-y-3">
            <SpectrumCanvas
              title="DSB-SC Passband FFT (8192-pt Hann)"
              spectrum={sim.spectra.modulated}
              color="#7C3AED"
              height={170}
              minFreqHz={Math.max(0, carrierFreqHz - messageLpfCutoffHz * 1.8)}
              maxFreqHz={Math.min(22050, carrierFreqHz + messageLpfCutoffHz * 1.8)}
              markers={[{ freqHz: carrierFreqHz, label: 'f_c (Null)', color: '#64748B' }]}
              bandwidthBand={{
                startHz: Math.max(0, carrierFreqHz - messageLpfCutoffHz),
                endHz: carrierFreqHz + messageLpfCutoffHz,
                label: `2B = ${(sim.occupiedBandwidthHz / 1000).toFixed(1)} kHz`,
              }}
            />
            <OscilloscopeCanvas
              title="Received Channel Signal r(t)"
              formula="r(t) = α · s_shifted(t) + n(t)"
              data={sim.received}
              color="#2563EB"
              height={150}
              defaultZoom={20}
              isPlaying={playback.isPlaying && playback.activeTrack === 'received'}
              playbackTimeSec={playback.currentTimeSec}
              onTogglePlay={() => togglePlay('received')}
              onSeek={seek}
              badgeText={channel.awgnEnabled ? `SNR ${sim.channelSnrDb.toFixed(1)} dB` : 'Clean Channel'}
            />
          </div>
        </div>
      </div>

      {/* Receiver Stage: Coherent Synchronous vs Costas Loop */}
      <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-4 space-y-4 shadow-[var(--shadow-sm)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] pb-3">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-[var(--action)]" />
            <h3 className="font-heading text-sm font-bold text-[var(--ink)]">
              Demodulation Comparison: Coherent LO vs Costas I/Q Carrier Recovery
            </h3>
          </div>

          <div className="flex items-center bg-[var(--raised)] border border-[var(--border)] rounded-lg p-0.5 text-xs font-mono">
            {[
              { id: 'compare' as const, label: 'Side-by-Side' },
              { id: 'coherent' as const, label: 'Coherent LO' },
              { id: 'costas' as const, label: 'Costas Loop PLL' },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setRxView(t.id)}
                className={`px-3 py-1 rounded-md cursor-pointer transition-colors ${
                  rxView === t.id
                    ? 'bg-[var(--action)] text-[var(--on-action)] font-semibold'
                    : 'text-[var(--muted)] hover:text-[var(--ink)]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Coherent Demodulator Card */}
          {(rxView === 'compare' || rxView === 'coherent') && (
            <div
              className={`${
                rxView === 'compare' ? 'lg:col-span-6' : 'lg:col-span-12'
              } bg-[var(--raised)] border border-[var(--border)] rounded-xl p-4 space-y-3`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="font-heading text-sm font-bold text-[var(--ink)]">
                    A. Coherent Synchronous Demodulator
                  </h4>
                  <p className="text-[11px] font-mono text-[var(--muted)]">
                    y_coh(t) = LPF&#123;r(t)·cos(2π(f_c+Δf)t + φ)&#125; ∝ m(t)·cos(φ)
                  </p>
                </div>
                <span
                  className={`text-[10px] font-mono px-2 py-0.5 rounded font-semibold ${
                    isQuadNull
                      ? 'bg-[var(--danger)]/15 text-[var(--danger)]'
                      : 'bg-[var(--panel)] border border-[var(--border)] text-[var(--action)]'
                  }`}
                >
                  cos(φ_eff) = {sim.cosPhiFactor.toFixed(2)}
                </span>
              </div>

              {/* Controls */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-[var(--panel)] border border-[var(--border)] rounded-lg p-3">
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-[var(--muted)]">LO Phase φ_lo</span>
                    <span className="font-mono font-semibold text-[var(--ink)] tabular-nums">
                      {localPhaseErrorDeg}°
                    </span>
                  </div>
                  <input
                    type="range"
                    data-ai="phase error" data-unit="°"
                    min={-180}
                    max={180}
                    step={5}
                    value={localPhaseErrorDeg}
                    onChange={(e) => setLocalPhaseErrorDeg(Number(e.target.value))}
                    className="studio-slider w-full cursor-pointer"
                  />
                  <div className="flex gap-1 pt-0.5">
                    {[0, 45, 90].map((deg) => (
                      <button
                        key={deg}
                        type="button"
                        onClick={() => setLocalPhaseErrorDeg(deg)}
                        className={`px-1.5 py-0.5 rounded text-[9.5px] font-mono border cursor-pointer ${
                          localPhaseErrorDeg === deg
                            ? 'bg-[var(--action)] border-[var(--action)] text-[var(--on-action)]'
                            : 'bg-[var(--raised)] border-[var(--border)] text-[var(--muted)]'
                        }`}
                      >
                        {deg === 90 ? '90° Null' : `${deg}°`}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-[var(--muted)]">LO Freq Δf_lo</span>
                    <span className="font-mono font-semibold text-[var(--ink)] tabular-nums">
                      {localFreqOffsetHz} Hz
                    </span>
                  </div>
                  <input
                    type="range"
                    data-ai="frequency offset" data-unit="Hz"
                    min={-25}
                    max={25}
                    step={1}
                    value={localFreqOffsetHz}
                    onChange={(e) => setLocalFreqOffsetHz(Number(e.target.value))}
                    className="studio-slider w-full cursor-pointer"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-[var(--muted)]">Rx LPF Cutoff</span>
                    <span className="font-mono font-semibold text-[var(--ink)] tabular-nums">
                      {receiverLpfCutoffHz} Hz
                    </span>
                  </div>
                  <input
                    type="range"
                    data-ai="receiver cutoff" data-unit="Hz"
                    min={500}
                    max={5000}
                    step={100}
                    value={receiverLpfCutoffHz}
                    onChange={(e) => setReceiverLpfCutoffHz(Number(e.target.value))}
                    className="studio-slider w-full cursor-pointer"
                  />
                </div>
              </div>

              {isQuadNull && (
                <div className="flex items-center gap-2 text-xs bg-[var(--danger)]/10 border border-[var(--danger)]/35 text-[var(--danger)] rounded-lg px-3 py-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>
                    Quadrature Null! At φ = ±90°, cos(90°) = 0 causes complete signal fadeout in a fixed-LO coherent detector.
                  </span>
                </div>
              )}

              <OscilloscopeCanvas
                title="Coherent Recovered Audio y_coh(t)"
                data={sim.coherentRecovered}
                color="#0284c7"
                overlays={[{ label: 'Original m(t)', color: '#64748b', data: sim.originalMessage, dashed: true }]}
                height={155}
                isPlaying={playback.isPlaying && playback.activeTrack === 'coherentRecovered'}
                playbackTimeSec={playback.currentTimeSec}
                onTogglePlay={() => togglePlay('coherentRecovered')}
                onSeek={seek}
                badgeText={`r = ${sim.coherentMetrics.pearsonR.toFixed(3)} · SNR ${sim.coherentMetrics.snrDb.toFixed(1)} dB`}
              />

              <SpectrumCanvas
                title="Product Detector p(t) Spectrum (Shows Baseband + 2f_c Term)"
                spectrum={sim.spectra.product}
                color="#D97706"
                height={145}
                maxFreqHz={Math.min(22050, carrierFreqHz * 2 + messageLpfCutoffHz + 1500)}
                markers={[{ freqHz: 2 * carrierFreqHz, label: '2f_c', color: '#DC2626' }]}
              />
            </div>
          )}

          {/* Costas Loop Carrier Recovery Card */}
          {(rxView === 'compare' || rxView === 'costas') && (
            <div
              className={`${
                rxView === 'compare' ? 'lg:col-span-6' : 'lg:col-span-12'
              } bg-[var(--raised)] border border-[var(--border)] rounded-xl p-4 space-y-3`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="font-heading text-sm font-bold text-[var(--ink)] flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-[var(--action)]" />
                    <span>B. Costas Loop Carrier Recovery (I/Q PLL)</span>
                  </h4>
                  <p className="text-[11px] font-mono text-[var(--muted)]">
                    Self-aligning VCO locks onto suppressed carrier using I·Q phase detector
                  </p>
                </div>
                <span
                  className={`inline-flex items-center gap-1 text-[10px] font-mono px-2 py-0.5 rounded font-semibold ${
                    sim.costasLocked
                      ? 'bg-[var(--panel)] border border-[var(--border)] text-[var(--action)]'
                      : 'bg-amber-500/15 text-amber-500'
                  }`}
                >
                  {sim.costasLocked ? <CheckCircle2 className="w-3 h-3" /> : <AlertTriangle className="w-3 h-3" />}
                  {sim.costasLocked
                    ? `LOCKED (${sim.costasFinalPhaseErrorDeg.toFixed(1)}°)`
                    : `TRACKING (${sim.costasFinalPhaseErrorDeg.toFixed(1)}°)`}
                </span>
              </div>

              {/* Costas Controls */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 bg-[var(--panel)] border border-[var(--border)] rounded-lg p-3">
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-[var(--muted)]">Init φ_0</span>
                    <span className="font-mono font-semibold tabular-nums text-[var(--ink)]">{costasInitialPhaseDeg}°</span>
                  </div>
                  <input
                    type="range"
                    data-ai="initial phase" data-unit="°"
                    min={-85}
                    max={85}
                    step={5}
                    value={costasInitialPhaseDeg}
                    onChange={(e) => setCostasInitialPhaseDeg(Number(e.target.value))}
                    className="studio-slider w-full cursor-pointer"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-[var(--muted)]">Init Δf_0</span>
                    <span className="font-mono font-semibold tabular-nums text-[var(--ink)]">{costasInitialFreqOffsetHz} Hz</span>
                  </div>
                  <input
                    type="range"
                    data-ai="initial frequency offset" data-unit="Hz"
                    min={-60}
                    max={60}
                    step={5}
                    value={costasInitialFreqOffsetHz}
                    onChange={(e) => setCostasInitialFreqOffsetHz(Number(e.target.value))}
                    className="studio-slider w-full cursor-pointer"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-[var(--muted)]">Loop Gain K</span>
                    <span className="font-mono font-semibold tabular-nums text-[var(--ink)]">{costasLoopGain.toFixed(1)}</span>
                  </div>
                  <input
                    type="range"
                    data-ai="loop gain"
                    min={0.2}
                    max={3.0}
                    step={0.1}
                    value={costasLoopGain}
                    onChange={(e) => setCostasLoopGain(Number(e.target.value))}
                    className="studio-slider w-full cursor-pointer"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-[var(--muted)]">Arm LPF</span>
                    <span className="font-mono font-semibold tabular-nums text-[var(--ink)]">{costasArmLpfCutoffHz} Hz</span>
                  </div>
                  <input
                    type="range"
                    data-ai="arm cutoff" data-unit="Hz"
                    min={800}
                    max={5000}
                    step={100}
                    value={costasArmLpfCutoffHz}
                    onChange={(e) => setCostasArmLpfCutoffHz(Number(e.target.value))}
                    className="studio-slider w-full cursor-pointer"
                  />
                </div>
              </div>

              <OscilloscopeCanvas
                title="Costas Recovered Audio y_costas(t)"
                data={sim.costasRecovered}
                color="#0369a1"
                overlays={[{ label: 'Original m(t)', color: '#64748b', data: sim.originalMessage, dashed: true }]}
                height={155}
                isPlaying={playback.isPlaying && playback.activeTrack === 'costasRecovered'}
                playbackTimeSec={playback.currentTimeSec}
                onTogglePlay={() => togglePlay('costasRecovered')}
                onSeek={seek}
                badgeText={`r = ${sim.costasMetrics.pearsonR.toFixed(3)} · SNR ${sim.costasMetrics.snrDb.toFixed(1)} dB${sim.costasPhaseInverted ? ' (180° lock)' : ''}`}
              />

              {/* VCO Phase Error Convergence Curve */}
              <CostasPhaseConvergencePlot
                times={sim.costasTimeTraceSec}
                phasesDeg={sim.costasPhaseErrorDegTrace}
                finalPhaseDeg={sim.costasFinalPhaseErrorDeg}
                locked={sim.costasLocked}
              />
            </div>
          )}
        </div>

        {/* Performance Metrics Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 pt-1">
          {[
            { label: 'Coherent SNR', val: `${sim.coherentMetrics.snrDb.toFixed(1)} dB` },
            { label: 'Coherent |r|', val: sim.coherentMetrics.pearsonR.toFixed(4) },
            { label: 'Costas SNR', val: `${sim.costasMetrics.snrDb.toFixed(1)} dB` },
            { label: 'Costas |r|', val: sim.costasMetrics.pearsonR.toFixed(4) },
            { label: 'Final Phase Error', val: `${sim.costasFinalPhaseErrorDeg.toFixed(2)}°` },
            { label: 'Occupied BW', val: `${(sim.occupiedBandwidthHz / 1000).toFixed(2)} kHz` },
          ].map((m) => (
            <div key={m.label} className="bg-[var(--raised)] border border-[var(--border)] rounded-xl px-3 py-2">
              <div className="text-[10px] font-mono text-[var(--muted)] uppercase">{m.label}</div>
              <div className="text-sm font-mono font-bold text-[var(--ink)] tabular-nums mt-0.5">{m.val}</div>
            </div>
          ))}
        </div>
      </div>

      <ExplanationToggle title="Why DSB-SC Needs Synchronous or Costas Recovery">
        <div className="flex items-start gap-3 text-xs text-[var(--muted)] leading-relaxed">
          <Info className="w-4 h-4 text-[var(--action)] shrink-0 mt-0.5" />
          <p>
            DSB-SC suppresses the high-power carrier completely (achieving 100% power efficiency), so zero-crossings of{' '}
            <span className="font-mono">m(t)</span> invert the RF phase by 180° and destroy simple envelope detection.
            Setting Coherent LO phase to <strong>90°</strong> causes quadrature null fadeout, while the{' '}
            <strong>Costas I/Q Loop</strong> tracks both phase and small frequency offsets automatically (with 180° sign symmetry).
          </p>
        </div>
      </ExplanationToggle>
    </div>
  );
};

const CostasPhaseConvergencePlot: React.FC<{
  times: number[];
  phasesDeg: number[];
  finalPhaseDeg: number;
  locked: boolean;
}> = ({ times, phasesDeg, finalPhaseDeg, locked }) => {
  const width = 460;
  const height = 135;
  const padL = 38;
  const padR = 12;
  const padT = 14;
  const padB = 22;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;
  const maxT = times[times.length - 1] || 3.0;

  const points = times
    .map((t, idx) => {
      const x = padL + (t / maxT) * plotW;
      const clampedDeg = Math.max(-90, Math.min(90, phasesDeg[idx] ?? 0));
      const y = padT + ((90 - clampedDeg) / 180) * plotH;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs">
        <span className="font-heading font-bold text-[var(--ink)]">
          Costas VCO Phase Error Convergence φ_err(t)
        </span>
        <span className="font-mono text-[10px] text-[var(--muted)] tabular-nums">
          Steady-state |φ_err| = {finalPhaseDeg.toFixed(1)}° ({locked ? 'Locked' : 'Slewing'})
        </span>
      </div>
      <div className="rounded-lg border border-[var(--border)] bg-[var(--panel)] overflow-hidden">
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-[135px] block">
          {/* Grid lines at +45, 0, -45 */}
          {[45, 0, -45].map((deg) => {
            const y = padT + ((90 - deg) / 180) * plotH;
            return (
              <g key={deg}>
                <line
                  x1={padL}
                  y1={y}
                  x2={padL + plotW}
                  y2={y}
                  stroke={deg === 0 ? 'rgba(3,105,161,0.35)' : 'rgba(148,163,184,0.22)'}
                  strokeDasharray={deg === 0 ? '4 3' : '2 3'}
                />
                <text
                  x={padL - 5}
                  y={y + 3}
                  textAnchor="end"
                  fontSize="9"
                  fontFamily="JetBrains Mono, monospace"
                  fill="#64748B"
                >
                  {deg}°
                </text>
              </g>
            );
          })}
          {points && (
            <polyline
              fill="none"
              stroke={locked ? '#0284c7' : '#D97706'}
              strokeWidth="2"
              points={points}
            />
          )}
          <text
            x={padL + plotW}
            y={height - 5}
            textAnchor="end"
            fontSize="9"
            fontFamily="JetBrains Mono, monospace"
            fill="#64748B"
          >
            Time (0 – {maxT.toFixed(1)}s)
          </text>
        </svg>
      </div>
    </div>
  );
};
