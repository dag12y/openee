import React, { useState } from 'react';
import { ChevronDown, ChevronUp, BookOpen, Calculator, Info } from 'lucide-react';

export interface CalculationStep {
  equation: string;
  variableDefinitions: { symbol: string; name: string; value: string; unit: string }[];
  substitution: string;
  result: string;
  unit: string;
  engineeringInterpretation: string;
}

interface TheoryPanelProps {
  title: string;
  conceptSummary: string;
  steps: CalculationStep[];
  defaultOpen?: boolean;
}

export const TheoryCalculationsPanel: React.FC<TheoryPanelProps> = ({
  title,
  conceptSummary,
  steps,
  defaultOpen = false,
}) => {
  const [isOpen, setIsOpen] = useState(defaultOpen);

  return (
    <div className="openee-explanation-wrap">
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={() => setIsOpen(!isOpen)}
        className="s3-keypad-toggle openee-explanation-btn"
      >
        <span>{isOpen ? 'Hide explanation' : 'Show explanation'}</span>
        {isOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
      </button>

      {isOpen && (
        <div className="openee-explanation-panel space-y-4">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--border)]">
            <div className="flex items-center gap-2">
              <Calculator className="w-4 h-4 text-[var(--action)]" />
              <h4 className="text-sm font-semibold text-[var(--ink)]">{title}</h4>
            </div>
          </div>

          <div className="flex items-start gap-2.5 p-3 rounded-lg bg-[var(--raised)] border border-[var(--border)] text-xs text-[var(--ink)]">
            <BookOpen className="w-4 h-4 text-[var(--action)] shrink-0 mt-0.5" />
            <p className="leading-relaxed">{conceptSummary}</p>
          </div>

          {/* Steps */}
          <div className="space-y-4">
            {steps.map((st, idx) => (
              <div
                key={idx}
                className="p-3.5 bg-[var(--panel)] border border-[var(--border)] rounded-lg space-y-3"
              >
                {/* Equation */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 mb-1 border-b border-[var(--border)]">
                  <span className="text-xs font-bold text-[var(--ink)] shrink-0">
                    Step {idx + 1}. Mathematical Model
                  </span>
                  <div className="px-3 py-1.5 bg-[var(--raised)] rounded-md font-mono text-xs font-semibold text-[var(--action)] max-w-full overflow-x-auto">
                    {st.equation}
                  </div>
                </div>

                {/* Variables Definition Table */}
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[var(--border)] text-[var(--muted)]">
                        <th className="py-1 px-2 font-medium">Variable</th>
                        <th className="py-1 px-2 font-medium">Definition</th>
                        <th className="py-1 px-2 font-medium">Active Value</th>
                        <th className="py-1 px-2 font-medium">Unit</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border)] font-mono text-[11px]">
                      {st.variableDefinitions.map((vd, vIdx) => (
                        <tr key={vIdx} className="hover:bg-[var(--raised)]">
                          <td className="py-1 px-2 font-semibold text-[var(--action)]">{vd.symbol}</td>
                          <td className="py-1 px-2 font-sans text-[var(--ink)]">{vd.name}</td>
                          <td className="py-1 px-2 text-[var(--ink)] font-bold">{vd.value}</td>
                          <td className="py-1 px-2 text-[var(--muted)]">{vd.unit}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Substitution & Result */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                  <div className="p-2.5 bg-[var(--raised)] rounded-md border border-[var(--border)]">
                    <span className="block text-[11px] font-medium text-[var(--muted)] mb-1">
                      Step-by-step Substitution:
                    </span>
                    <span className="font-mono text-xs text-[var(--ink)] break-all">
                      {st.substitution}
                    </span>
                  </div>

                  <div className="p-2.5 bg-[var(--raised)] rounded-md border border-[var(--action)]/30 flex items-center justify-between">
                    <div>
                      <span className="block text-[11px] font-medium text-[var(--muted)]">
                        Computed Result:
                      </span>
                      <span className="font-mono text-base font-bold text-[var(--action)]">
                        {st.result} <span className="text-xs font-normal">{st.unit}</span>
                      </span>
                    </div>
                  </div>
                </div>

                {/* Engineering Interpretation */}
                <div className="flex items-start gap-2 pt-1 text-xs text-[var(--muted)]">
                  <Info className="w-3.5 h-3.5 text-[var(--action)] shrink-0 mt-0.5" />
                  <p className="leading-relaxed">
                    <strong className="text-[var(--ink)]">Engineering Interpretation:</strong>{' '}
                    {st.engineeringInterpretation}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
