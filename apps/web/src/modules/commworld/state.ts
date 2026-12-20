export type CommModScheme = 'AM' | 'DSB-SC' | 'SSB' | 'VSB' | 'FM' | 'PM';

export type CommAudioSource = 'vocal' | 'tone' | 'multi-tone' | 'chirp' | 'custom' | 'mic';

export type CommReceiverId = 'residential' | 'car' | 'portable' | 'remote';

export type CommCameraMode =
  | 'aerial'
  | 'orbit'
  | 'walk'
  | 'tour'
  | 'focus'
  | 'follow-car';

export type CommGraphicsQuality = 'low' | 'medium' | 'high';

export type CommEquipmentId =
  | 'presenter-mic'
  | 'mixing-console'
  | 'msg-generator'
  | 'carrier-generator'
  | 'modulator'
  | 'amplifier'
  | 'transmitter'
  | 'antenna-tower'
  | 'rx-residential'
  | 'rx-car'
  | 'rx-portable'
  | 'rx-remote';

export type CommXRayStageId =
  | 'antenna'
  | 'tuner'
  | 'demodulator'
  | 'audio-amp'
  | 'speaker';

export interface CommSimParams {
  scheme: CommModScheme;
  audioSource: CommAudioSource;
  customAudioName: string | null;

  // Message & Carrier
  fmHz: number;
  AmV: number;
  fcHz: number;
  AcV: number;

  // Scheme-specific parameters
  mu: number; // AM modulation index (0.1 .. 1.6)
  ssbSideband: 'USB' | 'LSB';
  vestigeRatio: number; // VSB vestige ratio (0.1 .. 0.5)
  deltaFHz: number; // FM peak frequency deviation (200 .. 5000 Hz)
  kpRadPerV: number; // PM phase sensitivity (0.2 .. 3.0 rad/V)

  // Transmitter & Channel
  txPowerW: number; // 1 .. 100 W
  noiseLevel: number; // Noise floor control (0 .. 0.25)
  awgnEnabled: boolean;
  rxTuningFreqHz: number; // Receiver tuned frequency (4000 .. 16000 Hz)
  rxVolume: number; // 0 .. 1
  localPhaseErrorDeg: number; // 0 .. 180 deg for coherent demodulators
}

export interface CommLayers {
  wavefronts: boolean;
  coverageMap: boolean;
  signalStrength: boolean;
  attenuation: boolean;
  noiseShimmer: boolean;
  obstructionRays: boolean;
  multipath: boolean;
  labels: boolean;
  stationCutaway: boolean;
}

// Coordinates use scene units. The displayed map scale is 10 metres per unit.
export const DEFAULT_WORLD = {
  towerX: -16, towerZ: -26, height: 30.5, portableX: 4, portableZ: 4,
  speed: 1, directional: false, bearing: 0, barrier: false, barrierX: 0, barrierZ: -18,
  stations: false, stationPower: 25, selectivity: 1, reflections: false,
};
export type RadioWorld = typeof DEFAULT_WORLD;
export interface CommWorldSnapshot {
  world: RadioWorld;
  params: CommSimParams;
  layers: CommLayers;
  activeReceiverId: CommReceiverId;
  cameraMode: CommCameraMode;
  focusTargetId: CommEquipmentId | null;
  selectedEquipmentId: CommEquipmentId | null;
  xrayMode: boolean;
  xrayStageId: CommXRayStageId;
  journeyActive: boolean;
  journeyPaused: boolean;
  journeyStageIndex: number;
  graphicsQuality: CommGraphicsQuality;
  activeExperimentId: string | null;
  isSimulating: boolean;
  customAudioSamples: Float32Array | null;
  audioVersion: number;
}

export interface ReceiverMeta {
  id: CommReceiverId;
  equipmentId: CommEquipmentId;
  name: string;
  shortName: string;
  environment: string;
  description: string;
  baseX: number;
  baseZ: number;
  antennaHeightM: number;
  isMobile: boolean;
}

export const STATION_POS = { x: -24, z: -18 } as const;
export const TOWER_POS = { x: -16, z: -26 } as const;
export const TOWER_APEX_Y = 30.5;

export const RECEIVERS: readonly ReceiverMeta[] = [
  {
    id: 'residential',
    equipmentId: 'rx-residential',
    name: 'Residential Rooftop Radio',
    shortName: 'Home',
    environment: 'Town Center · Rooftop Yagi',
    description: 'Indoor table radio fed by a rooftop dipole antenna with clear line-of-sight across the street.',
    baseX: 16,
    baseZ: -10,
    antennaHeightM: 9.2,
    isMobile: false,
  },
  {
    id: 'car',
    equipmentId: 'rx-car',
    name: 'Moving Car Radio',
    shortName: 'Car',
    environment: 'Loop Road · Whip Antenna',
    description: 'Vehicle-mounted radio driving continuously around town through open streets, trees, and building shadows.',
    baseX: 0,
    baseZ: 22,
    antennaHeightM: 1.9,
    isMobile: true,
  },
  {
    id: 'portable',
    equipmentId: 'rx-portable',
    name: 'Park Portable Radio',
    shortName: 'Park',
    environment: 'Public Park · Telescopic Whip',
    description: 'Handheld receiver carried by a listener near the central park gazebo amid light foliage.',
    baseX: 4,
    baseZ: 4,
    antennaHeightM: 1.4,
    isMobile: false,
  },
  {
    id: 'remote',
    equipmentId: 'rx-remote',
    name: 'Remote Hilltop Valley Radio',
    shortName: 'Remote',
    environment: 'Behind East Ridge · Shadow Zone',
    description: 'Rural cabin receiver far from the tower and shadowed by the east hill, showing strong attenuation and diffraction loss.',
    baseX: 60,
    baseZ: -28,
    antennaHeightM: 3.4,
    isMobile: false,
  },
] as const;

export interface SignalJourneyStage {
  id: string;
  title: string;
  shortTitle: string;
  equipmentId: CommEquipmentId;
  cameraPreset: CommCameraMode;
  focusTarget: CommEquipmentId;
  description: string;
  equation: string;
  signalKind: 'message' | 'carrier' | 'modulated' | 'tx' | 'rf-wave' | 'received' | 'filtered' | 'demodulated' | 'recovered';
}

export const SIGNAL_JOURNEY_STAGES: readonly SignalJourneyStage[] = [
  {
    id: 'voice',
    title: '1. Voice & Audio Source',
    shortTitle: 'Voice',
    equipmentId: 'presenter-mic',
    cameraPreset: 'focus',
    focusTarget: 'presenter-mic',
    description: 'Acoustic pressure variations from the presenter’s voice (or uploaded audio / test tone) hit the studio microphone diaphragm, converting sound into a tiny electrical signal.',
    equation: 'v_{\\mathrm{mic}}(t) \\propto p_{\\mathrm{acoustic}}(t)',
    signalKind: 'message',
  },
  {
    id: 'message',
    title: '2. Baseband Message Signal',
    shortTitle: 'Message',
    equipmentId: 'msg-generator',
    cameraPreset: 'focus',
    focusTarget: 'msg-generator',
    description: 'The mixing console and message generator amplify, bandlimit, and normalize the audio into the baseband signal m(t) ready for modulation.',
    equation: 'm(t) = A_m \\cos(2\\pi f_m t) \\quad (\\text{or audio waveform})',
    signalKind: 'message',
  },
  {
    id: 'modulation',
    title: '3. Analog Modulation',
    shortTitle: 'Modulate',
    equipmentId: 'modulator',
    cameraPreset: 'focus',
    focusTarget: 'modulator',
    description: 'The modulator combines m(t) with a high-frequency carrier c(t) by varying amplitude (AM/DSB-SC/SSB/VSB), instantaneous frequency (FM), or phase (PM).',
    equation: 's(t) = \\mathcal{M}\\{m(t),\\, A_c \\cos(2\\pi f_c t)\\}',
    signalKind: 'modulated',
  },
  {
    id: 'transmitter',
    title: '4. Power Amplifier & Transmitter',
    shortTitle: 'TX Amp',
    equipmentId: 'transmitter',
    cameraPreset: 'focus',
    focusTarget: 'transmitter',
    description: 'The RF power amplifier boosts the modulated signal to the configured transmit power level Pₜ so it can overcome path loss across the town.',
    equation: 's_{TX}(t)=s(t)\\sqrt{P_T/(20\\,\\mathrm{W})}',
    signalKind: 'tx',
  },
  {
    id: 'antenna',
    title: '5. Broadcasting Antenna Tower',
    shortTitle: 'Antenna',
    equipmentId: 'antenna-tower',
    cameraPreset: 'focus',
    focusTarget: 'antenna-tower',
    description: 'Time-varying RF currents on the vertical tower launch coupled electric and magnetic fields outward. The animated rings are a conceptual visualization of propagation.',
    equation: 'E(r) \\propto \\frac{\\sqrt{P_T G_T}}{r}',
    signalKind: 'rf-wave',
  },
  {
    id: 'channel',
    title: '6. Wireless Communication Channel',
    shortTitle: 'Channel',
    equipmentId: 'antenna-tower',
    cameraPreset: 'aerial',
    focusTarget: 'antenna-tower',
    description: 'Distance spreading, building blockage, terrain hills, ground reflections, and additive white Gaussian noise (AWGN) attenuate and corrupt the arriving RF wave.',
    equation: 'r(t) = \\alpha(d, \\text{obs})\\, s(t) + n(t)',
    signalKind: 'received',
  },
  {
    id: 'receiver',
    title: '7. Receiving Antenna & RF Tuner',
    shortTitle: 'Receiver',
    equipmentId: 'rx-residential',
    cameraPreset: 'focus',
    focusTarget: 'rx-residential',
    description: 'The receiving antenna captures the weak RF signal. The model applies a gain at each carrier. Double the selectivity to halve the half-power offset B.',
    equation: 'H(f) = 1/\\sqrt{1 + ((f-f_{rx})/B)^4}',
    signalKind: 'filtered',
  },
  {
    id: 'demodulation',
    title: '8. Demodulation & Filtering',
    shortTitle: 'Demod',
    equipmentId: 'rx-residential',
    cameraPreset: 'focus',
    focusTarget: 'rx-residential',
    description: 'Depending on the modulation mode, an envelope detector (AM), coherent product detector + LPF (DSB-SC/SSB/VSB), frequency discriminator (FM), or phase detector (PM) strips the carrier.',
    equation: '\\hat{m}(t) = \\mathrm{LPF}\\{\\mathcal{D}\\{r_{\\mathrm{IF}}(t)\\}\\}',
    signalKind: 'demodulated',
  },
  {
    id: 'audio',
    title: '9. Recovered Audio Playback',
    shortTitle: 'Audio',
    equipmentId: 'rx-residential',
    cameraPreset: 'focus',
    focusTarget: 'rx-residential',
    description: 'The audio amplifier scales the recovered waveform to drive the speaker cone. Compare what you hear across the Home, Car, Park, and Remote hilltop receivers.',
    equation: 'y_{spk}(t) = G_{vol} \\tanh(1.6 \\hat{m}(t))',
    signalKind: 'recovered',
  },
] as const;

export interface EquipmentInfo {
  id: CommEquipmentId;
  title: string;
  room: string;
  role: string;
  inputLabel: string;
  outputLabel: string;
}

export const EQUIPMENT_CATALOG: Record<CommEquipmentId, EquipmentInfo> = {
  'presenter-mic': {
    id: 'presenter-mic',
    title: 'Studio Condenser Microphone',
    room: 'Recording Studio',
    role: 'Transduces the presenter’s voice pressure waves into a low-level baseband voltage.',
    inputLabel: 'Acoustic Voice / Source',
    outputLabel: 'Raw Audio m(t)',
  },
  'mixing-console': {
    id: 'mixing-console',
    title: 'Audio Mixing Console',
    room: 'Recording Studio',
    role: 'Levels, filters, and monitors the incoming voice, sample, or test tone before feeding the control room.',
    inputLabel: 'Mic / File / Tone',
    outputLabel: 'Balanced Baseband m(t)',
  },
  'msg-generator': {
    id: 'msg-generator',
    title: 'Message Signal Generator',
    room: 'Transmission Control Room',
    role: 'Conditions the baseband message signal m(t) (bandlimiting to 3.4 kHz for audio, or generating clean test sinusoids).',
    inputLabel: 'Studio Feed',
    outputLabel: 'Conditioned m(t)',
  },
  'carrier-generator': {
    id: 'carrier-generator',
    title: 'RF Carrier Oscillator',
    room: 'Transmission Control Room',
    role: 'Generates a stable high-frequency sinusoidal carrier c(t) = A꜀ cos(2πf꜀t) that shifts the message into the RF band.',
    inputLabel: 'Frequency Reference',
    outputLabel: 'Carrier c(t)',
  },
  modulator: {
    id: 'modulator',
    title: 'Analog Modulator Stage',
    room: 'Transmission Control Room',
    role: 'Maps the message signal onto carrier amplitude, sidebands, frequency, or phase according to the active modulation scheme.',
    inputLabel: 'm(t) + Carrier c(t)',
    outputLabel: 'Modulated s(t)',
  },
  amplifier: {
    id: 'amplifier',
    title: 'RF Power Amplifier',
    room: 'Transmission Control Room',
    role: 'Boosts the low-level modulated RF signal to the chosen transmitter output power (1–100 W) for broadcasting.',
    inputLabel: 'Low-level s(t)',
    outputLabel: 'Amplified s_TX(t)',
  },
  transmitter: {
    id: 'transmitter',
    title: 'Broadcast Transmitter Rack',
    room: 'Transmission Control Room',
    role: 'Matches impedance, applies harmonic filtering, and drives the coaxial feedline heading up to the tower.',
    inputLabel: 'Amplified RF',
    outputLabel: 'Coax Feedline Output',
  },
  'antenna-tower': {
    id: 'antenna-tower',
    title: 'Broadcasting Antenna Tower',
    room: 'Exterior Mast',
    role: 'Radiates the modulated RF signal across the town and surrounding terrain. Animation rings conceptually depict wavefront propagation.',
    inputLabel: 'TX Feedline s_TX(t)',
    outputLabel: 'Radiated Field E(r,t)',
  },
  'rx-residential': {
    id: 'rx-residential',
    title: 'Residential Rooftop Radio',
    room: 'Residential House',
    role: 'Fixed home receiver with elevated rooftop antenna enjoying strong line-of-sight reception.',
    inputLabel: 'Arriving RF r(t)',
    outputLabel: 'Recovered Audio',
  },
  'rx-car': {
    id: 'rx-car',
    title: 'Moving Car Radio',
    room: 'Loop Road Vehicle',
    role: 'Mobile vehicle receiver whose received power and multipath fluctuate dynamically as it travels around town.',
    inputLabel: 'Arriving RF r(t)',
    outputLabel: 'Recovered Audio',
  },
  'rx-portable': {
    id: 'rx-portable',
    title: 'Park Portable Radio',
    room: 'Public Park',
    role: 'Handheld receiver carried by a park listener with partial tree foliage attenuation.',
    inputLabel: 'Arriving RF r(t)',
    outputLabel: 'Recovered Audio',
  },
  'rx-remote': {
    id: 'rx-remote',
    title: 'Remote Hilltop Valley Radio',
    room: 'East Ridge Cabin',
    role: 'Distant receiver shadowed by the east ridge to demonstrate terrain obstruction and low-SNR audio degradation.',
    inputLabel: 'Shadowed RF r(t)',
    outputLabel: 'Noisy Recovered Audio',
  },
};

export const DEFAULT_PARAMS: CommSimParams = {
  scheme: 'AM',
  audioSource: 'vocal',
  customAudioName: null,
  fmHz: 1000,
  AmV: 1.0,
  fcHz: 10000,
  AcV: 1.5,
  mu: 0.75,
  ssbSideband: 'USB',
  vestigeRatio: 0.25,
  deltaFHz: 2500,
  kpRadPerV: 1.2,
  txPowerW: 40,
  noiseLevel: 0.035,
  awgnEnabled: true,
  rxTuningFreqHz: 10000,
  rxVolume: 0.75,
  localPhaseErrorDeg: 0,
};

export const DEFAULT_LAYERS: CommLayers = {
  wavefronts: true,
  coverageMap: false,
  signalStrength: true,
  attenuation: true,
  noiseShimmer: true,
  obstructionRays: true,
  multipath: true,
  labels: true,
  stationCutaway: false,
};

export function createInitialSnapshot(): CommWorldSnapshot {
  return {
    params: { ...DEFAULT_PARAMS },
    world: { ...DEFAULT_WORLD },
    layers: { ...DEFAULT_LAYERS },
    activeReceiverId: 'residential',
    cameraMode: 'orbit',
    focusTargetId: null,
    selectedEquipmentId: null,
    xrayMode: false,
    xrayStageId: 'antenna',
    journeyActive: false,
    journeyPaused: false,
    journeyStageIndex: 0,
    graphicsQuality: 'high',
    activeExperimentId: null,
    isSimulating: true,
    customAudioSamples: null,
    audioVersion: 0,
  };
}

type Listener = (snapshot: CommWorldSnapshot) => void;

// The companion analog lab supports carriers up to 20 kHz. The live scope
// warns when a carrier and its nominal sidebands exceed the display band.
const ranges = {
  fcHz:[4500,20000], fmHz:[200,2400], AmV:[0.2,2], AcV:[0.1,10],
  mu:[0.1,1.6], deltaFHz:[200,5000], kpRadPerV:[0.2,3], vestigeRatio:[0.1,0.5],
  txPowerW:[1,100], noiseLevel:[0,0.25], rxTuningFreqHz:[4500,15000],
  rxVolume:[0,1], localPhaseErrorDeg:[0,180],
} as const;

export function validRadioPatch(patch: Partial<CommSimParams>) {
  return Object.entries(patch).every(([key,value]) => {
    if (Object.hasOwn(ranges,key)) {
      const [min,max] = ranges[key as keyof typeof ranges];
      return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
    }
    if (key === 'awgnEnabled') return typeof value === 'boolean';
    if (key === 'customAudioName') return value === null || typeof value === 'string' && value.length <= 512;
    if (typeof value !== 'string') return false;
    if (key === 'audioSource') return ['tone','vocal','multi-tone','chirp','mic','custom'].includes(value);
    if (key === 'scheme') return ['AM','DSB-SC','SSB','VSB','PM','FM'].includes(value);
    return key === 'ssbSideband' && (value === 'USB' || value === 'LSB');
  });
}

const SYNC_CHANNEL_NAME = 'openee-commworld-sync';

class CommWorldStore {
  private state: CommWorldSnapshot = createInitialSnapshot();
  private listeners = new Set<Listener>();
  private channel: BroadcastChannel | null = null;
  private isApplyingExternal = false;

  constructor() {
    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      try {
        this.channel = new BroadcastChannel(SYNC_CHANNEL_NAME);
        this.channel.onmessage = (ev) => {
          const patch = ev.data as Partial<CommSimParams> | undefined;
          if (!patch || typeof patch !== 'object') return;
          this.isApplyingExternal = true;
          this.updateParams(patch);
          this.isApplyingExternal = false;
        };
      } catch {
        this.channel = null;
      }
    }
  }

  public getState(): CommWorldSnapshot {
    return this.state;
  }

  public subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener(this.state);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit() {
    this.listeners.forEach((fn) => fn(this.state));
  }

  public updateParams(patch: Partial<CommSimParams>, syncExternal = true) {
    if (!validRadioPatch(patch)) return;
    const nextParams = { ...this.state.params, ...patch };
    this.state = {
      ...this.state,
      params: nextParams,
    };
    this.emit();
    if (syncExternal) this.publish(patch);
  }

  /** Commit a complete validated transition once. Only changed params cross views. */
  public applySnapshot(next: CommWorldSnapshot) {
    const previous = this.state.params;
    const changes = Object.entries(next.params).filter(
      ([key, value]) => previous[key as keyof CommSimParams] !== value,
    );
    this.state = next;
    this.emit();
    if (changes.length) this.publish(Object.fromEntries(changes));
  }

  private publish(patch: Partial<CommSimParams>) {
    if (!this.isApplyingExternal) {
      try {
        this.channel?.postMessage(patch);
        window.dispatchEvent(new CustomEvent('openee-commworld-params', { detail: patch }));
      } catch {
        // Ignore cross-context errors
      }
    }
  }

  public updateLayers(patch: Partial<CommLayers>) {
    this.state = {
      ...this.state,
      layers: { ...this.state.layers, ...patch },
    };
    this.emit();
  }

  public patch(partial: Partial<CommWorldSnapshot>) {
    this.state = { ...this.state, ...partial };
    this.emit();
  }

  public setCustomAudio(samples: Float32Array, name: string, source: 'custom' | 'mic' = 'custom') {
    this.state = {
      ...this.state,
      customAudioSamples: samples,
      audioVersion: this.state.audioVersion + 1,
      params: {
        ...this.state.params,
        audioSource: source,
        customAudioName: name,
      },
    };
    this.emit();
  }

  public reset() {
    this.state = {
      ...createInitialSnapshot(),
      graphicsQuality: this.state.graphicsQuality,
    };
    this.emit();
    try {
      this.channel?.postMessage(this.state.params);
      window.dispatchEvent(new CustomEvent('openee-commworld-params', { detail: this.state.params }));
    } catch {
      // ignore
    }
  }
}

export const commWorldStore = new CommWorldStore();
