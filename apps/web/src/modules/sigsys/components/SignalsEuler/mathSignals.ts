/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface Point2D {
  x: number;
  y: number;
}

/**
 * Euler phasor point at angle theta (radians)
 * z = A * e^{j theta} = A * cos(theta) + j * A * sin(theta)
 */
export function getEulerPhasor(amplitude: number, theta: number): { re: number; im: number } {
  return {
    re: amplitude * Math.cos(theta),
    im: amplitude * Math.sin(theta),
  };
}

/**
 * Generate time-domain series for continuous wave
 */
export function generateWaveform(
  points: number,
  tMin: number,
  tMax: number,
  fn: (t: number) => number
): { t: number; y: number }[] {
  const result: { t: number; y: number }[] = [];
  const dt = (tMax - tMin) / (points - 1);
  for (let i = 0; i < points; i++) {
    const t = tMin + i * dt;
    result.push({ t, y: fn(t) });
  }
  return result;
}

/**
 * Synthesize harmonic series
 */
export function evaluateHarmonicSynthesis(
  t: number,
  type: 'square' | 'triangle' | 'sawtooth' | 'custom',
  f0: number,
  harmonics: number,
  dc: number,
  customAmps?: number[]
): number {
  const w0 = 2 * Math.PI * f0;
  let val = dc;

  if (type === 'square') {
    // 4/pi * sum (1/k) sin(k w0 t), k odd
    for (let k = 1; k <= harmonics; k += 2) {
      val += (4 / (Math.PI * k)) * Math.sin(k * w0 * t);
    }
  } else if (type === 'triangle') {
    // 8/pi^2 * sum (-1)^((k-1)/2) / k^2 * sin(k w0 t), k odd
    for (let k = 1; k <= harmonics; k += 2) {
      const sign = ((k - 1) / 2) % 2 === 0 ? 1 : -1;
      val += ((8 * sign) / (Math.PI * Math.PI * k * k)) * Math.sin(k * w0 * t);
    }
  } else if (type === 'sawtooth') {
    // 2/pi * sum (-1)^(k+1) / k * sin(k w0 t), all k
    for (let k = 1; k <= harmonics; k++) {
      const sign = (k + 1) % 2 === 0 ? 1 : -1;
      val += ((2 * sign) / (Math.PI * k)) * Math.sin(k * w0 * t);
    }
  } else if (type === 'custom' && customAmps) {
    for (let k = 0; k < customAmps.length; k++) {
      const harmIdx = k + 1;
      val += customAmps[k]! * Math.cos(harmIdx * w0 * t);
    }
  }

  return val;
}

/**
 * Even and Odd decomposition:
 * x_e(t) = 0.5 * [x(t) + x(-t)]
 * x_o(t) = 0.5 * [x(t) - x(-t)]
 */
export function decomposeEvenOdd(
  t: number,
  evalFn: (tau: number) => number
): { x: number; even: number; odd: number } {
  const xt = evalFn(t);
  const x_neg = evalFn(-t);
  return {
    x: xt,
    even: 0.5 * (xt + x_neg),
    odd: 0.5 * (xt - x_neg),
  };
}

/**
 * Complex exponential s(t) = e^{(sigma + j omega) t} = e^{sigma t} * (cos(omega t) + j sin(omega t))
 */
export function evaluateComplexExponential(
  t: number,
  sigma: number,
  omega: number,
  amp: number = 1
): { re: number; im: number; mag: number } {
  const envelope = amp * Math.exp(sigma * t);
  const angle = omega * t;
  const re = envelope * Math.cos(angle);
  const im = envelope * Math.sin(angle);
  return {
    re,
    im,
    mag: envelope,
  };
}
