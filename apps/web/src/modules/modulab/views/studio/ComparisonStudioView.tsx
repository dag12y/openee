import React, { useMemo, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { simulateAMFamilyComparison, MessageShape } from '../../services/chapter2Dsp';
import { DarkSpectrumCanvas } from '../../components/studio/DarkSpectrumCanvas';
import { StudioBenchTopic } from './OverviewStudioView';
import { LatexText } from '../../components/studio/Latex';
import { MultiComparisonAudioPanel } from '../../components/multi-lab/MultiComparisonAudioPanel';
import { ExplanationToggle, OpenEEUnderlineTabs } from '../../../WorkbenchChrome';

interface ComparisonStudioViewProps {
  onOpenExperiment: (topic: StudioBenchTopic) => void;
}

export const ComparisonStudioView: React.FC<ComparisonStudioViewProps> = ({
  onOpenExperiment,
}) => {
  const [comparisonMode, setComparisonMode] = useState<'audio-dsp' | 'landscape'>('audio-dsp');
  const [fc, setFc] = useState<number>(10000);
  const [fm, setFm] = useState<number>(1000);
  const [mu, setMu] = useState<number>(0.7);
  const [vestigeRatio, setVestigeRatio] = useState<number>(0.25);
  const [messageShape, setMessageShape] = useState<MessageShape>('sine');

  const sim = useMemo(() => {
    return simulateAMFamilyComparison({
      Ac: 1.0,
      fc,
      fm,
      mu,
      vestigeRatio,
      messageShape,
      timeOffset: 0,
    });
  }, [fc, fm, mu, vestigeRatio, messageShape]);

  const wMax = messageShape === 'two-tone' ? fm * 2.2 : fm;
  const maxRefBw = Math.max(1, 2 * wMax);

  const cards: {
    exp: string;
    topic: StudioBenchTopic;
    title: string;
    spectrum: typeof sim.am.spectrum;
    carrierFreq?: number;
    filterOverlay?: { frequencies: number[]; response: number[]; color?: string };
    sidebandDesc: string;
    bwKhz: number;
    carrierTag: string;
  }[] = [
    {
      exp: 'EXPERIMENT 01',
      topic: 'conventional-am',
      title: 'DSB-FC',
      spectrum: sim.am.spectrum,
      carrierFreq: fc,
      sidebandDesc: 'USB + LSB',
      bwKhz: (2 * wMax) / 1000,
      carrierTag: 'Carrier: Transmitted (Envelope Det.)',
    },
    {
      exp: 'EXPERIMENT 02',
      topic: 'dsb-sc',
      title: 'DSB-SC',
      spectrum: sim.dsb.spectrum,
      sidebandDesc: 'USB + LSB',
      bwKhz: (2 * wMax) / 1000,
      carrierTag: 'Carrier: Suppressed (Coherent / Costas)',
    },
    {
      exp: 'EXPERIMENT 03',
      topic: 'ssb',
      title: 'SSB-SC',
      spectrum: sim.ssb.spectrum,
      sidebandDesc: 'USB or LSB',
      bwKhz: wMax / 1000,
      carrierTag: 'Carrier: Suppressed (Coherent)',
    },
    {
      exp: 'EXPERIMENT 04',
      topic: 'vsb',
      title: 'VSB',
      spectrum: sim.vsb.spectrum,
      filterOverlay: {
        frequencies: sim.vsb.filterOverlay.frequencies,
        response: sim.vsb.filterOverlay.response,
        color: '#0284c7',
      },
      sidebandDesc: 'USB + vestige $f_v$',
      bwKhz: (wMax * (1 + vestigeRatio)) / 1000,
      carrierTag: 'Carrier: Suppressed* ($H(f+f_c)+H(f-f_c)=1$)',
    },
  ];

  const minViewF = Math.max(0, fc - wMax * 3.2);
  const maxViewF = fc + wMax * 3.2;

  return (
    <div className="flex-1 overflow-y-auto py-2 space-y-5 max-w-[1440px] w-full mx-auto">
      <OpenEEUnderlineTabs
        tabs={[
          { id: 'audio-dsp', label: '44.1 kHz Audio & FFT Lab' },
          { id: 'landscape', label: 'Analytical Tone Landscape' },
        ]}
        activeTab={comparisonMode}
        onChange={setComparisonMode}
        ariaLabel="AM comparison modes"
      />

      {comparisonMode === 'audio-dsp' ? (
        <MultiComparisonAudioPanel />
      ) : (
        <div className="space-y-6">
          {/* Header + Shared Live Controls */}
          <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4 border-b border-[var(--border)] pb-4">
            <div className="space-y-1">
              <h2 className="text-xl font-bold tracking-tight text-[var(--ink)]">
                Analytical Single/Two-Tone Landscape
              </h2>
              <p className="text-sm text-[var(--muted)]">
                Compare analytical spectra, bandwidth utilization, and carrier power efficiency across all four AM schemes.
              </p>
            </div>

            <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl px-4 py-3 grid grid-cols-2 sm:grid-cols-5 gap-4 items-center shrink-0">
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] text-[var(--muted)]">
                  <LatexText text="$f_c$" />
                  <span className="font-mono text-[var(--ink)] font-semibold tabular-nums">
                    {(fc / 1000).toFixed(0)} kHz
                  </span>
                </div>
                <input
                  type="range"
                  data-ai="carrier frequency" data-unit="Hz"
                  min={6000}
                  max={18000}
                  step={500}
                  value={fc}
                  onChange={(e) => setFc(Number(e.target.value))}
                  className="studio-slider w-full cursor-pointer"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-[11px] text-[var(--muted)]">
                  <LatexText text="$f_m$" />
                  <span className="font-mono text-[var(--ink)] font-semibold tabular-nums">
                    {(fm / 1000).toFixed(1)} kHz
                  </span>
                </div>
                <input
                  type="range"
                  data-ai="message frequency" data-unit="Hz"
                  min={400}
                  max={2000}
                  step={100}
                  value={fm}
                  onChange={(e) => setFm(Number(e.target.value))}
                  className="studio-slider w-full cursor-pointer"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-[11px] text-[var(--muted)]">
                  <LatexText text="$\mu$ (AM)" />
                  <span className="font-mono text-[var(--action)] font-semibold tabular-nums">{mu.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  data-ai="modulation index"
                  min={0.1}
                  max={1.2}
                  step={0.05}
                  value={mu}
                  onChange={(e) => setMu(Number(e.target.value))}
                  className="studio-slider w-full cursor-pointer"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-[11px] text-[var(--muted)]">
                  <LatexText text="Vestige $f_v/W$" />
                  <span className="font-mono text-[var(--ink)] font-semibold tabular-nums">
                    {Math.round(vestigeRatio * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  data-ai="vestige ratio"
                  min={0.1}
                  max={0.5}
                  step={0.05}
                  value={vestigeRatio}
                  onChange={(e) => setVestigeRatio(Number(e.target.value))}
                  className="studio-slider w-full cursor-pointer"
                />
              </div>

              <div className="col-span-2 sm:col-span-1 space-y-1">
                <div className="text-[10px] font-mono text-[var(--muted)]">Tone</div>
                <div className="flex bg-[var(--raised)] p-0.5 rounded-md border border-[var(--border)]">
                  {(['sine', 'two-tone'] as MessageShape[]).map((s) => (
                    <button
                      key={s}
                      onClick={() => setMessageShape(s)}
                      className={`flex-1 py-0.5 text-[10px] font-mono rounded cursor-pointer whitespace-nowrap ${
                        messageShape === s ? 'bg-[var(--action)] text-[var(--on-action)] font-semibold' : 'text-[var(--muted)]'
                      }`}
                    >
                      {s === 'sine' ? '1-Tone' : '2-Tone'}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* 4 Live Spectrum Cards */}
          <section className="space-y-3">
            <div className="flex items-baseline justify-between">
              <div>
                <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-[var(--muted)]">
                  A VISUAL COMPARISON
                </div>
                <h2 className="text-lg font-bold text-[var(--ink)]">Where the information lives</h2>
              </div>
              <span className="text-xs text-[var(--muted)] tabular-nums">
                <LatexText
                  text={`Reference $f_c = ${(fc / 1000).toFixed(1)}\\,\\text{kHz}$ · $W = ${(wMax / 1000).toFixed(2)}\\,\\text{kHz}$`}
                />
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              {cards.map((card) => {
                const bwPct = Math.min(100, Math.round(((card.bwKhz * 1000) / maxRefBw) * 100));
                return (
                  <div
                    key={card.title}
                    onClick={() => onOpenExperiment(card.topic)}
                    className="group bg-[var(--panel)] border border-[var(--border)] hover:border-[var(--action)] rounded-xl p-4 space-y-3 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-[var(--muted)]">
                      <span>{card.exp}</span>
                      <ArrowUpRight className="w-3.5 h-3.5 text-[var(--muted)] group-hover:text-[var(--action)]" />
                    </div>

                    <h3 className="text-xl font-bold text-[var(--ink)] tracking-tight">{card.title}</h3>

                    <div className="border border-[var(--border)] rounded-lg p-1 bg-[var(--raised)]">
                      <DarkSpectrumCanvas
                        spectrum={card.spectrum}
                        carrierFreqHz={card.carrierFreq}
                        minFreqHz={minViewF}
                        maxFreqHz={maxViewF}
                        filterOverlay={card.filterOverlay}
                        height={215}
                        mini
                      />
                    </div>

                    <div className="flex items-center justify-between text-xs pt-1">
                      <span className="text-[var(--muted)]">
                        <LatexText text={card.sidebandDesc} />
                      </span>
                      <span className="font-mono text-[var(--ink)] font-semibold tabular-nums">
                        {card.bwKhz.toFixed(2)} kHz
                      </span>
                    </div>

                    {/* Bandwidth Utilization Bar */}
                    <div className="h-1.5 w-full bg-[var(--raised)] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[var(--action)] rounded-full transition-all duration-200"
                        style={{ width: `${bwPct}%` }}
                      />
                    </div>

                    <div className="text-[11px] text-[var(--muted)]">
                      <LatexText text={card.carrierTag} />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* The Modulation Landscape Table */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-[var(--ink)]">The modulation landscape</h2>
                <p className="text-xs text-[var(--muted)]">
                  <LatexText
                    text={`$B$ = message bandwidth (${(wMax / 1000).toFixed(2)} kHz) · $B_v$ = vestigial bandwidth (${((wMax * vestigeRatio) / 1000).toFixed(2)} kHz)`}
                  />
                </p>
              </div>
              <span className="text-[11px] font-mono uppercase tracking-wider text-[var(--muted)]">
                04 TECHNIQUES
              </span>
            </div>

            <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[var(--raised)] text-[var(--muted)] text-[11px] font-semibold border-b border-[var(--border)]">
                    <th className="py-3 px-4">Modulation type</th>
                    <th className="py-3 px-4">Carrier</th>
                    <th className="py-3 px-4">Sidebands</th>
                    <th className="py-3 px-4">Bandwidth</th>
                    <th className="py-3 px-4">Power efficiency</th>
                    <th className="py-3 px-4">Demodulation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {[
                    {
                      name: 'DSB-FC',
                      sub: 'Double Sideband Full Carrier',
                      topic: 'conventional-am' as StudioBenchTopic,
                      dot: '#0284C7',
                      carrier: 'Transmitted',
                      carrierHighlight: true,
                      sidebands: 'USB + LSB',
                      bw: `$2B$ (${((2 * wMax) / 1000).toFixed(2)} kHz)`,
                      eff: `$\\eta = \\frac{\\mu^2}{2+\\mu^2} = ${sim.am.efficiencyPct.toFixed(1)}\\%$ ($\\le 33.3\\%$)`,
                      demod: 'Diode + $RC$ envelope detection',
                    },
                    {
                      name: 'DSB-SC',
                      sub: 'Double Sideband Suppressed Carrier',
                      topic: 'dsb-sc' as StudioBenchTopic,
                      dot: '#7C3AED',
                      carrier: 'Suppressed',
                      carrierHighlight: false,
                      sidebands: 'USB + LSB',
                      bw: `$2B$ (${((2 * wMax) / 1000).toFixed(2)} kHz)`,
                      eff: '$100\\%$ power in sidebands',
                      demod: 'Coherent / Costas I/Q Loop',
                    },
                    {
                      name: 'SSB-SC',
                      sub: 'Single Sideband Suppressed Carrier',
                      topic: 'ssb' as StudioBenchTopic,
                      dot: '#0EA5E9',
                      carrier: 'Suppressed',
                      carrierHighlight: false,
                      sidebands: 'USB or LSB',
                      bw: `$B$ (${(wMax / 1000).toFixed(2)} kHz)`,
                      eff: '$100\\%$ power + half bandwidth',
                      demod: 'Coherent detection ($\\phi \\to 0$)',
                    },
                    {
                      name: 'VSB',
                      sub: 'Vestigial Sideband',
                      topic: 'vsb' as StudioBenchTopic,
                      dot: '#D97706',
                      carrier: 'Suppressed*',
                      carrierHighlight: false,
                      sidebands: 'USB + vestige $f_v$',
                      bw: `$B + B_v$ (${((wMax * (1 + vestigeRatio)) / 1000).toFixed(2)} kHz)`,
                      eff: 'Balances bandwidth with complementary $H(f)$',
                      demod: 'Coherent (or envelope + carrier)',
                    },
                  ].map((row) => (
                    <tr
                      key={row.name}
                      onClick={() => onOpenExperiment(row.topic)}
                      className="hover:bg-[var(--raised)]/70 transition-colors cursor-pointer"
                    >
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2 font-semibold text-[var(--ink)]">
                          <span className="inline-block pl-2 border-l-2" style={{ borderColor: row.dot }}>
                            {row.name}
                          </span>
                          <ArrowUpRight className="w-3 h-3 text-[var(--muted)]" />
                        </div>
                        <div className="text-[11px] text-[var(--muted)] pl-2.5">{row.sub}</div>
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-[11px] font-medium ${
                            row.carrierHighlight
                              ? 'bg-[var(--raised)] border border-[var(--border)] text-[var(--action)]'
                              : 'bg-[var(--raised)] text-[var(--muted)]'
                          }`}
                        >
                          {row.carrier}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-[var(--ink)]">
                        <LatexText text={row.sidebands} />
                      </td>
                      <td className="py-3.5 px-4 font-semibold text-[var(--ink)] tabular-nums">
                        <LatexText text={row.bw} />
                      </td>
                      <td className="py-3.5 px-4 text-[var(--muted)] tabular-nums">
                        <LatexText text={row.eff} />
                      </td>
                      <td className="py-3.5 px-4 text-[var(--ink)]">
                        <LatexText text={row.demod} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <ExplanationToggle title="Modulation trade-offs takeaway">
            <div className="text-xs text-[var(--muted)] leading-relaxed">
              <strong className="text-[var(--ink)] block mb-1">
                There is no single best modulation technique.
              </strong>
              <LatexText text="DSB-FC favors simple diode+$RC$ receivers ($\eta \le 33.3\%$). SSB conserves spectrum ($BW = W$). DSB-SC saves carrier power ($100\%$). VSB balances bandwidth with complementary filtering $H(f+f_c)+H(f-f_c)=1$." />
            </div>
          </ExplanationToggle>
        </div>
      )}
    </div>
  );
};
