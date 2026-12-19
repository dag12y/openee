export type ComponentType =
  | "dc_source"
  | "ac_source"
  | "pulse_source"
  | "mod_source"
  | "bit_source"
  | "digital_mod"
  | "noise_source"
  | "mic"
  | "antenna"
  | "speaker"
  | "rf_mixer"
  | "coax_line"
  | "vco"
  | "logic_gate"
  | "d_flipflop"
  | "dc_current"
  | "ground"
  | "junction"
  | "resistor"
  | "capacitor"
  | "inductor"
  | "crystal"
  | "switch"
  | "spdt_switch"
  | "push_button"
  | "relay"
  | "fuse"
  | "potentiometer"
  | "lamp"
  | "diode"
  | "schottky"
  | "zener"
  | "varactor"
  | "led"
  | "npn"
  | "pnp"
  | "nmos"
  | "pmos"
  | "opamp"
  | "comparator"
  | "transformer"
  | "ct_transformer"
  | "voltmeter"
  | "ammeter"
  | "wattmeter"
  | "freq_meter"
  | "oscilloscope";

export type ComponentCategory =
  | "sources"
  | "comms"
  | "passive"
  | "diodes"
  | "transistors"
  | "instruments";

export type ModelMode = "ideal" | "realistic";

export type PulseWaveform = "sine" | "square" | "triangle" | "sawtooth" | "pulse";
export type NoiseType = "white" | "pink" | "mixed";
export type ModulationType = "am" | "am_sc" | "fm" | "pm";
export type LineCodeType = "nrz" | "rz" | "manchester" | "ami";
export type LogicGateType = "xor" | "xnor" | "and" | "nand" | "or" | "nor" | "not";
export type DigitalModScheme = "ask" | "bpsk" | "bfsk" | "qpsk";
export type AntennaRole = "tx" | "rx";
export type MicSourceMode = "voice" | "upload" | "live";

export type PinDef = Readonly<{
  id: string;
  label: string;
  /** Offset relative to component center (multiples of 20px when rotation = 0) */
  dx: number;
  dy: number;
}>;

export type LedColor = "red" | "green" | "amber" | "blue" | "white";

export interface ComponentParams {
  /** Selects ideal lossless physics vs realistic parasitic/non-ideal SPICE model */
  modelMode?: ModelMode;
  // Sources
  voltage?: number;          // DC V, AC Peak Amplitude V, or Pulse High V
  vLow?: number;             // Pulse generator / digital Low V
  current?: number;          // DC Current Source (A)
  waveform?: PulseWaveform;  // Function / Pulse / VCO waveform shape
  dutyCycle?: number;        // 0.05..0.95 for pulse/square wave
  frequency?: number;        // Hz
  phase?: number;            // degrees
  dcOffset?: number;         // V
  sourceImpedance?: number;  // Internal source resistance R_s (Ohms)
  // Digital System Communications
  bitPattern?: string;       // Binary sequence e.g. "10110010"
  bitRate?: number;          // Bit rate R_b (bps)
  lineCode?: LineCodeType;   // nrz | rz | manchester | ami
  gateType?: LogicGateType;  // xor | xnor | and | nand | or | nor | not
  vThreshold?: number;       // Logic / Slicer switching threshold (V)
  vcoGain?: number;          // VCO sensitivity K_v (Hz/V)
  digitalScheme?: DigitalModScheme; // ask | bpsk | bfsk | qpsk
  freqDev?: number;          // BFSK frequency deviation delta f (Hz)
  // Noise Signal Source
  noiseType?: NoiseType;     // white | pink | mixed
  noiseRms?: number;         // RMS amplitude (V)
  noiseBandwidth?: number;   // Noise Nyquist bandwidth (Hz)
  noiseAlpha?: number;       // 1/f^alpha spectral exponent
  // Passive & Resonators
  resistance?: number;       // Ohms
  capacitance?: number;      // Farads
  inductance?: number;       // Henries
  esr?: number;              // Capacitor ESR / Resistor contact R (Ohms)
  esl?: number;              // Capacitor / Resistor series inductance (Henries)
  leakageR?: number;         // Capacitor parallel leakage / Norton shunt R (Ohms)
  windingR?: number;         // Inductor / Transformer winding resistance (Ohms)
  ratedVoltage?: number;     // Lamp nominal voltage (V)
  ratedPower?: number;       // Lamp nominal wattage (W)
  // Crystal Resonator (Butterworth-Van Dyke)
  motionalL?: number;        // H
  motionalC?: number;        // F
  motionalR?: number;        // Ohms
  shuntCp?: number;          // F
  // Interactive controls
  closed?: boolean;          // SPST closed OR SPDT position (true = A, false = B)
  wiper?: number;            // Potentiometer 0.02..0.98
  // Diodes / Varactor / Zener / LED
  ledColor?: LedColor;
  cjo?: number;              // Zero-bias junction capacitance (F)
  vj?: number;               // Junction potential (V)
  gradingM?: number;         // Grading coefficient M (0.2..0.9)
  satCurrent?: number;       // IS saturation current (A)
  emissionN?: number;        // Ideality factor N
  seriesRs?: number;         // Internal bulk resistance RS (Ohms)
  breakdownV?: number;       // Zener reverse breakdown BV (V)
  // Transistors (NPN / PNP / NMOS / PMOS)
  beta?: number;             // BJT forward beta BF
  earlyV?: number;           // BJT Early voltage VAF (V)
  vto?: number;              // MOSFET threshold VTO magnitude (V)
  kp?: number;               // MOSFET transconductance KP (A/V^2)
  // Op-Amp & Comparator
  gain?: number;             // Open-loop gain
  railVoltage?: number;      // +/- supply rail V
  poleHz?: number;           // Realistic dominant bandwidth pole (Hz)
  // Modulated Signal Source (AM / AM-SC / FM / PM)
  modType?: ModulationType;
  modFrequency?: number;     // Modulating baseband frequency f_m (Hz)
  modIndex?: number;         // AM depth m_a or FM/PM deviation index beta / kp
  // Communications (Antenna, Mic, Coax Line)
  antennaRole?: AntennaRole; // tx | rx
  radiationR?: number;       // Radiation resistance R_rad (Ohms)
  antennaQ?: number;         // Resonant antenna Q factor
  lossR?: number;            // Ohmic / dielectric loss resistance (Ohms)
  rxGain?: number;           // RX coupling link factor or standalone EMF (V)
  micMode?: MicSourceMode;   // voice | upload | live
  micSamples?: number[];     // Normalized [-1, 1] audio waveform samples for PWL
  micSampleRate?: number;    // Sample rate (Hz) of micSamples
  micClipName?: string;      // Uploaded/captured clip label
  characteristicZ?: number;  // Coaxial characteristic impedance Z0 (Ohms)
  lineDelay?: number;        // Transmission line propagation delay Td (s)
  // Electromechanical Relay & Fuse
  coilR?: number;            // Relay coil DC resistance (Ohms)
  pullInV?: number;          // Relay pull-in threshold (V)
  hysteresisV?: number;      // Relay hysteresis voltage window (V)
  contactR?: number;         // Closed contact resistance (Ohms)
  ratedCurrent?: number;     // Fuse rated continuous current I_rated (A)
  i2tRating?: number;        // Fuse melting thermal integral I^2 * t (A^2*s)
  fuseBlown?: boolean;       // Fuse manual blown/reset state
  // Transformer
  turnsRatio?: number;       // Ns / Np (per half-winding on CT transformer)
  coupling?: number;         // 0.1..0.9999
  // Label
  label?: string;
}

export interface CircuitComponent {
  id: string;
  type: ComponentType;
  x: number;              // Snapped to grid (20px)
  y: number;              // Snapped to grid (20px)
  rotation: 0 | 90 | 180 | 270;
  params: ComponentParams;
}

export interface WireEndpoint {
  componentId: string;
  pinId: string;
}

export interface CircuitWire {
  id: string;
  from: WireEndpoint;
  to: WireEndpoint;
  bendOffset?: number;
  bendY?: number;
}

export interface CircuitDocument {
  version: 1;
  name: string;
  components: CircuitComponent[];
  wires: CircuitWire[];
}

export interface PinWorldPos {
  componentId: string;
  pinId: string;
  label: string;
  x: number;
  y: number;
}

export type WireTarget =
  | { kind: "pin"; pin: PinWorldPos }
  | { kind: "wire"; wireId: string; x: number; y: number };

export interface TopologyDiagnostic {
  severity: "info" | "warning" | "error";
  code: string;
  message: string;
}

export interface MultimeterReading {
  componentId: string;
  label: string;
  vInst: number;
  vDc: number;
  vAcRms: number;
  vTotalRms: number;
  vpp: number;
  thdPercent?: number | undefined;
  connected: boolean;
}

export interface AmmeterReading {
  componentId: string;
  label: string;
  iInst: number;
  iDc: number;
  iRms: number;
  polarity: "forward" | "reverse" | "zero";
  connected: boolean;
}

export interface WattmeterReading {
  componentId: string;
  label: string;
  pInst: number;
  pReal: number;
  qReactive: number;
  sApparent: number;
  powerFactor: number;
  phaseDeg: number;
  vRms: number;
  iRms: number;
  connected: boolean;
}

export interface FreqMeterReading {
  componentId: string;
  label: string;
  freqHz: number | null;
  zeroCrossHz: number | null;
  fftPeakHz: number | null;
  periodSec: number | null;
  dutyPercent: number | null;
  vpp: number;
  connected: boolean;
}

export interface ScopeSample {
  t: number;
  ch1: number;
  ch2: number;
}

export interface ScopeChannelStats {
  vMin: number;
  vMax: number;
  vpp: number;
  vDc: number;
  vRms: number;
  freqHz: number | null;
  peakFreqHz?: number | null | undefined;
  peakDbv?: number | null | undefined;
  phaseDeg?: number | null | undefined;
  crestFactor?: number | null | undefined;
}

export interface AcBodePoint {
  freq: number;
  magDb: number;
  phaseDeg: number;
}

export interface FftBinPoint {
  freq: number;
  magDbv: number;
  psdDbvHz: number;
}

export interface HarmonicEntry {
  order: number;
  freqHz: number;
  vRms: number;
  magDbv: number;
  relDb: number;
}

export interface SpectralAnalysisResult {
  probeNet: string;
  refSourceId: string | null;
  bode: AcBodePoint[];
  dcGainDb: number | null;
  f3dbHz: number | null;
  peakBodeFreqHz: number | null;
  peakBodeDb: number | null;
  fftBins: FftBinPoint[];
  nyquistHz: number;
  peakFftFreqHz: number | null;
  peakFftDbv: number | null;
  noiseFloorDbv: number | null;
  snrDb: number | null;
  sinadDb?: number | null | undefined;
  sfdrDb?: number | null | undefined;
  enob?: number | null | undefined;
  thdPercent: number | null;
  harmonics: HarmonicEntry[];
  windowFunction?: "hann" | "blackman" | "flattop" | "rect" | undefined;
  error?: string | undefined;
}

export interface SolverSnapshot {
  simTime: number;
  nodeVoltages: Record<string, number>;      // netId -> V
  pinNetMap: Record<string, string>;         // `${componentId}:${pinId}` -> netId
  componentCurrents: Record<string, number>; // componentId -> primary/branch current A
  componentPower: Record<string, number>;    // componentId -> instantaneous W
  ledBrightness: Record<string, number>;     // componentId -> 0..1
  voltmeters: MultimeterReading[];
  ammeters: AmmeterReading[];
  wattmeters: WattmeterReading[];
  freqMeters: FreqMeterReading[];
  relayStates: Record<string, boolean>;
  blownFuses: Record<string, boolean>;
  hasOscilloscope: boolean;
  scopeSamples: ScopeSample[];
  diagnostics: TopologyDiagnostic[];
  netCount: number;
  singular: boolean;
}

export type WorkerCommand =
  | { type: "setCircuit"; components: CircuitComponent[]; wires: CircuitWire[]; resetState?: boolean }
  | { type: "setRunning"; running: boolean }
  | { type: "setSpeed"; simSecondsPerRealSecond: number }
  | { type: "stepOnce" }
  | { type: "reset" }
  | { type: "runSpectralAnalysis"; probeNet: string; refSourceId?: string | null; windowFunction?: "hann" | "blackman" | "flattop" | "rect" };

export type WorkerMessage =
  | { type: "snapshot"; snapshot: SolverSnapshot; clearScope?: boolean }
  | { type: "spectral"; result: SpectralAnalysisResult };
