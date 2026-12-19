/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Standard Gaussian random sample using Box-Muller transform
 */
export function randn(): number {
  let u = 0;
  let v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return Math.sqrt(-2.0 * Math.log(u)) * Math.cos(2.0 * Math.PI * v);
}

/**
 * Generate AWGN sequence with variance sigma^2 and mean mu
 */
export function generateAWGN(count: number, sigma: number, mu: number = 0): number[] {
  const result: number[] = new Array(count);
  for (let i = 0; i < count; i++) {
    result[i] = mu + sigma * randn();
  }
  return result;
}

/**
 * Calculate empirical sample autocorrelation for discrete lags
 */
export function computeSampleAutocorrelation(samples: number[], maxLag: number): { lag: number; r: number }[] {
  const n = samples.length;
  // compute mean
  let mean = 0;
  for (let i = 0; i < n; i++) mean += samples[i]!;
  mean /= n;

  // zero-mean samples
  const zeroMean = samples.map((v) => v - mean);

  // variance (lag 0 denominator)
  let var0 = 0;
  for (let i = 0; i < n; i++) var0 += zeroMean[i]! * zeroMean[i]!;
  if (var0 === 0) var0 = 1;

  const result: { lag: number; r: number }[] = [];
  for (let lag = -maxLag; lag <= maxLag; lag++) {
    const absLag = Math.abs(lag);
    let sum = 0;
    for (let i = 0; i < n - absLag; i++) {
      sum += zeroMean[i]! * zeroMean[i + absLag]!;
    }
    // unbiased or biased estimate
    result.push({ lag, r: sum / (n - absLag) });
  }

  return result;
}

/**
 * Wiener-Khinchin Analytical Evaluator:
 * Returns R(tau) and S(f)
 */
export function evaluateWienerKhinchinPair(
  model: 'exponential' | 'bandlimited' | 'modulated' | 'white',
  sigma2: number,
  paramA: number,
  fc: number
) {
  return {
    evalR: (tau: number): number => {
      const absTau = Math.abs(tau);
      switch (model) {
        case 'exponential':
          return sigma2 * Math.exp(-paramA * absTau);
        case 'bandlimited': {
          const arg = 2 * Math.PI * paramA * absTau;
          if (arg === 0) return sigma2;
          return sigma2 * (Math.sin(arg) / arg);
        }
        case 'modulated':
          return sigma2 * Math.exp(-paramA * absTau) * Math.cos(2 * Math.PI * fc * tau);
        case 'white':
          return Math.abs(tau) < 0.05 ? sigma2 * 10 : 0;
      }
    },
    evalS: (f: number): number => {
      const absF = Math.abs(f);
      const w = 2 * Math.PI * f;
      switch (model) {
        case 'exponential':
          // S(f) = 2 * sigma^2 * a / (a^2 + w^2)
          return (2 * sigma2 * paramA) / (paramA * paramA + w * w);
        case 'bandlimited':
          // S(f) = sigma^2 / (2B) for |f| <= B
          return absF <= paramA ? sigma2 / (2 * paramA) : 0;
        case 'modulated': {
          // Bandpass shifted Lorentzian around +- fc
          const wPlus = 2 * Math.PI * (f - fc);
          const wMinus = 2 * Math.PI * (f + fc);
          const part1 = (sigma2 * paramA) / (paramA * paramA + wPlus * wPlus);
          const part2 = (sigma2 * paramA) / (paramA * paramA + wMinus * wMinus);
          return part1 + part2;
        }
        case 'white':
          return sigma2;
      }
    },
  };
}

/**
 * Filter Power Transfer |H(f)|^2 and Equivalent Noise Bandwidth Bn
 */
export function getFilterPowerResponse(
  filterType: 'rc-lowpass' | 'butterworth-2' | 'ideal-lowpass' | 'bandpass',
  fc: number,
  f: number,
  qFactor: number = 5
): number {
  const absF = Math.abs(f);
  switch (filterType) {
    case 'rc-lowpass':
      // |H(f)|^2 = 1 / (1 + (f/fc)^2)
      return 1 / (1 + Math.pow(absF / fc, 2));
    case 'butterworth-2':
      // |H(f)|^2 = 1 / (1 + (f/fc)^4)
      return 1 / (1 + Math.pow(absF / fc, 4));
    case 'ideal-lowpass':
      return absF <= fc ? 1.0 : 0.0;
    case 'bandpass': {
      // Resonant 2nd order around fc
      if (f === 0) return 0;
      const ratio = absF / fc - fc / absF;
      return 1 / (1 + Math.pow(qFactor * ratio, 2));
    }
  }
}

/**
 * Theoretical Equivalent Noise Bandwidth Bn
 */
export function getEquivalentNoiseBandwidth(
  filterType: 'rc-lowpass' | 'butterworth-2' | 'ideal-lowpass' | 'bandpass',
  fc: number,
  qFactor: number = 5
): { bn: number; formula: string } {
  switch (filterType) {
    case 'rc-lowpass':
      // Bn = (pi / 2) * fc approx 1.571 * fc
      return {
        bn: (Math.PI / 2) * fc,
        formula: 'B_n = \\frac{\\pi}{2} f_c \\approx 1.571 f_c',
      };
    case 'butterworth-2':
      // Bn = (pi / (2 * sqrt(2))) * fc approx 1.111 * fc
      return {
        bn: (Math.PI / (2 * Math.SQRT2)) * fc,
        formula: 'B_n = \\frac{\\pi}{2\\sqrt{2}} f_c \\approx 1.111 f_c',
      };
    case 'ideal-lowpass':
      return {
        bn: fc,
        formula: 'B_n = f_c',
      };
    case 'bandpass':
      // For resonant bandpass: Bn approx (pi / 2) * (fc / Q)
      return {
        bn: (Math.PI / 2) * (fc / qFactor),
        formula: 'B_n \\approx \\frac{\\pi}{2} \\frac{f_c}{Q}',
      };
  }
}
