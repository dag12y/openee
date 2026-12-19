/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type TransformModuleTab =
  | 'fourier-series'
  | 'fourier-transform'
  | 'laplace-transform'
  | 'z-transform';

export interface ComplexNumber {
  re: number;
  im: number;
}

export interface PoleZero {
  id: string;
  re: number;
  im: number;
  isPole: boolean; // true = pole (x), false = zero (o)
  multiplicity?: number;
}

export type ROCRegionType = 'causal' | 'anti-causal' | 'bilateral' | 'none';

export interface ROCDefinition {
  type: ROCRegionType;
  innerRadius?: number; // for Z: r_inner, for S: sigma_min
  outerRadius?: number; // for Z: r_outer, for S: sigma_max
  isStable: boolean;
  containsBoundary: boolean; // Contains jw axis (Laplace) or unit circle (Z)
  description: string;
}

export interface FourierSeriesHarmonic {
  n: number;
  an: number;
  bn: number;
  magnitude: number; // |c_n| = sqrt(an^2 + bn^2)/2 (for n>0), a0 (for n=0)
  phase: number;     // in radians: -atan2(bn, an)
  freq: number;      // n * f0 in Hz
}

export interface FourierSeriesResult {
  tValues: number[];
  originalSignal: number[];
  reconstructedSignal: number[];
  harmonics: FourierSeriesHarmonic[];
  a0: number;
  mse: number;
  thdPercent: number;
  signalPower: number;
  reconstructedPower: number;
  gibbsOvershootRatio?: number | undefined;
  hasDiscontinuity: boolean;
  isAnalytical: boolean;
}

export interface ContinuousSpectrumPoint {
  omega: number;   // rad/s
  freqHz: number;  // Hz
  real: number;
  imag: number;
  magnitude: number;
  magnitudeDb: number;
  phase: number;   // radians
}

export interface FourierTransformResult {
  timeValues: number[];
  timeSignal: number[];
  spectrum: ContinuousSpectrumPoint[];
  samplingPeriod: number;
  frequencyResolution: number;
  windowType: 'rectangular' | 'hann' | 'hamming' | 'blackman';
  isAnalytical: boolean;
  analyticalFormula?: string;
  analyticalSpectrum?: ContinuousSpectrumPoint[];
}

export interface RationalTransferFunction {
  numerator: number[];   // coefficients b_m * s^m + ... + b_0 (highest degree first)
  denominator: number[]; // coefficients a_n * s^n + ... + a_0 (highest degree first)
  gain: number;
  poles: ComplexNumber[];
  zeros: ComplexNumber[];
}
