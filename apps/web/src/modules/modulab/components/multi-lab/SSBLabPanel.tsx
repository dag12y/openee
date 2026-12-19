import React, { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { Waves, Activity, Info } from 'lucide-react';
import { useAudioLab } from '../../context/AudioLabContext';
import { DEFAULT_SSB_CONFIG, simulateSSBSystem, SSBGenerationMethod, SSBSideband } from '../../dsp/ssb';
import { OscilloscopeCanvas } from '../am-lab/OscilloscopeCanvas';
import { SpectrumCanvas } from '../am-lab/SpectrumCanvas';
import { SharedLabHeader } from './SharedLabHeader';
import { ExplanationToggle } from '../../../WorkbenchChrome';

export const SSBLabPanel: React.FC = () => {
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

  const [sideband, setSideband] = useState<SSBSideband>('USB');
  const [method, setMethod] = useState<SSBGenerationMethod>('hilbert');
  const [filterOrder, setFilterOrder] = useState<number>(160);
  const [guardOffsetHz, setGuardOffsetHz] = useState<number>(80);

  const [localPhaseErrorDeg, setLocalPhaseErrorDeg] = useState<number>(0);
  const [localFreqOffsetHz, setLocalFreqOffsetHz] = useState<number>(0);
  const [receiverLpfCutoffHz, setReceiverLpfCutoffHz] = useState<number>(3500);
  const [showAllSixWaveforms, setShowAllSixWaveforms] = useState<boolean>(true);

  const deferredInput = useDeferredValue({
    rawMessage64,
    carrierFreqHz,
    carrierAmpV,
    sideband,
    method,
    bandlimitMessage,
    messageLpfCutoffHz,
    filterOrder,
    guardOffsetHz,
    localPhaseErrorDeg,
    localFreqOffsetHz,
    receiverLpfCutoffHz,
    channel,
  });

  const sim = useMemo(() => {
    return simulateSSBSystem(deferredInput.rawMessage64, {
      ...DEFAULT_SSB_CONFIG,
      carrierFreqHz: deferredInput.carrierFreqHz,
      carrierAmpV: deferredInput.carrierAmpV,
      sideband: deferredInput.sideband,
      method: deferredInput.method,
      bandlimitMessage: deferredInput.bandlimitMessage,
      messageLpfCutoffHz: deferredInput.messageLpfCutoffHz,
      messageBWHz: deferredInput.messageLpfCutoffHz,
      filterOrder: deferredInput.filterOrder,
      guardOffsetHz: deferredInput.guardOffsetHz,
      localPhaseErrorDeg: deferredInput.localPhaseErrorDeg,
      localFreqOffsetHz: deferredInput.localFreqOffsetHz,
      receiverLpfCutoffHz: deferredInput.receiverLpfCutoffHz,
      channel: deferredInput.channel,
    });
  }, [deferredInput]);

  useEffect(() => {
    setAudioTracks({
      original: sim.originalMessage,
      carrier: sim.carrier,
      dsbSc: sim.dsbScReference,
      ssbUsb: sim.usbSignal,
      ssbLsb: sim.lsbSignal,
      ssbSelected: sim.selectedSsb,
      received: sim.received,
      ssbRecovered: sim.ssbRecovered,
    });
  }, [sim, setAudioTracks]);

  const minFreqView = Math.max(0, carrierFreqHz - messageLpfCutoffHz * 1.6);
  const maxFreqView = Math.min(22050, carrierFreqHz + messageLpfCutoffHz * 1.6);

  return (
    <div className="space-y-4 font-body text-[var(--ink)]">
      <SharedLabHeader
        title="SSB-SC Modulation Laboratory (FIR Bandpass Filter & Hilbert Phase-Shift)"
        badge="50% BANDWIDTH SAVINGS · BW = B"
        channelSnrDb={sim.channelSnrDb}
      />

      {/* Method & Sideband Controls */}
      <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-4 space-y-4 shadow-[var(--shadow-sm)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] pb-3">
          <div className="flex items-center gap-2">
            <Waves className="w-4 h-4 text-[var(--action)]" />
            <h3 className="font-heading text-sm font-bold text-[var(--ink)]">
              Sideband Generation &amp; Spectrum Cancellation
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center bg-[var(--raised)] border border-[var(--border)] rounded-lg p-0.5 text-xs font-mono">
              {(['USB', 'LSB'] as SSBSideband[]).map((sb) => (
                <button
                  key={sb}
                  type="button"
                  onClick={() => setSideband(sb)}
                  className={`px-3 py-1 rounded-md cursor-pointer transition-colors ${
                    sideband === sb
                      ? 'bg-[var(--action)] text-[var(--on-action)] font-semibold'
                      : 'text-[var(--muted)] hover:text-[var(--ink)]'
                  }`}
                >
                  {sb} ({sb === 'USB' ? 'Upper' : 'Lower'})
                </button>
              ))}
            </div>

            <div className="flex items-center bg-[var(--raised)] border border-[var(--border)] rounded-lg p-0.5 text-xs font-mono">
              {[
                { id: 'hilbert' as const, label: 'Method B: Hilbert Phase-Shift' },
                { id: 'filter' as const, label: 'Method A: FIR Bandpass Filter' },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMethod(m.id)}
                  className={`px-3 py-1 rounded-md cursor-pointer transition-colors ${
                    method === m.id
                      ? 'bg-[var(--action)] text-[var(--on-action)] font-semibold'
                      : 'text-[var(--muted)] hover:text-[var(--ink)]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Method A Filter Parameters & Savings Summary */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center bg-[var(--raised)] border border-[var(--border)] rounded-xl p-3.5">
          {method === 'filter' ? (
            <>
              <div className="md:col-span-4 space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-[var(--muted)]">FIR Filter Order M</span>
                  <span className="font-mono font-semibold text-[var(--ink)] tabular-nums">
                    {filterOrder} taps
                  </span>
                </div>
                <input
                  type="range"
                  data-ai="filter order"
                  min={64}
                  max={256}
                  step={16}
                  value={filterOrder}
                  onChange={(e) => setFilterOrder(Number(e.target.value))}
                  className="studio-slider w-full cursor-pointer"
                />
              </div>
              <div className="md:col-span-4 space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-[var(--muted)]">Guard Edge Offset Δf</span>
                  <span className="font-mono font-semibold text-[var(--ink)] tabular-nums">
                    {guardOffsetHz} Hz
                  </span>
                </div>
                <input
                  type="range"
                  data-ai="guard offset" data-unit="Hz"
                  min={20}
                  max={300}
                  step={20}
                  value={guardOffsetHz}
                  onChange={(e) => setGuardOffsetHz(Number(e.target.value))}
                  className="studio-slider w-full cursor-pointer"
                />
              </div>
            </>
          ) : (
            <div className="md:col-span-8 text-xs font-mono text-[var(--muted)]">
              Hilbert Equation:{' '}
              <span className="font-semibold text-[var(--ink)]">
                s_{sideband}(t) = (A_c/2)[m(t)cos(ω_c t) {sideband === 'USB' ? '−' : '+'} m̂(t)sin(ω_c t)]
              </span>{' '}
              (127-tap Blackman Hilbert transformer)
            </div>
          )}

          <div className="md:col-span-4 flex flex-wrap justify-end gap-2 text-[11px] font-mono">
            <span className="px-2.5 py-1 rounded-lg bg-[var(--panel)] border border-[var(--border)] text-[var(--action)] font-semibold tabular-nums">
              Suppression: {sim.sidebandSuppressionDb.toFixed(1)} dB
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-[var(--panel)] border border-[var(--border)] text-[var(--ink)] tabular-nums">
              BW: {(sim.occupiedBandwidthHz / 1000).toFixed(2)} kHz vs DSB {(sim.dsbReferenceBandwidthHz / 1000).toFixed(2)} kHz
            </span>
          </div>
        </div>

        {/* FFT Spectra: DSB-SC Reference vs Selected SSB (+ FIR Filter Response Overlay) */}
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          <SpectrumCanvas
            title="DSB-SC Reference Spectrum (Both USB + LSB = 2B)"
            spectrum={sim.spectra.dsbScReference}
            color="#64748B"
            height={175}
            minFreqHz={minFreqView}
            maxFreqHz={maxFreqView}
            markers={[{ freqHz: carrierFreqHz, label: 'f_c', color: '#0F172A' }]}
            bandwidthBand={{
              startHz: Math.max(0, carrierFreqHz - messageLpfCutoffHz),
              endHz: carrierFreqHz + messageLpfCutoffHz,
              label: `DSB BW = ${(sim.dsbReferenceBandwidthHz / 1000).toFixed(1)} kHz`,
            }}
          />

          <SpectrumCanvas
            title={`Selected SSB (${sideband}) FFT + ${method === 'filter' ? '|H(f)| BPF Overlay' : 'Hilbert Rejection'}`}
            spectrum={sim.spectra.selectedSsb}
            color={sideband === 'USB' ? '#7C3AED' : '#DB2777'}
            height={175}
            minFreqHz={minFreqView}
            maxFreqHz={maxFreqView}
            markers={[{ freqHz: carrierFreqHz, label: 'f_c', color: '#0F172A' }]}
            bandwidthBand={{
              startHz: sideband === 'USB' ? carrierFreqHz : Math.max(0, carrierFreqHz - messageLpfCutoffHz),
              endHz: sideband === 'USB' ? carrierFreqHz + messageLpfCutoffHz : carrierFreqHz,
              label: `SSB BW = ${(sim.occupiedBandwidthHz / 1000).toFixed(1)} kHz (-50%)`,
            }}
            filterOverlay={
              sim.filterCurve
                ? {
                    frequencies: sim.filterCurve.frequencies,
                    magnitudesDb: sim.filterCurve.magnitudesDb,
                    color: '#EA580C',
                    label: `FIR BPF |H(f)| (${filterOrder}-tap)`,
                  }
                : null
            }
          />
        </div>

        {/* All 6 Waveform Signals Grid */}
        <div className="flex items-center justify-between pt-2">
          <span className="text-xs font-heading font-bold text-[var(--ink)]">
            Signal Stages (Time Domain &amp; Audio Playback)
          </span>
          <button
            type="button"
            onClick={() => setShowAllSixWaveforms((v) => !v)}
            className="text-xs font-mono text-[var(--action)] hover:underline cursor-pointer"
          >
            {showAllSixWaveforms ? 'Show Selected Only' : 'Show All 6 Signals (Original, Carrier, DSB, USB, LSB, SSB)'}
          </button>
        </div>

        {showAllSixWaveforms ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <OscilloscopeCanvas
              title="1. Original Message m(t)"
              data={sim.originalMessage}
              color="#0284C7"
              height={135}
              isPlaying={playback.isPlaying && playback.activeTrack === 'original'}
              playbackTimeSec={playback.currentTimeSec}
              onTogglePlay={() => togglePlay('original')}
              onSeek={seek}
            />
            <OscilloscopeCanvas
              title="2. Carrier c(t)"
              data={sim.carrier}
              color="#CA8A04"
              height={135}
              defaultZoom={80}
              isPlaying={playback.isPlaying && playback.activeTrack === 'carrier'}
              playbackTimeSec={playback.currentTimeSec}
              onTogglePlay={() => togglePlay('carrier')}
              onSeek={seek}
            />
            <OscilloscopeCanvas
              title="3. DSB-SC Reference (USB + LSB)"
              data={sim.dsbScReference}
              color="#64748B"
              height={135}
              defaultZoom={20}
              isPlaying={playback.isPlaying && playback.activeTrack === 'dsbSc'}
              playbackTimeSec={playback.currentTimeSec}
              onTogglePlay={() => togglePlay('dsbSc')}
              onSeek={seek}
            />
            <OscilloscopeCanvas
              title="4. Upper Sideband (USB)"
              data={sim.usbSignal}
              color="#7C3AED"
              height={135}
              defaultZoom={20}
              highlighted={sideband === 'USB'}
              isPlaying={playback.isPlaying && playback.activeTrack === 'ssbUsb'}
              playbackTimeSec={playback.currentTimeSec}
              onTogglePlay={() => togglePlay('ssbUsb')}
              onSeek={seek}
            />
            <OscilloscopeCanvas
              title="5. Lower Sideband (LSB)"
              data={sim.lsbSignal}
              color="#DB2777"
              height={135}
              defaultZoom={20}
              highlighted={sideband === 'LSB'}
              isPlaying={playback.isPlaying && playback.activeTrack === 'ssbLsb'}
              playbackTimeSec={playback.currentTimeSec}
              onTogglePlay={() => togglePlay('ssbLsb')}
              onSeek={seek}
            />
            <OscilloscopeCanvas
              title={`6. Selected SSB Output (${sideband} · ${method === 'hilbert' ? 'Hilbert' : 'FIR BPF'})`}
              data={sim.selectedSsb}
              color="#2563EB"
              height={135}
              defaultZoom={20}
              highlighted
              isPlaying={playback.isPlaying && playback.activeTrack === 'ssbSelected'}
              playbackTimeSec={playback.currentTimeSec}
              onTogglePlay={() => togglePlay('ssbSelected')}
              onSeek={seek}
              badgeText={`Suppr ${sim.sidebandSuppressionDb.toFixed(1)} dB`}
            />
          </div>
        ) : (
          <OscilloscopeCanvas
            title={`Selected SSB Output (${sideband} · ${method === 'hilbert' ? 'Hilbert' : 'FIR BPF'})`}
            data={sim.selectedSsb}
            color="#2563EB"
            height={165}
            defaultZoom={20}
            highlighted
            isPlaying={playback.isPlaying && playback.activeTrack === 'ssbSelected'}
            playbackTimeSec={playback.currentTimeSec}
            onTogglePlay={() => togglePlay('ssbSelected')}
            onSeek={seek}
          />
        )}
      </div>

      {/* Coherent SSB Receiver */}
      <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-4 space-y-4 shadow-[var(--shadow-sm)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] pb-3">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-[var(--action)]" />
            <h3 className="font-heading text-sm font-bold text-[var(--ink)]">
              Coherent SSB Receiver &amp; Phase Error Sensitivity
            </h3>
          </div>
          <span className="text-xs font-mono text-[var(--muted)]">
            At φ ≠ 0°, output mixes m(t)cos(φ) ± m̂(t)sin(φ) (Hilbert phase distortion)
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 bg-[var(--raised)] border border-[var(--border)] rounded-xl p-3">
          <div className="space-y-1">
            <div className="flex justify-between text-[11px]">
              <span className="text-[var(--muted)]">LO Phase Error φ_lo</span>
              <span className="font-mono font-semibold tabular-nums text-[var(--ink)]">{localPhaseErrorDeg}°</span>
            </div>
            <input
              type="range"
              data-ai="phase error" data-unit="°"
              min={-90}
              max={90}
              step={5}
              value={localPhaseErrorDeg}
              onChange={(e) => setLocalPhaseErrorDeg(Number(e.target.value))}
              className="studio-slider w-full cursor-pointer"
            />
          </div>

          <div className="space-y-1">
            <div className="flex justify-between text-[11px]">
              <span className="text-[var(--muted)]">LO Freq Offset Δf_lo</span>
              <span className="font-mono font-semibold tabular-nums text-[var(--ink)]">{localFreqOffsetHz} Hz</span>
            </div>
            <input
              type="range"
              data-ai="frequency offset" data-unit="Hz"
              min={-50}
              max={50}
              step={2}
              value={localFreqOffsetHz}
              onChange={(e) => setLocalFreqOffsetHz(Number(e.target.value))}
              className="studio-slider w-full cursor-pointer"
            />
          </div>

          <div className="space-y-1">
            <div className="flex justify-between text-[11px]">
              <span className="text-[var(--muted)]">Receiver LPF Cutoff</span>
              <span className="font-mono font-semibold tabular-nums text-[var(--ink)]">{receiverLpfCutoffHz} Hz</span>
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

        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          <OscilloscopeCanvas
            title="Demodulated SSB Audio y_SSB(t)"
            data={sim.ssbRecovered}
            color="#0284c7"
            overlays={[{ label: 'Original m(t)', color: '#64748b', data: sim.originalMessage, dashed: true }]}
            height={165}
            isPlaying={playback.isPlaying && playback.activeTrack === 'ssbRecovered'}
            playbackTimeSec={playback.currentTimeSec}
            onTogglePlay={() => togglePlay('ssbRecovered')}
            onSeek={seek}
            badgeText={`SNR ${sim.metrics.snrDb.toFixed(1)} dB · r = ${sim.metrics.pearsonR.toFixed(3)}`}
          />

          <SpectrumCanvas
            title="Recovered Baseband Audio FFT"
            spectrum={sim.spectra.recovered}
            color="#0284c7"
            height={165}
            maxFreqHz={5000}
          />
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
          {[
            { label: 'Sideband Suppression', val: `${sim.sidebandSuppressionDb.toFixed(1)} dB` },
            { label: 'SSB BW (Saved 50%)', val: `${(sim.occupiedBandwidthHz / 1000).toFixed(2)} kHz` },
            { label: 'Recovered SNR', val: `${sim.metrics.snrDb.toFixed(1)} dB` },
            { label: 'Pearson r', val: sim.metrics.pearsonR.toFixed(4) },
            { label: 'MSE', val: sim.metrics.mse.toFixed(5) },
          ].map((m) => (
            <div key={m.label} className="bg-[var(--raised)] border border-[var(--border)] rounded-xl px-3 py-2">
              <div className="text-[10px] font-mono text-[var(--muted)] uppercase">{m.label}</div>
              <div className="text-sm font-mono font-bold text-[var(--ink)] tabular-nums mt-0.5">{m.val}</div>
            </div>
          ))}
        </div>
      </div>

      <ExplanationToggle title="FIR Filter vs. Hilbert Phase-Shift SSB">
        <div className="flex items-start gap-3 text-xs text-[var(--muted)] leading-relaxed">
          <Info className="w-4 h-4 text-[var(--action)] shrink-0 mt-0.5" />
          <p>
            Method A uses a linear-phase FIR bandpass filter around{' '}
            <span className="font-mono">f_c</span> — effective when voice has a natural low-frequency gap, but struggles right at <span className="font-mono">f_c</span> unless the tap order is high. Method B cancels the unwanted sideband across all frequencies cleanly using the 90° Hilbert transformer <span className="font-mono">m̂(t)</span>.
          </p>
        </div>
      </ExplanationToggle>
    </div>
  );
};
