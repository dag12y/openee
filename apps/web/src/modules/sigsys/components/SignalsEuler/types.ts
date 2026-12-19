/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type SignalsTabId =
  | 'euler-circle'
  | 'sinusoidal-decomp'
  | 'signal-synthesis'
  | 'complex-exp';

export interface EulerParams {
  amplitude: number;
  frequency: number; // in Hz or rad/s
  phaseDeg: number; // in degrees
  showSine: boolean;
  showCosine: boolean;
  showPhasor: boolean;
  showTrail: boolean;
}

export interface DecompositionParams {
  amplitude: number;
  frequency: number;
  phaseDeg: number;
  targetFunction: 'cosine' | 'sine';
  showCancelationGuide: boolean;
}

export interface SynthesisParams {
  waveformType: 'square' | 'triangle' | 'sawtooth' | 'custom';
  fundamentalFreq: number; // Hz
  numHarmonics: number;
  dcOffset: number;
  evenOddSplit: boolean;
  h1: number;
  h2: number;
  h3: number;
  h4: number;
}

export interface ComplexExpParams {
  sigma: number; // real damping rate
  omega: number; // imaginary angular freq
  amplitude: number;
  duration: number;
}
