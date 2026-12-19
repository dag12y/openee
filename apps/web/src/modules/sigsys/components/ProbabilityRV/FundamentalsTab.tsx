/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo } from 'react';
import {
  BookOpen,
  Sliders,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
  GitBranch,
  Sparkles,
  PieChart,
  Percent,
} from 'lucide-react';
import { BayesParams } from './types';
import { computeBayes } from './mathProbability';
import KatexMath from '../common/KatexMath';
import { ExplanationToggle } from '../../../WorkbenchChrome';

interface PresetScenario {
  name: string;
  latexLabel: string;
  desc: string;
  params: BayesParams;
  labelA: string;
  labelB: string;
}

const PRESET_SCENARIOS: PresetScenario[] = [
  {
    name: 'Medical Screening',
    latexLabel: 'P(A)=1\\%, P(B|A)=98\\%',
    desc: 'Rare disease screening with 98% sensitive test and 5% false positive rate.',
    params: { pA: 0.01, pBgivenA: 0.98, pBgivenNotA: 0.05 },
    labelA: 'Disease Present (A)',
    labelB: 'Positive Test (B)',
  },
  {
    name: 'Binary Symmetric Channel',
    latexLabel: 'p_e = 0.08',
    desc: 'Digital communications channel with bit flip crossover probability p = 0.08.',
    params: { pA: 0.5, pBgivenA: 0.92, pBgivenNotA: 0.08 },
    labelA: 'Transmitted "1" (A)',
    labelB: 'Received "1" (B)',
  },
  {
    name: 'Radar Target Detection',
    latexLabel: 'P(A)=5\\%, P_D=95\\%',
    desc: 'Radar system monitoring airspace with 95% target detection probability and 10% false alarm.',
    params: { pA: 0.05, pBgivenA: 0.95, pBgivenNotA: 0.1 },
    labelA: 'Target Present (A)',
    labelB: 'Echo Detected (B)',
  },
  {
    name: 'Independent Coin & Die',
    latexLabel: 'P(B|A) = P(B)',
    desc: 'Example of strictly independent statistical events where P(B|A) equals P(B).',
    params: { pA: 0.5, pBgivenA: 0.1667, pBgivenNotA: 0.1667 },
    labelA: 'Coin is Heads (A)',
    labelB: 'Die rolled a 6 (B)',
  },
];

const DEFAULT_PARAMS: BayesParams = {
  pA: 0.01,
  pBgivenA: 0.98,
  pBgivenNotA: 0.05,
};

export default function FundamentalsTab() {
  const [params, setParams] = useState<BayesParams>(DEFAULT_PARAMS);
  const [activePreset, setActivePreset] = useState<number>(0);
  const [labels, setLabels] = useState<{ labelA: string; labelB: string }>({
    labelA: 'Event A (Hypothesis)',
    labelB: 'Event B (Evidence/Test)',
  });

  const results = useMemo(() => computeBayes(params), [params]);

  const handlePresetSelect = (idx: number) => {
    setActivePreset(idx);
    setParams({ ...PRESET_SCENARIOS[idx]!.params });
    setLabels({
      labelA: PRESET_SCENARIOS[idx]!.labelA,
      labelB: PRESET_SCENARIOS[idx]!.labelB,
    });
  };

  const handleParamChange = (key: keyof BayesParams, value: number) => {
    const clamped = Math.max(0, Math.min(1, value));
    setParams((prev) => ({ ...prev, [key]: clamped }));
    setActivePreset(-1);
  };

  // Base 10,000 population visualization for intuition
  const popTotal = 10000;
  const popA = Math.round(popTotal * params.pA);
  const popNotA = popTotal - popA;
  const popAB = Math.round(popA * params.pBgivenA);
  const popANotB = popA - popAB;
  const popNotAB = Math.round(popNotA * params.pBgivenNotA);
  const popNotANotB = popNotA - popNotAB;
  const popBTotal = popAB + popNotAB;

  const jointANotB = params.pA * (1 - params.pBgivenA);
  const jointNotANotB = results.pNotA * (1 - params.pBgivenNotA);

  // Venn Diagram geometry (clean pure white background)
  const vennW = 760;
  const vennH = 280;

  return (
    <div className="space-y-6">
      {/* Compact Tab Context */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-bold text-[#0F172A] tracking-tight flex items-center gap-2">
          <BookOpen className="w-4 h-4 text-slate-700" />
          <span>Probability Fundamentals &amp; Bayes&apos; Theorem</span>
          <span className="text-slate-400 font-normal">|</span>
          <span className="text-sm font-serif italic text-slate-700">
            <KatexMath math="P(A \mid B) = \frac{P(B \mid A) P(A)}{P(B)}" />
          </span>
        </h2>

        <div className="flex items-center gap-2">
          <span className="text-xs font-mono font-semibold text-slate-600">
            {activePreset >= 0 ? PRESET_SCENARIOS[activePreset]!.name : 'Custom Parameters'}
          </span>
          <ExplanationToggle title="Sample Space Axioms & Bayesian Inference">
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              Explore sample spaces <KatexMath math="\Omega" />, axiomatic probability <KatexMath math="P(A) \in [0, 1]" />, conditional likelihoods <KatexMath math="P(B \mid A)" />,
              the Law of Total Probability, and Bayesian posterior inference <KatexMath math="P(A \mid B)" />.
            </p>
          </ExplanationToggle>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* MAIN 2-COLUMN WORKBENCH: SIMULATION CARDS (LEFT) + PARAMETERS (RIGHT)     */}
      {/* ========================================================================= */}
      <div className="flex flex-col lg:flex-row gap-6 items-start w-full">
        {/* ========================================================================= */}
        {/* LEFT COLUMN: VERTICALLY ARRANGED TALL SIMULATION CARDS (PURE WHITE)        */}
        {/* ========================================================================= */}
        <div className="flex-1 min-w-0 space-y-6 w-full">
          {/* SIMULATION CARD 1: SAMPLE SPACE PARTITION & VENN DIAGRAM */}
          <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-full bg-emerald-500" />
                <span className="text-xs font-bold text-slate-800 font-mono tracking-wider uppercase">
                  1. Sample Space Partition & Probability Geometry
                </span>
                <span className="text-xs text-slate-600 font-serif">
                  <KatexMath math="\Omega = A \cup A^c" />
                </span>
              </div>

              <div className="text-xs font-mono bg-slate-100 text-slate-900 px-3 py-1 rounded-lg border border-slate-200 flex items-center gap-2">
                <span>Joint Overlap:</span>
                <span className="text-emerald-700 font-bold">
                  <KatexMath math={`P(A \\cap B) = ${(results.jointAB * 100).toFixed(3)}\\%`} />
                </span>
              </div>
            </div>

            {/* SVG Venn Representation (Pure white background, bold outlines) */}
            <div className="w-full overflow-x-auto bg-white rounded-xl border border-slate-100 p-2">
              <svg viewBox={`0 0 ${vennW} ${vennH}`} className="w-full h-auto select-none bg-white">
                {/* Universe Box Omega */}
                <rect
                  x="20"
                  y="20"
                  width={vennW - 40}
                  height={vennH - 40}
                  rx="16"
                  fill="#fafaf9"
                  stroke="#0f172a"
                  strokeWidth="2.5"
                />
                <text
                  x="42"
                  y="52"
                  fontSize="16"
                  fontWeight="bold"
                  fill="#0f172a"
                  fontFamily="serif"
                >
                  Ω (Sample Space, P(Ω) = 1.0)
                </text>

                {/* Event A Circle (Left) */}
                <circle
                  cx={vennW * 0.36}
                  cy={vennH * 0.54}
                  r="85"
                  fill="#0284c7"
                  fillOpacity="0.14"
                  stroke="#0284c7"
                  strokeWidth="3"
                />

                {/* Event B Circle (Right) */}
                <circle
                  cx={vennW * 0.60}
                  cy={vennH * 0.54}
                  r="85"
                  fill="#10b981"
                  fillOpacity="0.14"
                  stroke="#10b981"
                  strokeWidth="3"
                />

                {/* Label Event A */}
                <text
                  x={vennW * 0.26}
                  y={vennH * 0.44}
                  fontSize="13"
                  fontWeight="bold"
                  fill="#0369a1"
                  fontFamily="sans-serif"
                >
                  Event A (Prior)
                </text>
                <text
                  x={vennW * 0.26}
                  y={vennH * 0.52}
                  fontSize="12"
                  fill="#0369a1"
                  fontFamily="monospace"
                  fontWeight="bold"
                >
                  P(A) = {(params.pA * 100).toFixed(2)}%
                </text>
                <text
                  x={vennW * 0.26}
                  y={vennH * 0.60}
                  fontSize="10"
                  fill="#64748b"
                  fontFamily="sans-serif"
                >
                  P(A ∩ Bᶜ) = {(jointANotB * 100).toFixed(3)}%
                </text>

                {/* Label Overlap A ∩ B */}
                <text
                  x={vennW * 0.48}
                  y={vennH * 0.50}
                  textAnchor="middle"
                  fontSize="13"
                  fontWeight="bold"
                  fill="#047857"
                  fontFamily="sans-serif"
                >
                  A ∩ B
                </text>
                <text
                  x={vennW * 0.48}
                  y={vennH * 0.58}
                  textAnchor="middle"
                  fontSize="11"
                  fontWeight="bold"
                  fill="#047857"
                  fontFamily="monospace"
                >
                  {(results.jointAB * 100).toFixed(3)}%
                </text>

                {/* Label Event B */}
                <text
                  x={vennW * 0.68}
                  y={vennH * 0.44}
                  fontSize="13"
                  fontWeight="bold"
                  fill="#047857"
                  fontFamily="sans-serif"
                >
                  Event B (Evidence)
                </text>
                <text
                  x={vennW * 0.68}
                  y={vennH * 0.52}
                  fontSize="12"
                  fill="#047857"
                  fontFamily="monospace"
                  fontWeight="bold"
                >
                  P(B) = {(results.pB * 100).toFixed(2)}%
                </text>
                <text
                  x={vennW * 0.68}
                  y={vennH * 0.60}
                  fontSize="10"
                  fill="#64748b"
                  fontFamily="sans-serif"
                >
                  P(Aᶜ ∩ B) = {(results.jointNotAB * 100).toFixed(3)}%
                </text>

                {/* Outer Complement Label */}
                <text
                  x={vennW - 50}
                  y={vennH - 35}
                  textAnchor="end"
                  fontSize="11"
                  fill="#64748b"
                  fontFamily="monospace"
                >
                  P(Aᶜ ∩ Bᶜ) = {(jointNotANotB * 100).toFixed(2)}%
                </text>
              </svg>
            </div>
          </div>

          {/* SIMULATION CARD 2: NATURAL FREQUENCY TREE & 10,000 CASES POPULATION */}
          <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-full bg-sky-500" />
                <span className="text-xs font-bold text-slate-800 font-mono tracking-wider uppercase">
                  2. Natural Frequency Tree (10,000 Individuals)
                </span>
                <span className="text-xs text-slate-600 font-serif">
                  <KatexMath math="N_{\text{total}} = 10{,}000" />
                </span>
              </div>

              <div className="text-xs font-mono bg-sky-50 text-sky-800 px-3 py-1 rounded-lg border border-sky-200">
                <KatexMath math={`P(A \\mid B) = \\frac{${popAB}}{${popBTotal}} = ${(results.pAgivenB * 100).toFixed(2)}\\%`} />
              </div>
            </div>

            {/* Tree Flow Representation */}
            <div className="space-y-3 font-mono text-xs">
              {/* Root */}
              <div className="p-3 rounded-xl bg-slate-100 border border-slate-200 font-semibold text-center text-slate-900 flex items-center justify-center gap-2">
                <span className="font-bold">Total Base Population:</span>
                <span className="text-sm font-bold text-slate-900 font-mono">10,000 Cases</span>
              </div>

              {/* Branch 1: Condition A vs A^c */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-4 rounded-xl bg-sky-50/70 border border-sky-200 text-sky-950 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-sky-900">Condition Present (A)</span>
                    <span className="font-bold text-sm text-sky-900">
                      {popA.toLocaleString()} ({(params.pA * 100).toFixed(1)}%)
                    </span>
                  </div>
                  <div className="text-[11px] space-y-1.5 pt-2 border-t border-sky-200/60 font-sans">
                    <div className="flex justify-between items-center text-emerald-800 font-medium">
                      <span>• Evidence Positive <KatexMath math="(B \mid A)" /> (True Pos):</span>
                      <strong className="font-mono text-xs">{popAB}</strong>
                    </div>
                    <div className="flex justify-between items-center text-slate-600">
                      <span>• Evidence Negative <KatexMath math="(B^c \mid A)" /> (False Neg):</span>
                      <strong className="font-mono text-xs">{popANotB}</strong>
                    </div>
                  </div>
                </div>

                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-slate-900 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-800">Condition Free (Aᶜ)</span>
                    <span className="font-bold text-sm text-slate-900">
                      {popNotA.toLocaleString()} ({(results.pNotA * 100).toFixed(1)}%)
                    </span>
                  </div>
                  <div className="text-[11px] space-y-1.5 pt-2 border-t border-slate-200 font-sans">
                    <div className="flex justify-between items-center text-amber-800 font-medium">
                      <span>• Evidence Positive <KatexMath math="(B \mid A^c)" /> (False Pos):</span>
                      <strong className="font-mono text-xs">{popNotAB}</strong>
                    </div>
                    <div className="flex justify-between items-center text-emerald-700">
                      <span>• Evidence Negative <KatexMath math="(B^c \mid A^c)" /> (True Neg):</span>
                      <strong className="font-mono text-xs">{popNotANotB}</strong>
                    </div>
                  </div>
                </div>
              </div>

              {/* Intuition Summary Pill */}
              <div className="p-3.5 rounded-xl bg-[#C6FF33]/25 border border-[#C6FF33] text-slate-900 text-xs font-sans leading-relaxed">
                <strong>Base-Rate Diagnostic Reality:</strong> Among the <strong>{popBTotal}</strong> total positive tests across the entire population,
                only <strong>{popAB}</strong> individuals genuinely possess condition A.
                The Bayesian posterior is thus{' '}
                <span className="font-mono font-bold bg-white px-2 py-0.5 rounded border border-black/10">
                  {popAB} / {popBTotal} = {(results.pAgivenB * 100).toFixed(2)}%
                </span>.
              </div>
            </div>
          </div>
        </div>

        {/* ========================================================================= */}
        {/* RIGHT COLUMN: TALL SCROLLABLE SIDEBAR FOR PARAMETERS                      */}
        {/* ========================================================================= */}
        <div className="w-full lg:w-80 xl:w-88 shrink-0 space-y-4 lg:sticky lg:top-4 lg:h-[calc(100vh-2rem)] lg:min-h-[780px] overflow-y-auto pr-1">
          {/* PARAMETER CARD 1: BAYESIAN PARAMETERS */}
          <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <Sliders className="w-4 h-4 text-slate-700" />
                <span className="font-bold text-xs tracking-wider uppercase font-mono text-slate-800">
                  Bayes Parameters
                </span>
              </div>
              <button
                type="button"
                onClick={() => setParams(DEFAULT_PARAMS)}
                className="flex items-center gap-1 text-[11px] text-slate-500 hover:text-black font-semibold transition-colors"
                title="Reset to defaults"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset</span>
              </button>
            </div>

            {/* Parameter 1: P(A) Prior */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-700 flex items-center gap-1">
                  <span>Prior Prob</span>
                  <KatexMath math="P(A)" />
                  <span>:</span>
                </span>
                <span className="font-mono font-bold text-slate-900">
                  {(params.pA * 100).toFixed(2)}%
                </span>
              </div>
              <input
                type="range"
                data-ai="probability of a"
                min="0.001"
                max="0.5"
                step="0.005"
                value={params.pA}
                onChange={(e) => handleParamChange('pA', parseFloat(e.target.value))}
                className="w-full accent-slate-900 cursor-pointer h-2 bg-slate-200 rounded-lg"
              />
              <div className="flex justify-between text-[10px] text-slate-400 font-mono">
                <span>0.1%</span>
                <span><KatexMath math="P(A^c) = " />{(results.pNotA * 100).toFixed(1)}%</span>
                <span>50%</span>
              </div>
            </div>

            {/* Parameter 2: P(B|A) Sensitivity */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-700 flex items-center gap-1">
                  <span>Likelihood</span>
                  <KatexMath math="P(B \mid A)" />
                  <span>:</span>
                </span>
                <span className="font-mono font-bold text-slate-900">
                  {(params.pBgivenA * 100).toFixed(1)}%
                </span>
              </div>
              <input
                type="range"
                data-ai="probability of b given a"
                min="0.1"
                max="1.0"
                step="0.01"
                value={params.pBgivenA}
                onChange={(e) => handleParamChange('pBgivenA', parseFloat(e.target.value))}
                className="w-full accent-slate-900 cursor-pointer h-2 bg-slate-200 rounded-lg"
              />
              <div className="flex justify-between text-[10px] text-slate-400 font-mono">
                <span>10%</span>
                <span>Sensitivity / True Positive</span>
                <span>100%</span>
              </div>
            </div>

            {/* Parameter 3: P(B|A^c) False Positive */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-700 flex items-center gap-1">
                  <span>False Alarm</span>
                  <KatexMath math="P(B \mid A^c)" />
                  <span>:</span>
                </span>
                <span className="font-mono font-bold text-slate-900">
                  {(params.pBgivenNotA * 100).toFixed(1)}%
                </span>
              </div>
              <input
                type="range"
                data-ai="probability of b given not a"
                min="0.001"
                max="0.3"
                step="0.005"
                value={params.pBgivenNotA}
                onChange={(e) => handleParamChange('pBgivenNotA', parseFloat(e.target.value))}
                className="w-full accent-slate-900 cursor-pointer h-2 bg-slate-200 rounded-lg"
              />
              <div className="flex justify-between text-[10px] text-slate-400 font-mono">
                <span>0.1%</span>
                <span>False Positive Rate</span>
                <span>30%</span>
              </div>
            </div>
          </div>

          {/* PARAMETER CARD 2: POSTERIOR RESULT CARD */}
          <div className="bg-[#0F172A] text-white rounded-2xl p-5 shadow-sm space-y-3 border border-slate-800">
            <div className="flex items-center justify-between pb-2 border-b border-slate-800">
              <span className="text-xs font-mono text-[#C6FF33] font-semibold tracking-wide uppercase flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                Posterior Inference
              </span>
              <span className="text-[11px] text-slate-400 font-mono">
                <KatexMath math="P(A \mid B)" className="text-slate-300" />
              </span>
            </div>

            <div>
              <span className="text-xs text-slate-400 block">Posterior Probability:</span>
              <div className="text-3xl font-extrabold text-[#C6FF33] tracking-tight mt-1">
                {(results.pAgivenB * 100).toFixed(2)}%
              </div>
              <p className="text-[11px] text-slate-400 mt-1 leading-relaxed">
                Probability hypothesis A is true given that evidence B is observed.
              </p>
            </div>

            <div className="pt-2 border-t border-slate-800 space-y-1.5 text-xs">
              <div className="flex justify-between text-slate-300">
                <span>Total Evidence <KatexMath math="P(B)" className="text-slate-300" />:</span>
                <span className="font-mono font-bold text-white">{(results.pB * 100).toFixed(2)}%</span>
              </div>
              <div className="flex justify-between text-slate-300">
                <span>Negative Posterior <KatexMath math="P(A \mid B^c)" className="text-slate-300" />:</span>
                <span className="font-mono text-[#C6FF33]">{(results.pAgivenNotB * 100).toFixed(3)}%</span>
              </div>
            </div>
          </div>

          {/* PARAMETER CARD 3: PRESET SCENARIOS */}
          <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-sm space-y-3">
            <span className="text-xs font-bold text-slate-700 block border-b border-slate-100 pb-2">
              Verification Scenarios:
            </span>
            <div className="space-y-1.5">
              {PRESET_SCENARIOS.map((preset, idx) => (
                <button
                  key={preset.name}
                  type="button"
                  onClick={() => handlePresetSelect(idx)}
                  className={`w-full p-2.5 rounded-lg border text-left transition-colors flex items-center justify-between ${
                    activePreset === idx
                      ? 'bg-slate-900 text-white border-black font-bold'
                      : 'border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-800'
                  }`}
                >
                  <span className="text-xs font-semibold">{preset.name}</span>
                  <span className={`text-[10px] font-mono ${activePreset === idx ? 'text-slate-300' : 'text-slate-500'}`}>
                    <KatexMath math={preset.latexLabel} className={activePreset === idx ? 'text-slate-300' : 'text-slate-500'} />
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* FULL-WIDTH CARD: MATHEMATICAL INVARIANTS & BAYESIAN INFERENCE             */}
      {/* ========================================================================= */}
      <div className="w-full pt-2">
        <div className="bg-white border border-slate-200/90 rounded-2xl p-6 sm:p-7 shadow-xs space-y-6">
          {/* Header & Badges */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                <h3 className="text-sm font-mono font-bold tracking-wider uppercase text-slate-800">
                  Mathematical Invariants & Bayesian Analytical Quantities
                </h3>
              </div>
              <p className="text-xs text-slate-500">
                Axiomatic probability relations, Law of Total Probability verification, and Bayesian diagnostics.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg font-mono text-xs font-semibold border ${
                results.isIndependent
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-amber-50 border-amber-200 text-amber-800'
              }`}>
                {results.isIndependent ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                )}
                <span>{results.isIndependent ? 'Events Independent' : 'Events Statistically Dependent'}</span>
              </span>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-slate-100 border border-slate-200 text-slate-700 font-mono text-xs font-semibold">
                <KatexMath math="P(B) + P(B^c) = 1.000" />
              </span>
            </div>
          </div>

          {/* Analytical Formulation Banner */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-slate-500 block">
                Bayes' Theorem Analytical Formulation:
              </span>
              <div className="text-base text-slate-900 font-semibold">
                <KatexMath math="P(A \mid B) = \frac{P(B \mid A) P(A)}{P(B)} = \frac{P(B \mid A) P(A)}{P(B \mid A) P(A) + P(B \mid A^c) P(A^c)}" />
              </div>
            </div>

            <div className="space-y-1 border-t md:border-t-0 md:border-l border-slate-200 pt-2 md:pt-0 md:pl-5">
              <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-slate-500 block">
                Law of Total Probability:
              </span>
              <div className="text-sm text-slate-700 font-mono">
                <KatexMath math="P(B) = P(A \cap B) + P(A^c \cap B)" />
              </div>
            </div>
          </div>

          {/* Full-Width Multi-Column Analytical Table */}
          <div className="w-full overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50/90 border-b border-slate-200 text-slate-600 font-mono uppercase text-[11px]">
                  <th className="py-3 px-4 font-bold">Quantity</th>
                  <th className="py-3 px-4 font-bold">Analytical Formulation</th>
                  <th className="py-3 px-4 font-bold">Evaluated Metric</th>
                  <th className="py-3 px-4 font-bold">Mathematical Invariant / Diagnostic</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono">
                {/* 1. Prior Probability */}
                <tr className="hover:bg-slate-50/60 transition-colors">
                  <td className="py-3.5 px-4 font-semibold text-slate-900 font-sans">
                    Prior Probability <KatexMath math="P(A)" />
                  </td>
                  <td className="py-3.5 px-4 text-slate-700">
                    <KatexMath math="P(A) \in [0, 1]" />
                  </td>
                  <td className="py-3.5 px-4 font-bold text-slate-900">
                    {(params.pA * 100).toFixed(3)}%
                  </td>
                  <td className="py-3.5 px-4 text-slate-600 font-sans text-xs">
                    Baseline hypothesis likelihood prior to observation.
                  </td>
                </tr>

                {/* 2. Total Evidence Marginal */}
                <tr className="hover:bg-slate-50/60 transition-colors">
                  <td className="py-3.5 px-4 font-semibold text-slate-900 font-sans">
                    Marginal Evidence <KatexMath math="P(B)" />
                  </td>
                  <td className="py-3.5 px-4 text-slate-700">
                    <KatexMath math="P(B \mid A)P(A) + P(B \mid A^c)P(A^c)" />
                  </td>
                  <td className="py-3.5 px-4 font-bold text-slate-900">
                    {(results.pB * 100).toFixed(3)}%
                  </td>
                  <td className="py-3.5 px-4 text-slate-600 font-sans text-xs">
                    Law of Total Probability partition over <KatexMath math="\{A, A^c\}" />.
                  </td>
                </tr>

                {/* 3. Posterior Probability */}
                <tr className="hover:bg-slate-50/60 transition-colors">
                  <td className="py-3.5 px-4 font-semibold text-slate-900 font-sans">
                    Posterior Probability <KatexMath math="P(A \mid B)" />
                  </td>
                  <td className="py-3.5 px-4 text-slate-700">
                    <KatexMath math="\frac{P(B \mid A)P(A)}{P(B)}" />
                  </td>
                  <td className="py-3.5 px-4 font-bold text-emerald-700 text-sm">
                    {(results.pAgivenB * 100).toFixed(3)}%
                  </td>
                  <td className="py-3.5 px-4 text-slate-600 font-sans text-xs">
                    Updated belief given evidence B was detected.
                  </td>
                </tr>

                {/* 4. Posterior under Negative Evidence */}
                <tr className="hover:bg-slate-50/60 transition-colors">
                  <td className="py-3.5 px-4 font-semibold text-slate-900 font-sans">
                    Negative Posterior <KatexMath math="P(A \mid B^c)" />
                  </td>
                  <td className="py-3.5 px-4 text-slate-700">
                    <KatexMath math="\frac{(1 - P(B \mid A)) P(A)}{1 - P(B)}" />
                  </td>
                  <td className="py-3.5 px-4 font-bold text-sky-700">
                    {(results.pAgivenNotB * 100).toFixed(3)}%
                  </td>
                  <td className="py-3.5 px-4 text-slate-600 font-sans text-xs">
                    Residual probability of A after a negative test.
                  </td>
                </tr>

                {/* 5. Joint Probability */}
                <tr className="hover:bg-slate-50/60 transition-colors">
                  <td className="py-3.5 px-4 font-semibold text-slate-900 font-sans">
                    Joint Probability <KatexMath math="P(A \cap B)" />
                  </td>
                  <td className="py-3.5 px-4 text-slate-700">
                    <KatexMath math="P(B \mid A) \cdot P(A)" />
                  </td>
                  <td className="py-3.5 px-4 font-bold text-slate-900">
                    {(results.jointAB * 100).toFixed(3)}%
                  </td>
                  <td className="py-3.5 px-4 text-slate-600 font-sans text-xs">
                    Intersection probability of both events co-occurring.
                  </td>
                </tr>

                {/* 6. Independence Diagnostic */}
                <tr className="hover:bg-slate-50/60 transition-colors bg-slate-50/40">
                  <td className="py-3.5 px-4 font-semibold text-slate-900 font-sans">
                    Independence Invariant
                  </td>
                  <td className="py-3.5 px-4 text-slate-700">
                    <KatexMath math="|P(A \cap B) - P(A)P(B)|" />
                  </td>
                  <td className="py-3.5 px-4 font-bold text-slate-800">
                    {(results.independenceDiff * 100).toFixed(3)}%
                  </td>
                  <td className="py-3.5 px-4 text-slate-600 font-sans text-xs">
                    {results.isIndependent
                      ? 'Zero correlation: events are statistically independent.'
                      : 'Non-zero difference confirms statistical dependence.'}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
