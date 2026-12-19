import React, { useMemo, useState } from 'react';
import { ArrowRight, AlertTriangle, CheckCircle2, Play, Pause, RotateCcw } from 'lucide-react';
import { AMSimConfig, AMSimulationResult, SignalTrackId } from '../../dsp/types';
import { OscilloscopeCanvas } from './OscilloscopeCanvas';
import { SpectrumCanvas } from './SpectrumCanvas';
import { PlaybackState } from '../../audio/WebAudioEngine';

interface EnvelopeTabProps {
  config: AMSimConfig;
  onUpdateConfig: (patch: Partial<AMSimConfig>) => void;
  onResetDetector: () => void;
  sim: AMSimulationResult;
  playback: PlaybackState;
  onTogglePlay: (trackId: SignalTrackId) => void;
  onSeek: (timeSec: number) => void;
}

export const EnvelopeTab: React.FC<EnvelopeTabProps> = ({
  config,
  onUpdateConfig,
  onResetDetector,
  sim,
  playback,
  onTogglePlay,
  onSeek,
}) => {
  const [showSpectra, setShowSpectra] = useState<boolean>(false);

  const scaledIdealEnvelope = useMemo(() => {
    if (Math.abs(config.channelAttenuation - 1) < 1e-4) {
      return sim.envelope.idealEnvelope;
    }
    const src = sim.envelope.idealEnvelope;
    const out = new Float32Array(src.length);
    for (let i = 0; i < src.length; i++) {
      out[i] = src[i]! * config.channelAttenuation;
    }
    return out;
  }, [sim.envelope.idealEnvelope, config.channelAttenuation]);

  const summary = sim.modulationSummary;
  const metrics = sim.envelopeMetrics;
  const isOver = summary.classification === 'over';

  const statusText = !config.rectifierEnabled
    ? 'Rectifier bypassed — carrier cycles average out.'
    : isOver
    ? 'Overmodulation (μ > 1): Envelope folds over — detector produces distorted output.'
    : metrics.pearsonR >= 0.92
    ? 'Linear modulation (μ ≤ 1): Clean envelope tracking of m(t).'
    : 'RC / LPF ripple or diagonal clipping — adjust τ = RC so 1/ωc ≪ RC ≪ 1/W.';

  return (
    <div className="space-y-4">
      {/* Envelope Detector Control Card */}
      <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-4 space-y-4 shadow-[var(--shadow-sm)]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-heading text-base font-bold text-[var(--ink)]">
              Diode Rectifier + RC Envelope Detector
            </h3>
            <p className="font-body text-xs text-[var(--muted)]">
              Rectifies s(t) and smooths with an RC filter (1/ωc ≪ RC ≪ 1/W) to trace the message envelope.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onTogglePlay('envelopeRecovered')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                playback.isPlaying && playback.activeTrack === 'envelopeRecovered'
                  ? 'bg-[var(--action)] text-[var(--on-action)]'
                  : 'bg-[var(--raised)] hover:opacity-90 text-[var(--action)] border border-[var(--border)]'
              }`}
            >
              {playback.isPlaying && playback.activeTrack === 'envelopeRecovered' ? (
                <>
                  <Pause className="w-3.5 h-3.5" />
                  <span>Pause Envelope Audio</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Play Envelope Audio</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={onResetDetector}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--raised)] hover:opacity-90 border border-[var(--border)] text-xs font-semibold text-[var(--muted)] cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset RC</span>
            </button>
          </div>
        </div>

        {/* Simple 3-Stage Process Flow */}
        <div className="flex flex-wrap items-center gap-2 text-xs font-mono bg-[var(--raised)] border border-[var(--border)] rounded-xl p-2.5">
          <span className="px-2.5 py-1 rounded-lg bg-[var(--panel)] border border-[var(--border)] text-[var(--action)] font-semibold">
            1. Received AM r(t)
          </span>
          <ArrowRight className="w-3.5 h-3.5 text-[var(--muted)]" />
          <span className="px-2.5 py-1 rounded-lg bg-[var(--panel)] border border-[var(--border)] text-amber-600 font-semibold">
            2. Rectifier |r(t)|
          </span>
          <ArrowRight className="w-3.5 h-3.5 text-[var(--muted)]" />
          <span className="px-2.5 py-1 rounded-lg bg-[var(--panel)] border border-[var(--border)] text-[var(--ink)] font-semibold">
            3. RC Smoothing + DC Block → m̂(t)
          </span>
        </div>

        {/* Compact Controls */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="bg-[var(--raised)] border border-[var(--border)] rounded-xl p-3 space-y-1.5">
            <div className="flex justify-between text-xs font-mono">
              <span className="text-[var(--muted)]">RC Time Constant (τ = RC)</span>
              <span className="text-[var(--action)] font-bold tabular-nums">{config.rcTimeMs.toFixed(2)} ms</span>
            </div>
            <input
              type="range"
              data-ai="time constant" data-unit="ms"
              min={0.1}
              max={15}
              step={0.1}
              value={config.rcTimeMs}
              onChange={(e) => {
                const val = parseFloat(e.target.value);
                onUpdateConfig({ rcTimeMs: val, releaseTimeMs: val });
              }}
              className="studio-slider"
            />
            <div className="flex justify-between text-[10px] font-mono text-[var(--muted)]">
              <span>0.1ms (Ripple)</span>
              <span>15ms (Clip)</span>
            </div>
          </div>

          <div className="bg-[var(--raised)] border border-[var(--border)] rounded-xl p-3 space-y-1.5">
            <div className="flex justify-between text-xs font-mono">
              <span className="text-[var(--muted)]">Post-LPF Cutoff</span>
              <span className="text-[var(--action)] font-bold tabular-nums">{config.receiverLpfCutoffHz} Hz</span>
            </div>
            <input
              type="range"
              data-ai="receiver cutoff" data-unit="Hz"
              min={500}
              max={5000}
              step={100}
              value={config.receiverLpfCutoffHz}
              onChange={(e) => onUpdateConfig({ receiverLpfCutoffHz: parseInt(e.target.value, 10) })}
              className="studio-slider"
            />
            <div className="flex items-center gap-4 pt-0.5 text-[11px] text-[var(--muted)]">
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.rectifierEnabled}
                  onChange={(e) => onUpdateConfig({ rectifierEnabled: e.target.checked })}
                  className="accent-[var(--action)]"
                />
                <span>Rectifier</span>
              </label>
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.envelopeLpfEnabled}
                  onChange={(e) => onUpdateConfig({ envelopeLpfEnabled: e.target.checked })}
                  className="accent-[var(--action)]"
                />
                <span>LPF + DC Block</span>
              </label>
            </div>
          </div>

          <div className="bg-[var(--raised)] border border-[var(--border)] rounded-xl p-3 flex flex-col justify-between font-mono tabular-nums">
            <div className="flex justify-between text-xs">
              <span className="text-[var(--muted)]">Correlation (r)</span>
              <span className="font-bold text-[var(--action)]">{(metrics.pearsonR * 100).toFixed(1)}%</span>
            </div>
            <div className="flex justify-between text-xs">
              <span className="text-[var(--muted)]">Output SNR</span>
              <span className="font-bold text-[var(--ink)]">{metrics.snrDb.toFixed(1)} dB</span>
            </div>
            <div className="flex justify-between text-xs">
              <span className="text-[var(--muted)]">Distortion</span>
              <span className={`font-bold ${metrics.recoveryDistortionPct > 25 ? 'text-[var(--danger)]' : 'text-[var(--ink)]'}`}>
                {metrics.recoveryDistortionPct.toFixed(1)}%
              </span>
            </div>
          </div>
        </div>

        {/* Status Banner */}
        <div
          className={`rounded-xl px-3.5 py-2 border text-xs flex items-center gap-2 ${
            isOver || !config.rectifierEnabled
              ? 'bg-rose-500/10 border-rose-500/40 text-rose-700'
              : 'bg-[var(--raised)] border-[var(--border)] text-[var(--ink)]'
          }`}
        >
          {isOver || !config.rectifierEnabled ? (
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-[var(--action)] shrink-0" />
          )}
          <span>{statusText}</span>
        </div>
      </div>

      {/* Stage Plots Header */}
      <div className="flex items-center justify-between px-1">
        <h4 className="font-heading text-sm font-bold text-[var(--ink)]">
          Envelope Detector Waveforms
        </h4>
        <button
          type="button"
          onClick={() => setShowSpectra((s) => !s)}
          className="px-3 py-1 rounded-lg bg-[var(--panel)] border border-[var(--border)] hover:bg-[var(--raised)] text-xs font-mono text-[var(--muted)] cursor-pointer"
        >
          {showSpectra ? 'Show Time-Domain' : 'Show FFT Spectra'}
        </button>
      </div>

      {!showSpectra ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <OscilloscopeCanvas
            title="1. Rectified Signal |r(t)|"
            formula={config.rectifierEnabled ? 'v_r(t) = |r(t)|' : 'Rectifier Bypassed'}
            data={sim.envelope.rectified}
            color="#D97706"
            defaultZoom={80}
            isPlaying={playback.isPlaying && playback.activeTrack === 'rectified'}
            playbackTimeSec={playback.currentTimeSec}
            onTogglePlay={() => onTogglePlay('rectified')}
            onSeek={onSeek}
          />

          <OscilloscopeCanvas
            title="2. Extracted RC Envelope"
            formula={`RC = ${config.rcTimeMs.toFixed(1)} ms`}
            data={sim.envelope.envelope}
            color="#0284C7"
            overlays={[
              {
                label: 'Ideal Envelope',
                color: '#D97706',
                data: scaledIdealEnvelope,
                dashed: true,
              },
            ]}
            isPlaying={playback.isPlaying && playback.activeTrack === 'envelope'}
            playbackTimeSec={playback.currentTimeSec}
            onTogglePlay={() => onTogglePlay('envelope')}
            onSeek={onSeek}
          />

          <OscilloscopeCanvas
            title="3. Recovered Message m̂(t)"
            formula="m̂_env(t) vs Original m(t)"
            data={sim.envelope.envelopeRecovered}
            color="#0F172A"
            overlays={[
              {
                label: 'Original m(t)',
                color: '#0369A1',
                data: sim.originalMessage,
                dashed: true,
              },
            ]}
            badgeText={isOver ? 'DISTORTED' : 'CLEAN'}
            isPlaying={playback.isPlaying && playback.activeTrack === 'envelopeRecovered'}
            playbackTimeSec={playback.currentTimeSec}
            onTogglePlay={() => onTogglePlay('envelopeRecovered')}
            onSeek={onSeek}
          />
        </div>
      ) : (
        <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-4 grid grid-cols-1 lg:grid-cols-3 gap-4 shadow-[var(--shadow-sm)]">
          <SpectrumCanvas
            title="Rectified Spectrum |R(f)|"
            spectrum={sim.spectra.rectified}
            color="#D97706"
            minFreqHz={0}
            maxFreqHz={Math.min(22050, config.carrierFreqHz * 2.4)}
            markers={[{ freqHz: config.carrierFreqHz * 2, label: '2fc', color: '#D97706' }]}
          />
          <SpectrumCanvas
            title="RC Envelope Spectrum"
            spectrum={sim.spectra.envelope}
            color="#0284C7"
            minFreqHz={0}
            maxFreqHz={8000}
          />
          <SpectrumCanvas
            title="Recovered Baseband Spectrum"
            spectrum={sim.spectra.envelopeRecovered}
            color="#0369A1"
            minFreqHz={0}
            maxFreqHz={6000}
          />
        </div>
      )}
    </div>
  );
};
