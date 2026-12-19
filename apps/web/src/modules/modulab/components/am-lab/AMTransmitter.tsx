import React, { useRef, useState } from 'react';
import {
  Upload,
  Play,
  Pause,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  Sliders,
} from 'lucide-react';
import {
  AMSimConfig,
  AMSimulationResult,
  BuiltinAudioSource,
  SignalTrackId,
} from '../../dsp/types';
import { OscilloscopeCanvas } from './OscilloscopeCanvas';
import { SpectrumCanvas, SpectrumMarker } from './SpectrumCanvas';
import { PlaybackState } from '../../audio/WebAudioEngine';

interface AMTransmitterProps {
  config: AMSimConfig;
  onUpdateConfig: (patch: Partial<AMSimConfig>) => void;
  onSelectBuiltinSource: (kind: BuiltinAudioSource) => void;
  onUploadAudio: (file: File) => Promise<void>;
  onReset: () => void;
  sim: AMSimulationResult;
  playback: PlaybackState;
  onTogglePlay: (trackId: SignalTrackId) => void;
  onSeek: (timeSec: number) => void;
  customFileName: string | null;
  uploadError: string | null;
}

export const AMTransmitter: React.FC<AMTransmitterProps> = ({
  config,
  onUpdateConfig,
  onSelectBuiltinSource,
  onUploadAudio,
  onReset,
  sim,
  playback,
  onTogglePlay,
  onSeek,
  customFileName,
  uploadError,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [channelOpen, setChannelOpen] = useState<boolean>(false);
  const [spectrumZoomFc, setSpectrumZoomFc] = useState<boolean>(true);
  const [viewMode, setViewMode] = useState<'waveforms' | 'spectra'>('waveforms');

  const summary = sim.modulationSummary;
  const isOver = summary.classification === 'over';
  const isCrit = summary.classification === 'critical';

  const amMarkers: SpectrumMarker[] = [
    {
      freqHz: Math.max(0, config.carrierFreqHz - 1000),
      label: 'LSB',
      color: '#DB2777',
    },
    {
      freqHz: config.carrierFreqHz,
      label: `fc (${config.carrierFreqHz} Hz)`,
      color: '#D97706',
    },
    {
      freqHz: config.carrierFreqHz + 1000,
      label: 'USB',
      color: '#7C3AED',
    },
  ];

  const specMinFreq = spectrumZoomFc
    ? Math.max(0, config.carrierFreqHz - Math.max(2500, summary.maxMessageFreqHz * 1.4))
    : 0;
  const specMaxFreq = spectrumZoomFc
    ? Math.min(22050, config.carrierFreqHz + Math.max(2500, summary.maxMessageFreqHz * 1.4))
    : 22050;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      await onUploadAudio(file);
    }
    e.target.value = '';
  };

  return (
    <div className="space-y-4">
      {/* Main Transmitter Card */}
      <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl overflow-hidden shadow-[var(--shadow-sm)]">
        {/* Top Bar */}
        <div className="px-4 py-2.5 bg-[var(--raised)] border-b border-[var(--border)] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 flex-wrap">
            <span className="text-[10px] font-mono uppercase tracking-[0.14em] text-[var(--muted)]">
              CONVENTIONAL AM (DSB-FC) DEMO
            </span>
            <span className="font-mono text-xs px-2.5 py-0.5 rounded-md bg-[var(--panel)] border border-[var(--border)] text-[var(--ink)]">
              s(t) = Ac[1 + μ·m_n(t)]cos(2πfct)
            </span>
          </div>

          <div className="font-mono text-[11px] text-[var(--muted)] tabular-nums">
            fc = {(config.carrierFreqHz / 1000).toFixed(1)} kHz · μ = {config.modulationIndex.toFixed(2)} · BW ={' '}
            {summary.bandwidthHz.toFixed(0)} Hz · η = {summary.efficiencyPct.toFixed(1)}%
          </div>
        </div>

        <div className="p-4 space-y-4">
          {/* Audio Source & Playback Row */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-mono text-[11px] text-[var(--muted)] mr-1">Baseband m(t):</span>
              {(
                [
                  { id: 'vocal', label: 'Vocal Phrase' },
                  { id: 'tone', label: 'Single Tone' },
                  { id: 'multi-tone', label: 'Multi-Tone' },
                  { id: 'chirp', label: 'Chirp Sweep' },
                ] as { id: BuiltinAudioSource; label: string }[]
              ).map((src) => {
                const active = config.sourceKind === src.id;
                return (
                  <button
                    key={src.id}
                    type="button"
                    onClick={() => onSelectBuiltinSource(src.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[var(--action)] border-[var(--action)] text-[var(--on-action)]'
                        : 'bg-[var(--raised)] border-[var(--border)] text-[var(--muted)] hover:text-[var(--ink)]'
                    }`}
                  >
                    {src.label}
                  </button>
                );
              })}
              {config.sourceKind === 'tone' && (
                <div className="flex items-center gap-2 px-2.5 py-1 rounded-lg bg-[var(--raised)] border border-[var(--border)]">
                  <span className="font-mono text-[11px] text-[var(--muted)] whitespace-nowrap">
                    f_m: <strong className="text-[var(--ink)]">{config.singleToneFreqHz} Hz</strong>
                  </span>
                  <input
                    type="range"
                    data-ai="message frequency" data-unit="Hz"
                    aria-label="Single tone frequency"
                    min={150}
                    max={3000}
                    step={50}
                    value={config.singleToneFreqHz}
                    onChange={(e) => onUpdateConfig({ singleToneFreqHz: Number(e.target.value) })}
                    className="studio-slider w-24 cursor-pointer"
                  />
                </div>
              )}
              {customFileName && config.sourceKind === 'custom' && (
                <span className="px-2.5 py-1 rounded-lg bg-[var(--raised)] border border-[var(--border)] text-[var(--action)] text-xs font-mono">
                  {customFileName}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".wav,.mp3,.m4a,.ogg,.flac,audio/*"
                onChange={handleFileChange}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--raised)] hover:opacity-90 border border-[var(--border)] text-xs font-semibold text-[var(--ink)] transition-colors cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5 text-[var(--action)]" />
                <span>Upload Audio</span>
              </button>

              <button
                type="button"
                onClick={() => onTogglePlay('original')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                  playback.isPlaying && playback.activeTrack === 'original'
                    ? 'bg-[var(--action)] border-[var(--action)] text-[var(--on-action)]'
                    : 'bg-[var(--panel)] hover:bg-[var(--raised)] border-[var(--border)] text-[var(--ink)]'
                }`}
              >
                {playback.isPlaying && playback.activeTrack === 'original' ? (
                  <>
                    <Pause className="w-3.5 h-3.5" />
                    <span>Pause Original</span>
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5 fill-current text-[var(--action)]" />
                    <span>Play Original</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={onReset}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--raised)] hover:opacity-90 border border-[var(--border)] text-xs font-semibold text-[var(--muted)] transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            </div>
          </div>

          {uploadError && (
            <div className="flex items-center gap-2 text-xs font-mono text-[var(--danger)] bg-[var(--raised)] border border-[var(--danger)] rounded-lg px-3 py-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{uploadError}</span>
            </div>
          )}

          {/* Core Modulation Controls */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 bg-[var(--raised)] border border-[var(--border)] rounded-xl p-3">
            {/* Modulation Index Slider + Under / 100% / Over Presets */}
            <div className="md:col-span-6 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-mono">
                  <span className="text-[var(--muted)]">Modulation Index μ: </span>
                  <span
                    className={`font-bold tabular-nums ${
                      isOver ? 'text-[var(--error)]' : isCrit ? 'text-[var(--action-text)]' : 'text-[var(--action-text)]'
                    }`}
                  >
                    {config.modulationIndex.toFixed(2)} ({summary.percentModulation.toFixed(0)}%)
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  {[
                    { val: 0.5, label: 'Under (0.5)' },
                    { val: 1.0, label: '100% (1.0)' },
                    { val: 1.3, label: 'Over (1.3)' },
                  ].map((p) => {
                    const active = Math.abs(config.modulationIndex - p.val) < 0.02;
                    return (
                      <button
                        key={p.label}
                        type="button"
                        onClick={() => onUpdateConfig({ modulationIndex: p.val })}
                        className={`px-2 py-0.5 rounded text-[10px] font-mono border cursor-pointer transition-colors ${
                          active
                            ? p.val > 1
                              ? 'bg-[var(--raised)] border-[var(--error)] text-[var(--error)] font-bold'
                              : 'bg-[var(--action)] border-[var(--action)] text-[var(--on-action)] font-bold'
                            : 'bg-[var(--panel)] border-[var(--border)] text-[var(--muted)] hover:text-[var(--ink)]'
                        }`}
                      >
                        {p.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <input
                type="range"
                data-ai="modulation index"
                min={0}
                max={1.5}
                step={0.01}
                value={config.modulationIndex}
                onChange={(e) => onUpdateConfig({ modulationIndex: parseFloat(e.target.value) })}
                className="studio-slider"
              />
            </div>

            {/* Carrier Frequency fc */}
            <div className="md:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs font-mono">
                  <span className="text-[var(--muted)]">Carrier fc</span>
                  <span className="font-semibold text-[var(--ink)] tabular-nums">{config.carrierFreqHz} Hz</span>
                </div>
                <input
                  type="range"
                  data-ai="carrier frequency" data-unit="Hz"
                  min={1500}
                  max={10000}
                  step={100}
                  value={config.carrierFreqHz}
                  onChange={(e) => onUpdateConfig({ carrierFreqHz: parseInt(e.target.value, 10) })}
                  className="studio-slider"
                />
              </div>

              <div className="bg-[var(--panel)] border border-[var(--border)] rounded-lg px-3 py-1.5 flex flex-col justify-center">
                <div className="text-[10px] font-mono text-[var(--muted)]">POWER &amp; BW EFFICIENCY</div>
                <div className="text-xs font-mono font-semibold text-[var(--ink)] tabular-nums">
                  η = {summary.efficiencyPct.toFixed(1)}% (max 33.3%) · η_BW = 50%
                </div>
              </div>
            </div>
          </div>

          {/* Modulation Summary Readout Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-mono tabular-nums">
            <div className="bg-[var(--raised)] border border-[var(--border)] rounded-lg px-3 py-2">
              <div className="text-[10px] text-[var(--muted)]">Amax / Amin</div>
              <div className="text-[var(--ink)] font-bold">
                {summary.aMax.toFixed(2)} / {summary.aMin.toFixed(2)} V
              </div>
            </div>
            <div className="bg-[var(--raised)] border border-[var(--border)] rounded-lg px-3 py-2">
              <div className="text-[10px] text-[var(--muted)]">Measured μ = (Amax−Amin)/(Amax+Amin)</div>
              <div className="text-[var(--action)] font-bold">{summary.measuredMu.toFixed(3)}</div>
            </div>
            <div className="bg-[var(--raised)] border border-[var(--border)] rounded-lg px-3 py-2">
              <div className="text-[10px] text-[var(--muted)]">AM Bandwidth (BW = 2W)</div>
              <div className="text-[var(--ink)] font-bold">{summary.bandwidthHz.toFixed(0)} Hz</div>
            </div>
            <div className="bg-[var(--raised)] border border-[var(--border)] rounded-lg px-3 py-2">
              <div className="text-[10px] text-[var(--muted)]">Power Efficiency η = μ²/(2+μ²)</div>
              <div className="text-[var(--ink)] font-bold">{summary.efficiencyPct.toFixed(1)}%</div>
            </div>
          </div>

          {/* Overmodulation Warning */}
          {isOver && (
            <div className="flex items-start gap-2.5 text-xs text-[var(--error)] bg-[var(--raised)] border border-[var(--error)] rounded-xl px-3.5 py-2.5">
              <AlertTriangle className="w-4 h-4 text-[var(--error)] shrink-0 mt-0.5" />
              <div>
                <span className="font-bold">Over-modulation (μ &gt; 1.0): </span>
                1 + μ·m_n(t) drops below zero, causing carrier phase reversals and envelope inversion.
              </div>
            </div>
          )}

          {/* Optional Compact Channel & Filter Accordion */}
          <div className="border border-[var(--border)] rounded-xl bg-[var(--raised)] overflow-hidden">
            <button
              type="button"
              onClick={() => setChannelOpen((o) => !o)}
              className="w-full px-3.5 py-2 flex items-center justify-between text-xs font-semibold text-[var(--ink)] hover:opacity-90 transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <Sliders className="w-3.5 h-3.5 text-[var(--action)]" />
                <span>Optional Channel Noise &amp; Bandlimit Settings</span>
              </span>
              {channelOpen ? <ChevronUp className="w-4 h-4 text-[var(--muted)]" /> : <ChevronDown className="w-4 h-4 text-[var(--muted)]" />}
            </button>

            {channelOpen && (
              <div className="p-3.5 bg-[var(--panel)] border-t border-[var(--border)] grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="bg-[var(--raised)] border border-[var(--border)] rounded-lg p-2.5 space-y-1">
                  <div className="flex justify-between text-xs font-mono">
                    <span className="text-[var(--muted)]">Channel Atten α</span>
                    <span className="font-semibold text-[var(--ink)] tabular-nums">{config.channelAttenuation.toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    data-ai="attenuation"
                    min={0.1}
                    max={1.0}
                    step={0.05}
                    value={config.channelAttenuation}
                    onChange={(e) => onUpdateConfig({ channelAttenuation: parseFloat(e.target.value) })}
                    className="studio-slider"
                  />
                </div>

                <div className="bg-[var(--raised)] border border-[var(--border)] rounded-lg p-2.5 space-y-1">
                  <div className="flex justify-between text-xs font-mono">
                    <span className="text-[var(--muted)]">AWGN Noise σ</span>
                    <span className="font-semibold text-[var(--ink)] tabular-nums">{config.noiseSigma.toFixed(3)}</span>
                  </div>
                  <input
                    type="range"
                    data-ai="noise level"
                    min={0}
                    max={0.2}
                    step={0.005}
                    value={config.noiseSigma}
                    disabled={!config.awgnEnabled}
                    onChange={(e) => onUpdateConfig({ noiseSigma: parseFloat(e.target.value) })}
                    className="studio-slider disabled:opacity-40"
                  />
                  <label className="flex items-center gap-1.5 text-[11px] text-[var(--muted)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={config.awgnEnabled}
                      onChange={(e) => onUpdateConfig({ awgnEnabled: e.target.checked })}
                      className="accent-[var(--action)]"
                    />
                    <span>Enable AWGN noise</span>
                  </label>
                </div>

                <div className="bg-[var(--raised)] border border-[var(--border)] rounded-lg p-2.5 space-y-1">
                  <div className="flex justify-between text-xs font-mono">
                    <span className="text-[var(--muted)]">Message BW W</span>
                    <span className="font-semibold text-[var(--ink)] tabular-nums">{config.messageLpfCutoffHz} Hz</span>
                  </div>
                  <input
                    type="range"
                    data-ai="message cutoff" data-unit="Hz"
                    min={500}
                    max={4500}
                    step={100}
                    value={config.messageLpfCutoffHz}
                    onChange={(e) => onUpdateConfig({ messageLpfCutoffHz: parseInt(e.target.value, 10) })}
                    className="studio-slider"
                  />
                  <label className="flex items-center gap-1.5 text-[11px] text-[var(--muted)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={config.bandlimitMessage}
                      onChange={(e) => onUpdateConfig({ bandlimitMessage: e.target.checked })}
                      className="accent-[var(--action)]"
                    />
                    <span>Bandlimit message</span>
                  </label>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* View Switch: Time Domain vs Frequency Domain */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 bg-[var(--raised)] p-1 rounded-xl border border-[var(--border)]">
          <button
            type="button"
            onClick={() => setViewMode('waveforms')}
            className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
              viewMode === 'waveforms'
                ? 'bg-[var(--panel)] text-[var(--ink)] shadow-xs'
                : 'text-[var(--muted)] hover:text-[var(--ink)]'
            }`}
          >
            Time Domain Waveforms
          </button>
          <button
            type="button"
            onClick={() => setViewMode('spectra')}
            className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
              viewMode === 'spectra'
                ? 'bg-[var(--panel)] text-[var(--ink)] shadow-xs'
                : 'text-[var(--muted)] hover:text-[var(--ink)]'
            }`}
          >
            Frequency Domain Spectra |M(f)|, |C(f)|, |S(f)|
          </button>
        </div>

        {viewMode === 'spectra' && (
          <button
            type="button"
            onClick={() => setSpectrumZoomFc((z) => !z)}
            className="px-3 py-1 rounded-lg bg-[var(--panel)] border border-[var(--border)] text-xs font-mono text-[var(--muted)] hover:text-[var(--ink)] cursor-pointer"
          >
            {spectrumZoomFc ? `Zoomed around fc (${config.carrierFreqHz} Hz)` : 'Full Band (0–22 kHz)'}
          </button>
        )}
      </div>

      {viewMode === 'waveforms' ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <OscilloscopeCanvas
            title="1. Message Signal m(t)"
            formula="m_n(t) · Baseband Signal"
            data={sim.originalMessage}
            color="#0284C7"
            isPlaying={playback.isPlaying && playback.activeTrack === 'original'}
            playbackTimeSec={playback.currentTimeSec}
            onTogglePlay={() => onTogglePlay('original')}
            onSeek={onSeek}
          />

          <OscilloscopeCanvas
            title="2. Carrier Signal c(t)"
            formula={`c(t) = ${config.carrierAmpV.toFixed(1)}·cos(2π·${config.carrierFreqHz}t)`}
            data={sim.carrier}
            color="#D97706"
            defaultZoom={300}
            isPlaying={playback.isPlaying && playback.activeTrack === 'carrier'}
            playbackTimeSec={playback.currentTimeSec}
            onTogglePlay={() => onTogglePlay('carrier')}
            onSeek={onSeek}
          />

          <OscilloscopeCanvas
            title="3. AM Modulated Signal s(t)"
            formula={`s(t) = Ac[1 + ${config.modulationIndex.toFixed(2)}·m_n(t)]cos(2πfct)`}
            data={sim.amModulated}
            color="#2563EB"
            overlays={[
              {
                label: 'Envelope |Ac(1+μm)|',
                color: '#0369A1',
                data: sim.envelope.idealEnvelope,
                dashed: true,
              },
            ]}
            badgeText={isOver ? 'OVER-MODULATED' : isCrit ? '100% MOD' : 'UNDER-MOD'}
            isPlaying={playback.isPlaying && playback.activeTrack === 'modulated'}
            playbackTimeSec={playback.currentTimeSec}
            onTogglePlay={() => onTogglePlay('modulated')}
            onSeek={onSeek}
          />
        </div>
      ) : (
        <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-4 grid grid-cols-1 lg:grid-cols-3 gap-4 shadow-[var(--shadow-sm)]">
          <SpectrumCanvas
            title="Message Spectrum |M(f)|"
            spectrum={sim.spectra.original}
            color="#0284C7"
            minFreqHz={0}
            maxFreqHz={6000}
          />
          <SpectrumCanvas
            title="Carrier Spectrum |C(f)|"
            spectrum={sim.spectra.carrier}
            color="#D97706"
            minFreqHz={specMinFreq}
            maxFreqHz={specMaxFreq}
            markers={[{ freqHz: config.carrierFreqHz, label: `fc`, color: '#D97706' }]}
          />
          <SpectrumCanvas
            title="AM Spectrum |S(f)| (Carrier + USB + LSB)"
            spectrum={sim.spectra.modulated}
            color="#2563EB"
            minFreqHz={specMinFreq}
            maxFreqHz={specMaxFreq}
            markers={amMarkers}
            bandwidthBand={{
              startHz: Math.max(0, config.carrierFreqHz - summary.maxMessageFreqHz),
              endHz: config.carrierFreqHz + summary.maxMessageFreqHz,
              label: `BW = 2W = ${summary.bandwidthHz} Hz`,
            }}
          />
        </div>
      )}
    </div>
  );
};
