/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type SimulatorViewMode = 'continuous' | 'discrete' | '3d';

export type XContinuousPreset =
  | 'rect'
  | 'double'
  | 'triangle'
  | 'sine'
  | 'bipolar'
  | 'impulse'
  | 'custom';

export type HContinuousPreset =
  | 'exp-decay'
  | 'rect'
  | 'impulse'
  | 'sinc'
  | 'triangle'
  | 'bipolar'
  | 'custom';

export type ContinuousPreset = XContinuousPreset | HContinuousPreset;

export type DiscretePreset =
  | 'rect'
  | 'double'
  | 'triangle'
  | 'sine'
  | 'bipolar'
  | 'exp-decay'
  | 'impulse'
  | 'custom';

export interface ContinuousSignalParams {
  preset: ContinuousPreset;
  amplitude: number; // A (or Impulse Weight for impulse)
  shift: number;     // t0 in seconds
  width: number;     // W in seconds
  frequency: number; // f in Hz (for sine / sinc)
  decayRate: number; // alpha in s^-1 (for exp-decay)
  expression?: string; // custom formula e.g. "exp(-t)*u(t)", "{0<=t<1: 2*t, 1}", "sinh(t)*rect(t/2)"
}

export interface DiscreteSignalParams {
  preset: DiscretePreset;
  amplitude: number; // A (or Impulse Weight for impulse)
  shift: number;     // n0 integer sample shift
  length: number;    // L integer sample length
  omega: number;     // Digital frequency Omega_0 (rad/sample)
  decayRate: number; // Decay rate alpha
  expression?: string; // custom discrete formula e.g. "0.5^n * u(n)"
}

export interface ContinuousConvolutionData {
  grid: number[];          // tau / t evaluation vector [-6, 6]
  xVals: number[];         // x(tau) ordinary values (0 if pure impulse)
  hVals: number[];         // h(tau) ordinary values (0 if pure impulse)
  hShiftedVals: number[];  // h(t - tau) ordinary values at current t
  productVals: number[];   // x(tau) * h(t - tau) ordinary overlap curve
  yVals: number[];         // y(t) = (x * h)(t) ordinary output curve
  yAtTCurr: number;        // y(tCurr) value (or impulse weight if output is impulse at tCurr)
  outputIsImpulse: boolean;
  outputImpulseTime: number;
  outputImpulseWeight: number;
  // Active sifted impulse info on the x(tau) plot when one or both signals are Dirac impulses
  siftedImpulse: {
    active: boolean;
    tauPos: number;
    weight: number;
  };
}

export interface DiscreteConvolutionData {
  indices: number[];        // integer indices [-12..12]
  xSeq: number[];           // x[k] for k in [-12..12]
  hSeq: number[];           // h[k] for k in [-12..12]
  hShiftedSeq: number[];    // h[nCurr - k] for k in [-12..12]
  productSeq: number[];     // x[k] * h[nCurr - k] for k in [-12..12]
  ySeq: number[];           // y[n] for n in [-12..12]
  yAtNCurr: number;         // y[nCurr]
}

export type CameraPresetId = 'orbit' | 'tau-slice' | 'output-yt' | 'top-plane';
