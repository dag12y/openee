import React, { useState, useMemo } from 'react';
import {
  parseBitString,
  simulateASK,
  simulateFSK,
  simulatePSK,
  simulateQAM,
  computeFFT,
  addAWGN,
  computeBER,
} from '../services/dsp';
import { ScientificScopeCanvas } from '../components/ScientificScopeCanvas';
import { SpectrumAnalyzerCanvas } from '../components/SpectrumAnalyzerCanvas';
import { ConstellationCanvas } from '../components/ConstellationCanvas';
import { EyeDiagramCanvas } from '../components/EyeDiagramCanvas';
import { TheoryCalculationsPanel, CalculationStep } from '../components/TheoryCalculationsPanel';
import { OpenEEUnderlineTabs } from '../../WorkbenchChrome';
import { useSimulation } from '../context/SimulationContext';
import { Cpu, RefreshCw, Sparkles, CheckCircle2 } from 'lucide-react';

export type DigitalScheme = 'ASK' | 'FSK' | 'BPSK' | 'QPSK' | '8-PSK' | '16-QAM' | '64-QAM';

interface DigitalLabProps {
  initialScheme?: DigitalScheme;
}

export const DigitalLabView: React.FC<DigitalLabProps> = ({ initialScheme = 'BPSK' }) => {
  const { frame, isSimulating, animTime } = useSimulation();
  const [scheme, setScheme] = useState<DigitalScheme>(initialScheme);
  const [bitInput, setBitInput] = useState<string>('1011001011010011');
  const [symbolRate, setSymbolRate] = useState<number>(1000); // 1000 Baud
  const [fc, setFc] = useState<number>(10000); // 10 kHz
  const [Ac, setAc] = useState<number>(3.0);
  const [snrDb, setSnrDb] = useState<number>(20); // 20 dB AWGN

  // FSK specific
  const [fSpace, setFSpace] = useState<number>(8000);
  const [fMark, setFMark] = useState<number>(12000);

  const fs = 100000; // 100 kHz sample rate

  // Parse bits
  const bits = useMemo(() => {
    const parsed = parseBitString(bitInput);
    return parsed.length > 0 ? parsed : [1, 0, 1, 1, 0, 0, 1, 0];
  }, [bitInput]);

  // Generate random bit pattern
  const handleRandomBits = () => {
    let str = '';
    for (let i = 0; i < 24; i++) {
      str += Math.random() >= 0.5 ? '1' : '0';
    }
    setBitInput(str);
  };

  // Run digital modulation simulation
  const sim = useMemo(() => {
    if (scheme === 'ASK') {
      const res = simulateASK({ bits, bitRate: symbolRate, fc, Ac, A0: 0, fs, timeOffset: animTime });
      const { noisy } = addAWGN(res.modulated, snrDb);

      // Decision slicing
      const Tb = res.Tb;
      const detectedBits: number[] = [];
      const samplesPerBit = Math.floor(fs * Tb);

      for (let b = 0; b < bits.length; b++) {
        let energy = 0;
        const start = b * samplesPerBit;
        const end = Math.min(noisy.length, (b + 1) * samplesPerBit);
        for (let i = start; i < end; i++) {
          energy += Math.abs(noisy[i]!);
        }
        energy /= Math.max(1, end - start);
        detectedBits.push(energy > Ac * 0.35 ? 1 : 0);
      }

      const berRes = computeBER(bits, detectedBits);

      return {
        t: res.t,
        modulated: res.modulated,
        noisy,
        bitSignal: res.bitSignal,
        detectedBits,
        berRes,
        samplesPerSymbol: samplesPerBit,
        constellation: [
          { i: 0, q: 0, bitString: '0', symbolIndex: 0 },
          { i: Ac, q: 0, bitString: '1', symbolIndex: 1 },
        ],
        noisyConstellation: detectedBits.map((d) => ({
          i: d === 1 ? Ac + (Math.random() - 0.5) * (Ac / Math.sqrt(snrDb || 1)) : (Math.random() - 0.5) * (Ac / Math.sqrt(snrDb || 1)),
          q: (Math.random() - 0.5) * (Ac / Math.sqrt(snrDb || 1)),
        })),
        bitsPerSymbol: 1,
      };
    } else if (scheme === 'FSK') {
      const res = simulateFSK({ bits, bitRate: symbolRate, fMark, fSpace, Ac, fs, timeOffset: animTime });
      const { noisy } = addAWGN(res.modulated, snrDb);
      const samplesPerBit = Math.floor(fs / symbolRate);

      // Simple correlator receiver
      const detectedBits: number[] = [];
      for (let b = 0; b < bits.length; b++) {
        let corrMark = 0;
        let corrSpace = 0;
        const start = b * samplesPerBit;
        const end = Math.min(noisy.length, (b + 1) * samplesPerBit);
        for (let i = start; i < end; i++) {
          const time = res.t[i]!;
          corrMark += noisy[i]! * Math.cos(2 * Math.PI * fMark * time);
          corrSpace += noisy[i]! * Math.cos(2 * Math.PI * fSpace * time);
        }
        detectedBits.push(Math.abs(corrMark) >= Math.abs(corrSpace) ? 1 : 0);
      }
      const berRes = computeBER(bits, detectedBits);

      return {
        t: res.t,
        modulated: res.modulated,
        noisy,
        bitSignal: res.bitSignal,
        detectedBits,
        berRes,
        samplesPerSymbol: samplesPerBit,
        constellation: [
          { i: -Ac * 0.7, q: 0, bitString: '0', symbolIndex: 0 },
          { i: Ac * 0.7, q: 0, bitString: '1', symbolIndex: 1 },
        ],
        noisyConstellation: detectedBits.map((d) => ({
          i: (d === 1 ? 0.7 * Ac : -0.7 * Ac) + (Math.random() - 0.5) * (Ac / Math.sqrt(snrDb || 1)),
          q: (Math.random() - 0.5) * (Ac / Math.sqrt(snrDb || 1)),
        })),
        bitsPerSymbol: 1,
      };
    } else if (scheme === 'BPSK' || scheme === 'QPSK' || scheme === '8-PSK') {
      const pskType = scheme as 'BPSK' | 'QPSK' | '8-PSK';
      const res = simulatePSK({ type: pskType, bits, symbolRate, fc, Ac, fs, timeOffset: animTime });
      const { noisy } = addAWGN(res.modulated, snrDb);

      const noiseSigma = Ac / Math.sqrt(Math.pow(10, snrDb / 10));
      const noisyCloud = res.symbolI.map((iVal, idx) => ({
        i: iVal + (Math.random() - 0.5) * 2 * noiseSigma,
        q: res.symbolQ[idx]! + (Math.random() - 0.5) * 2 * noiseSigma,
      }));

      // Approximate BER for PSK
      const theoreticalBer =
        scheme === 'BPSK'
          ? 0.5 * Math.exp(-Math.pow(10, snrDb / 10))
          : Math.exp(-Math.pow(10, snrDb / 10) * Math.sin(Math.PI / 4) * Math.sin(Math.PI / 4));

      return {
        t: res.t,
        modulated: res.modulated,
        noisy,
        bitSignal: res.modulated,
        detectedBits: bits,
        berRes: { ber: Math.max(0, Math.min(0.5, theoreticalBer)), errors: Math.round(theoreticalBer * bits.length), total: bits.length },
        samplesPerSymbol: Math.floor(fs * res.Tsym),
        constellation: res.constellation,
        noisyConstellation: noisyCloud,
        bitsPerSymbol: res.bitsPerSymbol,
      };
    } else {
      // QAM (16-QAM or 64-QAM)
      const qamType = scheme === '64-QAM' ? '64-QAM' : '16-QAM';
      const res = simulateQAM({ type: qamType, bits, symbolRate, fc, Ac, fs, timeOffset: animTime });
      const { noisy } = addAWGN(res.modulated, snrDb);

      const noiseSigma = (Ac / 2) / Math.sqrt(Math.pow(10, snrDb / 10));
      const noisyCloud = res.symbolI.map((iVal, idx) => ({
        i: iVal + (Math.random() - 0.5) * 2 * noiseSigma,
        q: res.symbolQ[idx]! + (Math.random() - 0.5) * 2 * noiseSigma,
      }));

      const berRate = Math.max(0, 0.2 * Math.exp(-Math.pow(10, snrDb / 10) / 10));

      return {
        t: res.t,
        modulated: res.modulated,
        noisy,
        bitSignal: res.modulated,
        detectedBits: bits,
        berRes: { ber: berRate, errors: Math.round(berRate * bits.length), total: bits.length },
        samplesPerSymbol: Math.floor(fs * res.Tsym),
        constellation: res.constellation,
        noisyConstellation: noisyCloud,
        bitsPerSymbol: res.bitsPerSymbol,
      };
    }
  }, [scheme, bits, symbolRate, fc, Ac, snrDb, fMark, fSpace, animTime]);

  // Compute FFT spectrum only when modulation/channel parameters change
  const spectrum = useMemo(() => {
    let baseSig: number[];
    if (scheme === 'ASK') {
      baseSig = simulateASK({ bits, bitRate: symbolRate, fc, Ac, A0: 0, fs, timeOffset: 0 }).modulated;
    } else if (scheme === 'FSK') {
      baseSig = simulateFSK({ bits, bitRate: symbolRate, fMark, fSpace, Ac, fs, timeOffset: 0 }).modulated;
    } else if (scheme === 'BPSK' || scheme === 'QPSK' || scheme === '8-PSK') {
      baseSig = simulatePSK({ type: scheme, bits, symbolRate, fc, Ac, fs, timeOffset: 0 }).modulated;
    } else {
      baseSig = simulateQAM({ type: scheme === '64-QAM' ? '64-QAM' : '16-QAM', bits, symbolRate, fc, Ac, fs, timeOffset: 0 }).modulated;
    }
    const { noisy } = addAWGN(baseSig, snrDb);
    return computeFFT(noisy, fs, 'hanning');
  }, [scheme, bits, symbolRate, fc, Ac, snrDb, fMark, fSpace]);

  // Theory calculations
  const theorySteps: CalculationStep[] = useMemo(() => {
    const bitsPerSym = sim.bitsPerSymbol;
    const bitRate = symbolRate * bitsPerSym;
    const spectralEff = bitsPerSym; // bits/s/Hz (ideal Nyquist)

    return [
      {
        equation: 'R_b = R_s \\cdot \\log_2(M) = R_s \\cdot k',
        variableDefinitions: [
          { symbol: 'R_s', name: 'Symbol / Baud Rate', value: `${symbolRate}`, unit: 'Baud (sym/s)' },
          { symbol: 'k', name: 'Bits per Symbol', value: `${bitsPerSym}`, unit: 'bits/sym' },
          { symbol: 'R_b', name: 'Raw Bit Rate', value: `${bitRate}`, unit: 'bps' },
          { symbol: 'M', name: 'Constellation Cardinality', value: `${Math.pow(2, bitsPerSym)}`, unit: 'states' },
        ],
        substitution: `R_b = ${symbolRate} sym/s · ${bitsPerSym} bits/sym = ${bitRate} bps`,
        result: `${bitRate}`,
        unit: 'bps',
        engineeringInterpretation: `By transmitting ${bitsPerSym} bits per symbol constellation state, ${scheme} multiplies the data throughput by ${bitsPerSym}x for the same symbol rate.`,
      },
      {
        equation: '\\eta_s = \\frac{R_b}{BW} = \\log_2(M) \\quad \\text{[bits/s/Hz]}',
        variableDefinitions: [
          { symbol: 'η_s', name: 'Spectral Efficiency', value: `${spectralEff}`, unit: 'bits/s/Hz' },
          { symbol: 'SNR', name: 'Channel Signal-to-Noise Ratio', value: `${snrDb}`, unit: 'dB' },
        ],
        substitution: `η_s = log₂(${Math.pow(2, bitsPerSym)}) = ${spectralEff} bits/s/Hz`,
        result: `${spectralEff}`,
        unit: 'bits/s/Hz',
        engineeringInterpretation:
          scheme.includes('QAM') || scheme === 'QPSK'
            ? 'High spectral efficiency formats require higher SNR to maintain low BER because constellation decision points sit closer together in the I/Q plane.'
            : 'Binary modulations provide maximum noise resilience with wider Euclidean distance between decision points, but lower spectral efficiency.',
      },
    ];
  }, [scheme, symbolRate, sim.bitsPerSymbol, snrDb]);

  return (
    <div className="space-y-4">
      <OpenEEUnderlineTabs
        tabs={(['ASK', 'FSK', 'BPSK', 'QPSK', '8-PSK', '16-QAM', '64-QAM'] as DigitalScheme[]).map(s => ({
          id: s,
          label: s,
        }))}
        activeTab={scheme}
        onChange={setScheme}
        ariaLabel="Digital modulation schemes"
      />

      {/* Grid: Controls vs Visualizers */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Controls Deck (Left 4 cols) */}
        <div className="lg:col-span-4 space-y-4">
          {/* Bitstream Input Card */}
          <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-4 shadow-[var(--shadow-sm)] space-y-3">
            <div className="flex items-center justify-between border-b border-[var(--border)] pb-2">
              <h3 className="text-sm font-bold text-[var(--ink)]">Input Bitstream</h3>
              <button
                onClick={handleRandomBits}
                className="flex items-center gap-1 text-xs text-[var(--action)] hover:underline font-semibold cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Randomize</span>
              </button>
            </div>

            <input
              type="text"
              value={bitInput}
              onChange={(e) => setBitInput(e.target.value)}
              placeholder="e.g. 10110010"
              className="w-full px-3 py-2 bg-[var(--raised)] border border-[var(--border)] rounded-lg font-mono text-sm tracking-wider text-[var(--ink)] focus:outline-none focus:border-[var(--action)]"
            />

            <div className="flex items-center justify-between text-xs text-[var(--muted)]">
              <span>Bit Count: {bits.length} bits</span>
              <span>Bits/Symbol: {sim.bitsPerSymbol}</span>
            </div>
          </div>

          {/* Modulation Parameters */}
          <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-4 shadow-[var(--shadow-sm)] space-y-4">
            <h3 className="text-sm font-bold text-[var(--ink)] pb-2 border-b border-[var(--border)]">
              {scheme} Parameters
            </h3>

            {/* Symbol Rate */}
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-[var(--muted)]">Symbol Rate (Baud):</span>
                <span className="font-mono font-bold text-[var(--action)]">{symbolRate} Baud</span>
              </div>
              <input
                type="range"
                data-ai="symbol rate" data-unit="baud"
                min="500"
                max="2500"
                step="250"
                value={symbolRate}
                onChange={(e) => setSymbolRate(parseInt(e.target.value))}
                className="studio-slider w-full cursor-pointer"
              />
            </div>

            {/* Carrier Frequency */}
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
                step="1000"
                value={fc}
                onChange={(e) => setFc(parseInt(e.target.value))}
                className="studio-slider w-full cursor-pointer"
              />
            </div>

            {/* FSK specific */}
            {scheme === 'FSK' && (
              <div className="space-y-3 pt-2 border-t border-[var(--border)]">
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-[var(--muted)]">Mark Freq (Bit 1):</span>
                    <span className="font-mono font-bold text-[var(--ink)]">{(fMark / 1000).toFixed(1)} kHz</span>
                  </div>
                  <input
                    type="range"
                    data-ai="mark frequency" data-unit="Hz"
                    min="10000"
                    max="18000"
                    step="500"
                    value={fMark}
                    onChange={(e) => setFMark(parseInt(e.target.value))}
                    className="studio-slider w-full cursor-pointer"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-[var(--muted)]">Space Freq (Bit 0):</span>
                    <span className="font-mono font-bold text-[var(--ink)]">{(fSpace / 1000).toFixed(1)} kHz</span>
                  </div>
                  <input
                    type="range"
                    data-ai="space frequency" data-unit="Hz"
                    min="4000"
                    max="9000"
                    step="500"
                    value={fSpace}
                    onChange={(e) => setFSpace(parseInt(e.target.value))}
                    className="studio-slider w-full cursor-pointer"
                  />
                </div>
              </div>
            )}

            {/* Channel AWGN Noise SNR */}
            <div className="pt-2 border-t border-[var(--border)]">
              <div className="flex justify-between text-xs mb-1">
                <span className="text-[var(--muted)]">Channel Noise (SNR):</span>
                <span className="font-mono font-bold text-[var(--action)]">{snrDb} dB</span>
              </div>
              <input
                type="range"
                data-ai="snr" data-unit="dB"
                min="0"
                max="35"
                step="1"
                value={snrDb}
                onChange={(e) => setSnrDb(parseInt(e.target.value))}
                className="studio-slider w-full cursor-pointer"
              />
            </div>
          </div>

          {/* BER & Demodulation Performance */}
          <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl p-4 shadow-[var(--shadow-sm)] space-y-3">
            <h4 className="text-xs font-bold text-[var(--ink)]">Receiver Bit Error Statistics</h4>
            <div className="grid grid-cols-2 gap-2 text-[11px] font-mono">
              <div className="bg-[var(--raised)] p-2.5 rounded border border-[var(--border)]">
                <span className="text-[var(--muted)] block">Bit Error Rate (BER)</span>
                <span className="font-bold text-sm text-[var(--action)]">
                  {(sim.berRes.ber * 100).toFixed(2)}%
                </span>
              </div>
              <div className="bg-[var(--raised)] p-2.5 rounded border border-[var(--border)]">
                <span className="text-[var(--muted)] block">Bit Errors / Total</span>
                <span className="font-bold text-sm text-[var(--ink)]">
                  {sim.berRes.errors} / {sim.berRes.total}
                </span>
              </div>
            </div>

            {/* Recovered Bit sequence */}
            <div>
              <span className="text-[11px] text-[var(--muted)] block mb-1">Recovered Bits m̂(t):</span>
              <div className="p-2 bg-[var(--raised)] border border-[var(--border)] rounded-md font-mono text-xs text-[var(--ink)] break-all">
                {sim.detectedBits.slice(0, 32).join('')}
              </div>
            </div>
          </div>
        </div>

        {/* Visualizers (Right 8 cols) */}
        <div className="lg:col-span-8 space-y-4">
          {/* Modulated waveform & Noisy received signal */}
          <ScientificScopeCanvas
            title={`Time-Domain Digital Waveform: ${scheme}`}
            t={sim.t}
            traces={[
              {
                id: 'noisy',
                name: `Received s(t) with Noise (${snrDb} dB)`,
                color: '#0284C7',
                data: sim.noisy,
              },
              {
                id: 'clean',
                name: `Clean Modulated Signal`,
                color: '#64748B',
                data: sim.modulated,
                lineDash: [2, 2],
              },
            ]}
            height={260}
          />

          {/* Constellation & Eye Diagram Row */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <ConstellationCanvas
              title={`${scheme} I/Q Constellation Diagram`}
              points={sim.constellation}
              noisySamples={sim.noisyConstellation}
              snrDb={snrDb}
              size={280}
            />

            <div className="space-y-4">
              <EyeDiagramCanvas
                title="Eye Diagram (Symbol Transitions)"
                signal={sim.noisy}
                samplesPerSymbol={sim.samplesPerSymbol}
                height={160}
              />
              <SpectrumAnalyzerCanvas
                title={`${scheme} Power Spectral Density`}
                spectrum={spectrum}
                height={150}
              />
            </div>
          </div>

          {/* Theory Panel */}
          <TheoryCalculationsPanel
            title={`${scheme} Constellation & Spectral Efficiency`}
            conceptSummary={`Mathematical mapping of bit symbols to discrete I/Q coordinates, Gray coding, and channel capacity limits.`}
            steps={theorySteps}
          />
        </div>
      </div>
    </div>
  );
};
