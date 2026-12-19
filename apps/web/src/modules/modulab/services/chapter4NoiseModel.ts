/**
 * Chapter 4: Noise Performance of Analog Modulation Systems
 * Pure numerical and analytical models aligned with ECEG-3174 Lecture Slides (1-35).
 * No DOM or UI dependencies.
 */

export type AnalogSchemeId = "AM" | "DSB-SC" | "SSB" | "FM";

export interface AwgnChannelParams {
  /** Channel amplitude attenuation factor alpha in [0, 1] */
  alpha: number;
  /** Desired signal power Ps before attenuation, or at receiver reference [mW] */
  signalPowerMw: number;
  /** One-sided AWGN PSD parameter N0 [W/Hz] (two-sided PSD is N0/2) */
  n0WPerHz: number;
  /** Positive-frequency IF/RF passband bandwidth BT [kHz] */
  bandwidthKhz: number;
  /** Message frequency for time-domain fidelity waveform [Hz] */
  messageFreqHz: number;
  /** Deterministic PRNG seed for repeatable waveform/histogram trials */
  seed: number;
  /** Number of discrete samples for oscilloscope + histogram */
  sampleCount?: number;
}

export interface AwgnHistogramBin {
  centerSigma: number;
  empiricalDensity: number;
  theoreticalPdf: number;
}

export interface AwgnChannelResult {
  attenuatedSignalPowerMw: number;
  noisePowerMw: number;
  snrLinear: number;
  snrDb: number;
  sigma: number;
  empiricalMean: number;
  empiricalVariance: number;
  tNorm: number[];
  cleanMsg: number[];
  attenuatedMsg: number[];
  noisyRx: number[];
  noiseSamples: number[];
  histogram: AwgnHistogramBin[];
}

export interface SuperhetParams {
  /** Incoming RF carrier frequency fc [kHz] */
  fcKhz: number;
  /** Local oscillator frequency fLO [kHz] */
  fLoKhz: number;
  /** Fixed IF center frequency fIF [kHz] (455 kHz standard AM IF) */
  fIfKhz: number;
  /** IF bandpass noise bandwidth BT [kHz] */
  ifBandwidthKhz: number;
  /** Baseband message LPF cutoff bandwidth W [kHz] */
  messageBwKhz: number;
  /** Fixed tank inductance L for LC oscillator readout [uH] */
  oscInductanceUh: number;
  /** Received modulated signal power PR at IF filter output [mW] */
  prMw: number;
  /** One-sided AWGN PSD N0 [W/Hz] */
  n0WPerHz: number;
  /** Effective demodulator type for post-detection gain */
  scheme: AnalogSchemeId;
  /** AM modulation index mu in (0, 1] */
  amMu: number;
  /** FM peak frequency deviation [kHz] */
  fmDeltaFKhz: number;
}

export interface SuperhetResult {
  diffFreqKhz: number;
  sumFreqKhz: number;
  tuningErrorKhz: number;
  isTunedToIf: boolean;
  tuningCapPf: number;
  ifNoisePowerW: number;
  refNoisePowerW: number;
  snrPreLinear: number;
  snrPreDb: number;
  snrRefLinear: number;
  snrRefDb: number;
  snrPostLinear: number;
  snrPostDb: number;
  figureOfMeritLinear: number;
  figureOfMeritDb: number;
}

export interface AnalogModNoiseParams {
  /** Received modulated signal power PR [mW] */
  prMw: number;
  /** One-sided AWGN PSD N0 [W/Hz] */
  n0WPerHz: number;
  /** Baseband message bandwidth W [kHz] */
  messageBwKhz: number;
  /** Conventional AM modulation index mu in [0.1, 1.0] */
  amMu: number;
  /** FM peak frequency deviation delta_f [kHz] */
  fmDeltaFKhz: number;
}

export interface SchemeNoiseMetrics {
  scheme: AnalogSchemeId;
  label: string;
  bandwidthFactorW: number;
  ifBandwidthKhz: number;
  carrierPowerMw: number;
  sidebandPowerMw: number;
  ifNoisePowerW: number;
  outputSignalPowerDesc: string;
  outputNoisePowerW: number;
  snrPreLinear: number;
  snrPreDb: number;
  snrPostLinear: number;
  snrPostDb: number;
  snrRefLinear: number;
  snrRefDb: number;
  normPreToRef: number;
  normPostToRef: number;
  fomLinear: number;
  fomDb: number;
  receiverComplexity: string;
  interpretation: string;
  belowFmThreshold: boolean;
}

export interface ThresholdCurvePoint {
  snrRefDb: number;
  basebandDb: number;
  amEnvelopeDb: number;
  dsbSsbDb: number;
  fmDb: number;
  fmAsymptoticDb: number;
  fmPreDetectionDb: number;
}

/** Deterministic Mulberry32 PRNG */
export function createSeededRng(seed: number): () => number {
  let state = (seed >>> 0) || 1;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Complementary error function erfc(x) with max error < 1.5e-7 */
export function erfcApprox(x: number): number {
  const ax = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * ax);
  const poly =
    (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t +
      0.254829592) *
      t) *
    Math.exp(-ax * ax);
  return x >= 0 ? poly : 2 - poly;
}

export function toDb(linear: number): number {
  if (!Number.isFinite(linear) || linear <= 0) return -120;
  return 10 * Math.log10(linear);
}

/**
 * Simulates r(t) = alpha * s(t) + w(t) over an AWGN bandlimited IF channel.
 * Matches Slides 4-9: Pn = integral(N0/2 df) over passband = N0 * BT.
 */
export function simulateAwgnChannel(params: AwgnChannelParams): AwgnChannelResult {
  const alpha = Math.max(0, Math.min(1, params.alpha));
  const psMw = Math.max(1e-6, params.signalPowerMw);
  const n0 = Math.max(1e-16, params.n0WPerHz);
  const btHz = Math.max(100, params.bandwidthKhz * 1e3);
  const N = Math.max(256, params.sampleCount ?? 1024);

  // Bandlimited total noise power Pn = N0 * BT [Watts -> mW]
  const pnW = n0 * btHz;
  const noisePowerMw = pnW * 1e3;
  const attenuatedSignalPowerMw = alpha * alpha * psMw;

  const snrLinear = attenuatedSignalPowerMw / Math.max(1e-18, noisePowerMw);
  const snrDb = toDb(snrLinear);

  // Normalized message amplitude sqrt(2*P_rx) for a zero-mean unit-envelope sinusoid
  // Scale waveforms relative to desired unit-amplitude message m(t) = sin(2*pi*cycles*t)
  // Clean signal power of A*sin() is A^2 / 2 => A_rx = alpha
  // Corresponding relative noise std dev: sigma_rel = (alpha / sqrt(2)) / sqrt(SNR)
  const msgAmp = 1.0;
  const cleanPowerRel = 0.5 * msgAmp * msgAmp;
  const rxPowerRel = alpha * alpha * cleanPowerRel;
  const noiseVarRel = rxPowerRel / Math.max(1e-9, snrLinear);
  const sigma = alpha > 1e-6 ? Math.sqrt(noiseVarRel) : Math.sqrt(cleanPowerRel / Math.max(1e-9, snrLinear));

  const rng = createSeededRng(params.seed);
  const tNorm: number[] = new Array(N);
  const cleanMsg: number[] = new Array(N);
  const attenuatedMsg: number[] = new Array(N);
  const noisyRx: number[] = new Array(N);
  const noiseSamples: number[] = new Array(N);

  const cycles = Math.max(1, Math.min(8, params.messageFreqHz / 500));
  let sumW = 0;
  let sumW2 = 0;

  for (let i = 0; i < N; i += 2) {
    const u1 = Math.max(1e-12, rng());
    const u2 = rng();
    const mag = Math.sqrt(-2 * Math.log(u1));
    const z0 = mag * Math.cos(2 * Math.PI * u2);
    const z1 = mag * Math.sin(2 * Math.PI * u2);

    const w0 = z0 * sigma;
    const w1 = z1 * sigma;

    const tn0 = i / (N - 1);
    const m0 = Math.sin(2 * Math.PI * cycles * tn0);
    tNorm[i] = tn0;
    cleanMsg[i] = m0;
    attenuatedMsg[i] = alpha * m0;
    noisyRx[i] = alpha * m0 + w0;
    noiseSamples[i] = w0;
    sumW += w0;
    sumW2 += w0 * w0;

    if (i + 1 < N) {
      const tn1 = (i + 1) / (N - 1);
      const m1 = Math.sin(2 * Math.PI * cycles * tn1);
      tNorm[i + 1] = tn1;
      cleanMsg[i + 1] = m1;
      attenuatedMsg[i + 1] = alpha * m1;
      noisyRx[i + 1] = alpha * m1 + w1;
      noiseSamples[i + 1] = w1;
      sumW += w1;
      sumW2 += w1 * w1;
    }
  }

  const empiricalMean = sumW / N;
  const empiricalVariance = sumW2 / N - empiricalMean * empiricalMean;

  // Build standardized Gaussian histogram over [-4 sigma, +4 sigma]
  const numBins = 25;
  const minZ = -4;
  const maxZ = 4;
  const binWidthZ = (maxZ - minZ) / numBins;
  const counts = new Array<number>(numBins).fill(0);
  const denomSigma = Math.max(1e-9, sigma);

  for (let i = 0; i < N; i++) {
    const z = noiseSamples[i]! / denomSigma;
    const idx = Math.floor((z - minZ) / binWidthZ);
    if (idx >= 0 && idx < numBins) {
      counts[idx] = counts[idx]! + 1;
    }
  }

  const histogram: AwgnHistogramBin[] = [];
  for (let b = 0; b < numBins; b++) {
    const centerZ = minZ + (b + 0.5) * binWidthZ;
    const empiricalDensity = counts[b]! / (N * binWidthZ);
    const theoreticalPdf = Math.exp(-0.5 * centerZ * centerZ) / Math.sqrt(2 * Math.PI);
    histogram.push({
      centerSigma: centerZ,
      empiricalDensity,
      theoreticalPdf,
    });
  }

  return {
    attenuatedSignalPowerMw,
    noisePowerMw,
    snrLinear,
    snrDb,
    sigma,
    empiricalMean,
    empiricalVariance,
    tNorm,
    cleanMsg,
    attenuatedMsg,
    noisyRx,
    noiseSamples,
    histogram,
  };
}

/**
 * Superheterodyne Receiver Mixer & Pre/Post SNR Chain (Slides 11-19).
 */
export function evaluateSuperhetChain(params: SuperhetParams): SuperhetResult {
  const fcHz = params.fcKhz * 1e3;
  const fLoHz = params.fLoKhz * 1e3;
  const fIfKhz = params.fIfKhz;
  const diffFreqKhz = Math.abs(params.fcKhz - params.fLoKhz);
  const sumFreqKhz = params.fcKhz + params.fLoKhz;
  const tuningErrorKhz = diffFreqKhz - fIfKhz;
  const isTunedToIf = Math.abs(tuningErrorKhz) <= Math.max(5, params.ifBandwidthKhz * 0.45);

  const inductanceH = Math.max(1e-9, params.oscInductanceUh * 1e-6);
  const tuningCapF = 1 / (Math.pow(2 * Math.PI * Math.max(1, fLoHz), 2) * inductanceH);
  const tuningCapPf = tuningCapF * 1e12;

  const prW = Math.max(1e-12, params.prMw * 1e-3);
  const n0 = Math.max(1e-18, params.n0WPerHz);
  const btHz = Math.max(100, params.ifBandwidthKhz * 1e3);
  const wHz = Math.max(100, params.messageBwKhz * 1e3);

  const ifNoisePowerW = n0 * btHz;
  const refNoisePowerW = n0 * wHz;
  const snrPreLinear = prW / ifNoisePowerW;
  const snrRefLinear = prW / refNoisePowerW;

  const mu = Math.max(0.05, Math.min(1, params.amMu));
  const devRatio = Math.max(0.1, params.fmDeltaFKhz / Math.max(0.1, params.messageBwKhz));

  let fomLinear = 1;
  if (params.scheme === "AM") {
    fomLinear = (mu * mu) / (2 + mu * mu);
  } else if (params.scheme === "FM") {
    fomLinear = 1.5 * devRatio * devRatio;
  } else {
    fomLinear = 1;
  }

  // If LO mistunes outside the fixed IF filter passband, desired IF passband power drops sharply
  const selectivityPass = 1 / (1 + Math.pow(tuningErrorKhz / Math.max(2, params.ifBandwidthKhz * 0.5), 4));
  const snrPostLinear = fomLinear * snrRefLinear * selectivityPass;

  return {
    diffFreqKhz,
    sumFreqKhz,
    tuningErrorKhz,
    isTunedToIf,
    tuningCapPf,
    ifNoisePowerW,
    refNoisePowerW,
    snrPreLinear,
    snrPreDb: toDb(snrPreLinear),
    snrRefLinear,
    snrRefDb: toDb(snrRefLinear),
    snrPostLinear,
    snrPostDb: toDb(snrPostLinear),
    figureOfMeritLinear: fomLinear * selectivityPass,
    figureOfMeritDb: toDb(fomLinear * selectivityPass),
  };
}

/**
 * Evaluates above-threshold & threshold FM output SNR via Rice click-noise theory.
 * Click noise two-sided PSD S_click = 2 N+ ≈ (BT / sqrt(3)) * erfc(sqrt(CNR_pre)).
 */
export function computeFmPostSnrLinear(snrRefLinear: number, deviationRatio: number): {
  snrPostLinear: number;
  snrPreLinear: number;
  belowThreshold: boolean;
} {
  const D = Math.max(0.1, deviationRatio);
  const bwFactor = 2 * (D + 1);
  const snrPreLinear = snrRefLinear / bwFactor;
  const asymptoticLinear = 1.5 * D * D * snrRefLinear;

  // Rice click-noise denominator added to normalized parabolic thermal floor
  const clickRatio =
    4 * Math.sqrt(3) * (D + 1) * snrRefLinear * erfcApprox(Math.sqrt(Math.max(0, snrPreLinear)));
  // Low-CNR suppression when pre-detection CNR drops below ~4 dB (capture loss)
  const lowCnrPenalty = snrPreLinear > 0 ? 1 / (1 + 1 / Math.max(1e-6, snrPreLinear * snrPreLinear)) : 0;
  const snrPostLinear = (asymptoticLinear / (1 + clickRatio)) * lowCnrPenalty;
  const belowThreshold = snrPreLinear < 10; // ~10 dB IF threshold rule of thumb
  return { snrPostLinear, snrPreLinear, belowThreshold };
}

/**
 * Computes Envelope Detector AM output SNR including low-CNR rectification cross-term threshold.
 */
export function computeAmEnvelopePostSnrLinear(snrRefLinear: number, mu: number): number {
  const m2 = mu * mu;
  const fom = m2 / (2 + m2);
  const snrPre = snrRefLinear / 2;
  // Above high CNR (>12 dB), envelope detector converges to fom * snrRef.
  // Below threshold, carrier+noise cross terms add nI*nQ/(2*Ac) penalty (approx 1 + 1/(2*CNR)).
  const thresholdFactor = snrPre > 0 ? 1 / (1 + 1 / Math.max(1e-6, 2 * snrPre)) : 0;
  return fom * snrRefLinear * thresholdFactor;
}

/**
 * Full analytical comparison across AM, DSB-SC, SSB, and FM (Slides 20-34).
 */
export function evaluateAllAnalogSchemes(params: AnalogModNoiseParams): SchemeNoiseMetrics[] {
  const prMw = Math.max(1e-6, params.prMw);
  const prW = prMw * 1e-3;
  const n0 = Math.max(1e-18, params.n0WPerHz);
  const wKhz = Math.max(0.2, params.messageBwKhz);
  const wHz = wKhz * 1e3;
  const mu = Math.max(0.1, Math.min(1, params.amMu));
  const deltaFKhz = Math.max(0.2, params.fmDeltaFKhz);
  const D = deltaFKhz / wKhz;

  const refNoisePowerW = n0 * wHz;
  const snrRefLinear = prW / refNoisePowerW;
  const snrRefDb = toDb(snrRefLinear);

  // 1. Conventional AM (Slides 20-23, 33)
  const amPcFrac = 1 / (1 + (mu * mu) / 2);
  const amPcMw = prMw * amPcFrac;
  const amPsbMw = prMw - amPcMw;
  const amIfNoiseW = 2 * n0 * wHz;
  const amSnrPreLin = prW / amIfNoiseW;
  const amFom = (mu * mu) / (2 + mu * mu);
  const amSnrPostLin = computeAmEnvelopePostSnrLinear(snrRefLinear, mu);

  // 2. DSB-SC (Slides 24-25, 34)
  const dsbIfNoiseW = 2 * n0 * wHz;
  const dsbSnrPreLin = prW / dsbIfNoiseW;
  const dsbSnrPostLin = snrRefLinear;

  // 3. SSB (Slides 26-27, 34)
  const ssbIfNoiseW = n0 * wHz;
  const ssbSnrPreLin = prW / ssbIfNoiseW;
  const ssbSnrPostLin = snrRefLinear;

  // 4. FM (Slides 28-30)
  const fmBwFactor = 2 * (D + 1);
  const fmIfBandwidthKhz = fmBwFactor * wKhz;
  const fmIfNoiseW = n0 * fmIfBandwidthKhz * 1e3;
  const fmFomIdeal = 1.5 * D * D;
  const fmDyn = computeFmPostSnrLinear(snrRefLinear, D);
  const fmFomEffective = fmDyn.snrPostLinear / snrRefLinear;

  return [
    {
      scheme: "AM",
      label: `Conventional AM (μ = ${mu.toFixed(2)})`,
      bandwidthFactorW: 2,
      ifBandwidthKhz: 2 * wKhz,
      carrierPowerMw: amPcMw,
      sidebandPowerMw: amPsbMw,
      ifNoisePowerW: amIfNoiseW,
      outputSignalPowerDesc: "μ² Pc",
      outputNoisePowerW: 2 * n0 * wHz,
      snrPreLinear: amSnrPreLin,
      snrPreDb: toDb(amSnrPreLin),
      snrPostLinear: amSnrPostLin,
      snrPostDb: toDb(amSnrPostLin),
      snrRefLinear,
      snrRefDb,
      normPreToRef: amSnrPreLin / snrRefLinear,
      normPostToRef: amSnrPostLin / snrRefLinear,
      fomLinear: amFom,
      fomDb: toDb(amFom),
      receiverComplexity: "Envelope detector (low)",
      interpretation:
        mu >= 0.99
          ? "2/3 of received power stays in carrier; 4.77 dB SNR penalty."
          : `Only ${((1 - amPcFrac) * 100).toFixed(1)}% sideband power; carrier wastes ${(amPcFrac * 100).toFixed(1)}%.`,
      belowFmThreshold: false,
    },
    {
      scheme: "DSB-SC",
      label: "DSB-SC (Coherent)",
      bandwidthFactorW: 2,
      ifBandwidthKhz: 2 * wKhz,
      carrierPowerMw: 0,
      sidebandPowerMw: prMw,
      ifNoisePowerW: dsbIfNoiseW,
      outputSignalPowerDesc: "2 PR",
      outputNoisePowerW: 2 * n0 * wHz,
      snrPreLinear: dsbSnrPreLin,
      snrPreDb: toDb(dsbSnrPreLin),
      snrPostLinear: dsbSnrPostLin,
      snrPostDb: toDb(dsbSnrPostLin),
      snrRefLinear,
      snrRefDb,
      normPreToRef: 0.5,
      normPostToRef: 1.0,
      fomLinear: 1.0,
      fomDb: 0,
      receiverComplexity: "Coherent local oscillator",
      interpretation: "All PR carries message sidebands; matches baseband SNR (F = 1).",
      belowFmThreshold: false,
    },
    {
      scheme: "SSB",
      label: "SSB (Coherent)",
      bandwidthFactorW: 1,
      ifBandwidthKhz: wKhz,
      carrierPowerMw: 0,
      sidebandPowerMw: prMw,
      ifNoisePowerW: ssbIfNoiseW,
      outputSignalPowerDesc: "PR",
      outputNoisePowerW: n0 * wHz,
      snrPreLinear: ssbSnrPreLin,
      snrPreDb: toDb(ssbSnrPreLin),
      snrPostLinear: ssbSnrPostLin,
      snrPostDb: toDb(ssbSnrPostLin),
      snrRefLinear,
      snrRefDb,
      normPreToRef: 1.0,
      normPostToRef: 1.0,
      fomLinear: 1.0,
      fomDb: 0,
      receiverComplexity: "Coherent LO + sharp SSB filter",
      interpretation: "Halves IF bandwidth to W with no loss in ideal post-detection SNR.",
      belowFmThreshold: false,
    },
    {
      scheme: "FM",
      label: `FM (D = ${D.toFixed(2)})`,
      bandwidthFactorW: fmBwFactor,
      ifBandwidthKhz: fmIfBandwidthKhz,
      carrierPowerMw: prMw,
      sidebandPowerMw: 0,
      ifNoisePowerW: fmIfNoiseW,
      outputSignalPowerDesc: "(Δf)² / 2",
      outputNoisePowerW: (n0 * Math.pow(wHz, 3)) / (3 * prW),
      snrPreLinear: fmDyn.snrPreLinear,
      snrPreDb: toDb(fmDyn.snrPreLinear),
      snrPostLinear: fmDyn.snrPostLinear,
      snrPostDb: toDb(fmDyn.snrPostLinear),
      snrRefLinear,
      snrRefDb,
      normPreToRef: 1 / fmBwFactor,
      normPostToRef: fmFomEffective,
      fomLinear: fmDyn.belowThreshold ? fmFomEffective : fmFomIdeal,
      fomDb: toDb(fmDyn.belowThreshold ? fmFomEffective : fmFomIdeal),
      receiverComplexity: "Limiter + discriminator",
      interpretation: fmDyn.belowThreshold
        ? "Below ~10 dB IF threshold: click noise collapses output SNR."
        : `Parabolic noise shaping gives F ≈ (3/2)D² = ${fmFomIdeal.toFixed(2)} (${toDb(fmFomIdeal).toFixed(2)} dB) above threshold.`,
      belowFmThreshold: fmDyn.belowThreshold,
    },
  ];
}

/**
 * Generates SNR_post (dB) vs SNR_ref (dB) sweep over [0, 50] dB showing threshold curves.
 */
export function buildThresholdSweep(amMu: number, fmDeviationRatio: number): ThresholdCurvePoint[] {
  const points: ThresholdCurvePoint[] = [];
  const D = Math.max(0.2, fmDeviationRatio);
  const mu = Math.max(0.1, Math.min(1, amMu));

  for (let snrRefDb = 0; snrRefDb <= 50; snrRefDb += 1) {
    const snrRefLin = Math.pow(10, snrRefDb / 10);
    const amLin = computeAmEnvelopePostSnrLinear(snrRefLin, mu);
    const fmRes = computeFmPostSnrLinear(snrRefLin, D);
    const fmAsymLin = 1.5 * D * D * snrRefLin;

    points.push({
      snrRefDb,
      basebandDb: snrRefDb,
      amEnvelopeDb: toDb(amLin),
      dsbSsbDb: snrRefDb,
      fmDb: toDb(fmRes.snrPostLinear),
      fmAsymptoticDb: toDb(fmAsymLin),
      fmPreDetectionDb: toDb(fmRes.snrPreLinear),
    });
  }
  return points;
}
