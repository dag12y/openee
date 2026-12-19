/**
 * Chapter 5: Digital Modulation and Signal Conversion — Analytical & Numerical Models
 *
 * Implements explicit, unit-consistent physical models aligned with ECEG-3174 Chapter 5:
 *   1. Nyquist-Shannon sampling, spectral replication X_s(f), aliasing (Slide 16),
 *      ideal/natural/flat-top sampling, and analog pulse modulation (PAM, PWM, PPM).
 *   2. Uniform and mu-law companded quantization, quantization error variance Delta^2/12,
 *      SQNR = 1.76 + 6.02 n_q dB, worked 0-8 V 3-bit example (Slides 24 & 31), and PCM rate.
 *   3. Baseband line coding (Unipolar NRZ/RZ, Polar NRZ/RZ, Bipolar AMI, Manchester),
 *      DC tendency, transition density, zero-run limits, and Rectangular vs Raised-Cosine pulse shaping.
 *   4. Binary (OOK/BASK, BPSK, BFSK) and M-ary (4-ASK, QPSK, 8/16-PSK, 16/64-QAM, 4/8-FSK)
 *      constellations, AWGN detection scatter y_k = a_k + n_k, SER/BER Q-function curves,
 *      minimum Euclidean distance d_min, and spectral efficiency eta = R_b / B.
 */

export type SamplingRegime = "undersampling" | "nyquist" | "oversampling";
export type QuantizerMode = "bipolar-sine" | "worked-8v";
export type LineCodeId =
  | "unipolar-nrz"
  | "polar-nrz"
  | "unipolar-rz"
  | "polar-rz"
  | "ami"
  | "manchester";

export type PassbandSchemeId =
  | "OOK"
  | "BPSK"
  | "4-ASK"
  | "QPSK"
  | "8-PSK"
  | "16-PSK"
  | "16-QAM"
  | "64-QAM"
  | "4-FSK"
  | "8-FSK";

export function mulberry32(seed: number): () => number {
  let state = (seed >>> 0) || 1;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createNormalPairGenerator(seed: number): () => [number, number] {
  const rand = mulberry32(seed);
  return () => {
    const u1 = Math.max(1e-12, rand());
    const u2 = rand();
    const r = Math.sqrt(-2 * Math.log(u1));
    const theta = 2 * Math.PI * u2;
    return [r * Math.cos(theta), r * Math.sin(theta)];
  };
}

/** Complementary error function erfc(x) via Abramowitz & Stegun 7.1.26 (max error <= 1.5e-7). */
export function erfcApprox(x: number): number {
  if (x < 0) return 2 - erfcApprox(-x);
  const t = 1 / (1 + 0.3275911 * x);
  const poly =
    (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t +
      0.254829592) *
      t) *
    Math.exp(-x * x);
  return Math.max(0, Math.min(1, poly));
}

/** Standard normal Q-function: Q(z) = P(Z > z) = 0.5 * erfc(z / sqrt(2)). */
export function qFunc(z: number): number {
  return 0.5 * erfcApprox(z / Math.SQRT2);
}

export function sincNorm(x: number): number {
  if (Math.abs(x) < 1e-8) return 1;
  const px = Math.PI * x;
  return Math.sin(px) / px;
}

/* -------------------------------------------------------------------------- */
/* 1. Sampling, Aliasing & Analog Pulse Modulation (Slides 10-21)             */
/* -------------------------------------------------------------------------- */

export interface SamplingSimulationParams {
  signalFreqKhz: number; // f0 (0.5 .. 6.0 kHz)
  bandwidthWKhz: number; // W (1.0 .. 6.0 kHz)
  samplingRateKhz: number; // fs (2.0 .. 16.0 kHz)
  dutyCycle: number; // 0.2 .. 0.6 for natural/flat-top/PAM
  phaseDeg?: number; // initial phase of input sinusoid
}

export interface SamplingTimePoint {
  tMs: number;
  original: number;
  aliasWave: number;
  naturalPulse: number;
  flatTopPulse: number;
  pamPulse: number;
  pwmPulse: number;
  ppmPulse: number;
}

export interface SamplingSamplePoint {
  index: number;
  tMs: number;
  value: number;
}

export interface SpectralReplicaPoint {
  fKhz: number;
  basebandMag: number;
  summedMag: number;
  replicaMags: number[]; // m = -2 .. +2
}

export interface SamplingSimulationResult {
  regime: SamplingRegime;
  nyquistRateKhz: number;
  aliasFreqKhz: number;
  isAliased: boolean;
  windowMs: number;
  timePoints: SamplingTimePoint[];
  samples: SamplingSamplePoint[];
  spectrum: SpectralReplicaPoint[];
  spectralLimitKhz: number;
}

export function simulateSamplingAndPulseMod(
  params: SamplingSimulationParams,
): SamplingSimulationResult {
  const f0 = Math.max(0.25, Math.min(8, params.signalFreqKhz));
  const w = Math.max(f0, Math.min(8, params.bandwidthWKhz));
  const fs = Math.max(1.5, Math.min(20, params.samplingRateKhz));
  const duty = Math.max(0.15, Math.min(0.65, params.dutyCycle));
  const phiRad = ((params.phaseDeg ?? -70) * Math.PI) / 180; // -70 deg produces clear starting slope like Slide 16
  const windowMs = 2.0;

  const nyquistRateKhz = 2 * w;
  let regime: SamplingRegime;
  if (fs < nyquistRateKhz - 0.08) {
    regime = "undersampling";
  } else if (Math.abs(fs - nyquistRateKhz) <= 0.08) {
    regime = "nyquist";
  } else {
    regime = "oversampling";
  }

  // Exact folded frequency in [0, fs/2] + signed residual so aliasWave(n*Ts) === original(n*Ts)
  const kFold = Math.round(f0 / fs);
  const fResidual = f0 - kFold * fs;
  const aliasFreqKhz = Math.abs(fResidual);
  const isAliased = f0 > fs / 2 + 1e-6;

  const tsMs = 1 / fs;
  const sampleCount = Math.floor(windowMs / tsMs) + 1;
  const samples: SamplingSamplePoint[] = [];
  for (let n = 0; n < sampleCount; n++) {
    const tMs = n * tsMs;
    if (tMs > windowMs + 1e-6) break;
    const val = Math.cos(2 * Math.PI * f0 * tMs + phiRad);
    samples.push({ index: n, tMs, value: val });
  }

  const numTimePts = 440;
  const timePoints: SamplingTimePoint[] = [];
  for (let i = 0; i <= numTimePts; i++) {
    const tMs = (i / numTimePts) * windowMs;
    const original = Math.cos(2 * Math.PI * f0 * tMs + phiRad);
    const aliasWave = Math.cos(2 * Math.PI * fResidual * tMs + phiRad);

    const nSlot = Math.floor(tMs / tsMs);
    const tInSlot = tMs - nSlot * tsMs;
    const fracInSlot = tInSlot / tsMs;
    const heldSample = samples[nSlot]?.value ?? Math.cos(2 * Math.PI * f0 * (nSlot * tsMs) + phiRad);

    // Natural & Flat-top sampling pulses aligned cleanly on interval [0, duty * Ts)
    const inHoldWindow = fracInSlot <= duty;
    const naturalPulse = inHoldWindow ? original : 0;
    const flatTopPulse = inHoldWindow ? heldSample : 0;

    // Analog pulse modulation (Slides 19-21):
    // PAM: narrow pulse scaled by x[n]
    const pamPulse = fracInSlot >= 0.08 && fracInSlot <= 0.08 + Math.min(0.26, duty * 0.5) ? heldSample : 0;
    // PWM: pulse width proportional to (x[n] + 1) / 2
    const pwmWidthFrac = 0.14 + 0.68 * ((heldSample + 1) * 0.5);
    const pwmPulse = fracInSlot >= 0.06 && fracInSlot <= 0.06 + pwmWidthFrac ? 1 : 0;
    // PPM: fixed narrow width shifted inside slot by (x[n] + 1) / 2
    const ppmStartFrac = 0.1 + 0.66 * ((heldSample + 1) * 0.5);
    const ppmPulse = fracInSlot >= ppmStartFrac && fracInSlot <= ppmStartFrac + 0.12 ? 1 : 0;

    timePoints.push({
      tMs,
      original,
      aliasWave,
      naturalPulse,
      flatTopPulse,
      pamPulse,
      pwmPulse,
      ppmPulse,
    });
  }

  // Frequency-domain spectral replicas X_s(f) (Slides 13-15)
  const spectralLimitKhz = Math.max(22, fs * 2.4 + w);
  const specSteps = 320;
  const spectrum: SpectralReplicaPoint[] = [];
  const tri = (f: number, center: number) => Math.max(0, 1 - Math.abs(f - center) / w);

  for (let i = 0; i <= specSteps; i++) {
    const fKhz = -spectralLimitKhz + (i / specSteps) * (2 * spectralLimitKhz);
    const basebandMag = tri(fKhz, 0);
    const replicaMags: number[] = [];
    let summedMag = 0;
    for (let m = -2; m <= 2; m++) {
      const mag = tri(fKhz, m * fs);
      replicaMags.push(mag);
      summedMag += mag;
    }
    spectrum.push({ fKhz, basebandMag, summedMag, replicaMags });
  }

  return {
    regime,
    nyquistRateKhz,
    aliasFreqKhz,
    isAliased,
    windowMs,
    timePoints,
    samples,
    spectrum,
    spectralLimitKhz,
  };
}

/* -------------------------------------------------------------------------- */
/* 2. Quantization, Companding & PCM (Slides 22-32)                           */
/* -------------------------------------------------------------------------- */

export interface QuantizationSimulationParams {
  mode: QuantizerMode;
  bitsPerSample: number; // n_q: 2 .. 8
  peakAmplitudeV: number; // A (for bipolar-sine) or 8 V range in worked-8v
  inputAmplitudeRatio: number; // 0.1 .. 1.0 (fraction of full-scale for weak-signal companding test)
  compandingEnabled: boolean;
  muParam: number; // 0 .. 255 (typically 255 for ITU mu-law)
  samplingRateKhz: number; // fs for PCM bit rate R_PCM = n_q * fs
  probeInputV: number; // single sample probe voltage for transfer curve marker
}

export interface QuantizerTransferPoint {
  x: number;
  yUniform: number;
  yCompanded: number;
}

export interface QuantizedSampleRow {
  index: number;
  tMs: number;
  xV: number;
  levelUniformV: number;
  levelCompandedV: number;
  errorUniformV: number;
  errorCompandedV: number;
  codeword: string;
}

export interface QuantizationSimulationResult {
  minV: number;
  maxV: number;
  levels: number;
  stepSizeV: number;
  theoreticalSqnrDb: number;
  empiricalSqnrUniformDb: number;
  empiricalSqnrCompandedDb: number;
  theoreticalNoiseVar: number;
  empiricalNoiseVarUniform: number;
  pcmBitRateKbps: number;
  probeQuantizedV: number;
  probeCodeword: string;
  transferCurve: QuantizerTransferPoint[];
  waveformPoints: { tMs: number; x: number; xhat: number; error: number }[];
  sampleRows: QuantizedSampleRow[];
  bitstream: string;
}

function muLawCompress(u: number, mu: number): number {
  if (mu <= 1e-3) return u;
  const clamped = Math.max(-1, Math.min(1, u));
  return Math.sign(clamped) * (Math.log(1 + mu * Math.abs(clamped)) / Math.log(1 + mu));
}

function muLawExpand(y: number, mu: number): number {
  if (mu <= 1e-3) return y;
  const clamped = Math.max(-1, Math.min(1, y));
  return Math.sign(clamped) * ((Math.pow(1 + mu, Math.abs(clamped)) - 1) / mu);
}

function quantizeMidRiser(
  val: number,
  minV: number,
  maxV: number,
  levels: number,
): { level: number; idx: number } {
  const span = maxV - minV;
  const delta = span / levels;
  const clamped = Math.min(maxV - 1e-9, Math.max(minV, val));
  const idx = Math.min(levels - 1, Math.max(0, Math.floor((clamped - minV) / delta)));
  const level = minV + (idx + 0.5) * delta;
  return { level, idx };
}

export function simulateQuantizationPcm(
  params: QuantizationSimulationParams,
): QuantizationSimulationResult {
  const nq = Math.max(2, Math.min(8, Math.round(params.bitsPerSample)));
  const levels = Math.pow(2, nq);
  const mu = Math.max(0, Math.min(255, params.muParam));
  const isWorked = params.mode === "worked-8v";
  const ampV = Math.max(0.5, params.peakAmplitudeV);
  const minV = isWorked ? 0 : -ampV;
  const maxV = isWorked ? 8 : ampV;
  const spanV = maxV - minV;
  const stepSizeV = spanV / levels;
  const sigRatio = isWorked ? 1.0 : Math.max(0.08, Math.min(1.0, params.inputAmplitudeRatio));

  const formatWord = (idx: number) => idx.toString(2).padStart(nq, "0");

  const quantizeSample = (x: number, useCompanding: boolean) => {
    if (!useCompanding || isWorked || mu <= 1e-3) {
      const q = quantizeMidRiser(x, minV, maxV, levels);
      return { level: q.level, word: formatWord(q.idx) };
    }
    const u = Math.max(-1, Math.min(1, x / ampV));
    const y = muLawCompress(u, mu);
    const q = quantizeMidRiser(y, -1, 1, levels);
    const uHat = muLawExpand(q.level, mu);
    return { level: uHat * ampV, word: formatWord(q.idx) };
  };

  // Transfer curve points
  const transferCurve: QuantizerTransferPoint[] = [];
  const curvePts = 280;
  for (let i = 0; i <= curvePts; i++) {
    const x = minV + (i / curvePts) * spanV;
    const qUni = quantizeSample(x, false).level;
    const qComp = quantizeSample(x, true).level;
    transferCurve.push({ x, yUniform: qUni, yCompanded: qComp });
  }

  // Probe point (Slide 24: 3.2 V -> 3.5 V -> 011 in 0-8V 3-bit mode)
  const clampedProbe = Math.max(minV, Math.min(maxV - 1e-6, params.probeInputV));
  const probeQ = quantizeSample(clampedProbe, params.compandingEnabled);

  // Waveform & empirical error computation
  const waveformPoints: { tMs: number; x: number; xhat: number; error: number }[] = [];
  const wfCount = 320;
  let sigPowerSum = 0;
  let errUniPowerSum = 0;
  let errCompPowerSum = 0;

  for (let i = 0; i <= wfCount; i++) {
    const tMs = (i / wfCount) * 2.0; // 2 ms span
    const x = isWorked
      ? 4 + 3.7 * Math.sin(2 * Math.PI * 1.0 * tMs - 0.5)
      : ampV * sigRatio * Math.sin(2 * Math.PI * 1.0 * tMs);
    const qU = quantizeSample(x, false).level;
    const qC = quantizeSample(x, true).level;
    const xhat = params.compandingEnabled && !isWorked ? qC : qU;
    const err = x - xhat;
    waveformPoints.push({ tMs, x, xhat, error: err });

    const sigCentered = isWorked ? x - 4 : x;
    sigPowerSum += sigCentered * sigCentered;
    errUniPowerSum += (x - qU) * (x - qU);
    errCompPowerSum += (x - qC) * (x - qC);
  }

  const empiricalNoiseVarUniform = errUniPowerSum / (wfCount + 1);
  const empiricalNoiseVarComp = errCompPowerSum / (wfCount + 1);
  const sigMeanPow = sigPowerSum / (wfCount + 1);
  const empiricalSqnrUniformDb =
    10 * Math.log10(Math.max(1e-12, sigMeanPow) / Math.max(1e-12, empiricalNoiseVarUniform));
  const empiricalSqnrCompandedDb =
    10 * Math.log10(Math.max(1e-12, sigMeanPow) / Math.max(1e-12, empiricalNoiseVarComp));

  // Theoretical full-scale sinusoidal SQNR = 1.76 + 6.02 n_q dB adjusted by loading ratio
  const theoreticalSqnrDb = 1.7609 + 6.0206 * nq + 20 * Math.log10(sigRatio);
  const theoreticalNoiseVar = (stepSizeV * stepSizeV) / 12;

  // Slide 31 fixed worked sample list `[1.2, 3.2, 5.8, 2.1]` vs uniform 6 sinusoid samples
  const rawSamples: { tMs: number; xV: number }[] = isWorked
    ? [
        { tMs: 0.25, xV: 1.2 },
        { tMs: 0.5, xV: 3.2 },
        { tMs: 0.75, xV: 5.8 },
        { tMs: 1.0, xV: 2.1 },
      ]
    : Array.from({ length: 6 }, (_, idx) => {
        const tMs = 0.15 + idx * 0.28;
        return {
          tMs,
          xV: ampV * sigRatio * Math.sin(2 * Math.PI * 1.0 * tMs),
        };
      });

  const sampleRows: QuantizedSampleRow[] = rawSamples.map((s, index) => {
    const uq = quantizeSample(s.xV, false);
    const cq = quantizeSample(s.xV, true);
    const chosen = params.compandingEnabled && !isWorked ? cq : uq;
    return {
      index: index + 1,
      tMs: s.tMs,
      xV: s.xV,
      levelUniformV: uq.level,
      levelCompandedV: cq.level,
      errorUniformV: s.xV - uq.level,
      errorCompandedV: s.xV - cq.level,
      codeword: chosen.word,
    };
  });

  const bitstream = sampleRows.map(r => r.codeword).join(" ");
  const pcmBitRateKbps = nq * Math.max(0.5, params.samplingRateKhz);

  return {
    minV,
    maxV,
    levels,
    stepSizeV,
    theoreticalSqnrDb,
    empiricalSqnrUniformDb,
    empiricalSqnrCompandedDb,
    theoreticalNoiseVar,
    empiricalNoiseVarUniform,
    pcmBitRateKbps,
    probeQuantizedV: probeQ.level,
    probeCodeword: probeQ.word,
    transferCurve,
    waveformPoints,
    sampleRows,
    bitstream,
  };
}

/* -------------------------------------------------------------------------- */
/* 3. Baseband Line Coding & Pulse Shaping (Slides 33-40)                     */
/* -------------------------------------------------------------------------- */

export interface LineCodeSegment {
  tStartBit: number;
  tEndBit: number;
  level: number; // -1, 0, +1
}

export interface LineCodeSummary {
  id: LineCodeId;
  label: string;
  segments: LineCodeSegment[];
  dcAverage: number;
  transitions: number;
  longestConstantBits: number;
  violationAtBit: number | null;
}

export interface PulseShapingPoint {
  normVal: number; // t/T for time or f*T for spectrum
  rectTime: number;
  rcTime: number;
  rectMagSpec: number;
  rcMagSpec: number;
}

export interface LineCodingSimulationResult {
  bits: number[];
  codes: LineCodeSummary[];
  pulseShapes: PulseShapingPoint[];
  rcBandwidthMhz: number;
  rectMainLobeNullMhz: number;
}

function encodeLineCode(
  id: LineCodeId,
  bits: number[],
  injectAmiViolation: boolean,
): LineCodeSummary {
  const halfLevels: number[] = [];
  let amiPolarity = 1;
  let violationAtBit: number | null = null;
  let seenFirstOne = false;

  bits.forEach((b, idx) => {
    if (id === "unipolar-nrz") {
      halfLevels.push(b ? 1 : 0, b ? 1 : 0);
    } else if (id === "polar-nrz") {
      halfLevels.push(b ? 1 : -1, b ? 1 : -1);
    } else if (id === "unipolar-rz") {
      halfLevels.push(b ? 1 : 0, 0);
    } else if (id === "polar-rz") {
      halfLevels.push(b ? 1 : -1, 0);
    } else if (id === "ami") {
      if (b === 1) {
        if (injectAmiViolation && seenFirstOne && violationAtBit === null) {
          // Deliberately repeat previous mark polarity to demonstrate Slide 37 violation rule
          const repeatedPol = -amiPolarity;
          halfLevels.push(repeatedPol, repeatedPol);
          violationAtBit = idx + 1;
        } else {
          halfLevels.push(amiPolarity, amiPolarity);
          amiPolarity = -amiPolarity;
        }
        seenFirstOne = true;
      } else {
        halfLevels.push(0, 0);
      }
    } else {
      // Manchester (Slide 36 convention: 1 = high-to-low, 0 = low-to-high)
      if (b === 1) {
        halfLevels.push(1, -1);
      } else {
        halfLevels.push(-1, 1);
      }
    }
  });

  const segments: LineCodeSegment[] = halfLevels.map((lvl, idx) => ({
    tStartBit: idx * 0.5,
    tEndBit: (idx + 1) * 0.5,
    level: lvl,
  }));

  const dcAverage =
    halfLevels.length > 0
      ? halfLevels.reduce((acc, v) => acc + v, 0) / halfLevels.length
      : 0;

  let transitions = 0;
  let runHalves = 1;
  let maxRunHalves = 1;
  for (let i = 1; i < halfLevels.length; i++) {
    if (halfLevels[i] !== halfLevels[i - 1]) {
      transitions++;
      runHalves = 1;
    } else {
      runHalves++;
      if (runHalves > maxRunHalves) maxRunHalves = runHalves;
    }
  }

  const labelMap: Record<LineCodeId, string> = {
    "unipolar-nrz": "Unipolar NRZ",
    "polar-nrz": "Polar NRZ",
    "unipolar-rz": "Unipolar RZ",
    "polar-rz": "Polar RZ",
    ami: "Bipolar AMI",
    manchester: "Manchester",
  };

  return {
    id,
    label: labelMap[id],
    segments,
    dcAverage,
    transitions,
    longestConstantBits: maxRunHalves * 0.5,
    violationAtBit,
  };
}

export function simulateLineCodesAndPulses(params: {
  bits: number[];
  rolloffAlpha: number;
  symbolRateMbaud: number;
  injectAmiViolation?: boolean;
}): LineCodingSimulationResult {
  const safeBits =
    params.bits.length > 0 ? params.bits.map(b => (b ? 1 : 0)) : [0, 1, 1, 0, 1, 0, 0, 1];
  const alpha = Math.max(0.01, Math.min(1, params.rolloffAlpha));
  const rs = Math.max(0.2, Math.min(10, params.symbolRateMbaud));
  const injectViolation = Boolean(params.injectAmiViolation);

  const ids: LineCodeId[] = [
    "unipolar-nrz",
    "polar-nrz",
    "unipolar-rz",
    "polar-rz",
    "ami",
    "manchester",
  ];
  const codes = ids.map(id => encodeLineCode(id, safeBits, injectViolation));

  // Pulse shaping curves across normalized span u = [-3.0, +3.0]
  const pulseShapes: PulseShapingPoint[] = [];
  const N = 260;
  for (let i = 0; i <= N; i++) {
    const u = -3 + (i / N) * 6;
    const rectTime = Math.abs(u) <= 0.5 ? 1 : 0;

    // Raised cosine impulse response g_RC(t) normalized at t=0 -> 1
    const denom = 1 - Math.pow(2 * alpha * u, 2);
    let rcTime: number;
    if (Math.abs(denom) < 1e-5) {
      rcTime = (Math.PI / 4) * sincNorm(1 / (2 * alpha));
    } else {
      rcTime = (sincNorm(u) * Math.cos(Math.PI * alpha * u)) / denom;
    }

    // Spectra as functions of normalized frequency f*T = u
    const absF = Math.abs(u);
    const rectMagSpec = Math.abs(sincNorm(u));
    let rcMagSpec = 0;
    const fLow = (1 - alpha) / 2;
    const fHigh = (1 + alpha) / 2;
    if (absF <= fLow) {
      rcMagSpec = 1;
    } else if (absF <= fHigh) {
      rcMagSpec = 0.5 * (1 + Math.cos((Math.PI / alpha) * (absF - fLow)));
    } else {
      rcMagSpec = 0;
    }

    pulseShapes.push({
      normVal: u,
      rectTime,
      rcTime,
      rectMagSpec,
      rcMagSpec,
    });
  }

  return {
    bits: safeBits,
    codes,
    pulseShapes,
    rcBandwidthMhz: (1 + alpha) * rs,
    rectMainLobeNullMhz: rs, // one-sided null 1/T = Rs => passband mainlobe 2*Rs
  };
}

/* -------------------------------------------------------------------------- */
/* 4. Digital Passband Modulation, Constellations & AWGN (Slides 41-68)       */
/* -------------------------------------------------------------------------- */

export interface ConstellationPoint {
  index: number;
  i: number;
  q: number;
  bits: string;
  phaseDeg: number;
}

export interface NoisySymbolSample {
  txIndex: number;
  detectedIndex: number;
  i: number;
  q: number;
  isError: boolean;
}

export interface BinaryWavePoint {
  tBit: number;
  bitVal: number;
  ook: number;
  bpsk: number;
  bfsk: number;
}

export interface BerCurvePoint {
  ebN0Db: number;
  bpsk: number;
  qpsk: number;
  qam16: number;
  qam64: number;
  psk8: number;
  bfskCoh: number;
  ookCoh: number;
  selected: number;
}

export interface PassbandSchemeMetrics {
  scheme: PassbandSchemeId;
  M: number;
  bitsPerSymbol: number;
  bitRateMbps: number;
  bandwidthMhz: number;
  spectralEfficiencyBpsHz: number;
  dMinNorm: number; // Euclidean distance normalized to unit average energy E_s=1
  theoreticalSer: number;
  theoreticalBer: number;
}

export interface PassbandSimulationResult {
  constellation: ConstellationPoint[];
  scatter: NoisySymbolSample[];
  empiricalSer: number;
  empiricalBer: number;
  bpskScatter: { b: 0 | 1; y: number; error: boolean }[];
  binaryWave: BinaryWavePoint[];
  activeMetrics: PassbandSchemeMetrics;
  comparisonRows: PassbandSchemeMetrics[]; // Slide 67 benchmark schemes + current
  berCurves: BerCurvePoint[];
  fskToneOffsets: number[]; // Normalized offsets in multiples of Delta_f for M-FSK spectrum
}

function grayEncode(n: number): number {
  return n ^ (n >> 1);
}

export function buildConstellation(scheme: PassbandSchemeId): ConstellationPoint[] {
  if (scheme === "OOK") {
    // Normalized average energy E_s = (0^2 + (sqrt(2))^2)/2 = 1
    const onAmp = Math.SQRT2;
    return [
      { index: 0, i: 0, q: 0, bits: "0", phaseDeg: 0 },
      { index: 1, i: onAmp, q: 0, bits: "1", phaseDeg: 0 },
    ];
  }
  if (scheme === "BPSK") {
    // Slide 54: 0 -> +A, 1 -> -A
    return [
      { index: 0, i: 1, q: 0, bits: "0", phaseDeg: 0 },
      { index: 1, i: -1, q: 0, bits: "1", phaseDeg: 180 },
    ];
  }
  if (scheme === "4-ASK") {
    // Slide 59 unipolar levels {0, A, 2A, 3A} normalized by sqrt(7/2) so E[|a_k|^2] = 1
    const step = Math.sqrt(2 / 7);
    const gray = ["00", "01", "11", "10"];
    return [0, 1, 2, 3].map((k, idx) => ({
      index: idx,
      i: k * step,
      q: 0,
      bits: gray[k]!,
      phaseDeg: 0,
    }));
  }
  if (scheme === "QPSK") {
    // Slide 61 exact Gray mapping: 00 (45°), 01 (135°), 11 (225°), 10 (315°)
    const invSqrt2 = Math.SQRT1_2;
    const pts: [number, number, string, number][] = [
      [invSqrt2, invSqrt2, "00", 45],
      [-invSqrt2, invSqrt2, "01", 135],
      [-invSqrt2, -invSqrt2, "11", 225],
      [invSqrt2, -invSqrt2, "10", 315],
    ];
    return pts.map(([i, q, bits, phaseDeg], index) => ({
      index,
      i,
      q,
      bits,
      phaseDeg,
    }));
  }
  if (scheme === "8-PSK" || scheme === "16-PSK") {
    const M = scheme === "8-PSK" ? 8 : 16;
    const k = Math.log2(M);
    const theta0 = Math.PI / M; // Matches Slide 63 figure: theta_0 = pi / M
    return Array.from({ length: M }, (_, idx) => {
      const ang = theta0 + (2 * Math.PI * idx) / M;
      const g = grayEncode(idx);
      return {
        index: idx,
        i: Math.cos(ang),
        q: Math.sin(ang),
        bits: g.toString(2).padStart(k, "0"),
        phaseDeg: Math.round(((ang * 180) / Math.PI) % 360),
      };
    });
  }
  if (scheme === "16-QAM" || scheme === "64-QAM") {
    const side = scheme === "16-QAM" ? 4 : 8;
    const bitsPerAxis = Math.log2(side);
    const normFactor = scheme === "16-QAM" ? Math.sqrt(10) : Math.sqrt(42);
    const points: ConstellationPoint[] = [];
    for (let row = 0; row < side; row++) {
      for (let col = 0; col < side; col++) {
        const iVal = (2 * col - (side - 1)) / normFactor;
        const qVal = ((side - 1) - 2 * row) / normFactor;
        const gCol = grayEncode(col).toString(2).padStart(bitsPerAxis, "0");
        const gRow = grayEncode(row).toString(2).padStart(bitsPerAxis, "0");
        const idx = points.length;
        const phase = ((Math.atan2(qVal, iVal) * 180) / Math.PI + 360) % 360;
        points.push({
          index: idx,
          i: iVal,
          q: qVal,
          bits: `${gCol}${gRow}`,
          phaseDeg: Math.round(phase),
        });
      }
    }
    return points;
  }

  // M-FSK uses orthogonal tone basis; place orthogonal radii ring summary for 2D preview
  const M = scheme === "8-FSK" ? 8 : 4;
  const k = Math.log2(M);
  return Array.from({ length: M }, (_, idx) => {
    const ang = (2 * Math.PI * idx) / M;
    return {
      index: idx,
      i: Math.cos(ang),
      q: Math.sin(ang),
      bits: grayEncode(idx).toString(2).padStart(k, "0"),
      phaseDeg: Math.round((ang * 180) / Math.PI),
    };
  });
}

export function theoreticalBerForScheme(scheme: PassbandSchemeId, ebN0Db: number): {
  ser: number;
  ber: number;
} {
  const ebN0 = Math.pow(10, ebN0Db / 10);
  if (scheme === "BPSK") {
    const pb = qFunc(Math.sqrt(2 * ebN0));
    return { ser: pb, ber: pb };
  }
  if (scheme === "OOK") {
    // At equal average bit energy E_b, OOK Euclidean spacing is half antipodal => Q(sqrt(E_b/N0))
    const pb = qFunc(Math.sqrt(ebN0));
    return { ser: pb, ber: pb };
  }
  if (scheme === "QPSK") {
    const pb = qFunc(Math.sqrt(2 * ebN0));
    const ser = 1 - Math.pow(1 - pb, 2);
    return { ser, ber: pb };
  }
  if (scheme === "4-ASK") {
    // Unipolar {0, A, 2A, 3A} has E_s = 3.5 A^2 => E_b = 1.75 A^2 => A/2 = sqrt(E_b / 7)
    // d_min / (2 sigma) = sqrt(E_b / (7 * (N0/2))) = sqrt(2/7 * Eb/N0)
    const arg = Math.sqrt((2 / 7) * ebN0);
    const ser = 1.5 * qFunc(arg);
    return { ser: Math.min(0.75, ser), ber: Math.min(0.5, ser / 2) };
  }
  if (scheme === "8-PSK" || scheme === "16-PSK") {
    const M = scheme === "8-PSK" ? 8 : 16;
    const k = Math.log2(M);
    const ser = Math.min(1, 2 * qFunc(Math.sqrt(2 * k * ebN0) * Math.sin(Math.PI / M)));
    return { ser, ber: Math.min(0.5, ser / k) };
  }
  if (scheme === "16-QAM" || scheme === "64-QAM") {
    const M = scheme === "16-QAM" ? 16 : 64;
    const k = Math.log2(M);
    const q = qFunc(Math.sqrt((3 * k * ebN0) / (M - 1)));
    const pSqrtM = 2 * (1 - 1 / Math.sqrt(M)) * q;
    const ser = Math.min(1, 1 - Math.pow(1 - pSqrtM, 2));
    return { ser, ber: Math.min(0.5, ser / k) };
  }

  // Orthogonal M-FSK coherent union bound
  const M = scheme === "8-FSK" ? 8 : 4;
  const k = Math.log2(M);
  const ser = Math.min(1, (M - 1) * qFunc(Math.sqrt(k * ebN0)));
  const ber = Math.min(0.5, ((M / 2) / (M - 1)) * ser);
  return { ser, ber };
}

function computeSchemeMetrics(
  scheme: PassbandSchemeId,
  symbolRateMbaud: number,
  rolloffAlpha: number,
  ebN0Db: number,
  fskToneRatio: number,
): PassbandSchemeMetrics {
  const mMap: Record<PassbandSchemeId, number> = {
    OOK: 2,
    BPSK: 2,
    "4-ASK": 4,
    QPSK: 4,
    "8-PSK": 8,
    "16-PSK": 16,
    "16-QAM": 16,
    "64-QAM": 64,
    "4-FSK": 4,
    "8-FSK": 8,
  };
  const M = mMap[scheme];
  const bitsPerSymbol = Math.log2(M);
  const bitRateMbps = symbolRateMbaud * bitsPerSymbol;
  const baseBwMhz = (1 + rolloffAlpha) * symbolRateMbaud;
  const isFsk = scheme === "4-FSK" || scheme === "8-FSK";
  const bandwidthMhz = isFsk
    ? baseBwMhz + (M - 1) * fskToneRatio * symbolRateMbaud
    : baseBwMhz;
  const spectralEfficiencyBpsHz = bitRateMbps / Math.max(1e-6, bandwidthMhz);

  let dMinNorm: number;
  if (scheme === "BPSK") dMinNorm = 2.0;
  else if (scheme === "OOK") dMinNorm = Math.SQRT2;
  else if (scheme === "4-ASK") dMinNorm = Math.sqrt(2 / 7);
  else if (scheme === "QPSK" || scheme === "8-PSK" || scheme === "16-PSK") {
    dMinNorm = 2 * Math.sin(Math.PI / M);
  } else if (scheme === "16-QAM" || scheme === "64-QAM") {
    dMinNorm = Math.sqrt(6 / (M - 1));
  } else {
    dMinNorm = Math.SQRT2; // Orthogonal FSK unit-energy basis distance
  }

  const { ser, ber } = theoreticalBerForScheme(scheme, ebN0Db);
  return {
    scheme,
    M,
    bitsPerSymbol,
    bitRateMbps,
    bandwidthMhz,
    spectralEfficiencyBpsHz,
    dMinNorm,
    theoreticalSer: ser,
    theoreticalBer: ber,
  };
}

export function simulatePassbandModulation(params: {
  bits: number[];
  scheme: PassbandSchemeId;
  symbolRateMbaud: number;
  rolloffAlpha: number;
  ebN0Db: number;
  fskToneRatio: number;
  seed: number;
}): PassbandSimulationResult {
  const safeBits =
    params.bits.length >= 8 ? params.bits.map(b => (b ? 1 : 0)) : [1, 0, 1, 1, 0, 0, 1, 0];
  const rs = Math.max(0.2, Math.min(10, params.symbolRateMbaud));
  const alpha = Math.max(0, Math.min(1, params.rolloffAlpha));
  const ebN0Db = Math.max(0, Math.min(20, params.ebN0Db));
  const fskRatio = Math.max(0.4, Math.min(2.5, params.fskToneRatio));

  const constellation = buildConstellation(params.scheme);
  const k = Math.log2(constellation.length);
  const ebN0Lin = Math.pow(10, ebN0Db / 10);
  const esN0Lin = k * ebN0Lin; // Normalized E_s = 1 => N0 = 1 / esN0Lin => sigma_dim = sqrt(N0 / 2)
  const sigmaDim = 1 / Math.sqrt(2 * Math.max(1e-6, esN0Lin));

  const nextNormalPair = createNormalPairGenerator(params.seed);
  const rand = mulberry32(params.seed + 911);

  const totalScatter = 360;
  const scatter: NoisySymbolSample[] = [];
  const isFsk = params.scheme === "4-FSK" || params.scheme === "8-FSK";
  let symbolErrors = 0;
  let bitErrors = 0;

  if (!isFsk) {
    for (let s = 0; s < totalScatter; s++) {
      const txIdx = Math.floor(rand() * constellation.length);
      const tx = constellation[txIdx]!;
      const [ni, nq] = nextNormalPair();
      const rxI = tx.i + ni * sigmaDim;
      const rxQ =
        params.scheme === "OOK" || params.scheme === "BPSK" || params.scheme === "4-ASK"
          ? nq * sigmaDim * 0.35 // 1D constellations plotted cleanly with narrow vertical jitter like Slide 56
          : tx.q + nq * sigmaDim;

      // Nearest-neighbor detection on active signal coordinates
      let bestIdx = 0;
      let bestDist2 = Infinity;
      const oneDim =
        params.scheme === "OOK" || params.scheme === "BPSK" || params.scheme === "4-ASK";
      for (let c = 0; c < constellation.length; c++) {
        const pt = constellation[c]!;
        const di = rxI - pt.i;
        const dq = oneDim ? 0 : rxQ - pt.q;
        const d2 = di * di + dq * dq;
        if (d2 < bestDist2) {
          bestDist2 = d2;
          bestIdx = c;
        }
      }

      const err = bestIdx !== txIdx;
      if (err) {
        symbolErrors++;
        const txBits = tx.bits;
        const rxBits = constellation[bestIdx]!.bits;
        for (let bi = 0; bi < txBits.length; bi++) {
          if (txBits[bi] !== rxBits[bi]) bitErrors++;
        }
      }

      scatter.push({
        txIndex: txIdx,
        detectedIndex: bestIdx,
        i: rxI,
        q: rxQ,
        isError: err,
      });
    }
  } else {
    // Orthogonal M-dimensional AWGN detector for M-FSK + 2D visualization jitter
    const M = constellation.length;
    const fskSigma = 1 / Math.sqrt(2 * Math.max(1e-6, esN0Lin));
    for (let s = 0; s < totalScatter; s++) {
      const txIdx = Math.floor(rand() * M);
      const tx = constellation[txIdx]!;
      let bestIdx = 0;
      let bestCorr = -Infinity;
      for (let m = 0; m < M; m++) {
        const [nw] = nextNormalPair();
        const corr = (m === txIdx ? 1 : 0) + nw * fskSigma;
        if (corr > bestCorr) {
          bestCorr = corr;
          bestIdx = m;
        }
      }
      const err = bestIdx !== txIdx;
      if (err) {
        symbolErrors++;
        const txBits = tx.bits;
        const rxBits = constellation[bestIdx]!.bits;
        for (let bi = 0; bi < txBits.length; bi++) {
          if (txBits[bi] !== rxBits[bi]) bitErrors++;
        }
      }
      const [vi, vq] = nextNormalPair();
      const targetPt = constellation[bestIdx]!;
      scatter.push({
        txIndex: txIdx,
        detectedIndex: bestIdx,
        i: targetPt.i + vi * Math.min(0.18, fskSigma * 0.6),
        q: targetPt.q + vq * Math.min(0.18, fskSigma * 0.6),
        isError: err,
      });
    }
  }

  const empiricalSer = symbolErrors / totalScatter;
  const empiricalBer = bitErrors / (totalScatter * k);

  // Slide 56 Coherent BPSK 1D threshold scatter (y = (1 - 2b)*sqrt(Eb) + n)
  const bpskSigma = 1 / Math.sqrt(2 * Math.max(1e-6, ebN0Lin));
  const bpskScatter: { b: 0 | 1; y: number; error: boolean }[] = [];
  for (let i = 0; i < 160; i++) {
    const b: 0 | 1 = i < 80 ? 0 : 1;
    const [nSample] = nextNormalPair();
    const y = (1 - 2 * b) * 1.0 + nSample * bpskSigma;
    const bHat: 0 | 1 = y >= 0 ? 0 : 1;
    bpskScatter.push({ b, y, error: bHat !== b });
  }

  // Binary OOK, BPSK, BFSK continuous carrier waveforms for input bit sequence (Slides 7, 42, 49, 52, 54)
  const binaryWave: BinaryWavePoint[] = [];
  const waveSamples = safeBits.length * 48;
  const cyclesPerBit = 3.0;
  let fskPhase = 0;
  for (let i = 0; i <= waveSamples; i++) {
    const tBit = (i / waveSamples) * safeBits.length;
    const bIdx = Math.min(safeBits.length - 1, Math.floor(tBit));
    const bitVal = safeBits[bIdx] ?? 0;
    const dt = safeBits.length / waveSamples;
    const freqCycles = bitVal === 1 ? cyclesPerBit + 1.5 : Math.max(1.2, cyclesPerBit - 1.2);
    fskPhase += 2 * Math.PI * freqCycles * dt;

    binaryWave.push({
      tBit,
      bitVal,
      ook: bitVal === 1 ? Math.sin(2 * Math.PI * cyclesPerBit * tBit) : 0,
      bpsk: Math.sin(2 * Math.PI * cyclesPerBit * tBit + (bitVal === 1 ? Math.PI : 0)),
      bfsk: Math.sin(fskPhase),
    });
  }

  // Comparison rows (Slide 67 benchmark schemes + currently selected if not in default list)
  const baseSchemes: PassbandSchemeId[] = ["BPSK", "QPSK", "16-QAM", "64-QAM"];
  const compareList = baseSchemes.includes(params.scheme)
    ? baseSchemes
    : [params.scheme, ...baseSchemes];
  const comparisonRows = compareList.map(s =>
    computeSchemeMetrics(s, rs, alpha, ebN0Db, fskRatio),
  );
  const activeMetrics = computeSchemeMetrics(params.scheme, rs, alpha, ebN0Db, fskRatio);

  // BER curve sweep over Eb/N0 in [0, 20] dB
  const berCurves: BerCurvePoint[] = [];
  for (let db = 0; db <= 20; db += 0.5) {
    berCurves.push({
      ebN0Db: db,
      bpsk: theoreticalBerForScheme("BPSK", db).ber,
      qpsk: theoreticalBerForScheme("QPSK", db).ber,
      qam16: theoreticalBerForScheme("16-QAM", db).ber,
      qam64: theoreticalBerForScheme("64-QAM", db).ber,
      psk8: theoreticalBerForScheme("8-PSK", db).ber,
      bfskCoh: theoreticalBerForScheme("4-FSK", db).ber,
      ookCoh: theoreticalBerForScheme("OOK", db).ber,
      selected: theoreticalBerForScheme(params.scheme, db).ber,
    });
  }

  // M-FSK tone indices (Slide 60: fi = fc + (2i - M + 1)*Delta_f)
  const mOrder = activeMetrics.M;
  const fskToneOffsets = Array.from({ length: isFsk ? mOrder : 2 }, (_, i) =>
    2 * i - (isFsk ? mOrder : 2) + 1,
  );

  return {
    constellation,
    scatter,
    empiricalSer,
    empiricalBer,
    bpskScatter,
    binaryWave,
    activeMetrics,
    comparisonRows,
    berCurves,
    fskToneOffsets,
  };
}
