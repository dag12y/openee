/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { ComplexNumber, ROCDefinition } from './types';
import {
  computeUnifiedFourier,
  computeUnifiedLaplace,
  computeUnifiedZ,
} from '../../math/UnifiedMathEngine';

export { computeUnifiedFourier, computeUnifiedLaplace, computeUnifiedZ };

export interface SymbolicFourierResult {
  isRecognized: boolean;
  inputLatex: string;
  outputLatex: string;
  magnitudeLatex: string;
  phaseLatex: string;
  propertiesLatex: string;
  bandwidthDescription: string;
}

export interface SymbolicLaplaceResult {
  isRecognized: boolean;
  inputLatex: string;
  outputLatex: string;
  poles: ComplexNumber[];
  zeros: ComplexNumber[];
  gain: number;
  roc: ROCDefinition;
  stabilityStatus: string;
  propertiesLatex: string;
  inverseLatex?: string;
}

// Helper to extract numbers from regex matches with fallback
function parseNum(val: string | undefined, defaultVal: number): number {
  if (!val) return defaultVal;
  const num = parseFloat(val);
  return Number.isFinite(num) ? num : defaultVal;
}

/**
 * Solves and generates the exact Fourier transform formula X(jω) from user string x(t)
 */
export function solveSymbolicFourier(exprStr: string): SymbolicFourierResult {
  const unified = computeUnifiedFourier(exprStr);
  if (unified.isRecognized) {
    return {
      isRecognized: true,
      inputLatex: unified.inputLatex,
      outputLatex: unified.outputLatex,
      magnitudeLatex: unified.magnitudeLatex,
      phaseLatex: unified.phaseLatex,
      propertiesLatex: unified.propertiesLatex,
      bandwidthDescription: unified.bandwidthDescription,
    };
  }

  const clean = exprStr.replace(/\s+/g, '').toLowerCase();

  // 1. Damped sinusoid: exp(-a*t) * sin(w0*t) * u(t)
  if (clean.includes('sin(') && clean.includes('exp(')) {
    const aMatch = clean.match(/exp\(-?([0-9.]+)?\*?t\)/);
    const wMatch = clean.match(/sin\(([0-9.]+)?\*?t\)/);
    const a = aMatch ? parseNum(aMatch[1], 1) : 1;
    const w0 = wMatch ? parseNum(wMatch[1], 1) : 4;
    const w0Sq = (w0 * w0).toFixed(2);
    const aStr = a.toFixed(2);

    return {
      isRecognized: true,
      inputLatex: `x(t) = e^{-${aStr}t} \\sin(${w0}t) u(t)`,
      outputLatex: `X(j\\omega) = \\frac{${w0}}{(${aStr} + j\\omega)^2 + ${w0Sq}} = \\frac{${w0}}{(${aStr}^2 + ${w0Sq} - \\omega^2) + j(2 \\cdot ${aStr} \\omega)}`,
      magnitudeLatex: `|X(j\\omega)| = \\frac{${w0}}{\\sqrt{(${aStr}^2 + ${w0Sq} - \\omega^2)^2 + 4 \\cdot ${aStr}^2 \\omega^2}}`,
      phaseLatex: `\\angle X(j\\omega) = -\\arctan\\left(\\frac{2 \\cdot ${aStr} \\omega}{${aStr}^2 + ${w0Sq} - \\omega^2}\\right)`,
      propertiesLatex: `\\text{Resonant peak at } \\omega_r \\approx ${w0} \\text{ rad/s}, \\quad \\text{Decay rate } \\alpha = ${aStr}`,
      bandwidthDescription: `Bandpass resonant center: \\omega_0 = ${w0} rad/s`,
    };
  }

  // 2. Damped cosine: exp(-a*t) * cos(w0*t) * u(t)
  if (clean.includes('cos(') && clean.includes('exp(')) {
    const aMatch = clean.match(/exp\(-?([0-9.]+)?\*?t\)/);
    const wMatch = clean.match(/cos\(([0-9.]+)?\*?t\)/);
    const a = aMatch ? parseNum(aMatch[1], 1) : 1;
    const w0 = wMatch ? parseNum(wMatch[1], 1) : 3;
    const aStr = a.toFixed(2);

    return {
      isRecognized: true,
      inputLatex: `x(t) = e^{-${aStr}t} \\cos(${w0}t) u(t)`,
      outputLatex: `X(j\\omega) = \\frac{${aStr} + j\\omega}{(${aStr} + j\\omega)^2 + ${(w0 * w0).toFixed(2)}}`,
      magnitudeLatex: `|X(j\\omega)| = \\sqrt{\\frac{${aStr}^2 + \\omega^2}{(${aStr}^2 + ${(w0 * w0).toFixed(2)} - \\omega^2)^2 + 4${aStr}^2\\omega^2}}`,
      phaseLatex: `\\angle X(j\\omega) = \\arctan\\left(\\frac{\\omega}{${aStr}}\\right) - \\arctan\\left(\\frac{2${aStr}\\omega}{${aStr}^2 + ${(w0 * w0).toFixed(2)} - \\omega^2}\\right)`,
      propertiesLatex: `\\text{Causal damped oscillation with zero at } s = -${aStr}`,
      bandwidthDescription: `Center frequency: \\omega_0 = ${w0} rad/s`,
    };
  }

  // 3. Exponential decay: exp(-a*t) * u(t) or a * exp(-b*t)
  if (clean.includes('exp(-') && !clean.includes('abs') && !clean.includes('^2') && !clean.includes('*t*t')) {
    const scaleMatch = clean.match(/^([0-9.]+)\*?exp/);
    const aMatch = clean.match(/exp\(-?([0-9.]+)?\*?t\)/);
    const k = scaleMatch ? parseNum(scaleMatch[1], 1) : 1;
    const a = aMatch ? parseNum(aMatch[1], 1) : 2;
    const aStr = a.toFixed(2);
    const kStr = k !== 1 ? `${k} \\cdot ` : '';

    return {
      isRecognized: true,
      inputLatex: `x(t) = ${kStr}e^{-${aStr}t} u(t)`,
      outputLatex: `X(j\\omega) = \\frac{${k !== 1 ? k.toFixed(2) : '1'}}{${aStr} + j\\omega}`,
      magnitudeLatex: `|X(j\\omega)| = \\frac{${k !== 1 ? k.toFixed(2) : '1'}}{\\sqrt{${(a * a).toFixed(2)} + \\omega^2}}`,
      phaseLatex: `\\angle X(j\\omega) = -\\arctan\\left(\\frac{\\omega}{${aStr}}\\right)`,
      propertiesLatex: `\\text{3-dB Cutoff Bandwidth: } \\omega_{3\\text{dB}} = ${aStr} \\text{ rad/s} \\quad (${(a / (2 * Math.PI)).toFixed(2)} \\text{ Hz})`,
      bandwidthDescription: `Half-power bandwidth: \\omega_c = ${aStr} rad/s`,
    };
  }

  // 4. Bilateral double-sided exponential: exp(-a * abs(t))
  if (clean.includes('abs(t)') && clean.includes('exp')) {
    const aMatch = clean.match(/exp\(-?([0-9.]+)?\*?abs/);
    const a = aMatch ? parseNum(aMatch[1], 1) : 2;
    const aStr = a.toFixed(2);
    const twoA = (2 * a).toFixed(2);
    const aSq = (a * a).toFixed(2);

    return {
      isRecognized: true,
      inputLatex: `x(t) = e^{-${aStr}|t|}`,
      outputLatex: `X(j\\omega) = \\frac{${twoA}}{${aSq} + \\omega^2}`,
      magnitudeLatex: `|X(j\\omega)| = \\frac{${twoA}}{${aSq} + \\omega^2} \\quad (\\text{Purely real and even})`,
      phaseLatex: `\\angle X(j\\omega) = 0`,
      propertiesLatex: `\\text{Lorentzian Cauchy Spectrum: zero phase, symmetric across } \\omega = 0`,
      bandwidthDescription: `Half-max full-width: \\Delta\\omega = ${twoA} rad/s`,
    };
  }

  // 5. Rectangular pulse: rect(t) or rect(t/tau)
  if (clean.includes('rect(') || clean.includes('abs(t)<=') || clean.includes('abs(t)<=')) {
    const tauMatch = clean.match(/rect\(t\/([0-9.]+)\)/);
    const tau = tauMatch ? parseNum(tauMatch[1], 1) : 1;
    const tauStr = tau === 1 ? '' : `${tau.toFixed(2)} \\cdot `;

    return {
      isRecognized: true,
      inputLatex: `x(t) = \\operatorname{rect}\\left(\\frac{t}{${tau}}\\right)`,
      outputLatex: `X(j\\omega) = ${tauStr}\\operatorname{sinc}\\left(\\frac{\\omega \\cdot ${tau}}{2\\pi}\\right) = \\frac{2\\sin(\\omega \\cdot ${tau} / 2)}{\\omega}`,
      magnitudeLatex: `|X(j\\omega)| = ${tau}\\left|\\frac{\\sin(\\omega \\cdot ${tau / 2})}{\\omega \\cdot ${tau / 2}}\\right|`,
      phaseLatex: `\\angle X(j\\omega) = \\begin{cases} 0 & \\text{where } \\operatorname{sinc} > 0 \\\\ \\pm\\pi & \\text{where } \\operatorname{sinc} < 0 \\end{cases}`,
      propertiesLatex: `\\text{First spectral nulls at } \\omega = \\pm\\frac{2\\pi}{${tau}} = \\pm${((2 * Math.PI) / tau).toFixed(2)} \\text{ rad/s}`,
      bandwidthDescription: `Mainlobe null bandwidth: \\omega_{\\text{null}} = ${((2 * Math.PI) / tau).toFixed(2)} rad/s`,
    };
  }

  // 6. Triangular pulse: tri(t)
  if (clean.includes('tri(') || clean.includes('triangle(')) {
    return {
      isRecognized: true,
      inputLatex: `x(t) = \\operatorname{tri}(t)`,
      outputLatex: `X(j\\omega) = \\operatorname{sinc}^2\\left(\\frac{\\omega}{2\\pi}\\right) = \\left[\\frac{\\sin(\\omega/2)}{\\omega/2}\\right]^2`,
      magnitudeLatex: `|X(j\\omega)| = \\operatorname{sinc}^2\\left(\\frac{\\omega}{2\\pi}\\right) \\quad (\\ge 0 \\text{ for all } \\omega)`,
      phaseLatex: `\\angle X(j\\omega) = 0`,
      propertiesLatex: `\\text{Squared sinc spectrum: non-negative everywhere, fast } 1/\\omega^2 \\text{ sidelobe decay}`,
      bandwidthDescription: `First null at \\omega = \\pm 2\\pi rad/s`,
    };
  }

  // 7. Sinc function: sinc(a*t)
  if (clean.includes('sinc(')) {
    const aMatch = clean.match(/sinc\(([0-9.]+)?\*?t\)/);
    const a = aMatch ? parseNum(aMatch[1], 1) : 1;
    const halfWidth = Math.PI * a;

    return {
      isRecognized: true,
      inputLatex: `x(t) = \\operatorname{sinc}(${a}t) = \\frac{\\sin(\\pi \\cdot ${a}t)}{\\pi \\cdot ${a}t}`,
      outputLatex: `X(j\\omega) = \\frac{1}{${a}} \\operatorname{rect}\\left(\\frac{\\omega}{${(2 * halfWidth).toFixed(2)}}\\right)`,
      magnitudeLatex: `|X(j\\omega)| = \\begin{cases} ${(1 / a).toFixed(2)} & |\\omega| \\le ${halfWidth.toFixed(2)} \\text{ rad/s} \\\\ 0 & |\\omega| > ${halfWidth.toFixed(2)} \\text{ rad/s} \\end{cases}`,
      phaseLatex: `\\angle X(j\\omega) = 0`,
      propertiesLatex: `\\text{Ideal Brickwall Low-Pass Filter: exactly bandlimited to } |\\omega| \\le ${halfWidth.toFixed(2)} \\text{ rad/s}`,
      bandwidthDescription: `Bandwidth limit: B = ${halfWidth.toFixed(2)} rad/s (${(a / 2).toFixed(2)} Hz)`,
    };
  }

  // 8. Gaussian bell: exp(-a * t^2)
  if (clean.includes('gaussian') || clean.includes('t*t') || clean.includes('t^2')) {
    const aMatch = clean.match(/exp\(-?([0-9.]+)?\*?t\^?2?\)/);
    const a = aMatch ? parseNum(aMatch[1], 1) : 1;
    const factor = Math.sqrt(Math.PI / a).toFixed(3);
    const denom = (4 * a).toFixed(2);

    return {
      isRecognized: true,
      inputLatex: `x(t) = e^{-${a}t^2}`,
      outputLatex: `X(j\\omega) = \\sqrt{\\frac{\\pi}{${a}}} e^{-\\frac{\\omega^2}{${denom}}} = ${factor} \\cdot e^{-\\frac{\\omega^2}{${denom}}}`,
      magnitudeLatex: `|X(j\\omega)| = ${factor} \\cdot e^{-\\frac{\\omega^2}{${denom}}}`,
      phaseLatex: `\\angle X(j\\omega) = 0 \\quad (\\text{Purely real})`,
      propertiesLatex: `\\text{Self-Fourier Eigenfunction: Gaussian in time produces Gaussian in frequency}`,
      bandwidthDescription: `Spectral standard deviation: \\sigma_\\omega = \\sqrt{2 \\cdot ${a}} rad/s`,
    };
  }

  // Generic fallback for any arbitrary user function:
  return {
    isRecognized: false,
    inputLatex: `x(t) = ${exprStr}`,
    outputLatex: `X(j\\omega) = \\int_{-\\infty}^{\\infty} x(t) e^{-j\\omega t} dt = \\int_{-T_{\\text{obs}}/2}^{+T_{\\text{obs}}/2} x(t) [\\cos(\\omega t) - j\\sin(\\omega t)] dt`,
    magnitudeLatex: `|X(j\\omega)| = \\sqrt{\\left(\\int x(t)\\cos(\\omega t)dt\\right)^2 + \\left(\\int x(t)\\sin(\\omega t)dt\\right)^2}`,
    phaseLatex: `\\angle X(j\\omega) = \\operatorname{atan2}\\left(-\\int x(t)\\sin(\\omega t)dt, \\int x(t)\\cos(\\omega t)dt\\right)`,
    propertiesLatex: `\\text{Continuous spectrum evaluated across all frequencies via trapezoidal quadrature}`,
    bandwidthDescription: `Numerical spectrum over chosen frequency window`,
  };
}

/**
 * Solves and generates the exact Laplace transform formula F(s) and poles/zeros from user string f(t)
 */
export function solveSymbolicLaplace(exprStr: string): SymbolicLaplaceResult {
  const unified = computeUnifiedLaplace(exprStr);
  if (unified.isRecognized) {
    return {
      isRecognized: true,
      inputLatex: unified.inputLatex,
      outputLatex: unified.outputLatex,
      poles: unified.poles,
      zeros: unified.zeros,
      gain: unified.gain,
      roc: unified.roc,
      stabilityStatus: unified.stabilityStatus,
      propertiesLatex: unified.propertiesLatex,
      inverseLatex: unified.inverseLatex,
    };
  }

  const clean = exprStr.replace(/\s+/g, '').toLowerCase();

  // 1. Damped Sine: exp(-a*t) * sin(w0*t) * u(t)
  if (clean.includes('sin(') && clean.includes('exp(')) {
    const aMatch = clean.match(/exp\(-?([0-9.]+)?\*?t\)/);
    const wMatch = clean.match(/sin\(([0-9.]+)?\*?t\)/);
    const a = aMatch ? parseNum(aMatch[1], 0.6) : 0.6;
    const w0 = wMatch ? parseNum(wMatch[1], 2.5) : 2.5;
    const aStr = a.toFixed(2);
    const w0Str = w0.toFixed(2);
    const w0Sq = (w0 * w0).toFixed(2);

    const poles: ComplexNumber[] = [
      { re: -a, im: w0 },
      { re: -a, im: -w0 },
    ];

    return {
      isRecognized: true,
      inputLatex: `f(t) = e^{-${aStr}t} \\sin(${w0Str}t) u(t)`,
      outputLatex: `F(s) = \\mathcal{L}\\{f(t)\\} = \\frac{${w0Str}}{(s + ${aStr})^2 + ${w0Sq}}`,
      poles,
      zeros: [],
      gain: w0,
      roc: {
        type: 'causal',
        outerRadius: -a,
        isStable: a > 0,
        containsBoundary: a > 0,
        description: `\\operatorname{Re}\\{s\\} > -${aStr}`,
      },
      stabilityStatus: a > 0 ? 'BIBO Stable (poles in LHP, j\\omega \\subset \\text{ROC})' : 'Unstable (poles in RHP)',
      propertiesLatex: `\\text{Complex conjugate pole pair at } s = -${aStr} \\pm j${w0Str}`,
    };
  }

  // 2. Damped Cosine: exp(-a*t) * cos(w0*t) * u(t)
  if (clean.includes('cos(') && clean.includes('exp(')) {
    const aMatch = clean.match(/exp\(-?([0-9.]+)?\*?t\)/);
    const wMatch = clean.match(/cos\(([0-9.]+)?\*?t\)/);
    const a = aMatch ? parseNum(aMatch[1], 0.8) : 0.8;
    const w0 = wMatch ? parseNum(wMatch[1], 3.0) : 3.0;
    const aStr = a.toFixed(2);
    const w0Str = w0.toFixed(2);
    const w0Sq = (w0 * w0).toFixed(2);

    const poles: ComplexNumber[] = [
      { re: -a, im: w0 },
      { re: -a, im: -w0 },
    ];
    const zeros: ComplexNumber[] = [{ re: -a, im: 0 }];

    return {
      isRecognized: true,
      inputLatex: `f(t) = e^{-${aStr}t} \\cos(${w0Str}t) u(t)`,
      outputLatex: `F(s) = \\mathcal{L}\\{f(t)\\} = \\frac{s + ${aStr}}{(s + ${aStr})^2 + ${w0Sq}}`,
      poles,
      zeros,
      gain: 1.0,
      roc: {
        type: 'causal',
        outerRadius: -a,
        isStable: a > 0,
        containsBoundary: a > 0,
        description: `\\operatorname{Re}\\{s\\} > -${aStr}`,
      },
      stabilityStatus: a > 0 ? 'BIBO Stable (poles in LHP)' : 'Unstable',
      propertiesLatex: `\\text{Poles at } s = -${aStr} \\pm j${w0Str}, \\quad \\text{Zero at } s = -${aStr}`,
    };
  }

  // 3. Repeated pole / Critically damped: t * exp(-a*t) * u(t)
  if (clean.includes('t*exp(') || clean.includes('t\\cdot') || clean.includes('t*e^')) {
    const aMatch = clean.match(/exp\(-?([0-9.]+)?\*?t\)/);
    const a = aMatch ? parseNum(aMatch[1], 2.0) : 2.0;
    const aStr = a.toFixed(2);

    const poles: ComplexNumber[] = [
      { re: -a, im: 0 },
      { re: -a, im: 0 },
    ];

    return {
      isRecognized: true,
      inputLatex: `f(t) = t e^{-${aStr}t} u(t)`,
      outputLatex: `F(s) = \\mathcal{L}\\{t e^{-${aStr}t} u(t)\\} = \\frac{1}{(s + ${aStr})^2}`,
      poles,
      zeros: [],
      gain: 1.0,
      roc: {
        type: 'causal',
        outerRadius: -a,
        isStable: a > 0,
        containsBoundary: a > 0,
        description: `\\operatorname{Re}\\{s\\} > -${aStr}`,
      },
      stabilityStatus: a > 0 ? 'BIBO Stable (Double pole in LHP)' : 'Unstable',
      propertiesLatex: `\\text{Repeated order-2 pole at } s = -${aStr} \\text{ on negative real axis}`,
    };
  }

  // 4. Undamped Sine: sin(w0*t) * u(t)
  if (clean.includes('sin(') && !clean.includes('exp')) {
    const wMatch = clean.match(/sin\(([0-9.]+)?\*?t\)/);
    const w0 = wMatch ? parseNum(wMatch[1], 2.0) : 2.0;
    const w0Str = w0.toFixed(2);
    const w0Sq = (w0 * w0).toFixed(2);

    const poles: ComplexNumber[] = [
      { re: 0, im: w0 },
      { re: 0, im: -w0 },
    ];

    return {
      isRecognized: true,
      inputLatex: `f(t) = \\sin(${w0Str}t) u(t)`,
      outputLatex: `F(s) = \\frac{${w0Str}}{s^2 + ${w0Sq}}`,
      poles,
      zeros: [],
      gain: w0,
      roc: {
        type: 'causal',
        outerRadius: 0,
        isStable: false,
        containsBoundary: false,
        description: `\\operatorname{Re}\\{s\\} > 0`,
      },
      stabilityStatus: 'Marginally Stable (poles on imaginary j\\omega axis)',
      propertiesLatex: `\\text{Poles on imaginary axis at } s = \\pm j${w0Str}`,
    };
  }

  // 5. Pure Exponential Decay: exp(-a*t) * u(t) or k * exp(-a*t)
  if (clean.includes('exp(-') && !clean.includes('abs')) {
    const scaleMatch = clean.match(/^([0-9.]+)\*?exp/);
    const aMatch = clean.match(/exp\(-?([0-9.]+)?\*?t\)/);
    const k = scaleMatch ? parseNum(scaleMatch[1], 1) : 1;
    const a = aMatch ? parseNum(aMatch[1], 1.5) : 1.5;
    const aStr = a.toFixed(2);
    const kStr = k !== 1 ? `${k.toFixed(1)} \\cdot ` : '';

    const poles: ComplexNumber[] = [{ re: -a, im: 0 }];

    return {
      isRecognized: true,
      inputLatex: `f(t) = ${kStr}e^{-${aStr}t} u(t)`,
      outputLatex: `F(s) = \\frac{${k !== 1 ? k.toFixed(2) : '1'}}{s + ${aStr}}`,
      poles,
      zeros: [],
      gain: k,
      roc: {
        type: 'causal',
        outerRadius: -a,
        isStable: a > 0,
        containsBoundary: a > 0,
        description: `\\operatorname{Re}\\{s\\} > -${aStr}`,
      },
      stabilityStatus: a > 0 ? 'BIBO Stable (pole in LHP, Re{s} < 0)' : 'Unstable',
      propertiesLatex: `\\text{Single real pole at } s = -${aStr}, \\quad \\text{Impulse response decay time } \\tau = ${(1 / a).toFixed(2)} \\text{ s}`,
    };
  }

  // 6. Bilateral double-sided exponential: exp(-a * abs(t))
  if (clean.includes('abs(t)') && clean.includes('exp')) {
    const aMatch = clean.match(/exp\(-?([0-9.]+)?\*?abs/);
    const a = aMatch ? parseNum(aMatch[1], 2.0) : 2.0;
    const aStr = a.toFixed(2);
    const twoA = (2 * a).toFixed(2);
    const aSq = (a * a).toFixed(2);

    const poles: ComplexNumber[] = [
      { re: -a, im: 0 },
      { re: a, im: 0 },
    ];

    return {
      isRecognized: true,
      inputLatex: `f(t) = e^{-${aStr}|t|}`,
      outputLatex: `F(s) = \\frac{${twoA}}{${aSq} - s^2} = \\frac{-${twoA}}{(s - ${aStr})(s + ${aStr})}`,
      poles,
      zeros: [],
      gain: 2 * a,
      roc: {
        type: 'bilateral',
        innerRadius: -a,
        outerRadius: a,
        isStable: true,
        containsBoundary: true,
        description: `-${aStr} < \\operatorname{Re}\\{s\\} < +${aStr}`,
      },
      stabilityStatus: 'BIBO Stable (Strip contains j\\omega axis)',
      propertiesLatex: `\\text{Bilateral signal with two poles at } s = -${aStr} \\text{ and } s = +${aStr}`,
    };
  }

  // 7. Rectangular Pulse: rect(t) or u(t) - u(t - T)
  if (clean.includes('rect(') || clean.includes('u(t)-u(t-') || clean.includes('u(t)-u(t-')) {
    const TMatch = clean.match(/u\(t-([0-9.]+)\)/);
    const T = TMatch ? parseNum(TMatch[1], 2.0) : 2.0;
    const TStr = T.toFixed(1);

    const poles: ComplexNumber[] = [{ re: 0, im: 0 }];

    return {
      isRecognized: true,
      inputLatex: `f(t) = u(t) - u(t - ${TStr})`,
      outputLatex: `F(s) = \\frac{1 - e^{-${TStr} s}}{s}`,
      poles,
      zeros: [],
      gain: 1.0,
      roc: {
        type: 'causal',
        isStable: true,
        containsBoundary: true,
        description: `\\text{Entire } s\\text{-plane} \\quad (\\text{Finite duration pulse})`,
      },
      stabilityStatus: 'Universally Stable (Entire complex plane is ROC)',
      propertiesLatex: `\\text{Finite-duration pulse: zero at } s=0 \\text{ cancels the pole}`,
    };
  }

  // 8. Arbitrary user function fallback
  return {
    isRecognized: false,
    inputLatex: `f(t) = ${exprStr}`,
    outputLatex: `F(s) = \\int_{0}^{\\infty} f(t) e^{-st} dt = \\int_{0}^{T_{\\text{obs}}} f(t) e^{-(\\sigma + j\\omega)t} dt`,
    poles: [{ re: -1.0, im: 0 }],
    zeros: [],
    gain: 1.0,
    roc: {
      type: 'causal',
      outerRadius: -1.0,
      isStable: true,
      containsBoundary: true,
      description: `\\operatorname{Re}\\{s\\} > \\sigma_{\\min}`,
    },
    stabilityStatus: 'Determined by asymptotic convergence rate',
    propertiesLatex: `\\text{Numerical Laplace integral evaluated across complex } s = \\sigma + j\\omega \\text{ plane}`,
  };
}
