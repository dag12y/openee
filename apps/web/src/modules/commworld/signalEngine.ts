import { generateBuiltinAudio, peakNormalize, removeMean } from '../modulab/dsp/filters';
import { computeRadix2FFT } from '../modulab/dsp/fft';
import { LAB_SAMPLE_RATE } from '../modulab/dsp/types';
import { evaluateDemodulation } from '../modulab/services/dsp';
import type { CommSimParams, CommXRayStageId } from './state';
import { delay, RadioStream, newFrame, frameSize, type RadioFrame } from './radio';
import type { PropagationSample } from './terrain';
import type { Reception } from './broadcast';

/** Generate the baseband message signal array for audio processing (44.1 kHz). */
export function buildBasebandAudio(params: CommSimParams, customSamples: Float32Array | null): Float32Array {
  if (
    (params.audioSource === 'custom' || params.audioSource === 'mic') &&
    customSamples &&
    customSamples.length > 0
  ) {
    return peakNormalize(removeMean(customSamples), 0.9);
  }
  const kind = params.audioSource === 'custom' || params.audioSource === 'mic' ? 'vocal' : params.audioSource;
  return generateBuiltinAudio(kind, params.fmHz, LAB_SAMPLE_RATE);
}

export function previewFrame(settings: Reception, source: Float32Array, voices: Uint8Array[]) {
  const radio = new RadioStream(settings, source, voices);
  radio.cursor = Math.floor(LAB_SAMPLE_RATE / 4);
  radio.render(new Float32Array(1536));
  const frame = newFrame();
  radio.render(new Float32Array(frameSize), frame);
  return frame;
}

// Standalone single-station entry points used by existing callers and reference tests.
export function computeScopeSnapshot(
  p: CommSimParams,
  link: PropagationSample,
  custom: Float32Array | null,
  timeOffset = 0,
) {
  const rate = 100000;
  const source = buildBasebandAudio(p, custom);
  const resampled = Float32Array.from({ length: frameSize }, (_, n) => {
    const position = (n / rate + timeOffset) * LAB_SAMPLE_RATE;
    const i = Math.floor(position);
    const index = ((i % source.length) + source.length) % source.length;
    return source[index]! * (1 - (position - i)) + source[(index + 1) % source.length]! * (position - i);
  });
  const radio = new RadioStream(
    { params: p, link, rivals: [], reflections: false, dopplerHz: 0, sinr: link.snrDb },
    resampled,
    [],
    rate,
  );
  const frame = newFrame();
  radio.render(new Float32Array(frameSize), frame);
  return {
    ...describeFrame(frame, p, rate),
    snrDb: link.snrDb,
    txPowerW: p.txPowerW,
    tMs: Float32Array.from({ length: frameSize }, (_, i) => (i * 1000) / rate),
  };
}

export function runReceiverAudioPipeline(
  params: CommSimParams,
  link: PropagationSample,
  custom: Float32Array | null,
) {
  const original = buildBasebandAudio(params, custom);
  const recovered = new Float32Array(original.length);
  new RadioStream(
    { params, link, rivals: [], reflections: false, dopplerHz: 0, sinr: link.snrDb },
    original,
  ).render(recovered);
  const metrics = evaluateDemodulation(Array.from(original), Array.from(recovered.subarray(delay)));
  return {
    original,
    recovered,
    sampleRate: LAB_SAMPLE_RATE,
    durationSec: original.length / LAB_SAMPLE_RATE,
    correlationPct: metrics.correlation * 100,
    snrDb: link.snrDb,
  };
}
export type AudioPipelineResult = ReturnType<typeof runReceiverAudioPipeline>;

export function describeFrame(frame: RadioFrame, p: CommSimParams, rate = LAB_SAMPLE_RATE) {
  const { scheme, mu, fmHz, deltaFHz, AmV, kpRadPerV } = p;
  const { correlation, mse } = evaluateDemodulation(Array.from(frame.message), Array.from(frame.recovered));
  const pmDeltaTheta = kpRadPerV * AmV;
  const bandwidthHz =
    scheme === 'SSB'
      ? fmHz
      : scheme === 'VSB'
        ? fmHz * (1 + p.vestigeRatio)
        : scheme === 'FM'
          ? 2 * (fmHz + deltaFHz)
          : scheme === 'PM'
            ? 2 * fmHz * (1 + pmDeltaTheta)
            : 2 * fmHz;
  return {
    ...frame,
    bandwidthHz,
    pmDeltaTheta,
    fmBeta: deltaFHz / fmHz,
    efficiencyPct: scheme === 'AM' ? (100 * mu ** 2) / (2 + mu ** 2) : 100,
    isOvermodulated: scheme === 'AM' && mu > 1,
    upperEnvelope: scheme === 'AM' ? frame.envelope : null,
    correlationPct: correlation * 100,
    mse,
    spectrum: computeRadix2FFT(frame.modulated, rate, frameSize),
  };
}
export type ScopeSnapshot = ReturnType<typeof describeFrame>;

/** Map X-Ray receiver stage to real input/output waveforms from the active simulation. */
export function getXRayStageSignals(
  stageId: CommXRayStageId,
  scope: ScopeSnapshot,
): {
  title: string;
  inputName: string;
  outputName: string;
  input: Float32Array;
  output: Float32Array;
  explanation: string;
  equation: string;
} {
  switch (stageId) {
    case 'antenna':
      return {
        title: '1. Receiving Antenna',
        inputName: 'Airborne RF Wave',
        outputName: 'Induced Antenna Voltage r(t)',
        input: scope.txAmplified,
        output: scope.received,
        explanation:
          'Converts the weak electromagnetic field arriving at the receiver location into a small electrical voltage contaminated by noise.',
        equation: 'r(t) = \\alpha s(t) + n(t)',
      };
    case 'tuner':
      return {
        title: '2. RF Tuner & Bandpass Filter',
        inputName: 'Received RF r(t)',
        outputName: 'Tuned Passband Signal',
        input: scope.received,
        output: scope.filtered,
        explanation:
          'The tuner approximates a bandpass filter with one gain per carrier. Moving the dial away from a carrier reduces its amplitude.',
        equation: 'Y(f) = H_{\\mathrm{BPF}}(f - f_{\\mathrm{rx}})\\, R(f)',
      };
    case 'demodulator':
      return {
        title: '3. Demodulator / Detector',
        inputName: 'Tuned RF Signal',
        outputName: 'Detected Baseband',
        input: scope.filtered,
        output: scope.demodulated,
        explanation:
          'Recovers the original message variations using an envelope detector (AM), coherent mixer + LPF (DSB-SC/SSB/VSB), frequency discriminator (FM) or unwrapped phase (PM).',
        equation: '\\hat{m}(t) = \\mathrm{LPF}\\{\\mathcal{D}\\{r_{\\mathrm{IF}}(t)\\}\\}',
      };
    case 'audio-amp':
      return {
        title: '4. Audio Amplifier',
        inputName: 'Detected Baseband',
        outputName: 'Amplified Audio Signal',
        input: scope.demodulated,
        output: scope.recovered,
        explanation:
          'Boosts the low-level demodulated signal by the receiver volume gain control so it can drive a loudspeaker coil.',
        equation: 'v_{out}(t) = G_{vol} \\tanh(1.6 \\hat{m}(t))',
      };
    case 'speaker':
      return {
        title: '5. Loudspeaker',
        inputName: 'Electrical Audio',
        outputName: 'Acoustic Output (Same Waveform)',
        input: scope.recovered,
        output: scope.recovered,
        explanation:
          'An electromagnetic voice coil moves the paper cone proportionally to the recovered audio waveform, recreating sound waves in air.',
        equation: 'p_{\\mathrm{sound}}(t) \\propto v_{\\mathrm{out}}(t)',
      };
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

  let result: Promise<Float32Array> | undefined;
  const finish = () =>
    (result ??= new Promise<Float32Array>((resolve, reject) => {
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
    }));

  const timer = window.setTimeout(() => {
    void finish().catch(() => undefined);
  }, maxDurationMs);

  return {
    stop: async () => {
      window.clearTimeout(timer);
      return finish();
    },
  };
}
