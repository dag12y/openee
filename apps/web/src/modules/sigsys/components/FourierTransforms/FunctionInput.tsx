/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  CheckCircle2,
  AlertCircle,
  HelpCircle,
  Sparkles,
  ChevronDown,
  ChevronUp,
  Delete,
  Calculator,
} from 'lucide-react';
import KatexMath from './KatexMath';
import { expressionToLatex } from './mathParser';

export interface PresetItem {
  label: string;
  expression: string;
  description: string;
  latexDisplay?: string;
}

interface FunctionInputProps {
  value: string;
  onChange: (val: string) => void;
  isValid: boolean;
  errorMessage?: string;
  presets?: PresetItem[];
  variableName?: string; // 't' or 'n' or 's'
  placeholder?: string;
  label?: string;
  allowKeypad?: boolean;
}

export default function FunctionInput({
  value,
  onChange,
  isValid,
  errorMessage,
  presets = [],
  variableName = 't',
  placeholder = 'sin(2*pi*t) + 0.5*cos(4*pi*t)',
  label,
  allowKeypad = true,
}: FunctionInputProps) {
  const [showKeypad, setShowKeypad] = useState<boolean>(true);
  const [showGuide, setShowGuide] = useState<boolean>(false);

  // Quick insertion into expression
  const insertToken = (token: string) => {
    if (token === 'CLEAR') {
      onChange('');
      return;
    }
    if (token === 'BACK') {
      onChange(value.slice(0, -1));
      return;
    }
    onChange(value + token);
  };

  // Convert currently typed expression into LaTeX for instant preview
  const previewLatex = React.useMemo(() => {
    if (!value.trim()) return `x(${variableName}) = 0`;
    const body = expressionToLatex(value, variableName);
    return `x(${variableName}) = ${body}`;
  }, [value, variableName]);

  return (
    <div className="space-y-3 font-sans">
      {/* Title & Help Link */}
      <div className="flex items-center justify-between">
        <label className="text-xs font-bold text-[#0F172A] flex items-center gap-2">
          <span>{label || `Signal Expression x(${variableName})`}</span>
          <span className="font-mono text-[11px] text-slate-500 font-normal">
            (Independent variable: <code className="text-black font-bold bg-slate-100 px-1.5 py-0.5 rounded">{variableName}</code>)
          </span>
        </label>

        <div className="flex items-center gap-2 text-xs">
          {allowKeypad && (
            <button
              type="button"
              onClick={() => setShowKeypad(!showKeypad)}
              className="text-xs font-semibold text-slate-600 hover:text-black flex items-center gap-1 transition-colors px-2 py-0.5 rounded-lg border border-slate-200 bg-slate-50"
            >
              <Calculator className="w-3.5 h-3.5" />
              <span>{showKeypad ? 'Hide Keypad' : 'Quick Keypad'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowGuide(!showGuide)}
            className="text-xs font-semibold text-slate-600 hover:text-black flex items-center gap-1 transition-colors px-2 py-0.5 rounded-lg border border-slate-200 bg-slate-50"
          >
            <HelpCircle className="w-3.5 h-3.5" />
            <span>Syntax Help</span>
            {showGuide ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          </button>
        </div>
      </div>

      {/* Main Input Box with Status Icon */}
      <div className="relative">
        <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none font-mono text-xs font-bold text-slate-400">
          x({variableName}) =
        </div>
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          spellCheck={false}
          autoComplete="off"
          className={`w-full pl-20 pr-10 py-3 bg-white border-2 rounded-xl font-mono text-xs sm:text-sm text-[#0F172A] focus:outline-none transition-all shadow-xs ${
            isValid
              ? 'border-slate-300 focus:border-[#0F172A]'
              : 'border-rose-400 bg-rose-50/20 text-rose-900 focus:border-rose-500'
          }`}
        />
        <div className="absolute inset-y-0 right-0 pr-3 flex items-center">
          {isValid ? (
            <CheckCircle2 className="w-5 h-5 text-emerald-600" />
          ) : (
            <AlertCircle className="w-5 h-5 text-rose-500" />
          )}
        </div>
      </div>

      {/* Live LaTeX Formula Preview Box */}
      <div className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs">
        <div className="flex items-center gap-2 overflow-x-auto scrollbar-none py-0.5">
          <span className="text-[10px] font-mono font-bold text-slate-400 uppercase tracking-wider shrink-0">
            Rendered Math:
          </span>
          <div className="text-sm font-serif">
            <KatexMath math={previewLatex} />
          </div>
        </div>

        {value.trim() && (
          <button
            type="button"
            onClick={() => onChange('')}
            className="text-[11px] font-mono text-slate-400 hover:text-rose-600 px-2 py-0.5 rounded transition-colors shrink-0"
          >
            Clear
          </button>
        )}
      </div>

      {/* Error Message if invalid */}
      {!isValid && errorMessage && (
        <div className="flex items-start gap-2 px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs animate-shake">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
          <div className="space-y-0.5">
            <div className="font-bold">Input Error:</div>
            <div>{errorMessage}</div>
            <div className="text-[11px] text-rose-600">
              Tip: Click on any Canonical Preset below or use the quick buttons.
            </div>
          </div>
        </div>
      )}

      {/* Interactive Desmos-like Math Keypad */}
      {allowKeypad && showKeypad && (
        <div className="p-3 bg-slate-100/80 border border-slate-200 rounded-xl space-y-2 animate-fade-in">
          <div className="flex items-center justify-between text-[11px] font-mono text-slate-500">
            <span className="font-semibold">Quick Math Keypad (Click to insert):</span>
            <span className="text-slate-400">Clicking appends into equation</span>
          </div>

          <div className="flex flex-wrap gap-1.5 text-xs font-mono">
            {/* Variables and Constants */}
            {[variableName, 'pi', 'e', '(', ')'].map((btn) => (
              <button
                key={btn}
                type="button"
                onClick={() => insertToken(btn === 'pi' ? 'pi' : btn)}
                className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 hover:border-black font-bold text-slate-800 shadow-2xs transition-all"
              >
                {btn === 'pi' ? 'π' : btn}
              </button>
            ))}

            <div className="w-[1px] h-6 bg-slate-300 mx-1 self-center" />

            {/* Common Signal Operators */}
            {['+', '-', '*', '/', '^2', '^'].map((op) => (
              <button
                key={op}
                type="button"
                onClick={() => insertToken(op)}
                className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 hover:border-black font-bold text-slate-800 shadow-2xs transition-all"
              >
                {op}
              </button>
            ))}

            <div className="w-[1px] h-6 bg-slate-300 mx-1 self-center" />

            {/* Standard Signal Functions */}
            {[
              { label: 'sin()', val: `sin(${variableName})` },
              { label: 'cos()', val: `cos(${variableName})` },
              { label: 'exp()', val: `exp(-${variableName})` },
              { label: 'u(t)', val: `u(${variableName})` },
              { label: 'rect()', val: `rect(${variableName})` },
              { label: 'sinc()', val: `sinc(${variableName})` },
              { label: 'tri()', val: `tri(${variableName})` },
              { label: 'square()', val: `square(${variableName})` },
              { label: 'sqrt()', val: `sqrt(${variableName})` },
            ].map((f) => (
              <button
                key={f.label}
                type="button"
                onClick={() => insertToken(f.val)}
                className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:bg-[#C6FF33] hover:text-black hover:border-black/30 font-semibold text-slate-700 shadow-2xs transition-all"
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Syntax Guide Dropdown Panel */}
      {showGuide && (
        <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl text-xs space-y-2 text-slate-700 animate-fade-in font-sans">
          <div className="font-bold text-slate-900">Easy Input Grammar & Examples:</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] font-mono">
            <div className="bg-white p-2.5 rounded-lg border border-slate-200 space-y-1">
              <span className="font-bold text-black font-sans">Trig & Periodic Waves:</span>
              <div><code>sin(2*pi*t)</code> - Sine wave</div>
              <div><code>cos(4*pi*t) + 0.5*sin(6*pi*t)</code> - Harmonic sum</div>
              <div><code>square(t)</code> - Standard square wave</div>
            </div>
            <div className="bg-white p-2.5 rounded-lg border border-slate-200 space-y-1">
              <span className="font-bold text-black font-sans">Pulses & Steps:</span>
              <div><code>u(t)</code> - Unit step function (Heaviside)</div>
              <div><code>rect(t)</code> - Rectangular window pulse</div>
              <div><code>sinc(t)</code> - Sinc pulse (sin(πt)/(πt))</div>
            </div>
            <div className="bg-white p-2.5 rounded-lg border border-slate-200 space-y-1">
              <span className="font-bold text-black font-sans">Decaying Exponentials:</span>
              <div><code>exp(-t) * u(t)</code> - Damped decay</div>
              <div><code>exp(-0.5*t) * cos(3*pi*t)</code> - Damped sinusoid</div>
            </div>
            <div className="bg-white p-2.5 rounded-lg border border-slate-200 space-y-1">
              <span className="font-bold text-black font-sans">Piecewise Intervals:</span>
              <div><code>t &lt; 1 ? 1 : -1</code> - Square pulse</div>
              <div><code>t &gt;= 0 ? exp(-2*t) : 0</code> - Causal pulse</div>
            </div>
          </div>
        </div>
      )}

      {/* Preset Cards */}
      {presets.length > 0 && (
        <div className="space-y-2 pt-1">
          <span className="text-[11px] font-bold text-slate-600 uppercase tracking-wider flex items-center gap-1 font-mono">
            <Sparkles className="w-3.5 h-3.5 text-black" />
            Canonical Signal Presets:
          </span>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2">
            {presets.map((p, idx) => {
              const isSelected = value === p.expression;
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => onChange(p.expression)}
                  className={`p-2.5 rounded-xl text-left transition-all border flex flex-col justify-between ${
                    isSelected
                      ? 'bg-[#C6FF33] text-black border-black/30 font-bold shadow-xs'
                      : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-200'
                  }`}
                >
                  <span className="text-xs font-bold leading-tight truncate">{p.label}</span>
                  <span className="text-[10px] font-mono text-slate-500 mt-1 truncate">
                    {p.expression}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
