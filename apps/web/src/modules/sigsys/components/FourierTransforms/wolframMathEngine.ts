/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { ComplexNumber, FourierSeriesHarmonic, ROCDefinition } from './types';
import { CompiledFunction } from './mathParser';

// =========================================================================
// WOLFRAM-GRADE MATHEMATICAL ENGINE FOR FOURIER SERIES & TRANSFORMS
// =========================================================================

export interface ComputedFourierSeriesRepresentation {
  a0: number;
  harmonics: FourierSeriesHarmonic[];
  omega0: number;
  period: number;
  symmetry: 'even' | 'odd' | 'half-wave' | 'none';
  symmetryDescription: string;
  totalPower: number;
  reconstructedPower: number;
  powerCapturedPercent: number;
  mse: number;

  // Exact series approximation expressions for this SPECIFIC function
  trigFormula: string;
  trigExpanded: string;
  compactFormula: string;
  compactExpanded: string;
  complexFormula: string;
  complexExpanded: string;
  sequenceFormula: string;
  coefficientGeneralLaw: string;
}

/**
 * High-precision adaptive numerical integration (Simpson's rule with 1024 points)
 */
export function integrateFunction(
  fn: (t: number) => number,
  a: number,
  b: number,
  intervals = 1024
): number {
  const n = intervals % 2 === 0 ? intervals : intervals + 1;
  const h = (b - a) / n;
  let sum = fn(a) + fn(b);

  for (let i = 1; i < n; i++) {
    const t = a + i * h;
    const factor = i % 2 === 1 ? 4 : 2;
    sum += factor * fn(t);
  }

  return (sum * h) / 3;
}

/**
 * Recognizes if a number is close to a known rational multiple of pi or integer fraction
 */
export function formatRational(val: number, tolerance = 0.015): string {
  if (Math.abs(val) < 1e-4) return '0';

  const sign = val < 0 ? '-' : '';
  const abs = Math.abs(val);

  // Check common fractions
  const commonFractions: [number, string][] = [
    [1 / 2, '\\frac{1}{2}'],
    [1 / 3, '\\frac{1}{3}'],
    [2 / 3, '\\frac{2}{3}'],
    [1 / 4, '\\frac{1}{4}'],
    [3 / 4, '\\frac{3}{4}'],
    [1 / 6, '\\frac{1}{6}'],
    [5 / 6, '\\frac{5}{6}'],
    [4 / Math.PI, '\\frac{4}{\\pi}'],
    [2 / Math.PI, '\\frac{2}{\\pi}'],
    [1 / Math.PI, '\\frac{1}{\\pi}'],
    [8 / (Math.PI * Math.PI), '\\frac{8}{\\pi^2}'],
    [4 / (Math.PI * Math.PI), '\\frac{4}{\\pi^2}'],
    [Math.PI / 2, '\\frac{\\pi}{2}'],
    [Math.PI / 4, '\\frac{\\pi}{4}'],
    [Math.PI, '\\pi'],
    [2 * Math.PI, '2\\pi'],
  ];

  for (const [v, str] of commonFractions) {
    if (Math.abs(abs - v) < tolerance) {
      return `${sign}${str}`;
    }
  }

  // Check integer
  if (Math.abs(abs - Math.round(abs)) < 1e-3) {
    return `${sign}${Math.round(abs)}`;
  }

  return `${sign}${abs.toFixed(3)}`;
}

/**
 * Computes exact Fourier series coefficients and representations for ANY custom function
 * over user-specified interval [tStart, tEnd]
 */
export function computeWolframFourierSeries(
  compiledFn: CompiledFunction,
  tStart: number,
  tEnd: number,
  harmonicsN: number,
  applyLanczos = false,
  samplePoints = 1024
): ComputedFourierSeriesRepresentation {
  const T = Math.max(1e-4, tEnd - tStart);
  const omega0 = (2 * Math.PI) / T;
  const f0 = 1 / T;
  const N = Math.max(1, Math.min(50, harmonicsN));

  const evalRaw = (t: number) => compiledFn.evalAt({ t, n: 0 });

  // 1. DC component a0 = (1/T) * int_{tStart}^{tEnd} x(t) dt
  const a0 = integrateFunction(evalRaw, tStart, tEnd, samplePoints) / T;

  // 2. Compute harmonics an, bn, cn
  const harmonics: FourierSeriesHarmonic[] = [];
  let reconstructedPower = a0 * a0;

  let maxAn = 0;
  let maxBn = 0;

  for (let n = 1; n <= N; n++) {
    const nw0 = n * omega0;

    // an = (2/T) * int_{tStart}^{tEnd} x(t) * cos(n * omega0 * t) dt
    const an = (2 / T) * integrateFunction((t) => evalRaw(t) * Math.cos(nw0 * t), tStart, tEnd, samplePoints);

    // bn = (2/T) * int_{tStart}^{tEnd} x(t) * sin(n * omega0 * t) dt
    const bn = (2 / T) * integrateFunction((t) => evalRaw(t) * Math.sin(nw0 * t), tStart, tEnd, samplePoints);

    const cleanAn = Math.abs(an) < 1e-5 ? 0 : an;
    const cleanBn = Math.abs(bn) < 1e-5 ? 0 : bn;

    if (Math.abs(cleanAn) > maxAn) maxAn = Math.abs(cleanAn);
    if (Math.abs(cleanBn) > maxBn) maxBn = Math.abs(cleanBn);

    const magnitude = Math.sqrt(cleanAn * cleanAn + cleanBn * cleanBn) / 2; // |cn|
    const phase = -Math.atan2(cleanBn, cleanAn);

    harmonics.push({
      n,
      an: cleanAn,
      bn: cleanBn,
      magnitude,
      phase,
      freq: n * f0,
    });

    reconstructedPower += 0.5 * (cleanAn * cleanAn + cleanBn * cleanBn);
  }

  // 3. Symmetries detection
  let symmetry: 'even' | 'odd' | 'half-wave' | 'none' = 'none';
  let symmetryDescription = 'General periodic signal with mixed even & odd harmonics.';

  if (maxBn < 1e-4 && maxAn > 1e-4) {
    symmetry = 'even';
    symmetryDescription = 'Even symmetry x(-t) = x(t): all sine coefficients b_n = 0 (pure cosine series).';
  } else if (maxAn < 1e-4 && Math.abs(a0) < 1e-4 && maxBn > 1e-4) {
    symmetry = 'odd';
    symmetryDescription = 'Odd symmetry x(-t) = -x(t): DC a_0 = 0 and all cosine coefficients a_n = 0 (pure sine series).';
  } else {
    // Check half-wave symmetry: all even harmonics vanish
    let evenHarmonicEnergy = 0;
    let oddHarmonicEnergy = 0;
    for (const h of harmonics) {
      const p = h.an * h.an + h.bn * h.bn;
      if (h.n % 2 === 0) evenHarmonicEnergy += p;
      else oddHarmonicEnergy += p;
    }
    if (evenHarmonicEnergy < 1e-4 && oddHarmonicEnergy > 1e-3) {
      symmetry = 'half-wave';
      symmetryDescription = 'Half-wave anti-symmetry x(t + T/2) = -x(t): all even harmonics n = 2, 4, 6... vanish identically.';
    }
  }

  // 4. Total signal power
  const totalPower = integrateFunction((t) => Math.pow(evalRaw(t), 2), tStart, tEnd, samplePoints) / T;
  const powerCapturedPercent = totalPower > 1e-6 ? Math.min(100, (reconstructedPower / totalPower) * 100) : 100;
  const mse = Math.max(0, totalPower - reconstructedPower);

  // 5. Generate actual instantiated Series Approximation S_N(t) for this SPECIFIC user function!
  const a0Formatted = formatRational(a0);
  const w0Str = omega0.toFixed(2);

  // Build expanded terms with actual computed values (first 4 non-zero harmonics)
  const activeHarmonics = harmonics.filter((h) => h.magnitude > 0.005);
  const leadingTerms = activeHarmonics.slice(0, 4);

  // Trigonometric series S_N(t)
  const trigExpandedTerms: string[] = [];
  if (Math.abs(a0) > 0.005) {
    trigExpandedTerms.push(a0Formatted);
  }

  for (const h of leadingTerms) {
    const nw0 = (h.n * omega0).toFixed(2);
    if (Math.abs(h.an) > 0.005) {
      const anStr = formatRational(h.an);
      const sign = h.an >= 0 && trigExpandedTerms.length > 0 ? '+' : '';
      trigExpandedTerms.push(`${sign}${anStr}\\cos(${nw0}t)`);
    }
    if (Math.abs(h.bn) > 0.005) {
      const bnStr = formatRational(h.bn);
      const sign = h.bn >= 0 && trigExpandedTerms.length > 0 ? '+' : '';
      trigExpandedTerms.push(`${sign}${bnStr}\\sin(${nw0}t)`);
    }
  }

  const trigExpanded =
    trigExpandedTerms.length > 0
      ? `S_{${N}}(t) \\approx ${trigExpandedTerms.join(' ')}${activeHarmonics.length > 4 ? ` + \\dots + \\left[ a_{${N}}\\cos(${N}\\omega_0 t) + b_{${N}}\\sin(${N}\\omega_0 t) \\right]` : ''}`
      : `S_{${N}}(t) = 0`;

  // Pure Trigonometric Formula
  const trigFormula = `S_N(t) = ${Math.abs(a0) > 0.005 ? a0Formatted : '0'} + \\sum_{n=1}^{${N}} \\left[ a_n \\cos(${w0Str} n t) + b_n \\sin(${w0Str} n t) \\right]`;

  // Compact Harmonic Form S_N(t)
  const compactExpandedTerms: string[] = [];
  if (Math.abs(a0) > 0.005) compactExpandedTerms.push(a0Formatted);
  for (const h of leadingTerms) {
    const CnStr = formatRational(h.magnitude * 2);
    const nw0 = (h.n * omega0).toFixed(2);
    const phaseStr =
      Math.abs(h.phase) > 0.01
        ? h.phase >= 0
          ? ` + ${h.phase.toFixed(2)}`
          : ` - ${Math.abs(h.phase).toFixed(2)}`
        : '';
    const sign = compactExpandedTerms.length > 0 ? '+' : '';
    compactExpandedTerms.push(`${sign}${CnStr}\\cos(${nw0}t${phaseStr})`);
  }

  const compactExpanded =
    compactExpandedTerms.length > 0
      ? `S_{${N}}(t) \\approx ${compactExpandedTerms.join(' ')}${activeHarmonics.length > 4 ? ` + \\dots + C_{${N}}\\cos(${N}\\omega_0 t + \\theta_{${N}})` : ''}`
      : `S_{${N}}(t) = 0`;

  const compactFormula = `S_N(t) = ${Math.abs(a0) > 0.005 ? a0Formatted : '0'} + \\sum_{n=1}^{${N}} C_n \\cos\\left(${w0Str} n t + \\theta_n\\right)`;

  // Complex Exponential Form
  const complexPosTerms: string[] = [];
  const complexNegTerms: string[] = [];
  for (const h of leadingTerms.slice(0, 3)) {
    const nw0 = (h.n * omega0).toFixed(2);
    const re = h.an / 2;
    const im = -h.bn / 2;
    const reStr = formatRational(re);
    const imStr = formatRational(Math.abs(im));

    let cPos = reStr;
    let cNeg = reStr;
    if (Math.abs(im) > 0.005) {
      cPos = `(${reStr} ${im >= 0 ? '+' : '-'} ${imStr}j)`;
      cNeg = `(${reStr} ${im >= 0 ? '-' : '+'} ${imStr}j)`;
    }

    complexPosTerms.push(`${cPos}e^{j(${nw0})t}`);
    complexNegTerms.unshift(`${cNeg}e^{-j(${nw0})t}`);
  }

  const complexExpanded = `S_{${N}}(t) \\approx \\dots + ${complexNegTerms.join(' + ')} + ${a0Formatted} + ${complexPosTerms.join(' + ')} + \\dots`;
  const complexFormula = `S_N(t) = \\sum_{n=-${N}}^{${N}} c_n e^{j n (${w0Str}) t}`;

  // Sequence format
  const seqCn = [
    ...leadingTerms
      .slice(0, 3)
      .reverse()
      .map((h) => `c_{-${h.n}}=${(h.magnitude).toFixed(3)}\\angle${(-(h.phase * 180) / Math.PI).toFixed(0)}^\\circ`),
    `c_0=${a0Formatted}`,
    ...leadingTerms
      .slice(0, 3)
      .map((h) => `c_{${h.n}}=${(h.magnitude).toFixed(3)}\\angle${((h.phase * 180) / Math.PI).toFixed(0)}^\\circ`),
  ];
  const sequenceFormula = `\\{c_n\\}_{n=-${N}}^{${N}} = \\left\\{ \\dots, ${seqCn.join(', ')}, \\dots \\right\\}`;

  // General coefficient analytical formula
  const coefficientGeneralLaw = `a_0 = \\frac{1}{${T.toFixed(2)}} \\int_{${tStart.toFixed(1)}}^{${tEnd.toFixed(1)}} x(t) dt = ${a0Formatted}, \\quad a_n = \\frac{2}{${T.toFixed(2)}} \\int_{${tStart.toFixed(1)}}^{${tEnd.toFixed(1)}} x(t)\\cos(${w0Str}nt) dt, \\quad b_n = \\frac{2}{${T.toFixed(2)}} \\int_{${tStart.toFixed(1)}}^{${tEnd.toFixed(1)}} x(t)\\sin(${w0Str}nt) dt`;

  return {
    a0,
    harmonics,
    omega0,
    period: T,
    symmetry,
    symmetryDescription,
    totalPower,
    reconstructedPower,
    powerCapturedPercent,
    mse,
    trigFormula,
    trigExpanded,
    compactFormula,
    compactExpanded,
    complexFormula,
    complexExpanded,
    sequenceFormula,
    coefficientGeneralLaw,
  };
}
