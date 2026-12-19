/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  FourierSeriesHarmonic,
  FourierSeriesResult,
  ContinuousSpectrumPoint,
  FourierTransformResult,
  ComplexNumber,
  PoleZero,
  ROCDefinition,
} from './types';
import { CompiledFunction } from './mathParser';

// ==========================================
// 1. FOURIER SERIES ENGINE
// ==========================================

export interface FourierSeriesOptions {
  period: number;             // T0 in seconds
  harmonicsCount: number;     // N
  samplePoints?: number;      // M (e.g. 512)
  applyLanczos?: boolean;     // Sigma smoothing factors
  numPeriods?: number;        // Periods to display (e.g. 1, 2, 3, 4)
  centerAtZero?: boolean;     // Display range [-numPeriods*T/2, +numPeriods*T/2]
}

// Mathematically safe positive modulo for periodic signals
export function positiveMod(t: number, T: number): number {
  return ((t % T) + T) % T;
}

export function computeFourierSeries(
  compiledFn: CompiledFunction,
  options: FourierSeriesOptions
): FourierSeriesResult & {
  extendedTime: number[];
  extendedOriginal: number[];
  extendedReconstructed: number[];
} {
  const {
    period,
    harmonicsCount,
    samplePoints = 512,
    applyLanczos = false,
    numPeriods = 3,
    centerAtZero = true,
  } = options;

  const T = Math.max(0.01, period);
  const N = Math.max(1, Math.min(60, harmonicsCount));
  const M = samplePoints;
  const dt = T / M;
  const omega0 = (2 * Math.PI) / T;
  const f0 = 1 / T;

  // Sample original periodic function over one fundamental period [0, T)
  const tValues: number[] = new Array(M);
  const originalSignal: number[] = new Array(M);

  for (let k = 0; k < M; k++) {
    const t = k * dt;
    tValues[k] = t;
    originalSignal[k] = compiledFn.evalAt({ t, n: k });
  }

  // Periodic Trapezoidal Quadrature (Exponential spectral convergence for periodic functions)
  // a0 = (1/T) * int_0^T x(t) dt = (1/M) * sum_{k=0}^{M-1} x(t_k)
  let sumA0 = 0;
  for (let k = 0; k < M; k++) {
    sumA0 += originalSignal[k]!;
  }
  const a0 = sumA0 / M;

  // Harmonics calculation: an and bn
  // an = (2/M) * sum_{k=0}^{M-1} x(t_k) * cos(n * omega0 * t_k)
  // bn = (2/M) * sum_{k=0}^{M-1} x(t_k) * sin(n * omega0 * t_k)
  const harmonics: FourierSeriesHarmonic[] = [];
  let reconstructedPower = a0 * a0;

  for (let n = 1; n <= N; n++) {
    const nw0 = n * omega0;

    let sumAn = 0;
    let sumBn = 0;

    for (let k = 0; k < M; k++) {
      const t = tValues[k]!;
      const val = originalSignal[k]!;
      sumAn += val * Math.cos(nw0 * t);
      sumBn += val * Math.sin(nw0 * t);
    }

    const an = (2 * sumAn) / M;
    const bn = (2 * sumBn) / M;

    // Complex Fourier coefficient cn magnitude & phase
    // cn = 1/2 * (an - j * bn), |cn| = sqrt(an^2 + bn^2)/2
    const magnitude = Math.sqrt(an * an + bn * bn) / 2;
    const phase = -Math.atan2(bn, an);

    harmonics.push({
      n,
      an: Math.abs(an) < 1e-7 ? 0 : an,
      bn: Math.abs(bn) < 1e-7 ? 0 : bn,
      magnitude: Math.abs(magnitude) < 1e-7 ? 0 : magnitude,
      phase,
      freq: n * f0,
    });

    reconstructedPower += 0.5 * (an * an + bn * bn);
  }

  // Reconstruct waveform using synthesis equation
  const reconstructedSignal: number[] = new Array(M);
  let signalPower = 0;
  let sse = 0;

  for (let i = 0; i < M; i++) {
    const t = tValues[i]!;
    let val = a0;

    for (let n = 1; n <= N; n++) {
      const h = harmonics[n - 1]!;
      let factor = 1.0;
      if (applyLanczos && N > 1) {
        // Lanczos sigma factor: sinc(n/N) = sin(pi * n / N) / (pi * n / N)
        const arg = (Math.PI * n) / N;
        factor = Math.sin(arg) / arg;
      }
      val += factor * (h.an * Math.cos(n * omega0 * t) + h.bn * Math.sin(n * omega0 * t));
    }

    reconstructedSignal[i] = val;
    const orig = originalSignal[i]!;
    signalPower += orig * orig;
    const err = orig - val;
    sse += err * err;
  }

  signalPower = signalPower / M;
  const mse = sse / M;

  // Total Harmonic Distortion metric
  const fundamentalMag = harmonics.length > 0 ? harmonics[0]!.magnitude : 1;
  let harmonicEnergy = 0;
  for (let n = 1; n < harmonics.length; n++) {
    harmonicEnergy += harmonics[n]!.magnitude * harmonics[n]!.magnitude;
  }
  const thdPercent =
    fundamentalMag > 1e-6
      ? (Math.sqrt(harmonicEnergy) / fundamentalMag) * 100
      : 0;

  // Extended Multi-Period Arrays (Allows user to see beyond what is shown!)
  const totalPeriods = Math.max(1, Math.min(6, numPeriods));
  const extM = M * totalPeriods;
  const tStart = centerAtZero ? -(totalPeriods / 2) * T : 0;
  const extDt = (totalPeriods * T) / extM;

  const extendedTime: number[] = new Array(extM);
  const extendedOriginal: number[] = new Array(extM);
  const extendedReconstructed: number[] = new Array(extM);

  for (let k = 0; k < extM; k++) {
    const t = tStart + k * extDt;
    extendedTime[k] = t;

    // Periodic evaluation of original signal: map any t to [0, T)
    const tPeriodic = positiveMod(t, T);
    extendedOriginal[k] = compiledFn.evalAt({ t: tPeriodic, n: Math.floor(t / T) });

    // Evaluate reconstructed Fourier synthesis at time t
    let val = a0;
    for (let n = 1; n <= N; n++) {
      const h = harmonics[n - 1]!;
      let factor = 1.0;
      if (applyLanczos && N > 1) {
        const arg = (Math.PI * n) / N;
        factor = Math.sin(arg) / arg;
      }
      val += factor * (h.an * Math.cos(n * omega0 * t) + h.bn * Math.sin(n * omega0 * t));
    }
    extendedReconstructed[k] = val;
  }

  // Discontinuity and Gibbs phenomenon analysis
  let maxJump = 0;
  let jumpIdx = -1;
  for (let i = 1; i < M; i++) {
    const diff = Math.abs(originalSignal[i]! - originalSignal[i - 1]!);
    if (diff > maxJump) {
      maxJump = diff;
      jumpIdx = i;
    }
  }

  const hasDiscontinuity = maxJump > 0.35;
  let gibbsOvershootRatio: number | undefined;

  if (hasDiscontinuity && jumpIdx > 0) {
    const searchWindow = Math.min(30, Math.floor(M / 10));
    let localMaxOrig = -Infinity;
    let localMaxRecon = -Infinity;
    const startIdx = Math.max(0, jumpIdx - searchWindow);
    const endIdx = Math.min(M - 1, jumpIdx + searchWindow);

    for (let i = startIdx; i <= endIdx; i++) {
      if (originalSignal[i]! > localMaxOrig) localMaxOrig = originalSignal[i]!;
      if (reconstructedSignal[i]! > localMaxRecon) localMaxRecon = reconstructedSignal[i]!;
    }

    if (maxJump > 1e-4) {
      const overshoot = localMaxRecon - localMaxOrig;
      gibbsOvershootRatio = overshoot > 0 ? (overshoot / maxJump) * 100 : 0;
    }
  }

  return {
    tValues,
    originalSignal,
    reconstructedSignal,
    extendedTime,
    extendedOriginal,
    extendedReconstructed,
    harmonics,
    a0,
    mse,
    thdPercent,
    signalPower,
    reconstructedPower,
    gibbsOvershootRatio,
    hasDiscontinuity,
    isAnalytical: false,
  };
}

// ==========================================
// 2. FOURIER TRANSFORM ENGINE (CTFT & DTFT)
// ==========================================

export interface FourierTransformOptions {
  timeSpan: number;           // total duration e.g. [-T/2, T/2]
  timeSamples: number;        // e.g. 512
  omegaMax: number;           // max frequency in rad/s
  omegaPoints: number;        // e.g. 256
  windowType?: 'rectangular' | 'hann' | 'hamming' | 'blackman';
}

export function computeContinuousFourierTransform(
  compiledFn: CompiledFunction,
  options: FourierTransformOptions
): FourierTransformResult & { rawOriginalSignal: number[] } {
  const {
    timeSpan,
    timeSamples,
    omegaMax,
    omegaPoints,
    windowType = 'rectangular',
  } = options;

  const N = timeSamples;
  const T = Math.max(0.1, timeSpan);
  const dt = T / (N - 1);
  const tStart = -T / 2;

  const timeValues: number[] = new Array(N);
  const rawOriginalSignal: number[] = new Array(N);
  const timeSignal: number[] = new Array(N);

  // Sample pristine original signal and apply windowing function
  for (let i = 0; i < N; i++) {
    const t = tStart + i * dt;
    timeValues[i] = t;
    const rawVal = compiledFn.evalAt({ t, n: i });
    rawOriginalSignal[i] = rawVal;

    // Window factor w[i]
    let win = 1.0;
    const normI = i / (N - 1); // 0 to 1
    if (windowType === 'hann') {
      win = 0.5 * (1 - Math.cos(2 * Math.PI * normI));
    } else if (windowType === 'hamming') {
      win = 0.54 - 0.46 * Math.cos(2 * Math.PI * normI);
    } else if (windowType === 'blackman') {
      win =
        0.42 -
        0.5 * Math.cos(2 * Math.PI * normI) +
        0.08 * Math.cos(4 * Math.PI * normI);
    }

    timeSignal[i] = rawVal * win;
  }

  // Compute Continuous-time Fourier Transform integral:
  // X(j*omega) = int_{-T/2}^{T/2} x(t) * exp(-j * omega * t) dt
  // e^{-j*omega*t} = cos(omega*t) - j*sin(omega*t)
  const spectrum: ContinuousSpectrumPoint[] = [];
  const K = omegaPoints;
  const dOmega = (2 * omegaMax) / (K - 1);

  for (let k = 0; k < K; k++) {
    const omega = -omegaMax + k * dOmega;
    const freqHz = omega / (2 * Math.PI);

    let realSum = 0;
    let imagSum = 0;

    // Trapezoidal quadrature
    for (let i = 0; i < N; i++) {
      const t = timeValues[i]!;
      const val = timeSignal[i]!;
      const weight = i === 0 || i === N - 1 ? 0.5 : 1.0;

      const cosVal = Math.cos(omega * t);
      const sinVal = -Math.sin(omega * t); // e^{-j*omega*t} = cos - j*sin

      realSum += weight * val * cosVal * dt;
      imagSum += weight * val * sinVal * dt;
    }

    const mag = Math.sqrt(realSum * realSum + imagSum * imagSum);
    const magDb = 20 * Math.log10(Math.max(1e-6, mag));
    const phase = Math.atan2(imagSum, realSum);

    spectrum.push({
      omega,
      freqHz,
      real: realSum,
      imag: imagSum,
      magnitude: mag,
      magnitudeDb: magDb,
      phase,
    });
  }

  const frequencyResolution = 1 / T;

  return {
    timeValues,
    rawOriginalSignal,
    timeSignal,
    spectrum,
    samplingPeriod: dt,
    frequencyResolution,
    windowType,
    isAnalytical: false,
  };
}

// Compute DTFT of a sequence x[n]
export function computeDTFT(
  sequence: number[],
  nStart: number,
  numPoints = 256
): { omega: number[]; magnitude: number[]; phase: number[] } {
  const omega: number[] = [];
  const magnitude: number[] = [];
  const phase: number[] = [];

  for (let i = 0; i < numPoints; i++) {
    const w = -Math.PI + (2 * Math.PI * i) / (numPoints - 1);
    omega.push(w);

    let re = 0;
    let im = 0;

    for (let k = 0; k < sequence.length; k++) {
      const n = nStart + k;
      const val = sequence[k]!;
      re += val * Math.cos(w * n);
      im -= val * Math.sin(w * n);
    }

    magnitude.push(Math.sqrt(re * re + im * im));
    phase.push(Math.atan2(im, re));
  }

  return { omega, magnitude, phase };
}

// ==========================================
// 3. LAPLACE & S-PLANE ENGINE
// ==========================================

export function evaluateSPlaneTransferFunction(
  poles: ComplexNumber[],
  zeros: ComplexNumber[],
  gain: number,
  s: ComplexNumber
): { magnitude: number; phase: number; real: number; imag: number } {
  let numMag = 1.0;
  let numPhase = 0.0;

  for (const z of zeros) {
    const dre = s.re - z.re;
    const dim = s.im - z.im;
    const dist = Math.sqrt(dre * dre + dim * dim);
    numMag *= dist;
    numPhase += Math.atan2(dim, dre);
  }

  let denMag = 1.0;
  let denPhase = 0.0;

  for (const p of poles) {
    const dre = s.re - p.re;
    const dim = s.im - p.im;
    const dist = Math.sqrt(dre * dre + dim * dim);
    denMag *= Math.max(1e-9, dist);
    denPhase += Math.atan2(dim, dre);
  }

  const totalGain = Math.abs(gain);
  const mag = (totalGain * numMag) / denMag;
  let phase = numPhase - denPhase;
  if (gain < 0) phase += Math.PI;

  return {
    magnitude: Math.min(100, mag),
    phase: ((phase + Math.PI) % (2 * Math.PI)) - Math.PI,
    real: mag * Math.cos(phase),
    imag: mag * Math.sin(phase),
  };
}

export function determineLaplaceROC(
  poles: ComplexNumber[],
  sidedness: 'causal' | 'anti-causal' | 'bilateral'
): ROCDefinition {
  if (poles.length === 0) {
    return {
      type: 'causal',
      isStable: true,
      containsBoundary: true,
      description: 'Entire complex s-plane (FIR / All-zero system). Universally stable.',
    };
  }

  const realParts = poles.map((p) => p.re);
  const maxReal = Math.max(...realParts);
  const minReal = Math.min(...realParts);

  if (sidedness === 'causal') {
    const isStable = maxReal < 0;
    return {
      type: 'causal',
      outerRadius: maxReal,
      isStable,
      containsBoundary: maxReal < 0,
      description: `Re{s} > ${maxReal.toFixed(2)}. ${
        isStable
          ? 'BIBO Stable: ROC contains the jω axis.'
          : 'Unstable: All poles must lie in the LHP (Re{s} < 0) for a causal system to be stable.'
      }`,
    };
  }

  if (sidedness === 'anti-causal') {
    const isStable = minReal > 0;
    return {
      type: 'anti-causal',
      innerRadius: minReal,
      isStable,
      containsBoundary: minReal > 0,
      description: `Re{s} < ${minReal.toFixed(2)}. ${
        isStable ? 'Stable (contains jω axis).' : 'Unstable (jω axis not included in ROC).'
      }`,
    };
  }

  // Bilateral strip
  const containsBoundary = minReal < 0 && maxReal > 0;
  return {
    type: 'bilateral',
    innerRadius: minReal,
    outerRadius: maxReal,
    isStable: containsBoundary,
    containsBoundary,
    description: `${minReal.toFixed(2)} < Re{s} < ${maxReal.toFixed(2)}. ${
      containsBoundary ? 'Stable strip containing jω axis.' : 'Unstable bilateral strip.'
    }`,
  };
}

// ==========================================
// 4. Z-TRANSFORM & Z-PLANE ENGINE
// ==========================================

export function evaluateZPlaneTransferFunction(
  poles: ComplexNumber[],
  zeros: ComplexNumber[],
  gain: number,
  z: ComplexNumber
): { magnitude: number; phase: number } {
  let numMag = 1.0;
  let numPhase = 0.0;

  for (const z0 of zeros) {
    const dre = z.re - z0.re;
    const dim = z.im - z0.im;
    const dist = Math.sqrt(dre * dre + dim * dim);
    numMag *= dist;
    numPhase += Math.atan2(dim, dre);
  }

  let denMag = 1.0;
  let denPhase = 0.0;

  for (const p of poles) {
    const dre = z.re - p.re;
    const dim = z.im - p.im;
    const dist = Math.sqrt(dre * dre + dim * dim);
    denMag *= Math.max(1e-9, dist);
    denPhase += Math.atan2(dim, dre);
  }

  const totalGain = Math.abs(gain);
  const mag = (totalGain * numMag) / denMag;
  let phase = numPhase - denPhase;
  if (gain < 0) phase += Math.PI;

  return {
    magnitude: Math.min(100, mag),
    phase: ((phase + Math.PI) % (2 * Math.PI)) - Math.PI,
  };
}

export function determineZROC(
  poles: ComplexNumber[],
  sidedness: 'causal' | 'anti-causal' | 'bilateral'
): ROCDefinition {
  if (poles.length === 0) {
    return {
      type: 'causal',
      isStable: true,
      containsBoundary: true,
      description: 'Entire z-plane except z=0 (FIR filter). Universally BIBO stable.',
    };
  }

  const radii = poles.map((p) => Math.sqrt(p.re * p.re + p.im * p.im));
  const maxRadius = Math.max(...radii);
  const minRadius = Math.min(...radii);

  if (sidedness === 'causal') {
    const isStable = maxRadius < 1.0;
    return {
      type: 'causal',
      outerRadius: maxRadius,
      isStable,
      containsBoundary: maxRadius < 1.0,
      description: `|z| > ${maxRadius.toFixed(2)}. ${
        isStable
          ? 'BIBO Stable: All poles strictly inside unit circle |z|=1, which lies within the ROC.'
          : 'Unstable: At least one pole is on or outside unit circle |z| ≥ 1.'
      }`,
    };
  }

  if (sidedness === 'anti-causal') {
    const isStable = minRadius > 1.0;
    return {
      type: 'anti-causal',
      innerRadius: minRadius,
      isStable,
      containsBoundary: minRadius > 1.0,
      description: `|z| < ${minRadius.toFixed(2)}. ${
        isStable ? 'Stable: Unit circle enclosed.' : 'Unstable.'
      }`,
    };
  }

  const containsBoundary = minRadius < 1.0 && maxRadius > 1.0;
  return {
    type: 'bilateral',
    innerRadius: minRadius,
    outerRadius: maxRadius,
    isStable: containsBoundary,
    containsBoundary,
    description: `${minRadius.toFixed(2)} < |z| < ${maxRadius.toFixed(2)}. ${
      containsBoundary ? 'Bilateral ring enclosing unit circle.' : 'Unstable ring.'
    }`,
  };
}
