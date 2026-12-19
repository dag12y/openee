import React from 'react';
import { LatexText } from './Latex';

interface DarkSliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  formatValue?: (v: number) => string;
  minLabel?: string;
  maxLabel?: string;
  onChange: (val: number) => void;
  disabled?: boolean;
}

export const DarkSlider: React.FC<DarkSliderProps> = ({
  label,
  value,
  min,
  max,
  step,
  unit = '',
  formatValue,
  minLabel,
  maxLabel,
  onChange,
  disabled = false,
}) => {
  const display = formatValue
    ? formatValue(value)
    : value.toFixed(step < 0.1 ? 2 : step < 1 ? 1 : 0);
  return (
    <div className={`space-y-1 ${disabled ? 'opacity-45 pointer-events-none' : ''}`}>
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[11px] font-medium text-[var(--muted)] truncate">
          <LatexText text={label} />
        </span>
        <span className="font-mono text-xs font-semibold text-[var(--ink)] tabular-nums whitespace-nowrap shrink-0">
          {display}
          {unit && <span className="text-[10px] font-normal text-[var(--muted)] ml-1">{unit}</span>}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        className="studio-slider w-full cursor-pointer"
      />
      {(minLabel || maxLabel) && (
        <div className="flex items-center justify-between text-[9px] font-mono text-[var(--muted)] tabular-nums">
          <span>{minLabel ? <LatexText text={minLabel} /> : null}</span>
          <span>{maxLabel ? <LatexText text={maxLabel} /> : null}</span>
        </div>
      )}
    </div>
  );
};

interface DarkSegmentedOption<T extends string> {
  value: T;
  label: string;
}

interface DarkSegmentedProps<T extends string> {
  label?: string;
  value: T;
  options: DarkSegmentedOption<T>[];
  onChange: (val: T) => void;
}

export function DarkSegmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: DarkSegmentedProps<T>) {
  return (
    <div className="space-y-1">
      {label && (
        <div className="text-[11px] font-medium text-[var(--muted)]">
          <LatexText text={label} />
        </div>
      )}
      <div className="flex bg-[var(--raised)] p-0.5 rounded-lg border border-[var(--border)]">
        {options.map((opt) => {
          const active = opt.value === value;
          return (
            <button
              key={opt.value}
              type="button"
              onClick={() => onChange(opt.value)}
              className={`flex-1 px-2 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-[var(--action)] text-[var(--on-action)] font-semibold'
                  : 'text-[var(--muted)] hover:text-[var(--ink)]'
              }`}
            >
              <LatexText text={opt.label} />
            </button>
          );
        })}
      </div>
    </div>
  );
}

interface DarkSectionHeaderProps {
  index: string;
  title: string;
}

export const DarkSectionHeader: React.FC<DarkSectionHeaderProps> = ({ index, title }) => (
  <div className="text-[10px] font-mono font-semibold uppercase tracking-wider text-[var(--action-text)] border-b border-[var(--border)] pb-1">
    {index} / <LatexText text={title} />
  </div>
);

interface DarkMetricBoxProps {
  label: string;
  value: string;
  accent?: 'lime' | 'amber' | 'cyan' | 'rose' | 'white';
}

export const DarkMetricBox: React.FC<DarkMetricBoxProps> = ({ label, value, accent = 'white' }) => {
  const colorClass =
    accent === 'lime'
      ? 'text-[var(--action-text)]'
      : accent === 'amber'
      ? 'text-[var(--action-text)]'
      : accent === 'cyan'
      ? 'text-[var(--action-text)]'
      : accent === 'rose'
      ? 'text-[var(--error)]'
      : 'text-[var(--ink)]';

  return (
    <div className="bg-[var(--raised)] border border-[var(--border)] rounded-lg px-2.5 py-2 tabular-nums">
      <div className="text-[9px] font-mono tracking-wider text-[var(--muted)] truncate">
        <LatexText text={label} />
      </div>
      <div className={`text-xs font-mono font-semibold mt-0.5 tabular-nums truncate ${colorClass}`}>
        <LatexText text={value} />
      </div>
    </div>
  );
};
