import type React from "react";
import { useEffect, useRef, useState } from "react";
import {
  COMPONENT_DEFS,
  applyModelModeDefaults,
  formatEngineering,
} from "./catalog";
import type {
  AntennaRole,
  CircuitComponent,
  ComponentParams,
  DigitalModScheme,
  LedColor,
  LineCodeType,
  LogicGateType,
  MicSourceMode,
  ModelMode,
  ModulationType,
  NoiseType,
  PulseWaveform,
} from "./types";

interface ComponentParamEditorProps {
  component: CircuitComponent;
  branchCurrent?: number | undefined;
  relayEnergized?: boolean | undefined;
  fuseBlownLive?: boolean | undefined;
  onPatchParams: (patch: Partial<ComponentParams>, debounceMs?: number) => void;
  onToggleSwitch: (id: string) => void;
}

function downsampleWave(raw: Float32Array | number[], sampleRate: number, maxPoints = 160): { samples: number[]; sampleRate: number } {
  if (raw.length === 0) return { samples: [], sampleRate };
  // Take up to a 35 ms active window around peak energy so PWL loops cleanly in transient SPICE
  const maxWinSamples = Math.min(raw.length, Math.max(32, Math.round(sampleRate * 0.035)));
  let startIdx = 0;
  if (raw.length > maxWinSamples) {
    let bestEnergy = -1;
    const stepScan = Math.max(1, Math.floor((raw.length - maxWinSamples) / 24));
    for (let s = 0; s + maxWinSamples <= raw.length; s += stepScan) {
      let e = 0;
      for (let k = 0; k < maxWinSamples; k += 8) {
        const v = raw[s + k] ?? 0;
        e += v * v;
      }
      if (e > bestEnergy) {
        bestEnergy = e;
        startIdx = s;
      }
    }
  }
  const sliceLen = Math.min(maxWinSamples, raw.length - startIdx);
  const count = Math.min(maxPoints, sliceLen);
  const stride = sliceLen / count;
  const out: number[] = [];
  let maxAbs = 0;
  for (let i = 0; i < count; i++) {
    const val = raw[startIdx + Math.min(sliceLen - 1, Math.floor(i * stride))] ?? 0;
    out.push(val);
    if (Math.abs(val) > maxAbs) maxAbs = Math.abs(val);
  }
  const norm = maxAbs > 1e-5 ? 1 / maxAbs : 1;
  return {
    samples: out.map(v => Number((v * norm).toFixed(4))),
    sampleRate: Math.max(400, Math.round(sampleRate / stride)),
  };
}

function decodeWavFallback(buf: ArrayBuffer): { samples: number[]; sampleRate: number } | null {
  if (buf.byteLength < 44) return null;
  const view = new DataView(buf);
  const riff = String.fromCharCode(view.getUint8(0), view.getUint8(1), view.getUint8(2), view.getUint8(3));
  const wave = String.fromCharCode(view.getUint8(8), view.getUint8(9), view.getUint8(10), view.getUint8(11));
  if (riff !== "RIFF" || wave !== "WAVE") return null;

  let offset = 12;
  let audioFormat = 1;
  let numChannels = 1;
  let sampleRate = 8000;
  let bitsPerSample = 16;
  let dataOffset = -1;
  let dataSize = 0;

  while (offset + 8 <= buf.byteLength) {
    const id = String.fromCharCode(
      view.getUint8(offset),
      view.getUint8(offset + 1),
      view.getUint8(offset + 2),
      view.getUint8(offset + 3),
    );
    const chunkSize = view.getUint32(offset + 4, true);
    if (id === "fmt ") {
      audioFormat = view.getUint16(offset + 8, true);
      numChannels = view.getUint16(offset + 10, true);
      sampleRate = view.getUint32(offset + 12, true);
      bitsPerSample = view.getUint16(offset + 22, true);
    } else if (id === "data") {
      dataOffset = offset + 8;
      dataSize = Math.min(chunkSize, buf.byteLength - dataOffset);
      break;
    }
    offset += 8 + chunkSize + (chunkSize % 2);
  }

  if (dataOffset < 0 || dataSize <= 0 || audioFormat !== 1) return null;
  const bytesPerSample = Math.max(1, bitsPerSample >> 3);
  const frameSize = bytesPerSample * Math.max(1, numChannels);
  const totalFrames = Math.floor(dataSize / frameSize);
  if (totalFrames < 4) return null;

  const raw = new Float32Array(totalFrames);
  for (let i = 0; i < totalFrames; i++) {
    const p = dataOffset + i * frameSize;
    if (bitsPerSample === 16 && p + 2 <= buf.byteLength) {
      raw[i] = view.getInt16(p, true) / 32768;
    } else if (bitsPerSample === 8 && p + 1 <= buf.byteLength) {
      raw[i] = (view.getUint8(p) - 128) / 128;
    }
  }
  return downsampleWave(raw, sampleRate);
}

export function ComponentParamEditor({
  component,
  branchCurrent,
  relayEnergized,
  fuseBlownLive,
  onPatchParams,
  onToggleSwitch,
}: ComponentParamEditorProps) {
  const def = COMPONENT_DEFS[component.type];
  const p = component.params;
  const mode: ModelMode = p.modelMode ?? "ideal";

  const [micError, setMicError] = useState<string | null>(null);
  const [micRecording, setMicRecording] = useState(false);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const liveMediaRef = useRef<{ stream: MediaStream; ctx: AudioContext; raf: number; buffer: number[]; sr: number } | null>(null);

  const stopLiveCapture = (commit: boolean) => {
    const rec = liveMediaRef.current;
    if (!rec) {
      setMicRecording(false);
      return;
    }
    cancelAnimationFrame(rec.raf);
    rec.stream.getTracks().forEach(t => t.stop());
    void rec.ctx.close();
    if (commit && rec.buffer.length >= 16) {
      const ds = downsampleWave(rec.buffer, rec.sr);
      onPatchParams(
        {
          micMode: "live",
          micSamples: ds.samples,
          micSampleRate: ds.sampleRate,
          micClipName: `Live Capture (${ds.samples.length} pts)`,
        },
        0,
      );
    }
    liveMediaRef.current = null;
    setMicRecording(false);
  };

  useEffect(() => {
    return () => {
      if (liveMediaRef.current) {
        cancelAnimationFrame(liveMediaRef.current.raf);
        liveMediaRef.current.stream.getTracks().forEach(t => t.stop());
        void liveMediaRef.current.ctx.close();
        liveMediaRef.current = null;
      }
    };
  }, [component.id]);

  const handleModeSwitch = (nextMode: ModelMode) => {
    const nextParams = applyModelModeDefaults(component.type, nextMode, p);
    onPatchParams(nextParams, 0);
  };

  const handleAudioFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setMicError(null);
    try {
      const buf = await file.arrayBuffer();
      let decoded: { samples: number[]; sampleRate: number } | null = null;
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        try {
          const ctx = new AudioCtx();
          const audioBuf = await ctx.decodeAudioData(buf.slice(0));
          decoded = downsampleWave(audioBuf.getChannelData(0), audioBuf.sampleRate);
          await ctx.close();
        } catch {
          decoded = null;
        }
      }
      if (!decoded) {
        decoded = decodeWavFallback(buf);
      }
      if (!decoded || decoded.samples.length < 4) {
        setMicError("Could not decode audio file. Try a standard PCM WAV/MP3/OGG clip.");
        return;
      }
      onPatchParams(
        {
          micMode: "upload",
          micSamples: decoded.samples,
          micSampleRate: decoded.sampleRate,
          micClipName: file.name,
        },
        0,
      );
    } catch {
      setMicError("Failed to read audio file.");
    } finally {
      e.target.value = "";
    }
  };

  const handleStartLiveMic = async () => {
    if (micRecording) {
      stopLiveCapture(true);
      return;
    }
    setMicError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setMicError("Live microphone capture is not supported in this browser context.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) {
        stream.getTracks().forEach(t => t.stop());
        setMicError("Web Audio API is unavailable.");
        return;
      }
      const ctx = new AudioCtx();
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      src.connect(analyser);
      const frame = new Float32Array(analyser.fftSize);
      const state = { stream, ctx, raf: 0, buffer: [] as number[], sr: ctx.sampleRate };
      liveMediaRef.current = state;
      setMicRecording(true);

      let frameCounter = 0;
      const pump = () => {
        if (!liveMediaRef.current) return;
        analyser.getFloatTimeDomainData(frame);
        for (let i = 0; i < frame.length; i++) state.buffer.push(frame[i]!);
        if (state.buffer.length > ctx.sampleRate * 0.25) {
          state.buffer = state.buffer.slice(state.buffer.length - Math.round(ctx.sampleRate * 0.08));
        }
        frameCounter++;
        if (frameCounter % 12 === 0 && state.buffer.length >= 64) {
          const ds = downsampleWave(state.buffer, state.sr);
          onPatchParams(
            {
              micMode: "live",
              micSamples: ds.samples,
              micSampleRate: ds.sampleRate,
              micClipName: "Live Mic Stream",
            },
            40,
          );
        }
        state.raf = requestAnimationFrame(pump);
      };
      state.raf = requestAnimationFrame(pump);
    } catch {
      setMicError("Microphone access denied or unavailable.");
      setMicRecording(false);
    }
  };

  return (
    <div className="cs-inspector-fields" data-component-id={component.id}>
      <label className="cs-field-row">
        <span>Label</span>
        <input
          type="text"
          value={p.label ?? ""}
          onChange={e => onPatchParams({ label: e.target.value }, 140)}
        />
      </label>

      {def.supportsModelMode && (
        <div className="cs-field-row">
          <span>Model Behavior</span>
          <div className="cs-seg-group cs-mode-switch" role="group" aria-label="Component model mode">
            <button
              type="button"
              className={`cs-btn-sm ${mode === "ideal" ? "active" : ""}`}
              onClick={() => handleModeSwitch("ideal")}
            >
              Ideal
            </button>
            <button
              type="button"
              className={`cs-btn-sm ${mode === "realistic" ? "active" : ""}`}
              onClick={() => handleModeSwitch("realistic")}
            >
              Realistic
            </button>
          </div>
        </div>
      )}

      {component.type === "dc_source" && (
        <>
          <label className="cs-field-stack">
            <span>DC Voltage: {(p.voltage ?? 9).toFixed(2)} V</span>
            <input
              type="range"
              data-ai="dc voltage" data-unit="V"
              min={-24}
              max={24}
              step={0.5}
              value={p.voltage ?? 9}
              onChange={e => onPatchParams({ voltage: Number(e.target.value) }, 75)}
            />
            <input
              type="number"
              step={0.5}
              value={p.voltage ?? 9}
              onChange={e => onPatchParams({ voltage: Number(e.target.value) }, 110)}
            />
          </label>
          <label className="cs-field-row">
            <span>Internal R_s (Ω)</span>
            <input
              type="number"
              min={0}
              max={1000}
              step={0.1}
              value={p.sourceImpedance ?? 0}
              onChange={e => onPatchParams({ sourceImpedance: Math.max(0, Number(e.target.value) || 0) }, 100)}
            />
          </label>
        </>
      )}

      {component.type === "ac_source" && (
        <>
          <label className="cs-field-stack">
            <span>Peak Amplitude: {(p.voltage ?? 10).toFixed(2)} V</span>
            <input
              type="range"
              data-ai="peak amplitude" data-unit="V"
              min={0.05}
              max={24}
              step={0.05}
              value={p.voltage ?? 10}
              onChange={e => onPatchParams({ voltage: Number(e.target.value) }, 75)}
            />
          </label>
          <label className="cs-field-stack">
            <span>Frequency: {formatEngineering(p.frequency ?? 100, "Hz", 1)}</span>
            <input
              type="number"
              min={1}
              max={1000000}
              step={50}
              data-ai="frequency" data-unit="Hz"
              value={p.frequency ?? 100}
              onChange={e => onPatchParams({ frequency: Math.max(0.5, Number(e.target.value) || 100) }, 100)}
            />
          </label>
          <label className="cs-field-stack">
            <span>Phase: {(p.phase ?? 0).toFixed(0)}°</span>
            <input
              type="range"
              data-ai="phase" data-unit="°"
              min={-180}
              max={180}
              step={5}
              value={p.phase ?? 0}
              onChange={e => onPatchParams({ phase: Number(e.target.value) }, 75)}
            />
          </label>
          <label className="cs-field-row">
            <span>DC Offset (V)</span>
            <input
              type="number"
              step={0.5}
              value={p.dcOffset ?? 0}
              onChange={e => onPatchParams({ dcOffset: Number(e.target.value) || 0 }, 100)}
            />
          </label>
          <label className="cs-field-row">
            <span>Output Z_s (Ω)</span>
            <input
              type="number"
              min={0}
              max={10000}
              step={5}
              value={p.sourceImpedance ?? 0}
              onChange={e => onPatchParams({ sourceImpedance: Math.max(0, Number(e.target.value) || 0) }, 100)}
            />
          </label>
        </>
      )}

      {component.type === "pulse_source" && (
        <>
          <label className="cs-field-row">
            <span>Waveform</span>
            <select
              value={p.waveform ?? "square"}
              onChange={e => onPatchParams({ waveform: e.target.value as PulseWaveform }, 0)}
            >
              <option value="square">Square / PWM</option>
              <option value="pulse">Pulse</option>
              <option value="triangle">Triangle</option>
              <option value="sawtooth">Sawtooth</option>
            </select>
          </label>
          <label className="cs-field-row">
            <span>High Level (V)</span>
            <input
              type="number"
              step={0.5}
              value={p.voltage ?? 5}
              onChange={e => onPatchParams({ voltage: Number(e.target.value) || 0 }, 90)}
            />
          </label>
          <label className="cs-field-row">
            <span>Low Level (V)</span>
            <input
              type="number"
              step={0.5}
              value={p.vLow ?? 0}
              onChange={e => onPatchParams({ vLow: Number(e.target.value) || 0 }, 90)}
            />
          </label>
          <label className="cs-field-row">
            <span>Frequency (Hz)</span>
            <input
              type="number"
              min={1}
              max={1000000}
              step={50}
              data-ai="frequency" data-unit="Hz"
              value={p.frequency ?? 500}
              onChange={e => onPatchParams({ frequency: Math.max(1, Number(e.target.value) || 500) }, 90)}
            />
          </label>
          <label className="cs-field-stack">
            <span>Duty Cycle: {Math.round((p.dutyCycle ?? 0.5) * 100)}%</span>
            <input
              type="range"
              data-ai="duty cycle"
              min={0.05}
              max={0.95}
              step={0.05}
              value={p.dutyCycle ?? 0.5}
              onChange={e => onPatchParams({ dutyCycle: Number(e.target.value) }, 75)}
            />
          </label>
          <label className="cs-field-row">
            <span>Output Z_s (Ω)</span>
            <input
              type="number"
              min={0}
              max={10000}
              step={5}
              value={p.sourceImpedance ?? 0}
              onChange={e => onPatchParams({ sourceImpedance: Math.max(0, Number(e.target.value) || 0) }, 90)}
            />
          </label>
        </>
      )}

      {component.type === "mod_source" && (
        <>
          <label className="cs-field-row">
            <span>Modulation</span>
            <select
              value={p.modType ?? "am"}
              onChange={e => onPatchParams({ modType: e.target.value as ModulationType }, 0)}
            >
              <option value="am">AM (DSB-FC)</option>
              <option value="am_sc">AM (DSB-SC)</option>
              <option value="fm">FM (Frequency Mod)</option>
              <option value="pm">PM (Phase Mod)</option>
            </select>
          </label>
          <label className="cs-field-row">
            <span>Carrier Amp A_c (V)</span>
            <input
              data-ai="carrier amplitude" data-unit="V"
              type="number"
              min={0.05}
              max={24}
              step={0.5}
              value={p.voltage ?? 5}
              onChange={e => onPatchParams({ voltage: Math.max(0.01, Number(e.target.value) || 5) }, 80)}
            />
          </label>
          <label className="cs-field-row">
            <span>Carrier f_c (Hz)</span>
            <input
              type="number"
              min={50}
              max={500000}
              step={500}
              data-ai="carrier frequency" data-unit="Hz"
              value={p.frequency ?? 10000}
              onChange={e => onPatchParams({ frequency: Math.max(10, Number(e.target.value) || 10000) }, 90)}
            />
          </label>
          <label className="cs-field-row">
            <span>Mod Freq f_m (Hz)</span>
            <input
              type="number"
              min={1}
              max={50000}
              step={50}
              data-ai="message frequency" data-unit="Hz"
              value={p.modFrequency ?? 500}
              onChange={e => onPatchParams({ modFrequency: Math.max(1, Number(e.target.value) || 500) }, 90)}
            />
          </label>
          <label className="cs-field-stack">
            <span>
              {(p.modType ?? "am") === "fm"
                ? `FM Index β: ${(p.modIndex ?? 0.7).toFixed(2)} (Δf = ${formatEngineering((p.modIndex ?? 0.7) * (p.modFrequency ?? 500), "Hz", 0)})`
                : (p.modType ?? "am") === "pm"
                  ? `PM Deviation k_p: ${(p.modIndex ?? 0.7).toFixed(2)} rad`
                  : `AM Depth m_a: ${(p.modIndex ?? 0.7).toFixed(2)}`}
            </span>
            <input
              type="range"
              data-ai="modulation index"
              min={0}
              max={(p.modType ?? "am") === "fm" || (p.modType ?? "am") === "pm" ? 8 : 1.5}
              step={0.05}
              value={p.modIndex ?? 0.7}
              onChange={e => onPatchParams({ modIndex: Number(e.target.value) }, 75)}
            />
          </label>
          <label className="cs-field-row">
            <span>DC Offset (V)</span>
            <input
              type="number"
              step={0.5}
              value={p.dcOffset ?? 0}
              onChange={e => onPatchParams({ dcOffset: Number(e.target.value) || 0 }, 90)}
            />
          </label>
          <label className="cs-field-row">
            <span>Output Z_s (Ω)</span>
            <input
              type="number"
              min={0}
              max={10000}
              step={5}
              value={p.sourceImpedance ?? 0}
              onChange={e => onPatchParams({ sourceImpedance: Math.max(0, Number(e.target.value) || 0) }, 90)}
            />
          </label>
        </>
      )}

      {component.type === "mic" && (
        <div className="cs-mic-box">
          <div className="cs-field-row">
            <span>Audio Input</span>
            <div className="cs-seg-group" role="group" aria-label="Microphone audio source">
              {(["voice", "upload", "live"] as const satisfies readonly MicSourceMode[]).map(m => (
                <button
                  key={m}
                  type="button"
                  className={`cs-btn-sm ${(p.micMode ?? "voice") === m ? "active" : ""}`}
                  onClick={() => {
                    if (m !== "live" && micRecording) stopLiveCapture(false);
                    onPatchParams({ micMode: m }, 0);
                  }}
                >
                  {m === "voice" ? "Voice" : m === "upload" ? "Upload" : "Live Mic"}
                </button>
              ))}
            </div>
          </div>

          <label className="cs-field-stack">
            <span>Sensitivity Amp: {(p.voltage ?? 1.5).toFixed(2)} Vpk</span>
            <input
              type="range"
              data-ai="amplitude" data-unit="V"
              min={0.1}
              max={5}
              step={0.1}
              value={p.voltage ?? 1.5}
              onChange={e => onPatchParams({ voltage: Number(e.target.value) }, 75)}
            />
          </label>

          {(p.micMode ?? "voice") === "voice" && (
            <label className="cs-field-row">
              <span>Voice Pitch f0 (Hz)</span>
              <input
                type="number"
                min={80}
                max={4000}
                step={20}
                value={p.frequency ?? 400}
                onChange={e => onPatchParams({ frequency: Math.max(80, Number(e.target.value) || 400) }, 90)}
              />
            </label>
          )}

          {(p.micMode ?? "voice") === "upload" && (
            <div className="cs-field-stack">
              <div className="cs-field-row">
                <span>Audio File</span>
                <button
                  type="button"
                  className="cs-btn-sm primary"
                  onClick={() => audioInputRef.current?.click()}
                >
                  Choose Audio…
                </button>
              </div>
              <input
                ref={audioInputRef}
                type="file"
                accept="audio/*,.wav,.mp3,.ogg,.webm,.m4a"
                aria-label="Upload microphone audio clip"
                hidden
                onChange={handleAudioFileUpload}
              />
              {p.micClipName && (
                <small className="cs-meter-status">
                  Loaded: <strong>{p.micClipName}</strong> ({p.micSamples?.length ?? 0} pts @ {p.micSampleRate ?? 0} Hz)
                </small>
              )}
            </div>
          )}

          {(p.micMode ?? "voice") === "live" && (
            <div className="cs-field-stack">
              <div className="cs-field-row">
                <span>Browser Mic</span>
                <button
                  type="button"
                  className={`cs-btn-sm ${micRecording ? "danger" : "primary"}`}
                  onClick={handleStartLiveMic}
                >
                  {micRecording ? "Stop & Apply" : "Start Live Mic"}
                </button>
              </div>
              {micRecording && (
                <small className="cs-meter-status">
                  <span className="cs-mic-live-dot" aria-hidden="true" /> Streaming live microphone waveform into SPICE…
                </small>
              )}
            </div>
          )}

          {Array.isArray(p.micSamples) && p.micSamples.length >= 4 && (p.micMode ?? "voice") !== "voice" && (
            <svg viewBox="0 0 200 40" className="cs-mic-wave" aria-label="Microphone captured waveform">
              <polyline
                fill="none"
                stroke="var(--trace)"
                strokeWidth="1.5"
                points={p.micSamples
                  .map((s, idx) => {
                    const x = (idx / Math.max(1, p.micSamples!.length - 1)) * 200;
                    const y = 20 - s * 17;
                    return `${x.toFixed(1)},${y.toFixed(1)}`;
                  })
                  .join(" ")}
              />
            </svg>
          )}

          {micError && <div className="cs-diag error">{micError}</div>}

          <label className="cs-field-row">
            <span>Output Z_mic (Ω)</span>
            <input
              type="number"
              min={0}
              max={10000}
              step={50}
              value={p.sourceImpedance ?? 600}
              onChange={e => onPatchParams({ sourceImpedance: Math.max(0, Number(e.target.value) || 0) }, 90)}
            />
          </label>
        </div>
      )}

      {component.type === "antenna" && (
        <>
          <div className="cs-field-row">
            <span>Antenna Role</span>
            <div className="cs-seg-group" role="group" aria-label="Antenna role">
              {(["tx", "rx"] as const satisfies readonly AntennaRole[]).map(r => (
                <button
                  key={r}
                  type="button"
                  className={`cs-btn-sm ${(p.antennaRole ?? "tx") === r ? "active" : ""}`}
                  onClick={() => onPatchParams({ antennaRole: r }, 0)}
                >
                  {r === "tx" ? "TX Transmit" : "RX Receive"}
                </button>
              ))}
            </div>
          </div>
          <label className="cs-field-row">
            <span>Resonant f0 (Hz)</span>
            <input
              type="number"
              min={100}
              max={1000000}
              step={500}
              value={p.frequency ?? 15000}
              onChange={e => onPatchParams({ frequency: Math.max(100, Number(e.target.value) || 15000) }, 90)}
            />
          </label>
          <label className="cs-field-row">
            <span>Radiation R_rad (Ω)</span>
            <input
              type="number"
              min={1}
              max={600}
              step={5}
              value={p.radiationR ?? 50}
              onChange={e => onPatchParams({ radiationR: Math.max(1, Number(e.target.value) || 50) }, 90)}
            />
          </label>
          <label className="cs-field-row">
            <span>Quality Factor Q</span>
            <input
              type="number"
              min={0.5}
              max={100}
              step={0.5}
              value={p.antennaQ ?? 4}
              onChange={e => onPatchParams({ antennaQ: Math.max(0.5, Number(e.target.value) || 4) }, 90)}
            />
          </label>
          {mode === "realistic" && (
            <label className="cs-field-row">
              <span>Loss R_loss (Ω)</span>
              <input
                type="number"
                min={0}
                max={100}
                step={0.5}
                value={p.lossR ?? 2}
                onChange={e => onPatchParams({ lossR: Math.max(0, Number(e.target.value) || 0) }, 90)}
              />
            </label>
          )}
          {(p.antennaRole ?? "tx") === "rx" && (
            <label className="cs-field-row">
              <span>Link Gain / EMF</span>
              <input
                type="number"
                min={0.05}
                max={20}
                step={0.1}
                value={p.rxGain ?? 1.5}
                onChange={e => onPatchParams({ rxGain: Math.max(0.05, Number(e.target.value) || 1.5) }, 90)}
              />
            </label>
          )}
        </>
      )}

      {component.type === "speaker" && (
        <>
          <label className="cs-field-row">
            <span>Impedance R_e (Ω)</span>
            <input
              type="number"
              min={1}
              max={2000}
              step={4}
              value={p.resistance ?? 8}
              onChange={e => onPatchParams({ resistance: Math.max(1, Number(e.target.value) || 8) }, 90)}
            />
          </label>
          {mode === "realistic" && (
            <label className="cs-field-row">
              <span>Voice Coil L_e (mH)</span>
              <input
                type="number"
                min={0}
                max={100}
                step={0.1}
                value={Number(((p.inductance ?? 0.5e-3) * 1e3).toFixed(2))}
                onChange={e => onPatchParams({ inductance: Math.max(0, (Number(e.target.value) || 0) * 1e-3) }, 90)}
              />
            </label>
          )}
        </>
      )}

      {component.type === "rf_mixer" && (
        <>
          <label className="cs-field-row">
            <span>Conv. Gain K_mix</span>
            <input
              type="number"
              min={0.05}
              max={10}
              step={0.1}
              value={p.gain ?? 0.5}
              onChange={e => onPatchParams({ gain: Math.max(0.01, Number(e.target.value) || 0.5) }, 90)}
            />
          </label>
          <label className="cs-field-row">
            <span>IF Output Z (Ω)</span>
            <input
              type="number"
              min={0.5}
              max={1000}
              step={5}
              value={p.seriesRs ?? 5}
              onChange={e => onPatchParams({ seriesRs: Math.max(0.1, Number(e.target.value) || 5) }, 90)}
            />
          </label>
        </>
      )}

      {component.type === "coax_line" && (
        <>
          <label className="cs-field-row">
            <span>Impedance Z0 (Ω)</span>
            <input
              type="number"
              min={5}
              max={600}
              step={5}
              value={p.characteristicZ ?? 50}
              onChange={e => onPatchParams({ characteristicZ: Math.max(5, Number(e.target.value) || 50) }, 90)}
            />
          </label>
          <label className="cs-field-row">
            <span>Delay T_d (µs)</span>
            <input
              type="number"
              min={0.01}
              max={1000}
              step={0.5}
              value={Number(((p.lineDelay ?? 12.5e-6) * 1e6).toFixed(2))}
              onChange={e => onPatchParams({ lineDelay: Math.max(1e-9, (Number(e.target.value) || 1) * 1e-6) }, 90)}
            />
          </label>
          {mode === "realistic" && (
            <label className="cs-field-row">
              <span>Line Loss (Ω)</span>
              <input
                type="number"
                min={0}
                max={100}
                step={0.5}
                value={p.lossR ?? 2.5}
                onChange={e => onPatchParams({ lossR: Math.max(0, Number(e.target.value) || 0) }, 90)}
              />
            </label>
          )}
        </>
      )}

      {component.type === "bit_source" && (
        <>
          <label className="cs-field-row">
            <span>Line Coding</span>
            <select
              value={p.lineCode ?? "nrz"}
              onChange={e => onPatchParams({ lineCode: e.target.value as LineCodeType }, 0)}
            >
              <option value="nrz">NRZ-L (Non-Return-to-Zero)</option>
              <option value="rz">Unipolar RZ (50% Duty)</option>
              <option value="manchester">Manchester (IEEE 802.3)</option>
              <option value="ami">Bipolar AMI (±V)</option>
            </select>
          </label>
          <label className="cs-field-row">
            <span>Bit Pattern</span>
            <input
              type="text"
              maxLength={32}
              value={p.bitPattern ?? "10110010"}
              onChange={e => {
                const cleaned = e.target.value.replace(/[^01]/g, "");
                onPatchParams({ bitPattern: cleaned || "10110010" }, 100);
              }}
            />
          </label>
          <label className="cs-field-row">
            <span>Bit Rate (bps)</span>
            <input
              type="number"
              min={10}
              max={500000}
              step={100}
              value={p.bitRate ?? 500}
              onChange={e => onPatchParams({ bitRate: Math.max(10, Number(e.target.value) || 500) }, 100)}
            />
          </label>
          <label className="cs-field-row">
            <span>High Level V_H (V)</span>
            <input
              type="number"
              step={0.5}
              value={p.voltage ?? 5}
              onChange={e => onPatchParams({ voltage: Number(e.target.value) || 5 }, 90)}
            />
          </label>
          <label className="cs-field-row">
            <span>Low Level V_L (V)</span>
            <input
              type="number"
              step={0.5}
              value={p.vLow ?? 0}
              onChange={e => onPatchParams({ vLow: Number(e.target.value) || 0 }, 90)}
            />
          </label>
          <label className="cs-field-row">
            <span>Output Z_s (Ω)</span>
            <input
              type="number"
              min={0}
              max={10000}
              step={5}
              value={p.sourceImpedance ?? 0}
              onChange={e => onPatchParams({ sourceImpedance: Math.max(0, Number(e.target.value) || 0) }, 90)}
            />
          </label>
        </>
      )}

      {component.type === "digital_mod" && (
        <>
          <label className="cs-field-row">
            <span>Keying Scheme</span>
            <select
              value={p.digitalScheme ?? "ask"}
              onChange={e => onPatchParams({ digitalScheme: e.target.value as DigitalModScheme }, 0)}
            >
              <option value="ask">ASK / OOK (Amplitude Keying)</option>
              <option value="bpsk">BPSK (0° / 180° Phase)</option>
              <option value="bfsk">BFSK (Frequency Shift)</option>
              <option value="qpsk">QPSK (4-Phase Quadrature)</option>
            </select>
          </label>
          <label className="cs-field-row">
            <span>Carrier Amp A_c (V)</span>
            <input
              type="number"
              min={0.1}
              max={50}
              step={0.5}
              value={p.voltage ?? 5}
              onChange={e => onPatchParams({ voltage: Math.max(0.05, Number(e.target.value) || 5) }, 90)}
            />
          </label>
          <label className="cs-field-row">
            <span>Carrier Freq f_c (Hz)</span>
            <input
              type="number"
              min={50}
              max={1000000}
              step={500}
              value={p.frequency ?? 10000}
              onChange={e => onPatchParams({ frequency: Math.max(50, Number(e.target.value) || 10000) }, 90)}
            />
          </label>
          {(p.digitalScheme ?? "ask") === "bfsk" && (
            <label className="cs-field-row">
              <span>Freq Dev Δf (Hz)</span>
              <input
                type="number"
                min={50}
                max={200000}
                step={250}
                value={p.freqDev ?? 3000}
                onChange={e => onPatchParams({ freqDev: Math.max(10, Number(e.target.value) || 3000) }, 90)}
              />
            </label>
          )}
          <label className="cs-field-row">
            <span>Data Threshold (V)</span>
            <input
              type="number"
              step={0.25}
              value={p.vThreshold ?? 2.5}
              onChange={e => onPatchParams({ vThreshold: Number(e.target.value) || 2.5 }, 90)}
            />
          </label>
          <label className="cs-field-row">
            <span>Output Z_s (Ω)</span>
            <input
              type="number"
              min={0}
              max={10000}
              step={5}
              value={p.sourceImpedance ?? 0}
              onChange={e => onPatchParams({ sourceImpedance: Math.max(0, Number(e.target.value) || 0) }, 90)}
            />
          </label>
        </>
      )}

      {component.type === "vco" && (
        <>
          <label className="cs-field-row">
            <span>Waveform</span>
            <select
              value={p.waveform ?? "sine"}
              onChange={e => onPatchParams({ waveform: e.target.value as PulseWaveform }, 0)}
            >
              <option value="sine">Sinusoidal VCO</option>
              <option value="square">Square / Digital VCO</option>
            </select>
          </label>
          <label className="cs-field-row">
            <span>Center Freq f_0 (Hz)</span>
            <input
              type="number"
              min={50}
              max={1000000}
              step={500}
              value={p.frequency ?? 10000}
              onChange={e => onPatchParams({ frequency: Math.max(50, Number(e.target.value) || 10000) }, 90)}
            />
          </label>
          <label className="cs-field-row">
            <span>Gain K_v (Hz/V)</span>
            <input
              type="number"
              min={10}
              max={100000}
              step={100}
              value={p.vcoGain ?? 1200}
              onChange={e => onPatchParams({ vcoGain: Math.max(1, Number(e.target.value) || 1200) }, 90)}
            />
          </label>
          <label className="cs-field-row">
            <span>Amplitude (Vpk)</span>
            <input
              type="number"
              min={0.1}
              max={50}
              step={0.5}
              value={p.voltage ?? 5}
              onChange={e => onPatchParams({ voltage: Math.max(0.05, Number(e.target.value) || 5) }, 90)}
            />
          </label>
          <label className="cs-field-row">
            <span>Output Z_s (Ω)</span>
            <input
              type="number"
              min={0}
              max={10000}
              step={5}
              value={p.sourceImpedance ?? 0}
              onChange={e => onPatchParams({ sourceImpedance: Math.max(0, Number(e.target.value) || 0) }, 90)}
            />
          </label>
        </>
      )}

      {component.type === "logic_gate" && (
        <>
          <label className="cs-field-row">
            <span>Gate Function</span>
            <select
              value={p.gateType ?? "xor"}
              onChange={e => onPatchParams({ gateType: e.target.value as LogicGateType }, 0)}
            >
              <option value="xor">XOR (Mod-2 Add / BPSK)</option>
              <option value="xnor">XNOR (Coincidence)</option>
              <option value="and">AND</option>
              <option value="nand">NAND</option>
              <option value="or">OR</option>
              <option value="nor">NOR</option>
              <option value="not">NOT (Inverter on A)</option>
            </select>
          </label>
          <label className="cs-field-row">
            <span>Logic High V_OH (V)</span>
            <input
              type="number"
              step={0.5}
              value={p.voltage ?? 5}
              onChange={e => onPatchParams({ voltage: Number(e.target.value) || 5 }, 90)}
            />
          </label>
          <label className="cs-field-row">
            <span>Logic Low V_OL (V)</span>
            <input
              type="number"
              step={0.5}
              value={p.vLow ?? 0}
              onChange={e => onPatchParams({ vLow: Number(e.target.value) || 0 }, 90)}
            />
          </label>
          <label className="cs-field-row">
            <span>Threshold V_th (V)</span>
            <input
              type="number"
              step={0.25}
              value={p.vThreshold ?? 2.5}
              onChange={e => onPatchParams({ vThreshold: Number(e.target.value) || 2.5 }, 90)}
            />
          </label>
          <label className="cs-field-row">
            <span>Output Z_out (Ω)</span>
            <input
              type="number"
              min={1}
              max={1000}
              step={5}
              value={p.seriesRs ?? 10}
              onChange={e => onPatchParams({ seriesRs: Math.max(0.5, Number(e.target.value) || 10) }, 90)}
            />
          </label>
        </>
      )}

      {component.type === "d_flipflop" && (
        <>
          <label className="cs-field-row">
            <span>Logic High V_OH (V)</span>
            <input
              type="number"
              step={0.5}
              value={p.voltage ?? 5}
              onChange={e => onPatchParams({ voltage: Number(e.target.value) || 5 }, 90)}
            />
          </label>
          <label className="cs-field-row">
            <span>Logic Low V_OL (V)</span>
            <input
              type="number"
              step={0.5}
              value={p.vLow ?? 0}
              onChange={e => onPatchParams({ vLow: Number(e.target.value) || 0 }, 90)}
            />
          </label>
          <label className="cs-field-row">
            <span>CLK Threshold (V)</span>
            <input
              type="number"
              step={0.25}
              value={p.vThreshold ?? 2.5}
              onChange={e => onPatchParams({ vThreshold: Number(e.target.value) || 2.5 }, 90)}
            />
          </label>
          <label className="cs-field-row">
            <span>Output Z_out (Ω)</span>
            <input
              type="number"
              min={1}
              max={1000}
              step={5}
              value={p.seriesRs ?? 10}
              onChange={e => onPatchParams({ seriesRs: Math.max(0.5, Number(e.target.value) || 10) }, 90)}
            />
          </label>
        </>
      )}

      {component.type === "dc_current" && (
        <>
          <label className="cs-field-row">
            <span>DC Current (mA)</span>
            <input
              type="number"
              step={1}
              value={Number(((p.current ?? 0.01) * 1000).toFixed(2))}
              onChange={e => onPatchParams({ current: (Number(e.target.value) || 0) * 1e-3 }, 90)}
            />
          </label>
          <label className="cs-field-row">
            <span>Shunt R_p (Ω)</span>
            <input
              type="number"
              min={10}
              max={1e10}
              step={100}
              value={p.leakageR ?? 1e9}
              onChange={e => onPatchParams({ leakageR: Math.max(10, Number(e.target.value) || 10000) }, 90)}
            />
          </label>
        </>
      )}

      {component.type === "noise_source" && (
        <>
          <label className="cs-field-row">
            <span>Distribution</span>
            <select
              value={p.noiseType ?? "white"}
              onChange={e => onPatchParams({ noiseType: e.target.value as NoiseType }, 0)}
            >
              <option value="white">White Gaussian</option>
              <option value="pink">Pink (1/f^α)</option>
              <option value="mixed">White + Pink</option>
            </select>
          </label>
          <label className="cs-field-stack">
            <span>RMS Amplitude: {(p.noiseRms ?? 0.5).toFixed(2)} Vrms</span>
            <input
              type="range"
              data-ai="noise level" data-unit="V"
              min={0.01}
              max={10}
              step={0.05}
              value={p.noiseRms ?? 0.5}
              onChange={e => onPatchParams({ noiseRms: Number(e.target.value) }, 75)}
            />
            <input
              type="number"
              min={0.005}
              max={20}
              step={0.05}
              value={p.noiseRms ?? 0.5}
              onChange={e => onPatchParams({ noiseRms: Math.max(0.001, Number(e.target.value) || 0.5) }, 100)}
            />
          </label>
          <label className="cs-field-row">
            <span>Bandwidth (Hz)</span>
            <input
              type="number"
              min={50}
              max={1000000}
              step={500}
              value={p.noiseBandwidth ?? 20000}
              onChange={e => onPatchParams({ noiseBandwidth: Math.max(20, Number(e.target.value) || 20000) }, 100)}
            />
          </label>
          {(p.noiseType ?? "white") !== "white" && (
            <label className="cs-field-stack">
              <span>1/f Exponent α: {(p.noiseAlpha ?? 1.0).toFixed(2)}</span>
              <input
                type="range"
                data-ai="noise exponent"
                min={0.2}
                max={2.0}
                step={0.1}
                value={p.noiseAlpha ?? 1.0}
                onChange={e => onPatchParams({ noiseAlpha: Number(e.target.value) }, 75)}
              />
            </label>
          )}
          <label className="cs-field-row">
            <span>DC Offset (V)</span>
            <input
              type="number"
              step={0.5}
              value={p.dcOffset ?? 0}
              onChange={e => onPatchParams({ dcOffset: Number(e.target.value) || 0 }, 100)}
            />
          </label>
          <label className="cs-field-row">
            <span>Output Z_s (Ω)</span>
            <input
              type="number"
              min={0}
              max={10000}
              step={5}
              value={p.sourceImpedance ?? 0}
              onChange={e => onPatchParams({ sourceImpedance: Math.max(0, Number(e.target.value) || 0) }, 100)}
            />
          </label>
        </>
      )}

      {component.type === "resistor" && (
        <>
          <label className="cs-field-stack">
            <span>Resistance: {formatEngineering(p.resistance ?? 1000, "Ω", 1)}</span>
            <input
              type="number"
              min={0.1}
              max={10000000}
              step={10}
              data-ai="resistance" data-unit="Ω"
              value={p.resistance ?? 1000}
              onChange={e => onPatchParams({ resistance: Math.max(0.1, Number(e.target.value) || 1) }, 100)}
            />
            <div className="cs-quick-picks">
              {[100, 470, 1000, 3300, 10000].map(val => (
                <button
                  key={val}
                  type="button"
                  className="cs-btn-sm"
                  onClick={() => onPatchParams({ resistance: val }, 0)}
                >
                  {formatEngineering(val, "Ω", 0)}
                </button>
              ))}
            </div>
          </label>
          {mode === "realistic" && (
            <>
              <label className="cs-field-row">
                <span>Lead ESL (nH)</span>
                <input
                  type="number"
                  min={0}
                  max={1000}
                  step={1}
                  value={Number(((p.esl ?? 12e-9) * 1e9).toFixed(2))}
                  onChange={e => onPatchParams({ esl: Math.max(0, (Number(e.target.value) || 0) * 1e-9) }, 100)}
                />
              </label>
              <label className="cs-field-row">
                <span>Stray C_p (pF)</span>
                <input
                  type="number"
                  min={0}
                  max={500}
                  step={0.5}
                  value={Number(((p.capacitance ?? 1e-12) * 1e12).toFixed(2))}
                  onChange={e => onPatchParams({ capacitance: Math.max(0, (Number(e.target.value) || 0) * 1e-12) }, 100)}
                />
              </label>
            </>
          )}
        </>
      )}

      {component.type === "capacitor" && (
        <>
          <label className="cs-field-stack">
            <span>Capacitance: {formatEngineering(p.capacitance ?? 1e-6, "F", 2)}</span>
            <input
              data-ai="capacitance" data-unit="µF"
              type="number"
              min={0.0001}
              max={100000}
              step={0.1}
              aria-label="Capacitance in microfarads"
              value={Number(((p.capacitance ?? 1e-6) * 1e6).toFixed(5))}
              onChange={e =>
                onPatchParams({ capacitance: Math.max(1e-12, (Number(e.target.value) || 1) * 1e-6) }, 100)
              }
            />
            <div className="cs-quick-picks">
              {[10e-9, 100e-9, 1e-6, 10e-6].map(val => (
                <button
                  key={val}
                  type="button"
                  className="cs-btn-sm"
                  onClick={() => onPatchParams({ capacitance: val }, 0)}
                >
                  {formatEngineering(val, "F", 0)}
                </button>
              ))}
            </div>
          </label>
          {mode === "realistic" && (
            <>
              <label className="cs-field-row">
                <span>ESR (Ω)</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step={0.05}
                  value={p.esr ?? 0.08}
                  onChange={e => onPatchParams({ esr: Math.max(0, Number(e.target.value) || 0) }, 100)}
                />
              </label>
              <label className="cs-field-row">
                <span>Leakage R (MΩ)</span>
                <input
                  type="number"
                  min={0.1}
                  max={100000}
                  step={10}
                  value={Number(((p.leakageR ?? 1e8) / 1e6).toFixed(1))}
                  onChange={e => onPatchParams({ leakageR: Math.max(1e3, (Number(e.target.value) || 100) * 1e6) }, 100)}
                />
              </label>
            </>
          )}
        </>
      )}

      {component.type === "inductor" && (
        <>
          <label className="cs-field-stack">
            <span>Inductance: {formatEngineering(p.inductance ?? 0.1, "H", 2)}</span>
            <input
              data-ai="inductance" data-unit="mH"
              type="number"
              min={0.01}
              max={50000}
              step={0.5}
              aria-label="Inductance in millihenries"
              value={Number(((p.inductance ?? 0.1) * 1e3).toFixed(3))}
              onChange={e =>
                onPatchParams({ inductance: Math.max(1e-6, (Number(e.target.value) || 1) * 1e-3) }, 100)
              }
            />
          </label>
          <label className="cs-field-row">
            <span>Winding R_w (Ω)</span>
            <input
              type="number"
              min={0.005}
              max={1000}
              step={0.1}
              value={p.windingR ?? 0.05}
              onChange={e => onPatchParams({ windingR: Math.max(0.005, Number(e.target.value) || 0.05) }, 100)}
            />
          </label>
        </>
      )}

      {component.type === "crystal" && (
        <>
          <label className="cs-field-row">
            <span>Motional L_m (mH)</span>
            <input
              type="number"
              min={0.1}
              max={1000}
              step={1}
              value={Number(((p.motionalL ?? 14e-3) * 1e3).toFixed(2))}
              onChange={e => onPatchParams({ motionalL: Math.max(1e-5, (Number(e.target.value) || 1) * 1e-3) }, 100)}
            />
          </label>
          <label className="cs-field-row">
            <span>Motional C_m (nF)</span>
            <input
              type="number"
              min={0.001}
              max={1000}
              step={1}
              value={Number(((p.motionalC ?? 15e-9) * 1e9).toFixed(3))}
              onChange={e => onPatchParams({ motionalC: Math.max(1e-14, (Number(e.target.value) || 1) * 1e-9) }, 100)}
            />
          </label>
          <label className="cs-field-row">
            <span>Series R_m (Ω)</span>
            <input
              type="number"
              min={0.1}
              max={500}
              step={1}
              value={p.motionalR ?? 18}
              onChange={e => onPatchParams({ motionalR: Math.max(0.1, Number(e.target.value) || 1) }, 100)}
            />
          </label>
        </>
      )}

      {component.type === "switch" && (
        <div className="cs-field-row">
          <span>Switch State</span>
          <button
            type="button"
            className={`cs-btn-sm ${p.closed ?? true ? "active" : ""}`}
            onClick={() => onToggleSwitch(component.id)}
          >
            {p.closed ?? true ? "Closed (On)" : "Open (Off)"}
          </button>
        </div>
      )}

      {component.type === "spdt_switch" && (
        <div className="cs-field-row">
          <span>Active Terminal</span>
          <button
            type="button"
            className="cs-btn-sm active"
            onClick={() => onToggleSwitch(component.id)}
          >
            {p.closed ?? true ? "COM → A" : "COM → B"}
          </button>
        </div>
      )}

      {component.type === "push_button" && (
        <div className="cs-field-row">
          <span>Plunger State</span>
          <button
            type="button"
            className={`cs-btn-sm ${p.closed ? "active" : ""}`}
            onClick={() => onToggleSwitch(component.id)}
          >
            {p.closed ? "Pressed (Closed)" : "Released (Open)"}
          </button>
        </div>
      )}

      {component.type === "relay" && (
        <>
          <div className="cs-field-row">
            <span>Contact State</span>
            <span className="cs-mono">{relayEnergized ? "COM → NO (Energized)" : "COM → NC (Rest)"}</span>
          </div>
          <label className="cs-field-row">
            <span>Coil R_coil (Ω)</span>
            <input
              type="number"
              min={5}
              max={5000}
              step={10}
              value={p.coilR ?? 120}
              onChange={e => onPatchParams({ coilR: Math.max(1, Number(e.target.value) || 120) }, 90)}
            />
          </label>
          <label className="cs-field-row">
            <span>Coil L (mH)</span>
            <input
              type="number"
              min={0.1}
              max={1000}
              step={1}
              value={Number(((p.inductance ?? 0.025) * 1e3).toFixed(1))}
              onChange={e => onPatchParams({ inductance: Math.max(1e-5, (Number(e.target.value) || 25) * 1e-3) }, 90)}
            />
          </label>
          <label className="cs-field-row">
            <span>Pull-in V_pull (V)</span>
            <input
              type="number"
              min={0.5}
              max={48}
              step={0.5}
              value={p.pullInV ?? 6}
              onChange={e => onPatchParams({ pullInV: Math.max(0.5, Number(e.target.value) || 6) }, 90)}
            />
          </label>
          <label className="cs-field-row">
            <span>Hysteresis (V)</span>
            <input
              type="number"
              min={0.1}
              max={10}
              step={0.2}
              value={p.hysteresisV ?? 1.5}
              onChange={e => onPatchParams({ hysteresisV: Math.max(0.05, Number(e.target.value) || 1.5) }, 90)}
            />
          </label>
        </>
      )}

      {component.type === "fuse" && (
        <>
          <div className="cs-field-row">
            <span>Fuse Status</span>
            <button
              type="button"
              className={`cs-btn-sm ${fuseBlownLive || p.fuseBlown ? "danger" : "active"}`}
              onClick={() => onPatchParams({ fuseBlown: !(fuseBlownLive || p.fuseBlown) }, 0)}
            >
              {fuseBlownLive || p.fuseBlown ? "BLOWN — Reset Fuse" : "Intact (Blow Now)"}
            </button>
          </div>
          <label className="cs-field-row">
            <span>Rated I_rated (A)</span>
            <input
              type="number"
              min={0.05}
              max={50}
              step={0.1}
              value={p.ratedCurrent ?? 0.5}
              onChange={e => onPatchParams({ ratedCurrent: Math.max(0.05, Number(e.target.value) || 0.5) }, 90)}
            />
          </label>
          <label className="cs-field-row">
            <span>Melt I²t (A²s)</span>
            <input
              type="number"
              min={0.0001}
              max={100}
              step={0.002}
              value={p.i2tRating ?? 0.008}
              onChange={e => onPatchParams({ i2tRating: Math.max(1e-5, Number(e.target.value) || 0.008) }, 90)}
            />
          </label>
          <label className="cs-field-row">
            <span>Cold R (Ω)</span>
            <input
              type="number"
              min={0.005}
              max={10}
              step={0.02}
              value={p.resistance ?? 0.08}
              onChange={e => onPatchParams({ resistance: Math.max(0.001, Number(e.target.value) || 0.08) }, 90)}
            />
          </label>
        </>
      )}

      {component.type === "potentiometer" && (
        <>
          <label className="cs-field-stack">
            <span>Wiper Position: {Math.round((p.wiper ?? 0.5) * 100)}%</span>
            <input
              type="range"
              data-ai="wiper"
              min={0.02}
              max={0.98}
              step={0.01}
              value={p.wiper ?? 0.5}
              onChange={e => onPatchParams({ wiper: Number(e.target.value) }, 65)}
            />
          </label>
          <label className="cs-field-row">
            <span>Total Track (Ω)</span>
            <input
              type="number"
              min={10}
              max={10000000}
              step={100}
              value={p.resistance ?? 10000}
              onChange={e =>
                onPatchParams({ resistance: Math.max(1, Number(e.target.value) || 1000) }, 100)
              }
            />
          </label>
        </>
      )}

      {component.type === "lamp" && (
        <>
          <label className="cs-field-row">
            <span>Rated Voltage (V)</span>
            <input
              type="number"
              min={1}
              max={240}
              step={1}
              value={p.ratedVoltage ?? 12}
              onChange={e => onPatchParams({ ratedVoltage: Math.max(1, Number(e.target.value) || 12) }, 90)}
            />
          </label>
          <label className="cs-field-row">
            <span>Rated Power (W)</span>
            <input
              type="number"
              min={0.1}
              max={100}
              step={0.5}
              value={p.ratedPower ?? 1.5}
              onChange={e => onPatchParams({ ratedPower: Math.max(0.05, Number(e.target.value) || 1.5) }, 90)}
            />
          </label>
        </>
      )}

      {component.type === "varactor" && (
        <>
          <label className="cs-field-row">
            <span>Zero-Bias C_j0 (pF)</span>
            <input
              type="number"
              min={1}
              max={500000}
              step={50}
              value={Number(((p.cjo ?? 100e-9) * 1e12).toFixed(1))}
              onChange={e => onPatchParams({ cjo: Math.max(1e-13, (Number(e.target.value) || 100) * 1e-12) }, 100)}
            />
          </label>
          <label className="cs-field-row">
            <span>Potential V_j (V)</span>
            <input
              type="number"
              min={0.2}
              max={2.5}
              step={0.05}
              value={p.vj ?? 0.7}
              onChange={e => onPatchParams({ vj: Math.max(0.2, Number(e.target.value) || 0.7) }, 100)}
            />
          </label>
          <label className="cs-field-row">
            <span>Grading M</span>
            <input
              type="number"
              min={0.2}
              max={0.9}
              step={0.05}
              value={p.gradingM ?? 0.5}
              onChange={e => onPatchParams({ gradingM: Math.min(0.9, Math.max(0.2, Number(e.target.value) || 0.5)) }, 100)}
            />
          </label>
          <label className="cs-field-row">
            <span>Series R_s (Ω)</span>
            <input
              type="number"
              min={0.01}
              max={100}
              step={0.5}
              value={p.seriesRs ?? 1.0}
              onChange={e => onPatchParams({ seriesRs: Math.max(0.01, Number(e.target.value) || 0.5) }, 100)}
            />
          </label>
        </>
      )}

      {component.type === "zener" && (
        <>
          <label className="cs-field-row">
            <span>Breakdown B_V (V)</span>
            <input
              type="number"
              min={1.8}
              max={50}
              step={0.3}
              value={p.breakdownV ?? 5.1}
              onChange={e => onPatchParams({ breakdownV: Math.max(1.2, Number(e.target.value) || 5.1) }, 100)}
            />
          </label>
          <label className="cs-field-row">
            <span>Series R_s (Ω)</span>
            <input
              type="number"
              min={0.01}
              max={100}
              step={0.5}
              value={p.seriesRs ?? 1.5}
              onChange={e => onPatchParams({ seriesRs: Math.max(0.01, Number(e.target.value) || 0.5) }, 100)}
            />
          </label>
        </>
      )}

      {(component.type === "diode" || component.type === "schottky") && (
        <>
          <label className="cs-field-row">
            <span>Emission N</span>
            <input
              type="number"
              min={0.1}
              max={3}
              step={0.05}
              value={p.emissionN ?? (component.type === "schottky" ? 1.05 : 1.5)}
              onChange={e => onPatchParams({ emissionN: Math.max(0.05, Number(e.target.value) || 1.5) }, 100)}
            />
          </label>
          <label className="cs-field-row">
            <span>Series R_s (Ω)</span>
            <input
              type="number"
              min={0.001}
              max={50}
              step={0.2}
              value={p.seriesRs ?? (component.type === "schottky" ? 2 : 0.5)}
              onChange={e => onPatchParams({ seriesRs: Math.max(0.001, Number(e.target.value) || 0.5) }, 100)}
            />
          </label>
        </>
      )}

      {component.type === "led" && (
        <label className="cs-field-row">
          <span>LED Color</span>
          <select
            value={p.ledColor ?? "red"}
            onChange={e => onPatchParams({ ledColor: e.target.value as LedColor }, 0)}
          >
            <option value="red">Red (1.8 V)</option>
            <option value="amber">Amber (1.9 V)</option>
            <option value="green">Green (2.1 V)</option>
            <option value="blue">Blue (2.8 V)</option>
            <option value="white">White (2.9 V)</option>
          </select>
        </label>
      )}

      {(component.type === "npn" || component.type === "pnp") && (
        <>
          <label className="cs-field-row">
            <span>Forward Gain β_F</span>
            <input
              type="number"
              min={20}
              max={1000}
              step={10}
              value={p.beta ?? 160}
              onChange={e => onPatchParams({ beta: Math.max(10, Number(e.target.value) || 150) }, 100)}
            />
          </label>
          <label className="cs-field-row">
            <span>Early V_AF (V)</span>
            <input
              type="number"
              min={10}
              max={10000}
              step={10}
              value={p.earlyV ?? 100}
              onChange={e => onPatchParams({ earlyV: Math.max(5, Number(e.target.value) || 100) }, 100)}
            />
          </label>
        </>
      )}

      {(component.type === "nmos" || component.type === "pmos") && (
        <>
          <label className="cs-field-row">
            <span>Threshold |V_to| (V)</span>
            <input
              type="number"
              min={0.2}
              max={5}
              step={0.1}
              value={p.vto ?? 0.8}
              onChange={e => onPatchParams({ vto: Math.max(0.1, Number(e.target.value) || 0.8) }, 100)}
            />
          </label>
          <label className="cs-field-row">
            <span>Transcond. K_p</span>
            <input
              type="number"
              min={0.01}
              max={5}
              step={0.05}
              value={p.kp ?? 0.2}
              onChange={e => onPatchParams({ kp: Math.max(0.001, Number(e.target.value) || 0.2) }, 100)}
            />
          </label>
        </>
      )}

      {component.type === "opamp" && (
        <>
          <label className="cs-field-stack">
            <span>Supply Rails: ±{(p.railVoltage ?? 15).toFixed(0)} V</span>
            <input
              type="range"
              data-ai="rail voltage" data-unit="V"
              min={3}
              max={24}
              step={1}
              value={p.railVoltage ?? 15}
              onChange={e => onPatchParams({ railVoltage: Number(e.target.value) }, 80)}
            />
          </label>
          <label className="cs-field-row">
            <span>Open-Loop Gain</span>
            <input
              type="number"
              min={100}
              max={1000000}
              step={1000}
              value={p.gain ?? 100000}
              onChange={e =>
                onPatchParams({ gain: Math.max(10, Number(e.target.value) || 1000) }, 100)
              }
            />
          </label>
          <label className="cs-field-row">
            <span>Output Z_out (Ω)</span>
            <input
              type="number"
              min={0.1}
              max={1000}
              step={5}
              value={p.seriesRs ?? 10}
              onChange={e => onPatchParams({ seriesRs: Math.max(0.1, Number(e.target.value) || 10) }, 100)}
            />
          </label>
        </>
      )}

      {component.type === "comparator" && (
        <>
          <label className="cs-field-row">
            <span>High Rail V+ (V)</span>
            <input
              type="number"
              step={0.5}
              value={p.railVoltage ?? 5}
              onChange={e => onPatchParams({ railVoltage: Number(e.target.value) || 5 }, 90)}
            />
          </label>
          <label className="cs-field-row">
            <span>Low Rail V− (V)</span>
            <input
              type="number"
              step={0.5}
              value={p.vLow ?? 0}
              onChange={e => onPatchParams({ vLow: Number(e.target.value) || 0 }, 90)}
            />
          </label>
          <label className="cs-field-row">
            <span>Output Z_out (Ω)</span>
            <input
              type="number"
              min={0.1}
              max={1000}
              step={5}
              value={p.seriesRs ?? 20}
              onChange={e => onPatchParams({ seriesRs: Math.max(0.1, Number(e.target.value) || 20) }, 90)}
            />
          </label>
        </>
      )}

      {(component.type === "transformer" || component.type === "ct_transformer") && (
        <>
          <label className="cs-field-stack">
            <span>Turns Ratio (Ns/Np): {(p.turnsRatio ?? 1).toFixed(2)}</span>
            <input
              type="range"
              data-ai="turns ratio"
              min={0.2}
              max={5}
              step={0.1}
              value={p.turnsRatio ?? 1}
              onChange={e => onPatchParams({ turnsRatio: Number(e.target.value) }, 80)}
            />
          </label>
          <label className="cs-field-stack">
            <span>Coupling (k): {(p.coupling ?? 0.999).toFixed(3)}</span>
            <input
              type="range"
              data-ai="coupling"
              min={0.5}
              max={0.9999}
              step={0.005}
              value={p.coupling ?? 0.999}
              onChange={e => onPatchParams({ coupling: Number(e.target.value) }, 80)}
            />
          </label>
          <label className="cs-field-row">
            <span>Winding R (Ω)</span>
            <input
              type="number"
              min={0.01}
              max={100}
              step={0.1}
              value={p.windingR ?? 0.2}
              onChange={e => onPatchParams({ windingR: Math.max(0.01, Number(e.target.value) || 0.2) }, 100)}
            />
          </label>
        </>
      )}

      {branchCurrent !== undefined && (
        <div className="cs-field-row cs-live-stat">
          <span>Branch Current</span>
          <span className="cs-mono">{formatEngineering(branchCurrent, "A", 2)}</span>
        </div>
      )}
    </div>
  );
}
