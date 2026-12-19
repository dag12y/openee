/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  FourierAnalysisResult,
  SamplePoint,
  SignalParameters,
  SpectrumBin,
  BenchmarkResult,
} from './types';

/**
 * Generates discrete time-domain samples of x(t) = A * sin(2 * pi * f * t)
 */
export function generateSignalSamples(params: SignalParameters): SamplePoint[] {
  const { amplitude, frequency, samplingRate, sampleCount } = params;
  const samples: SamplePoint[] = [];

  for (let n = 0; n < sampleCount; n++) {
    const t = n / samplingRate;
    const value = amplitude * Math.sin(2 * Math.PI * frequency * t);
    samples.push({
      index: n,
      time: t,
      value,
    });
  }

  return samples;
}

/**
 * Radix-2 Cooley-Tukey Fast Fourier Transform (in-place)
 * Computes the Discrete Fourier Transform (DFT) in O(N log N) time
 * Requires array length to be a power of 2.
 */
export function cooleyTukeyFFT(re: number[], im: number[]): void {
  const n = re.length;
  if (n <= 1) return;

  // Bit-reversal permutation
  let j = 0;
  for (let i = 0; i < n - 1; i++) {
    if (i < j) {
      const tempRe = re[i]!;
      re[i] = re[j]!;
      re[j] = tempRe;

      const tempIm = im[i]!;
      im[i] = im[j]!;
      im[j] = tempIm;
    }
    let k = n >> 1;
    while (k <= j) {
      j -= k;
      k >>= 1;
    }
    j += k;
  }

  // Butterfly computations
  for (let len = 2; len <= n; len <<= 1) {
    const halfLen = len >> 1;
    const angle = (-2 * Math.PI) / len;
    const wStepRe = Math.cos(angle);
    const wStepIm = Math.sin(angle);

    for (let i = 0; i < n; i += len) {
      let wRe = 1;
      let wIm = 0;

      for (let k = 0; k < halfLen; k++) {
        const uRe = re[i + k]!;
        const uIm = im[i + k]!;
        const vRe = re[i + k + halfLen]! * wRe - im[i + k + halfLen]! * wIm;
        const vIm = re[i + k + halfLen]! * wIm + im[i + k + halfLen]! * wRe;

        re[i + k] = uRe + vRe;
        im[i + k] = uIm + vIm;
        re[i + k + halfLen] = uRe - vRe;
        im[i + k + halfLen] = uIm - vIm;

        const nextWRe = wRe * wStepRe - wIm * wStepIm;
        const nextWIm = wRe * wStepIm + wIm * wStepRe;
        wRe = nextWRe;
        wIm = nextWIm;
      }
    }
  }
}

/**
 * Direct Discrete Fourier Transform (DFT)
 * Computes X[k] = sum_{n=0}^{N-1} x[n] * exp(-j * 2 * pi * k * n / N)
 * Used for arbitrary sample sizes N that are not a power of 2.
 */
export function directDFT(re: number[], im: number[]): { reOut: number[]; imOut: number[] } {
  const n = re.length;
  const reOut = new Array<number>(n).fill(0);
  const imOut = new Array<number>(n).fill(0);

  for (let k = 0; k < n; k++) {
    let sumRe = 0;
    let sumIm = 0;
    const angleFactor = (-2 * Math.PI * k) / n;

    for (let i = 0; i < n; i++) {
      const angle = angleFactor * i;
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);

      sumRe += re[i]! * cosA - im[i]! * sinA;
      sumIm += re[i]! * sinA + im[i]! * cosA;
    }

    reOut[k] = sumRe;
    imOut[k] = sumIm;
  }

  return { reOut, imOut };
}

/**
 * Checks whether N is a power of 2
 */
export function isPowerOfTwo(n: number): boolean {
  return n > 0 && (n & (n - 1)) === 0;
}

/**
 * Computes the Discrete Fourier Transform and builds the single-sided spectrum
 */
export function computeFourierAnalysis(params: SignalParameters): FourierAnalysisResult {
  const { amplitude, frequency, samplingRate, sampleCount } = params;
  const samples = generateSignalSamples(params);

  const n = sampleCount;
  const df = samplingRate / n; // frequency resolution (bin spacing)
  const observationDuration = n / samplingRate; // total observation interval (s)
  const nyquistFreq = samplingRate / 2;
  const isNyquistSatisfied = samplingRate > 2 * frequency;

  // Calculate aliased frequency if Nyquist is violated
  let aliasedFrequency: number | undefined;
  if (!isNyquistSatisfied) {
    const kFold = Math.round(frequency / samplingRate);
    aliasedFrequency = Math.abs(frequency - kFold * samplingRate);
    if (aliasedFrequency > nyquistFreq) {
      aliasedFrequency = samplingRate - aliasedFrequency;
    }
  }

  // Prepare input real & imaginary arrays
  const re = samples.map((s) => s.value);
  const im = new Array<number>(n).fill(0);

  let dftRe: number[];
  let dftIm: number[];
  let algorithmUsed: 'Cooley-Tukey FFT' | 'Direct DFT';

  if (isPowerOfTwo(n)) {
    algorithmUsed = 'Cooley-Tukey FFT';
    const reCopy = [...re];
    const imCopy = [...im];
    cooleyTukeyFFT(reCopy, imCopy);
    dftRe = reCopy;
    dftIm = imCopy;
  } else {
    algorithmUsed = 'Direct DFT';
    const result = directDFT(re, im);
    dftRe = result.reOut;
    dftIm = result.imOut;
  }

  // Construct Single-Sided & Two-Sided Normalized Complex Spectrum
  // Single-sided spectrum contains bins from k = 0 to floor(N / 2)
  const numSingleSidedBins = Math.floor(n / 2) + 1;
  const rawBins: {
    binIndex: number;
    frequency: number;
    magnitude: number;
    phase: number;
    real: number;
    imag: number;
    realNorm: number;
    imagNorm: number;
    twoSidedReal: number;
    twoSidedImag: number;
    twoSidedMag: number;
    esd: number;
    twoSidedEsd: number;
  }[] = [];

  let peakMagnitude = -1;
  let peakBinIndex = 0;
  let dominantFrequency = 0;
  let overallMaxMag = 0;

  for (let k = 0; k < numSingleSidedBins; k++) {
    const realK = dftRe[k]!;
    const imagK = dftIm[k]!;
    const rawMagnitude = Math.hypot(realK, imagK);
    const phase = Math.atan2(imagK, realK);

    // Normalization rule for single-sided spectrum of real signals:
    // DC (k = 0): X[0] / N
    // Nyquist (k = N/2 if N is even): X[N/2] / N
    // All other AC bins (0 < k < N/2): 2 * X[k] / N
    const isDcOrNyquist = k === 0 || (n % 2 === 0 && k === n / 2);
    const singleScale = isDcOrNyquist ? 1 / n : 2 / n;
    const twoSidedScale = 1 / n;

    const normMag = rawMagnitude * singleScale;
    const realNorm = realK * singleScale;
    const imagNorm = imagK * singleScale;

    const twoSidedMag = rawMagnitude * twoSidedScale;
    const twoSidedReal = realK * twoSidedScale;
    const twoSidedImag = imagK * twoSidedScale;

    const esd = normMag * normMag;
    const twoSidedEsd = twoSidedMag * twoSidedMag;

    if (normMag > overallMaxMag) {
      overallMaxMag = normMag;
    }

    const freqK = k * df;
    rawBins.push({
      binIndex: k,
      frequency: freqK,
      magnitude: normMag,
      phase,
      real: realK,
      imag: imagK,
      realNorm,
      imagNorm,
      twoSidedReal,
      twoSidedImag,
      twoSidedMag,
      esd,
      twoSidedEsd,
    });

    // Detect dominant AC peak (k >= 1 preferred for oscillatory sinusoidal signals)
    if (k >= 1 && normMag > peakMagnitude) {
      peakMagnitude = normMag;
      peakBinIndex = k;
      dominantFrequency = freqK;
    }
  }

  // If no AC peak was detected, pick k = 0
  if (peakMagnitude < 0) {
    peakMagnitude = rawBins[0]?.magnitude ?? 0;
    peakBinIndex = 0;
    dominantFrequency = 0;
  }

  // Noise-floor threshold for clean phase visualization:
  // Suppresses random atan2(-0, +0) floating-point noise where |X(f)| ≈ 0
  const phaseThreshold = Math.max(1e-7, overallMaxMag * 0.005);

  let prevWrapped: number | null = null;
  let prevUnwrapped = 0;

  const spectrum: SpectrumBin[] = rawBins.map((b) => {
    const isSignificant = b.magnitude >= phaseThreshold;
    const gatedPhase = isSignificant ? b.phase : null;
    let unwrappedPhase: number | null = null;

    if (isSignificant) {
      if (prevWrapped === null) {
        unwrappedPhase = b.phase;
      } else {
        let delta = b.phase - prevWrapped;
        while (delta > Math.PI) delta -= 2 * Math.PI;
        while (delta < -Math.PI) delta += 2 * Math.PI;
        unwrappedPhase = prevUnwrapped + delta;
      }
      prevWrapped = b.phase;
      prevUnwrapped = unwrappedPhase;
    }

    return {
      ...b,
      isSignificant,
      gatedPhase,
      unwrappedPhase,
    };
  });

  const totalSignalEnergy = samples.reduce((acc, s) => acc + s.value * s.value, 0);

  // Check if signal frequency lands exactly on a discrete DFT bin
  const closestBinFloat = frequency / df;
  const isFrequencyOnGrid = Math.abs(closestBinFloat - Math.round(closestBinFloat)) < 1e-4;

  return {
    samples,
    spectrum,
    frequencyResolution: df,
    observationDuration,
    dominantFrequency,
    peakMagnitude,
    peakBinIndex,
    isNyquistSatisfied,
    nyquistFrequency: nyquistFreq,
    isFrequencyOnGrid,
    aliasedFrequency,
    algorithmUsed,
    totalSignalEnergy,
    phaseThreshold,
  };
}

/* ========================================================================= */
/* SECTION 2.A BENCHMARK: Direct DFT vs Cooley-Tukey FFT Speed Comparison     */
/* ========================================================================= */

export function runDftFftBenchmark(sizes: number[] = [64, 128, 256, 512, 1024, 2048]): BenchmarkResult[] {
  const results: BenchmarkResult[] = [];

  for (const n of sizes) {
    // Generate identical random input array
    const testRe = new Array<number>(n);
    const testIm = new Array<number>(n).fill(0);
    for (let i = 0; i < n; i++) {
      testRe[i] = Math.sin((2 * Math.PI * 7 * i) / n) + 0.5 * Math.cos((2 * Math.PI * 19 * i) / n);
    }

    // Number of iterations adapted to sample count
    const dftIters = n > 1024 ? 1 : n >= 512 ? 4 : 20;
    const fftIters = Math.max(10, Math.floor(10000 / n));

    // Measure Direct DFT
    const t0 = performance.now();
    let dftRes = { reOut: [] as number[], imOut: [] as number[] };
    for (let it = 0; it < dftIters; it++) {
      dftRes = directDFT(testRe, testIm);
    }
    const t1 = performance.now();
    const dftTimeMs = Math.max(0.001, (t1 - t0) / dftIters);

    // Measure Cooley-Tukey FFT
    const t2 = performance.now();
    const fftRe = [...testRe];
    const fftIm = [...testIm];
    for (let it = 0; it < fftIters; it++) {
      fftRe.splice(0, n, ...testRe);
      fftIm.splice(0, n, ...testIm);
      cooleyTukeyFFT(fftRe, fftIm);
    }
    const t3 = performance.now();
    const fftTimeMs = Math.max(0.0001, (t3 - t2) / fftIters);

    // Verify mathematical identity: max discrepancy between DFT and FFT
    let maxDiff = 0;
    for (let k = 0; k < n; k++) {
      const diffRe = Math.abs(dftRes.reOut[k]! - fftRe[k]!);
      const diffIm = Math.abs(dftRes.imOut[k]! - fftIm[k]!);
      if (diffRe > maxDiff) maxDiff = diffRe;
      if (diffIm > maxDiff) maxDiff = diffIm;
    }

    results.push({
      n,
      dftTimeMs,
      fftTimeMs,
      speedup: Math.max(1, dftTimeMs / fftTimeMs),
      maxDiscrepancy: maxDiff,
    });
  }

  return results;
}
