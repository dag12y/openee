export type LabCategory =
  | "all"
  | "signals"
  | "transforms"
  | "probability"
  | "analog"
  | "noise"
  | "ch5-digital"
  | "digital"
  | "circuits";

export interface LabCategoryInfo {
  id: LabCategory;
  label: string;
  shortLabel: string;
}

export const LAB_CATEGORIES: readonly LabCategoryInfo[] = [
  { id: "all", label: "All modules", shortLabel: "All" },
  { id: "signals", label: "Signals & Systems", shortLabel: "Signals" },
  { id: "transforms", label: "Fourier & Transforms", shortLabel: "Transforms" },
  { id: "probability", label: "Probability & Noise", shortLabel: "Probability" },
  { id: "analog", label: "Analog & Angle Mod", shortLabel: "Analog Mod" },
  { id: "noise", label: "Chapter 4 · Noise", shortLabel: "Ch 4 Noise" },
  { id: "ch5-digital", label: "Chapter 5 · Signal Conv. & Mod", shortLabel: "Ch 5 Digital" },
  { id: "digital", label: "Digital & Pulse", shortLabel: "Digital & Pulse" },
  { id: "circuits", label: "Circuits & SPICE", shortLabel: "Circuits" },
] as const;

export interface LabNavEntry {
  slug: string;
  title: string;
  chapter: string;
  category: Exclude<LabCategory, "all">;
  keywords: readonly string[];
}

export const LAB_NAV_ORDER: readonly LabNavEntry[] = [
  {
    slug: "conventional-am",
    title: "Conventional AM",
    chapter: "Chapter 2 · Core",
    category: "analog",
    keywords: ["am", "dsb-fc", "envelope", "carrier", "modulation index", "sideband", "circuit"],
  },
  {
    slug: "fourier-series",
    title: "Fourier series & transform",
    chapter: "Chapter 1 · S3",
    category: "transforms",
    keywords: ["harmonics", "epicycles", "gibbs", "synthesis", "series", "phasor"],
  },
  {
    slug: "circuit-sandbox",
    title: "Circuit Simulation",
    chapter: "Circuit sandbox · ngspice",
    category: "circuits",
    keywords: ["spice", "ngspice", "schematic", "oscilloscope", "multimeter", "opamp", "rlc", "diode"],
  },
  {
    slug: "signals",
    title: "Signals & Euler Identity",
    chapter: "Chapter 1 · Signals",
    category: "signals",
    keywords: ["euler", "phasor", "complex exponential", "3d", "sinusoid", "conjugate", "symmetry"],
  },
  {
    slug: "lti",
    title: "LTI Systems & Convolution",
    chapter: "Chapter 1 · Systems",
    category: "signals",
    keywords: ["lti", "convolution", "impulse response", "continuous", "discrete", "overlap", "3d"],
  },
  {
    slug: "fourier-transform",
    title: "Fourier Transform & Filters",
    chapter: "Chapter 1 · Transforms",
    category: "transforms",
    keywords: ["ctft", "dtft", "fft", "dft", "esd", "parseval", "transform pairs", "spectrum"],
  },
  {
    slug: "laplace-z",
    title: "Laplace & Z-Transforms",
    chapter: "Chapter 1 · s/z-Plane",
    category: "transforms",
    keywords: ["laplace", "z-transform", "poles", "zeros", "roc", "unit circle", "stability"],
  },
  {
    slug: "probability",
    title: "Probability & Random Variables",
    chapter: "Chapter 1 · Probability",
    category: "probability",
    keywords: ["bayes", "pmf", "pdf", "cdf", "gaussian", "jacobian", "clt", "bivariate"],
  },
  {
    slug: "random-processes",
    title: "Random Processes",
    chapter: "Chapter 1 · Stochastic",
    category: "probability",
    keywords: ["ensemble", "wss", "sss", "ergodicity", "autocorrelation", "markov", "wiener"],
  },
  {
    slug: "spectral-noise",
    title: "Spectral Analysis & Noise",
    chapter: "Chapter 1 · Noise",
    category: "probability",
    keywords: ["psd", "wiener-khinchin", "awgn", "snr", "noise bandwidth", "stochastic filter"],
  },
  {
    slug: "dsb-sc",
    title: "DSB-SC",
    chapter: "Chapter 2 · Suppressed Carrier",
    category: "analog",
    keywords: ["dsb-sc", "costas", "coherent", "quadrature null", "ring modulator", "circuit"],
  },
  {
    slug: "ssb",
    title: "SSB",
    chapter: "Chapter 2 · Single Sideband",
    category: "analog",
    keywords: ["ssb", "hilbert", "usb", "lsb", "crystal filter", "bandwidth", "circuit"],
  },
  {
    slug: "vsb",
    title: "VSB",
    chapter: "Chapter 2 · Vestigial Sideband",
    category: "analog",
    keywords: ["vsb", "vestige", "nyquist filter", "ntsc", "shaping filter", "circuit"],
  },
  {
    slug: "am-comparison",
    title: "AM Family Studio & FDM",
    chapter: "Chapter 2 · Comparison & FDM",
    category: "analog",
    keywords: ["comparison", "fdm", "multiplexing", "efficiency", "dsb-fc", "dsb-sc", "ssb", "vsb"],
  },
  {
    slug: "fm-pm",
    title: "FM & PM Angle Modulation",
    chapter: "Chapter 2 · Angle Modulation",
    category: "analog",
    keywords: ["fm", "pm", "carson", "bessel", "deviation", "varactor", "pll", "circuit"],
  },
  {
    slug: "commworld",
    title: "CommWorld 3D Radio Town",
    chapter: "Chapter 2 · Interactive 3D",
    category: "analog",
    keywords: ["3d", "commworld", "town", "radio", "propagation", "coverage", "heatmap", "x-ray", "antenna", "broadcast", "am", "fm", "pm"],
  },
  {
    slug: "digital-modulation",
    title: "Digital Modulation (ASK/FSK/PSK/QAM)",
    chapter: "Chapter 2 · Digital Links",
    category: "digital",
    keywords: ["ask", "fsk", "bpsk", "qpsk", "8-psk", "16-qam", "64-qam", "constellation", "ber", "eye"],
  },
  {
    slug: "pulse-modulation",
    title: "Pulse Modulation (PAM/PWM/PCM/DM)",
    chapter: "Chapter 2 · Sampling & Coding",
    category: "digital",
    keywords: ["pam", "pwm", "pcm", "delta modulation", "nyquist", "aliasing", "quantization"],
  },
  {
    slug: "signal-channel-tools",
    title: "Channel, Noise & Demodulation Suite",
    chapter: "Chapter 2 · Systems Bench",
    category: "digital",
    keywords: ["awgn", "multipath", "doppler", "demodulation", "signal generator", "fft window"],
  },
  {
    slug: "awgn-channel-fidelity",
    title: "AWGN Channel & Signal Fidelity",
    chapter: "Chapter 4 · Channel & AWGN",
    category: "noise",
    keywords: ["chapter 4", "awgn", "gaussian", "n0/2", "psd", "bandlimited noise", "attenuation", "fidelity", "snr"],
  },
  {
    slug: "superhet-snr-chain",
    title: "Superheterodyne Receiver & SNR",
    chapter: "Chapter 4 · Receiver Chain",
    category: "noise",
    keywords: ["chapter 4", "superheterodyne", "mixer", "local oscillator", "if", "455 khz", "pre-detection", "post-detection", "figure of merit"],
  },
  {
    slug: "analog-noise-fom",
    title: "AM, DSB-SC, SSB & FM Noise FOM",
    chapter: "Chapter 4 · Modulation Noise",
    category: "noise",
    keywords: ["chapter 4", "figure of merit", "am", "dsb-sc", "ssb", "fm", "parabolic noise", "threshold cliff", "deviation ratio"],
  },
  {
    slug: "ch5-sampling-pulse",
    title: "Sampling, Aliasing & PAM/PWM/PPM",
    chapter: "Chapter 5 · Sampling & Pulse Mod",
    category: "ch5-digital",
    keywords: ["chapter 5", "nyquist", "aliasing", "sampling", "sample and hold", "flat-top", "pam", "pwm", "ppm"],
  },
  {
    slug: "ch5-quantization-pcm",
    title: "Quantization, Companding & PCM",
    chapter: "Chapter 5 · Quantization & PCM",
    category: "ch5-digital",
    keywords: ["chapter 5", "quantization", "sqnr", "pcm", "companding", "mu-law", "codeword", "step size"],
  },
  {
    slug: "ch5-line-coding",
    title: "Line Coding & Pulse Shaping",
    chapter: "Chapter 5 · Baseband & Pulses",
    category: "ch5-digital",
    keywords: ["chapter 5", "line coding", "nrz", "rz", "bipolar ami", "manchester", "raised cosine", "pulse shaping"],
  },
  {
    slug: "ch5-passband-constellations",
    title: "Digital Passband & Constellations",
    chapter: "Chapter 5 · Passband & I/Q",
    category: "ch5-digital",
    keywords: ["chapter 5", "ook", "bask", "bpsk", "bfsk", "qpsk", "qam", "constellation", "ber", "spectral efficiency"],
  },
] as const;

export function getAdjacentLabs(slug: string): {
  prev: LabNavEntry | null;
  next: LabNavEntry | null;
  current: LabNavEntry | null;
} {
  const idx = LAB_NAV_ORDER.findIndex(item => item.slug === slug);
  if (idx < 0) return { prev: null, next: null, current: null };
  const prev = LAB_NAV_ORDER[(idx - 1 + LAB_NAV_ORDER.length) % LAB_NAV_ORDER.length] ?? null;
  const next = LAB_NAV_ORDER[(idx + 1) % LAB_NAV_ORDER.length] ?? null;
  const current = LAB_NAV_ORDER[idx] ?? null;
  return { prev, next, current };
}

export const MODULE_BADGES: Record<string, string> = {
  "conventional-am": "2B",
  "fourier-series": "cₙ",
  "circuit-sandbox": "SPICE",
  signals: "eʲᶿ",
  lti: "x ∗ h",
  "fourier-transform": "ℱ",
  "laplace-z": "H(s,z)",
  probability: "pₓ(x)",
  "random-processes": "Rₓ(τ)",
  "spectral-noise": "Sₓ(f)",
  "dsb-sc": "2B",
  ssb: "B",
  vsb: "B + Bᵥ",
  "am-comparison": "FDM",
  "fm-pm": "2(Δf + fₘ)",
  commworld: "3D",
  "digital-modulation": "M-QAM",
  "pulse-modulation": "fₛ ≥ 2B",
  "signal-channel-tools": "SNR",
  "awgn-channel-fidelity": "N₀ Bₜ",
  "superhet-snr-chain": "F = Sₒ/Sᵣ",
  "analog-noise-fom": "³⁄₂ D²",
  "ch5-sampling-pulse": "fₛ ≥ 2W",
  "ch5-quantization-pcm": "6.02 n",
  "ch5-line-coding": "NRZ / RC",
  "ch5-passband-constellations": "η = R/B",
};
