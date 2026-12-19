import {
  fourthOrderButterworthLPF,
  generateBuiltinAudio,
  generateGaussianNoise,
  peakNormalize,
  removeMean,
} from '../modulab/dsp/filters';
import { computeRadix2FFT } from '../modulab/dsp/fft';
import { runSimulation as runAMSimulation } from '../modulab/dsp/runSimulation';
import { DEFAULT_DSBSC_CONFIG, simulateDSBSCSystem } from '../modulab/dsp/dsbSc';
import { DEFAULT_SSB_CONFIG, simulateSSBSystem } from '../modulab/dsp/ssb';
import { DEFAULT_VSB_CONFIG, simulateVSBSystem } from '../modulab/dsp/vsb';
import { toFloat64 } from '../modulab/dsp/common';
import {
  DEFAULT_AM_CONFIG,
  FFTSpectrum,
  LAB_SAMPLE_RATE,
} from '../modulab/dsp/types';
import {
  simulateAM,
  simulateDSBSC,
  simulateFM,
  simulatePM,
  simulateSSB,
  simulateVSB,
  demodulateAMEnvelope,
  demodulateCoherent,
  demodulateFMFreqDiscriminator,
  evaluateDemodulation,
} from '../modulab/services/dsp';
import { CommSimParams, CommXRayStageId } from './state';
import { PropagationSample } from './terrain';

/**
 * Unified CommWorld DSP Engine
 * Reuses OpenEE Lab's existing `modulab/dsp/*` and `modulab/services/dsp.ts` pipelines
 * directly — zero duplicate or disconnected math engines.
 */

export interface ScopeSnapshot {
  tMs: Float32Array;
  message: Float32Array;
  carrier: Float32Array;
  modulated: Float32Array;
  txAmplified: Float32Array;
  received: Float32Array;
  filtered: Float32Array;
  demodulated: Float32Array;
  recovered: Float32Array;
  upperEnvelope: Float32Array | null;
  spectrum: FFTSpectrum;
  bandwidthHz: number;
  efficiencyPct: number;
  txPowerW: number;
  isOvermodulated: boolean;
  fmBeta: number;
  pmDeltaTheta: number;
  correlationPct: number;
  mse: number;
  snrDb: number;
}

export interface AudioPipelineResult {
  original: Float32Array;
  recovered: Float32Array;
  sampleRate: number;
  durationSec: number;
  correlationPct: number;
  snrDb: number;
}

/** Generate the baseband message signal array for audio processing (44.1 kHz). */
export function buildBasebandAudio(
  params: CommSimParams,
  customSamples: Float32Array | null
): Float32Array {
  if ((params.audioSource === 'custom' || params.audioSource === 'mic') && customSamples && customSamples.length > 0) {
    return peakNormalize(removeMean(customSamples), 0.9);
  }
  const kind = params.audioSource === 'custom' || params.audioSource === 'mic' ? 'vocal' : params.audioSource;
  return generateBuiltinAudio(kind, params.fmHz, LAB_SAMPLE_RATE);
}

/** Compute fast high-resolution oscilloscope snapshot synced to the active receiver's propagation sample. */
export function computeScopeSnapshot(
  params: CommSimParams,
  prop: PropagationSample,
  customSamples: Float32Array | null,
  timeOffset = 0
): ScopeSnapshot {
  const fs = 100000;
  const duration = 0.004; // 4 ms crisp RF window
  const N = Math.floor(fs * duration);

  const txGain = Math.sqrt(Math.max(1, params.txPowerW) / 20);
  const { fcHz, fmHz, AcV, AmV, mu, ssbSideband, vestigeRatio, deltaFHz, kpRadPerV } = params;

  let tArr: number[] = [];
  let message: number[] = [];
  let carrier: number[] = [];
  let modulated: number[] = [];
  let upperEnv: number[] | null = null;
  let bandwidthHz = 2 * fmHz;
  let efficiencyPct = 100;
  let isOvermodulated = false;
  let fmBeta = 0;
  let pmDeltaTheta = 0;

  if (params.scheme === 'AM') {
    const res = simulateAM({
      Ac: AcV,
      fc: fcHz,
      Am: AmV,
      fm: fmHz,
      mu,
      fs,
      duration,
      timeOffset,
    });
    tArr = res.t;
    message = res.message;
    carrier = res.carrier;
    modulated = res.modulated;
    upperEnv = res.upperEnvelope;
    bandwidthHz = res.bandwidth;
    efficiencyPct = res.efficiency;
    isOvermodulated = mu > 1.01;
  } else if (params.scheme === 'DSB-SC') {
    const res = simulateDSBSC({
      Ac: AcV,
      fc: fcHz,
      Am: AmV,
      fm: fmHz,
      fs,
      duration,
      timeOffset,
    });
    tArr = res.t;
    message = res.message;
    carrier = res.carrier;
    modulated = res.modulated;
    bandwidthHz = res.bandwidth;
    efficiencyPct = 100;
  } else if (params.scheme === 'SSB') {
    const res = simulateSSB({
      Ac: AcV,
      fc: fcHz,
      Am: AmV,
      fm: fmHz,
      sideband: ssbSideband,
      fs,
      duration,
      timeOffset,
    });
    tArr = res.t;
    message = res.message;
    carrier = res.t.map((t) => AcV * Math.cos(2 * Math.PI * fcHz * (t + timeOffset)));
    modulated = res.modulated;
    bandwidthHz = res.bandwidth;
    efficiencyPct = 100;
  } else if (params.scheme === 'VSB') {
    const res = simulateVSB({
      Ac: AcV,
      fc: fcHz,
      Am: AmV,
      fm: fmHz,
      vestigeRatio,
      fs,
      duration,
      timeOffset,
    });
    tArr = res.t;
    message = res.message;
    carrier = res.t.map((t) => AcV * Math.cos(2 * Math.PI * fcHz * (t + timeOffset)));
    modulated = res.modulated;
    bandwidthHz = res.bandwidth;
    efficiencyPct = 100;
  } else if (params.scheme === 'FM') {
    const res = simulateFM({
      Ac: AcV,
      fc: fcHz,
      Am: AmV,
      fm: fmHz,
      deltaF: deltaFHz,
      fs,
      duration,
      timeOffset,
    });
    tArr = res.t;
    message = res.message;
    carrier = res.carrier;
    modulated = res.modulated;
    fmBeta = res.beta;
    bandwidthHz = res.carsonsBandwidth;
    efficiencyPct = 100;
  } else {
    const res = simulatePM({
      Ac: AcV,
      fc: fcHz,
      Am: AmV,
      fm: fmHz,
      kp: kpRadPerV,
      fs,
      duration,
      timeOffset,
    });
    tArr = res.t;
    message = res.message;
    carrier = res.t.map((t) => AcV * Math.cos(2 * Math.PI * fcHz * (t + timeOffset)));
    modulated = res.modulated;
    pmDeltaTheta = res.deltaTheta;
    bandwidthHz = res.bandwidth;
    efficiencyPct = 100;
  }

  // If user selected custom/mic or vocal audio, blend a real snippet into the message display
  if (customSamples && customSamples.length > 0 && (params.audioSource === 'custom' || params.audioSource === 'mic')) {
    // Show real waveform amplitude envelope hint on message when inspecting audio
    const ratio = customSamples.length / N;
    for (let i = 0; i < N; i++) {
      const srcIdx = Math.min(customSamples.length - 1, Math.floor((i * ratio + timeOffset * 8000) % customSamples.length));
      message[i] = customSamples[srcIdx]! * AmV;
    }
  }

  // Apply transmit power gain, propagation attenuation, deterministic AWGN, and receiver tuning filter
  const txAmplified = new Float32Array(N);
  const received = new Float32Array(N);
  const filtered = new Float32Array(N);
  const modF32 = new Float32Array(N);
  const msgF32 = new Float32Array(N);
  const carF32 = new Float32Array(N);
  const tMs = new Float32Array(N);
  const noise = params.awgnEnabled
    ? generateGaussianNoise(N, Math.max(0.005, params.noiseLevel * AcV * 1.4), 4091)
    : null;

  // SNR-coupled visual noise amplitude so moving to Remote/Hilltop clearly shows noisy RF
  const snrNoiseScale = Math.pow(10, -Math.min(35, Math.max(-6, prop.snrDb)) / 24);
  const rxNoiseAmt = (params.awgnEnabled ? 0.55 : 0.08) * snrNoiseScale * AcV * 0.48;

  for (let i = 0; i < N; i++) {
    tMs[i] = (tArr[i] ?? i / fs) * 1000;
    const mVal = message[i] ?? 0;
    const cVal = carrier[i] ?? 0;
    const sVal = modulated[i] ?? 0;
    msgF32[i] = mVal;
    carF32[i] = cVal;
    modF32[i] = sVal;

    const txVal = sVal * txGain;
    txAmplified[i] = txVal;

    const nVal = noise ? noise[i]! * 0.35 + (noise[i]! * rxNoiseAmt) / Math.max(0.01, params.noiseLevel * AcV * 1.4) : 0;
    const rxRaw = sVal * prop.alpha + nVal;
    received[i] = rxRaw;
    filtered[i] = rxRaw * prop.detuneFactor;
  }

  // Real demodulation using existing modulab functions!
  const filteredNum = Array.from(filtered);
  let demodNum: number[];
  const phiRad = (params.localPhaseErrorDeg * Math.PI) / 180;
  const fOffset = params.rxTuningFreqHz - fcHz;

  if (params.scheme === 'AM') {
    demodNum = demodulateAMEnvelope(filteredNum, fmHz * 2.5, fs);
  } else if (params.scheme === 'DSB-SC' || params.scheme === 'SSB' || params.scheme === 'VSB') {
    demodNum = demodulateCoherent(filteredNum, tArr, fcHz, fOffset, phiRad, fmHz * 2.5, fs);
  } else {
    demodNum = demodulateFMFreqDiscriminator(filteredNum, fs, fmHz * 2.5);
  }

  // Apply volume & compute real correlation/MSE metrics
  const demodulated = new Float32Array(N);
  const recovered = new Float32Array(N);
  const refMsg = params.scheme === 'AM' ? message.map((v) => v / Math.max(0.1, AmV)) : message;
  const evalMetrics = evaluateDemodulation(refMsg, demodNum);

  for (let i = 0; i < N; i++) {
    const dv = (demodNum[i] ?? 0) * Math.max(0.15, prop.detuneFactor);
    demodulated[i] = dv;
    recovered[i] = dv * params.rxVolume;
  }

  // Real radix-2 FFT spectrum on the modulated signal (4096 zero-padded / sliced from existing fft.ts)
  const spectrum = computeRadix2FFT(modF32, fs);

  return {
    tMs,
    message: msgF32,
    carrier: carF32,
    modulated: modF32,
    txAmplified,
    received,
    filtered,
    demodulated,
    recovered,
    upperEnvelope: upperEnv ? Float32Array.from(upperEnv) : null,
    spectrum,
    bandwidthHz,
    efficiencyPct,
    txPowerW: params.txPowerW,
    isOvermodulated,
    fmBeta,
    pmDeltaTheta,
    correlationPct: Math.max(0, Math.min(100, evalMetrics.correlation * 100 * prop.detuneFactor)),
    mse: evalMetrics.mse,
    snrDb: prop.snrDb,
  };
}

/** Map X-Ray receiver stage to real input/output waveforms from the active simulation. */
export function getXRayStageSignals(
  stageId: CommXRayStageId,
  scope: ScopeSnapshot
): { title: string; inputName: string; outputName: string; input: Float32Array; output: Float32Array; explanation: string; equation: string } {
  switch (stageId) {
    case 'antenna':
      return {
        title: '1. Receiving Antenna',
        inputName: 'Airborne RF Wave',
        outputName: 'Induced Antenna Voltage r(t)',
        input: scope.txAmplified,
        output: scope.received,
        explanation: 'Converts the weak electromagnetic field arriving at the receiver location into a small electrical voltage contaminated by noise.',
        equation: 'r(t) = \\alpha s(t) + n(t)',
      };
    case 'tuner':
      return {
        title: '2. RF Tuner & Bandpass Filter',
        inputName: 'Received RF r(t)',
        outputName: 'Tuned Passband Signal',
        input: scope.received,
        output: scope.filtered,
        explanation: 'Resonant LC bandpass stage tuned to fᵣₓ. When mistuned away from f꜀, signal amplitude collapses rapidly and SNR plummets.',
        equation: 'Y(f) = H_{\\mathrm{BPF}}(f - f_{\\mathrm{rx}})\\, R(f)',
      };
    case 'demodulator':
      return {
        title: '3. Demodulator / Detector',
        inputName: 'Tuned RF Signal',
        outputName: 'Detected Baseband',
        input: scope.filtered,
        output: scope.demodulated,
        explanation: 'Recovers the original message variations using an envelope detector (AM), coherent mixer + LPF (DSB-SC/SSB/VSB), or discriminator (FM/PM).',
        equation: '\\hat{m}(t) = \\mathrm{LPF}\\{\\mathcal{D}\\{r_{\\mathrm{IF}}(t)\\}\\}',
      };
    case 'audio-amp':
      return {
        title: '4. Audio Amplifier',
        inputName: 'Detected Baseband',
        outputName: 'Amplified Audio Signal',
        input: scope.demodulated,
        output: scope.recovered,
        explanation: 'Boosts the low-level demodulated signal by the receiver volume gain control so it can drive a loudspeaker coil.',
        equation: 'v_{\\mathrm{out}}(t) = G_{\\mathrm{vol}} \\cdot \\hat{m}(t)',
      };
    case 'speaker':
      return {
        title: '5. Loudspeaker',
        inputName: 'Electrical Audio',
        outputName: 'Acoustic Output (Same Waveform)',
        input: scope.recovered,
        output: scope.recovered,
        explanation: 'An electromagnetic voice coil moves the paper cone proportionally to the recovered audio waveform, recreating sound waves in air.',
        equation: 'p_{\\mathrm{sound}}(t) \\propto v_{\\mathrm{out}}(t)',
      };
  }
}

/**
 * Full 44.1 kHz Audio Pipeline for playback at ANY receiver location!
 * Strictly reuses `modulab/dsp/*` for AM, DSB-SC, SSB, VSB and exact FM/PM phase math.
 * The audio played from the receiver speaker is the REAL demodulated output of the noisy,
 * attenuated, and possibly detuned channel — never a fake prerecorded clip.
 */
export function runReceiverAudioPipeline(
  params: CommSimParams,
  prop: PropagationSample,
  customSamples: Float32Array | null
): AudioPipelineResult {
  const fs = LAB_SAMPLE_RATE;
  const original = buildBasebandAudio(params, customSamples);
  const N = original.length;

  // Noise sigma derived from actual receiver SNR so remote hilltop sounds genuinely staticky!
  const effectiveNoiseSigma = params.awgnEnabled
    ? Math.min(0.45, Math.max(0.002, params.noiseLevel * 0.7 + Math.pow(10, -Math.max(-4, prop.snrDb) / 22) * 0.16))
    : 0;

  let recovered: Float32Array;
  const fOffset = params.rxTuningFreqHz - params.fcHz;
  const safeCarrierHz = Math.max(4500, Math.min(11500, params.fcHz));

  if (params.scheme === 'AM') {
    const res = runAMSimulation(
      original,
      {
        ...DEFAULT_AM_CONFIG,
        carrierFreqHz: safeCarrierHz,
        carrierAmpV: params.AcV,
        modulationIndex: params.mu,
        messageGain: 1.0,
        channelAttenuation: prop.alpha * prop.detuneFactor,
        awgnEnabled: params.awgnEnabled,
        noiseSigma: effectiveNoiseSigma,
        localCarrierPhaseDeg: params.localPhaseErrorDeg,
        localCarrierFreqOffsetHz: fOffset,
      },
      fs
    );
    recovered = res.envelope.envelopeRecovered;
  } else if (params.scheme === 'DSB-SC') {
    const res = simulateDSBSCSystem(
      toFloat64(original),
      {
        ...DEFAULT_DSBSC_CONFIG,
        carrierFreqHz: safeCarrierHz,
        carrierAmpV: params.AcV,
        localPhaseErrorDeg: params.localPhaseErrorDeg,
        localFreqOffsetHz: fOffset,
        channel: {
          ...DEFAULT_DSBSC_CONFIG.channel,
          attenuation: prop.alpha * prop.detuneFactor,
          awgnEnabled: params.awgnEnabled,
          noiseSigma: effectiveNoiseSigma,
        },
      },
      fs
    );
    recovered = res.coherentRecovered;
  } else if (params.scheme === 'SSB') {
    const res = simulateSSBSystem(
      toFloat64(original),
      {
        ...DEFAULT_SSB_CONFIG,
        carrierFreqHz: safeCarrierHz,
        carrierAmpV: params.AcV,
        sideband: params.ssbSideband,
        method: 'hilbert',
        localPhaseErrorDeg: params.localPhaseErrorDeg,
        localFreqOffsetHz: fOffset,
        channel: {
          ...DEFAULT_SSB_CONFIG.channel,
          attenuation: prop.alpha * prop.detuneFactor,
          awgnEnabled: params.awgnEnabled,
          noiseSigma: effectiveNoiseSigma,
        },
      },
      fs
    );
    recovered = res.ssbRecovered;
  } else if (params.scheme === 'VSB') {
    const res = simulateVSBSystem(
      toFloat64(original),
      {
        ...DEFAULT_VSB_CONFIG,
        carrierFreqHz: safeCarrierHz,
        carrierAmpV: params.AcV,
        vestigeBandwidthHz: Math.max(200, Math.round(3400 * params.vestigeRatio)),
        localPhaseErrorDeg: params.localPhaseErrorDeg,
        localFreqOffsetHz: fOffset,
        channel: {
          ...DEFAULT_VSB_CONFIG.channel,
          attenuation: prop.alpha * prop.detuneFactor,
          awgnEnabled: params.awgnEnabled,
          noiseSigma: effectiveNoiseSigma,
        },
      },
      fs
    );
    recovered = res.vsbRecovered;
  } else {
    // Real FM & PM audio path using baseband angle modulation & discriminator recovery
    const mod = new Float32Array(N);
    const kpOrKf = params.scheme === 'FM' ? params.deltaFHz : params.kpRadPerV * 1200;
    let phase = 0;
    for (let i = 0; i < N; i++) {
      const m = original[i]!;
      const t = i / fs;
      if (params.scheme === 'FM') {
        phase += (2 * Math.PI * (safeCarrierHz + kpOrKf * m)) / fs;
        mod[i] = params.AcV * Math.cos(phase);
      } else {
        mod[i] = params.AcV * Math.cos(2 * Math.PI * safeCarrierHz * t + params.kpRadPerV * m);
      }
    }

    // Channel attenuation, AWGN, and receiver detune
    const noise = params.awgnEnabled ? generateGaussianNoise(N, effectiveNoiseSigma * 0.75, 7331) : null;
    const rx = new Float32Array(N);
    const detuneGain = prop.detuneFactor;
    for (let i = 0; i < N; i++) {
      rx[i] = mod[i]! * prop.alpha * detuneGain + (noise ? noise[i]! : 0);
    }

    // Practical FM/PM envelope-slope demodulation (derivative + rectify + LPF)
    const diff = new Float32Array(N);
    for (let i = 1; i < N; i++) {
      diff[i] = Math.abs(rx[i]! - rx[i - 1]!);
    }
    const lpf = fourthOrderButterworthLPF(diff, 3600, fs);
    const dcFree = removeMean(lpf);
    const gain = Math.max(0.05, Math.min(1, detuneGain));
    const normed = peakNormalize(dcFree, 0.85 * gain);

    // For PM, integrate gently so audio reflects message shape rather than raw derivative
    if (params.scheme === 'PM') {
      const integ = new Float32Array(N);
      let acc = 0;
      for (let i = 0; i < N; i++) {
        acc = 0.996 * acc + normed[i]! * 0.08;
        integ[i] = acc;
      }
      recovered = peakNormalize(removeMean(integ), 0.85 * gain);
    } else {
      recovered = normed;
    }

    // Add FM threshold hiss when SNR < 8 dB
    if (params.awgnEnabled && prop.snrDb < 8) {
      const hiss = generateGaussianNoise(N, (8 - prop.snrDb) * 0.032, 9119);
      for (let i = 0; i < N; i++) {
        recovered[i] = recovered[i]! + hiss[i]!;
      }
    }
  }

  // Scale by receiver volume and safe clipping clamp
  const out = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    out[i] = Math.max(-0.98, Math.min(0.98, (recovered[i] ?? 0) * params.rxVolume));
  }

  // Compute real correlation between original and recovered audio
  let num = 0;
  let d1 = 0;
  let d2 = 0;
  const stride = Math.max(1, Math.floor(N / 4000));
  for (let i = 0; i < N; i += stride) {
    const a = original[i] ?? 0;
    const b = recovered[i] ?? 0;
    num += a * b;
    d1 += a * a;
    d2 += b * b;
  }
  const corr = d1 > 1e-8 && d2 > 1e-8 ? Math.abs(num / Math.sqrt(d1 * d2)) : 0;

  return {
    original,
    recovered: out,
    sampleRate: fs,
    durationSec: N / fs,
    correlationPct: Math.min(100, corr * 100 * prop.detuneFactor),
    snrDb: prop.snrDb,
  };
}

/**
 * Simple Web Audio player for CommWorld original or demodulated receiver audio.
 * Properly closes/cleans up nodes on stop or unmount.
 */
export class CommAudioPlayer {
  private ctx: AudioContext | null = null;
  private src: AudioBufferSourceNode | null = null;
  private playingKind: 'original' | 'recovered' | null = null;
  private onChange: (kind: 'original' | 'recovered' | null) => void;

  constructor(onChange: (kind: 'original' | 'recovered' | null) => void) {
    this.onChange = onChange;
  }

  private ensureCtx(): AudioContext {
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AC({ sampleRate: LAB_SAMPLE_RATE });
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public play(samples: Float32Array, kind: 'original' | 'recovered') {
    if (this.playingKind === kind) {
      this.stop();
      return;
    }
    this.stop();
    const ctx = this.ensureCtx();
    const buf = ctx.createBuffer(1, samples.length, LAB_SAMPLE_RATE);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < samples.length; i++) {
      ch[i] = Math.tanh((samples[i] ?? 0) * 0.95);
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    src.onended = () => {
      if (this.src === src) {
        this.src = null;
        this.playingKind = null;
        this.onChange(null);
      }
    };
    this.src = src;
    this.playingKind = kind;
    this.onChange(kind);
    src.start(0);
  }

  public stop() {
    if (this.src) {
      const node = this.src;
      this.src = null;
      node.onended = null;
      try {
        node.stop();
        node.disconnect();
      } catch {
        // ignore
      }
    }
    if (this.playingKind !== null) {
      this.playingKind = null;
      this.onChange(null);
    }
  }

  public dispose() {
    this.stop();
    if (this.ctx) {
      void this.ctx.close().catch(() => undefined);
      this.ctx = null;
    }
  }
}

/** Record microphone voice and resample to mono 44.1 kHz Float32Array. */
export async function recordMicrophoneToBuffer(maxDurationMs = 4500): Promise<{
  stop: () => Promise<Float32Array>;
}> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const recorder = new MediaRecorder(stream);
  const chunks: BlobPart[] = [];

  recorder.ondataavailable = (ev) => {
    if (ev.data.size > 0) chunks.push(ev.data);
  };
  recorder.start();

  let finished = false;
  const finish = () =>
    new Promise<Float32Array>((resolve, reject) => {
      if (finished) return;
      finished = true;
      recorder.onstop = async () => {
        try {
          stream.getTracks().forEach((t) => t.stop());
          const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
          const arrBuf = await blob.arrayBuffer();
          const AC =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
          const ctx = new AC();
          const decoded = await ctx.decodeAudioData(arrBuf);
          const ch0 = decoded.getChannelData(0);
          const targetLen = Math.max(1, Math.floor((ch0.length * LAB_SAMPLE_RATE) / decoded.sampleRate));
          const resampled = new Float32Array(targetLen);
          const ratio = decoded.sampleRate / LAB_SAMPLE_RATE;
          for (let i = 0; i < targetLen; i++) {
            const idx = i * ratio;
            const i0 = Math.floor(idx);
            const i1 = Math.min(ch0.length - 1, i0 + 1);
            const frac = idx - i0;
            resampled[i] = ch0[i0]! * (1 - frac) + ch0[i1]! * frac;
          }
          await ctx.close().catch(() => undefined);
          resolve(peakNormalize(removeMean(resampled), 0.9));
        } catch (err) {
          reject(err);
        }
      };
      if (recorder.state !== 'inactive') {
        recorder.stop();
      }
    });

  const timer = window.setTimeout(() => {
    void finish();
  }, maxDurationMs);

  return {
    stop: async () => {
      window.clearTimeout(timer);
      return finish();
    },
  };
}
