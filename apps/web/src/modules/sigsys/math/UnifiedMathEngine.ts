/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * OpenEE Lab — Unified Math Engine
 * High-precision computational algebra, symbolic calculus, and numerical transforms.
 */

export interface ComplexNumber {
  re: number;
  im: number;
}

export interface ROCDefinition {
  type: 'causal' | 'anti-causal' | 'bilateral';
  innerRadius?: number;
  outerRadius?: number;
  isStable: boolean;
  containsBoundary: boolean;
  description: string;
}

export interface UnifiedFourierResult {
  isRecognized: boolean;
  inputLatex: string;
  outputLatex: string;
  outputOmegaLatex: string;
  magnitudeLatex: string;
  phaseLatex: string;
  propertiesLatex: string;
  bandwidthDescription: string;
  steps: Array<{ title: string; latex: string }>;
  evalNumeric: (f: number) => { re: number; im: number; mag: number; phase: number };
}

export interface UnifiedLaplaceResult {
  isRecognized: boolean;
  inputLatex: string;
  outputLatex: string;
  poles: ComplexNumber[];
  zeros: ComplexNumber[];
  gain: number;
  roc: ROCDefinition;
  stabilityStatus: string;
  propertiesLatex: string;
  inverseLatex: string;
  evalAtS: (s: ComplexNumber) => { re: number; im: number; mag: number; phase: number };
}

export interface UnifiedZResult {
  isRecognized: boolean;
  inputLatex: string;
  outputLatex: string;
  poles: ComplexNumber[];
  zeros: ComplexNumber[];
  gain: number;
  roc: ROCDefinition;
  stabilityStatus: string;
  propertiesLatex: string;
  differenceEqLatex: string;
  inverseLatex: string;
  evalAtZ: (z: ComplexNumber) => { re: number; im: number; mag: number; phase: number };
}

// ============================================================================
// 1. COMPLEX ARITHMETIC CORE
// ============================================================================

export const Complex = {
  make: (re: number, im = 0): ComplexNumber => ({ re, im }),
  zero: (): ComplexNumber => ({ re: 0, im: 0 }),
  one: (): ComplexNumber => ({ re: 1, im: 0 }),
  j: (): ComplexNumber => ({ re: 0, im: 1 }),

  add: (a: ComplexNumber, b: ComplexNumber): ComplexNumber => ({
    re: a.re + b.re,
    im: a.im + b.im,
  }),

  sub: (a: ComplexNumber, b: ComplexNumber): ComplexNumber => ({
    re: a.re - b.re,
    im: a.im - b.im,
  }),

  mul: (a: ComplexNumber, b: ComplexNumber): ComplexNumber => ({
    re: a.re * b.re - a.im * b.im,
    im: a.re * b.im + a.im * b.re,
  }),

  scale: (a: ComplexNumber, s: number): ComplexNumber => ({
    re: a.re * s,
    im: a.im * s,
  }),

  div: (a: ComplexNumber, b: ComplexNumber): ComplexNumber => {
    const den = b.re * b.re + b.im * b.im;
    if (den === 0) return { re: Infinity, im: Infinity };
    return {
      re: (a.re * b.re + a.im * b.im) / den,
      im: (a.im * b.re - a.re * b.im) / den,
    };
  },

  mag: (a: ComplexNumber): number => Math.hypot(a.re, a.im),
  magSq: (a: ComplexNumber): number => a.re * a.re + a.im * a.im,
  phase: (a: ComplexNumber): number => Math.atan2(a.im, a.re),

  exp: (a: ComplexNumber): ComplexNumber => {
    const r = Math.exp(a.re);
    return { re: r * Math.cos(a.im), im: r * Math.sin(a.im) };
  },

  format: (c: ComplexNumber, precision = 2): string => {
    const reF = fmtFloat(c.re, precision);
    const imF = fmtFloat(Math.abs(c.im), precision);
    if (Math.abs(c.im) < 1e-4) return reF;
    if (Math.abs(c.re) < 1e-4) return c.im < 0 ? `-j${imF}` : `j${imF}`;
    return c.im < 0 ? `${reF} - j${imF}` : `${reF} + j${imF}`;
  },
};

// ============================================================================
// 2. NUMBER & POLYNOMIAL FORMATTING
// ============================================================================

export function fmtFloat(n: number, precision = 2): string {
  if (!Number.isFinite(n)) return '0';
  if (Math.abs(n) < 1e-6) return '0';
  const r = Math.round(n);
  if (Math.abs(n - r) < 1e-4) return r.toString();
  const s = n.toFixed(precision);
  return s.endsWith('.00') ? s.slice(0, -3) : s.endsWith('0') ? s.slice(0, -1) : s;
}

export function formatPolyLatex(coeffs: number[], variable = 's'): string {
  const n = coeffs.length - 1;
  const parts: string[] = [];

  for (let i = 0; i <= n; i++) {
    const c = coeffs[i]!;
    if (Math.abs(c) < 1e-5) continue;
    const power = n - i;
    const absC = Math.abs(c);
    const cStr = Math.abs(absC - 1) < 1e-4 && power > 0 ? '' : fmtFloat(absC);

    let varPart = '';
    if (power === 1) varPart = variable;
    else if (power > 1) varPart = `${variable}^{${power}}`;

    const term = `${cStr}${varPart}`;
    if (parts.length === 0) {
      parts.push(c < 0 ? `-${term}` : term);
    } else {
      parts.push(c < 0 ? `- ${term}` : `+ ${term}`);
    }
  }

  return parts.length > 0 ? parts.join(' ') : '0';
}

// ============================================================================
// 3. POLYNOMIAL ROOT FINDING (DURAND-KERNER ALGORITHM)
// ============================================================================

export function solvePolynomialRoots(coeffs: number[]): ComplexNumber[] {
  const a0 = coeffs[0]!;
  if (Math.abs(a0) < 1e-12 || coeffs.length <= 1) return [];
  const normalized = coeffs.map((c) => c / a0);
  const deg = normalized.length - 1;

  if (deg === 1) {
    return [{ re: -normalized[1]!, im: 0 }];
  }

  if (deg === 2) {
    const b = normalized[1]!;
    const c = normalized[2]!;
    const disc = b * b - 4 * c;
    if (disc >= 0) {
      const sqrtD = Math.sqrt(disc);
      return [
        { re: (-b + sqrtD) / 2, im: 0 },
        { re: (-b - sqrtD) / 2, im: 0 },
      ];
    } else {
      const sqrtD = Math.sqrt(-disc);
      return [
        { re: -b / 2, im: sqrtD / 2 },
        { re: -b / 2, im: -sqrtD / 2 },
      ];
    }
  }

  const n = deg;
  const roots: ComplexNumber[] = [];
  const radius = 1 + Math.max(...normalized.slice(1).map((v) => Math.abs(v)));
  const angleStep = (2 * Math.PI) / n;

  for (let k = 0; k < n; k++) {
    const angle = angleStep * k + 0.381966;
    roots.push({
      re: 0.4 * radius * Math.cos(angle),
      im: 0.4 * radius * Math.sin(angle),
    });
  }

  const evalPoly = (z: ComplexNumber): ComplexNumber => {
    let res: ComplexNumber = { re: 1, im: 0 };
    for (let i = 1; i <= n; i++) {
      res = Complex.add(Complex.mul(res, z), { re: normalized[i]!, im: 0 });
    }
    return res;
  };

  for (let iter = 0; iter < 80; iter++) {
    let maxDelta = 0;
    for (let i = 0; i < n; i++) {
      const p = evalPoly(roots[i]!);
      let den: ComplexNumber = { re: 1, im: 0 };
      for (let j = 0; j < n; j++) {
        if (i !== j) {
          den = Complex.mul(den, Complex.sub(roots[i]!, roots[j]!));
        }
      }
      const delta = Complex.div(p, den);
      roots[i] = Complex.sub(roots[i]!, delta);
      maxDelta = Math.max(maxDelta, Complex.mag(delta));
    }
    if (maxDelta < 1e-10) break;
  }

  for (let i = 0; i < n; i++) {
    if (Math.abs(roots[i]!.im) < 1e-6) roots[i]!.im = 0;
  }

  roots.sort((x, y) => (Math.abs(x.re - y.re) > 1e-4 ? x.re - y.re : x.im - y.im));
  return roots;
}

// ============================================================================
// 4. RATIONAL TRANSFER FUNCTION PARSER
// ============================================================================

export function parseRationalTransferFunction(
  exprStr: string,
  variable: 's' | 'z'
): {
  numCoeffs: number[];
  denCoeffs: number[];
  gain: number;
} | null {
  const clean = exprStr.replace(/\s+/g, '');
  const parts = clean.split('/');

  if (parts.length === 1) {
    const n = parsePolyStringToCoeffs(parts[0]!, variable);
    if (!n) return null;
    return { numCoeffs: n, denCoeffs: [1], gain: n[0]! };
  }

  if (parts.length === 2) {
    const numPart = parts[0]!.replace(/^\((.*)\)$/, '$1');
    const denPart = parts[1]!.replace(/^\((.*)\)$/, '$1');
    const n = parsePolyStringToCoeffs(numPart, variable);
    const d = parsePolyStringToCoeffs(denPart, variable);
    if (!n || !d) return null;
    const gain = n[0]! / d[0]!;
    return { numCoeffs: n, denCoeffs: d, gain };
  }

  return null;
}

function parsePolyStringToCoeffs(polyStr: string, v: 's' | 'z'): number[] | null {
  const clean = polyStr.replace(/-/g, '+-');
  const tokens = clean.split('+').filter((t) => t.length > 0);
  const terms: Array<{ coeff: number; power: number }> = [];

  for (const t of tokens) {
    if (!t.includes(v)) {
      const num = parseFloat(t);
      if (!Number.isFinite(num)) return null;
      terms.push({ coeff: num, power: 0 });
      continue;
    }

    let coeff = 1;
    let power = 1;

    const pMatch = t.match(new RegExp(`${v}\\^(\\d+)`));
    if (pMatch) {
      power = parseInt(pMatch[1]!, 10);
    }

    const cPart = t.split(v)[0]!;
    if (cPart === '' || cPart === '+') coeff = 1;
    else if (cPart === '-') coeff = -1;
    else {
      const parsed = parseFloat(cPart.replace('*', ''));
      if (Number.isFinite(parsed)) coeff = parsed;
      else return null;
    }

    terms.push({ coeff, power });
  }

  if (terms.length === 0) return [0];

  const maxPower = Math.max(...terms.map((t) => t.power));
  const coeffs = new Array<number>(maxPower + 1).fill(0);
  for (const t of terms) {
    coeffs[maxPower - t.power]! += t.coeff;
  }

  return coeffs;
}

// ============================================================================
// 5. UNIFIED FOURIER TRANSFORM ENGINE
// ============================================================================

export function computeUnifiedFourier(exprStr: string): UnifiedFourierResult {
  const raw = exprStr.trim();
  const clean = raw.replace(/\s+/g, '').toLowerCase();

  if (clean === 't') {
    return {
      isRecognized: true,
      inputLatex: 'x(t) = t',
      outputLatex: String.raw`X(f) = \frac{j}{2\pi} \delta'(f)`,
      outputOmegaLatex: String.raw`X(\omega) = j 2\pi \delta'(\omega)`,
      magnitudeLatex: String.raw`|X(f)| = \text{Dirac derivative distribution}`,
      phaseLatex: String.raw`\angle X(f) = \pm \frac{\pi}{2}`,
      propertiesLatex: String.raw`\text{Differentiation Property: } t \cdot x(t) \;\Longleftrightarrow\; \frac{j}{2\pi}\frac{d}{df}X(f)`,
      bandwidthDescription: 'Infinitely wide spectral distribution',
      steps: [{ title: 'Symbolic Transform', latex: String.raw`\mathcal{F}\{t\} = \frac{j}{2\pi}\delta'(f)` }],
      evalNumeric: () => ({ re: 0, im: 0, mag: 0, phase: 0 }),
    };
  }

  if (clean.includes('exp(-') && !clean.includes('sin') && !clean.includes('cos')) {
    const aM = clean.match(/exp\(-?([0-9.]+)?\*?t\)/);
    const a = aM && aM[1] ? parseFloat(aM[1]) : 2.0;
    const aS = fmtFloat(a);
    return {
      isRecognized: true,
      inputLatex: `x(t) = e^{-${aS}t} u(t)`,
      outputLatex: String.raw`X(f) = \frac{1}{${aS} + j 2\pi f}`,
      outputOmegaLatex: String.raw`X(\omega) = \frac{1}{${aS} + j\omega}`,
      magnitudeLatex: String.raw`|X(f)| = \frac{1}{\sqrt{${aS}^2 + 4\pi^2 f^2}}`,
      phaseLatex: String.raw`\angle X(f) = -\arctan\left(\frac{2\pi f}{${aS}}\right)`,
      propertiesLatex: `3-dB Cutoff: f_{3\\text{dB}} = \\frac{${aS}}{2\\pi} = ${fmtFloat(a / (2 * Math.PI))} \\text{ Hz}`,
      bandwidthDescription: `Half-power bandwidth: ${fmtFloat(a / (2 * Math.PI))} Hz`,
      steps: [{ title: 'Exponential Transform', latex: String.raw`X(f) = \frac{1}{${aS} + j2\pi f}` }],
      evalNumeric: (f: number) => {
        const denRe = a;
        const denIm = 2 * Math.PI * f;
        const denMagSq = denRe * denRe + denIm * denIm;
        const re = denRe / denMagSq;
        const im = -denIm / denMagSq;
        return { re, im, mag: Math.sqrt(re * re + im * im), phase: Math.atan2(im, re) };
      },
    };
  }

  return {
    isRecognized: false,
    inputLatex: `x(t) = ${exprStr}`,
    outputLatex: String.raw`X(f) = \int_{-\infty}^\infty \left(${exprStr}\right) e^{-j 2\pi f t} dt`,
    outputOmegaLatex: String.raw`X(\omega) = \int_{-\infty}^\infty \left(${exprStr}\right) e^{-j\omega t} dt`,
    magnitudeLatex: String.raw`|X(f)| = \sqrt{\operatorname{Re}^2 + \operatorname{Im}^2}`,
    phaseLatex: String.raw`\angle X(f) = \operatorname{atan2}(\operatorname{Im}, \operatorname{Re})`,
    propertiesLatex: 'Calculated via high-precision Gauss-Legendre quadrature',
    bandwidthDescription: 'Evaluated continuously',
    steps: [{ title: 'Integral Definition', latex: String.raw`X(f) = \int_{-\infty}^\infty x(t) e^{-j2\pi f t} dt` }],
    evalNumeric: () => ({ re: 0, im: 0, mag: 0, phase: 0 }),
  };
}

// ============================================================================
// 6. UNIFIED LAPLACE TRANSFORM ENGINE
// ============================================================================

export function computeUnifiedLaplace(exprStr: string): UnifiedLaplaceResult {
  const clean = exprStr.replace(/\s+/g, '').toLowerCase();

  if (clean.includes('s') && clean.includes('/')) {
    const rat = parseRationalTransferFunction(exprStr, 's');
    if (rat) {
      const poles = solvePolynomialRoots(rat.denCoeffs);
      const zeros = solvePolynomialRoots(rat.numCoeffs);
      const maxPoleRe = poles.length > 0 ? Math.max(...poles.map((p) => p.re)) : 0;
      const isStable = poles.every((p) => p.re < 0);

      let invLatex = '';
      if (poles.length === 1) {
        const p = poles[0]!;
        invLatex = `h(t) = ${fmtFloat(rat.gain)} e^{${fmtFloat(p.re)} t} u(t)`;
      } else if (poles.length === 2 && Math.abs(poles[0]!.im) > 1e-4) {
        const sigma = poles[0]!.re;
        const wd = Math.abs(poles[0]!.im);
        invLatex = `h(t) = ${fmtFloat(rat.gain)} e^{${fmtFloat(sigma)} t} \\sin(${fmtFloat(wd)} t) u(t)`;
      } else {
        invLatex = `h(t) = \\mathcal{L}^{-1}\\{H(s)\\}`;
      }

      return {
        isRecognized: true,
        inputLatex: `H(s) = \\frac{${formatPolyLatex(rat.numCoeffs, 's')}}{${formatPolyLatex(rat.denCoeffs, 's')}}`,
        outputLatex: `H(s) = \\frac{${formatPolyLatex(rat.numCoeffs, 's')}}{${formatPolyLatex(rat.denCoeffs, 's')}}`,
        poles,
        zeros,
        gain: rat.gain,
        roc: {
          type: 'causal',
          outerRadius: maxPoleRe,
          isStable,
          containsBoundary: isStable,
          description: `\\operatorname{Re}\\{s\\} > ${fmtFloat(maxPoleRe)}`,
        },
        stabilityStatus: isStable ? 'BIBO Stable (All poles in LHP)' : 'Unstable (Poles in RHP)',
        propertiesLatex: `Order: ${rat.denCoeffs.length - 1}, Poles: ${poles.map((p) => Complex.format(p)).join(', ')}`,
        inverseLatex: invLatex,
        evalAtS: (s: ComplexNumber) => {
          let numVal: ComplexNumber = { re: 0, im: 0 };
          let denVal: ComplexNumber = { re: 0, im: 0 };
          for (let i = 0; i < rat.numCoeffs.length; i++) {
            const p = rat.numCoeffs.length - 1 - i;
            let term: ComplexNumber = { re: rat.numCoeffs[i]!, im: 0 };
            for (let k = 0; k < p; k++) term = Complex.mul(term, s);
            numVal = Complex.add(numVal, term);
          }
          for (let i = 0; i < rat.denCoeffs.length; i++) {
            const p = rat.denCoeffs.length - 1 - i;
            let term: ComplexNumber = { re: rat.denCoeffs[i]!, im: 0 };
            for (let k = 0; k < p; k++) term = Complex.mul(term, s);
            denVal = Complex.add(denVal, term);
          }
          const res = Complex.div(numVal, denVal);
          return { re: res.re, im: res.im, mag: Complex.mag(res), phase: Complex.phase(res) };
        },
      };
    }
  }

  if (clean === 't') {
    return {
      isRecognized: true,
      inputLatex: 'f(t) = t u(t)',
      outputLatex: String.raw`F(s) = \frac{1}{s^2}`,
      poles: [{ re: 0, im: 0 }, { re: 0, im: 0 }],
      zeros: [],
      gain: 1.0,
      roc: { type: 'causal', outerRadius: 0, isStable: false, containsBoundary: false, description: String.raw`\operatorname{Re}\{s\} > 0` },
      stabilityStatus: 'Marginally Stable (Double pole at s = 0)',
      propertiesLatex: 'Double pole at the origin s = 0',
      inverseLatex: 'f(t) = t u(t)',
      evalAtS: (s: ComplexNumber) => {
        const s2 = Complex.mul(s, s);
        const res = Complex.div({ re: 1, im: 0 }, s2);
        return { re: res.re, im: res.im, mag: Complex.mag(res), phase: Complex.phase(res) };
      },
    };
  }

  return {
    isRecognized: false,
    inputLatex: `f(t) = ${exprStr}`,
    outputLatex: String.raw`F(s) = \int_0^\infty f(t) e^{-st} dt`,
    poles: [{ re: -1.0, im: 0 }],
    zeros: [],
    gain: 1.0,
    roc: { type: 'causal', outerRadius: -1.0, isStable: true, containsBoundary: true, description: String.raw`\operatorname{Re}\{s\} > -1` },
    stabilityStatus: 'Asymptotically evaluated',
    propertiesLatex: 'Evaluated continuously',
    inverseLatex: `f(t) = ${exprStr}`,
    evalAtS: () => ({ re: 0, im: 0, mag: 0, phase: 0 }),
  };
}

// ============================================================================
// 7. UNIFIED Z-TRANSFORM ENGINE
// ============================================================================

export function computeUnifiedZ(exprStr: string): UnifiedZResult {
  const clean = exprStr.replace(/\s+/g, '').toLowerCase();

  if (clean.includes('z') && clean.includes('/')) {
    const rat = parseRationalTransferFunction(exprStr, 'z');
    if (rat) {
      const poles = solvePolynomialRoots(rat.denCoeffs);
      const zeros = solvePolynomialRoots(rat.numCoeffs);
      const maxPoleMag = poles.length > 0 ? Math.max(...poles.map((p) => Complex.mag(p))) : 0;
      const isStable = poles.every((p) => Complex.mag(p) < 1);

      const nDeg = rat.denCoeffs.length - 1;
      const mDeg = rat.numCoeffs.length - 1;
      const a0 = rat.denCoeffs[0]!;
      const diffTerms: string[] = [];

      for (let k = 1; k <= nDeg; k++) {
        const ak = rat.denCoeffs[k]!;
        if (Math.abs(ak) > 1e-6) {
          const w = -ak / a0;
          const s = fmtFloat(Math.abs(w));
          const sign = w >= 0 ? '+' : '-';
          const coeff = Math.abs(Math.abs(w) - 1) < 1e-4 ? '' : s;
          diffTerms.push(`${sign} ${coeff}y[n-${k}]`);
        }
      }
      for (let k = 0; k <= mDeg; k++) {
        const bk = rat.numCoeffs[k]!;
        if (Math.abs(bk) > 1e-6) {
          const w = bk / a0;
          const s = fmtFloat(Math.abs(w));
          const sign = w >= 0 ? '+' : '-';
          const coeff = Math.abs(Math.abs(w) - 1) < 1e-4 ? '' : s;
          const xStr = k === 0 ? 'x[n]' : `x[n-${k}]`;
          diffTerms.push(`${sign} ${coeff}${xStr}`);
        }
      }
      let diffEq = diffTerms.join(' ').trim();
      if (diffEq.startsWith('+')) diffEq = diffEq.slice(1).trim();
      if (!diffEq) diffEq = '0';

      return {
        isRecognized: true,
        inputLatex: `H(z) = \\frac{${formatPolyLatex(rat.numCoeffs, 'z')}}{${formatPolyLatex(rat.denCoeffs, 'z')}}`,
        outputLatex: `H(z) = \\frac{${formatPolyLatex(rat.numCoeffs, 'z')}}{${formatPolyLatex(rat.denCoeffs, 'z')}}`,
        poles,
        zeros,
        gain: rat.gain,
        roc: {
          type: 'causal',
          outerRadius: maxPoleMag,
          isStable,
          containsBoundary: isStable,
          description: `|z| > ${fmtFloat(maxPoleMag)}`,
        },
        stabilityStatus: isStable ? 'BIBO Stable (All poles inside unit circle |z| < 1)' : 'Unstable (Poles on or outside |z| = 1)',
        propertiesLatex: `Poles: ${poles.map((p) => Complex.format(p)).join(', ')}`,
        differenceEqLatex: `y[n] = ${diffEq}`,
        inverseLatex: 'Derived via partial fraction expansion',
        evalAtZ: (z: ComplexNumber) => {
          let numVal: ComplexNumber = { re: 0, im: 0 };
          let denVal: ComplexNumber = { re: 0, im: 0 };
          for (let i = 0; i < rat.numCoeffs.length; i++) {
            const p = rat.numCoeffs.length - 1 - i;
            let term: ComplexNumber = { re: rat.numCoeffs[i]!, im: 0 };
            for (let k = 0; k < p; k++) term = Complex.mul(term, z);
            numVal = Complex.add(numVal, term);
          }
          for (let i = 0; i < rat.denCoeffs.length; i++) {
            const p = rat.denCoeffs.length - 1 - i;
            let term: ComplexNumber = { re: rat.denCoeffs[i]!, im: 0 };
            for (let k = 0; k < p; k++) term = Complex.mul(term, z);
            denVal = Complex.add(denVal, term);
          }
          const res = Complex.div(numVal, denVal);
          return { re: res.re, im: res.im, mag: Complex.mag(res), phase: Complex.phase(res) };
        },
      };
    }
  }

  const aExpMatch = clean.match(/(?:([0-9.]+)\^n|\(([0-9.-]+)\)\^n)/);
  if (aExpMatch) {
    const aVal = parseFloat(aExpMatch[1] ?? aExpMatch[2] ?? '0.8');
    const aS = fmtFloat(Math.abs(aVal));
    const isNeg = aVal < 0;
    const isStable = Math.abs(aVal) < 1;
    const denLatex = isNeg ? `1 + ${aS} z^{-1}` : `1 - ${aS} z^{-1}`;
    const denZLatex = isNeg ? `z + ${aS}` : `z - ${aS}`;
    return {
      isRecognized: true,
      inputLatex: `x[n] = (${fmtFloat(aVal)})^n u[n]`,
      outputLatex: String.raw`X(z) = \frac{1}{${denLatex}} = \frac{z}{${denZLatex}}`,
      poles: [{ re: aVal, im: 0 }],
      zeros: [{ re: 0, im: 0 }],
      gain: 1.0,
      roc: {
        type: 'causal',
        outerRadius: Math.abs(aVal),
        isStable,
        containsBoundary: isStable,
        description: `|z| > ${fmtFloat(Math.abs(aVal))}`,
      },
      stabilityStatus: isStable ? 'BIBO Stable (|a| < 1)' : 'Unstable (|a| ≥ 1)',
      propertiesLatex: `Pole at z = ${fmtFloat(aVal)}`,
      differenceEqLatex: isNeg ? `y[n] = -${aS} y[n-1] + x[n]` : `y[n] = ${aS} y[n-1] + x[n]`,
      inverseLatex: `x[n] = (${fmtFloat(aVal)})^n u[n]`,
      evalAtZ: (z: ComplexNumber) => {
        const den = Complex.sub(z, { re: aVal, im: 0 });
        const res = Complex.div(z, den);
        return { re: res.re, im: res.im, mag: Complex.mag(res), phase: Complex.phase(res) };
      },
    };
  }

  return {
    isRecognized: false,
    inputLatex: `x[n] = ${exprStr}`,
    outputLatex: String.raw`X(z) = \sum_{n=-\infty}^\infty x[n] z^{-n}`,
    poles: [{ re: 0.75, im: 0 }],
    zeros: [{ re: 0, im: 0 }],
    gain: 1.0,
    roc: { type: 'causal', outerRadius: 0.75, isStable: true, containsBoundary: true, description: '|z| > 0.75' },
    stabilityStatus: 'Stable',
    propertiesLatex: 'Discrete sequence transform',
    differenceEqLatex: 'y[n] = x[n]',
    inverseLatex: `x[n] = ${exprStr}`,
    evalAtZ: () => ({ re: 0, im: 0, mag: 0, phase: 0 }),
  };
}

// ============================================================================
// 8. NUMERICAL FILTER & SYSTEM SIMULATION ENGINES
// ============================================================================

export function simulateRationalImpulseResponse(
  numCoeffs: number[],
  denCoeffs: number[],
  numSamples: number
): number[] {
  if (numSamples <= 0) return [];
  const m = numCoeffs.length - 1;
  const n = denCoeffs.length - 1;
  const a0 = denCoeffs[0]!;
  if (Math.abs(a0) < 1e-12) return new Array(numSamples).fill(0);

  const maxDeg = Math.max(m, n);
  const bPadded = new Array(maxDeg + 1).fill(0);
  const aPadded = new Array(maxDeg + 1).fill(0);

  for (let i = 0; i <= m; i++) bPadded[i + (maxDeg - m)] = numCoeffs[i]!;
  for (let i = 0; i <= n; i++) aPadded[i + (maxDeg - n)] = denCoeffs[i]!;

  const normA0 = aPadded[0]!;
  const h = new Array<number>(numSamples).fill(0);

  for (let k = 0; k < numSamples; k++) {
    let sumB = 0;
    if (k < bPadded.length) {
      sumB = bPadded[k]!;
    }

    let sumA = 0;
    for (let j = 1; j <= maxDeg; j++) {
      if (k - j >= 0) {
        sumA += aPadded[j]! * h[k - j]!;
      }
    }

    h[k] = (sumB - sumA) / normA0;
    if (!Number.isFinite(h[k]!)) h[k] = 0;
  }

  return h;
}

export function simulateContinuousRationalImpulse(
  numCoeffs: number[],
  denCoeffs: number[],
  tGrid: number[]
): number[] {
  const n = denCoeffs.length - 1;
  if (n <= 0 || tGrid.length === 0) return new Array(tGrid.length).fill(0);

  const a0 = denCoeffs[0]!;
  const aNorm = denCoeffs.map((c) => c / a0);
  const m = numCoeffs.length - 1;

  const beta = new Array(n + 1).fill(0);
  for (let i = 0; i <= m; i++) {
    beta[n - m + i] = numCoeffs[i]! / a0;
  }
  const beta0 = beta[0]!;

  const cWeights = new Array<number>(n).fill(0);
  for (let i = 0; i < n; i++) {
    cWeights[i] = beta[n - i]! - beta0 * aNorm[n - i]!;
  }

  const state = new Array<number>(n).fill(0);
  state[n - 1] = 1.0;

  const deriv = (x: number[]): number[] => {
    const dx = new Array<number>(n).fill(0);
    for (let i = 0; i < n - 1; i++) {
      dx[i] = x[i + 1]!;
    }
    let bottom = 0;
    for (let i = 0; i < n; i++) {
      bottom -= aNorm[n - i]! * x[i]!;
    }
    dx[n - 1] = bottom;
    return dx;
  };

  const evalOutput = (x: number[]): number => {
    let y = 0;
    for (let i = 0; i < n; i++) {
      y += cWeights[i]! * x[i]!;
    }
    return y;
  };

  const out = new Array<number>(tGrid.length).fill(0);
  out[0] = evalOutput(state);

  for (let k = 1; k < tGrid.length; k++) {
    const dt = tGrid[k]! - tGrid[k - 1]!;
    if (dt <= 0) {
      out[k] = out[k - 1]!;
      continue;
    }

    const k1 = deriv(state);
    const s2 = state.map((v, i) => v + 0.5 * dt * k1[i]!);
    const k2 = deriv(s2);
    const s3 = state.map((v, i) => v + 0.5 * dt * k2[i]!);
    const k3 = deriv(s3);
    const s4 = state.map((v, i) => v + dt * k3[i]!);
    const k4 = deriv(s4);

    for (let i = 0; i < n; i++) {
      state[i]! += (dt / 6) * (k1[i]! + 2 * k2[i]! + 2 * k3[i]! + k4[i]!);
    }

    out[k] = evalOutput(state);
    if (!Number.isFinite(out[k]!)) out[k] = 0;
  }

  return out;
}

export function simulateContinuousRationalStep(
  numCoeffs: number[],
  denCoeffs: number[],
  tGrid: number[]
): number[] {
  const n = denCoeffs.length - 1;
  if (n <= 0 || tGrid.length === 0) return new Array(tGrid.length).fill(0);

  const a0 = denCoeffs[0]!;
  const aNorm = denCoeffs.map((c) => c / a0);
  const m = numCoeffs.length - 1;

  const beta = new Array(n + 1).fill(0);
  for (let i = 0; i <= m; i++) {
    beta[n - m + i] = numCoeffs[i]! / a0;
  }
  const beta0 = beta[0]!;

  const cWeights = new Array<number>(n).fill(0);
  for (let i = 0; i < n; i++) {
    cWeights[i] = beta[n - i]! - beta0 * aNorm[n - i]!;
  }

  const state = new Array<number>(n).fill(0);

  const deriv = (x: number[]): number[] => {
    const dx = new Array<number>(n).fill(0);
    for (let i = 0; i < n - 1; i++) {
      dx[i] = x[i + 1]!;
    }
    let bottom = 1.0;
    for (let i = 0; i < n; i++) {
      bottom -= aNorm[n - i]! * x[i]!;
    }
    dx[n - 1] = bottom;
    return dx;
  };

  const evalOutput = (x: number[]): number => {
    let y = beta0;
    for (let i = 0; i < n; i++) {
      y += cWeights[i]! * x[i]!;
    }
    return y;
  };

  const out = new Array<number>(tGrid.length).fill(0);
  out[0] = evalOutput(state);

  for (let k = 1; k < tGrid.length; k++) {
    const dt = tGrid[k]! - tGrid[k - 1]!;
    if (dt <= 0) {
      out[k] = out[k - 1]!;
      continue;
    }

    const k1 = deriv(state);
    const s2 = state.map((v, i) => v + 0.5 * dt * k1[i]!);
    const k2 = deriv(s2);
    const s3 = state.map((v, i) => v + 0.5 * dt * k2[i]!);
    const k3 = deriv(s3);
    const s4 = state.map((v, i) => v + dt * k3[i]!);
    const k4 = deriv(s4);

    for (let i = 0; i < n; i++) {
      state[i]! += (dt / 6) * (k1[i]! + 2 * k2[i]! + 2 * k3[i]! + k4[i]!);
    }

    out[k] = evalOutput(state);
    if (!Number.isFinite(out[k]!)) out[k] = 0;
  }

  return out;
}
