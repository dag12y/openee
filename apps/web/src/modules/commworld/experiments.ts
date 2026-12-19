import { RECEIVERS, CommWorldSnapshot, CommCameraMode, CommLayers, CommReceiverId, CommSimParams } from './state';

export interface CommExperiment {
  id: string;
  title: string;
  objective: string;
  observationPrompt: string;
  presetParams: Partial<CommSimParams>;
  presetLayers?: Partial<CommLayers>;
  presetReceiver?: CommReceiverId;
  presetCamera?: CommCameraMode;
}

export const COMM_EXPERIMENTS: readonly CommExperiment[] = [
  {
    id: 'am-mod-index',
    title: '01. AM Modulation Index',
    objective: 'Observe how varying μ from 0.25 to 1.0 reshapes the AM envelope depth and boosts sideband power efficiency up to 33.3%.',
    observationPrompt: 'Raise μ toward 1.0 and watch the envelope trough approach zero while power efficiency climbs.',
    presetParams: {
      scheme: 'AM',
      audioSource: 'tone',
      mu: 0.55,
      fcHz: 10000,
      fmHz: 1000,
      noiseLevel: 0.02,
      awgnEnabled: true,
      rxTuningFreqHz: 10000,
    },
    presetReceiver: 'residential',
    presetCamera: 'aerial',
    presetLayers: { wavefronts: true, coverageMap: false },
  },
  {
    id: 'am-overmodulation',
    title: '02. AM Overmodulation',
    objective: 'Push μ above 1.0 to trigger envelope inversion and see why a diode envelope detector severely distorts the recovered message.',
    observationPrompt: 'Notice the phase reversals at zero crossings in the modulated waveform and the clipped peaks in demodulated output.',
    presetParams: {
      scheme: 'AM',
      audioSource: 'tone',
      mu: 1.45,
      fcHz: 10000,
      fmHz: 1000,
      awgnEnabled: false,
      rxTuningFreqHz: 10000,
    },
    presetReceiver: 'residential',
    presetCamera: 'focus',
    presetLayers: { wavefronts: true },
  },
  {
    id: 'fm-deviation',
    title: '03. FM Frequency Deviation',
    objective: 'Compare narrowband vs wideband FM by increasing Δf and checking Carson’s rule bandwidth BW ≈ 2(Δf + fₘ).',
    observationPrompt: 'Notice the envelope remains strictly constant while zero-crossing density compresses and expands with m(t).',
    presetParams: {
      scheme: 'FM',
      audioSource: 'tone',
      deltaFHz: 3800,
      fcHz: 10000,
      fmHz: 1000,
      noiseLevel: 0.03,
      awgnEnabled: true,
      rxTuningFreqHz: 10000,
    },
    presetReceiver: 'residential',
    presetCamera: 'aerial',
    presetLayers: { wavefronts: true, coverageMap: true },
  },
  {
    id: 'pm-response',
    title: '04. PM Phase Response',
    objective: 'Investigate how Phase Modulation shifts carrier phase proportionally to m(t) with sensitivity kₚ.',
    observationPrompt: 'Adjust kₚ and compare the instantaneous phase excursions against FM where frequency shifts directly with m(t).',
    presetParams: {
      scheme: 'PM',
      audioSource: 'tone',
      kpRadPerV: 2.0,
      fcHz: 10000,
      fmHz: 1000,
      noiseLevel: 0.025,
      awgnEnabled: true,
      rxTuningFreqHz: 10000,
    },
    presetReceiver: 'portable',
    presetCamera: 'orbit',
    presetLayers: { wavefronts: true },
  },
  {
    id: 'distance-attenuation',
    title: '05. Distance & Terrain Shadowing',
    objective: 'Compare the Residential rooftop radio against the Remote receiver hidden behind the East Ridge using the coverage heatmap.',
    observationPrompt: 'Switch between Home, Park, Car, and Remote. Observe dBm drop and diffraction loss from the hill.',
    presetParams: {
      scheme: 'AM',
      audioSource: 'vocal',
      txPowerW: 30,
      mu: 0.8,
      noiseLevel: 0.04,
      awgnEnabled: true,
      rxTuningFreqHz: 10000,
    },
    presetReceiver: 'remote',
    presetCamera: 'aerial',
    presetLayers: { coverageMap: true, obstructionRays: true, wavefronts: true },
  },
  {
    id: 'noise-audio',
    title: '06. Noise Effect on Audio',
    objective: 'Raise AWGN channel noise and listen to the actual demodulated audio degrade at the receiver speaker.',
    observationPrompt: 'Play Original vs. Recovered Audio while moving Noise Level between 0.01 and 0.22.',
    presetParams: {
      scheme: 'AM',
      audioSource: 'vocal',
      txPowerW: 22,
      mu: 0.75,
      noiseLevel: 0.14,
      awgnEnabled: true,
      rxTuningFreqHz: 10000,
    },
    presetReceiver: 'portable',
    presetCamera: 'focus',
    presetLayers: { noiseShimmer: true, coverageMap: true },
  },
  {
    id: 'rx-detuning',
    title: '07. Receiver Detuning',
    objective: 'Tune the receiver off the carrier frequency f꜀ and watch the RF bandpass filter attenuate the desired signal.',
    observationPrompt: 'Drag Receiver Tuning away from 10.0 kHz toward 12.2 kHz and inspect X-Ray Stage 2 (RF Tuner).',
    presetParams: {
      scheme: 'AM',
      audioSource: 'vocal',
      fcHz: 10000,
      rxTuningFreqHz: 12400,
      txPowerW: 40,
      noiseLevel: 0.03,
      awgnEnabled: true,
    },
    presetReceiver: 'residential',
    presetCamera: 'focus',
    presetLayers: { wavefronts: true },
  },
  {
    id: 'compare-schemes',
    title: '08. Analog Schemes Under Same Channel',
    objective: 'Hold TX power, noise, and receiver location fixed while switching across AM, DSB-SC, SSB-SC, VSB, FM, and PM.',
    observationPrompt: 'Compare occupied bandwidth (BW), power efficiency, and recovered correlation across all six analog schemes.',
    presetParams: {
      scheme: 'SSB',
      ssbSideband: 'USB',
      audioSource: 'vocal',
      fcHz: 10000,
      rxTuningFreqHz: 10000,
      txPowerW: 35,
      noiseLevel: 0.06,
      awgnEnabled: true,
    },
    presetReceiver: 'car',
    presetCamera: 'follow-car',
    presetLayers: { coverageMap: true, wavefronts: true, multipath: true },
  },
] as const;

export function experimentSnapshot(state: CommWorldSnapshot, exp: CommExperiment): CommWorldSnapshot {
  const rx = RECEIVERS.find((r) => r.id === exp.presetReceiver);
  return {
    ...state,
    params: { ...state.params, ...exp.presetParams },
    layers: { ...state.layers, ...exp.presetLayers },
    xrayMode: false,
    journeyActive: false,
    activeExperimentId: exp.id,
    activeReceiverId: exp.presetReceiver ?? state.activeReceiverId,
    cameraMode: exp.presetCamera ?? state.cameraMode,
    focusTargetId: rx?.equipmentId ?? state.focusTargetId,
  };
}
