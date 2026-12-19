/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type LabTabId =
  | 'fundamentals'
  | 'discrete'
  | 'continuous'
  | 'transformations'
  | 'clt'
  | 'joint';

export interface TabConfig {
  id: LabTabId;
  label: string;
  iconName: string;
}

// ================= Tab A: Fundamentals =================
export interface BayesParams {
  pA: number;          // P(A) Prior of Hypothesis A
  pBgivenA: number;    // P(B|A) Sensitivity / Likelihood
  pBgivenNotA: number; // P(B|A^c) False positive rate
}

export interface BayesResults {
  pNotA: number;
  pB: number;
  pAgivenB: number;     // Posterior P(A|B)
  pNotAgivenB: number;  // Posterior P(A^c|B)
  pAgivenNotB: number;  // Posterior P(A|B^c)
  jointAB: number;
  jointNotAB: number;
  isIndependent: boolean;
  independenceDiff: number;
}

// ================= Tab B: Discrete Distributions =================
export type DiscreteDistType =
  | 'bernoulli'
  | 'binomial'
  | 'poisson'
  | 'geometric'
  | 'discrete_uniform';

export interface DiscreteDistParams {
  bernoulliP: number;
  binomialN: number;
  binomialP: number;
  poissonLambda: number;
  geometricP: number;
  uniformA: number;
  uniformB: number;
  queryK1: number;
  queryK2: number;
}

export interface DiscretePmfPoint {
  k: number;
  pmf: number;
  cdf: number;
}

export interface DiscreteStats {
  mean: number;
  variance: number;
  stdDev: number;
  mode: string;
  queryProbRange: number; // P(k1 <= X <= k2)
  queryProbExact: number; // P(X = k1)
}

// ================= Tab C: Continuous Distributions =================
export type ContinuousDistType =
  | 'uniform'
  | 'gaussian'
  | 'exponential'
  | 'rayleigh';

export interface ContinuousDistParams {
  uniformA: number;
  uniformB: number;
  gaussianMean: number;
  gaussianStd: number;
  exponentialLambda: number;
  rayleighSigma: number;
  queryX1: number;
  queryX2: number;
}

export interface ContinuousCurvePoint {
  x: number;
  pdf: number;
  cdf: number;
}

export interface ContinuousStats {
  mean: number;
  variance: number;
  stdDev: number;
  median: number;
  queryProbRange: number; // P(x1 <= X <= x2)
  densityAtX1: number;
}

// ================= Tab D: Transformations & Simulation =================
export type BaseDistForTransform =
  | 'uniform_symmetric'
  | 'standard_normal'
  | 'exponential';

export type TransformType =
  | 'linear'       // Y = aX + b
  | 'square'       // Y = X^2
  | 'abs'          // Y = |X|
  | 'exp'          // Y = exp(X)
  | 'relu';        // Y = max(0, X)

export interface TransformParams {
  baseDist: BaseDistForTransform;
  transform: TransformType;
  linearA: number;
  linearB: number;
  sampleSize: number;
  seed: number;
  numBins: number;
}

export interface HistogramBin {
  binStart: number;
  binEnd: number;
  binCenter: number;
  count: number;
  empiricalDensity: number;
  theoreticalDensity?: number;
}

// ================= Tab E: Central Limit Theorem =================
export type BaseDistributionCLT =
  | 'uniform'
  | 'exponential'
  | 'bernoulli'
  | 'poisson'
  | 'bimodal';

export interface CLTParams {
  baseDist: BaseDistributionCLT;
  sampleSizeN: number;     // n observations per mean
  numExperimentsM: number; // M sample means generated
  seed: number;
  // Specific base parameters
  uniformA: number;
  uniformB: number;
  expLambda: number;
  bernP: number;
  poissonLambda: number;
}

export interface CLTStats {
  baseMean: number;
  baseVariance: number;
  baseStdDev: number;
  theoreticalCLTMean: number;
  theoreticalCLTStdError: number;
  empiricalCLTMean: number;
  empiricalCLTVariance: number;
  empiricalCLTStdError: number;
}

// ================= Tab F: Joint Distribution & Covariance =================
export interface BivariateGaussianParams {
  meanX: number;
  meanY: number;
  stdX: number;
  stdY: number;
  rho: number; // Correlation coefficient in [-0.95, 0.95]
  sliceX: number; // For conditional distribution Y | X = sliceX
}

export interface BivariateStats {
  covariance: number;
  conditionalMeanY: number;
  conditionalVarY: number;
  conditionalStdY: number;
}
