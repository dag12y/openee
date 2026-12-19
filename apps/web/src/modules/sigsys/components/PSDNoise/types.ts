/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type PSDTabId =
  | 'wiener-khinchin'
  | 'awgn'
  | 'lti-stochastic'
  | 'snr-transfer';

export interface WienerKhinchinParams {
  modelType: 'exponential' | 'bandlimited' | 'modulated' | 'white';
  variance: number; // sigma^2 or N0/2
  parameterA: number; // decay rate 'a' or bandwidth 'B'
  carrierFreq: number; // fc in Hz
}

export interface AWGNParams {
  n0: number; // noise spectral density N0
  samplingRate: number; // Fs
  sampleCount: number;
  mean: number;
}

export interface StochasticFilterParams {
  filterType: 'rc-lowpass' | 'butterworth-2' | 'ideal-lowpass' | 'bandpass';
  cutoffFreq: number; // fc in Hz
  bandwidth: number; // for bandpass
  qFactor: number;
  n0: number;
}

export interface SNRTransferParams {
  signalAmp: number;
  signalFreq: number; // f0 in Hz
  noiseSigma: number;
  filterBandwidth: number;
}
