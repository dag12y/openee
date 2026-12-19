import React from 'react';
import { ArrowRight } from 'lucide-react';

export interface SignalBlock {
  label: string;
  detail?: string;
  active?: boolean;
}

interface SignalFlowStripProps {
  blocks: SignalBlock[];
}

export const SignalFlowStrip: React.FC<SignalFlowStripProps> = ({ blocks }) => {
  return (
    <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl px-3 py-2 flex items-center gap-1.5 overflow-x-auto">
      {blocks.map((block, idx) => (
        <React.Fragment key={idx}>
          <div
            className={`px-2.5 py-1 rounded-md border text-[11px] whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
              block.active
                ? 'bg-[var(--raised)] border-[var(--action)] text-[var(--action)] font-semibold'
                : 'bg-[var(--raised)] border-[var(--border)] text-[var(--ink)] font-medium'
            }`}
          >
            <span>{block.label}</span>
            {block.detail && (
              <span className="font-mono text-[10px] text-[var(--muted)]">{block.detail}</span>
            )}
          </div>
          {idx < blocks.length - 1 && (
            <ArrowRight className="w-3.5 h-3.5 text-[var(--action)] shrink-0" />
          )}
        </React.Fragment>
      ))}
    </div>
  );
};
