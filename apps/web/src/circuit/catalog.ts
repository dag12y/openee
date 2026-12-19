import type {
  CircuitComponent,
  CircuitDocument,
  ComponentCategory,
  ComponentParams,
  ComponentType,
  ModelMode,
  PinDef,
  PinWorldPos,
} from "./types";

export const GRID_SIZE = 20;

export interface ComponentDefinition {
  type: ComponentType;
  name: string;
  shortName: string;
  prefix: string;
  category: ComponentCategory;
  description: string;
  formula?: string;
  formulaLatex?: string;
  supportsModelMode?: boolean;
  pins: readonly PinDef[];
  defaultParams: ComponentParams;
  width: number;
  height: number;
}

export const COMPONENT_DEFS: Record<ComponentType, ComponentDefinition> = {
  dc_source: {
    type: "dc_source",
    name: "DC Voltage Source",
    shortName: "DC Source",
    prefix: "V",
    category: "sources",
    description: "Constant EMF voltage supply. Ideal mode has 0 Ω internal resistance; Realistic models finite source impedance Rs.",
    formula: "V_out = V_dc − I · R_s",
    formulaLatex: String.raw`V_{\text{out}} = V_{\text{dc}} - I R_s`,
    supportsModelMode: true,
    pins: [
      { id: "pos", label: "+", dx: 0, dy: -40 },
      { id: "neg", label: "-", dx: 0, dy: 40 },
    ],
    defaultParams: { modelMode: "ideal", voltage: 9, sourceImpedance: 0 },
    width: 60,
    height: 80,
  },
  ac_source: {
    type: "ac_source",
    name: "AC Sine Source",
    shortName: "AC Sine",
    prefix: "V",
    category: "sources",
    description: "Sinusoidal signal generator. Realistic mode adds internal generator impedance (e.g. 50 Ω RF/lab output).",
    formula: "v(t) = V_dc + V_pk · sin(2π f t + φ)",
    formulaLatex: String.raw`v(t) = V_{\text{dc}} + V_{\text{pk}} \sin(2\pi f t + \phi)`,
    supportsModelMode: true,
    pins: [
      { id: "pos", label: "+", dx: 0, dy: -40 },
      { id: "neg", label: "-", dx: 0, dy: 40 },
    ],
    defaultParams: { modelMode: "ideal", voltage: 10, frequency: 100, phase: 0, dcOffset: 0, sourceImpedance: 0 },
    width: 60,
    height: 80,
  },
  pulse_source: {
    type: "pulse_source",
    name: "Function / Pulse Gen",
    shortName: "Pulse Gen",
    prefix: "VG",
    category: "sources",
    description: "Configurable Square, Pulse, Triangle, or Sawtooth generator for digital, PWM, and step-response tests.",
    formula: "T = 1 / f,  D = duty cycle",
    formulaLatex: String.raw`T = \frac{1}{f}, \quad D = \frac{t_{\text{on}}}{T}`,
    supportsModelMode: true,
    pins: [
      { id: "pos", label: "+", dx: 0, dy: -40 },
      { id: "neg", label: "-", dx: 0, dy: 40 },
    ],
    defaultParams: {
      modelMode: "ideal",
      waveform: "square",
      voltage: 5,
      vLow: 0,
      frequency: 500,
      dutyCycle: 0.5,
      sourceImpedance: 0,
    },
    width: 60,
    height: 80,
  },
  mod_source: {
    type: "mod_source",
    name: "AM / FM / PM Signal Source",
    shortName: "AM/FM/PM",
    prefix: "VM",
    category: "sources",
    description: "Synthesized reference carrier generator supporting AM (DSB-FC / DSB-SC), FM, and PM with adjustable carrier fc, baseband fm, and modulation index.",
    formula: "v_AM = Ac[1 + m sin(ωm t)]sin(ωc t); v_FM = Ac sin(ωc t − β cos(ωm t))",
    formulaLatex: String.raw`v_{\text{AM}}(t) = A_c[1 + m_a\sin(\omega_m t)]\sin(\omega_c t),\quad v_{\text{FM}}(t) = A_c\sin\!\left(\omega_c t - \beta\cos(\omega_m t)\right)`,
    supportsModelMode: true,
    pins: [
      { id: "pos", label: "+", dx: 0, dy: -40 },
      { id: "neg", label: "-", dx: 0, dy: 40 },
    ],
    defaultParams: {
      modelMode: "ideal",
      modType: "am",
      voltage: 5,
      frequency: 10000,
      modFrequency: 500,
      modIndex: 0.7,
      dcOffset: 0,
      sourceImpedance: 0,
    },
    width: 60,
    height: 80,
  },
  noise_source: {
    type: "noise_source",
    name: "Noise Signal",
    shortName: "Noise Signal",
    prefix: "VN",
    category: "sources",
    description: "Stochastic transient noise source supporting White Gaussian and 1/f Pink noise spectra.",
    formula: "v_n(t) ~ N(0, σ²),  S_n(f) = S_0 + k / f^α",
    formulaLatex: String.raw`v_n(t) \sim \mathcal{N}(0, \sigma_v^2), \quad S_n(f) = S_0 + \frac{k}{f^\alpha}`,
    supportsModelMode: true,
    pins: [
      { id: "pos", label: "+", dx: 0, dy: -40 },
      { id: "neg", label: "-", dx: 0, dy: 40 },
    ],
    defaultParams: {
      modelMode: "ideal",
      noiseType: "white",
      noiseRms: 0.5,
      noiseBandwidth: 5000,
      noiseAlpha: 1.0,
      dcOffset: 0,
      sourceImpedance: 0,
    },
    width: 60,
    height: 80,
  },
  mic: {
    type: "mic",
    name: "Microphone (Voice / Live / Upload)",
    shortName: "Mic",
    prefix: "MIC",
    category: "comms",
    description: "Electro-acoustic voice transducer supporting live browser microphone capture, audio file upload, or synthesized multi-formant voice.",
    formula: "v_mic(t) = S_v · p(t) − I · Z_mic",
    formulaLatex: String.raw`v_{\text{mic}}(t) = S_v\,p(t) - I Z_{\text{mic}},\quad p_{\text{voice}}(t)=\sum_{k=1}^{3} a_k\sin(2\pi f_k t)`,
    supportsModelMode: true,
    pins: [
      { id: "pos", label: "+", dx: 0, dy: -40 },
      { id: "neg", label: "-", dx: 0, dy: 40 },
    ],
    defaultParams: {
      modelMode: "realistic",
      micMode: "voice",
      voltage: 1.5,
      frequency: 400,
      dcOffset: 0,
      sourceImpedance: 600,
    },
    width: 60,
    height: 80,
  },
  antenna: {
    type: "antenna",
    name: "RF Antenna (TX / RX Link)",
    shortName: "Antenna",
    prefix: "ANT",
    category: "comms",
    description: "Resonant RF dipole/monopole antenna (RLC tuned at f0 with radiation resistance R_rad). TX Antenna couples wirelessly to tuned RX Antenna.",
    formula: "Z_ant(f0) = R_rad + R_loss,  P_rad = I_rms² R_rad",
    formulaLatex: String.raw`f_0 = \frac{1}{2\pi\sqrt{L_a C_a}},\quad Z_a(f_0)=R_{\text{rad}}+R_{\text{loss}},\quad P_{\text{rad}}=I_{\text{rms}}^2 R_{\text{rad}}`,
    supportsModelMode: true,
    pins: [
      { id: "sig", label: "RF", dx: -40, dy: 0 },
      { id: "gnd", label: "GND", dx: 0, dy: 40 },
    ],
    defaultParams: {
      modelMode: "realistic",
      antennaRole: "tx",
      frequency: 15000,
      radiationR: 50,
      antennaQ: 4,
      lossR: 2,
      rxGain: 1.5,
    },
    width: 80,
    height: 76,
  },
  speaker: {
    type: "speaker",
    name: "Speaker / Audio Transducer",
    shortName: "Speaker",
    prefix: "SPK",
    category: "comms",
    description: "Electro-dynamic audio transducer with nominal voice-coil impedance R_e and inductive reactance L_e.",
    formula: "Z_spk(ω) = R_e + jω L_e,  P_ac = I_rms² R_e",
    formulaLatex: String.raw`Z_{\text{spk}}(j\omega) = R_e + j\omega L_e,\quad P = I_{\text{rms}}^2 R_e`,
    supportsModelMode: true,
    pins: [
      { id: "pos", label: "+", dx: 0, dy: -40 },
      { id: "neg", label: "-", dx: 0, dy: 40 },
    ],
    defaultParams: { modelMode: "realistic", resistance: 8, inductance: 0.5e-3 },
    width: 64,
    height: 80,
  },
  rf_mixer: {
    type: "rf_mixer",
    name: "RF Analog Mixer / Multiplier",
    shortName: "RF Mixer",
    prefix: "MX",
    category: "comms",
    description: "Double-balanced frequency mixer outputting v_IF = K · v_RF · v_LO to generate f_RF ± f_LO sum and difference products.",
    formula: "v_IF(t) = K_mix · v_RF(t) · v_LO(t)",
    formulaLatex: String.raw`v_{\text{IF}}(t) = K_{\text{mix}}\,v_{\text{RF}}(t)\,v_{\text{LO}}(t) \implies f_{\text{IF}} = |f_{\text{RF}} \pm f_{\text{LO}}|`,
    supportsModelMode: true,
    pins: [
      { id: "rf", label: "RF", dx: -40, dy: 0 },
      { id: "lo", label: "LO", dx: 0, dy: 40 },
      { id: "if_out", label: "IF", dx: 40, dy: 0 },
    ],
    defaultParams: { modelMode: "ideal", gain: 0.5, seriesRs: 5 },
    width: 80,
    height: 68,
  },
  coax_line: {
    type: "coax_line",
    name: "Coaxial Transmission Line",
    shortName: "Coax Line",
    prefix: "TL",
    category: "comms",
    description: "Distributed TEM coaxial cable with characteristic impedance Z0 and propagation delay Td modeling phase shift and reflections.",
    formula: "Z0 = √(L'/C'),  Γ = (ZL − Z0) / (ZL + Z0)",
    formulaLatex: String.raw`Z_0 = \sqrt{\frac{L'}{C'}},\quad \Gamma = \frac{Z_L - Z_0}{Z_L + Z_0},\quad \Delta\phi = 2\pi f T_d`,
    supportsModelMode: true,
    pins: [
      { id: "in_p", label: "IN+", dx: -40, dy: -20 },
      { id: "in_n", label: "IN-", dx: -40, dy: 20 },
      { id: "out_p", label: "OUT+", dx: 40, dy: -20 },
      { id: "out_n", label: "OUT-", dx: 40, dy: 20 },
    ],
    defaultParams: { modelMode: "ideal", characteristicZ: 50, lineDelay: 12.5e-6, lossR: 0 },
    width: 80,
    height: 64,
  },
  bit_source: {
    type: "bit_source",
    name: "Digital Bit / Line Code Source",
    shortName: "Bit Stream",
    prefix: "DB",
    category: "comms",
    description: "Programmable serial bitstream generator supporting NRZ-L, Unipolar RZ, IEEE Manchester, and Bipolar AMI line coding.",
    formula: "T_b = 1 / R_b,  B_min = R_b / 2",
    formulaLatex: String.raw`T_b = \frac{1}{R_b},\quad x(t) = \sum_k a_k\, p(t - k T_b)`,
    supportsModelMode: true,
    pins: [
      { id: "pos", label: "+", dx: 0, dy: -40 },
      { id: "neg", label: "-", dx: 0, dy: 40 },
    ],
    defaultParams: {
      modelMode: "ideal",
      bitPattern: "10110010",
      bitRate: 500,
      lineCode: "nrz",
      voltage: 5,
      vLow: 0,
      sourceImpedance: 0,
    },
    width: 64,
    height: 80,
  },
  digital_mod: {
    type: "digital_mod",
    name: "ASK / BPSK / BFSK / QPSK Modulator",
    shortName: "ASK/PSK/FSK",
    prefix: "DM",
    category: "comms",
    description: "Carrier modulator controlled by a serial DATA pin for ASK/OOK amplitude keying, 0°/180° BPSK, continuous-phase BFSK, or 4-phase QPSK.",
    formula: "v_RF = A_c sin(2π (fc + d·Δf) t + φ(d))",
    formulaLatex: String.raw`v_{\text{ASK}} = A_c d(t)\sin(\omega_c t),\; v_{\text{BPSK}} = A_c(2d-1)\sin(\omega_c t),\; f_{\text{FSK}} = f_c \pm \Delta f`,
    supportsModelMode: true,
    pins: [
      { id: "data", label: "DATA", dx: -40, dy: 0 },
      { id: "gnd", label: "GND", dx: 0, dy: 40 },
      { id: "out", label: "RF", dx: 40, dy: 0 },
    ],
    defaultParams: {
      modelMode: "ideal",
      digitalScheme: "ask",
      voltage: 5,
      frequency: 10000,
      freqDev: 3000,
      vThreshold: 2.5,
      vLow: 0,
      sourceImpedance: 0,
    },
    width: 80,
    height: 72,
  },
  vco: {
    type: "vco",
    name: "Voltage-Controlled Oscillator (VCO)",
    shortName: "VCO",
    prefix: "VCO",
    category: "comms",
    description: "Continuous-phase oscillator whose instantaneous frequency scales linearly with control voltage: f(t) = f0 + K_v · V_ctrl.",
    formula: "f(t) = f_0 + K_v · V_ctrl,  θ(t) = 2π ∫ f(τ) dτ",
    formulaLatex: String.raw`f(t) = f_0 + K_v V_{\text{ctrl}}(t),\quad v_{\text{out}}(t) = A\sin\!\left(2\pi\int_0^t f(\tau)\,d\tau\right)`,
    supportsModelMode: true,
    pins: [
      { id: "ctrl", label: "VC", dx: -40, dy: 0 },
      { id: "gnd", label: "GND", dx: 0, dy: 40 },
      { id: "out", label: "OUT", dx: 40, dy: 0 },
    ],
    defaultParams: {
      modelMode: "ideal",
      frequency: 10000,
      vcoGain: 1200,
      voltage: 5,
      dcOffset: 0,
      waveform: "sine",
      sourceImpedance: 0,
    },
    width: 80,
    height: 72,
  },
  logic_gate: {
    type: "logic_gate",
    name: "Digital Logic Gate",
    shortName: "Logic Gate",
    prefix: "LG",
    category: "comms",
    description: "Configurable CMOS digital gate (XOR, XNOR, AND, NAND, OR, NOR, NOT) for Manchester coding, scrambling, and phase detectors.",
    formula: "Y = f(A, B),  V_th = (V_OH + V_OL) / 2",
    formulaLatex: String.raw`Y_{\text{XOR}} = A \oplus B = A\overline{B} + \overline{A}B`,
    supportsModelMode: true,
    pins: [
      { id: "a", label: "A", dx: -40, dy: -20 },
      { id: "b", label: "B", dx: -40, dy: 20 },
      { id: "out", label: "Y", dx: 40, dy: 0 },
    ],
    defaultParams: {
      modelMode: "ideal",
      gateType: "xor",
      voltage: 5,
      vLow: 0,
      vThreshold: 2.5,
      seriesRs: 10,
    },
    width: 80,
    height: 64,
  },
  d_flipflop: {
    type: "d_flipflop",
    name: "D Flip-Flop / Bit Retimer",
    shortName: "D Flip-Flop",
    prefix: "DFF",
    category: "comms",
    description: "Positive-edge-triggered Master-Slave D Flip-Flop latching input D on rising CLK edges for bit synchronization & NRZ retiming.",
    formula: "Q(n+1) = D(t_clk↑),  Q̄ = 1 − Q",
    formulaLatex: String.raw`Q_{n+1} = D\big|_{t_{\text{clk}}\uparrow},\quad \overline{Q} = \neg Q`,
    supportsModelMode: true,
    pins: [
      { id: "d", label: "D", dx: -40, dy: -20 },
      { id: "clk", label: "CLK", dx: -40, dy: 20 },
      { id: "q", label: "Q", dx: 40, dy: -20 },
      { id: "qn", label: "Q̄", dx: 40, dy: 20 },
    ],
    defaultParams: {
      modelMode: "ideal",
      voltage: 5,
      vLow: 0,
      vThreshold: 2.5,
      seriesRs: 10,
    },
    width: 80,
    height: 68,
  },
  dc_current: {
    type: "dc_current",
    name: "DC Current Source",
    shortName: "DC Current",
    prefix: "I",
    category: "sources",
    description: "Constant DC current source. Realistic mode adds a finite Norton parallel resistance Rp.",
    formula: "I_out = I_dc − V / R_p",
    formulaLatex: String.raw`I_{\text{out}} = I_{\text{dc}} - \frac{V}{R_p}`,
    supportsModelMode: true,
    pins: [
      { id: "pos", label: "+", dx: 0, dy: -40 },
      { id: "neg", label: "-", dx: 0, dy: 40 },
    ],
    defaultParams: { modelMode: "ideal", current: 0.01, leakageR: 1e9 },
    width: 60,
    height: 80,
  },
  ground: {
    type: "ground",
    name: "Ground (0 V)",
    shortName: "Ground",
    prefix: "GND",
    category: "sources",
    description: "Global SPICE reference node (0 V) required by nodal circuit analysis.",
    pins: [{ id: "gnd", label: "0", dx: 0, dy: -20 }],
    defaultParams: {},
    width: 40,
    height: 40,
  },
  junction: {
    type: "junction",
    name: "Wire Junction",
    shortName: "Junction",
    prefix: "J",
    category: "sources",
    description: "Soldered electrical T-junction connecting multiple wires onto one shared net.",
    pins: [{ id: "j", label: "•", dx: 0, dy: 0 }],
    defaultParams: {},
    width: 24,
    height: 24,
  },
  resistor: {
    type: "resistor",
    name: "Resistor",
    shortName: "Resistor",
    prefix: "R",
    category: "passive",
    description: "Linear resistive element. Realistic mode adds package lead inductance (ESL) and stray capacitance.",
    formula: "v = I · R (+ L_s dI/dt)",
    formulaLatex: String.raw`v(t) = I R + L_s \frac{dI}{dt}`,
    supportsModelMode: true,
    pins: [
      { id: "a", label: "1", dx: -40, dy: 0 },
      { id: "b", label: "2", dx: 40, dy: 0 },
    ],
    defaultParams: { modelMode: "ideal", resistance: 1000, esl: 0, capacitance: 0 },
    width: 80,
    height: 40,
  },
  capacitor: {
    type: "capacitor",
    name: "Capacitor",
    shortName: "Capacitor",
    prefix: "C",
    category: "passive",
    description: "Energy storage in an electric field. Realistic mode models ESR, ESL, and dielectric leakage resistance.",
    formula: "i = C · dV/dt + V / R_leak",
    formulaLatex: String.raw`i(t) = C \frac{dV_c}{dt} + \frac{V_c}{R_{\text{leak}}},\; Z_C = R_{\text{esr}} + \frac{1}{j\omega C}`,
    supportsModelMode: true,
    pins: [
      { id: "a", label: "1", dx: -40, dy: 0 },
      { id: "b", label: "2", dx: 40, dy: 0 },
    ],
    defaultParams: { modelMode: "ideal", capacitance: 1e-6, esr: 0, esl: 0, leakageR: 1e12 },
    width: 80,
    height: 40,
  },
  inductor: {
    type: "inductor",
    name: "Inductor",
    shortName: "Inductor",
    prefix: "L",
    category: "passive",
    description: "Magnetic flux storage coil. Ideal uses negligible solver resistance; Realistic models copper winding resistance R_w.",
    formula: "v = L · dI/dt + I · R_w",
    formulaLatex: String.raw`v(t) = L \frac{dI}{dt} + I R_w,\; Z_L = R_w + j\omega L`,
    supportsModelMode: true,
    pins: [
      { id: "a", label: "1", dx: -40, dy: 0 },
      { id: "b", label: "2", dx: 40, dy: 0 },
    ],
    defaultParams: { modelMode: "ideal", inductance: 0.1, windingR: 0.05 },
    width: 80,
    height: 40,
  },
  crystal: {
    type: "crystal",
    name: "Quartz Crystal",
    shortName: "Crystal",
    prefix: "Y",
    category: "passive",
    description: "Piezoelectric Butterworth–Van Dyke resonator (Lm, Cm, Rm, Cp) for sharp narrowband IF/SSB filters.",
    formula: "f_s = 1 / (2π √(L_m · C_m))",
    formulaLatex: String.raw`f_s = \frac{1}{2\pi \sqrt{L_m C_m}}`,
    supportsModelMode: true,
    pins: [
      { id: "a", label: "1", dx: -40, dy: 0 },
      { id: "b", label: "2", dx: 40, dy: 0 },
    ],
    defaultParams: {
      modelMode: "realistic",
      motionalL: 14e-3,
      motionalC: 15e-9,
      motionalR: 18,
      shuntCp: 5e-12,
    },
    width: 80,
    height: 48,
  },
  switch: {
    type: "switch",
    name: "Toggle Switch",
    shortName: "Switch",
    prefix: "SW",
    category: "passive",
    description: "Interactive SPST switch. Click directly on the schematic blade to toggle Open/Closed while simulating.",
    pins: [
      { id: "a", label: "1", dx: -40, dy: 0 },
      { id: "b", label: "2", dx: 40, dy: 0 },
    ],
    defaultParams: { closed: true },
    width: 80,
    height: 40,
  },
  spdt_switch: {
    type: "spdt_switch",
    name: "SPDT Toggle Switch",
    shortName: "SPDT",
    prefix: "S",
    category: "passive",
    description: "Single-pole double-throw change-over switch routing COM to terminal A or B. Click blade to switch.",
    pins: [
      { id: "com", label: "COM", dx: -40, dy: 0 },
      { id: "a", label: "A", dx: 40, dy: -20 },
      { id: "b", label: "B", dx: 40, dy: 20 },
    ],
    defaultParams: { closed: true },
    width: 80,
    height: 56,
  },
  push_button: {
    type: "push_button",
    name: "Push Button (NO)",
    shortName: "Push Btn",
    prefix: "PB",
    category: "passive",
    description: "Tactile normally-open push button switch. Click the plunger on the schematic to latch or release.",
    pins: [
      { id: "a", label: "1", dx: -40, dy: 0 },
      { id: "b", label: "2", dx: 40, dy: 0 },
    ],
    defaultParams: { closed: false },
    width: 80,
    height: 44,
  },
  relay: {
    type: "relay",
    name: "SPDT Electromechanical Relay",
    shortName: "Relay",
    prefix: "RL",
    category: "passive",
    description: "Electromagnetic SPDT relay with inductive coil (C+/C−) actuating COM between NC and NO contacts with pull-in hysteresis.",
    formula: "V_coil ≥ V_pull ⇒ COM → NO,  V_coil ≤ V_drop ⇒ COM → NC",
    formulaLatex: String.raw`I_{\text{coil}} = \frac{V_{\text{coil}}}{R_{\text{coil}} + j\omega L_{\text{coil}}},\quad V_{\text{coil}} \ge V_{\text{pull}} \implies \text{COM}\to\text{NO}`,
    supportsModelMode: true,
    pins: [
      { id: "c1", label: "C+", dx: -40, dy: -20 },
      { id: "c2", label: "C-", dx: -40, dy: 20 },
      { id: "no", label: "NO", dx: 40, dy: -40 },
      { id: "com", label: "COM", dx: 40, dy: 0 },
      { id: "nc", label: "NC", dx: 40, dy: 40 },
    ],
    defaultParams: {
      modelMode: "realistic",
      coilR: 120,
      inductance: 0.025,
      pullInV: 6.0,
      hysteresisV: 1.5,
      contactR: 0.08,
    },
    width: 80,
    height: 84,
  },
  fuse: {
    type: "fuse",
    name: "Thermal I²t Fuse",
    shortName: "Fuse",
    prefix: "F",
    category: "passive",
    description: "Overcurrent protective fuse integrating excess thermal energy ∫(I² − I_rated²)dt against its I²t melting limit.",
    formula: "∫(I²(t) − I_rated²) dt ≥ I²t ⇒ Open",
    formulaLatex: String.raw`\int_0^{t_{\text{blow}}} \max\!\left(0,\, I^2(t) - I_{\text{rated}}^2\right) dt = I^2 t`,
    supportsModelMode: true,
    pins: [
      { id: "a", label: "1", dx: -40, dy: 0 },
      { id: "b", label: "2", dx: 40, dy: 0 },
    ],
    defaultParams: {
      modelMode: "realistic",
      ratedCurrent: 0.5,
      i2tRating: 0.008,
      resistance: 0.08,
      fuseBlown: false,
    },
    width: 80,
    height: 44,
  },
  potentiometer: {
    type: "potentiometer",
    name: "Potentiometer",
    shortName: "Potentiometer",
    prefix: "POT",
    category: "passive",
    description: "3-terminal resistive divider with adjustable wiper ratio α ∈ [2%, 98%].",
    formula: "R_1W = α R,  R_W2 = (1−α) R",
    formulaLatex: String.raw`R_{1W} = \alpha R,\quad R_{W2} = (1-\alpha)R`,
    pins: [
      { id: "a", label: "1", dx: -40, dy: 0 },
      { id: "b", label: "2", dx: 40, dy: 0 },
      { id: "w", label: "W", dx: 0, dy: -40 },
    ],
    defaultParams: { resistance: 10000, wiper: 0.5 },
    width: 80,
    height: 60,
  },
  lamp: {
    type: "lamp",
    name: "Incandescent Lamp",
    shortName: "Lamp",
    prefix: "LP",
    category: "passive",
    description: "Resistive filament indicator lamp glowing proportionally to real dissipated power P = V² / R.",
    formula: "R = V_rated² / P_rated",
    formulaLatex: String.raw`R = \frac{V_{\text{rated}}^2}{P_{\text{rated}}},\quad P = \frac{V^2}{R}`,
    pins: [
      { id: "a", label: "1", dx: -40, dy: 0 },
      { id: "b", label: "2", dx: 40, dy: 0 },
    ],
    defaultParams: { ratedVoltage: 12, ratedPower: 1.5 },
    width: 80,
    height: 54,
  },
  diode: {
    type: "diode",
    name: "Silicon Diode",
    shortName: "Diode",
    prefix: "D",
    category: "diodes",
    description: "PN junction rectifier diode. Ideal mode minimizes forward drop & capacitance; Realistic models silicon PN physics.",
    formula: "I = I_s (e^(V / N V_T) − 1)",
    formulaLatex: String.raw`I = I_s\!\left(e^{\frac{V}{N V_T}} - 1\right)`,
    supportsModelMode: true,
    pins: [
      { id: "a", label: "A", dx: -40, dy: 0 },
      { id: "k", label: "K", dx: 40, dy: 0 },
    ],
    defaultParams: {
      modelMode: "realistic",
      satCurrent: 1e-12,
      emissionN: 1.5,
      seriesRs: 0.5,
      cjo: 2e-12,
    },
    width: 80,
    height: 40,
  },
  schottky: {
    type: "schottky",
    name: "Schottky RF Diode",
    shortName: "Schottky",
    prefix: "DS",
    category: "diodes",
    description: "Low-forward-drop (~0.25 V), fast-recovery metal-semiconductor diode ideal for RF mixers and envelope detectors.",
    formula: "V_f ≈ 0.25 V,  I = I_s (e^(V / N V_T) − 1)",
    formulaLatex: String.raw`I = I_s\!\left(e^{\frac{V}{N V_T}} - 1\right),\; V_f \approx 0.25\,\text{V}`,
    supportsModelMode: true,
    pins: [
      { id: "a", label: "A", dx: -40, dy: 0 },
      { id: "k", label: "K", dx: 40, dy: 0 },
    ],
    defaultParams: {
      modelMode: "realistic",
      satCurrent: 2e-6,
      emissionN: 1.05,
      seriesRs: 2.0,
      cjo: 1e-12,
    },
    width: 80,
    height: 40,
  },
  zener: {
    type: "zener",
    name: "Zener Diode",
    shortName: "Zener",
    prefix: "DZ",
    category: "diodes",
    description: "Voltage-clamping diode conducting stably in reverse breakdown at BV.",
    formula: "V_clamp ≈ −B_V (reverse) / +0.7 V (fwd)",
    formulaLatex: String.raw`V_{\text{clamp}} \approx -B_V\;\text{(rev)},\; +0.7\,\text{V}\;\text{(fwd)}`,
    supportsModelMode: true,
    pins: [
      { id: "a", label: "A", dx: -40, dy: 0 },
      { id: "k", label: "K", dx: 40, dy: 0 },
    ],
    defaultParams: {
      modelMode: "realistic",
      breakdownV: 5.1,
      satCurrent: 1e-12,
      emissionN: 1.4,
      seriesRs: 1.5,
    },
    width: 80,
    height: 40,
  },
  varactor: {
    type: "varactor",
    name: "Varactor Diode",
    shortName: "Varactor",
    prefix: "DV",
    category: "diodes",
    description: "Reverse-biased PN diode acting as a voltage-controlled capacitor for FM/PM modulators and VCO tanks.",
    formula: "C_j(V) = C_j0 / (1 − V / V_j)^M",
    formulaLatex: String.raw`C_j(V) = \frac{C_{j0}}{\left(1 - \frac{V}{V_j}\right)^M}`,
    supportsModelMode: true,
    pins: [
      { id: "a", label: "A", dx: -40, dy: 0 },
      { id: "k", label: "K", dx: 40, dy: 0 },
    ],
    defaultParams: {
      modelMode: "realistic",
      cjo: 100e-9,
      vj: 0.7,
      gradingM: 0.5,
      seriesRs: 0.5,
      satCurrent: 1e-14,
    },
    width: 80,
    height: 44,
  },
  led: {
    type: "led",
    name: "LED",
    shortName: "LED",
    prefix: "LED",
    category: "diodes",
    description: "Light-emitting diode with forward current luminance visualization.",
    formulaLatex: String.raw`I_F = I_s\!\left(e^{\frac{V_F}{N V_T}} - 1\right),\quad \Phi \propto I_F^{0.65}`,
    supportsModelMode: true,
    pins: [
      { id: "a", label: "A", dx: -40, dy: 0 },
      { id: "k", label: "K", dx: 40, dy: 0 },
    ],
    defaultParams: { modelMode: "realistic", ledColor: "red" },
    width: 80,
    height: 48,
  },
  npn: {
    type: "npn",
    name: "NPN BJT Transistor",
    shortName: "NPN BJT",
    prefix: "Q",
    category: "transistors",
    description: "Bipolar junction transistor for AM collectors, RF oscillators, and active amplification.",
    formula: "I_C ≈ β_F · I_B · (1 + V_CE / V_AF)",
    formulaLatex: String.raw`I_C \approx \beta_F I_B\!\left(1 + \frac{V_{CE}}{V_{AF}}\right)`,
    supportsModelMode: true,
    pins: [
      { id: "b", label: "B", dx: -40, dy: 0 },
      { id: "c", label: "C", dx: 20, dy: -40 },
      { id: "e", label: "E", dx: 20, dy: 40 },
    ],
    defaultParams: {
      modelMode: "realistic",
      beta: 160,
      earlyV: 100,
      satCurrent: 1e-14,
      seriesRs: 1,
    },
    width: 80,
    height: 80,
  },
  pnp: {
    type: "pnp",
    name: "PNP BJT Transistor",
    shortName: "PNP BJT",
    prefix: "QP",
    category: "transistors",
    description: "Complementary PNP bipolar junction transistor for push-pull output stages and high-side drivers.",
    formula: "I_C ≈ β_F · I_B · (1 + |V_CE| / V_AF)",
    formulaLatex: String.raw`I_C \approx \beta_F I_B\!\left(1 + \frac{|V_{CE}|}{V_{AF}}\right)`,
    supportsModelMode: true,
    pins: [
      { id: "b", label: "B", dx: -40, dy: 0 },
      { id: "e", label: "E", dx: 20, dy: -40 },
      { id: "c", label: "C", dx: 20, dy: 40 },
    ],
    defaultParams: {
      modelMode: "realistic",
      beta: 140,
      earlyV: 80,
      satCurrent: 1e-14,
      seriesRs: 1,
    },
    width: 80,
    height: 80,
  },
  nmos: {
    type: "nmos",
    name: "N-Channel MOSFET",
    shortName: "NMOSFET",
    prefix: "M",
    category: "transistors",
    description: "Enhancement-mode NMOS for synchronous product detectors, phase demodulators, and switching.",
    formula: "I_D = ½ K_p (V_GS − V_to)²",
    formulaLatex: String.raw`I_D = \frac{1}{2} K_p (V_{GS} - V_{to})^2`,
    supportsModelMode: true,
    pins: [
      { id: "g", label: "G", dx: -40, dy: 0 },
      { id: "d", label: "D", dx: 20, dy: -40 },
      { id: "s", label: "S", dx: 20, dy: 40 },
    ],
    defaultParams: {
      modelMode: "realistic",
      vto: 0.8,
      kp: 0.2,
      seriesRs: 0.5,
    },
    width: 80,
    height: 80,
  },
  pmos: {
    type: "pmos",
    name: "P-Channel MOSFET",
    shortName: "PMOSFET",
    prefix: "MP",
    category: "transistors",
    description: "Enhancement-mode PMOS for CMOS inverters, high-side load switches, and complementary drivers.",
    formula: "I_D = ½ K_p (|V_GS| − |V_to|)²",
    formulaLatex: String.raw`I_D = \frac{1}{2} K_p (|V_{GS}| - |V_{to}|)^2`,
    supportsModelMode: true,
    pins: [
      { id: "g", label: "G", dx: -40, dy: 0 },
      { id: "s", label: "S", dx: 20, dy: -40 },
      { id: "d", label: "D", dx: 20, dy: 40 },
    ],
    defaultParams: {
      modelMode: "realistic",
      vto: 1.0,
      kp: 0.15,
      seriesRs: 0.6,
    },
    width: 80,
    height: 80,
  },
  opamp: {
    type: "opamp",
    name: "Op-Amp",
    shortName: "Op-Amp",
    prefix: "U",
    category: "transistors",
    description: "Operational amplifier. Ideal uses high gain and 0.1 Ω Zout; Realistic adds 75 Ω output impedance & finite bandwidth.",
    formula: "V_out = V_rail · tanh(A_ol · (V_+ − V_−) / V_rail)",
    formulaLatex: String.raw`V_{\text{out}} = V_{\text{rail}}\tanh\!\left(\frac{A_{ol}(V_+ - V_-)}{V_{\text{rail}}}\right)`,
    supportsModelMode: true,
    pins: [
      { id: "in_pos", label: "+", dx: -40, dy: -20 },
      { id: "in_neg", label: "-", dx: -40, dy: 20 },
      { id: "out", label: "OUT", dx: 40, dy: 0 },
    ],
    defaultParams: { modelMode: "ideal", gain: 100000, railVoltage: 15, seriesRs: 10, poleHz: 100000 },
    width: 80,
    height: 64,
  },
  comparator: {
    type: "comparator",
    name: "Voltage Comparator",
    shortName: "Comparator",
    prefix: "CMP",
    category: "transistors",
    description: "High-speed analog comparator swinging between V_low and V_high rails for PWM, zero-crossing, and thresholds.",
    formula: "V_out = V_+ > V_− ? V_high : V_low",
    formulaLatex: String.raw`V_{\text{out}} = \begin{cases} V_{\text{high}}, & V_+ > V_- \\ V_{\text{low}}, & V_+ \le V_- \end{cases}`,
    supportsModelMode: true,
    pins: [
      { id: "in_pos", label: "+", dx: -40, dy: -20 },
      { id: "in_neg", label: "-", dx: -40, dy: 20 },
      { id: "out", label: "OUT", dx: 40, dy: 0 },
    ],
    defaultParams: { modelMode: "ideal", railVoltage: 5, vLow: 0, seriesRs: 20 },
    width: 80,
    height: 64,
  },
  transformer: {
    type: "transformer",
    name: "Transformer",
    shortName: "Transformer",
    prefix: "T",
    category: "transistors",
    description: "Magnetically coupled 2-winding transformer with configurable turns ratio Ns/Np and coupling k.",
    formula: "V_s / V_p ≈ k · (N_s / N_p)",
    formulaLatex: String.raw`\frac{V_s}{V_p} \approx k\frac{N_s}{N_p},\quad M = k\sqrt{L_p L_s}`,
    supportsModelMode: true,
    pins: [
      { id: "p1", label: "P1", dx: -40, dy: -20 },
      { id: "p2", label: "P2", dx: -40, dy: 20 },
      { id: "s1", label: "S1", dx: 40, dy: -20 },
      { id: "s2", label: "S2", dx: 40, dy: 20 },
    ],
    defaultParams: { modelMode: "realistic", turnsRatio: 2, coupling: 0.999, inductance: 1.0, windingR: 0.2 },
    width: 80,
    height: 64,
  },
  ct_transformer: {
    type: "ct_transformer",
    name: "Center-Tap Transformer",
    shortName: "CT Xfmr",
    prefix: "TC",
    category: "transistors",
    description: "Split-secondary center-tapped transformer (S1–CT–S2) for balanced ring modulators and phase discriminators.",
    formula: "V_S1−CT = −V_S2−CT = N · V_p",
    formulaLatex: String.raw`V_{S1-\text{CT}} = -V_{S2-\text{CT}} = \frac{N_s}{N_p} V_p`,
    supportsModelMode: true,
    pins: [
      { id: "p1", label: "P1", dx: -40, dy: -20 },
      { id: "p2", label: "P2", dx: -40, dy: 20 },
      { id: "s1", label: "S1", dx: 40, dy: -40 },
      { id: "ct", label: "CT", dx: 40, dy: 0 },
      { id: "s2", label: "S2", dx: 40, dy: 40 },
    ],
    defaultParams: { modelMode: "realistic", turnsRatio: 1, coupling: 0.999, inductance: 5e-3, windingR: 0.5 },
    width: 80,
    height: 84,
  },
  voltmeter: {
    type: "voltmeter",
    name: "Voltmeter / DMM",
    shortName: "Voltmeter",
    prefix: "VM",
    category: "instruments",
    description: "High-impedance (10 MΩ) differential voltmeter displaying DC, AC RMS, Total RMS, and Vpp.",
    formulaLatex: String.raw`V_{\text{rms}} = \sqrt{\frac{1}{T}\int_0^T v^2(t)\,dt},\; \text{THD} = \frac{\sqrt{\sum_{k=2}^8 V_k^2}}{V_1}`,
    pins: [
      { id: "pos", label: "+", dx: -20, dy: 40 },
      { id: "neg", label: "-", dx: 20, dy: 40 },
    ],
    defaultParams: {},
    width: 60,
    height: 68,
  },
  ammeter: {
    type: "ammeter",
    name: "Ammeter",
    shortName: "Ammeter",
    prefix: "AM",
    category: "instruments",
    description: "Zero-drop inline current probe measuring instantaneous, DC mean, RMS current, and polarity.",
    formulaLatex: String.raw`I_{\text{rms}} = \sqrt{\frac{1}{T}\int_0^T i^2(t)\,dt}`,
    pins: [
      { id: "in", label: "IN", dx: -40, dy: 0 },
      { id: "out", label: "OUT", dx: 40, dy: 0 },
    ],
    defaultParams: {},
    width: 80,
    height: 48,
  },
  wattmeter: {
    type: "wattmeter",
    name: "Wattmeter",
    shortName: "Wattmeter",
    prefix: "WM",
    category: "instruments",
    description: "4-terminal active power meter measuring instantaneous P(t), real power P (W), apparent power S (VA), and PF.",
    formulaLatex: String.raw`P = \frac{1}{T}\int_0^T v i\,dt,\; S = V_{\text{rms}}I_{\text{rms}},\; Q = \pm\sqrt{S^2 - P^2}`,
    pins: [
      { id: "i_in", label: "I+", dx: -40, dy: -20 },
      { id: "i_out", label: "I-", dx: 40, dy: -20 },
      { id: "v_pos", label: "V+", dx: -40, dy: 20 },
      { id: "v_neg", label: "V-", dx: 40, dy: 20 },
    ],
    defaultParams: {},
    width: 80,
    height: 64,
  },
  freq_meter: {
    type: "freq_meter",
    name: "Frequency Counter / Meter",
    shortName: "Freq Meter",
    prefix: "FM",
    category: "instruments",
    description: "High-impedance (10 MΩ) frequency and period counter combining sub-sample zero-crossing interpolation and FFT carrier detection.",
    formulaLatex: String.raw`f = \frac{1}{T} = \frac{N_{\text{cross}}}{\Delta t},\quad f_{\text{peak}} = \arg\max_f |X(f)|`,
    pins: [
      { id: "pos", label: "+", dx: -20, dy: 40 },
      { id: "neg", label: "-", dx: 20, dy: 40 },
    ],
    defaultParams: {},
    width: 60,
    height: 68,
  },
  oscilloscope: {
    type: "oscilloscope",
    name: "2-Ch Oscilloscope",
    shortName: "Oscilloscope",
    prefix: "OSC",
    category: "instruments",
    description: "2-Channel virtual oscilloscope. Touch/click on the canvas to open the live waveform visual popup.",
    formulaLatex: String.raw`X_k = \sum_{n=0}^{N-1} w_n x_n e^{-j 2\pi k n / N}`,
    pins: [
      { id: "ch1", label: "CH1", dx: -40, dy: -20 },
      { id: "ch2", label: "CH2", dx: -40, dy: 20 },
      { id: "gnd", label: "GND", dx: 40, dy: 20 },
    ],
    defaultParams: {},
    width: 80,
    height: 64,
  },
};

export const PALETTE_CATEGORIES: ReadonlyArray<{
  id: ComponentCategory;
  title: string;
  types: readonly ComponentType[];
}> = [
  { id: "passive", title: "Passives, Relays & Fuses", types: ["resistor", "capacitor", "inductor", "potentiometer", "switch", "spdt_switch", "push_button", "relay", "fuse", "lamp"] },
  { id: "sources", title: "Sources & Reference", types: ["dc_source", "ac_source", "pulse_source", "mod_source", "noise_source", "dc_current", "ground", "junction"] },
  { id: "diodes", title: "Diodes & Opto", types: ["diode", "schottky", "zener", "led"] },
  { id: "transistors", title: "Active & Magnetics", types: ["npn", "pnp", "nmos", "pmos", "opamp", "comparator", "transformer", "ct_transformer"] },
  { id: "instruments", title: "Probes & Meters", types: ["voltmeter", "ammeter", "wattmeter", "freq_meter", "oscilloscope"] },
  { id: "comms", title: "RF & Digital Comms", types: ["bit_source", "digital_mod", "vco", "logic_gate", "d_flipflop", "antenna", "mic", "speaker", "rf_mixer", "coax_line", "crystal", "varactor"] },
];

export function snapToGrid(val: number): number {
  return Math.round(val / GRID_SIZE) * GRID_SIZE;
}

export function rotateOffset(dx: number, dy: number, rotation: 0 | 90 | 180 | 270): { dx: number; dy: number } {
  switch (rotation) {
    case 0:
      return { dx, dy };
    case 90:
      return { dx: -dy, dy: dx };
    case 180:
      return { dx: -dx, dy: -dy };
    case 270:
      return { dx: dy, dy: -dx };
  }
}

export function getComponentPinsWorld(comp: CircuitComponent): PinWorldPos[] {
  const def = COMPONENT_DEFS[comp.type];
  return def.pins.map(pin => {
    const r = rotateOffset(pin.dx, pin.dy, comp.rotation);
    return {
      componentId: comp.id,
      pinId: pin.id,
      label: pin.label,
      x: comp.x + r.dx,
      y: comp.y + r.dy,
    };
  });
}

export function formatEngineering(val: number, unit: string, decimals = 2): string {
  if (!Number.isFinite(val)) return `— ${unit}`;
  const abs = Math.abs(val);
  if (abs === 0) return `0.00 ${unit}`;
  if (abs >= 1e9) return `${(val / 1e9).toFixed(decimals)} G${unit}`;
  if (abs >= 1e6) return `${(val / 1e6).toFixed(decimals)} M${unit}`;
  if (abs >= 1e3) return `${(val / 1e3).toFixed(decimals)} k${unit}`;
  if (abs >= 1) return `${val.toFixed(decimals)} ${unit}`;
  if (abs >= 1e-3) return `${(val * 1e3).toFixed(decimals)} m${unit}`;
  if (abs >= 1e-6) return `${(val * 1e6).toFixed(decimals)} µ${unit}`;
  if (abs >= 1e-9) return `${(val * 1e9).toFixed(decimals)} n${unit}`;
  return `${(val * 1e12).toFixed(decimals)} p${unit}`;
}

export function applyModelModeDefaults(
  type: ComponentType,
  mode: ModelMode,
  current: ComponentParams,
): ComponentParams {
  const isIdeal = mode === "ideal";
  const next: ComponentParams = { ...current, modelMode: mode };
  switch (type) {
    case "dc_source":
      next.sourceImpedance = isIdeal ? 0 : 0.25;
      break;
    case "ac_source":
    case "pulse_source":
    case "mod_source":
    case "noise_source":
    case "bit_source":
    case "digital_mod":
    case "vco":
      next.sourceImpedance = isIdeal ? 0 : 50;
      break;
    case "logic_gate":
    case "d_flipflop":
      next.seriesRs = isIdeal ? 10 : 65;
      break;
    case "mic":
      next.sourceImpedance = isIdeal ? 0 : 600;
      break;
    case "antenna":
      next.lossR = isIdeal ? 0 : 2;
      break;
    case "speaker":
      next.inductance = isIdeal ? 0 : 0.5e-3;
      break;
    case "rf_mixer":
      next.seriesRs = isIdeal ? 1 : 50;
      break;
    case "coax_line":
      next.lossR = isIdeal ? 0 : 2.5;
      break;
    case "relay":
      next.inductance = isIdeal ? 1e-4 : 0.025;
      next.contactR = isIdeal ? 0.005 : 0.08;
      break;
    case "fuse":
      next.resistance = isIdeal ? 0.01 : 0.08;
      break;
    case "dc_current":
      next.leakageR = isIdeal ? 1e10 : 10000;
      break;
    case "resistor":
      next.esl = isIdeal ? 0 : 12e-9;
      next.capacitance = isIdeal ? 0 : 1e-12;
      break;
    case "capacitor":
      next.esr = isIdeal ? 0 : 0.08;
      next.esl = isIdeal ? 0 : 15e-9;
      next.leakageR = isIdeal ? 1e12 : 1e8;
      break;
    case "inductor":
      next.windingR = isIdeal ? 0.005 : 2.5;
      break;
    case "crystal":
      next.motionalR = isIdeal ? 0.5 : 18;
      next.shuntCp = isIdeal ? 0 : 5e-12;
      break;
    case "diode":
      next.satCurrent = isIdeal ? 1e-4 : 1e-12;
      next.emissionN = isIdeal ? 0.15 : 1.5;
      next.seriesRs = isIdeal ? 1e-3 : 0.5;
      next.cjo = isIdeal ? 0 : 2e-12;
      break;
    case "schottky":
      next.satCurrent = isIdeal ? 1e-3 : 2e-6;
      next.emissionN = isIdeal ? 0.15 : 1.05;
      next.seriesRs = isIdeal ? 1e-3 : 2.0;
      next.cjo = isIdeal ? 0 : 1e-12;
      break;
    case "zener":
      next.satCurrent = isIdeal ? 1e-5 : 1e-12;
      next.emissionN = isIdeal ? 0.2 : 1.4;
      next.seriesRs = isIdeal ? 1e-3 : 1.5;
      break;
    case "varactor":
      next.seriesRs = isIdeal ? 1e-3 : 1.5;
      next.satCurrent = isIdeal ? 1e-15 : 1e-14;
      break;
    case "npn":
    case "pnp":
      next.beta = isIdeal ? 1000 : 160;
      next.earlyV = isIdeal ? 1e6 : 100;
      next.seriesRs = isIdeal ? 0.01 : 5;
      break;
    case "nmos":
    case "pmos":
      next.vto = isIdeal ? 0.5 : 1.2;
      next.kp = isIdeal ? 1.0 : 0.2;
      next.seriesRs = isIdeal ? 0.01 : 0.8;
      break;
    case "opamp":
      next.gain = isIdeal ? 1e6 : 100000;
      next.seriesRs = isIdeal ? 0.1 : 75;
      next.poleHz = isIdeal ? 0 : 100000;
      break;
    case "comparator":
      next.seriesRs = isIdeal ? 0.5 : 80;
      break;
    case "transformer":
    case "ct_transformer":
      next.coupling = isIdeal ? 0.9999 : 0.995;
      next.windingR = isIdeal ? 0.01 : 0.5;
      break;
  }
  return next;
}

export function getInherentDetails(comp: CircuitComponent): Array<{ label: string; value: string }> {
  const p = comp.params;
  const rows: Array<{ label: string; value: string }> = [];
  const def = COMPONENT_DEFS[comp.type];
  if (def.supportsModelMode) {
    rows.push({ label: "Model", value: (p.modelMode ?? "ideal") === "ideal" ? "Ideal" : "Realistic" });
  }
  switch (comp.type) {
    case "dc_source":
      rows.push({ label: "EMF", value: `${(p.voltage ?? 9).toFixed(2)} V` });
      rows.push({ label: "Internal R_s", value: formatEngineering(p.sourceImpedance ?? 0, "Ω", 2) });
      break;
    case "ac_source":
      rows.push({ label: "Amplitude", value: `${(p.voltage ?? 10).toFixed(2)} Vpk` });
      rows.push({ label: "Frequency", value: formatEngineering(p.frequency ?? 100, "Hz", 1) });
      rows.push({ label: "Phase / DC", value: `${(p.phase ?? 0).toFixed(0)}° / ${(p.dcOffset ?? 0).toFixed(1)} V` });
      rows.push({ label: "Output Z_s", value: formatEngineering(p.sourceImpedance ?? 0, "Ω", 1) });
      break;
    case "pulse_source":
      rows.push({ label: "Waveform", value: (p.waveform ?? "square").toUpperCase() });
      rows.push({ label: "Levels", value: `${(p.vLow ?? 0).toFixed(1)} → ${(p.voltage ?? 5).toFixed(1)} V` });
      rows.push({ label: "Frequency / Duty", value: `${formatEngineering(p.frequency ?? 500, "Hz", 0)} / ${Math.round((p.dutyCycle ?? 0.5) * 100)}%` });
      rows.push({ label: "Output Z_s", value: formatEngineering(p.sourceImpedance ?? 0, "Ω", 1) });
      break;
    case "noise_source":
      rows.push({ label: "Spectrum", value: (p.noiseType ?? "white").toUpperCase() });
      rows.push({ label: "RMS / DC", value: `${(p.noiseRms ?? 0.5).toFixed(2)} Vrms / ${(p.dcOffset ?? 0).toFixed(1)} V` });
      rows.push({ label: "Bandwidth", value: formatEngineering(p.noiseBandwidth ?? 5000, "Hz", 1) });
      rows.push({ label: "Output Z_s", value: formatEngineering(p.sourceImpedance ?? 0, "Ω", 1) });
      break;
    case "dc_current":
      rows.push({ label: "Current", value: formatEngineering(p.current ?? 0.01, "A", 2) });
      rows.push({ label: "Shunt R_p", value: formatEngineering(p.leakageR ?? 1e9, "Ω", 1) });
      break;
    case "resistor":
      rows.push({ label: "Resistance", value: formatEngineering(p.resistance ?? 1000, "Ω", 2) });
      if ((p.esl ?? 0) > 0) rows.push({ label: "Parasitic ESL", value: formatEngineering(p.esl!, "H", 1) });
      if ((p.capacitance ?? 0) > 0) rows.push({ label: "Stray C_p", value: formatEngineering(p.capacitance!, "F", 1) });
      break;
    case "capacitor":
      rows.push({ label: "Capacitance", value: formatEngineering(p.capacitance ?? 1e-6, "F", 2) });
      rows.push({ label: "ESR / ESL", value: `${formatEngineering(p.esr ?? 0, "Ω", 2)} / ${formatEngineering(p.esl ?? 0, "H", 1)}` });
      break;
    case "inductor":
      rows.push({ label: "Inductance", value: formatEngineering(p.inductance ?? 0.1, "H", 2) });
      rows.push({ label: "Winding R_w", value: formatEngineering(p.windingR ?? 0.05, "Ω", 2) });
      break;
    case "crystal":
      rows.push({ label: "Motional L_m / C_m", value: `${formatEngineering(p.motionalL ?? 14e-3, "H", 1)} / ${formatEngineering(p.motionalC ?? 15e-9, "F", 1)}` });
      rows.push({ label: "Series R_m / Shunt C_p", value: `${formatEngineering(p.motionalR ?? 18, "Ω", 1)} / ${formatEngineering(p.shuntCp ?? 5e-12, "F", 1)}` });
      break;
    case "potentiometer":
      rows.push({ label: "Track R", value: formatEngineering(p.resistance ?? 10000, "Ω", 1) });
      rows.push({ label: "Wiper α", value: `${Math.round((p.wiper ?? 0.5) * 100)}%` });
      break;
    case "switch":
      rows.push({ label: "Contact", value: (p.closed ?? true) ? "Closed (1 mΩ)" : "Open (100 GΩ)" });
      break;
    case "spdt_switch":
      rows.push({ label: "Active Throw", value: (p.closed ?? true) ? "COM → A" : "COM → B" });
      break;
    case "lamp": {
      const vr = p.ratedVoltage ?? 12;
      const pr = Math.max(0.05, p.ratedPower ?? 1.5);
      rows.push({ label: "Rating", value: `${vr.toFixed(1)} V · ${pr.toFixed(2)} W` });
      rows.push({ label: "Filament R", value: formatEngineering((vr * vr) / pr, "Ω", 1) });
      break;
    }
    case "varactor":
      rows.push({ label: "C_j0 (0 V)", value: formatEngineering(p.cjo ?? 100e-9, "F", 2) });
      rows.push({ label: "V_j / Grading M", value: `${(p.vj ?? 0.7).toFixed(2)} V / ${(p.gradingM ?? 0.5).toFixed(2)}` });
      rows.push({ label: "Series R_s", value: formatEngineering(p.seriesRs ?? 0.5, "Ω", 2) });
      break;
    case "zener":
      rows.push({ label: "Breakdown B_V", value: `${(p.breakdownV ?? 5.1).toFixed(2)} V` });
      rows.push({ label: "Series R_s", value: formatEngineering(p.seriesRs ?? 1.5, "Ω", 2) });
      break;
    case "diode":
    case "schottky":
      rows.push({ label: "I_s / N", value: `${(p.satCurrent ?? 1e-12).toExponential(1)} A / ${(p.emissionN ?? 1.5).toFixed(2)}` });
      rows.push({ label: "R_s / C_j0", value: `${formatEngineering(p.seriesRs ?? 0.5, "Ω", 2)} / ${formatEngineering(p.cjo ?? 0, "F", 1)}` });
      break;
    case "npn":
    case "pnp":
      rows.push({ label: "Gain β_F / V_AF", value: `${Math.round(p.beta ?? 160)} / ${Math.round(p.earlyV ?? 100)} V` });
      rows.push({ label: "Terminal R", value: formatEngineering(p.seriesRs ?? 1, "Ω", 1) });
      break;
    case "nmos":
    case "pmos":
      rows.push({ label: "V_to / K_p", value: `${(p.vto ?? 0.8).toFixed(2)} V / ${(p.kp ?? 0.2).toFixed(2)} A/V²` });
      rows.push({ label: "R_D / R_S", value: formatEngineering(p.seriesRs ?? 0.5, "Ω", 2) });
      break;
    case "opamp":
      rows.push({ label: "Gain A_ol / Rails", value: `${Math.round(p.gain ?? 100000)} / ±${(p.railVoltage ?? 15).toFixed(0)} V` });
      rows.push({ label: "Z_out", value: formatEngineering(p.seriesRs ?? 10, "Ω", 1) });
      break;
    case "comparator":
      rows.push({ label: "Output Rails", value: `${(p.vLow ?? 0).toFixed(1)} V / +${(p.railVoltage ?? 5).toFixed(1)} V` });
      rows.push({ label: "Z_out", value: formatEngineering(p.seriesRs ?? 20, "Ω", 1) });
      break;
    case "mod_source":
      rows.push({ label: "Scheme", value: (p.modType ?? "am").toUpperCase().replace("_", "-") });
      rows.push({ label: "Carrier f_c", value: formatEngineering(p.frequency ?? 10000, "Hz", 1) });
      rows.push({ label: "Message f_m / Index", value: `${formatEngineering(p.modFrequency ?? 500, "Hz", 0)} / ${(p.modIndex ?? 0.7).toFixed(2)}` });
      rows.push({ label: "Output Z_s", value: formatEngineering(p.sourceImpedance ?? 0, "Ω", 1) });
      break;
    case "mic":
      rows.push({ label: "Input Mode", value: (p.micMode ?? "voice").toUpperCase() });
      rows.push({ label: "Sensitivity / f0", value: `${(p.voltage ?? 1.5).toFixed(2)} V / ${formatEngineering(p.frequency ?? 400, "Hz", 0)}` });
      if (p.micClipName) rows.push({ label: "Audio Clip", value: p.micClipName });
      rows.push({ label: "Impedance Z_mic", value: formatEngineering(p.sourceImpedance ?? 600, "Ω", 0) });
      break;
    case "antenna": {
      const rrad = Math.max(1, p.radiationR ?? 50);
      const rloss = Math.max(0, p.lossR ?? 2);
      rows.push({ label: "Role / Tuned f0", value: `${(p.antennaRole ?? "tx").toUpperCase()} · ${formatEngineering(p.frequency ?? 15000, "Hz", 1)}` });
      rows.push({ label: "R_rad / R_loss", value: `${formatEngineering(rrad, "Ω", 1)} / ${formatEngineering(rloss, "Ω", 1)}` });
      rows.push({ label: "Efficiency η", value: `${((rrad / (rrad + rloss)) * 100).toFixed(1)}%` });
      break;
    }
    case "speaker":
      rows.push({ label: "Impedance R_e", value: formatEngineering(p.resistance ?? 8, "Ω", 1) });
      rows.push({ label: "Voice Coil L_e", value: formatEngineering(p.inductance ?? 0.5e-3, "H", 2) });
      break;
    case "rf_mixer":
      rows.push({ label: "Gain K_mix", value: `${(p.gain ?? 0.5).toFixed(2)} V⁻¹` });
      rows.push({ label: "IF Output Z", value: formatEngineering(p.seriesRs ?? 5, "Ω", 1) });
      break;
    case "coax_line":
      rows.push({ label: "Char. Z0 / Delay Td", value: `${(p.characteristicZ ?? 50).toFixed(0)} Ω / ${formatEngineering(p.lineDelay ?? 12.5e-6, "s", 1)}` });
      rows.push({ label: "Loss R", value: formatEngineering(p.lossR ?? 0, "Ω", 2) });
      break;
    case "bit_source":
      rows.push({ label: "Line Code / Rate", value: `${(p.lineCode ?? "nrz").toUpperCase()} · ${formatEngineering(p.bitRate ?? 500, "bps", 0)}` });
      rows.push({ label: "Bit Pattern", value: (p.bitPattern || "10110010").slice(0, 16) });
      rows.push({ label: "Levels", value: `${(p.vLow ?? 0).toFixed(1)} → ${(p.voltage ?? 5).toFixed(1)} V` });
      break;
    case "digital_mod":
      rows.push({ label: "Keying Scheme", value: (p.digitalScheme ?? "ask").toUpperCase() });
      rows.push({ label: "Carrier f_c / Amp", value: `${formatEngineering(p.frequency ?? 10000, "Hz", 1)} / ${(p.voltage ?? 5).toFixed(1)} V` });
      if ((p.digitalScheme ?? "ask") === "bfsk") {
        rows.push({ label: "Deviation Δf", value: `±${formatEngineering(p.freqDev ?? 3000, "Hz", 0)}` });
      }
      rows.push({ label: "Logic Threshold", value: `${(p.vThreshold ?? 2.5).toFixed(2)} V` });
      break;
    case "vco":
      rows.push({ label: "Center Freq f_0", value: formatEngineering(p.frequency ?? 10000, "Hz", 1) });
      rows.push({ label: "Sensitivity K_v", value: `${(p.vcoGain ?? 1200).toFixed(0)} Hz/V` });
      rows.push({ label: "Output / Shape", value: `${(p.voltage ?? 5).toFixed(1)} V · ${(p.waveform ?? "sine").toUpperCase()}` });
      break;
    case "logic_gate":
      rows.push({ label: "Gate Function", value: (p.gateType ?? "xor").toUpperCase() });
      rows.push({ label: "Rails / Threshold", value: `${(p.vLow ?? 0).toFixed(1)}..${(p.voltage ?? 5).toFixed(1)} V (Vth ${(p.vThreshold ?? 2.5).toFixed(2)} V)` });
      break;
    case "d_flipflop":
      rows.push({ label: "Edge Trigger", value: "Rising Edge (CLK ↑)" });
      rows.push({ label: "Rails / Threshold", value: `${(p.vLow ?? 0).toFixed(1)}..${(p.voltage ?? 5).toFixed(1)} V (Vth ${(p.vThreshold ?? 2.5).toFixed(2)} V)` });
      break;
    case "push_button":
      rows.push({ label: "Plunger", value: (p.closed ?? false) ? "Pressed (Closed)" : "Released (Open)" });
      break;
    case "relay":
      rows.push({ label: "Coil R / L", value: `${formatEngineering(p.coilR ?? 120, "Ω", 0)} / ${formatEngineering(p.inductance ?? 0.025, "H", 1)}` });
      rows.push({ label: "Pull-in / Hyst", value: `${(p.pullInV ?? 6).toFixed(1)} V / ${(p.hysteresisV ?? 1.5).toFixed(1)} V` });
      break;
    case "fuse":
      rows.push({ label: "Rating / I²t", value: `${(p.ratedCurrent ?? 0.5).toFixed(2)} A / ${(p.i2tRating ?? 0.008).toExponential(1)} A²s` });
      rows.push({ label: "Cold R", value: formatEngineering(p.resistance ?? 0.08, "Ω", 2) });
      break;
    case "transformer":
    case "ct_transformer":
      rows.push({ label: "Turns Ratio / k", value: `1:${(p.turnsRatio ?? 1).toFixed(2)} / ${(p.coupling ?? 0.999).toFixed(3)}` });
      rows.push({ label: "L_p / Winding R", value: `${formatEngineering(p.inductance ?? 1, "H", 1)} / ${formatEngineering(p.windingR ?? 0.2, "Ω", 2)}` });
      break;
  }
  return rows;
}

export function createComponent(
  type: ComponentType,
  x: number,
  y: number,
  existing: readonly CircuitComponent[],
): CircuitComponent {
  const def = COMPONENT_DEFS[type];
  let idx = 1;
  const usedLabels = new Set(existing.map(c => c.params.label).filter(Boolean));
  while (usedLabels.has(`${def.prefix}${idx}`)) idx++;
  const id = `${type}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  return {
    id,
    type,
    x: snapToGrid(x),
    y: snapToGrid(y),
    rotation: 0,
    params: {
      ...def.defaultParams,
      label: `${def.prefix}${idx}`,
    },
  };
}

export interface PresetDefinition {
  id: string;
  name: string;
  group: "Core Electronics" | "Modulation & Demodulation" | "Digital Communications";
  summary: string;
  document: CircuitDocument;
}

export const CIRCUIT_PRESETS: readonly PresetDefinition[] = [
  {
    id: "rc-lowpass",
    name: "RC Low-Pass Filter",
    group: "Core Electronics",
    summary: "100 Hz sine wave through R = 1 kΩ and C = 1 µF (fc ≈ 159 Hz) with Ch1/Ch2 scope and DMM.",
    document: {
      version: 1,
      name: "RC Low-Pass Filter",
      components: [
        { id: "v_ac", type: "ac_source", x: 160, y: 240, rotation: 0, params: { label: "V1", modelMode: "ideal", voltage: 10, frequency: 100, phase: 0, dcOffset: 0, sourceImpedance: 0 } },
        { id: "gnd1", type: "ground", x: 160, y: 340, rotation: 0, params: { label: "GND1" } },
        { id: "am1", type: "ammeter", x: 260, y: 180, rotation: 0, params: { label: "AM1" } },
        { id: "r1", type: "resistor", x: 380, y: 180, rotation: 0, params: { label: "R1", modelMode: "ideal", resistance: 1000 } },
        { id: "c1", type: "capacitor", x: 500, y: 260, rotation: 90, params: { label: "C1", modelMode: "ideal", capacitance: 1e-6 } },
        { id: "vm1", type: "voltmeter", x: 600, y: 160, rotation: 0, params: { label: "VM1" } },
        { id: "osc1", type: "oscilloscope", x: 640, y: 280, rotation: 0, params: { label: "OSC1" } },
      ],
      wires: [
        { id: "w1", from: { componentId: "v_ac", pinId: "pos" }, to: { componentId: "am1", pinId: "in" } },
        { id: "w2", from: { componentId: "am1", pinId: "out" }, to: { componentId: "r1", pinId: "a" } },
        { id: "w3", from: { componentId: "r1", pinId: "b" }, to: { componentId: "c1", pinId: "a" } },
        { id: "w4", from: { componentId: "v_ac", pinId: "neg" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w5", from: { componentId: "c1", pinId: "b" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w6", from: { componentId: "vm1", pinId: "pos" }, to: { componentId: "c1", pinId: "a" } },
        { id: "w7", from: { componentId: "vm1", pinId: "neg" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w8", from: { componentId: "osc1", pinId: "ch1" }, to: { componentId: "v_ac", pinId: "pos" } },
        { id: "w9", from: { componentId: "osc1", pinId: "ch2" }, to: { componentId: "c1", pinId: "a" } },
        { id: "w10", from: { componentId: "osc1", pinId: "gnd" }, to: { componentId: "gnd1", pinId: "gnd" } },
      ],
    },
  },
  {
    id: "voltage-divider",
    name: "Voltage Divider & Potentiometer",
    group: "Core Electronics",
    summary: "12 V DC source feeding a toggle switch, R1 = 1 kΩ, and a 10 kΩ potentiometer with live DMM and Wattmeter.",
    document: {
      version: 1,
      name: "Voltage Divider & Potentiometer",
      components: [
        { id: "v_dc", type: "dc_source", x: 160, y: 240, rotation: 0, params: { label: "V1", modelMode: "ideal", voltage: 12 } },
        { id: "gnd1", type: "ground", x: 160, y: 340, rotation: 0, params: { label: "GND1" } },
        { id: "sw1", type: "switch", x: 260, y: 160, rotation: 0, params: { label: "SW1", closed: true } },
        { id: "wm1", type: "wattmeter", x: 380, y: 180, rotation: 0, params: { label: "WM1" } },
        { id: "r1", type: "resistor", x: 500, y: 200, rotation: 90, params: { label: "R1", modelMode: "ideal", resistance: 1000 } },
        { id: "pot1", type: "potentiometer", x: 500, y: 300, rotation: 90, params: { label: "POT1", resistance: 10000, wiper: 0.5 } },
        { id: "vm1", type: "voltmeter", x: 640, y: 220, rotation: 0, params: { label: "VM1" } },
      ],
      wires: [
        { id: "w1", from: { componentId: "v_dc", pinId: "pos" }, to: { componentId: "sw1", pinId: "a" } },
        { id: "w2", from: { componentId: "sw1", pinId: "b" }, to: { componentId: "wm1", pinId: "i_in" } },
        { id: "w3", from: { componentId: "wm1", pinId: "i_out" }, to: { componentId: "r1", pinId: "a" } },
        { id: "w4", from: { componentId: "wm1", pinId: "v_pos" }, to: { componentId: "r1", pinId: "a" } },
        { id: "w5", from: { componentId: "wm1", pinId: "v_neg" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w6", from: { componentId: "r1", pinId: "b" }, to: { componentId: "pot1", pinId: "a" } },
        { id: "w7", from: { componentId: "pot1", pinId: "b" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w8", from: { componentId: "v_dc", pinId: "neg" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w9", from: { componentId: "vm1", pinId: "pos" }, to: { componentId: "pot1", pinId: "w" } },
        { id: "w10", from: { componentId: "vm1", pinId: "neg" }, to: { componentId: "gnd1", pinId: "gnd" } },
      ],
    },
  },
  {
    id: "rlc-series",
    name: "RLC Series Resonance",
    group: "Core Electronics",
    summary: "500 Hz AC source driving R = 40 Ω, L = 100 mH, C = 1 µF near resonance (f0 ≈ 503 Hz) with Wattmeter & Scope.",
    document: {
      version: 1,
      name: "RLC Series Resonance",
      components: [
        { id: "v_ac", type: "ac_source", x: 160, y: 240, rotation: 0, params: { label: "V1", modelMode: "ideal", voltage: 10, frequency: 500, phase: 0, dcOffset: 0 } },
        { id: "gnd1", type: "ground", x: 160, y: 340, rotation: 0, params: { label: "GND1" } },
        { id: "wm1", type: "wattmeter", x: 260, y: 180, rotation: 0, params: { label: "WM1" } },
        { id: "r1", type: "resistor", x: 380, y: 160, rotation: 0, params: { label: "R1", modelMode: "ideal", resistance: 40 } },
        { id: "l1", type: "inductor", x: 480, y: 160, rotation: 0, params: { label: "L1", modelMode: "ideal", inductance: 0.1, windingR: 0.05 } },
        { id: "c1", type: "capacitor", x: 560, y: 240, rotation: 90, params: { label: "C1", modelMode: "ideal", capacitance: 1e-6 } },
        { id: "osc1", type: "oscilloscope", x: 660, y: 240, rotation: 0, params: { label: "OSC1" } },
      ],
      wires: [
        { id: "w1", from: { componentId: "v_ac", pinId: "pos" }, to: { componentId: "wm1", pinId: "i_in" } },
        { id: "w2", from: { componentId: "wm1", pinId: "i_out" }, to: { componentId: "r1", pinId: "a" } },
        { id: "w3", from: { componentId: "wm1", pinId: "v_pos" }, to: { componentId: "v_ac", pinId: "pos" } },
        { id: "w4", from: { componentId: "wm1", pinId: "v_neg" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w5", from: { componentId: "r1", pinId: "b" }, to: { componentId: "l1", pinId: "a" } },
        { id: "w6", from: { componentId: "l1", pinId: "b" }, to: { componentId: "c1", pinId: "a" } },
        { id: "w7", from: { componentId: "c1", pinId: "b" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w8", from: { componentId: "v_ac", pinId: "neg" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w9", from: { componentId: "osc1", pinId: "ch1" }, to: { componentId: "v_ac", pinId: "pos" } },
        { id: "w10", from: { componentId: "osc1", pinId: "ch2" }, to: { componentId: "c1", pinId: "a" } },
        { id: "w11", from: { componentId: "osc1", pinId: "gnd" }, to: { componentId: "gnd1", pinId: "gnd" } },
      ],
    },
  },
  {
    id: "transformer-rectifier",
    name: "Transformer & Rectifier LED Load",
    group: "Core Electronics",
    summary: "60 Hz AC step-up 1:2 transformer feeding a half-wave diode, red LED, 470 Ω load, ammeter, and scope.",
    document: {
      version: 1,
      name: "Transformer & Rectifier LED Load",
      components: [
        { id: "v_ac", type: "ac_source", x: 140, y: 240, rotation: 0, params: { label: "V1", modelMode: "ideal", voltage: 5, frequency: 60, phase: 0, dcOffset: 0 } },
        { id: "gnd1", type: "ground", x: 140, y: 340, rotation: 0, params: { label: "GND1" } },
        { id: "tr1", type: "transformer", x: 260, y: 240, rotation: 0, params: { label: "T1", modelMode: "realistic", turnsRatio: 2, coupling: 0.999, inductance: 1.0, windingR: 0.2 } },
        { id: "gnd2", type: "ground", x: 300, y: 340, rotation: 0, params: { label: "GND2" } },
        { id: "d1", type: "diode", x: 380, y: 180, rotation: 0, params: { label: "D1", modelMode: "realistic" } },
        { id: "led1", type: "led", x: 480, y: 180, rotation: 0, params: { label: "LED1", modelMode: "realistic", ledColor: "red" } },
        { id: "am1", type: "ammeter", x: 580, y: 180, rotation: 0, params: { label: "AM1" } },
        { id: "r_load", type: "resistor", x: 640, y: 260, rotation: 90, params: { label: "R1", modelMode: "ideal", resistance: 470 } },
        { id: "osc1", type: "oscilloscope", x: 440, y: 300, rotation: 0, params: { label: "OSC1" } },
      ],
      wires: [
        { id: "w1", from: { componentId: "v_ac", pinId: "pos" }, to: { componentId: "tr1", pinId: "p1" } },
        { id: "w2", from: { componentId: "v_ac", pinId: "neg" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w3", from: { componentId: "tr1", pinId: "p2" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w4", from: { componentId: "tr1", pinId: "s2" }, to: { componentId: "gnd2", pinId: "gnd" } },
        { id: "w5", from: { componentId: "tr1", pinId: "s1" }, to: { componentId: "d1", pinId: "a" } },
        { id: "w6", from: { componentId: "d1", pinId: "k" }, to: { componentId: "led1", pinId: "a" } },
        { id: "w7", from: { componentId: "led1", pinId: "k" }, to: { componentId: "am1", pinId: "in" } },
        { id: "w8", from: { componentId: "am1", pinId: "out" }, to: { componentId: "r_load", pinId: "a" } },
        { id: "w9", from: { componentId: "r_load", pinId: "b" }, to: { componentId: "gnd2", pinId: "gnd" } },
        { id: "w10", from: { componentId: "osc1", pinId: "ch1" }, to: { componentId: "tr1", pinId: "s1" } },
        { id: "w11", from: { componentId: "osc1", pinId: "ch2" }, to: { componentId: "r_load", pinId: "a" } },
        { id: "w12", from: { componentId: "osc1", pinId: "gnd" }, to: { componentId: "gnd2", pinId: "gnd" } },
      ],
    },
  },
  {
    id: "opamp-inverting",
    name: "Op-Amp Inverting Amplifier",
    group: "Core Electronics",
    summary: "2 V / 100 Hz input amplified by -Rf/Rin = -3.3× using an op-amp with ±15 V rails and 2-Ch scope.",
    document: {
      version: 1,
      name: "Op-Amp Inverting Amplifier",
      components: [
        { id: "v_ac", type: "ac_source", x: 140, y: 260, rotation: 0, params: { label: "V1", modelMode: "ideal", voltage: 2, frequency: 100, phase: 0, dcOffset: 0 } },
        { id: "gnd1", type: "ground", x: 140, y: 360, rotation: 0, params: { label: "GND1" } },
        { id: "r_in", type: "resistor", x: 260, y: 220, rotation: 0, params: { label: "Rin", modelMode: "ideal", resistance: 1000 } },
        { id: "r_fb", type: "resistor", x: 400, y: 120, rotation: 0, params: { label: "Rf", modelMode: "ideal", resistance: 3300 } },
        { id: "u1", type: "opamp", x: 400, y: 240, rotation: 0, params: { label: "U1", modelMode: "ideal", gain: 100000, railVoltage: 15, seriesRs: 10 } },
        { id: "gnd2", type: "ground", x: 320, y: 320, rotation: 0, params: { label: "GND2" } },
        { id: "r_load", type: "resistor", x: 520, y: 280, rotation: 90, params: { label: "RL", modelMode: "ideal", resistance: 2200 } },
        { id: "vm1", type: "voltmeter", x: 620, y: 160, rotation: 0, params: { label: "VM1" } },
        { id: "osc1", type: "oscilloscope", x: 640, y: 280, rotation: 0, params: { label: "OSC1" } },
      ],
      wires: [
        { id: "w1", from: { componentId: "v_ac", pinId: "pos" }, to: { componentId: "r_in", pinId: "a" } },
        { id: "w2", from: { componentId: "v_ac", pinId: "neg" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w3", from: { componentId: "r_in", pinId: "b" }, to: { componentId: "u1", pinId: "in_neg" } },
        { id: "w4", from: { componentId: "u1", pinId: "in_pos" }, to: { componentId: "gnd2", pinId: "gnd" } },
        { id: "w5", from: { componentId: "r_fb", pinId: "a" }, to: { componentId: "u1", pinId: "in_neg" } },
        { id: "w6", from: { componentId: "r_fb", pinId: "b" }, to: { componentId: "u1", pinId: "out" } },
        { id: "w7", from: { componentId: "u1", pinId: "out" }, to: { componentId: "r_load", pinId: "a" } },
        { id: "w8", from: { componentId: "r_load", pinId: "b" }, to: { componentId: "gnd2", pinId: "gnd" } },
        { id: "w9", from: { componentId: "vm1", pinId: "pos" }, to: { componentId: "u1", pinId: "out" } },
        { id: "w10", from: { componentId: "vm1", pinId: "neg" }, to: { componentId: "gnd2", pinId: "gnd" } },
        { id: "w11", from: { componentId: "osc1", pinId: "ch1" }, to: { componentId: "v_ac", pinId: "pos" } },
        { id: "w12", from: { componentId: "osc1", pinId: "ch2" }, to: { componentId: "u1", pinId: "out" } },
        { id: "w13", from: { componentId: "osc1", pinId: "gnd" }, to: { componentId: "gnd2", pinId: "gnd" } },
      ],
    },
  },

  // === MODULATION & DEMODULATION PRESETS (INDIVIDUAL CIRCUIT ELEMENTS) ===
  {
    id: "am-dsb-fc",
    name: "AM (DSB-FC) Modulator & Envelope Demodulator",
    group: "Modulation & Demodulation",
    summary: "10 kHz carrier & 500 Hz message modulated by an NPN BJT amplifier with LC tank, then recovered via a Schottky diode envelope detector (CH1: DSB-FC, CH2: Demodulated).",
    document: {
      version: 1,
      name: "AM (DSB-FC) Modulator & Envelope Demodulator",
      components: [
        { id: "vcc", type: "dc_source", x: 100, y: 120, rotation: 0, params: { label: "Vcc", modelMode: "ideal", voltage: 12 } },
        { id: "gnd1", type: "ground", x: 100, y: 420, rotation: 0, params: { label: "GND1" } },
        { id: "v_c", type: "ac_source", x: 100, y: 260, rotation: 0, params: { label: "Vc", modelMode: "ideal", voltage: 0.08, frequency: 10000, phase: 0, dcOffset: 0 } },
        { id: "c_b", type: "capacitor", x: 200, y: 220, rotation: 0, params: { label: "Cb", modelMode: "ideal", capacitance: 100e-9 } },
        { id: "r_b1", type: "resistor", x: 260, y: 140, rotation: 90, params: { label: "Rb1", modelMode: "ideal", resistance: 47000 } },
        { id: "r_b2", type: "resistor", x: 260, y: 320, rotation: 90, params: { label: "Rb2", modelMode: "ideal", resistance: 10000 } },
        { id: "q1", type: "npn", x: 340, y: 220, rotation: 0, params: { label: "Q1", modelMode: "realistic", beta: 160, earlyV: 100, satCurrent: 1e-14, seriesRs: 1 } },
        { id: "r_e", type: "resistor", x: 360, y: 340, rotation: 90, params: { label: "Re", modelMode: "ideal", resistance: 1000 } },
        { id: "v_m", type: "ac_source", x: 200, y: 360, rotation: 0, params: { label: "Vm", modelMode: "ideal", voltage: 2.5, frequency: 500, phase: 0, dcOffset: 0 } },
        { id: "c_m", type: "capacitor", x: 280, y: 380, rotation: 0, params: { label: "Cm", modelMode: "ideal", capacitance: 10e-6 } },
        { id: "l_t", type: "inductor", x: 440, y: 120, rotation: 90, params: { label: "Lt", modelMode: "ideal", inductance: 2.5e-3, windingR: 0.05 } },
        { id: "c_t", type: "capacitor", x: 500, y: 120, rotation: 90, params: { label: "Ct", modelMode: "ideal", capacitance: 100e-9 } },
        { id: "r_t", type: "resistor", x: 560, y: 120, rotation: 90, params: { label: "Rt", modelMode: "ideal", resistance: 2200 } },
        { id: "c_out", type: "capacitor", x: 560, y: 220, rotation: 0, params: { label: "Cout", modelMode: "ideal", capacitance: 100e-9 } },
        { id: "r_am", type: "resistor", x: 620, y: 300, rotation: 90, params: { label: "Ram", modelMode: "ideal", resistance: 4700 } },
        { id: "d_det", type: "schottky", x: 680, y: 220, rotation: 0, params: { label: "Ddet", modelMode: "realistic", satCurrent: 2e-6, emissionN: 1.08, seriesRs: 3 } },
        { id: "c_env", type: "capacitor", x: 760, y: 300, rotation: 90, params: { label: "Cenv", modelMode: "ideal", capacitance: 22e-9 } },
        { id: "r_env", type: "resistor", x: 840, y: 300, rotation: 90, params: { label: "Renv", modelMode: "ideal", resistance: 10000 } },
        { id: "vm1", type: "voltmeter", x: 840, y: 140, rotation: 0, params: { label: "VM1" } },
        { id: "osc1", type: "oscilloscope", x: 740, y: 140, rotation: 0, params: { label: "OSC1" } },
      ],
      wires: [
        { id: "w1", from: { componentId: "vcc", pinId: "neg" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w2", from: { componentId: "v_c", pinId: "neg" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w3", from: { componentId: "v_m", pinId: "neg" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w4", from: { componentId: "v_c", pinId: "pos" }, to: { componentId: "c_b", pinId: "a" } },
        { id: "w5", from: { componentId: "c_b", pinId: "b" }, to: { componentId: "q1", pinId: "b" } },
        { id: "w6", from: { componentId: "vcc", pinId: "pos" }, to: { componentId: "r_b1", pinId: "a" } },
        { id: "w7", from: { componentId: "r_b1", pinId: "b" }, to: { componentId: "q1", pinId: "b" } },
        { id: "w8", from: { componentId: "q1", pinId: "b" }, to: { componentId: "r_b2", pinId: "a" } },
        { id: "w9", from: { componentId: "r_b2", pinId: "b" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w10", from: { componentId: "q1", pinId: "e" }, to: { componentId: "r_e", pinId: "a" } },
        { id: "w11", from: { componentId: "r_e", pinId: "b" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w12", from: { componentId: "v_m", pinId: "pos" }, to: { componentId: "c_m", pinId: "a" } },
        { id: "w13", from: { componentId: "c_m", pinId: "b" }, to: { componentId: "q1", pinId: "e" } },
        { id: "w14", from: { componentId: "vcc", pinId: "pos" }, to: { componentId: "l_t", pinId: "a" } },
        { id: "w15", from: { componentId: "vcc", pinId: "pos" }, to: { componentId: "c_t", pinId: "a" } },
        { id: "w16", from: { componentId: "vcc", pinId: "pos" }, to: { componentId: "r_t", pinId: "a" } },
        { id: "w17", from: { componentId: "l_t", pinId: "b" }, to: { componentId: "q1", pinId: "c" } },
        { id: "w18", from: { componentId: "c_t", pinId: "b" }, to: { componentId: "q1", pinId: "c" } },
        { id: "w19", from: { componentId: "r_t", pinId: "b" }, to: { componentId: "q1", pinId: "c" } },
        { id: "w20", from: { componentId: "q1", pinId: "c" }, to: { componentId: "c_out", pinId: "a" } },
        { id: "w21", from: { componentId: "c_out", pinId: "b" }, to: { componentId: "r_am", pinId: "a" } },
        { id: "w22", from: { componentId: "r_am", pinId: "b" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w23", from: { componentId: "c_out", pinId: "b" }, to: { componentId: "d_det", pinId: "a" } },
        { id: "w24", from: { componentId: "d_det", pinId: "k" }, to: { componentId: "c_env", pinId: "a" } },
        { id: "w25", from: { componentId: "c_env", pinId: "b" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w26", from: { componentId: "d_det", pinId: "k" }, to: { componentId: "r_env", pinId: "a" } },
        { id: "w27", from: { componentId: "r_env", pinId: "b" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w28", from: { componentId: "vm1", pinId: "pos" }, to: { componentId: "d_det", pinId: "k" } },
        { id: "w29", from: { componentId: "vm1", pinId: "neg" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w30", from: { componentId: "osc1", pinId: "ch1" }, to: { componentId: "c_out", pinId: "b" } },
        { id: "w31", from: { componentId: "osc1", pinId: "ch2" }, to: { componentId: "d_det", pinId: "k" } },
        { id: "w32", from: { componentId: "osc1", pinId: "gnd" }, to: { componentId: "gnd1", pinId: "gnd" } },
      ],
    },
  },
  {
    id: "am-dsb-sc",
    name: "AM (DSB-SC) Balanced Ring & Product Demodulator",
    group: "Modulation & Demodulation",
    summary: "Center-tapped transformer + Cowan diode balanced modulator suppresses the 10 kHz carrier; NMOS chopper + RC LPF synchronously recovers 400 Hz audio (CH1: DSB-SC, CH2: Demodulated).",
    document: {
      version: 1,
      name: "AM (DSB-SC) Balanced Ring & Product Demodulator",
      components: [
        { id: "v_c", type: "ac_source", x: 120, y: 200, rotation: 0, params: { label: "Vc", modelMode: "ideal", voltage: 4, frequency: 10000, phase: 0, dcOffset: 0 } },
        { id: "v_m", type: "ac_source", x: 120, y: 340, rotation: 0, params: { label: "Vm", modelMode: "ideal", voltage: 1.5, frequency: 400, phase: 0, dcOffset: 0 } },
        { id: "gnd1", type: "ground", x: 120, y: 420, rotation: 0, params: { label: "GND1" } },
        { id: "tc1", type: "ct_transformer", x: 260, y: 220, rotation: 0, params: { label: "T1", modelMode: "realistic", turnsRatio: 1, coupling: 0.999, inductance: 5e-3, windingR: 0.5 } },
        { id: "r_m", type: "resistor", x: 220, y: 340, rotation: 0, params: { label: "Rm", modelMode: "ideal", resistance: 220 } },
        { id: "d1", type: "schottky", x: 380, y: 180, rotation: 0, params: { label: "D1", modelMode: "realistic", satCurrent: 1e-6, emissionN: 1.1, seriesRs: 1 } },
        { id: "d2", type: "schottky", x: 380, y: 260, rotation: 0, params: { label: "D2", modelMode: "realistic", satCurrent: 1e-6, emissionN: 1.1, seriesRs: 1 } },
        { id: "r_dsb", type: "resistor", x: 460, y: 300, rotation: 90, params: { label: "Rdsb", modelMode: "ideal", resistance: 1000 } },
        { id: "r_pd", type: "resistor", x: 540, y: 200, rotation: 0, params: { label: "Rpd", modelMode: "ideal", resistance: 220 } },
        { id: "m1", type: "nmos", x: 640, y: 220, rotation: 0, params: { label: "M1", modelMode: "realistic", vto: 0.8, kp: 0.2, seriesRs: 0.5 } },
        { id: "c_lpf", type: "capacitor", x: 740, y: 280, rotation: 90, params: { label: "Clpf", modelMode: "ideal", capacitance: 100e-9 } },
        { id: "r_lpf", type: "resistor", x: 820, y: 280, rotation: 90, params: { label: "Rlpf", modelMode: "ideal", resistance: 4700 } },
        { id: "osc1", type: "oscilloscope", x: 760, y: 140, rotation: 0, params: { label: "OSC1" } },
      ],
      wires: [
        { id: "w1", from: { componentId: "v_c", pinId: "pos" }, to: { componentId: "tc1", pinId: "p1" } },
        { id: "w2", from: { componentId: "v_c", pinId: "neg" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w3", from: { componentId: "tc1", pinId: "p2" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w4", from: { componentId: "v_m", pinId: "neg" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w5", from: { componentId: "v_m", pinId: "pos" }, to: { componentId: "r_m", pinId: "a" } },
        { id: "w6", from: { componentId: "r_m", pinId: "b" }, to: { componentId: "tc1", pinId: "ct" } },
        { id: "w7", from: { componentId: "tc1", pinId: "s1" }, to: { componentId: "d1", pinId: "a" } },
        { id: "w8", from: { componentId: "tc1", pinId: "s2" }, to: { componentId: "d2", pinId: "a" } },
        { id: "w9", from: { componentId: "d1", pinId: "k" }, to: { componentId: "r_dsb", pinId: "a" } },
        { id: "w10", from: { componentId: "d2", pinId: "k" }, to: { componentId: "r_dsb", pinId: "a" } },
        { id: "w11", from: { componentId: "r_dsb", pinId: "b" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w12", from: { componentId: "r_dsb", pinId: "a" }, to: { componentId: "r_pd", pinId: "a" } },
        { id: "w13", from: { componentId: "r_pd", pinId: "b" }, to: { componentId: "m1", pinId: "d" } },
        { id: "w14", from: { componentId: "m1", pinId: "g" }, to: { componentId: "v_c", pinId: "pos" } },
        { id: "w15", from: { componentId: "m1", pinId: "s" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w16", from: { componentId: "m1", pinId: "d" }, to: { componentId: "c_lpf", pinId: "a" } },
        { id: "w17", from: { componentId: "c_lpf", pinId: "b" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w18", from: { componentId: "m1", pinId: "d" }, to: { componentId: "r_lpf", pinId: "a" } },
        { id: "w19", from: { componentId: "r_lpf", pinId: "b" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w20", from: { componentId: "osc1", pinId: "ch1" }, to: { componentId: "r_dsb", pinId: "a" } },
        { id: "w21", from: { componentId: "osc1", pinId: "ch2" }, to: { componentId: "m1", pinId: "d" } },
        { id: "w22", from: { componentId: "osc1", pinId: "gnd" }, to: { componentId: "gnd1", pinId: "gnd" } },
      ],
    },
  },
  {
    id: "ssb-filter",
    name: "SSB (Crystal Filter) Modulator & Product Demodulator",
    group: "Modulation & Demodulation",
    summary: "Balanced DSB-SC modulator into a 11 kHz Quartz Crystal USB bandpass filter followed by a synchronous NMOS product detector (CH1: Filtered SSB, CH2: Demodulated).",
    document: {
      version: 1,
      name: "SSB (Crystal Filter) Modulator & Product Demodulator",
      components: [
        { id: "v_c", type: "ac_source", x: 100, y: 200, rotation: 0, params: { label: "Vc", modelMode: "ideal", voltage: 5, frequency: 10000, phase: 0, dcOffset: 0 } },
        { id: "v_m", type: "ac_source", x: 100, y: 340, rotation: 0, params: { label: "Vm", modelMode: "ideal", voltage: 2, frequency: 1000, phase: 0, dcOffset: 0 } },
        { id: "gnd1", type: "ground", x: 100, y: 420, rotation: 0, params: { label: "GND1" } },
        { id: "tc1", type: "ct_transformer", x: 220, y: 220, rotation: 0, params: { label: "T1", modelMode: "realistic", turnsRatio: 1, coupling: 0.999, inductance: 5e-3, windingR: 0.5 } },
        { id: "r_m", type: "resistor", x: 180, y: 340, rotation: 0, params: { label: "Rm", modelMode: "ideal", resistance: 220 } },
        { id: "d1", type: "schottky", x: 320, y: 180, rotation: 0, params: { label: "D1", modelMode: "realistic", satCurrent: 1e-6, emissionN: 1.1, seriesRs: 1 } },
        { id: "d2", type: "schottky", x: 320, y: 260, rotation: 0, params: { label: "D2", modelMode: "realistic", satCurrent: 1e-6, emissionN: 1.1, seriesRs: 1 } },
        { id: "r_dsb", type: "resistor", x: 380, y: 300, rotation: 90, params: { label: "Rdsb", modelMode: "ideal", resistance: 1000 } },
        { id: "c_dc", type: "capacitor", x: 440, y: 200, rotation: 0, params: { label: "Cdc", modelMode: "ideal", capacitance: 1e-6 } },
        { id: "y1", type: "crystal", x: 540, y: 200, rotation: 0, params: { label: "Y1", modelMode: "realistic", motionalL: 14e-3, motionalC: 15e-9, motionalR: 18, shuntCp: 5e-12 } },
        { id: "l_p", type: "inductor", x: 620, y: 280, rotation: 90, params: { label: "Lp", modelMode: "ideal", inductance: 2.1e-3, windingR: 0.05 } },
        { id: "c_p", type: "capacitor", x: 680, y: 280, rotation: 90, params: { label: "Cp", modelMode: "ideal", capacitance: 100e-9 } },
        { id: "r_ssb", type: "resistor", x: 740, y: 280, rotation: 90, params: { label: "Rssb", modelMode: "ideal", resistance: 2200 } },
        { id: "r_pd", type: "resistor", x: 740, y: 180, rotation: 0, params: { label: "Rpd", modelMode: "ideal", resistance: 220 } },
        { id: "m1", type: "nmos", x: 840, y: 200, rotation: 0, params: { label: "M1", modelMode: "realistic", vto: 0.8, kp: 0.2, seriesRs: 0.5 } },
        { id: "c_lpf", type: "capacitor", x: 920, y: 280, rotation: 90, params: { label: "Clpf", modelMode: "ideal", capacitance: 47e-9 } },
        { id: "r_lpf", type: "resistor", x: 980, y: 280, rotation: 90, params: { label: "Rlpf", modelMode: "ideal", resistance: 4700 } },
        { id: "osc1", type: "oscilloscope", x: 900, y: 120, rotation: 0, params: { label: "OSC1" } },
      ],
      wires: [
        { id: "w1", from: { componentId: "v_c", pinId: "pos" }, to: { componentId: "tc1", pinId: "p1" } },
        { id: "w2", from: { componentId: "v_c", pinId: "neg" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w3", from: { componentId: "tc1", pinId: "p2" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w4", from: { componentId: "v_m", pinId: "neg" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w5", from: { componentId: "v_m", pinId: "pos" }, to: { componentId: "r_m", pinId: "a" } },
        { id: "w6", from: { componentId: "r_m", pinId: "b" }, to: { componentId: "tc1", pinId: "ct" } },
        { id: "w7", from: { componentId: "tc1", pinId: "s1" }, to: { componentId: "d1", pinId: "a" } },
        { id: "w8", from: { componentId: "tc1", pinId: "s2" }, to: { componentId: "d2", pinId: "a" } },
        { id: "w9", from: { componentId: "d1", pinId: "k" }, to: { componentId: "r_dsb", pinId: "a" } },
        { id: "w10", from: { componentId: "d2", pinId: "k" }, to: { componentId: "r_dsb", pinId: "a" } },
        { id: "w11", from: { componentId: "r_dsb", pinId: "b" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w12", from: { componentId: "r_dsb", pinId: "a" }, to: { componentId: "c_dc", pinId: "a" } },
        { id: "w13", from: { componentId: "c_dc", pinId: "b" }, to: { componentId: "y1", pinId: "a" } },
        { id: "w14", from: { componentId: "y1", pinId: "b" }, to: { componentId: "l_p", pinId: "a" } },
        { id: "w15", from: { componentId: "y1", pinId: "b" }, to: { componentId: "c_p", pinId: "a" } },
        { id: "w16", from: { componentId: "y1", pinId: "b" }, to: { componentId: "r_ssb", pinId: "a" } },
        { id: "w17", from: { componentId: "l_p", pinId: "b" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w18", from: { componentId: "c_p", pinId: "b" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w19", from: { componentId: "r_ssb", pinId: "b" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w20", from: { componentId: "y1", pinId: "b" }, to: { componentId: "r_pd", pinId: "a" } },
        { id: "w21", from: { componentId: "r_pd", pinId: "b" }, to: { componentId: "m1", pinId: "d" } },
        { id: "w22", from: { componentId: "m1", pinId: "g" }, to: { componentId: "v_c", pinId: "pos" } },
        { id: "w23", from: { componentId: "m1", pinId: "s" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w24", from: { componentId: "m1", pinId: "d" }, to: { componentId: "c_lpf", pinId: "a" } },
        { id: "w25", from: { componentId: "c_lpf", pinId: "b" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w26", from: { componentId: "m1", pinId: "d" }, to: { componentId: "r_lpf", pinId: "a" } },
        { id: "w27", from: { componentId: "r_lpf", pinId: "b" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w28", from: { componentId: "osc1", pinId: "ch1" }, to: { componentId: "y1", pinId: "b" } },
        { id: "w29", from: { componentId: "osc1", pinId: "ch2" }, to: { componentId: "m1", pinId: "d" } },
        { id: "w30", from: { componentId: "osc1", pinId: "gnd" }, to: { componentId: "gnd1", pinId: "gnd" } },
      ],
    },
  },
  {
    id: "vsb-filter",
    name: "VSB (Vestigial Sideband) Modulator & Envelope Demodulator",
    group: "Modulation & Demodulation",
    summary: "NPN BJT AM modulator feeds an asymmetric LC vestigial shaping network passing carrier + upper sideband, followed by a Schottky envelope detector (CH1: VSB, CH2: Demodulated).",
    document: {
      version: 1,
      name: "VSB (Vestigial Sideband) Modulator & Envelope Demodulator",
      components: [
        { id: "vcc", type: "dc_source", x: 100, y: 120, rotation: 0, params: { label: "Vcc", modelMode: "ideal", voltage: 12 } },
        { id: "gnd1", type: "ground", x: 100, y: 420, rotation: 0, params: { label: "GND1" } },
        { id: "v_c", type: "ac_source", x: 100, y: 260, rotation: 0, params: { label: "Vc", modelMode: "ideal", voltage: 0.08, frequency: 10000, phase: 0, dcOffset: 0 } },
        { id: "c_b", type: "capacitor", x: 180, y: 220, rotation: 0, params: { label: "Cb", modelMode: "ideal", capacitance: 100e-9 } },
        { id: "r_b1", type: "resistor", x: 240, y: 140, rotation: 90, params: { label: "Rb1", modelMode: "ideal", resistance: 47000 } },
        { id: "r_b2", type: "resistor", x: 240, y: 320, rotation: 90, params: { label: "Rb2", modelMode: "ideal", resistance: 10000 } },
        { id: "q1", type: "npn", x: 320, y: 220, rotation: 0, params: { label: "Q1", modelMode: "realistic", beta: 160, earlyV: 100, satCurrent: 1e-14, seriesRs: 1 } },
        { id: "r_e", type: "resistor", x: 340, y: 340, rotation: 90, params: { label: "Re", modelMode: "ideal", resistance: 1000 } },
        { id: "v_m", type: "ac_source", x: 180, y: 360, rotation: 0, params: { label: "Vm", modelMode: "ideal", voltage: 2.5, frequency: 1000, phase: 0, dcOffset: 0 } },
        { id: "c_m", type: "capacitor", x: 260, y: 380, rotation: 0, params: { label: "Cm", modelMode: "ideal", capacitance: 10e-6 } },
        { id: "r_c", type: "resistor", x: 400, y: 120, rotation: 90, params: { label: "Rc", modelMode: "ideal", resistance: 1500 } },
        { id: "c_v1", type: "capacitor", x: 480, y: 200, rotation: 0, params: { label: "Cvsb1", modelMode: "ideal", capacitance: 10e-9 } },
        { id: "c_v2", type: "capacitor", x: 540, y: 280, rotation: 90, params: { label: "Cvsb2", modelMode: "ideal", capacitance: 12e-9 } },
        { id: "l_v1", type: "inductor", x: 600, y: 200, rotation: 0, params: { label: "Lvsb", modelMode: "ideal", inductance: 18e-3, windingR: 0.05 } },
        { id: "r_v", type: "resistor", x: 660, y: 280, rotation: 90, params: { label: "Rvsb", modelMode: "ideal", resistance: 2200 } },
        { id: "d_det", type: "schottky", x: 740, y: 200, rotation: 0, params: { label: "Ddet", modelMode: "realistic", satCurrent: 2e-6, emissionN: 1.05, seriesRs: 3 } },
        { id: "c_env", type: "capacitor", x: 820, y: 280, rotation: 90, params: { label: "Cenv", modelMode: "ideal", capacitance: 22e-9 } },
        { id: "r_env", type: "resistor", x: 880, y: 280, rotation: 90, params: { label: "Renv", modelMode: "ideal", resistance: 10000 } },
        { id: "osc1", type: "oscilloscope", x: 820, y: 120, rotation: 0, params: { label: "OSC1" } },
      ],
      wires: [
        { id: "w1", from: { componentId: "vcc", pinId: "neg" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w2", from: { componentId: "v_c", pinId: "neg" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w3", from: { componentId: "v_m", pinId: "neg" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w4", from: { componentId: "v_c", pinId: "pos" }, to: { componentId: "c_b", pinId: "a" } },
        { id: "w5", from: { componentId: "c_b", pinId: "b" }, to: { componentId: "q1", pinId: "b" } },
        { id: "w6", from: { componentId: "vcc", pinId: "pos" }, to: { componentId: "r_b1", pinId: "a" } },
        { id: "w7", from: { componentId: "r_b1", pinId: "b" }, to: { componentId: "q1", pinId: "b" } },
        { id: "w8", from: { componentId: "q1", pinId: "b" }, to: { componentId: "r_b2", pinId: "a" } },
        { id: "w9", from: { componentId: "r_b2", pinId: "b" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w10", from: { componentId: "q1", pinId: "e" }, to: { componentId: "r_e", pinId: "a" } },
        { id: "w11", from: { componentId: "r_e", pinId: "b" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w12", from: { componentId: "v_m", pinId: "pos" }, to: { componentId: "c_m", pinId: "a" } },
        { id: "w13", from: { componentId: "c_m", pinId: "b" }, to: { componentId: "q1", pinId: "e" } },
        { id: "w14", from: { componentId: "vcc", pinId: "pos" }, to: { componentId: "r_c", pinId: "a" } },
        { id: "w15", from: { componentId: "r_c", pinId: "b" }, to: { componentId: "q1", pinId: "c" } },
        { id: "w16", from: { componentId: "q1", pinId: "c" }, to: { componentId: "c_v1", pinId: "a" } },
        { id: "w17", from: { componentId: "c_v1", pinId: "b" }, to: { componentId: "l_v1", pinId: "a" } },
        { id: "w18", from: { componentId: "c_v1", pinId: "b" }, to: { componentId: "c_v2", pinId: "a" } },
        { id: "w19", from: { componentId: "c_v2", pinId: "b" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w20", from: { componentId: "l_v1", pinId: "b" }, to: { componentId: "r_v", pinId: "a" } },
        { id: "w21", from: { componentId: "r_v", pinId: "b" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w22", from: { componentId: "l_v1", pinId: "b" }, to: { componentId: "d_det", pinId: "a" } },
        { id: "w23", from: { componentId: "d_det", pinId: "k" }, to: { componentId: "c_env", pinId: "a" } },
        { id: "w24", from: { componentId: "c_env", pinId: "b" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w25", from: { componentId: "d_det", pinId: "k" }, to: { componentId: "r_env", pinId: "a" } },
        { id: "w26", from: { componentId: "r_env", pinId: "b" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w27", from: { componentId: "osc1", pinId: "ch1" }, to: { componentId: "l_v1", pinId: "b" } },
        { id: "w28", from: { componentId: "osc1", pinId: "ch2" }, to: { componentId: "d_det", pinId: "k" } },
        { id: "w29", from: { componentId: "osc1", pinId: "gnd" }, to: { componentId: "gnd1", pinId: "gnd" } },
      ],
    },
  },
  {
    id: "fm-varactor",
    name: "FM Modulator (Varactor Tank) & Slope Demodulator",
    group: "Modulation & Demodulation",
    summary: "400 Hz audio varies Varactor Diode DV1 junction capacitance across an LC tank at 12 kHz; a detuned LC slope tank + Schottky envelope detector demodulates FM back to baseband (CH1: FM, CH2: Demodulated).",
    document: {
      version: 1,
      name: "FM Modulator (Varactor Tank) & Slope Demodulator",
      components: [
        { id: "v_c", type: "ac_source", x: 100, y: 200, rotation: 0, params: { label: "Vc", modelMode: "ideal", voltage: 2, frequency: 12000, phase: 0, dcOffset: 0 } },
        { id: "gnd1", type: "ground", x: 100, y: 400, rotation: 0, params: { label: "GND1" } },
        { id: "r_src", type: "resistor", x: 200, y: 160, rotation: 0, params: { label: "Rsrc", modelMode: "ideal", resistance: 150 } },
        { id: "l_mod", type: "inductor", x: 300, y: 160, rotation: 0, params: { label: "Lmod", modelMode: "ideal", inductance: 1.2e-3, windingR: 0.05 } },
        { id: "c_dc", type: "capacitor", x: 400, y: 160, rotation: 0, params: { label: "Cdc", modelMode: "ideal", capacitance: 1e-6 } },
        { id: "dv1", type: "varactor", x: 460, y: 260, rotation: 270, params: { label: "DV1", modelMode: "realistic", cjo: 800e-12, vj: 0.7, gradingM: 0.5, seriesRs: 1, satCurrent: 1e-14 } },
        { id: "v_b", type: "dc_source", x: 200, y: 280, rotation: 0, params: { label: "Vbias", modelMode: "ideal", voltage: 3.5 } },
        { id: "r_b", type: "resistor", x: 300, y: 260, rotation: 0, params: { label: "Rb", modelMode: "ideal", resistance: 22000 } },
        { id: "v_m", type: "ac_source", x: 200, y: 380, rotation: 0, params: { label: "Vm", modelMode: "ideal", voltage: 2, frequency: 400, phase: 0, dcOffset: 0 } },
        { id: "c_m", type: "capacitor", x: 320, y: 340, rotation: 0, params: { label: "Cm", modelMode: "ideal", capacitance: 4.7e-6 } },
        { id: "r_tx", type: "resistor", x: 260, y: 240, rotation: 90, params: { label: "Rtx", modelMode: "ideal", resistance: 2200 } },
        { id: "c_coup", type: "capacitor", x: 540, y: 160, rotation: 0, params: { label: "Ccoup", modelMode: "ideal", capacitance: 47e-9 } },
        { id: "l_slp", type: "inductor", x: 600, y: 260, rotation: 90, params: { label: "Lslope", modelMode: "ideal", inductance: 1.3e-3, windingR: 0.05 } },
        { id: "c_slp", type: "capacitor", x: 660, y: 260, rotation: 90, params: { label: "Cslope", modelMode: "ideal", capacitance: 100e-9 } },
        { id: "r_slp", type: "resistor", x: 720, y: 260, rotation: 90, params: { label: "Rslope", modelMode: "ideal", resistance: 3300 } },
        { id: "d_det", type: "schottky", x: 780, y: 160, rotation: 0, params: { label: "Ddet", modelMode: "realistic", satCurrent: 2e-6, emissionN: 1.1, seriesRs: 5 } },
        { id: "c_env", type: "capacitor", x: 860, y: 260, rotation: 90, params: { label: "Cenv", modelMode: "ideal", capacitance: 33e-9 } },
        { id: "r_env", type: "resistor", x: 920, y: 260, rotation: 90, params: { label: "Renv", modelMode: "ideal", resistance: 10000 } },
        { id: "osc1", type: "oscilloscope", x: 860, y: 120, rotation: 0, params: { label: "OSC1" } },
      ],
      wires: [
        { id: "w1", from: { componentId: "v_c", pinId: "neg" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w2", from: { componentId: "v_b", pinId: "neg" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w3", from: { componentId: "v_m", pinId: "neg" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w4", from: { componentId: "v_c", pinId: "pos" }, to: { componentId: "r_src", pinId: "a" } },
        { id: "w5", from: { componentId: "r_src", pinId: "b" }, to: { componentId: "l_mod", pinId: "a" } },
        { id: "w6", from: { componentId: "r_src", pinId: "b" }, to: { componentId: "r_tx", pinId: "a" } },
        { id: "w7", from: { componentId: "r_tx", pinId: "b" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w8", from: { componentId: "l_mod", pinId: "b" }, to: { componentId: "c_dc", pinId: "a" } },
        { id: "w9", from: { componentId: "c_dc", pinId: "b" }, to: { componentId: "dv1", pinId: "k" } },
        { id: "w10", from: { componentId: "dv1", pinId: "a" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w11", from: { componentId: "v_b", pinId: "pos" }, to: { componentId: "r_b", pinId: "a" } },
        { id: "w12", from: { componentId: "r_b", pinId: "b" }, to: { componentId: "dv1", pinId: "k" } },
        { id: "w13", from: { componentId: "v_m", pinId: "pos" }, to: { componentId: "c_m", pinId: "a" } },
        { id: "w14", from: { componentId: "c_m", pinId: "b" }, to: { componentId: "dv1", pinId: "k" } },
        { id: "w15", from: { componentId: "r_src", pinId: "b" }, to: { componentId: "c_coup", pinId: "a" } },
        { id: "w16", from: { componentId: "c_coup", pinId: "b" }, to: { componentId: "l_slp", pinId: "a" } },
        { id: "w17", from: { componentId: "c_coup", pinId: "b" }, to: { componentId: "c_slp", pinId: "a" } },
        { id: "w18", from: { componentId: "c_coup", pinId: "b" }, to: { componentId: "r_slp", pinId: "a" } },
        { id: "w19", from: { componentId: "l_slp", pinId: "b" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w20", from: { componentId: "c_slp", pinId: "b" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w21", from: { componentId: "r_slp", pinId: "b" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w22", from: { componentId: "c_coup", pinId: "b" }, to: { componentId: "d_det", pinId: "a" } },
        { id: "w23", from: { componentId: "d_det", pinId: "k" }, to: { componentId: "c_env", pinId: "a" } },
        { id: "w24", from: { componentId: "c_env", pinId: "b" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w25", from: { componentId: "d_det", pinId: "k" }, to: { componentId: "r_env", pinId: "a" } },
        { id: "w26", from: { componentId: "r_env", pinId: "b" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w27", from: { componentId: "osc1", pinId: "ch1" }, to: { componentId: "r_src", pinId: "b" } },
        { id: "w28", from: { componentId: "osc1", pinId: "ch2" }, to: { componentId: "d_det", pinId: "k" } },
        { id: "w29", from: { componentId: "osc1", pinId: "gnd" }, to: { componentId: "gnd1", pinId: "gnd" } },
      ],
    },
  },
  {
    id: "pm-varactor",
    name: "PM Modulator (Varactor Bridge) & MOSFET Phase Demodulator",
    group: "Modulation & Demodulation",
    summary: "400 Hz audio shifts Varactor Diode DV1 reactance to phase-modulate a 10 kHz carrier; an NMOS synchronous phase detector referenced at 90° recovers the phase waveform (CH1: PM, CH2: Demodulated).",
    document: {
      version: 1,
      name: "PM Modulator (Varactor Bridge) & MOSFET Phase Demodulator",
      components: [
        { id: "v_c", type: "ac_source", x: 100, y: 180, rotation: 0, params: { label: "Vc", modelMode: "ideal", voltage: 5, frequency: 10000, phase: 0, dcOffset: 0 } },
        { id: "gnd1", type: "ground", x: 100, y: 400, rotation: 0, params: { label: "GND1" } },
        { id: "r_arm", type: "resistor", x: 220, y: 140, rotation: 0, params: { label: "Rarm", modelMode: "ideal", resistance: 180 } },
        { id: "c_iso", type: "capacitor", x: 340, y: 140, rotation: 0, params: { label: "Ciso", modelMode: "ideal", capacitance: 10e-6 } },
        { id: "dv1", type: "varactor", x: 420, y: 240, rotation: 270, params: { label: "DV1", modelMode: "realistic", cjo: 100e-9, vj: 0.7, gradingM: 0.5, seriesRs: 0.5, satCurrent: 1e-14 } },
        { id: "v_b", type: "dc_source", x: 200, y: 280, rotation: 0, params: { label: "Vbias", modelMode: "ideal", voltage: 3.5 } },
        { id: "r_b", type: "resistor", x: 300, y: 240, rotation: 0, params: { label: "Rb", modelMode: "ideal", resistance: 22000 } },
        { id: "v_m", type: "ac_source", x: 200, y: 380, rotation: 0, params: { label: "Vm", modelMode: "ideal", voltage: 2.5, frequency: 400, phase: 0, dcOffset: 0 } },
        { id: "c_m", type: "capacitor", x: 320, y: 340, rotation: 0, params: { label: "Cm", modelMode: "ideal", capacitance: 47e-6 } },
        { id: "r_pm", type: "resistor", x: 260, y: 220, rotation: 90, params: { label: "Rpm", modelMode: "ideal", resistance: 2200 } },
        { id: "r_in", type: "resistor", x: 520, y: 160, rotation: 0, params: { label: "Rin", modelMode: "ideal", resistance: 220 } },
        { id: "m1", type: "nmos", x: 640, y: 180, rotation: 0, params: { label: "M1", modelMode: "realistic", vto: 0.5, kp: 0.2, seriesRs: 1 } },
        { id: "v_ref", type: "ac_source", x: 540, y: 300, rotation: 0, params: { label: "Vref90", modelMode: "ideal", voltage: 5, frequency: 10000, phase: 90, dcOffset: 0 } },
        { id: "c_lpf", type: "capacitor", x: 740, y: 260, rotation: 90, params: { label: "Clpf", modelMode: "ideal", capacitance: 47e-9 } },
        { id: "r_lpf", type: "resistor", x: 820, y: 260, rotation: 90, params: { label: "Rlpf", modelMode: "ideal", resistance: 4700 } },
        { id: "osc1", type: "oscilloscope", x: 780, y: 120, rotation: 0, params: { label: "OSC1" } },
      ],
      wires: [
        { id: "w1", from: { componentId: "v_c", pinId: "neg" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w2", from: { componentId: "v_b", pinId: "neg" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w3", from: { componentId: "v_m", pinId: "neg" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w4", from: { componentId: "v_ref", pinId: "neg" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w5", from: { componentId: "v_c", pinId: "pos" }, to: { componentId: "r_arm", pinId: "a" } },
        { id: "w6", from: { componentId: "r_arm", pinId: "b" }, to: { componentId: "c_iso", pinId: "a" } },
        { id: "w7", from: { componentId: "r_arm", pinId: "b" }, to: { componentId: "r_pm", pinId: "a" } },
        { id: "w8", from: { componentId: "r_pm", pinId: "b" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w9", from: { componentId: "c_iso", pinId: "b" }, to: { componentId: "dv1", pinId: "k" } },
        { id: "w10", from: { componentId: "dv1", pinId: "a" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w11", from: { componentId: "v_b", pinId: "pos" }, to: { componentId: "r_b", pinId: "a" } },
        { id: "w12", from: { componentId: "r_b", pinId: "b" }, to: { componentId: "dv1", pinId: "k" } },
        { id: "w13", from: { componentId: "v_m", pinId: "pos" }, to: { componentId: "c_m", pinId: "a" } },
        { id: "w14", from: { componentId: "c_m", pinId: "b" }, to: { componentId: "dv1", pinId: "k" } },
        { id: "w15", from: { componentId: "r_arm", pinId: "b" }, to: { componentId: "r_in", pinId: "a" } },
        { id: "w16", from: { componentId: "r_in", pinId: "b" }, to: { componentId: "m1", pinId: "d" } },
        { id: "w17", from: { componentId: "m1", pinId: "g" }, to: { componentId: "v_ref", pinId: "pos" } },
        { id: "w18", from: { componentId: "m1", pinId: "s" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w19", from: { componentId: "m1", pinId: "d" }, to: { componentId: "c_lpf", pinId: "a" } },
        { id: "w20", from: { componentId: "c_lpf", pinId: "b" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w21", from: { componentId: "m1", pinId: "d" }, to: { componentId: "r_lpf", pinId: "a" } },
        { id: "w22", from: { componentId: "r_lpf", pinId: "b" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w23", from: { componentId: "osc1", pinId: "ch1" }, to: { componentId: "r_arm", pinId: "b" } },
        { id: "w24", from: { componentId: "osc1", pinId: "ch2" }, to: { componentId: "m1", pinId: "d" } },
        { id: "w25", from: { componentId: "osc1", pinId: "gnd" }, to: { componentId: "gnd1", pinId: "gnd" } },
      ],
    },
  },
  {
    id: "noise-filter",
    name: "Noise Signal & RC Filter",
    group: "Core Electronics",
    summary: "White Gaussian / 1/f Noise Signal filtered through R1 = 1 kΩ, C1 = 100 nF (fc ≈ 1.59 kHz) for spectral roll-off study.",
    document: {
      version: 1,
      name: "Noise Signal & RC Filter",
      components: [
        { id: "vn1", type: "noise_source", x: 160, y: 240, rotation: 0, params: { label: "VN1", modelMode: "ideal", noiseType: "white", noiseRms: 1.0, noiseBandwidth: 10000, noiseAlpha: 1.0, dcOffset: 0 } },
        { id: "gnd1", type: "ground", x: 160, y: 340, rotation: 0, params: { label: "GND1" } },
        { id: "r1", type: "resistor", x: 300, y: 160, rotation: 0, params: { label: "R1", modelMode: "ideal", resistance: 1000 } },
        { id: "c1", type: "capacitor", x: 420, y: 240, rotation: 90, params: { label: "C1", modelMode: "ideal", capacitance: 100e-9 } },
        { id: "vm1", type: "voltmeter", x: 540, y: 200, rotation: 0, params: { label: "VM1" } },
        { id: "osc1", type: "oscilloscope", x: 680, y: 220, rotation: 0, params: { label: "OSC1" } },
      ],
      wires: [
        { id: "w1", from: { componentId: "vn1", pinId: "pos" }, to: { componentId: "r1", pinId: "a" } },
        { id: "w2", from: { componentId: "r1", pinId: "b" }, to: { componentId: "c1", pinId: "a" } },
        { id: "w3", from: { componentId: "c1", pinId: "b" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w4", from: { componentId: "vn1", pinId: "neg" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w5", from: { componentId: "vm1", pinId: "pos" }, to: { componentId: "c1", pinId: "a" } },
        { id: "w6", from: { componentId: "vm1", pinId: "neg" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w7", from: { componentId: "osc1", pinId: "ch1" }, to: { componentId: "vn1", pinId: "pos" } },
        { id: "w8", from: { componentId: "osc1", pinId: "ch2" }, to: { componentId: "c1", pinId: "a" } },
        { id: "w9", from: { componentId: "osc1", pinId: "gnd" }, to: { componentId: "gnd1", pinId: "gnd" } },
      ],
    },
  },
  {
    id: "wireless-am-link",
    name: "Wireless AM Mic Transmitter & Antenna Receiver",
    group: "Modulation & Demodulation",
    summary: "Voice / live / uploaded Mic modulates a 15 kHz carrier via an RF Mixer into TX Antenna, couples wirelessly to RX Antenna, and demodulates to Speaker (CH1: TX RF, CH2: Recovered Voice).",
    document: {
      version: 1,
      name: "Wireless AM Mic Transmitter & Antenna Receiver",
      components: [
        { id: "v_bias", type: "dc_source", x: 100, y: 140, rotation: 0, params: { label: "Vbias", modelMode: "ideal", voltage: 3.0 } },
        { id: "mic1", type: "mic", x: 100, y: 280, rotation: 0, params: { label: "MIC1", modelMode: "realistic", micMode: "voice", voltage: 1.5, frequency: 400, sourceImpedance: 600 } },
        { id: "gnd1", type: "ground", x: 100, y: 400, rotation: 0, params: { label: "GND1" } },
        { id: "r_b", type: "resistor", x: 220, y: 140, rotation: 0, params: { label: "Rb", modelMode: "ideal", resistance: 1000 } },
        { id: "r_m", type: "resistor", x: 220, y: 240, rotation: 0, params: { label: "Rm", modelMode: "ideal", resistance: 1000 } },
        { id: "v_lo", type: "ac_source", x: 340, y: 340, rotation: 0, params: { label: "LO_15k", modelMode: "ideal", voltage: 4.0, frequency: 15000, phase: 0, dcOffset: 0 } },
        { id: "mx1", type: "rf_mixer", x: 340, y: 200, rotation: 0, params: { label: "MX1", modelMode: "ideal", gain: 0.6, seriesRs: 10 } },
        { id: "ant_tx", type: "antenna", x: 460, y: 200, rotation: 0, params: { label: "TX_ANT", modelMode: "realistic", antennaRole: "tx", frequency: 15000, radiationR: 50, antennaQ: 4, lossR: 2 } },
        { id: "ant_rx", type: "antenna", x: 600, y: 200, rotation: 0, params: { label: "RX_ANT", modelMode: "realistic", antennaRole: "rx", frequency: 15000, radiationR: 50, antennaQ: 4, lossR: 2, rxGain: 1.8 } },
        { id: "d_det", type: "schottky", x: 700, y: 200, rotation: 0, params: { label: "Ddet", modelMode: "realistic", satCurrent: 2e-6, emissionN: 1.05, seriesRs: 2 } },
        { id: "c_env", type: "capacitor", x: 780, y: 300, rotation: 90, params: { label: "Cenv", modelMode: "ideal", capacitance: 220e-9 } },
        { id: "r_env", type: "resistor", x: 840, y: 300, rotation: 90, params: { label: "Renv", modelMode: "ideal", resistance: 1500 } },
        { id: "spk1", type: "speaker", x: 920, y: 300, rotation: 0, params: { label: "SPK1", modelMode: "realistic", resistance: 600, inductance: 0.5e-3 } },
        { id: "fm1", type: "freq_meter", x: 480, y: 100, rotation: 0, params: { label: "FM1" } },
        { id: "osc1", type: "oscilloscope", x: 840, y: 120, rotation: 0, params: { label: "OSC1" } },
      ],
      wires: [
        { id: "w1", from: { componentId: "v_bias", pinId: "neg" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w2", from: { componentId: "mic1", pinId: "neg" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w3", from: { componentId: "v_lo", pinId: "neg" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w4", from: { componentId: "v_bias", pinId: "pos" }, to: { componentId: "r_b", pinId: "a" } },
        { id: "w5", from: { componentId: "mic1", pinId: "pos" }, to: { componentId: "r_m", pinId: "a" } },
        { id: "w6", from: { componentId: "r_b", pinId: "b" }, to: { componentId: "mx1", pinId: "rf" } },
        { id: "w7", from: { componentId: "r_m", pinId: "b" }, to: { componentId: "mx1", pinId: "rf" } },
        { id: "w8", from: { componentId: "v_lo", pinId: "pos" }, to: { componentId: "mx1", pinId: "lo" } },
        { id: "w9", from: { componentId: "mx1", pinId: "if_out" }, to: { componentId: "ant_tx", pinId: "sig" } },
        { id: "w10", from: { componentId: "ant_tx", pinId: "gnd" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w11", from: { componentId: "ant_rx", pinId: "gnd" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w12", from: { componentId: "ant_rx", pinId: "sig" }, to: { componentId: "d_det", pinId: "a" } },
        { id: "w13", from: { componentId: "d_det", pinId: "k" }, to: { componentId: "c_env", pinId: "a" } },
        { id: "w14", from: { componentId: "c_env", pinId: "b" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w15", from: { componentId: "d_det", pinId: "k" }, to: { componentId: "r_env", pinId: "a" } },
        { id: "w16", from: { componentId: "r_env", pinId: "b" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w17", from: { componentId: "d_det", pinId: "k" }, to: { componentId: "spk1", pinId: "pos" } },
        { id: "w18", from: { componentId: "spk1", pinId: "neg" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w19", from: { componentId: "fm1", pinId: "pos" }, to: { componentId: "ant_tx", pinId: "sig" } },
        { id: "w20", from: { componentId: "fm1", pinId: "neg" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w21", from: { componentId: "osc1", pinId: "ch1" }, to: { componentId: "ant_tx", pinId: "sig" } },
        { id: "w22", from: { componentId: "osc1", pinId: "ch2" }, to: { componentId: "d_det", pinId: "k" } },
        { id: "w23", from: { componentId: "osc1", pinId: "gnd" }, to: { componentId: "gnd1", pinId: "gnd" } },
      ],
    },
  },
  {
    id: "mod-ref-testbench",
    name: "AM / FM / PM Reference Signal & Frequency Counter",
    group: "Modulation & Demodulation",
    summary: "Reference AM/FM/PM signal generator driving a 10 kHz RLC bandpass filter with live Frequency Meter (FM1), DMM, and Spectrum Analyzer.",
    document: {
      version: 1,
      name: "AM / FM / PM Reference Signal & Frequency Counter",
      components: [
        { id: "mod1", type: "mod_source", x: 160, y: 240, rotation: 0, params: { label: "VM1", modelMode: "realistic", modType: "am", voltage: 5, frequency: 10000, modFrequency: 500, modIndex: 0.7, dcOffset: 0, sourceImpedance: 50 } },
        { id: "gnd1", type: "ground", x: 160, y: 360, rotation: 0, params: { label: "GND1" } },
        { id: "l1", type: "inductor", x: 280, y: 180, rotation: 0, params: { label: "L1", modelMode: "ideal", inductance: 10e-3, windingR: 0.5 } },
        { id: "c1", type: "capacitor", x: 400, y: 180, rotation: 0, params: { label: "C1", modelMode: "ideal", capacitance: 25.33e-9 } },
        { id: "r1", type: "resistor", x: 520, y: 260, rotation: 90, params: { label: "R1", modelMode: "ideal", resistance: 1000 } },
        { id: "fm1", type: "freq_meter", x: 300, y: 80, rotation: 0, params: { label: "FM1" } },
        { id: "vm1", type: "voltmeter", x: 640, y: 160, rotation: 0, params: { label: "DMM1" } },
        { id: "osc1", type: "oscilloscope", x: 660, y: 280, rotation: 0, params: { label: "OSC1" } },
      ],
      wires: [
        { id: "w1", from: { componentId: "mod1", pinId: "pos" }, to: { componentId: "l1", pinId: "a" } },
        { id: "w2", from: { componentId: "l1", pinId: "b" }, to: { componentId: "c1", pinId: "a" } },
        { id: "w3", from: { componentId: "c1", pinId: "b" }, to: { componentId: "r1", pinId: "a" } },
        { id: "w4", from: { componentId: "r1", pinId: "b" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w5", from: { componentId: "mod1", pinId: "neg" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w6", from: { componentId: "fm1", pinId: "pos" }, to: { componentId: "mod1", pinId: "pos" } },
        { id: "w7", from: { componentId: "fm1", pinId: "neg" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w8", from: { componentId: "vm1", pinId: "pos" }, to: { componentId: "r1", pinId: "a" } },
        { id: "w9", from: { componentId: "vm1", pinId: "neg" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w10", from: { componentId: "osc1", pinId: "ch1" }, to: { componentId: "mod1", pinId: "pos" } },
        { id: "w11", from: { componentId: "osc1", pinId: "ch2" }, to: { componentId: "r1", pinId: "a" } },
        { id: "w12", from: { componentId: "osc1", pinId: "gnd" }, to: { componentId: "gnd1", pinId: "gnd" } },
      ],
    },
  },
  {
    id: "coax-impedance-match",
    name: "50 Ω Coaxial Line & Tuned Antenna Match",
    group: "Core Electronics",
    summary: "20 kHz RF source (50 Ω) feeding a matched 50 Ω quarter-wave Coaxial Line into a tuned 50 Ω TX Antenna with Wattmeter and Frequency Counter.",
    document: {
      version: 1,
      name: "50 Ω Coaxial Line & Tuned Antenna Match",
      components: [
        { id: "v_rf", type: "ac_source", x: 140, y: 240, rotation: 0, params: { label: "VRF", modelMode: "realistic", voltage: 6, frequency: 20000, phase: 0, dcOffset: 0, sourceImpedance: 50 } },
        { id: "gnd1", type: "ground", x: 140, y: 360, rotation: 0, params: { label: "GND1" } },
        { id: "wm1", type: "wattmeter", x: 280, y: 200, rotation: 0, params: { label: "WM1" } },
        { id: "cx1", type: "coax_line", x: 440, y: 200, rotation: 0, params: { label: "TL1", modelMode: "ideal", characteristicZ: 50, lineDelay: 12.5e-6, lossR: 0 } },
        { id: "ant1", type: "antenna", x: 600, y: 220, rotation: 0, params: { label: "ANT1", modelMode: "realistic", antennaRole: "tx", frequency: 20000, radiationR: 50, antennaQ: 3, lossR: 1 } },
        { id: "fm1", type: "freq_meter", x: 580, y: 100, rotation: 0, params: { label: "FM1" } },
        { id: "osc1", type: "oscilloscope", x: 740, y: 220, rotation: 0, params: { label: "OSC1" } },
      ],
      wires: [
        { id: "w1", from: { componentId: "v_rf", pinId: "neg" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w2", from: { componentId: "v_rf", pinId: "pos" }, to: { componentId: "wm1", pinId: "i_in" } },
        { id: "w3", from: { componentId: "wm1", pinId: "i_out" }, to: { componentId: "cx1", pinId: "in_p" } },
        { id: "w4", from: { componentId: "wm1", pinId: "v_pos" }, to: { componentId: "cx1", pinId: "in_p" } },
        { id: "w5", from: { componentId: "wm1", pinId: "v_neg" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w6", from: { componentId: "cx1", pinId: "in_n" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w7", from: { componentId: "cx1", pinId: "out_p" }, to: { componentId: "ant1", pinId: "sig" } },
        { id: "w8", from: { componentId: "cx1", pinId: "out_n" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w9", from: { componentId: "ant1", pinId: "gnd" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w10", from: { componentId: "fm1", pinId: "pos" }, to: { componentId: "ant1", pinId: "sig" } },
        { id: "w11", from: { componentId: "fm1", pinId: "neg" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w12", from: { componentId: "osc1", pinId: "ch1" }, to: { componentId: "cx1", pinId: "in_p" } },
        { id: "w13", from: { componentId: "osc1", pinId: "ch2" }, to: { componentId: "ant1", pinId: "sig" } },
        { id: "w14", from: { componentId: "osc1", pinId: "gnd" }, to: { componentId: "gnd1", pinId: "gnd" } },
      ],
    },
  },
  {
    id: "relay-fuse-protection",
    name: "SPDT Relay & Overcurrent Fuse Protection",
    group: "Core Electronics",
    summary: "12 V SPDT Relay switching between Standby Amber LED (NC) and Main Lamp (NO) protected by a 0.5 A I²t Thermal Fuse. Press PB1 to test an overload fault trip.",
    document: {
      version: 1,
      name: "SPDT Relay & Overcurrent Fuse Protection",
      components: [
        { id: "v12", type: "dc_source", x: 120, y: 240, rotation: 0, params: { label: "V12", modelMode: "ideal", voltage: 12 } },
        { id: "gnd1", type: "ground", x: 120, y: 380, rotation: 0, params: { label: "GND1" } },
        { id: "sw_coil", type: "switch", x: 240, y: 160, rotation: 0, params: { label: "SW_COIL", closed: true } },
        { id: "rl1", type: "relay", x: 380, y: 220, rotation: 0, params: { label: "RL1", modelMode: "realistic", coilR: 120, inductance: 0.025, pullInV: 6, hysteresisV: 1.5, contactR: 0.08 } },
        { id: "f1", type: "fuse", x: 520, y: 160, rotation: 0, params: { label: "F1", modelMode: "realistic", ratedCurrent: 0.5, i2tRating: 0.008, resistance: 0.08, fuseBlown: false } },
        { id: "am1", type: "ammeter", x: 640, y: 160, rotation: 0, params: { label: "AM1" } },
        { id: "lp1", type: "lamp", x: 740, y: 240, rotation: 90, params: { label: "LP1", ratedVoltage: 12, ratedPower: 3 } },
        { id: "pb_fault", type: "push_button", x: 660, y: 340, rotation: 0, params: { label: "PB_FAULT", closed: false } },
        { id: "r_fault", type: "resistor", x: 780, y: 340, rotation: 0, params: { label: "R_FAULT", modelMode: "ideal", resistance: 10 } },
        { id: "r_stby", type: "resistor", x: 520, y: 280, rotation: 0, params: { label: "R_STBY", modelMode: "ideal", resistance: 470 } },
        { id: "led_stby", type: "led", x: 620, y: 280, rotation: 0, params: { label: "STBY", modelMode: "realistic", ledColor: "amber" } },
        { id: "vm1", type: "voltmeter", x: 860, y: 200, rotation: 0, params: { label: "VM1" } },
      ],
      wires: [
        { id: "w1", from: { componentId: "v12", pinId: "neg" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w2", from: { componentId: "v12", pinId: "pos" }, to: { componentId: "sw_coil", pinId: "a" } },
        { id: "w3", from: { componentId: "sw_coil", pinId: "b" }, to: { componentId: "rl1", pinId: "c1" } },
        { id: "w4", from: { componentId: "rl1", pinId: "c2" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w5", from: { componentId: "v12", pinId: "pos" }, to: { componentId: "rl1", pinId: "com" } },
        { id: "w6", from: { componentId: "rl1", pinId: "no" }, to: { componentId: "f1", pinId: "a" } },
        { id: "w7", from: { componentId: "f1", pinId: "b" }, to: { componentId: "am1", pinId: "in" } },
        { id: "w8", from: { componentId: "am1", pinId: "out" }, to: { componentId: "lp1", pinId: "a" } },
        { id: "w9", from: { componentId: "lp1", pinId: "b" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w10", from: { componentId: "am1", pinId: "out" }, to: { componentId: "pb_fault", pinId: "a" } },
        { id: "w11", from: { componentId: "pb_fault", pinId: "b" }, to: { componentId: "r_fault", pinId: "a" } },
        { id: "w12", from: { componentId: "r_fault", pinId: "b" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w13", from: { componentId: "rl1", pinId: "nc" }, to: { componentId: "r_stby", pinId: "a" } },
        { id: "w14", from: { componentId: "r_stby", pinId: "b" }, to: { componentId: "led_stby", pinId: "a" } },
        { id: "w15", from: { componentId: "led_stby", pinId: "k" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w16", from: { componentId: "vm1", pinId: "pos" }, to: { componentId: "lp1", pinId: "a" } },
        { id: "w17", from: { componentId: "vm1", pinId: "neg" }, to: { componentId: "gnd1", pinId: "gnd" } },
      ],
    },
  },
  {
    id: "ask-ook-link",
    name: "ASK / OOK Modulator & Envelope Bit Detector",
    group: "Digital Communications",
    summary: "500 bps NRZ Bit Stream keys a 10 kHz ASK/OOK carrier, detected by a Schottky diode envelope detector and Comparator bit slicer (CH1: ASK RF, CH2: Recovered Bits).",
    document: {
      version: 1,
      name: "ASK / OOK Modulator & Envelope Bit Detector",
      components: [
        { id: "db1", type: "bit_source", x: 120, y: 220, rotation: 0, params: { label: "DB1", modelMode: "ideal", bitPattern: "10110010", bitRate: 500, lineCode: "nrz", voltage: 5, vLow: 0 } },
        { id: "gnd1", type: "ground", x: 120, y: 360, rotation: 0, params: { label: "GND1" } },
        { id: "dm1", type: "digital_mod", x: 260, y: 200, rotation: 0, params: { label: "DM1", modelMode: "ideal", digitalScheme: "ask", voltage: 5, frequency: 10000, vThreshold: 2.5, vLow: 0 } },
        { id: "d1", type: "schottky", x: 380, y: 180, rotation: 0, params: { label: "D1", modelMode: "realistic", satCurrent: 2e-6, emissionN: 1.05, seriesRs: 2 } },
        { id: "c_env", type: "capacitor", x: 480, y: 260, rotation: 90, params: { label: "Cenv", modelMode: "ideal", capacitance: 100e-9 } },
        { id: "r_env", type: "resistor", x: 560, y: 260, rotation: 90, params: { label: "Renv", modelMode: "ideal", resistance: 2200 } },
        { id: "vref", type: "dc_source", x: 560, y: 380, rotation: 0, params: { label: "Vref", modelMode: "ideal", voltage: 1.8 } },
        { id: "cmp1", type: "comparator", x: 680, y: 200, rotation: 0, params: { label: "CMP1", modelMode: "ideal", railVoltage: 5, vLow: 0, seriesRs: 10 } },
        { id: "r_load", type: "resistor", x: 780, y: 260, rotation: 90, params: { label: "Rload", modelMode: "ideal", resistance: 1000 } },
        { id: "fm1", type: "freq_meter", x: 320, y: 80, rotation: 0, params: { label: "FM1" } },
        { id: "osc1", type: "oscilloscope", x: 880, y: 180, rotation: 0, params: { label: "OSC1" } },
      ],
      wires: [
        { id: "w1", from: { componentId: "db1", pinId: "neg" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w2", from: { componentId: "db1", pinId: "pos" }, to: { componentId: "dm1", pinId: "data" } },
        { id: "w3", from: { componentId: "dm1", pinId: "gnd" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w4", from: { componentId: "dm1", pinId: "out" }, to: { componentId: "d1", pinId: "a" } },
        { id: "w5", from: { componentId: "d1", pinId: "k" }, to: { componentId: "c_env", pinId: "a" } },
        { id: "w6", from: { componentId: "c_env", pinId: "b" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w7", from: { componentId: "d1", pinId: "k" }, to: { componentId: "r_env", pinId: "a" } },
        { id: "w8", from: { componentId: "r_env", pinId: "b" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w9", from: { componentId: "d1", pinId: "k" }, to: { componentId: "cmp1", pinId: "in_pos" } },
        { id: "w10", from: { componentId: "vref", pinId: "pos" }, to: { componentId: "cmp1", pinId: "in_neg" } },
        { id: "w11", from: { componentId: "vref", pinId: "neg" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w12", from: { componentId: "cmp1", pinId: "out" }, to: { componentId: "r_load", pinId: "a" } },
        { id: "w13", from: { componentId: "r_load", pinId: "b" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w14", from: { componentId: "fm1", pinId: "pos" }, to: { componentId: "dm1", pinId: "out" } },
        { id: "w15", from: { componentId: "fm1", pinId: "neg" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w16", from: { componentId: "osc1", pinId: "ch1" }, to: { componentId: "dm1", pinId: "out" } },
        { id: "w17", from: { componentId: "osc1", pinId: "ch2" }, to: { componentId: "cmp1", pinId: "out" } },
        { id: "w18", from: { componentId: "osc1", pinId: "gnd" }, to: { componentId: "gnd1", pinId: "gnd" } },
      ],
    },
  },
  {
    id: "bpsk-coherent-link",
    name: "BPSK Phase Modulator & Coherent Detector",
    group: "Digital Communications",
    summary: "Binary Phase-Shift Keying (0°/180° carrier reversal) coherently demodulated via an RF Mixer with 10 kHz local oscillator, RC baseband LPF, and Bit Slicer.",
    document: {
      version: 1,
      name: "BPSK Phase Modulator & Coherent Detector",
      components: [
        { id: "db1", type: "bit_source", x: 120, y: 220, rotation: 0, params: { label: "DB1", modelMode: "ideal", bitPattern: "10110010", bitRate: 500, lineCode: "nrz", voltage: 5, vLow: 0 } },
        { id: "gnd1", type: "ground", x: 120, y: 360, rotation: 0, params: { label: "GND1" } },
        { id: "dm1", type: "digital_mod", x: 260, y: 200, rotation: 0, params: { label: "DM1", modelMode: "ideal", digitalScheme: "bpsk", voltage: 5, frequency: 10000, vThreshold: 2.5, vLow: 0 } },
        { id: "v_lo", type: "ac_source", x: 400, y: 340, rotation: 0, params: { label: "LO_10k", modelMode: "ideal", voltage: 2.0, frequency: 10000, phase: 0, dcOffset: 0 } },
        { id: "mx1", type: "rf_mixer", x: 400, y: 200, rotation: 0, params: { label: "MX1", modelMode: "ideal", gain: 0.5, seriesRs: 10 } },
        { id: "r_lpf", type: "resistor", x: 520, y: 180, rotation: 0, params: { label: "R_lpf", modelMode: "ideal", resistance: 1000 } },
        { id: "c_lpf", type: "capacitor", x: 600, y: 260, rotation: 90, params: { label: "C_lpf", modelMode: "ideal", capacitance: 150e-9 } },
        { id: "cmp1", type: "comparator", x: 720, y: 200, rotation: 0, params: { label: "CMP1", modelMode: "ideal", railVoltage: 5, vLow: 0, seriesRs: 10 } },
        { id: "r_out", type: "resistor", x: 820, y: 260, rotation: 90, params: { label: "Rout", modelMode: "ideal", resistance: 1000 } },
        { id: "osc1", type: "oscilloscope", x: 920, y: 180, rotation: 0, params: { label: "OSC1" } },
      ],
      wires: [
        { id: "w1", from: { componentId: "db1", pinId: "neg" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w2", from: { componentId: "db1", pinId: "pos" }, to: { componentId: "dm1", pinId: "data" } },
        { id: "w3", from: { componentId: "dm1", pinId: "gnd" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w4", from: { componentId: "dm1", pinId: "out" }, to: { componentId: "mx1", pinId: "rf" } },
        { id: "w5", from: { componentId: "v_lo", pinId: "neg" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w6", from: { componentId: "v_lo", pinId: "pos" }, to: { componentId: "mx1", pinId: "lo" } },
        { id: "w7", from: { componentId: "mx1", pinId: "if_out" }, to: { componentId: "r_lpf", pinId: "a" } },
        { id: "w8", from: { componentId: "r_lpf", pinId: "b" }, to: { componentId: "c_lpf", pinId: "a" } },
        { id: "w9", from: { componentId: "c_lpf", pinId: "b" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w10", from: { componentId: "c_lpf", pinId: "a" }, to: { componentId: "cmp1", pinId: "in_pos" } },
        { id: "w11", from: { componentId: "cmp1", pinId: "in_neg" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w12", from: { componentId: "cmp1", pinId: "out" }, to: { componentId: "r_out", pinId: "a" } },
        { id: "w13", from: { componentId: "r_out", pinId: "b" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w14", from: { componentId: "osc1", pinId: "ch1" }, to: { componentId: "dm1", pinId: "out" } },
        { id: "w15", from: { componentId: "osc1", pinId: "ch2" }, to: { componentId: "cmp1", pinId: "out" } },
        { id: "w16", from: { componentId: "osc1", pinId: "gnd" }, to: { componentId: "gnd1", pinId: "gnd" } },
      ],
    },
  },
  {
    id: "bfsk-vco-demod",
    name: "BFSK VCO Transmitter & Bandpass Slope Discriminator",
    group: "Digital Communications",
    summary: "Polar NRZ Bit Stream drives a continuous-phase VCO between 7 kHz (space) and 13 kHz (mark), discriminated via a resonant LC bandpass + envelope slicer.",
    document: {
      version: 1,
      name: "BFSK VCO Transmitter & Bandpass Slope Discriminator",
      components: [
        { id: "db1", type: "bit_source", x: 120, y: 220, rotation: 0, params: { label: "DB1", modelMode: "ideal", bitPattern: "10110010", bitRate: 500, lineCode: "nrz", voltage: 2.5, vLow: -2.5 } },
        { id: "gnd1", type: "ground", x: 120, y: 360, rotation: 0, params: { label: "GND1" } },
        { id: "vco1", type: "vco", x: 260, y: 200, rotation: 0, params: { label: "VCO1", modelMode: "ideal", frequency: 10000, vcoGain: 1200, voltage: 5, waveform: "sine" } },
        { id: "l_bp", type: "inductor", x: 380, y: 180, rotation: 0, params: { label: "L_bp", modelMode: "ideal", inductance: 20e-3, windingR: 1 } },
        { id: "c_bp", type: "capacitor", x: 480, y: 180, rotation: 0, params: { label: "C_bp", modelMode: "ideal", capacitance: 7.5e-9 } },
        { id: "r_bp", type: "resistor", x: 540, y: 260, rotation: 90, params: { label: "R_bp", modelMode: "ideal", resistance: 680 } },
        { id: "d1", type: "schottky", x: 640, y: 180, rotation: 0, params: { label: "D1", modelMode: "realistic", satCurrent: 2e-6, emissionN: 1.05, seriesRs: 2 } },
        { id: "c_env", type: "capacitor", x: 720, y: 260, rotation: 90, params: { label: "Cenv", modelMode: "ideal", capacitance: 100e-9 } },
        { id: "r_env", type: "resistor", x: 780, y: 260, rotation: 90, params: { label: "Renv", modelMode: "ideal", resistance: 2200 } },
        { id: "vref", type: "dc_source", x: 780, y: 380, rotation: 0, params: { label: "Vref", modelMode: "ideal", voltage: 1.4 } },
        { id: "cmp1", type: "comparator", x: 880, y: 200, rotation: 0, params: { label: "CMP1", modelMode: "ideal", railVoltage: 5, vLow: 0, seriesRs: 10 } },
        { id: "r_out", type: "resistor", x: 960, y: 260, rotation: 90, params: { label: "Rout", modelMode: "ideal", resistance: 1000 } },
        { id: "fm1", type: "freq_meter", x: 280, y: 80, rotation: 0, params: { label: "FM1" } },
        { id: "osc1", type: "oscilloscope", x: 1040, y: 180, rotation: 0, params: { label: "OSC1" } },
      ],
      wires: [
        { id: "w1", from: { componentId: "db1", pinId: "neg" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w2", from: { componentId: "db1", pinId: "pos" }, to: { componentId: "vco1", pinId: "ctrl" } },
        { id: "w3", from: { componentId: "vco1", pinId: "gnd" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w4", from: { componentId: "vco1", pinId: "out" }, to: { componentId: "l_bp", pinId: "a" } },
        { id: "w5", from: { componentId: "l_bp", pinId: "b" }, to: { componentId: "c_bp", pinId: "a" } },
        { id: "w6", from: { componentId: "c_bp", pinId: "b" }, to: { componentId: "r_bp", pinId: "a" } },
        { id: "w7", from: { componentId: "r_bp", pinId: "b" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w8", from: { componentId: "r_bp", pinId: "a" }, to: { componentId: "d1", pinId: "a" } },
        { id: "w9", from: { componentId: "d1", pinId: "k" }, to: { componentId: "c_env", pinId: "a" } },
        { id: "w10", from: { componentId: "c_env", pinId: "b" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w11", from: { componentId: "d1", pinId: "k" }, to: { componentId: "r_env", pinId: "a" } },
        { id: "w12", from: { componentId: "r_env", pinId: "b" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w13", from: { componentId: "d1", pinId: "k" }, to: { componentId: "cmp1", pinId: "in_pos" } },
        { id: "w14", from: { componentId: "vref", pinId: "pos" }, to: { componentId: "cmp1", pinId: "in_neg" } },
        { id: "w15", from: { componentId: "vref", pinId: "neg" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w16", from: { componentId: "cmp1", pinId: "out" }, to: { componentId: "r_out", pinId: "a" } },
        { id: "w17", from: { componentId: "r_out", pinId: "b" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w18", from: { componentId: "fm1", pinId: "pos" }, to: { componentId: "vco1", pinId: "out" } },
        { id: "w19", from: { componentId: "fm1", pinId: "neg" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w20", from: { componentId: "osc1", pinId: "ch1" }, to: { componentId: "vco1", pinId: "out" } },
        { id: "w21", from: { componentId: "osc1", pinId: "ch2" }, to: { componentId: "cmp1", pinId: "out" } },
        { id: "w22", from: { componentId: "osc1", pinId: "gnd" }, to: { componentId: "gnd1", pinId: "gnd" } },
      ],
    },
  },
  {
    id: "manchester-dff-codec",
    name: "Manchester Line Encoder & D-FF Bit Retimer",
    group: "Digital Communications",
    summary: "500 bps NRZ data XORed with a 500 Hz Clock produces IEEE Manchester biphase line code (CH1), while a D Flip-Flop retimes NRZ on rising CLK edges (CH2).",
    document: {
      version: 1,
      name: "Manchester Line Encoder & D-FF Bit Retimer",
      components: [
        { id: "db1", type: "bit_source", x: 140, y: 180, rotation: 0, params: { label: "DB1", modelMode: "ideal", bitPattern: "10110010", bitRate: 500, lineCode: "nrz", voltage: 5, vLow: 0 } },
        { id: "clk1", type: "pulse_source", x: 140, y: 320, rotation: 0, params: { label: "CLK1", modelMode: "ideal", waveform: "square", voltage: 5, vLow: 0, frequency: 500, dutyCycle: 0.5 } },
        { id: "gnd1", type: "ground", x: 140, y: 420, rotation: 0, params: { label: "GND1" } },
        { id: "lg1", type: "logic_gate", x: 340, y: 180, rotation: 0, params: { label: "LG1", modelMode: "ideal", gateType: "xor", voltage: 5, vLow: 0, vThreshold: 2.5, seriesRs: 10 } },
        { id: "r_man", type: "resistor", x: 460, y: 180, rotation: 90, params: { label: "R_man", modelMode: "ideal", resistance: 1000 } },
        { id: "dff1", type: "d_flipflop", x: 340, y: 320, rotation: 0, params: { label: "DFF1", modelMode: "ideal", voltage: 5, vLow: 0, vThreshold: 2.5, seriesRs: 10 } },
        { id: "r_q", type: "resistor", x: 460, y: 300, rotation: 90, params: { label: "R_q", modelMode: "ideal", resistance: 1000 } },
        { id: "osc1", type: "oscilloscope", x: 600, y: 240, rotation: 0, params: { label: "OSC1" } },
      ],
      wires: [
        { id: "w1", from: { componentId: "db1", pinId: "neg" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w2", from: { componentId: "clk1", pinId: "neg" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w3", from: { componentId: "db1", pinId: "pos" }, to: { componentId: "lg1", pinId: "a" } },
        { id: "w4", from: { componentId: "clk1", pinId: "pos" }, to: { componentId: "lg1", pinId: "b" } },
        { id: "w5", from: { componentId: "lg1", pinId: "out" }, to: { componentId: "r_man", pinId: "a" } },
        { id: "w6", from: { componentId: "r_man", pinId: "b" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w7", from: { componentId: "db1", pinId: "pos" }, to: { componentId: "dff1", pinId: "d" } },
        { id: "w8", from: { componentId: "clk1", pinId: "pos" }, to: { componentId: "dff1", pinId: "clk" } },
        { id: "w9", from: { componentId: "dff1", pinId: "q" }, to: { componentId: "r_q", pinId: "a" } },
        { id: "w10", from: { componentId: "r_q", pinId: "b" }, to: { componentId: "gnd1", pinId: "gnd" } },
        { id: "w11", from: { componentId: "osc1", pinId: "ch1" }, to: { componentId: "lg1", pinId: "out" } },
        { id: "w12", from: { componentId: "osc1", pinId: "ch2" }, to: { componentId: "dff1", pinId: "q" } },
        { id: "w13", from: { componentId: "osc1", pinId: "gnd" }, to: { componentId: "gnd1", pinId: "gnd" } },
      ],
    },
  },
];
