/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  ContinuousConvolutionData,
  ContinuousSignalParams,
  DiscreteConvolutionData,
  DiscreteSignalParams,
} from './types';
import { compileMathExpression } from '../FourierTransforms/mathParser';

export const CONT_MIN = -6;
export const CONT_MAX = 6;
export const CONT_PLOT_SAMPLES = 481; // dt = 0.025s for crisp SVG plotting

export const DISC_MIN = -12;
export const DISC_MAX = 12;

export const SPEED_PRESETS = [0.25, 0.5, 1, 2, 3.5] as const;

export const DEFAULT_X_CONT: ContinuousSignalParams = {
  preset: 'rect',
  amplitude: 1.0,
  shift: 0.0,
  width: 2.0,
  frequency: 1.0,
  decayRate: 1.0,
};

export const DEFAULT_H_CONT: ContinuousSignalParams = {
  preset: 'exp-decay',
  amplitude: 1.0,
  shift: 0.0,
  width: 3.5,
  frequency: 1.0,
  decayRate: 1.2,
};

export const DEFAULT_X_DISC: DiscreteSignalParams = {
  preset: 'rect',
  amplitude: 1.0,
  shift: 0,
  length: 5,
  omega: 0.8,
  decayRate: 0.35,
};

export const DEFAULT_H_DISC: DiscreteSignalParams = {
  preset: 'triangle',
  amplitude: 1.0,
  shift: 0,
  length: 5,
  omega: 0.8,
  decayRate: 0.35,
};

function sincNormalized(u: number): number {
  if (Math.abs(u) < 1e-7) return 1.0;
  const piU = Math.PI * u;
  return Math.sin(piU) / piU;
}

/**
 * Evaluates ordinary (non-Dirac) continuous-time signal at instant tau.
 * For 'impulse', returns 0 because Dirac delta is handled analytically via sifting.
 */
export function evalContinuousOrdinary(
  params: ContinuousSignalParams,
  tau: number
): number {
  const { preset, amplitude: A, shift: t0, width: W, frequency: f, decayRate: alpha } = params;
  if (preset === 'impulse') return 0;

  const u = tau - t0;
  const halfW = Math.max(0.05, W / 2);

  switch (preset) {
    case 'rect': {
      return Math.abs(u) <= halfW + 1e-9 ? A : 0;
    }
    case 'double': {
      // Two symmetric rectangular pulses within total width W separated by a clean center gap
      const lobeCenter = W * 0.32;
      const lobeHalf = Math.max(0.04, W * 0.18);
      if (
        Math.abs(u + lobeCenter) <= lobeHalf + 1e-9 ||
        Math.abs(u - lobeCenter) <= lobeHalf + 1e-9
      ) {
        return A;
      }
      return 0;
    }
    case 'triangle': {
      if (Math.abs(u) > halfW) return 0;
      return A * (1 - Math.abs(u) / halfW);
    }
    case 'sine': {
      if (Math.abs(u) > halfW + 1e-9) return 0;
      return A * Math.sin(2 * Math.PI * f * u);
    }
    case 'bipolar': {
      if (u >= -halfW - 1e-9 && u < -1e-9) return A;
      if (u > 1e-9 && u <= halfW + 1e-9) return -A;
      return 0;
    }
    case 'exp-decay': {
      // Causal truncated exponential impulse response starting at t0 of active support W
      if (u < -1e-9 || u > W + 1e-9) return 0;
      return A * Math.exp(-Math.max(0.05, alpha) * Math.max(0, u));
    }
    case 'sinc': {
      if (Math.abs(u) > halfW + 1e-9) return 0;
      return A * sincNormalized(2 * f * u);
    }
    case 'custom': {
      if (!params.expression || !params.expression.trim()) return 0;
      try {
        const fn = compileMathExpression(params.expression);
        if (!fn.valid) return 0;
        return A * fn.evalAt({ t: u, tau: u, n: u });
      } catch {
        return 0;
      }
    }
    default:
      return 0;
  }
}

/**
 * Evaluates a regularized continuous signal strictly for 3D visual surface rendering
 * so Dirac impulses appear as narrow high-visibility ridges on the (tau, t) plane,
 * while 1D/3D output walls y(t) always use exact analytical sifting.
 */
export function evalContinuousFor3DSurface(
  params: ContinuousSignalParams,
  tau: number
): number {
  if (params.preset !== 'impulse') {
    return evalContinuousOrdinary(params, tau);
  }
  const sigma = 0.14;
  const u = tau - params.shift;
  // Normalized narrow Gaussian scaled for clear 3D visual inspection
  return params.amplitude * 1.65 * Math.exp(-(u * u) / (2 * sigma * sigma));
}

/**
 * Computes continuous-time convolution y(t) = (x * h)(t) at a single time t,
 * applying exact analytical sifting whenever x, h, or both are Dirac impulses.
 */
export function evalContinuousConvolutionAtT(
  xParams: ContinuousSignalParams,
  hParams: ContinuousSignalParams,
  t: number
): number {
  const xIsImpulse = xParams.preset === 'impulse';
  const hIsImpulse = hParams.preset === 'impulse';

  if (xIsImpulse && hIsImpulse) {
    // Output is (Ax * Ah) * delta(t - (t0x + t0h)) -> ordinary part is 0
    return 0;
  }
  if (xIsImpulse) {
    // int Ax * delta(tau - t0x) * h(t - tau) dtau = Ax * h(t - t0x)
    return xParams.amplitude * evalContinuousOrdinary(hParams, t - xParams.shift);
  }
  if (hIsImpulse) {
    // int x(tau) * Ah * delta(t - tau - t0h) dtau = Ah * x(t - t0h)
    return hParams.amplitude * evalContinuousOrdinary(xParams, t - hParams.shift);
  }

  // Determine tight integration bounds from signal supports to maximize accuracy and speed
  const xMin =
    xParams.preset === 'exp-decay'
      ? xParams.shift
      : xParams.shift - xParams.width / 2;
  const xMax =
    xParams.preset === 'exp-decay'
      ? xParams.shift + xParams.width
      : xParams.shift + xParams.width / 2;

  // h(t - tau) is non-zero when (t - tau) in [hSupportMin, hSupportMax]
  // => tau in [t - hSupportMax, t - hSupportMin]
  const hSupMin =
    hParams.preset === 'exp-decay'
      ? hParams.shift
      : hParams.shift - hParams.width / 2;
  const hSupMax =
    hParams.preset === 'exp-decay'
      ? hParams.shift + hParams.width
      : hParams.shift + hParams.width / 2;

  const lower = Math.max(xMin, t - hSupMax) - 0.02;
  const upper = Math.min(xMax, t - hSupMin) + 0.02;

  if (upper <= lower) return 0;

  // High-precision midpoint quadrature over active overlap interval
  const N = 240;
  const dTau = (upper - lower) / N;
  let sum = 0;
  for (let i = 0; i < N; i++) {
    const tau = lower + (i + 0.5) * dTau;
    sum +=
      evalContinuousOrdinary(xParams, tau) *
      evalContinuousOrdinary(hParams, t - tau);
  }
  return sum * dTau;
}

function fmtNum(n: number): string {
  if (Math.abs(n) < 1e-6) return '0';
  const r = Math.round(n);
  if (Math.abs(n - r) < 1e-4) return r.toString();
  const s = n.toFixed(2);
  return s.endsWith('.00') ? s.slice(0, -3) : s.endsWith('0') ? s.slice(0, -1) : s;
}

function fmtShiftNoParen(t0: number): string {
  if (Math.abs(t0) < 1e-5) return 't';
  if (t0 > 0) return `t - ${fmtNum(t0)}`;
  return `t + ${fmtNum(Math.abs(t0))}`;
}

function fmtPoly2(c2: number, c1: number, c0: number): string {
  if (Math.abs(c2) < 1e-4 && Math.abs(c1) < 1e-4) return fmtNum(c0);
  if (Math.abs(c2) < 1e-4) {
    if (Math.abs(c0) < 1e-4) return `${fmtNum(c1)}t`;
    return `${fmtNum(c1)}t ${c0 > 0 ? '+' : '-'} ${fmtNum(Math.abs(c0))}`;
  }
  const parts: string[] = [];
  const s2 = Math.abs(c2 - 1) < 1e-4 ? 't^2' : Math.abs(c2 + 1) < 1e-4 ? '-t^2' : `${fmtNum(c2)}t^2`;
  parts.push(s2);
  if (Math.abs(c1) > 1e-4) {
    const s1 = Math.abs(Math.abs(c1) - 1) < 1e-4 ? 't' : `${fmtNum(Math.abs(c1))}t`;
    parts.push(c1 > 0 ? `+ ${s1}` : `- ${s1}`);
  }
  if (Math.abs(c0) > 1e-4) {
    parts.push(c0 > 0 ? `+ ${fmtNum(c0)}` : `- ${fmtNum(Math.abs(c0))}`);
  }
  return parts.join(' ');
}

function fmtPoly3(c3: number, c2: number, c1: number, c0: number): string {
  if (Math.abs(c3) < 1e-4) return fmtPoly2(c2, c1, c0);
  const parts: string[] = [];
  const s3 = Math.abs(c3 - 1) < 1e-4 ? 't^3' : Math.abs(c3 + 1) < 1e-4 ? '-t^3' : `${fmtNum(c3)}t^3`;
  parts.push(s3);
  if (Math.abs(c2) > 1e-4) {
    const s2 = Math.abs(Math.abs(c2) - 1) < 1e-4 ? 't^2' : `${fmtNum(Math.abs(c2))}t^2`;
    parts.push(c2 > 0 ? `+ ${s2}` : `- ${s2}`);
  }
  if (Math.abs(c1) > 1e-4) {
    const s1 = Math.abs(Math.abs(c1) - 1) < 1e-4 ? 't' : `${fmtNum(Math.abs(c1))}t`;
    parts.push(c1 > 0 ? `+ ${s1}` : `- ${s1}`);
  }
  if (Math.abs(c0) > 1e-4) {
    parts.push(c0 > 0 ? `+ ${fmtNum(c0)}` : `- ${fmtNum(Math.abs(c0))}`);
  }
  return parts.join(' ');
}

export function getAnalyticConvolutionFormula(
  xParams: ContinuousSignalParams,
  hParams: ContinuousSignalParams
): string {
  const Ax = xParams.amplitude;
  const Ah = hParams.amplitude;
  const Wx = xParams.width;
  const Wh = hParams.width;
  const t0x = xParams.shift;
  const t0h = hParams.shift;
  const fx = xParams.frequency;
  const fh = hParams.frequency;
  const alpha = hParams.preset === 'exp-decay' ? Math.max(0.05, hParams.decayRate) : 1.0;

  // 1. Impulse combinations
  if (xParams.preset === 'impulse' && hParams.preset === 'impulse') {
    const tImp = t0x + t0h;
    const wImp = Ax * Ah;
    return `y(t) = ${fmtNum(wImp)} \\delta\\big(${fmtShiftNoParen(tImp)}\\big)`;
  }

  if (xParams.preset === 'impulse') {
    const tShift = t0x + t0h;
    const scale = Ax * Ah;
    if (hParams.preset === 'rect') {
      const t1 = tShift - Wh / 2;
      const t2 = tShift + Wh / 2;
      return `y(t) = \\begin{cases} 
0, & t < ${fmtNum(t1)} \\\\ 
${fmtNum(scale)}, & ${fmtNum(t1)} \\le t \\le ${fmtNum(t2)} \\\\ 
0, & t > ${fmtNum(t2)} 
\\end{cases}`;
    }
    if (hParams.preset === 'exp-decay') {
      const t1 = tShift;
      const t2 = tShift + Wh;
      return `y(t) = \\begin{cases} 
0, & t < ${fmtNum(t1)} \\\\ 
${fmtNum(scale)} e^{-${fmtNum(alpha)}(${fmtShiftNoParen(t1)})}, & ${fmtNum(t1)} \\le t \\le ${fmtNum(t2)} \\\\ 
0, & t > ${fmtNum(t2)} 
\\end{cases}`;
    }
    if (hParams.preset === 'triangle') {
      const t1 = tShift - Wh / 2;
      const t2 = tShift + Wh / 2;
      return `y(t) = \\begin{cases} 
0, & t < ${fmtNum(t1)} \\\\ 
${fmtNum(scale)} \\left(1 + \\frac{${fmtShiftNoParen(tShift)}}{${fmtNum(Wh / 2)}}\\right), & ${fmtNum(t1)} \\le t < ${fmtNum(tShift)} \\\\ 
${fmtNum(scale)} \\left(1 - \\frac{${fmtShiftNoParen(tShift)}}{${fmtNum(Wh / 2)}}\\right), & ${fmtNum(tShift)} \\le t \\le ${fmtNum(t2)} \\\\ 
0, & t > ${fmtNum(t2)} 
\\end{cases}`;
    }
    if (hParams.preset === 'bipolar') {
      const t1 = tShift - Wh / 2;
      const t2 = tShift + Wh / 2;
      return `y(t) = \\begin{cases} 
0, & t < ${fmtNum(t1)} \\\\ 
${fmtNum(scale)}, & ${fmtNum(t1)} \\le t < ${fmtNum(tShift)} \\\\ 
-${fmtNum(scale)}, & ${fmtNum(tShift)} < t \\le ${fmtNum(t2)} \\\\ 
0, & t > ${fmtNum(t2)} 
\\end{cases}`;
    }
    if (hParams.preset === 'sinc') {
      const t1 = tShift - Wh / 2;
      const t2 = tShift + Wh / 2;
      return `y(t) = \\begin{cases} 
0, & t < ${fmtNum(t1)} \\\\ 
${fmtNum(scale)} \\operatorname{sinc}\\big(2 \\cdot ${fmtNum(fh)} (${fmtShiftNoParen(tShift)})\\big), & ${fmtNum(t1)} \\le t \\le ${fmtNum(t2)} \\\\ 
0, & t > ${fmtNum(t2)} 
\\end{cases}`;
    }
    return `y(t) = ${fmtNum(Ax)} \\cdot h\\big(${fmtShiftNoParen(t0x)}\\big)`;
  }

  if (hParams.preset === 'impulse') {
    const tShift = t0x + t0h;
    const scale = Ax * Ah;
    if (xParams.preset === 'rect') {
      const t1 = tShift - Wx / 2;
      const t2 = tShift + Wx / 2;
      return `y(t) = \\begin{cases} 
0, & t < ${fmtNum(t1)} \\\\ 
${fmtNum(scale)}, & ${fmtNum(t1)} \\le t \\le ${fmtNum(t2)} \\\\ 
0, & t > ${fmtNum(t2)} 
\\end{cases}`;
    }
    if (xParams.preset === 'triangle') {
      const t1 = tShift - Wx / 2;
      const t2 = tShift + Wx / 2;
      return `y(t) = \\begin{cases} 
0, & t < ${fmtNum(t1)} \\\\ 
${fmtNum(scale)} \\left(1 + \\frac{${fmtShiftNoParen(tShift)}}{${fmtNum(Wx / 2)}}\\right), & ${fmtNum(t1)} \\le t < ${fmtNum(tShift)} \\\\ 
${fmtNum(scale)} \\left(1 - \\frac{${fmtShiftNoParen(tShift)}}{${fmtNum(Wx / 2)}}\\right), & ${fmtNum(tShift)} \\le t \\le ${fmtNum(t2)} \\\\ 
0, & t > ${fmtNum(t2)} 
\\end{cases}`;
    }
    if (xParams.preset === 'bipolar') {
      const t1 = tShift - Wx / 2;
      const t2 = tShift + Wx / 2;
      return `y(t) = \\begin{cases} 
0, & t < ${fmtNum(t1)} \\\\ 
${fmtNum(scale)}, & ${fmtNum(t1)} \\le t < ${fmtNum(tShift)} \\\\ 
-${fmtNum(scale)}, & ${fmtNum(tShift)} < t \\le ${fmtNum(t2)} \\\\ 
0, & t > ${fmtNum(t2)} 
\\end{cases}`;
    }
    if (xParams.preset === 'sine') {
      const t1 = tShift - Wx / 2;
      const t2 = tShift + Wx / 2;
      return `y(t) = \\begin{cases} 
0, & t < ${fmtNum(t1)} \\\\ 
${fmtNum(scale)} \\sin\\big(2\\pi \\cdot ${fmtNum(fx)} (${fmtShiftNoParen(tShift)})\\big), & ${fmtNum(t1)} \\le t \\le ${fmtNum(t2)} \\\\ 
0, & t > ${fmtNum(t2)} 
\\end{cases}`;
    }
    if (xParams.preset === 'double') {
      const c1 = tShift - 0.32 * Wx;
      const c2 = tShift + 0.32 * Wx;
      const wLobe = 0.36 * Wx;
      return `y(t) = \\begin{cases} 
${fmtNum(scale)}, & |t - ${fmtNum(c1)}| \\le ${fmtNum(wLobe / 2)} \\\\ 
${fmtNum(scale)}, & |t - ${fmtNum(c2)}| \\le ${fmtNum(wLobe / 2)} \\\\ 
0, & \\text{otherwise} 
\\end{cases}`;
    }
    return `y(t) = ${fmtNum(Ah)} \\cdot x\\big(${fmtShiftNoParen(t0h)}\\big)`;
  }

  // 2. Rect * Exp-Decay
  if (xParams.preset === 'rect' && hParams.preset === 'exp-decay') {
    const a = t0x - Wx / 2;
    const b = t0x + Wx / 2;
    const t1 = a + t0h;
    const t2 = b + t0h;
    const K = (Ax * Ah) / alpha;
    const C = K * (1 - Math.exp(-alpha * Wx));
    const kStr = Math.abs(K - 1) < 1e-4 ? '' : `${fmtNum(K)}\\,`;

    return `y(t) = \\begin{cases} 
0, & t < ${fmtNum(t1)} \\\\ 
${kStr}\\left(1 - e^{-${fmtNum(alpha)}(${fmtShiftNoParen(t1)})}\\right), & ${fmtNum(t1)} \\le t \\le ${fmtNum(t2)} \\\\ 
${fmtNum(C)}\\, e^{-${fmtNum(alpha)}(${fmtShiftNoParen(t2)})}, & t > ${fmtNum(t2)} 
\\end{cases}`;
  }

  // 3. Rect * Rect
  if (xParams.preset === 'rect' && hParams.preset === 'rect') {
    const a = t0x - Wx / 2;
    const b = t0x + Wx / 2;
    const c = t0h - Wh / 2;
    const d = t0h + Wh / 2;
    const t1 = a + c;
    const t4 = b + d;
    const Wmin = Math.min(Wx, Wh);
    const t2 = t1 + Wmin;
    const t3 = t4 - Wmin;
    const slope = Ax * Ah;
    const peak = slope * Wmin;

    if (Math.abs(Wx - Wh) < 0.05) {
      return `y(t) = \\begin{cases} 
0, & t < ${fmtNum(t1)} \\\\ 
${fmtNum(slope)}(${fmtShiftNoParen(t1)}), & ${fmtNum(t1)} \\le t \\le ${fmtNum(t2)} \\\\ 
${fmtNum(slope)}(${fmtNum(t4)} - t), & ${fmtNum(t2)} < t \\le ${fmtNum(t4)} \\\\ 
0, & t > ${fmtNum(t4)} 
\\end{cases}`;
    }

    return `y(t) = \\begin{cases} 
0, & t < ${fmtNum(t1)} \\\\ 
${fmtNum(slope)}(${fmtShiftNoParen(t1)}), & ${fmtNum(t1)} \\le t < ${fmtNum(t2)} \\\\ 
${fmtNum(peak)}, & ${fmtNum(t2)} \\le t \\le ${fmtNum(t3)} \\\\ 
${fmtNum(slope)}(${fmtNum(t4)} - t), & ${fmtNum(t3)} < t \\le ${fmtNum(t4)} \\\\ 
0, & t > ${fmtNum(t4)} 
\\end{cases}`;
  }

  // 4. Rect * Triangle (or Triangle * Rect)
  if (
    (xParams.preset === 'rect' && hParams.preset === 'triangle') ||
    (xParams.preset === 'triangle' && hParams.preset === 'rect')
  ) {
    const isXRect = xParams.preset === 'rect';
    const rParams = isXRect ? xParams : hParams;
    const trParams = isXRect ? hParams : xParams;
    const a = rParams.shift - rParams.width / 2;
    const b = rParams.shift + rParams.width / 2;
    const c = trParams.shift - trParams.width / 2;
    const m = trParams.shift;
    const d = trParams.shift + trParams.width / 2;
    const Ar = rParams.amplitude;
    const At = trParams.amplitude;
    const Wt = trParams.width;

    // Cumulative integral of triangle h(v)
    const H = (u: number): number => {
      if (u <= c) return 0;
      if (u <= m) return (At / Wt) * Math.pow(u - c, 2);
      if (u <= d) return 0.5 * At * Wt - (At / Wt) * Math.pow(d - u, 2);
      return 0.5 * At * Wt;
    };
    const evalY = (t: number) => Ar * (H(t - a) - H(t - b));

    const rawPts = [a + c, a + m, a + d, b + c, b + m, b + d].sort((x, y) => x - y);
    const pts: number[] = [];
    for (const p of rawPts) {
      if (pts.length === 0 || p - pts[pts.length - 1]! > 0.05) pts.push(p);
    }

    const pieces: string[] = [`0, & t < ${fmtNum(pts[0]!)}`];
    for (let i = 0; i < pts.length - 1; i++) {
      const tL = pts[i]!;
      const tR = pts[i + 1]!;
      const tM = (tL + tR) / 2;
      const yL = evalY(tL);
      const yM = evalY(tM);
      const yR = evalY(tR);
      const hStep = (tR - tL) / 2;
      const c2 = (yL - 2 * yM + yR) / (2 * hStep * hStep);
      const c1 = (yR - yL) / (2 * hStep) - c2 * (tL + tR);
      const c0 = yM - c2 * tM * tM - c1 * tM;
      pieces.push(`${fmtPoly2(c2, c1, c0)}, & ${fmtNum(tL)} \\le t < ${fmtNum(tR)}`);
    }
    pieces.push(`0, & t \\ge ${fmtNum(pts[pts.length - 1]!)}`);

    return `y(t) = \\begin{cases} \n${pieces.join(' \\\\ \n')} \n\\end{cases}`;
  }

  // 5. Rect * Bipolar (or Bipolar * Rect)
  if (
    (xParams.preset === 'rect' && hParams.preset === 'bipolar') ||
    (xParams.preset === 'bipolar' && hParams.preset === 'rect')
  ) {
    const isXRect = xParams.preset === 'rect';
    const rParams = isXRect ? xParams : hParams;
    const bParams = isXRect ? hParams : xParams;
    const a = rParams.shift - rParams.width / 2;
    const b = rParams.shift + rParams.width / 2;
    const c = bParams.shift - bParams.width / 2;
    const m = bParams.shift;
    const d = bParams.shift + bParams.width / 2;

    const rawPts = [a + c, a + m, a + d, b + c, b + m, b + d].sort((x, y) => x - y);
    const pts: number[] = [];
    for (const p of rawPts) {
      if (pts.length === 0 || p - pts[pts.length - 1]! > 0.05) pts.push(p);
    }

    const pieces: string[] = [`0, & t < ${fmtNum(pts[0]!)}`];
    for (let i = 0; i < pts.length - 1; i++) {
      const tL = pts[i]!;
      const tR = pts[i + 1]!;
      const yL = evalContinuousConvolutionAtT(xParams, hParams, tL + 1e-4);
      const yR = evalContinuousConvolutionAtT(xParams, hParams, tR - 1e-4);
      const slope = (yR - yL) / (tR - tL);
      const intercept = yL - slope * tL;
      pieces.push(`${fmtPoly2(0, slope, intercept)}, & ${fmtNum(tL)} \\le t < ${fmtNum(tR)}`);
    }
    pieces.push(`0, & t \\ge ${fmtNum(pts[pts.length - 1]!)}`);

    return `y(t) = \\begin{cases} \n${pieces.join(' \\\\ \n')} \n\\end{cases}`;
  }

  // 6. Bipolar * Exp-Decay
  if (xParams.preset === 'bipolar' && hParams.preset === 'exp-decay') {
    const a = t0x - Wx / 2;
    const m = t0x;
    const b = t0x + Wx / 2;
    const t1 = a + t0h;
    const t2 = m + t0h;
    const t3 = b + t0h;
    const w = Wx / 2;
    const K = (Ax * Ah) / alpha;
    const kStr = Math.abs(K - 1) < 1e-4 ? '' : `${fmtNum(K)}\\,`;
    const expHalf = Math.exp(-alpha * w);
    const cMid = 2 - expHalf;
    const cTail = -K * Math.pow(1 - expHalf, 2);

    return `y(t) = \\begin{cases} 
0, & t < ${fmtNum(t1)} \\\\ 
${kStr}\\left(1 - e^{-${fmtNum(alpha)}(${fmtShiftNoParen(t1)})}\\right), & ${fmtNum(t1)} \\le t < ${fmtNum(t2)} \\\\ 
${kStr}\\left(${fmtNum(cMid)} e^{-${fmtNum(alpha)}(${fmtShiftNoParen(t2)})} - 1\\right), & ${fmtNum(t2)} \\le t \\le ${fmtNum(t3)} \\\\ 
${fmtNum(cTail)} e^{-${fmtNum(alpha)}(${fmtShiftNoParen(t3)})}, & t > ${fmtNum(t3)} 
\\end{cases}`;
  }

  // 7. Triangle * Exp-Decay
  if (xParams.preset === 'triangle' && hParams.preset === 'exp-decay') {
    const a = t0x - Wx / 2;
    const m = t0x;
    const b = t0x + Wx / 2;
    const t1 = a + t0h;
    const t2 = m + t0h;
    const t3 = b + t0h;
    const w = Wx / 2;
    const C = (Ax * Ah) / (alpha * w);
    const cTail = ((4 * Ax * Ah) / (alpha * alpha * w)) * Math.pow(Math.sinh((alpha * w) / 2), 2);

    return `y(t) = \\begin{cases} 
0, & t < ${fmtNum(t1)} \\\\ 
${fmtNum(C)} \\left[ (${fmtShiftNoParen(t1)}) - \\frac{1}{${fmtNum(alpha)}} \\left(1 - e^{-${fmtNum(alpha)}(${fmtShiftNoParen(t1)})}\\right) \\right], & ${fmtNum(t1)} \\le t < ${fmtNum(t2)} \\\\ 
${fmtNum(C)} \\left[ (${fmtNum(t3)} - t) + \\frac{1}{${fmtNum(alpha)}} - \\frac{2}{${fmtNum(alpha)}} e^{-${fmtNum(alpha)}(${fmtShiftNoParen(t2)})} + \\frac{1}{${fmtNum(alpha)}} e^{-${fmtNum(alpha)}(${fmtShiftNoParen(t1)})} \\right], & ${fmtNum(t2)} \\le t \\le ${fmtNum(t3)} \\\\ 
${fmtNum(cTail)} e^{-${fmtNum(alpha)}(${fmtShiftNoParen(t2)})}, & t > ${fmtNum(t3)} 
\\end{cases}`;
  }

  // 8. Triangle * Triangle
  if (xParams.preset === 'triangle' && hParams.preset === 'triangle') {
    const a = t0x - Wx / 2;
    const m1 = t0x;
    const b = t0x + Wx / 2;
    const c = t0h - Wh / 2;
    const m2 = t0h;
    const d = t0h + Wh / 2;

    const rawPts = [
      a + c,
      a + m2,
      a + d,
      m1 + c,
      m1 + m2,
      m1 + d,
      b + c,
      b + m2,
      b + d,
    ].sort((x, y) => x - y);
    const pts: number[] = [];
    for (const p of rawPts) {
      if (pts.length === 0 || p - pts[pts.length - 1]! > 0.05) pts.push(p);
    }

    const pieces: string[] = [`0, & t < ${fmtNum(pts[0]!)}`];
    for (let i = 0; i < pts.length - 1; i++) {
      const tL = pts[i]!;
      const tR = pts[i + 1]!;
      const h3 = (tR - tL) / 3;
      const t0 = tL;
      const t1 = tL + h3;
      const t2 = tL + 2 * h3;
      const t3 = tR;
      const y0 = evalContinuousConvolutionAtT(xParams, hParams, t0);
      const y1 = evalContinuousConvolutionAtT(xParams, hParams, t1);
      const y2 = evalContinuousConvolutionAtT(xParams, hParams, t2);
      const y3 = evalContinuousConvolutionAtT(xParams, hParams, t3);

      // Solve cubic polynomial: c3*t^3 + c2*t^2 + c1*t + c0
      // Shift coordinate u = (t - t0) in [0, 3*h3]
      const A = (-y0 + 3 * y1 - 3 * y2 + y3) / (6 * h3 * h3 * h3);
      const B = (2 * y0 - 5 * y1 + 4 * y2 - y3) / (2 * h3 * h3);
      const C = (-11 * y0 + 18 * y1 - 9 * y2 + 2 * y3) / (6 * h3);
      const D = y0;

      // Expand to standard t
      const c3 = A;
      const c2 = B - 3 * A * t0;
      const c1 = C - 2 * B * t0 + 3 * A * t0 * t0;
      const c0 = D - C * t0 + B * t0 * t0 - A * t0 * t0 * t0;

      pieces.push(`${fmtPoly3(c3, c2, c1, c0)}, & ${fmtNum(tL)} \\le t < ${fmtNum(tR)}`);
    }
    pieces.push(`0, & t \\ge ${fmtNum(pts[pts.length - 1]!)}`);

    return `y(t) = \\begin{cases} \n${pieces.join(' \\\\ \n')} \n\\end{cases}`;
  }

  // 9. Triangle * Bipolar (or Bipolar * Triangle)
  if (
    (xParams.preset === 'triangle' && hParams.preset === 'bipolar') ||
    (xParams.preset === 'bipolar' && hParams.preset === 'triangle')
  ) {
    const isXTri = xParams.preset === 'triangle';
    const trParams = isXTri ? xParams : hParams;
    const bParams = isXTri ? hParams : xParams;
    const a = trParams.shift - trParams.width / 2;
    const m = trParams.shift;
    const b = trParams.shift + trParams.width / 2;
    const c = bParams.shift - bParams.width / 2;
    const bm = bParams.shift;
    const d = bParams.shift + bParams.width / 2;

    const rawPts = [a + c, a + bm, a + d, m + c, m + bm, m + d, b + c, b + bm, b + d].sort(
      (x, y) => x - y
    );
    const pts: number[] = [];
    for (const p of rawPts) {
      if (pts.length === 0 || p - pts[pts.length - 1]! > 0.05) pts.push(p);
    }

    const pieces: string[] = [`0, & t < ${fmtNum(pts[0]!)}`];
    for (let i = 0; i < pts.length - 1; i++) {
      const tL = pts[i]!;
      const tR = pts[i + 1]!;
      const tM = (tL + tR) / 2;
      const yL = evalContinuousConvolutionAtT(xParams, hParams, tL + 1e-4);
      const yM = evalContinuousConvolutionAtT(xParams, hParams, tM);
      const yR = evalContinuousConvolutionAtT(xParams, hParams, tR - 1e-4);
      const hStep = (tR - tL) / 2;
      const c2 = (yL - 2 * yM + yR) / (2 * hStep * hStep);
      const c1 = (yR - yL) / (2 * hStep) - c2 * (tL + tR);
      const c0 = yM - c2 * tM * tM - c1 * tM;
      pieces.push(`${fmtPoly2(c2, c1, c0)}, & ${fmtNum(tL)} \\le t < ${fmtNum(tR)}`);
    }
    pieces.push(`0, & t \\ge ${fmtNum(pts[pts.length - 1]!)}`);

    return `y(t) = \\begin{cases} \n${pieces.join(' \\\\ \n')} \n\\end{cases}`;
  }

  // 10. Bipolar * Bipolar
  if (xParams.preset === 'bipolar' && hParams.preset === 'bipolar') {
    const a = t0x - Wx / 2;
    const m1 = t0x;
    const b = t0x + Wx / 2;
    const c = t0h - Wh / 2;
    const m2 = t0h;
    const d = t0h + Wh / 2;

    const rawPts = [
      a + c,
      a + m2,
      a + d,
      m1 + c,
      m1 + m2,
      m1 + d,
      b + c,
      b + m2,
      b + d,
    ].sort((x, y) => x - y);
    const pts: number[] = [];
    for (const p of rawPts) {
      if (pts.length === 0 || p - pts[pts.length - 1]! > 0.05) pts.push(p);
    }

    const pieces: string[] = [`0, & t < ${fmtNum(pts[0]!)}`];
    for (let i = 0; i < pts.length - 1; i++) {
      const tL = pts[i]!;
      const tR = pts[i + 1]!;
      const yL = evalContinuousConvolutionAtT(xParams, hParams, tL + 1e-4);
      const yR = evalContinuousConvolutionAtT(xParams, hParams, tR - 1e-4);
      const slope = (yR - yL) / (tR - tL);
      const intercept = yL - slope * tL;
      pieces.push(`${fmtPoly2(0, slope, intercept)}, & ${fmtNum(tL)} \\le t < ${fmtNum(tR)}`);
    }
    pieces.push(`0, & t \\ge ${fmtNum(pts[pts.length - 1]!)}`);

    return `y(t) = \\begin{cases} \n${pieces.join(' \\\\ \n')} \n\\end{cases}`;
  }

  // 11. Rect * Sine (or Sine * Rect)
  if (
    (xParams.preset === 'rect' && hParams.preset === 'sine') ||
    (xParams.preset === 'sine' && hParams.preset === 'rect')
  ) {
    const isXRect = xParams.preset === 'rect';
    const rParams = isXRect ? xParams : hParams;
    const sParams = isXRect ? hParams : xParams;
    const a = rParams.shift - rParams.width / 2;
    const b = rParams.shift + rParams.width / 2;
    const c = sParams.shift - sParams.width / 2;
    const d = sParams.shift + sParams.width / 2;
    const fVal = sParams.frequency;
    const w0 = 2 * Math.PI * fVal;
    const t1 = a + c;
    const t2 = a + d;
    const t3 = b + c;
    const t4 = b + d;
    const tLeft = Math.min(t2, t3);
    const tRight = Math.max(t2, t3);
    const K = (rParams.amplitude * sParams.amplitude) / w0;
    const midAmp = ((2 * rParams.amplitude * sParams.amplitude) / w0) * Math.sin((w0 * rParams.width) / 2);
    const tc = rParams.shift + sParams.shift;

    return `y(t) = \\begin{cases} 
0, & t < ${fmtNum(t1)} \\\\ 
${fmtNum(K)} \\left[\\cos(${fmtNum(w0 * c)}) - \\cos\\big(${fmtNum(w0)}(${fmtShiftNoParen(a + sParams.shift)})\\big)\\right], & ${fmtNum(t1)} \\le t < ${fmtNum(tLeft)} \\\\ 
${fmtNum(midAmp)} \\sin\\big(${fmtNum(w0)}(${fmtShiftNoParen(tc)})\\big), & ${fmtNum(tLeft)} \\le t \\le ${fmtNum(tRight)} \\\\ 
${fmtNum(K)} \\left[\\cos\\big(${fmtNum(w0)}(${fmtShiftNoParen(b + sParams.shift)})\\big) - \\cos(${fmtNum(w0 * d)})\\right], & ${fmtNum(tRight)} < t \\le ${fmtNum(t4)} \\\\ 
0, & t > ${fmtNum(t4)} 
\\end{cases}`;
  }

  // 12. Sine * Exp-Decay
  if (xParams.preset === 'sine' && hParams.preset === 'exp-decay') {
    const a = t0x - Wx / 2;
    const b = t0x + Wx / 2;
    const t1 = a + t0h;
    const t2 = b + t0h;
    const w0 = 2 * Math.PI * fx;
    const denom = alpha * alpha + w0 * w0;
    const gain = (Ax * Ah) / denom;
    const cTail = evalContinuousConvolutionAtT(xParams, hParams, t2);

    return `y(t) = \\begin{cases} 
0, & t < ${fmtNum(t1)} \\\\ 
${fmtNum(gain)} \\Big[ ${fmtNum(alpha)} \\sin(${fmtNum(w0)} t) - ${fmtNum(w0)} \\cos(${fmtNum(w0)} t) + C_0 e^{-${fmtNum(alpha)}(${fmtShiftNoParen(t1)})} \\Big], & ${fmtNum(t1)} \\le t \\le ${fmtNum(t2)} \\\\ 
${fmtNum(cTail)} e^{-${fmtNum(alpha)}(${fmtShiftNoParen(t2)})}, & t > ${fmtNum(t2)} 
\\end{cases}`;
  }

  // 13. Double pulse presets
  if (xParams.preset === 'double') {
    const c1 = t0x - 0.32 * Wx;
    const c2 = t0x + 0.32 * Wx;
    const wLobe = 0.36 * Wx;
    const p1: ContinuousSignalParams = { ...xParams, preset: 'rect', shift: c1, width: wLobe };
    const p2: ContinuousSignalParams = { ...xParams, preset: 'rect', shift: c2, width: wLobe };
    const tMin1 = c1 + t0h - (wLobe + Wh) / 2;
    const tMax2 = c2 + t0h + (wLobe + Wh) / 2;

    return `y(t) = \\begin{cases} 
0, & t < ${fmtNum(tMin1)} \\\\ 
y_1(t) + y_2(t) \\quad \\text{with } y_k(t) = (\\text{rect}_{\\text{lobe } k} * h)(t), & ${fmtNum(tMin1)} \\le t \\le ${fmtNum(tMax2)} \\\\ 
0, & t > ${fmtNum(tMax2)} 
\\end{cases}`;
  }

  // 14. Sinc filter presets
  if (hParams.preset === 'sinc') {
    const tStart = t0x + t0h - (Wx + Wh) / 2;
    const tEnd = t0x + t0h + (Wx + Wh) / 2;
    if (xParams.preset === 'rect') {
      const a = t0x - Wx / 2;
      const b = t0x + Wx / 2;
      const scale = (Ax * Ah) / Math.PI;
      const wSinc = 2 * Math.PI * fh;
      return `y(t) = \\begin{cases} 
0, & t < ${fmtNum(tStart)} \\\\ 
${fmtNum(scale)} \\left[ \\operatorname{Si}\\big(${fmtNum(wSinc)}(${fmtShiftNoParen(a + t0h)})\\big) - \\operatorname{Si}\\big(${fmtNum(wSinc)}(${fmtShiftNoParen(b + t0h)})\\big) \\right], & ${fmtNum(tStart)} \\le t \\le ${fmtNum(tEnd)} \\\\ 
0, & t > ${fmtNum(tEnd)} 
\\end{cases}`;
    }
    return `y(t) = \\begin{cases} 
0, & |${fmtShiftNoParen(t0x + t0h)}| > ${fmtNum((Wx + Wh) / 2)} \\\\ 
\\int_{t - ${fmtNum(t0h + Wh / 2)}}^{t - ${fmtNum(t0h - Wh / 2)}} x(\\tau) \\cdot ${fmtNum(Ah)}\\operatorname{sinc}\\big(2 \\cdot ${fmtNum(fh)} (t - t_{0h} - \\tau)\\big) d\\tau, & \\text{Low-Pass Overlap} 
\\end{cases}`;
  }

  // 15. Custom & general input functions: exact support-bounded piecewise formulation
  const xMin =
    xParams.preset === 'exp-decay'
      ? xParams.shift
      : xParams.shift - xParams.width / 2;
  const xMax =
    xParams.preset === 'exp-decay'
      ? xParams.shift + xParams.width
      : xParams.shift + xParams.width / 2;

  const hMin =
    hParams.preset === 'exp-decay'
      ? hParams.shift
      : hParams.shift - hParams.width / 2;
  const hMax =
    hParams.preset === 'exp-decay'
      ? hParams.shift + hParams.width
      : hParams.shift + hParams.width / 2;

  const tStart = xMin + hMin;
  const tEnd = xMax + hMax;

  return `y(t) = \\begin{cases} 
0, & t < ${fmtNum(tStart)} \\\\ 
\\int_{\\max(${fmtNum(xMin)},\\; t - ${fmtNum(hMax)})}^{\\min(${fmtNum(xMax)},\\; t - ${fmtNum(hMin)})} x(\\tau)\\, h(t - \\tau)\\, d\\tau, & ${fmtNum(tStart)} \\le t \\le ${fmtNum(tEnd)} \\\\ 
0, & t > ${fmtNum(tEnd)} 
\\end{cases}`;
}

/**
 * Computes complete Continuous-Time Convolution dataset for plots and overlays.
 */
export function computeContinuousConvolution(
  xParams: ContinuousSignalParams,
  hParams: ContinuousSignalParams,
  tCurr: number
): ContinuousConvolutionData {
  const grid: number[] = new Array(CONT_PLOT_SAMPLES);
  const step = (CONT_MAX - CONT_MIN) / (CONT_PLOT_SAMPLES - 1);
  for (let i = 0; i < CONT_PLOT_SAMPLES; i++) {
    grid[i] = CONT_MIN + i * step;
  }

  const xIsImpulse = xParams.preset === 'impulse';
  const hIsImpulse = hParams.preset === 'impulse';

  const xVals = grid.map((tau) => evalContinuousOrdinary(xParams, tau));
  const hVals = grid.map((tau) => evalContinuousOrdinary(hParams, tau));
  const hShiftedVals = grid.map((tau) =>
    evalContinuousOrdinary(hParams, tCurr - tau)
  );
  const productVals = grid.map((_, idx) => xVals[idx]! * hShiftedVals[idx]!);

  const outputIsImpulse = xIsImpulse && hIsImpulse;
  const outputImpulseTime = xParams.shift + hParams.shift;
  const outputImpulseWeight = xParams.amplitude * hParams.amplitude;

  const yVals = outputIsImpulse
    ? new Array(CONT_PLOT_SAMPLES).fill(0)
    : grid.map((t) => evalContinuousConvolutionAtT(xParams, hParams, t));

  let yAtTCurr = 0;
  if (outputIsImpulse) {
    yAtTCurr =
      Math.abs(tCurr - outputImpulseTime) < 0.06 ? outputImpulseWeight : 0;
  } else {
    yAtTCurr = evalContinuousConvolutionAtT(xParams, hParams, tCurr);
  }

  // Sifted impulse visualization at current tCurr
  let siftedImpulse = { active: false, tauPos: 0, weight: 0 };
  if (xIsImpulse && !hIsImpulse) {
    const w =
      xParams.amplitude * evalContinuousOrdinary(hParams, tCurr - xParams.shift);
    siftedImpulse = {
      active: Math.abs(w) > 1e-5,
      tauPos: xParams.shift,
      weight: w,
    };
  } else if (!xIsImpulse && hIsImpulse) {
    const tauStar = tCurr - hParams.shift;
    const w = hParams.amplitude * evalContinuousOrdinary(xParams, tauStar);
    siftedImpulse = {
      active: Math.abs(w) > 1e-5,
      tauPos: tauStar,
      weight: w,
    };
  } else if (xIsImpulse && hIsImpulse) {
    const aligned = Math.abs(tCurr - outputImpulseTime) < 0.06;
    siftedImpulse = {
      active: aligned,
      tauPos: xParams.shift,
      weight: aligned ? outputImpulseWeight : 0,
    };
  }

  return {
    grid,
    xVals,
    hVals,
    hShiftedVals,
    productVals,
    yVals,
    yAtTCurr,
    outputIsImpulse,
    outputImpulseTime,
    outputImpulseWeight,
    siftedImpulse,
  };
}

/**
 * Evaluates a discrete-time signal at integer sample index k.
 */
export function evalDiscreteSignal(
  params: DiscreteSignalParams,
  k: number
): number {
  const { preset, amplitude: A, shift: n0, length: L, omega, decayRate } = params;
  const m = k - n0;

  if (preset === 'impulse') {
    return m === 0 ? A : 0;
  }

  if (preset === 'custom') {
    if (!params.expression || !params.expression.trim()) return 0;
    try {
      const fn = compileMathExpression(params.expression);
      if (!fn.valid) return 0;
      return A * fn.evalAt({ n: m, k: m, t: m });
    } catch {
      return 0;
    }
  }

  const len = Math.max(1, Math.round(L));

  if (preset === 'exp-decay') {
    if (m < 0 || m >= len) return 0;
    return A * Math.exp(-Math.max(0.05, decayRate) * m);
  }

  // Centered finite-length sequences around n0
  const start = -Math.floor((len - 1) / 2);
  const end = start + len - 1;
  if (m < start || m > end) return 0;

  const idxInWindow = m - start; // 0 .. len - 1

  switch (preset) {
    case 'rect':
      return A;

    case 'double': {
      if (len <= 2) return A;
      // Leave clean center zero sample(s) to create two distinct sample blocks
      const midLow = Math.floor((len - 1) / 2);
      const midHigh = Math.ceil((len - 1) / 2);
      if (idxInWindow === midLow || idxInWindow === midHigh) return 0;
      return A;
    }

    case 'triangle': {
      if (len === 1) return A;
      const center = (len - 1) / 2;
      const halfSpan = center + 1;
      return A * (1 - Math.abs(idxInWindow - center) / halfSpan);
    }

    case 'sine': {
      return A * Math.sin(omega * m);
    }

    case 'bipolar': {
      if (len === 1) return A;
      const mid = (len - 1) / 2;
      if (Math.abs(idxInWindow - mid) < 1e-6) return 0;
      return idxInWindow < mid ? A : -A;
    }

    default:
      return 0;
  }
}

/**
 * Computes exact discrete-time convolution sum y[n] = sum_{k} x[k] * h[n - k]
 * over integer indices k, n in [-12, +12].
 */
export function computeDiscreteConvolution(
  xParams: DiscreteSignalParams,
  hParams: DiscreteSignalParams,
  nCurr: number
): DiscreteConvolutionData {
  const indices: number[] = [];
  for (let i = DISC_MIN; i <= DISC_MAX; i++) {
    indices.push(i);
  }

  const xSeq = indices.map((k) => evalDiscreteSignal(xParams, k));
  const hSeq = indices.map((k) => evalDiscreteSignal(hParams, k));
  const hShiftedSeq = indices.map((k) => evalDiscreteSignal(hParams, nCurr - k));
  const productSeq = indices.map((_, idx) => xSeq[idx]! * hShiftedSeq[idx]!);

  const SUM_BOUND = 32;
  const evalY = (n: number): number => {
    let acc = 0;
    for (let k = -SUM_BOUND; k <= SUM_BOUND; k++) {
      const xv = evalDiscreteSignal(xParams, k);
      if (xv === 0) continue;
      const hv = evalDiscreteSignal(hParams, n - k);
      acc += xv * hv;
    }
    return acc;
  };

  const ySeq = indices.map((n) => evalY(n));
  const yAtNCurr = evalY(nCurr);

  return {
    indices,
    xSeq,
    hSeq,
    hShiftedSeq,
    productSeq,
    ySeq,
    yAtNCurr,
  };
}
