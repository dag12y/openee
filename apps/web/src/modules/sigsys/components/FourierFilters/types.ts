/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface SignalParameters {
  amplitude: number;       // A (volts)
  frequency: number;       // f (Hz)
  samplingRate: number;    // Fs (Hz)
  sampleCount: number;     // N
}

export interface SamplePoint {
  index: number;
  time: number;            // seconds
  value: number;           // amplitude
}

export interface SpectrumBin {
  binIndex: number;
  frequency: number;       // Hz
  magnitude: number;       // Normalized single-sided magnitude
  phase: number;           // raw atan2 phase in radians [-pi, pi]
  real: number;            // raw DFT real part
  imag: number;            // raw DFT imaginary part
  // Week 3 Section 2.C: Normalized complex spectrum & ESD
  realNorm: number;        // Normalized single-sided Re{X(f)}
  imagNorm: number;        // Normalized single-sided Im{X(f)}
  twoSidedReal: number;    // Two-sided normalized Re{X(f)}/N
  twoSidedImag: number;    // Two-sided normalized Im{X(f)}/N
  twoSidedMag: number;     // Two-sided normalized |X(f)|/N
  esd: number;             // Energy Spectral Density |X(f)|^2 (single-sided)
  twoSidedEsd: number;     // Energy Spectral Density (two-sided)
  isSignificant: boolean;  // True when magnitude exceeds noise-floor gate
  gatedPhase: number | null;     // Noise-gated phase (radians)
  unwrappedPhase: number | null; // Unwrapped phase across significant bins (radians)
}

export interface FourierAnalysisResult {
  samples: SamplePoint[];
  spectrum: SpectrumBin[];
  frequencyResolution: number; // Δf = Fs / N
  observationDuration: number; // T_obs = N / Fs (s)
  dominantFrequency: number;   // detected peak in Hz
  peakMagnitude: number;       // magnitude at peak
  peakBinIndex: number;        // index of dominant bin
  isNyquistSatisfied: boolean;
  nyquistFrequency: number;    // Fs / 2
  isFrequencyOnGrid: boolean;  // whether f is an exact integer multiple of Δf
  aliasedFrequency?: number | undefined;   // folded apparent frequency if Nyquist violated
  algorithmUsed: 'Cooley-Tukey FFT' | 'Direct DFT';
  totalSignalEnergy: number;   // sum |x[n]|^2
  phaseThreshold: number;      // noise-floor threshold for phase gating
}

export type S4TabId = 'explorer' | 'suite' | 'pairs';

export type TransformPairId =
  | 'rect-sinc'
  | 'gaussian-gaussian'
  | 'exp-lorentzian'
  | 'impulse-constant'
  | 'sinusoid-impulses';

export interface BenchmarkResult {
  n: number;
  dftTimeMs: number;
  fftTimeMs: number;
  speedup: number;
  maxDiscrepancy: number; // Verification that DFT and FFT compute identical results
}
