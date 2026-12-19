import React, { useRef } from 'react';
import {
  Mic,
  Upload,
  Play,
  Pause,
  RotateCcw,
  Radio,
  Wifi,
  AlertCircle,
  Activity,
  BarChart2,
  TrendingUp,
} from 'lucide-react';
import { BuiltinAudioSource, LAB_SAMPLE_RATE } from '../../dsp/types';
import { useAudioLab } from '../../context/AudioLabContext';

interface SharedLabHeaderProps {
  title: string;
  badge: string;
  channelSnrDb?: number;
  showCarrierAmp?: boolean;
  extraRight?: React.ReactNode;
}

export const SharedLabHeader: React.FC<SharedLabHeaderProps> = ({
  title,
  badge,
  channelSnrDb,
  showCarrierAmp = true,
  extraRight,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const {
    sourceKind,
    singleToneFreqHz,
    setSingleToneFreqHz,
    customFileName,
    uploadError,
    durationSec,
    selectBuiltinSource,
    uploadAudioFile,
    carrierFreqHz,
    setCarrierFreqHz,
    carrierAmpV,
    setCarrierAmpV,
    bandlimitMessage,
    setBandlimitMessage,
    messageLpfCutoffHz,
    setMessageLpfCutoffHz,
    channel,
    updateChannel,
    resetAll,
    playback,
    togglePlay,
  } = useAudioLab();

  const isPlayingOriginal = playback.isPlaying && playback.activeTrack === 'original';

  return (
    <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-4 space-y-4 shadow-[var(--shadow-sm)]">
      {/* Top Bar: Audio Source & Playback */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--border)]">
        <div className="flex items-center gap-2.5">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="font-heading text-sm font-bold text-[var(--ink)]">{title}</h2>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[var(--raised)] border border-[var(--border)] text-[var(--action)] font-semibold">
                {badge}
              </span>
            </div>
            <p className="font-mono text-[11px] text-[var(--muted)] tabular-nums">
              Shared Input · {LAB_SAMPLE_RATE.toLocaleString()} Hz · {durationSec.toFixed(2)}s
              {customFileName && sourceKind === 'custom' ? ` · ${customFileName}` : ''}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {extraRight}
          <button
            type="button"
            onClick={() => togglePlay('original')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-mono font-semibold border transition-colors cursor-pointer ${
              isPlayingOriginal
                ? 'bg-[var(--action)] border-[var(--action)] text-[var(--on-action)]'
                : 'bg-[var(--raised)] border-[var(--border)] text-[var(--ink)] hover:border-[var(--action)]'
            }`}
          >
            {isPlayingOriginal ? (
              <Pause className="w-3.5 h-3.5" />
            ) : (
              <Play className="w-3.5 h-3.5 fill-current" />
            )}
            <span>{isPlayingOriginal ? 'Pause Original' : 'Play Original m(t)'}</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
              sourceKind === 'custom'
                ? 'bg-[var(--raised)] border-[var(--action)] text-[var(--action)] font-semibold'
                : 'bg-[var(--panel)] border-[var(--border)] text-[var(--ink)] hover:border-[var(--action)]'
            }`}
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Upload WAV/MP3</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".wav,.mp3,.m4a,.ogg,.flac,audio/*"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void uploadAudioFile(f);
              e.target.value = '';
            }}
            className="hidden"
          />

          <button
            type="button"
            onClick={resetAll}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-[var(--panel)] border border-[var(--border)] text-[var(--muted)] hover:text-[var(--ink)] cursor-pointer"
            title="Reset shared audio & channel parameters"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Reset</span>
          </button>
        </div>
      </div>

      {uploadError && (
        <div className="flex items-center gap-2 text-xs text-[var(--danger)] bg-[var(--danger)]/10 border border-[var(--danger)]/30 rounded-lg px-3 py-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{uploadError}</span>
        </div>
      )}

      {/* Built-in Audio Presets */}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { id: 'vocal', label: 'Vocal Phrase', subtitle: '3.2s speech', Icon: Mic },
            { id: 'tone', label: 'Single Tone', subtitle: `${singleToneFreqHz} Hz sine`, Icon: Activity },
            { id: 'multi-tone', label: 'Multi-Tone', subtitle: '450/1100/2150 Hz', Icon: BarChart2 },
            { id: 'chirp', label: 'Chirp Sweep', subtitle: '200–3000 Hz', Icon: TrendingUp },
          ] as {
            id: BuiltinAudioSource;
            label: string;
            subtitle: string;
            Icon: React.ComponentType<{ className?: string }>;
          }[]
        ).map(({ id, label, subtitle, Icon }) => {
          const active = sourceKind === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => selectBuiltinSource(id)}
              className={`inline-flex items-center gap-2.5 px-3.5 py-2 rounded-xl border text-left transition-colors cursor-pointer ${
                active
                  ? 'bg-[var(--raised)] border-[var(--action)] text-[var(--action)]'
                  : 'bg-[var(--panel)] border-[var(--border)] text-[var(--ink)] hover:border-[var(--action)]/60'
              }`}
            >
              <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[var(--action)]' : 'text-[var(--muted)]'}`} />
              <div>
                <div className="text-xs font-bold">{label}</div>
                <div className="text-[10px] font-mono text-[var(--muted)]">{subtitle}</div>
              </div>
            </button>
          );
        })}

        {sourceKind === 'tone' && (
          <div className="flex items-center gap-2.5 px-3 py-1.5 rounded-xl bg-[var(--raised)] border border-[var(--border)]">
            <span className="text-[11px] font-mono text-[var(--muted)] whitespace-nowrap">
              Tone f_m: <strong className="text-[var(--ink)]">{singleToneFreqHz} Hz</strong>
            </span>
            <input
              type="range"
              data-ai="message frequency" data-unit="Hz"
              aria-label="Single tone frequency"
              min={150}
              max={3000}
              step={50}
              value={singleToneFreqHz}
              onChange={(e) => setSingleToneFreqHz(Number(e.target.value))}
              className="studio-slider w-28 cursor-pointer"
            />
          </div>
        )}
      </div>

      {/* Shared TX & Channel Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-1">
        {/* Shared Modulator & Message Conditioning */}
        <div className="lg:col-span-6 bg-[var(--raised)] border border-[var(--border)] rounded-xl p-3.5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-mono uppercase tracking-wider font-semibold text-[var(--muted)]">
              SHARED RF CARRIER &amp; BASEBAND BANDWIDTH
            </span>
            <label className="inline-flex items-center gap-1.5 text-[11px] font-mono text-[var(--ink)] cursor-pointer">
              <input
                type="checkbox"
                checked={bandlimitMessage}
                onChange={(e) => setBandlimitMessage(e.target.checked)}
                className="accent-[var(--action)]"
              />
              <span>Bandlimit LPF</span>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <div className="flex justify-between text-[11px]">
                <span className="text-[var(--muted)]">Carrier Freq f_c</span>
                <span className="font-mono font-semibold text-[var(--ink)] tabular-nums">
                  {(carrierFreqHz / 1000).toFixed(2)} kHz
                </span>
              </div>
              <input
                type="range"
                data-ai="carrier frequency" data-unit="Hz"
                min={3000}
                max={14000}
                step={250}
                value={carrierFreqHz}
                onChange={(e) => setCarrierFreqHz(Number(e.target.value))}
                className="studio-slider w-full cursor-pointer"
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-[11px]">
                <span className="text-[var(--muted)]">Message BW (B)</span>
                <span className="font-mono font-semibold text-[var(--action)] tabular-nums">
                  {messageLpfCutoffHz} Hz
                </span>
              </div>
              <input
                type="range"
                data-ai="message cutoff" data-unit="Hz"
                min={800}
                max={4500}
                step={100}
                value={messageLpfCutoffHz}
                onChange={(e) => setMessageLpfCutoffHz(Number(e.target.value))}
                className="studio-slider w-full cursor-pointer"
              />
            </div>

            {showCarrierAmp && (
              <div className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-[var(--muted)]">Carrier Amp A_c</span>
                  <span className="font-mono font-semibold text-[var(--ink)] tabular-nums">
                    {carrierAmpV.toFixed(2)} V
                  </span>
                </div>
                <input
                  type="range"
                  data-ai="carrier amplitude" data-unit="V"
                  min={0.5}
                  max={2.0}
                  step={0.05}
                  value={carrierAmpV}
                  onChange={(e) => setCarrierAmpV(Number(e.target.value))}
                  className="studio-slider w-full cursor-pointer"
                />
              </div>
            )}
          </div>
        </div>

        {/* Shared Transmission Channel */}
        <div className="lg:col-span-6 bg-[var(--raised)] border border-[var(--border)] rounded-xl p-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Wifi className="w-3.5 h-3.5 text-[var(--action)]" />
              <span className="text-[10px] font-mono uppercase tracking-wider font-semibold text-[var(--muted)]">
                SHARED TRANSMISSION CHANNEL
              </span>
            </div>
            <div className="flex items-center gap-2">
              {typeof channelSnrDb === 'number' && (
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[var(--panel)] border border-[var(--border)] text-[var(--ink)] tabular-nums">
                  Ch SNR: {channel.awgnEnabled ? `${channelSnrDb.toFixed(1)} dB` : 'Clean (∞)'}
                </span>
              )}
              <label className="inline-flex items-center gap-1.5 text-[11px] font-mono text-[var(--ink)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={channel.awgnEnabled}
                  onChange={(e) => updateChannel({ awgnEnabled: e.target.checked })}
                  className="accent-[var(--action)]"
                />
                <span>AWGN</span>
              </label>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="space-y-1">
              <div className="flex justify-between text-[11px]">
                <span className="text-[var(--muted)]">Atten α</span>
                <span className="font-mono font-semibold text-[var(--ink)] tabular-nums">
                  {channel.attenuation.toFixed(2)}
                </span>
              </div>
              <input
                type="range"
                data-ai="attenuation"
                min={0.1}
                max={1.0}
                step={0.05}
                value={channel.attenuation}
                onChange={(e) => updateChannel({ attenuation: Number(e.target.value) })}
                className="studio-slider w-full cursor-pointer"
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-[11px]">
                <span className="text-[var(--muted)]">Noise σ</span>
                <span className="font-mono font-semibold text-[var(--ink)] tabular-nums">
                  {channel.awgnEnabled ? channel.noiseSigma.toFixed(3) : 'Off'}
                </span>
              </div>
              <input
                type="range"
                data-ai="noise level"
                min={0.005}
                max={0.2}
                step={0.005}
                disabled={!channel.awgnEnabled}
                value={channel.noiseSigma}
                onChange={(e) => updateChannel({ noiseSigma: Number(e.target.value) })}
                className="studio-slider w-full cursor-pointer disabled:opacity-40"
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-[11px]">
                <span className="text-[var(--muted)]">Ch Phase θ</span>
                <span className="font-mono font-semibold text-[var(--ink)] tabular-nums">
                  {channel.phaseShiftDeg}°
                </span>
              </div>
              <input
                type="range"
                data-ai="phase shift" data-unit="°"
                min={-90}
                max={90}
                step={5}
                value={channel.phaseShiftDeg}
                onChange={(e) => updateChannel({ phaseShiftDeg: Number(e.target.value) })}
                className="studio-slider w-full cursor-pointer"
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-[11px]">
                <span className="text-[var(--muted)]">Ch Drift Δf</span>
                <span className="font-mono font-semibold text-[var(--ink)] tabular-nums">
                  {channel.freqOffsetHz} Hz
                </span>
              </div>
              <input
                type="range"
                data-ai="frequency offset" data-unit="Hz"
                min={-150}
                max={150}
                step={5}
                value={channel.freqOffsetHz}
                onChange={(e) => updateChannel({ freqOffsetHz: Number(e.target.value) })}
                className="studio-slider w-full cursor-pointer"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
