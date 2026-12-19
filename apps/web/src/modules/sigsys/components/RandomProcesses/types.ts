/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type ProcessType =
  | 'sinusoid'
  | 'binary-wave'
  | 'gaussian'
  | 'white-noise'
  | 'wiener'
  | 'poisson-shot'
  | 'markov'
  | 'arma'
  | 'cyclostationary'
  | 'non-ergodic-dc';

export interface ProcessParams {
  // Common
  duration: number; // e.g. 10 seconds or 100 samples
  numSteps: number; // e.g. 200 time steps
  numRealizations: number; // e.g. 20 to 100

  // Random-phase sinusoid: X(t) = A * cos(omega0 * t + Theta) + noise
  sinusoidAmp: number;
  sinusoidFreq: number; // Hz
  sinusoidRandomAmp: boolean;

  // Random binary wave: rect pulses of width Tb with random +-1
  bitPeriod: number;
  bitAmp: number;

  // Gaussian process kernel
  gpVariance: number;
  gpLengthScale: number;

  // White noise
  whiteNoiseVariance: number;

  // Wiener / Random Walk
  wienerDrift: number;
  wienerDiffusion: number;

  // Poisson & Shot noise
  poissonRate: number; // lambda events per sec
  shotDecay: number; // tau

  // Markov chain
  markovP01: number; // prob transition 0->1
  markovP10: number; // prob transition 1->0
  markovStates: number; // 2 or 3 states

  // ARMA process
  arPhi1: number;
  arPhi2: number;
  maTheta1: number;
  armaType: 'ar1' | 'ma1' | 'arma11';
}

export interface RealizationData {
  timeVector: number[];
  realizations: number[][]; // [realizationIdx][timeIdx]
  meanFunction: number[]; // E[X(t)]
  varianceFunction: number[]; // Var[X(t)]
  analyticalMean?: number[];
  analyticalVariance?: number[];
}

export interface CorrelationMatrixData {
  timeVector: number[];
  R: number[][]; // [t1Idx][t2Idx]
  C: number[][]; // Autocovariance
  rho: number[][]; // Correlation coefficient
  tauVector: number[];
  R_tau: number[];
  analyticalR_tau?: number[];
}

export interface CrossCorrelationData {
  tauVector: number[];
  R_xy: number[];
  C_xy: number[];
  rho_xy: number[];
}
