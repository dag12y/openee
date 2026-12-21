import type { ScopeSnapshot } from './signalEngine';
import { stations, type Reception } from './broadcast';
import {
  DEFAULT_LAYERS, DEFAULT_PARAMS, DEFAULT_WORLD,
  type CommReceiverId, type CommSimParams, type CommWorldSnapshot, type RadioWorld,
} from './state';

// Short guided steps that follow the ECEG-3174 course outline.
// Each step has one control, a few live numbers and one check question.

type Setup = {
  params?: Partial<CommSimParams>;
  world?: Partial<RadioWorld>;
  receiver?: CommReceiverId;
  coverage?: boolean;
};

export type CourseControl =
  | { kind: 'slider'; param: 'mu' | 'localPhaseErrorDeg' | 'vestigeRatio' | 'deltaFHz' | 'kpRadPerV' | 'noiseLevel' | 'rxTuningFreqHz';
      label: string; min: number; max: number; step: number; unit: string }
  | { kind: 'choice'; label: string; options: readonly { label: string; setup: Setup }[] };

export type CourseStep = {
  chapter: string;
  title: string;
  idea: string;
  formula: string;
  tryIt: string;
  setup: Setup;
  control: CourseControl;
  view: 'audio' | 'signal' | 'spectrum';
  readouts: (scope: ScopeSnapshot, r: Reception) => [string, string][];
  question: { ask: string; options: readonly string[]; answer: number; why: string };
};

const db = (v: number) => v.toFixed(1) + ' dB';
const khz = (hz: number) => (hz / 1000).toFixed(2).replace(/\.?0+$/, '') + ' kHz';
const tone = { audioSource: 'tone', fmHz: 1000 } as const;

export const COURSE_STEPS: readonly CourseStep[] = [
  {
    chapter: 'Ch 1 · Foundations',
    title: 'Transmitter, channel, receiver',
    idea: 'The channel weakens the signal by a factor α and adds noise w(t).',
    formula: 'r(t) = α·s(t) + w(t)',
    tryIt: 'Switch between radios, or click one in the town.',
    setup: { params: tone, receiver: 'residential', coverage: true },
    control: { kind: 'choice', label: 'Listen at', options: [
      { label: 'Home', setup: { receiver: 'residential' } },
      { label: 'Park', setup: { receiver: 'portable' } },
      { label: 'Behind the hill', setup: { receiver: 'remote' } },
    ] },
    view: 'audio',
    readouts: (_, r) => [['Distance', r.link.distanceM.toFixed(0) + ' m'], ['Path loss', db(r.link.pathLossDb)],
      ['Hill loss', db(r.link.terrainLossDb)], ['SNR', db(r.link.snrDb)]],
    question: { ask: 'Why is the radio behind the hill so much weaker?',
      options: ['Its carrier frequency is different', 'The hill shadows it and it is farther away', 'The transmitter sends it less power'],
      answer: 1, why: 'Same signal leaves the tower. Distance and terrain make α smaller on that path.' },
  },
  {
    chapter: 'Ch 2 · Amplitude modulation',
    title: 'Modulation index μ',
    idea: 'μ sets how deeply the message shapes the carrier envelope.',
    formula: 's(t) = Ac[1 + μ·m(t)]cos 2πfct,   η = μ² / (2 + μ²)',
    tryIt: 'Raise μ past 1 and watch the envelope and the recovered tone.',
    setup: { params: { ...tone, scheme: 'AM', mu: 0.5, awgnEnabled: false } },
    control: { kind: 'slider', param: 'mu', label: 'Modulation index μ', min: 0.1, max: 1.6, step: 0.05, unit: '' },
    view: 'signal',
    readouts: (_, r) => [['State', r.params.mu > 1 ? 'Overmodulated' : r.params.mu === 1 ? '100%' : 'Undermodulated'],
      ['Sideband power share', (100 * r.params.mu ** 2 / (2 + r.params.mu ** 2)).toFixed(1) + '%'],
      ['Bandwidth', khz(2 * r.params.fmHz)]],
    question: { ask: 'What goes wrong with an envelope detector when μ > 1?',
      options: ['The envelope folds over, so the message is distorted', 'The bandwidth halves', 'The carrier disappears'],
      answer: 0, why: '1 + μm(t) goes negative. The detector only sees its magnitude.' },
  },
  {
    chapter: 'Ch 2 · Amplitude modulation',
    title: 'DSB-SC needs a matched carrier',
    idea: 'With no carrier sent, the receiver makes its own. A phase error φ shrinks the output.',
    formula: 'output ∝ m(t)·cos φ',
    tryIt: 'Move the phase error to 90° while listening.',
    setup: { params: { ...tone, scheme: 'DSB-SC', awgnEnabled: false } },
    control: { kind: 'slider', param: 'localPhaseErrorDeg', label: 'Receiver phase error φ', min: 0, max: 180, step: 5, unit: '°' },
    view: 'audio',
    readouts: (_, r) => [['cos φ', (Math.cos(r.params.localPhaseErrorDeg * Math.PI / 180) + 0).toFixed(2)],
      ['Bandwidth', khz(2 * r.params.fmHz)]],
    question: { ask: 'What is recovered at φ = 90°?',
      options: ['A louder message', 'Nothing, because cos 90° = 0', 'The carrier only'],
      answer: 1, why: 'This is the quadrature null effect.' },
  },
  {
    chapter: 'Ch 2 · Amplitude modulation',
    title: 'Sidebands and bandwidth',
    idea: 'AM sends a carrier and two sidebands. DSB-SC drops the carrier. SSB keeps one sideband.',
    formula: 'B(AM) = B(DSB) = 2W,   B(SSB) = W',
    tryIt: 'Switch schemes and count the spectral lines.',
    setup: { params: { ...tone, scheme: 'AM', mu: 0.8, awgnEnabled: false } },
    control: { kind: 'choice', label: 'Scheme', options: [
      { label: 'AM', setup: { params: { scheme: 'AM' } } },
      { label: 'DSB-SC', setup: { params: { scheme: 'DSB-SC' } } },
      { label: 'SSB', setup: { params: { scheme: 'SSB' } } },
    ] },
    view: 'spectrum',
    readouts: (s, r) => [['Scheme', r.params.scheme], ['Bandwidth', khz(s.bandwidthHz)]],
    question: { ask: 'Which uses the least bandwidth?', options: ['AM', 'DSB-SC', 'SSB'], answer: 2,
      why: 'One sideband already carries the whole message.' },
  },
  {
    chapter: 'Ch 2 · Amplitude modulation (optional)',
    title: 'Vestigial sideband',
    idea: 'VSB keeps one sideband plus a small part of the other. This is a simplified filter.',
    formula: 'W < B(VSB) < 2W',
    tryIt: 'This message has tones at 450, 1100 and 2150 Hz. Raise the ratio and find the line at 9.55 kHz.',
    setup: { params: { scheme: 'VSB', audioSource: 'multi-tone', fmHz: 2000, vestigeRatio: 0.1, awgnEnabled: false } },
    control: { kind: 'slider', param: 'vestigeRatio', label: 'Vestige ratio', min: 0.1, max: 0.5, step: 0.05, unit: '' },
    view: 'spectrum',
    readouts: (_, r) => [['Both sidebands kept up to', (r.params.vestigeRatio * r.params.fmHz).toFixed(0) + ' Hz']],
    question: { ask: 'Why keep part of the second sideband?',
      options: ['A perfectly sharp SSB filter is hard to build', 'It makes the signal louder', 'It removes all noise'],
      answer: 0, why: 'A gradual filter is practical and protects low frequencies. Analog TV used this.' },
  },
  {
    chapter: 'Ch 3 · Angle modulation',
    title: 'FM deviation and Carson’s rule',
    idea: 'FM changes the frequency, not the amplitude. More deviation means more sidebands.',
    formula: 'β = Δf / fm,   B ≈ 2(Δf + fm)',
    tryIt: 'Sweep Δf and watch the spectrum widen.',
    setup: { params: { ...tone, scheme: 'FM', deltaFHz: 300, awgnEnabled: false } },
    control: { kind: 'slider', param: 'deltaFHz', label: 'Frequency deviation Δf', min: 200, max: 5000, step: 100, unit: 'Hz' },
    view: 'spectrum',
    readouts: (s, r) => [['β', s.fmBeta.toFixed(2)], ['Carson bandwidth', khz(s.bandwidthHz)],
      ['Type', s.fmBeta < 0.5 ? 'Narrowband' : s.fmBeta > 1 ? 'Wideband' : 'In between']],
    question: { ask: 'What does FM pay for better noise performance?',
      options: ['More bandwidth', 'A varying amplitude', 'A carrier phase reference'],
      answer: 0, why: 'Wideband FM trades bandwidth for output SNR, when the signal is above threshold.' },
  },
  {
    chapter: 'Ch 3 · Angle modulation',
    title: 'Phase modulation',
    idea: 'PM shifts the carrier phase in proportion to the message.',
    formula: 'θ(t) = kp·m(t),   Δθ = kp·Am',
    tryIt: 'Raise kp and compare the signal and spectrum.',
    setup: { params: { ...tone, scheme: 'PM', AmV: 1, kpRadPerV: 0.4, awgnEnabled: false } },
    control: { kind: 'slider', param: 'kpRadPerV', label: 'Phase sensitivity kp', min: 0.2, max: 3, step: 0.1, unit: 'rad/V' },
    view: 'spectrum',
    readouts: (s) => [['Peak phase shift Δθ', s.pmDeltaTheta.toFixed(2) + ' rad'], ['Bandwidth', khz(s.bandwidthHz)]],
    question: { ask: 'For a single tone, PM looks like FM with…',
      options: ['the message shifted by 90°', 'no sidebands', 'a changing envelope'],
      answer: 0, why: 'Frequency is the rate of change of phase, so the two differ by a derivative of m(t).' },
  },
  {
    chapter: 'Ch 4 · Noise',
    title: 'AWGN and SNR',
    idea: 'Additive white Gaussian noise is added at the receiver. Higher SNR means a cleaner message.',
    formula: 'SNR(dB) = 10·log10(Ps / Pn)',
    tryIt: 'Play the radio and raise the noise.',
    setup: { params: { ...tone, scheme: 'AM', noiseLevel: 0.02, awgnEnabled: true } },
    control: { kind: 'slider', param: 'noiseLevel', label: 'Channel noise', min: 0, max: 0.25, step: 0.005, unit: '' },
    view: 'audio',
    readouts: (_, r) => [['SNR', db(r.link.snrDb)], ['Noise floor', r.link.noiseFloorDbm.toFixed(1) + ' dBm']],
    question: { ask: 'Signal power is 100 times noise power. What is the SNR?',
      options: ['10 dB', '20 dB', '100 dB'], answer: 1, why: '10·log10(100) = 20 dB.' },
  },
  {
    chapter: 'Ch 4 · Noise',
    title: 'Figure of merit',
    idea: 'F compares output SNR with plain baseband transmission at the same received power.',
    formula: 'AM: μ²/(2+μ²)   DSB-SC, SSB: 1   FM: 1.5β²',
    tryIt: 'Switch schemes with the noise held fixed and listen.',
    setup: { params: { ...tone, scheme: 'AM', mu: 1, deltaFHz: 2500, noiseLevel: 0.12, awgnEnabled: true } },
    control: { kind: 'choice', label: 'Scheme', options: [
      { label: 'AM', setup: { params: { scheme: 'AM' } } },
      { label: 'DSB-SC', setup: { params: { scheme: 'DSB-SC' } } },
      { label: 'SSB', setup: { params: { scheme: 'SSB' } } },
      { label: 'FM', setup: { params: { scheme: 'FM' } } },
    ] },
    view: 'audio',
    readouts: (s, r) => {
      const p = r.params;
      const f = p.scheme === 'AM' ? p.mu ** 2 / (2 + p.mu ** 2) : p.scheme === 'FM' ? 1.5 * s.fmBeta ** 2 : 1;
      return [['F (theory)', f.toFixed(2) + ' = ' + db(10 * Math.log10(f))], ['Bandwidth', khz(s.bandwidthHz)]];
    },
    question: { ask: 'For AM at μ = 1, F = 1/3. How many dB is that below DSB-SC?',
      options: ['3 dB', '4.77 dB', '10 dB'], answer: 1, why: '10·log10(1/3) = −4.77 dB. Two thirds of the power is in the carrier.' },
  },
  {
    chapter: 'Ch 4 · Receivers',
    title: 'Tuning the receiver',
    idea: 'A real superheterodyne radio mixes the station down to a fixed IF. Here you move a tuning filter.',
    formula: 'superheterodyne: fIF = |fc − fLO|',
    tryIt: 'Find the station at 10 kHz.',
    setup: { params: { ...tone, scheme: 'AM', rxTuningFreqHz: 12500 } },
    control: { kind: 'slider', param: 'rxTuningFreqHz', label: 'Tuning dial', min: 4500, max: 15000, step: 100, unit: 'Hz' },
    view: 'audio',
    readouts: (_, r) => [['Off by', khz(Math.abs(r.params.rxTuningFreqHz - r.params.fcHz))],
      ['Tuning loss', db(r.link.tuningLossDb)], ['SNR', db(r.link.snrDb)]],
    question: { ask: 'Incoming carrier 1000 kHz, IF 455 kHz. A usual local oscillator frequency is…',
      options: ['455 kHz', '1455 kHz', '2455 kHz'], answer: 1, why: '1455 − 1000 = 455 kHz.' },
  },
  {
    chapter: 'Ch 7 · Networks',
    title: 'Sharing the air (FDM)',
    idea: 'Each station gets its own carrier frequency. The receiver picks one.',
    formula: 'carriers: 6, 9, 10, 12, 14 kHz',
    tryIt: 'Tune to different stations and listen.',
    setup: { params: { scheme: 'AM', audioSource: 'vocal' }, world: { stations: true } },
    control: { kind: 'choice', label: 'Tune to', options: [
      { label: 'University 6k', setup: { params: { rxTuningFreqHz: 6000 } } },
      { label: 'City 9k', setup: { params: { rxTuningFreqHz: 9000 } } },
      { label: 'Studio 10k', setup: { params: { rxTuningFreqHz: 10000 } } },
      { label: 'News 12k', setup: { params: { rxTuningFreqHz: 12000 } } },
    ] },
    view: 'spectrum',
    readouts: (_, r) => [['Dial', khz(r.params.rxTuningFreqHz)],
      ['Station', stations.find((s) => s.hz === r.params.rxTuningFreqHz)?.name ?? 'Studio']],
    question: { ask: 'What keeps the stations from mixing in your speaker?',
      options: ['Different carrier frequencies and a selective receiver', 'They take turns in time', 'Different transmit power'],
      answer: 0, why: 'That is frequency-division multiplexing.' },
  },
];

/** Start a step from clean defaults, so earlier experiments never leak into it. */
export function courseSnapshot(current: CommWorldSnapshot, setup: Setup): CommWorldSnapshot {
  return {
    ...current,
    params: { ...DEFAULT_PARAMS, rxVolume: current.params.rxVolume, ...setup.params },
    world: { ...DEFAULT_WORLD, ...setup.world },
    layers: { ...DEFAULT_LAYERS, coverageMap: !!setup.coverage },
    activeReceiverId: setup.receiver ?? 'residential',
    cameraMode: 'orbit',
    focusTargetId: null,
    selectedEquipmentId: null,
    activeExperimentId: null,
    xrayMode: false,
    journeyActive: false,
  };
}

/** Apply one choice on top of the running step. */
export function applyChoice(current: CommWorldSnapshot, setup: Setup): CommWorldSnapshot {
  return {
    ...current,
    params: { ...current.params, ...setup.params },
    activeReceiverId: setup.receiver ?? current.activeReceiverId,
  };
}
