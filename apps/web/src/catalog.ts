import { LAB_NAV_ORDER, type LabCategory } from "./catalog-meta";

export type LabMount = (root: HTMLElement) => () => void;

export type Experiment = {
  slug: string;
  title: string;
  chapter: string;
  description: string;
  category?: Exclude<LabCategory, "all">;
  keywords?: readonly string[];
  loadMount?: () => Promise<LabMount>;
};

const loadWorkbenches = () => import("./modules/mount-workbenches");

const BASE_EXPERIMENTS: readonly Experiment[] = [
  {
    slug: "conventional-am",
    title: "Conventional AM",
    chapter: "Chapter 2",
    description:
      "Adjust a carrier and its message to see how modulation shapes the waveform and its spectrum.",
    loadMount: () => import("./am-lab").then(m => m.mountAmLab),
  },
  {
    slug: "fourier-series",
    title: "Fourier series & transform",
    chapter: "Chapter 1 · S3",
    description:
      "Reconstruct periodic signals from harmonics, draw with epicycles, and explore continuous transforms.",
    loadMount: () => import("./fourier-lab").then(m => m.mountFourierLab),
  },
  {
    slug: "circuit-sandbox",
    title: "Circuit Simulation",
    chapter: "Circuit sandbox · ngspice",
    description:
      "Wire a schematic, probe a node, and inspect the response on a two-channel oscilloscope.",
    loadMount: () => import("./circuit/mount").then(m => m.mountCircuitSandbox),
  },

  // Chapter 1 — Signals, Systems, Probability & Random Processes
  {
    slug: "signals",
    title: "Signals & Euler Identity",
    chapter: "Chapter 1 · Exp 01",
    description:
      "Interactive 3D Euler corkscrew, circular phasors, sinusoidal decomposition, and complex exponentials.",
    loadMount: () => loadWorkbenches().then(m => m.mountSignalsLab),
  },
  {
    slug: "lti",
    title: "LTI Systems & Convolution",
    chapter: "Chapter 1 · Exp 02",
    description:
      "Continuous and discrete convolution integrators with step-by-step folding, shifting, and 3D overlap.",
    loadMount: () => loadWorkbenches().then(m => m.mountLtiLab),
  },
  {
    slug: "fourier-transform",
    title: "Fourier Transform & Filters",
    chapter: "Chapter 1 · Exp 03",
    description:
      "CTFT, DTFT, energy spectral density, transform pairs benchmark, and 3D transform surfaces.",
    loadMount: () => loadWorkbenches().then(m => m.mountFourierTransformLab),
  },
  {
    slug: "laplace-z",
    title: "Laplace & Z-Transforms",
    chapter: "Chapter 1 · Exp 04",
    description:
      "Explore s-plane and z-plane pole-zero constellations, regions of convergence, and frequency response.",
    loadMount: () => loadWorkbenches().then(m => m.mountLaplaceZLab),
  },
  {
    slug: "probability",
    title: "Probability & Random Variables",
    chapter: "Chapter 1 · Exp 05",
    description:
      "Bayes theorem, discrete PMFs, continuous PDFs, Jacobian transformations, CLT, and 3D bivariate Gaussians.",
    loadMount: () => loadWorkbenches().then(m => m.mountProbabilityLab),
  },
  {
    slug: "random-processes",
    title: "Random Processes",
    chapter: "Chapter 1 · Exp 06",
    description:
      "Stochastic ensemble realizations, WSS/SSS stationarity, ergodicity, autocorrelation, and Gaussian processes.",
    loadMount: () => loadWorkbenches().then(m => m.mountRandomProcessesLab),
  },
  {
    slug: "spectral-noise",
    title: "Spectral Analysis & Noise",
    chapter: "Chapter 1 · Exp 07",
    description:
      "Wiener-Khinchin theorem, AWGN noise statistics, LTI stochastic filtering, and SNR optimization.",
    loadMount: () => loadWorkbenches().then(m => m.mountSpectralNoiseLab),
  },

  // Chapter 2 — Analog, Angle, Digital & Pulse Communications
  {
    slug: "dsb-sc",
    title: "DSB-SC",
    chapter: "Chapter 2 · Suppressed Carrier",
    description:
      "Double-sideband suppressed-carrier modulation, live audio playback, coherent LO & Costas loop recovery.",
    loadMount: () => loadWorkbenches().then(m => m.mountDsbScLab),
  },
  {
    slug: "ssb",
    title: "SSB",
    chapter: "Chapter 2 · Single Sideband",
    description:
      "Hilbert phase-shift & crystal filter USB/LSB generation with synchronous demodulation.",
    loadMount: () => loadWorkbenches().then(m => m.mountSsbLab),
  },
  {
    slug: "vsb",
    title: "VSB",
    chapter: "Chapter 2 · Vestigial Sideband",
    description:
      "FIR Nyquist complementary shaping filter design and distortion-free coherent VSB recovery.",
    loadMount: () => loadWorkbenches().then(m => m.mountVsbLab),
  },
  {
    slug: "am-comparison",
    title: "AM Family Studio & FDM",
    chapter: "Chapter 2 · Comparison & Theory",
    description:
      "Compare DSB-FC, DSB-SC, SSB, and VSB side-by-side with FDM channel multiplexing and analytical proofs.",
    loadMount: () => loadWorkbenches().then(m => m.mountAmComparisonLab),
  },
  {
    slug: "fm-pm",
    title: "FM & PM Angle Modulation",
    chapter: "Chapter 2 · Angle Modulation",
    description:
      "Carson bandwidth, modulation index beta, varactor modulator schematics, and slope/PLL demodulation.",
    loadMount: () => loadWorkbenches().then(m => m.mountFmPmLab),
  },
  {
    slug: "digital-modulation",
    title: "Digital Modulation (ASK/FSK/PSK/QAM)",
    chapter: "Chapter 2 · Digital Links",
    description:
      "Constellation diagrams, eye openings, AWGN bit-error rate curves, and IQ baseband waveforms.",
    loadMount: () => loadWorkbenches().then(m => m.mountDigitalModLab),
  },
  {
    slug: "pulse-modulation",
    title: "Pulse Modulation (PAM/PWM/PCM/DM)",
    chapter: "Chapter 2 · Sampling & Quantization",
    description:
      "Nyquist sampling, natural/flat-top PAM, PWM duty encoding, mu-law PCM quantization, and delta modulation.",
    loadMount: () => loadWorkbenches().then(m => m.mountPulseModLab),
  },
  {
    slug: "signal-channel-tools",
    title: "Channel, Noise & Demodulation Suite",
    chapter: "Chapter 2 · Systems Bench",
    description:
      "Multipath, Doppler offset, AWGN channels, dual signal generator, FFT windows, and coherent receivers.",
    loadMount: () => loadWorkbenches().then(m => m.mountSignalChannelToolsLab),
  },
  {
    slug: "commworld",
    title: "CommWorld 3D Radio Town",
    chapter: "Chapter 2 · Interactive 3D",
    description:
      "Interactive 3D broadcast town with recording studio, antenna tower, coverage heatmap, Follow the Signal, and Receiver X-Ray mode.",
    loadMount: () => loadWorkbenches().then(m => m.mountCommWorldLab),
  },

  // Chapter 4 — Noise Performance of Analog Modulation Systems
  {
    slug: "awgn-channel-fidelity",
    title: "AWGN Channel & Signal Fidelity",
    chapter: "Chapter 4 · Channel & AWGN",
    description:
      "Attenuation r(t) = alpha s(t) + w(t), Gaussian amplitude PDF vs. samples, flat N0/2 PSD, and bandlimited IF noise power Pn = N0 BT.",
    loadMount: () => loadWorkbenches().then(m => m.mountAwgnNoiseLab),
  },
  {
    slug: "superhet-snr-chain",
    title: "Superheterodyne Receiver & SNR",
    chapter: "Chapter 4 · Receiver Chain",
    description:
      "RF-to-IF mixing, LC local oscillator tuning for fixed 455 kHz IF, and pre-/post-detection SNR chain analysis.",
    loadMount: () => loadWorkbenches().then(m => m.mountSuperhetSnrLab),
  },
  {
    slug: "analog-noise-fom",
    title: "AM, DSB-SC, SSB & FM Noise FOM",
    chapter: "Chapter 4 · Modulation Noise",
    description:
      "Compare normalized pre/post SNR, AM carrier penalty, parabolic FM discriminator noise shaping, and click-noise threshold cliff.",
    loadMount: () => loadWorkbenches().then(m => m.mountAnalogNoiseFomLab),
  },

  // Chapter 5 — Digital Modulation and Signal Conversion
  {
    slug: "ch5-sampling-pulse",
    title: "Sampling, Aliasing & PAM/PWM/PPM",
    chapter: "Chapter 5 · Sampling & Pulse Mod",
    description:
      "Nyquist-Shannon condition fs >= 2W, spectral replication Xs(f), folded 3 kHz aliasing, sample-and-hold shapes, and PAM/PWM/PPM.",
    loadMount: () => loadWorkbenches().then(m => m.mountCh5SamplingPulseLab),
  },
  {
    slug: "ch5-quantization-pcm",
    title: "Quantization, Companding & PCM",
    chapter: "Chapter 5 · Quantization & PCM",
    description:
      "Uniform and mu-law companded transfer steps, quantization error variance Delta^2/12, 1.76 + 6.02 nq dB SQNR law, and PCM bitstreams.",
    loadMount: () => loadWorkbenches().then(m => m.mountCh5QuantizationPcmLab),
  },
  {
    slug: "ch5-line-coding",
    title: "Line Coding & Pulse Shaping",
    chapter: "Chapter 5 · Baseband & Pulses",
    description:
      "Unipolar/Polar NRZ and RZ, Bipolar AMI with violation detection, Manchester timing recovery, and Rectangular vs. Raised-Cosine spectra.",
    loadMount: () => loadWorkbenches().then(m => m.mountCh5LineCodingLab),
  },
  {
    slug: "ch5-passband-constellations",
    title: "Digital Passband & Constellations",
    chapter: "Chapter 5 · Passband & I/Q",
    description:
      "OOK, BPSK, BFSK, 4-ASK, QPSK, M-PSK, M-QAM, and M-FSK constellations with AWGN detection, BER curves, and spectral efficiency.",
    loadMount: () => loadWorkbenches().then(m => m.mountCh5PassbandConstellationLab),
  },
];

const NAV_META_BY_SLUG = new Map(LAB_NAV_ORDER.map(entry => [entry.slug, entry]));

export const experiments: readonly Experiment[] = BASE_EXPERIMENTS.map(item => {
  const meta = NAV_META_BY_SLUG.get(item.slug);
  return meta
    ? { ...item, category: meta.category, keywords: meta.keywords }
    : item;
});
