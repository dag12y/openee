import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  simulateAM,
  simulateDSBSC,
  simulateSSB,
  simulateVSB,
  simulateFM,
  simulatePM,
  computeFFT,
  demodulateAMEnvelope,
  demodulateCoherent,
  demodulateFMFreqDiscriminator,
  evaluateDemodulation,
} from '../services/dsp';
import { ScientificScopeCanvas } from '../components/ScientificScopeCanvas';
import { SpectrumAnalyzerCanvas } from '../components/SpectrumAnalyzerCanvas';
import { TheoryCalculationsPanel, CalculationStep } from '../components/TheoryCalculationsPanel';
import { AngleModCircuitPanel } from '../components/studio/AngleModCircuitPanel';
import { buildCircuitSandboxHref, topicToCircuitPreset } from '../../circuit-redirect';
import { useSimulation } from '../context/SimulationContext';
import { OpenEEUnderlineTabs } from '../../WorkbenchChrome';
import { commWorldStore, type CommSimParams } from '../../commworld/state';
import { AlertTriangle, CheckCircle } from 'lucide-react';

export type AnalogScheme = 'AM' | 'DSB-SC' | 'SSB' | 'VSB' | 'FM' | 'PM';

interface AnalogLabProps {
  initialScheme?: AnalogScheme;
  allowedSchemes?: readonly AnalogScheme[];
  onCircuitHrefChange?: (href: string) => void;
}

const SCHEME_LABELS: Record<AnalogScheme, string> = {
  AM: 'Conventional AM',
  'DSB-SC': 'DSB-SC',
  SSB: 'SSB',
  VSB: 'VSB',
  FM: 'Frequency Modulation (FM)',
  PM: 'Phase Modulation (PM)',
};

export const AnalogLabView: React.FC<AnalogLabProps> = ({
  initialScheme = 'FM',
  allowedSchemes,
  onCircuitHrefChange,
}) => {
  const visibleSchemes = useMemo(
    () => (allowedSchemes && allowedSchemes.length > 0 ? allowedSchemes : (['AM', 'DSB-SC', 'SSB', 'VSB', 'FM', 'PM'] as const)),
    [allowedSchemes],
  );
  const { animTime, isSimulating, simulationSpeed } = useSimulation();
  const [scheme, setScheme] = useState<AnalogScheme>(() =>
    visibleSchemes.includes(initialScheme) ? initialScheme : visibleSchemes[0] ?? initialScheme,
  );

  // Common parameters
  const [Ac, setAc] = useState<number>(4.0);
  const [fc, setFc] = useState<number>(10000); // 10 kHz
  const [Am, setAm] = useState<number>(3.0);
  const [fm, setFm] = useState<number>(1000); // 1 kHz

  // AM specific
  const [muSlider, setMuSlider] = useState<number>(0.75); // Modulation index
  const [useEnvelopeDetector, setUseEnvelopeDetector] = useState<boolean>(true);

  // SSB specific
  const [ssbSideband, setSsbSideband] = useState<'USB' | 'LSB'>('USB');

  // VSB specific
  const [vestigeRatio, setVestigeRatio] = useState<number>(0.25);

  // FM specific
  const [deltaF, setDeltaF] = useState<number>(2500); // 2.5 kHz frequency deviation

  // PM specific
  const [kp, setKp] = useState<number>(1.0); // Phase sensitivity (rad/V)

  // Receiver synchronization parameters for coherent detection
  const [loPhaseOffsetDeg, setLoPhaseOffsetDeg] = useState<number>(0);
  const [loFreqOffsetHz, setLoFreqOffsetHz] = useState<number>(0);

  // Bidirectional sync with CommWorld 3D store (guarded against echo loops)
  const syncingFromCommRef = useRef(false);
  const mountedCommSyncRef = useRef(false);

  useEffect(() => {
    const applyPatch = (p: Partial<CommSimParams>) => {
      syncingFromCommRef.current = true;
      if (p.scheme && visibleSchemes.includes(p.scheme)) setScheme(p.scheme);
      if (typeof p.fcHz === 'number') setFc(p.fcHz);
      if (typeof p.fmHz === 'number') setFm(p.fmHz);
      if (typeof p.mu === 'number') setMuSlider(p.mu);
      if (typeof p.deltaFHz === 'number') setDeltaF(p.deltaFHz);
      if (typeof p.kpRadPerV === 'number') setKp(p.kpRadPerV);
      if (p.ssbSideband) setSsbSideband(p.ssbSideband);
      if (typeof p.vestigeRatio === 'number') setVestigeRatio(p.vestigeRatio);
      if (typeof p.localPhaseErrorDeg === 'number') setLoPhaseOffsetDeg(p.localPhaseErrorDeg);
      window.setTimeout(() => {
        syncingFromCommRef.current = false;
      }, 0);
    };

    const onExt = (ev: Event) => {
      const detail = (ev as CustomEvent<Partial<CommSimParams>>).detail;
      if (detail && typeof detail === 'object') applyPatch(detail);
    };
    window.addEventListener('openee-commworld-params', onExt);
    return () => window.removeEventListener('openee-commworld-params', onExt);
  }, [visibleSchemes]);

  useEffect(() => {
    if (!mountedCommSyncRef.current) {
      mountedCommSyncRef.current = true;
      return;
    }
    if (syncingFromCommRef.current) return;
    commWorldStore.updateParams({
      scheme,
      fcHz: fc,
      fmHz: fm,
      mu: muSlider,
      deltaFHz: deltaF,
      kpRadPerV: kp,
      ssbSideband,
      vestigeRatio,
      localPhaseErrorDeg: loPhaseOffsetDeg,
    });
  }, [scheme, fc, fm, muSlider, deltaF, kp, ssbSideband, vestigeRatio, loPhaseOffsetDeg]);

  // Sampling & duration
  const fs = 100000; // 100 kHz sample rate
  const duration = 0.004; // 4 ms

  // Run simulation based on current scheme
  const simResult = useMemo(() => {
    switch (scheme) {
      case 'AM': {
        const res = simulateAM({ Ac, fc, Am, fm, mu: muSlider, fs, duration, timeOffset: animTime });
        // Demodulate via envelope detector
        const demod = demodulateAMEnvelope(res.modulated, fm * 2.5, fs);
        const evalMetrics = evaluateDemodulation(res.message, demod);
        return {
          ...res,
          demod,
          evalMetrics,
          type: 'AM' as const,
        };
      }
      case 'DSB-SC': {
        const res = simulateDSBSC({ Ac, fc, Am, fm, fs, duration, timeOffset: animTime });
        // Coherent demodulation
        const phiOffsetRad = (loPhaseOffsetDeg * Math.PI) / 180;
        const demod = demodulateCoherent(res.modulated, res.t, fc, loFreqOffsetHz, phiOffsetRad, fm * 2.5, fs);
        const evalMetrics = evaluateDemodulation(res.message, demod);
        return {
          ...res,
          demod,
          evalMetrics,
          type: 'DSB-SC' as const,
        };
      }
      case 'SSB': {
        const res = simulateSSB({ Ac, fc, Am, fm, sideband: ssbSideband, fs, duration, timeOffset: animTime });
        const demod = demodulateCoherent(res.modulated, res.t, fc, 0, 0, fm * 2.5, fs);
        const evalMetrics = evaluateDemodulation(res.message, demod);
        return {
          ...res,
          demod,
          evalMetrics,
          type: 'SSB' as const,
        };
      }
      case 'VSB': {
        const res = simulateVSB({ Ac, fc, Am, fm, vestigeRatio, fs, duration, timeOffset: animTime });
        const demod = demodulateCoherent(res.modulated, res.t, fc, 0, 0, fm * 2.5, fs);
        const evalMetrics = evaluateDemodulation(res.message, demod);
        return {
          ...res,
          demod,
          evalMetrics,
          type: 'VSB' as const,
        };
      }
      case 'FM': {
        const res = simulateFM({ Ac, fc, Am, fm, deltaF, fs, duration, timeOffset: animTime });
        const demod = demodulateFMFreqDiscriminator(res.modulated, fs, fm * 2.5);
        const evalMetrics = evaluateDemodulation(res.message, demod);
        return {
          ...res,
          demod,
          evalMetrics,
          type: 'FM' as const,
        };
      }
      case 'PM': {
        const res = simulatePM({ Ac, fc, Am, fm, kp, fs, duration, timeOffset: animTime });
        const demod = demodulateFMFreqDiscriminator(res.modulated, fs, fm * 2.5);
        const evalMetrics = evaluateDemodulation(res.message, demod);
        return {
          ...res,
          demod,
          evalMetrics,
          type: 'PM' as const,
        };
      }
    }
  }, [scheme, Ac, fc, Am, fm, muSlider, ssbSideband, vestigeRatio, deltaF, kp, loPhaseOffsetDeg, loFreqOffsetHz, animTime]);

  // Compute RF spectrum only when signal parameters change (independent of animation phase)
  const spectrum = useMemo(() => {
    let staticMod: number[];
    switch (scheme) {
      case 'AM':
        staticMod = simulateAM({ Ac, fc, Am, fm, mu: muSlider, fs, duration, timeOffset: 0 }).modulated;
        break;
      case 'DSB-SC':
        staticMod = simulateDSBSC({ Ac, fc, Am, fm, fs, duration, timeOffset: 0 }).modulated;
        break;
      case 'SSB':
        staticMod = simulateSSB({ Ac, fc, Am, fm, sideband: ssbSideband, fs, duration, timeOffset: 0 }).modulated;
        break;
      case 'VSB':
        staticMod = simulateVSB({ Ac, fc, Am, fm, vestigeRatio, fs, duration, timeOffset: 0 }).modulated;
        break;
      case 'FM':
        staticMod = simulateFM({ Ac, fc, Am, fm, deltaF, fs, duration, timeOffset: 0 }).modulated;
        break;
      case 'PM':
        staticMod = simulatePM({ Ac, fc, Am, fm, kp, fs, duration, timeOffset: 0 }).modulated;
        break;
    }
    return computeFFT(staticMod, fs, 'hanning');
  }, [scheme, Ac, fc, Am, fm, muSlider, ssbSideband, vestigeRatio, deltaF, kp]);

  // Theory calculations step generator
  const theorySteps: CalculationStep[] = useMemo(() => {
    if (scheme === 'AM') {
      const Pc = (Ac * Ac) / 2;
      const Psb = (muSlider * muSlider / 4) * (Ac * Ac);
      const Pt = Pc * (1 + (muSlider * muSlider) / 2);
      const eta = (Psb / Pt) * 100;
      const bw = 2 * fm;

      return [
        {
          equation: 's(t) = A_c [1 + μ m_n(t)] \\cos(2\\pi f_c t)',
          variableDefinitions: [
            { symbol: 'A_c', name: 'Carrier Amplitude', value: `${Ac.toFixed(2)}`, unit: 'V' },
            { symbol: 'μ', name: 'Modulation Index (Am/Ac)', value: `${muSlider.toFixed(2)}`, unit: 'ratio' },
            { symbol: 'f_c', name: 'Carrier Frequency', value: `${(fc / 1000).toFixed(1)}`, unit: 'kHz' },
            { symbol: 'f_m', name: 'Message Frequency', value: `${(fm / 1000).toFixed(1)}`, unit: 'kHz' },
          ],
          substitution: `s(t) = ${Ac.toFixed(1)} · [1 + ${muSlider.toFixed(2)} · cos(2π·${fm}·t)] · cos(2π·${fc}·t)`,
          result: muSlider <= 1 ? 'Envelope Preserved (Linear Detection)' : 'OVERMODULATION (Envelope Inversion)',
          unit: '',
          engineeringInterpretation:
            muSlider <= 1
              ? 'When μ ≤ 1, the envelope never crosses zero. An inexpensive passive diode envelope detector can faithfully extract m(t).'
              : 'CRITICAL WARNING: When μ > 1 (overmodulation), the envelope is clipped at zero and phase reversals occur. Envelope detectors produce severe non-linear harmonic distortion.',
        },
        {
          equation: 'BW = 2 f_m',
          variableDefinitions: [
            { symbol: 'f_m', name: 'Message Frequency', value: `${fm}`, unit: 'Hz' },
            { symbol: 'BW', name: 'RF Transmission Bandwidth', value: `${bw}`, unit: 'Hz' },
          ],
          substitution: `BW = 2 · ${fm} Hz = ${bw} Hz`,
          result: `${(bw / 1000).toFixed(2)}`,
          unit: 'kHz',
          engineeringInterpretation:
            'Conventional AM requires exactly twice the message bandwidth because two symmetrical sidebands (USB and LSB) are radiated on either side of the carrier.',
        },
        {
          equation: 'P_T = P_C \\cdot (1 + \\frac{\\mu^2}{2}), \\quad \\eta = \\frac{P_{SB}}{P_T}',
          variableDefinitions: [
            { symbol: 'P_c', name: 'Unmodulated Carrier Power', value: `${Pc.toFixed(2)}`, unit: 'W (1Ω)' },
            { symbol: 'P_sb', name: 'Total Sideband Power', value: `${Psb.toFixed(2)}`, unit: 'W' },
            { symbol: 'P_t', name: 'Total Transmitted Power', value: `${Pt.toFixed(2)}`, unit: 'W' },
          ],
          substitution: `P_T = ${Pc.toFixed(2)} · (1 + ${muSlider.toFixed(2)}²/2) = ${Pt.toFixed(2)} W; η = (${Psb.toFixed(2)} / ${Pt.toFixed(2)}) · 100%`,
          result: `${eta.toFixed(1)}%`,
          unit: 'efficiency',
          engineeringInterpretation: `Even at 100% modulation (μ=1), power efficiency is at most 33.3%. Over 66.7% of the power is wasted transmitting the constant carrier that carries zero information.`,
        },
      ];
    } else if (scheme === 'DSB-SC') {
      const bw = 2 * fm;
      return [
        {
          equation: 's(t) = A_c \\cdot m(t) \\cdot \\cos(2\\pi f_c t)',
          variableDefinitions: [
            { symbol: 'A_c', name: 'Carrier Amplitude', value: `${Ac.toFixed(2)}`, unit: 'V' },
            { symbol: 'm(t)', name: 'Baseband Message Signal', value: `${Am.toFixed(2)} cos(2π·${fm}·t)`, unit: 'V' },
            { symbol: 'f_c', name: 'Carrier Frequency', value: `${(fc / 1000).toFixed(1)}`, unit: 'kHz' },
          ],
          substitution: `s(t) = ${Ac.toFixed(1)} · [${Am.toFixed(1)} cos(2π·${fm}·t)] · cos(2π·${fc}·t)`,
          result: '100% Power in Sidebands (Carrier Suppressed)',
          unit: '',
          engineeringInterpretation:
            'By completely suppressing the carrier, 100% of transmitted power is allocated to the informational sidebands. However, coherent detection requires a synchronized local oscillator.',
        },
        {
          equation: 'v_o(t) = LPF\\{s(t) \\cdot 2\\cos(2\\pi f_c t + \\phi)\\} = A_c A_m \\cos(\\phi) m(t)',
          variableDefinitions: [
            { symbol: 'φ', name: 'Local Oscillator Phase Error', value: `${loPhaseOffsetDeg}°`, unit: 'degrees' },
            { symbol: 'cos(φ)', name: 'Coherent Gain Factor', value: `${Math.cos((loPhaseOffsetDeg * Math.PI) / 180).toFixed(3)}`, unit: 'gain' },
          ],
          substitution: `Output Amplitude = ${Ac.toFixed(1)} · ${Am.toFixed(1)} · cos(${loPhaseOffsetDeg}°)`,
          result: `${(Math.cos((loPhaseOffsetDeg * Math.PI) / 180) * 100).toFixed(1)}%`,
          unit: 'relative gain',
          engineeringInterpretation:
            loPhaseOffsetDeg === 90 || loPhaseOffsetDeg === 270
              ? 'CRITICAL COHERENT NULL: At φ = 90°, cos(90°) = 0! The recovered signal completely vanishes due to quadrature phase null effect.'
              : `At φ = ${loPhaseOffsetDeg}°, output amplitude is scaled by cos(${loPhaseOffsetDeg}°) = ${Math.cos((loPhaseOffsetDeg * Math.PI) / 180).toFixed(2)}.`,
        },
      ];
    } else if (scheme === 'SSB') {
      return [
        {
          equation: 's_{SSB}(t) = \\frac{A_c}{2} [m(t)\\cos(2\\pi f_c t) \\mp \\hat{m}(t)\\sin(2\\pi f_c t)]',
          variableDefinitions: [
            { symbol: 'm(t)', name: 'Message', value: `${Am} cos(2π·${fm}t)`, unit: 'V' },
            { symbol: 'm̂(t)', name: 'Hilbert Transform (90° phase shift)', value: `${Am} sin(2π·${fm}t)`, unit: 'V' },
            { symbol: 'BW', name: 'Bandwidth', value: `${fm}`, unit: 'Hz' },
          ],
          substitution: `BW = f_m = ${fm} Hz (Half of AM and DSB-SC)`,
          result: `${(fm / 1000).toFixed(2)}`,
          unit: 'kHz',
          engineeringInterpretation:
            'Single Sideband suppresses the carrier AND one complete sideband. Bandwidth is reduced by 50% compared to AM, making it ideal for HF amateur radio and marine communications.',
        },
      ];
    } else if (scheme === 'FM') {
      const beta = deltaF / (fm || 1);
      const carsonsBw = 2 * (deltaF + fm);

      return [
        {
          equation: '\\beta = \\frac{\\Delta f}{f_m}',
          variableDefinitions: [
            { symbol: 'Δf', name: 'Peak Frequency Deviation', value: `${deltaF}`, unit: 'Hz' },
            { symbol: 'f_m', name: 'Modulating Frequency', value: `${fm}`, unit: 'Hz' },
            { symbol: 'β', name: 'FM Modulation Index', value: `${beta.toFixed(2)}`, unit: 'dimensionless' },
          ],
          substitution: `β = ${deltaF} Hz / ${fm} Hz = ${beta.toFixed(2)}`,
          result: beta < 1 ? 'Narrowband FM (NBFM)' : 'Wideband FM (WBFM)',
          unit: '',
          engineeringInterpretation:
            beta < 1
              ? 'Narrowband FM (β < 1): Spectrum behaves similarly to AM with only carrier and first-order sidebands.'
              : 'Wideband FM (β ≥ 1): High noise immunity at the expense of wider bandwidth. Multiple Bessel sidebands carry information.',
        },
        {
          equation: 'BW \\approx 2(\\Delta f + f_m) = 2 f_m (1 + \\beta) \\quad \\text{(Carson\'s Rule)}',
          variableDefinitions: [
            { symbol: 'Δf', name: 'Peak Frequency Deviation', value: `${deltaF}`, unit: 'Hz' },
            { symbol: 'f_m', name: 'Message Frequency', value: `${fm}`, unit: 'Hz' },
          ],
          substitution: `BW ≈ 2 · (${deltaF} + ${fm}) = 2 · ${deltaF + fm} Hz`,
          result: `${(carsonsBw / 1000).toFixed(2)}`,
          unit: 'kHz',
          engineeringInterpretation:
            "Carson's rule captures over 98% of total transmitted RF power in wideband FM signals.",
        },
      ];
    } else if (scheme === 'PM') {
      const deltaTheta = kp * Am;
      const equivDeltaF = kp * Am * fm;
      const bw = 2 * (equivDeltaF + fm);

      return [
        {
          equation: 's(t) = A_c \\cos(2\\pi f_c t + k_p m(t))',
          variableDefinitions: [
            { symbol: 'k_p', name: 'Phase Sensitivity', value: `${kp.toFixed(2)}`, unit: 'rad/V' },
            { symbol: 'Δθ', name: 'Peak Phase Deviation (kp·Am)', value: `${deltaTheta.toFixed(2)}`, unit: 'rad' },
            { symbol: 'BW', name: 'Equivalent Bandwidth', value: `${(bw / 1000).toFixed(2)}`, unit: 'kHz' },
          ],
          substitution: `Δθ = ${kp} rad/V · ${Am} V = ${deltaTheta.toFixed(2)} rad`,
          result: `${deltaTheta.toFixed(2)}`,
          unit: 'rad',
          engineeringInterpretation:
            'Phase Modulation directly modulates carrier phase angle. Note: Instantaneous frequency in PM is proportional to dm(t)/dt (the derivative of message), whereas in FM it is proportional to m(t).',
        },
      ];
    } else {
      // VSB
      const bw = fm * (1 + vestigeRatio);
      return [
        {
          equation: 'BW_{VSB} = f_m + f_v = f_m (1 + r_v)',
          variableDefinitions: [
            { symbol: 'f_m', name: 'Message Bandwidth', value: `${fm}`, unit: 'Hz' },
            { symbol: 'r_v', name: 'Vestigial Ratio', value: `${vestigeRatio.toFixed(2)}`, unit: 'ratio' },
          ],
          substitution: `BW = ${fm} · (1 + ${vestigeRatio.toFixed(2)}) = ${bw.toFixed(0)} Hz`,
          result: `${(bw / 1000).toFixed(2)}`,
          unit: 'kHz',
          engineeringInterpretation:
            'Vestigial Sideband strikes an optimum balance between SSB (which requires sharp, difficult-to-build filters) and DSB-SC. Historically used in analog broadcast television (NTSC/PAL).',
        },
      ];
    }
  }, [scheme, Ac, fc, Am, fm, muSlider, deltaF, kp, vestigeRatio, loPhaseOffsetDeg]);

  // Modulation status indicator
  const modulationState = useMemo(() => {
    if (scheme === 'AM') {
      if (muSlider < 0.95) return { text: 'Under-Modulation (μ < 1)', color: 'text-[var(--action)] bg-[var(--raised)] border-[var(--border)]', safe: true };
      if (muSlider <= 1.05) return { text: '100% Critical Modulation (μ = 1)', color: 'text-[var(--action)] bg-[var(--raised)] border-[var(--action)]/40', safe: true };
      return { text: 'Over-Modulation Warning (μ > 1)', color: 'text-[var(--danger)] bg-[var(--danger)]/10 border-[var(--danger)]/35', safe: false };
    }
    if (scheme === 'FM') {
      const beta = deltaF / (fm || 1);
      return {
        text: beta < 1 ? `Narrowband FM (β = ${beta.toFixed(2)})` : `Wideband FM (β = ${beta.toFixed(2)})`,
        color: 'text-[var(--action)] bg-[var(--raised)] border-[var(--border)]',
        safe: true,
      };
    }
    return { text: `${scheme} Active`, color: 'text-[var(--action)] bg-[var(--raised)] border-[var(--border)]', safe: true };
  }, [scheme, muSlider, deltaF, fm]);

  const circuitHref = useMemo(
    () =>
      buildCircuitSandboxHref({
        preset: topicToCircuitPreset(scheme),
        fc,
        fm,
        ac: Ac,
        am: Am,
        mu: muSlider,
        df: deltaF,
        kp,
        sideband: ssbSideband,
        vestige: vestigeRatio,
      }),
    [scheme, fc, fm, Ac, Am, muSlider, deltaF, kp, ssbSideband, vestigeRatio],
  );

  React.useEffect(() => {
    onCircuitHrefChange?.(circuitHref);
  }, [circuitHref, onCircuitHrefChange]);

  return (
    <div className="space-y-4">
      {visibleSchemes.length > 1 && (
        <OpenEEUnderlineTabs
          tabs={visibleSchemes.map(s => ({ id: s, label: SCHEME_LABELS[s] }))}
          activeTab={scheme}
          onChange={setScheme}
          ariaLabel="Modulation scheme selector"
        />
      )}

      {/* Main Grid: Controls vs Visualizers */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Controls Deck (Left 4 cols) */}
        <div className="lg:col-span-4 space-y-4">
          {/* Status banner */}
          <div className={`p-3 rounded-xl border text-xs font-medium flex items-center justify-between ${modulationState.color}`}>
            <div className="flex items-center gap-2">
              {modulationState.safe ? (
                <CheckCircle className="w-4 h-4 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0 text-[var(--danger)]" />
              )}
              <span>{modulationState.text}</span>
            </div>
            <span className="font-mono text-[11px] text-[var(--muted)]">fs: {(fs / 1000).toFixed(0)} kHz</span>
          </div>

          {/* Scheme Specific Controls */}
          <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-4 shadow-[var(--shadow-sm)] space-y-4">
            <h3 className="text-sm font-bold text-[var(--ink)] pb-2 border-b border-[var(--border)]">
              {scheme} Parameters
            </h3>

            {/* AM Controls */}
            {scheme === 'AM' && (
              <div className="space-y-4">
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-[var(--muted)]">Modulation Index (μ):</span>
                    <span className="font-mono font-bold text-[var(--action)]">{muSlider.toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    data-ai="modulation index"
                    min="0.1"
                    max="1.6"
                    step="0.05"
                    value={muSlider}
                    onChange={(e) => setMuSlider(parseFloat(e.target.value))}
                    className="studio-slider w-full cursor-pointer"
                  />
                  <div className="flex justify-between text-[10px] text-[var(--muted)] font-mono mt-1 mb-2.5">
                    <span>0.1 (Under)</span>
                    <span className="text-[var(--action)] font-bold">1.0 (Critical)</span>
                    <span className="text-[var(--danger)] font-bold">1.6 (Over)</span>
                  </div>
                </div>

                <div className="pt-3.5 border-t border-[var(--border)] flex items-center justify-between">
                  <span className="text-xs text-[var(--ink)] font-medium">Demodulator Mode:</span>
                  <div className="flex items-center gap-1 bg-[var(--raised)] border border-[var(--border)] px-2 py-1 rounded-md text-xs">
                    <span className="font-semibold text-[var(--action)]">Diode Envelope Detector</span>
                  </div>
                </div>
              </div>
            )}

            {/* DSB-SC Controls */}
            {scheme === 'DSB-SC' && (
              <div className="space-y-3">
                <div className="p-2.5 bg-[var(--raised)] rounded-lg border border-[var(--border)] text-xs text-[var(--muted)]">
                  DSB-SC requires a coherent product detector with an exact local carrier.
                </div>

                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-[var(--muted)]">LO Phase Offset (Δφ):</span>
                    <span className="font-mono font-bold text-[var(--action)]">{loPhaseOffsetDeg}°</span>
                  </div>
                  <input
                    type="range"
                    data-ai="phase error" data-unit="°"
                    min="0"
                    max="180"
                    step="5"
                    value={loPhaseOffsetDeg}
                    onChange={(e) => setLoPhaseOffsetDeg(parseInt(e.target.value))}
                    className="studio-slider w-full cursor-pointer"
                  />
                  <span className="text-[10px] text-[var(--muted)] block mt-0.5">
                    At Δφ = 90°, output drops to zero (Quadrature Null).
                  </span>
                </div>

                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-[var(--muted)]">LO Freq Offset (Δfc):</span>
                    <span className="font-mono font-bold text-[var(--action)]">{loFreqOffsetHz} Hz</span>
                  </div>
                  <input
                    type="range"
                    data-ai="frequency offset" data-unit="Hz"
                    min="0"
                    max="200"
                    step="10"
                    value={loFreqOffsetHz}
                    onChange={(e) => setLoFreqOffsetHz(parseInt(e.target.value))}
                    className="studio-slider w-full cursor-pointer"
                  />
                </div>
              </div>
            )}

            {/* SSB Controls */}
            {scheme === 'SSB' && (
              <div className="space-y-3">
                <label className="block text-xs font-medium text-[var(--ink)]">
                  Sideband Selection
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => setSsbSideband('USB')}
                    className={`py-2 text-xs font-semibold rounded-lg border transition-all cursor-pointer ${
                      ssbSideband === 'USB'
                        ? 'bg-[var(--action)] text-[var(--on-action)] border-[var(--action)]'
                        : 'bg-[var(--raised)] border-[var(--border)] text-[var(--muted)] hover:text-[var(--ink)]'
                    }`}
                  >
                    Upper Sideband (USB)
                  </button>
                  <button
                    onClick={() => setSsbSideband('LSB')}
                    className={`py-2 text-xs font-semibold rounded-lg border transition-all cursor-pointer ${
                      ssbSideband === 'LSB'
                        ? 'bg-[var(--action)] text-[var(--on-action)] border-[var(--action)]'
                        : 'bg-[var(--raised)] border-[var(--border)] text-[var(--muted)] hover:text-[var(--ink)]'
                    }`}
                  >
                    Lower Sideband (LSB)
                  </button>
                </div>
                <span className="text-xs text-[var(--muted)] block font-mono">
                  s(t) = 0.5 Ac [m(t)cos(ωc t) ∓ m̂(t)sin(ωc t)]
                </span>
              </div>
            )}

            {/* VSB Controls */}
            {scheme === 'VSB' && (
              <div className="space-y-3">
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-[var(--muted)]">Vestige Ratio (rv):</span>
                  <span className="font-mono font-bold text-[var(--action)]">{(vestigeRatio * 100).toFixed(0)}%</span>
                </div>
                <input
                  type="range"
                  data-ai="vestige ratio"
                  min="0.1"
                  max="0.5"
                  step="0.05"
                  value={vestigeRatio}
                  onChange={(e) => setVestigeRatio(parseFloat(e.target.value))}
                  className="studio-slider w-full cursor-pointer"
                />
              </div>
            )}

            {/* FM Controls */}
            {scheme === 'FM' && (
              <div className="space-y-3">
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-[var(--muted)]">Frequency Deviation (Δf):</span>
                    <span className="font-mono font-bold text-[var(--action)]">{(deltaF / 1000).toFixed(2)} kHz</span>
                  </div>
                  <input
                    type="range"
                    data-ai="frequency deviation" data-unit="Hz"
                    min="200"
                    max="5000"
                    step="100"
                    value={deltaF}
                    onChange={(e) => setDeltaF(parseFloat(e.target.value))}
                    className="studio-slider w-full cursor-pointer"
                  />
                </div>
                <div className="p-2.5 bg-[var(--raised)] rounded-lg border border-[var(--border)] flex justify-between items-center text-xs">
                  <span className="text-[var(--muted)]">Modulation Index β:</span>
                  <span className="font-mono font-bold text-[var(--action)]">{(deltaF / fm).toFixed(2)}</span>
                </div>
              </div>
            )}

            {/* PM Controls */}
            {scheme === 'PM' && (
              <div className="space-y-3">
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-[var(--muted)]">Phase Sensitivity (kp):</span>
                    <span className="font-mono font-bold text-[var(--action)]">{kp.toFixed(2)} rad/V</span>
                  </div>
                  <input
                    type="range"
                    data-ai="phase sensitivity" data-unit="rad/V"
                    min="0.2"
                    max="3.0"
                    step="0.1"
                    value={kp}
                    onChange={(e) => setKp(parseFloat(e.target.value))}
                    className="studio-slider w-full cursor-pointer"
                  />
                </div>
              </div>
            )}

            {/* Shared Signal Frequencies & Amplitudes */}
            <div className="pt-3 border-t border-[var(--border)] space-y-3">
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-[var(--muted)]">Carrier Freq (fc):</span>
                  <span className="font-mono font-bold text-[var(--ink)]">{(fc / 1000).toFixed(1)} kHz</span>
                </div>
                <input
                  type="range"
                  data-ai="carrier frequency" data-unit="Hz"
                  min="5000"
                  max="20000"
                  step="500"
                  value={fc}
                  onChange={(e) => setFc(parseFloat(e.target.value))}
                  className="studio-slider w-full cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-[var(--muted)]">Message Freq (fm):</span>
                  <span className="font-mono font-bold text-[var(--ink)]">{fm} Hz</span>
                </div>
                <input
                  type="range"
                  data-ai="message frequency" data-unit="Hz"
                  min="200"
                  max="2000"
                  step="100"
                  value={fm}
                  onChange={(e) => setFm(parseFloat(e.target.value))}
                  className="studio-slider w-full cursor-pointer"
                />
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <div>
                  <span className="text-[11px] text-[var(--muted)] block">Carrier Amp (Ac)</span>
                  <span className="font-mono font-bold text-xs text-[var(--ink)]">{Ac.toFixed(1)} V</span>
                  <input type="range" aria-label="Carrier amplitude" data-ai="carrier amplitude" data-unit="V"
                    min={0.5} max={10} step={0.5} value={Ac}
                    onChange={e => setAc(e.target.valueAsNumber)} className="studio-slider w-full cursor-pointer" />
                </div>
                <div>
                  <span className="text-[11px] text-[var(--muted)] block">Message Amp (Am)</span>
                  <span className="font-mono font-bold text-xs text-[var(--ink)]">{Am.toFixed(1)} V</span>
                  <input type="range" aria-label="Message amplitude" data-ai="message amplitude" data-unit="V"
                    min={0.1} max={10} step={0.1} value={Am}
                    onChange={e => setAm(e.target.valueAsNumber)} className="studio-slider w-full cursor-pointer" />
                </div>
              </div>
            </div>
          </div>

          {/* Quick Demodulation Performance Card */}
          <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-4 shadow-[var(--shadow-sm)] space-y-2">
            <h4 className="text-xs font-bold text-[var(--ink)]">Receiver Demodulation Metrics</h4>
            <div className="grid grid-cols-2 gap-2 text-[11px] font-mono">
              <div className="bg-[var(--raised)] p-2 rounded border border-[var(--border)]">
                <span className="text-[var(--muted)] block">Mean Squared Error</span>
                <span className="font-bold text-[var(--ink)]">{simResult.evalMetrics.mse.toFixed(4)}</span>
              </div>
              <div className="bg-[var(--raised)] p-2 rounded border border-[var(--border)]">
                <span className="text-[var(--muted)] block">Correlation (r)</span>
                <span className="font-bold text-[var(--action)]">
                  {(simResult.evalMetrics.correlation * 100).toFixed(1)}%
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Oscilloscope & Spectrum Analyzer (Right 8 cols) */}
        <div className="lg:col-span-8 space-y-4">
          {/* Main Oscilloscope */}
          <ScientificScopeCanvas
            title={`Time-Domain Modulated Waveform: ${scheme}`}
            t={simResult.t}
            traces={[
              {
                id: 'modulated',
                name: `s(t) Modulated`,
                color: '#0284C7',
                data: simResult.modulated,
              },
              {
                id: 'message',
                name: `m(t) Original Message`,
                color: '#0EA5E9',
                data: simResult.message,
              },
              ...(scheme === 'AM' && 'upperEnvelope' in simResult
                ? [
                    {
                      id: 'envelope',
                      name: `Positive Envelope`,
                      color: '#0369A1',
                      data: simResult.upperEnvelope,
                      lineDash: [4, 3],
                    },
                  ]
                : []),
              {
                id: 'recovered',
                name: `m̂(t) Demodulated Output`,
                color: '#D97706',
                data: simResult.demod,
                lineDash: [3, 2],
              },
            ]}
            height={280}
          />

          {/* RF Spectrum Analyzer */}
          <SpectrumAnalyzerCanvas
            title={`RF Spectrum Analyzer: ${scheme} Frequency Distribution`}
            spectrum={spectrum}
            height={230}
            highlightBandwidth={{
              start: Math.max(0, fc - (scheme === 'SSB' ? 0 : fm * (scheme === 'FM' ? (deltaF / fm + 1) : 1))),
              end: fc + fm * (scheme === 'FM' ? (deltaF / fm + 1) : 1),
              label: `BW ≈ ${
                scheme === 'FM'
                  ? (2 * (deltaF + fm) / 1000).toFixed(1) + ' kHz'
                  : scheme === 'SSB'
                  ? (fm / 1000).toFixed(1) + ' kHz'
                  : (2 * fm / 1000).toFixed(1) + ' kHz'
              }`,
            }}
          />

          {(scheme === 'FM' || scheme === 'PM') && (
            <AngleModCircuitPanel
              mode={scheme === 'FM' ? 'fm' : 'pm'}
              fc={fc}
              fm={fm}
              deltaFHz={deltaF}
              kpRadPerV={kp}
              fmDemodMode="slope"
              pmDemodMode="coherent-pd"
              isSimulating={isSimulating}
              simulationSpeed={simulationSpeed}
            />
          )}

          {/* Dynamic Mathematical Theory Panel */}
          <TheoryCalculationsPanel
            title={`${scheme} Mathematical Derivation & Power Analysis`}
            conceptSummary={`Detailed mathematical formulation for ${scheme} simulation including bandwidth occupancy, power distribution, and receiver recovery.`}
            steps={theorySteps}
          />
        </div>
      </div>
    </div>
  );
};
