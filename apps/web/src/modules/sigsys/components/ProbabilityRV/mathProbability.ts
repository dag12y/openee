/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  BayesParams,
  BayesResults,
  DiscreteDistType,
  DiscreteDistParams,
  DiscretePmfPoint,
  DiscreteStats,
  ContinuousDistType,
  ContinuousDistParams,
  ContinuousCurvePoint,
  ContinuousStats,
  TransformParams,
  HistogramBin,
  CLTParams,
  CLTStats,
  BivariateGaussianParams,
  BivariateStats,
} from './types';

// ================= Reproducible Pseudo-Random Number Generator (Mulberry32) =================
export function createPRNG(seed: number): () => number {
  let s = Math.floor(Math.abs(seed)) || 1337;
  return function () {
    s |= 0;
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ================= Standard Special Functions =================

/**
 * High-accuracy Error Function erf(x) via Abramowitz and Stegun 7.1.26
 * Maximum error: 1.5e-7
 */
export function erf(x: number): number {
  const sign = x >= 0 ? 1 : -1;
  const absX = Math.abs(x);

  const a1 = 0.254829592;
  const a2 = -0.284496736;
  const a3 = 1.421413741;
  const a4 = -1.453152027;
  const a5 = 1.061405429;
  const p = 0.3275911;

  const t = 1.0 / (1.0 + p * absX);
  const y =
    1.0 -
    ((((a5 * t + a4) * t + a3) * t + a2) * t + a1) * t * Math.exp(-absX * absX);

  return sign * y;
}

/**
 * Standard Normal CDF Φ(z)
 */
export function standardNormalCdf(z: number): number {
  return 0.5 * (1.0 + erf(z / Math.SQRT2));
}

/**
 * Standard Normal PDF φ(z)
 */
export function standardNormalPdf(z: number): number {
  return (1.0 / Math.sqrt(2 * Math.PI)) * Math.exp(-0.5 * z * z);
}

/**
 * Log Factorial ln(k!) via Ramanujan's approximation for k > 10, table for small k
 */
const LOG_FACTORIAL_CACHE: number[] = [0, 0];
export function logFactorial(k: number): number {
  if (k <= 1) return 0;
  if (LOG_FACTORIAL_CACHE[k] !== undefined) {
    return LOG_FACTORIAL_CACHE[k];
  }
  let acc = LOG_FACTORIAL_CACHE[LOG_FACTORIAL_CACHE.length - 1] || 0;
  for (let i = LOG_FACTORIAL_CACHE.length; i <= k; i++) {
    acc += Math.log(i);
    LOG_FACTORIAL_CACHE[i] = acc;
  }
  return LOG_FACTORIAL_CACHE[k]!;
}

/**
 * Binomial coefficient n choose k using log-factorials
 */
export function nChooseK(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  if (k === 0 || k === n) return 1;
  const logVal = logFactorial(n) - logFactorial(k) - logFactorial(n - k);
  return Math.round(Math.exp(logVal));
}

// ================= Tab A: Bayes & Fundamental Probabilities =================

export function computeBayes(params: BayesParams): BayesResults {
  const pA = Math.max(0, Math.min(1, params.pA));
  const pNotA = 1 - pA;
  const pBgivenA = Math.max(0, Math.min(1, params.pBgivenA));
  const pBgivenNotA = Math.max(0, Math.min(1, params.pBgivenNotA));

  // Law of Total Probability: P(B) = P(B|A)P(A) + P(B|A^c)P(A^c)
  const jointAB = pBgivenA * pA;
  const jointNotAB = pBgivenNotA * pNotA;
  const pB = jointAB + jointNotAB;

  // Posterior probabilities: P(A|B) = P(B|A)P(A) / P(B)
  const pAgivenB = pB > 1e-12 ? jointAB / pB : 0;
  const pNotAgivenB = pB > 1e-12 ? jointNotAB / pB : 0;

  // P(A|B^c) = P(B^c|A)P(A) / P(B^c) = (1 - P(B|A))P(A) / (1 - P(B))
  const pNotB = 1 - pB;
  const pAgivenNotB = pNotB > 1e-12 ? ((1 - pBgivenA) * pA) / pNotB : 0;

  // Independence check: A and B are independent iff P(A|B) == P(A) or P(B|A) == P(B)
  const independenceDiff = Math.abs(pAgivenB - pA);
  const isIndependent = independenceDiff < 1e-4;

  return {
    pNotA,
    pB,
    pAgivenB,
    pNotAgivenB,
    pAgivenNotB,
    jointAB,
    jointNotAB,
    isIndependent,
    independenceDiff,
  };
}

// ================= Tab B: Discrete Distributions =================

export function computeDiscreteDistribution(
  type: DiscreteDistType,
  params: DiscreteDistParams
): { points: DiscretePmfPoint[]; stats: DiscreteStats } {
  const points: DiscretePmfPoint[] = [];
  let mean = 0;
  let variance = 0;
  let mode = '0';

  if (type === 'bernoulli') {
    const p = Math.max(0, Math.min(1, params.bernoulliP));
    points.push({ k: 0, pmf: 1 - p, cdf: 1 - p });
    points.push({ k: 1, pmf: p, cdf: 1.0 });

    mean = p;
    variance = p * (1 - p);
    mode = p > 0.5 ? '1' : p < 0.5 ? '0' : '0, 1';
  } else if (type === 'binomial') {
    const n = Math.max(1, Math.min(50, Math.round(params.binomialN)));
    const p = Math.max(0, Math.min(1, params.binomialP));

    let runningCdf = 0;
    for (let k = 0; k <= n; k++) {
      // PMF: nCk * p^k * (1-p)^(n-k)
      let pmf = 0;
      if (p === 0) pmf = k === 0 ? 1 : 0;
      else if (p === 1) pmf = k === n ? 1 : 0;
      else {
        const logPmf =
          logFactorial(n) -
          logFactorial(k) -
          logFactorial(n - k) +
          k * Math.log(p) +
          (n - k) * Math.log(1 - p);
        pmf = Math.exp(logPmf);
      }
      runningCdf = Math.min(1.0, runningCdf + pmf);
      points.push({ k, pmf, cdf: runningCdf });
    }

    mean = n * p;
    variance = n * p * (1 - p);
    mode = Math.floor((n + 1) * p).toString();
  } else if (type === 'poisson') {
    const lambda = Math.max(0.1, Math.min(30, params.poissonLambda));
    // Display up to k = ceil(max(lambda * 2.5, 12))
    const maxK = Math.max(12, Math.ceil(lambda + 4 * Math.sqrt(lambda)));

    let runningCdf = 0;
    for (let k = 0; k <= maxK; k++) {
      // PMF: exp(-lambda) * lambda^k / k!
      const logPmf = -lambda + k * Math.log(lambda) - logFactorial(k);
      const pmf = Math.exp(logPmf);
      runningCdf = Math.min(1.0, runningCdf + pmf);
      points.push({ k, pmf, cdf: runningCdf });
    }

    mean = lambda;
    variance = lambda;
    mode = `${Math.floor(lambda)}`;
  } else if (type === 'geometric') {
    const p = Math.max(0.01, Math.min(0.99, params.geometricP));
    // Number of trials until first success: k = 1, 2, ...
    const maxK = Math.min(35, Math.ceil(5 / p));

    let runningCdf = 0;
    for (let k = 1; k <= maxK; k++) {
      const pmf = Math.pow(1 - p, k - 1) * p;
      runningCdf = Math.min(1.0, runningCdf + pmf);
      points.push({ k, pmf, cdf: runningCdf });
    }

    mean = 1 / p;
    variance = (1 - p) / (p * p);
    mode = '1';
  } else if (type === 'discrete_uniform') {
    const a = Math.round(params.uniformA);
    const b = Math.max(a, Math.round(params.uniformB));
    const count = b - a + 1;
    const probEach = 1 / count;

    let runningCdf = 0;
    for (let k = a; k <= b; k++) {
      runningCdf = Math.min(1.0, runningCdf + probEach);
      points.push({ k, pmf: probEach, cdf: runningCdf });
    }

    mean = (a + b) / 2;
    variance = (Math.pow(count, 2) - 1) / 12;
    mode = `All k in [${a}, ${b}]`;
  }

  // Calculate Query Range: P(k1 <= X <= k2)
  const minK = Math.min(params.queryK1, params.queryK2);
  const maxK = Math.max(params.queryK1, params.queryK2);
  const queryProbRange = points
    .filter((pt) => pt.k >= minK && pt.k <= maxK)
    .reduce((sum, pt) => sum + pt.pmf, 0);

  const exactPt = points.find((pt) => pt.k === params.queryK1);
  const queryProbExact = exactPt ? exactPt.pmf : 0;

  return {
    points,
    stats: {
      mean,
      variance,
      stdDev: Math.sqrt(Math.max(0, variance)),
      mode,
      queryProbRange: Math.min(1.0, queryProbRange),
      queryProbExact,
    },
  };
}

// ================= Tab C: Continuous Distributions =================

export function computeContinuousDistribution(
  type: ContinuousDistType,
  params: ContinuousDistParams
): { curve: ContinuousCurvePoint[]; stats: ContinuousStats; xRange: [number, number] } {
  let mean = 0;
  let variance = 0;
  let median = 0;
  let xMin = 0;
  let xMax = 10;

  const pdfFn = (x: number): number => {
    switch (type) {
      case 'uniform': {
        const a = Math.min(params.uniformA, params.uniformB);
        const b = Math.max(params.uniformA, params.uniformB + 0.001);
        return x >= a && x <= b ? 1 / (b - a) : 0;
      }
      case 'gaussian': {
        const mu = params.gaussianMean;
        const sigma = Math.max(0.1, params.gaussianStd);
        const z = (x - mu) / sigma;
        return standardNormalPdf(z) / sigma;
      }
      case 'exponential': {
        const lambda = Math.max(0.01, params.exponentialLambda);
        return x >= 0 ? lambda * Math.exp(-lambda * x) : 0;
      }
      case 'rayleigh': {
        const sigma = Math.max(0.1, params.rayleighSigma);
        if (x < 0) return 0;
        return (x / (sigma * sigma)) * Math.exp(-(x * x) / (2 * sigma * sigma));
      }
    }
  };

  const cdfFn = (x: number): number => {
    switch (type) {
      case 'uniform': {
        const a = Math.min(params.uniformA, params.uniformB);
        const b = Math.max(params.uniformA, params.uniformB + 0.001);
        if (x < a) return 0;
        if (x > b) return 1;
        return (x - a) / (b - a);
      }
      case 'gaussian': {
        const mu = params.gaussianMean;
        const sigma = Math.max(0.1, params.gaussianStd);
        return standardNormalCdf((x - mu) / sigma);
      }
      case 'exponential': {
        const lambda = Math.max(0.01, params.exponentialLambda);
        return x >= 0 ? 1 - Math.exp(-lambda * x) : 0;
      }
      case 'rayleigh': {
        const sigma = Math.max(0.1, params.rayleighSigma);
        if (x < 0) return 0;
        return 1 - Math.exp(-(x * x) / (2 * sigma * sigma));
      }
    }
  };

  // Set ranges and analytic stats
  switch (type) {
    case 'uniform': {
      const a = Math.min(params.uniformA, params.uniformB);
      const b = Math.max(params.uniformA, params.uniformB + 0.001);
      mean = (a + b) / 2;
      variance = Math.pow(b - a, 2) / 12;
      median = mean;
      const margin = (b - a) * 0.25 || 1;
      xMin = a - margin;
      xMax = b + margin;
      break;
    }
    case 'gaussian': {
      const mu = params.gaussianMean;
      const sigma = Math.max(0.1, params.gaussianStd);
      mean = mu;
      variance = sigma * sigma;
      median = mu;
      xMin = mu - 3.8 * sigma;
      xMax = mu + 3.8 * sigma;
      break;
    }
    case 'exponential': {
      const lambda = Math.max(0.01, params.exponentialLambda);
      mean = 1 / lambda;
      variance = 1 / (lambda * lambda);
      median = Math.log(2) / lambda;
      xMin = 0;
      xMax = 4.5 * mean;
      break;
    }
    case 'rayleigh': {
      const sigma = Math.max(0.1, params.rayleighSigma);
      mean = sigma * Math.sqrt(Math.PI / 2);
      variance = (4 - Math.PI) * (sigma * sigma) / 2;
      median = sigma * Math.sqrt(2 * Math.log(2));
      xMin = 0;
      xMax = 4.0 * sigma;
      break;
    }
  }

  // Generate smooth discrete evaluation curve
  const steps = 300;
  const curve: ContinuousCurvePoint[] = [];
  const stepSize = (xMax - xMin) / steps;

  for (let i = 0; i <= steps; i++) {
    const x = xMin + i * stepSize;
    curve.push({
      x,
      pdf: pdfFn(x),
      cdf: cdfFn(x),
    });
  }

  // Query calculation: P(x1 <= X <= x2) = CDF(x2) - CDF(x1)
  const qMin = Math.min(params.queryX1, params.queryX2);
  const qMax = Math.max(params.queryX1, params.queryX2);
  const queryProbRange = Math.max(0, Math.min(1, cdfFn(qMax) - cdfFn(qMin)));
  const densityAtX1 = pdfFn(params.queryX1);

  return {
    curve,
    stats: {
      mean,
      variance,
      stdDev: Math.sqrt(variance),
      median,
      queryProbRange,
      densityAtX1,
    },
    xRange: [xMin, xMax],
  };
}

// ================= Tab D: Transformations and Simulation =================

export function simulateTransformations(params: TransformParams): {
  bins: HistogramBin[];
  sampleMean: number;
  sampleVariance: number;
  theoreticalMean?: number;
  theoreticalVariance?: number;
} {
  const prng = createPRNG(params.seed);
  const N = Math.min(25000, Math.max(100, params.sampleSize));
  const rawY: number[] = new Array(N);

  // 1. Generate base random variable samples
  for (let i = 0; i < N; i++) {
    let X = 0;
    if (params.baseDist === 'uniform_symmetric') {
      // Uniform on [-2, 2]
      X = (prng() * 2 - 1) * 2;
    } else if (params.baseDist === 'standard_normal') {
      // Box-Muller transform
      const u1 = Math.max(1e-10, prng());
      const u2 = prng();
      X = Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
    } else if (params.baseDist === 'exponential') {
      // Inversion method with lambda = 1
      const u = Math.max(1e-10, prng());
      X = -Math.log(u);
    }

    // 2. Apply transformation g(X)
    let Y = 0;
    switch (params.transform) {
      case 'linear':
        Y = params.linearA * X + params.linearB;
        break;
      case 'square':
        Y = X * X;
        break;
      case 'abs':
        Y = Math.abs(X);
        break;
      case 'exp':
        Y = Math.exp(Math.min(5, Math.max(-5, X)));
        break;
      case 'relu':
        Y = Math.max(0, X);
        break;
    }
    rawY[i] = Y;
  }

  // 3. Compute empirical sample statistics
  let sum = 0;
  let sumSq = 0;
  let minY = Infinity;
  let maxY = -Infinity;

  for (let i = 0; i < N; i++) {
    const val = rawY[i]!;
    sum += val;
    sumSq += val * val;
    if (val < minY) minY = val;
    if (val > maxY) maxY = val;
  }

  const sampleMean = sum / N;
  const sampleVariance = Math.max(0, sumSq / N - sampleMean * sampleMean);

  // Pad slightly to avoid border issues
  if (minY === maxY) {
    minY -= 1;
    maxY += 1;
  }
  const range = maxY - minY;
  const binCount = Math.min(60, Math.max(10, params.numBins));
  const binWidth = range / binCount;

  // Initialize bins
  const bins: HistogramBin[] = [];
  for (let b = 0; b < binCount; b++) {
    const binStart = minY + b * binWidth;
    const binEnd = binStart + binWidth;
    bins.push({
      binStart,
      binEnd,
      binCenter: (binStart + binEnd) / 2,
      count: 0,
      empiricalDensity: 0,
    });
  }

  // Populate counts
  for (let i = 0; i < N; i++) {
    const val = rawY[i]!;
    let binIdx = Math.floor((val - minY) / binWidth);
    if (binIdx >= binCount) binIdx = binCount - 1;
    if (binIdx < 0) binIdx = 0;
    bins[binIdx]!.count++;
  }

  // Normalize counts to probability density: density = count / (N * binWidth)
  for (let b = 0; b < binCount; b++) {
    bins[b]!.empiricalDensity = bins[b]!.count / (N * binWidth);

    // Compute Theoretical PDF overlay where analytical formula is well-known
    // e.g. If X ~ N(0, 1) and Y = X^2 => Chi-Square with 1 DOF: f_Y(y) = 1/(sqrt(2*pi*y)) * exp(-y/2)
    const yCenter = bins[b]!.binCenter;
    if (params.baseDist === 'standard_normal' && params.transform === 'square') {
      if (yCenter > 0.02) {
        bins[b]!.theoreticalDensity =
          (1 / Math.sqrt(2 * Math.PI * yCenter)) * Math.exp(-yCenter / 2);
      }
    } else if (
      params.baseDist === 'standard_normal' &&
      params.transform === 'linear'
    ) {
      // Y = aX + b ~ N(b, a^2)
      const a = params.linearA;
      const b0 = params.linearB;
      if (Math.abs(a) > 1e-4) {
        const std = Math.abs(a);
        bins[b]!.theoreticalDensity = standardNormalPdf((yCenter - b0) / std) / std;
      }
    } else if (
      params.baseDist === 'standard_normal' &&
      params.transform === 'abs'
    ) {
      // Folded normal: 2 * phi(y) for y >= 0
      if (yCenter >= 0) {
        bins[b]!.theoreticalDensity = 2 * standardNormalPdf(yCenter);
      }
    }
  }

  // Analytical theoretical expectations for well-known transforms
  let theoreticalMean: number | undefined;
  let theoreticalVariance: number | undefined;

  if (params.baseDist === 'standard_normal') {
    if (params.transform === 'linear') {
      theoreticalMean = params.linearB;
      theoreticalVariance = params.linearA * params.linearA;
    } else if (params.transform === 'square') {
      // E[X^2] = 1, Var(X^2) = 2
      theoreticalMean = 1.0;
      theoreticalVariance = 2.0;
    } else if (params.transform === 'abs') {
      // E[|X|] = sqrt(2/pi) ≈ 0.79788, Var(|X|) = 1 - 2/pi ≈ 0.36338
      theoreticalMean = Math.sqrt(2 / Math.PI);
      theoreticalVariance = 1 - 2 / Math.PI;
    }
  }

  return {
    bins,
    sampleMean,
    sampleVariance,
    ...(theoreticalMean !== undefined ? { theoreticalMean } : {}),
    ...(theoreticalVariance !== undefined ? { theoreticalVariance } : {}),
  };
}

// ================= Tab E: Central Limit Theorem =================

export function simulateCentralLimitTheorem(params: CLTParams): {
  bins: HistogramBin[];
  stats: CLTStats;
  sampleMeans: number[];
} {
  const prng = createPRNG(params.seed);
  const n = Math.max(1, Math.min(200, Math.round(params.sampleSizeN)));
  const M = Math.max(100, Math.min(10000, Math.round(params.numExperimentsM)));

  // Base distribution moments
  let baseMean = 0;
  let baseVariance = 0;

  // Single sample generator from chosen base distribution
  const sampleBase = (): number => {
    switch (params.baseDist) {
      case 'uniform': {
        const a = Math.min(params.uniformA, params.uniformB);
        const b = Math.max(params.uniformA, params.uniformB + 0.001);
        return a + prng() * (b - a);
      }
      case 'exponential': {
        const lambda = Math.max(0.1, params.expLambda);
        const u = Math.max(1e-10, prng());
        return -Math.log(u) / lambda;
      }
      case 'bernoulli': {
        const p = Math.max(0.01, Math.min(0.99, params.bernP));
        return prng() < p ? 1 : 0;
      }
      case 'poisson': {
        const lambda = Math.max(0.5, params.poissonLambda);
        // Knuth's algorithm
        const L = Math.exp(-lambda);
        let k = 0;
        let p = 1;
        do {
          k++;
          p *= prng();
        } while (p > L);
        return k - 1;
      }
      case 'bimodal': {
        // Equal mixture of N(-2, 0.4^2) and N(+2, 0.4^2)
        const u1 = Math.max(1e-10, prng());
        const u2 = prng();
        const z = Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
        const center = prng() < 0.5 ? -2 : 2;
        return center + 0.4 * z;
      }
    }
  };

  // Determine true base moments
  switch (params.baseDist) {
    case 'uniform': {
      const a = Math.min(params.uniformA, params.uniformB);
      const b = Math.max(params.uniformA, params.uniformB + 0.001);
      baseMean = (a + b) / 2;
      baseVariance = Math.pow(b - a, 2) / 12;
      break;
    }
    case 'exponential': {
      const lambda = Math.max(0.1, params.expLambda);
      baseMean = 1 / lambda;
      baseVariance = 1 / (lambda * lambda);
      break;
    }
    case 'bernoulli': {
      const p = Math.max(0.01, Math.min(0.99, params.bernP));
      baseMean = p;
      baseVariance = p * (1 - p);
      break;
    }
    case 'poisson': {
      const lambda = Math.max(0.5, params.poissonLambda);
      baseMean = lambda;
      baseVariance = lambda;
      break;
    }
    case 'bimodal': {
      // Mean is 0. Var = E[X^2] - (E[X])^2 = (0.5*((-2)^2 + 0.4^2) + 0.5*(2^2 + 0.4^2)) = 4 + 0.16 = 4.16
      baseMean = 0;
      baseVariance = 4.16;
      break;
    }
  }

  // Theoretical CLT predictions
  const theoreticalCLTMean = baseMean;
  const theoreticalCLTStdError = Math.sqrt(baseVariance / n);

  // Generate M experiments, each taking average of n draws
  const sampleMeans: number[] = new Array(M);
  let sumMeans = 0;
  let sumMeansSq = 0;
  let minMean = Infinity;
  let maxMean = -Infinity;

  for (let m = 0; m < M; m++) {
    let experimentSum = 0;
    for (let i = 0; i < n; i++) {
      experimentSum += sampleBase();
    }
    const sampleMean = experimentSum / n;
    sampleMeans[m] = sampleMean;
    sumMeans += sampleMean;
    sumMeansSq += sampleMean * sampleMean;
    if (sampleMean < minMean) minMean = sampleMean;
    if (sampleMean > maxMean) maxMean = sampleMean;
  }

  const empiricalCLTMean = sumMeans / M;
  const empiricalCLTVariance = Math.max(0, sumMeansSq / M - empiricalCLTMean * empiricalCLTMean);
  const empiricalCLTStdError = Math.sqrt(empiricalCLTVariance);

  // Build histogram of the sample means
  const span = Math.max(0.01, maxMean - minMean);
  const binCount = 40;
  const binWidth = span / binCount;

  const bins: HistogramBin[] = [];
  for (let b = 0; b < binCount; b++) {
    const binStart = minMean + b * binWidth;
    const binEnd = binStart + binWidth;
    bins.push({
      binStart,
      binEnd,
      binCenter: (binStart + binEnd) / 2,
      count: 0,
      empiricalDensity: 0,
    });
  }

  for (let m = 0; m < M; m++) {
    const val = sampleMeans[m]!;
    let idx = Math.floor((val - minMean) / binWidth);
    if (idx >= binCount) idx = binCount - 1;
    if (idx < 0) idx = 0;
    bins[idx]!.count++;
  }

  for (let b = 0; b < binCount; b++) {
    bins[b]!.empiricalDensity = bins[b]!.count / (M * binWidth);

    // Overlay Gaussian density N(mu, sigma^2/n)
    const z = (bins[b]!.binCenter - theoreticalCLTMean) / theoreticalCLTStdError;
    bins[b]!.theoreticalDensity = standardNormalPdf(z) / theoreticalCLTStdError;
  }

  return {
    bins,
    sampleMeans,
    stats: {
      baseMean,
      baseVariance,
      baseStdDev: Math.sqrt(baseVariance),
      theoreticalCLTMean,
      theoreticalCLTStdError,
      empiricalCLTMean,
      empiricalCLTVariance,
      empiricalCLTStdError,
    },
  };
}

// ================= Tab F: Joint Distribution & Covariance =================

/**
 * Evaluates the 2D Bivariate Gaussian Probability Density Function
 */
export function bivariateGaussianPdf(
  x: number,
  y: number,
  params: BivariateGaussianParams
): number {
  const { meanX, meanY, stdX, stdY, rho } = params;
  const safeStdX = Math.max(0.1, stdX);
  const safeStdY = Math.max(0.1, stdY);
  const safeRho = Math.max(-0.999, Math.min(0.999, rho));

  const zX = (x - meanX) / safeStdX;
  const zY = (y - meanY) / safeStdY;

  const oneMinusRhoSq = 1 - safeRho * safeRho;
  const normFactor = 2 * Math.PI * safeStdX * safeStdY * Math.sqrt(oneMinusRhoSq);

  const exponent =
    -(1 / (2 * oneMinusRhoSq)) * (zX * zX - 2 * safeRho * zX * zY + zY * zY);

  return (1 / normFactor) * Math.exp(exponent);
}

/**
 * Calculates exact statistical properties for the Bivariate Gaussian
 */
export function computeBivariateStats(
  params: BivariateGaussianParams
): BivariateStats {
  const { meanX, meanY, stdX, stdY, rho, sliceX } = params;
  const safeStdX = Math.max(0.1, stdX);
  const safeStdY = Math.max(0.1, stdY);
  const safeRho = Math.max(-0.999, Math.min(0.999, rho));

  // Covariance: Cov(X, Y) = rho * sigma_X * sigma_Y
  const covariance = safeRho * safeStdX * safeStdY;

  // Conditional Distribution: Y | X = x_0 ~ Normal(mu_{Y|X}, sigma_{Y|X}^2)
  // mu_{Y|X} = mu_Y + rho * (sigma_Y / sigma_X) * (x_0 - mu_X)
  const conditionalMeanY =
    meanY + safeRho * (safeStdY / safeStdX) * (sliceX - meanX);

  // sigma_{Y|X}^2 = sigma_Y^2 * (1 - rho^2)
  const conditionalVarY = safeStdY * safeStdY * (1 - safeRho * safeRho);
  const conditionalStdY = Math.sqrt(Math.max(0, conditionalVarY));

  return {
    covariance,
    conditionalMeanY,
    conditionalVarY,
    conditionalStdY,
  };
}
