import { clarify } from './commands';
import type { Control } from './lab-controls';

const unitNames: Record<string, string> = {
  ohms: 'ω', ohm: 'ω', kohm: 'kω', kohms: 'kω', uf: 'µf', 'μf': 'µf',
  microfarads: 'µf', millihenries: 'mh',
  volt: 'v', volts: 'v', millivolts: 'mv', hertz: 'hz', kilohertz: 'khz',
  deg: '°', degrees: '°', degree: '°', seconds: 's', second: 's', milliseconds: 'ms',
};
const ratios = new Set(['duty cycle', 'modulation index', 'vestige ratio', 'probability',
  'success probability', 'wiper', 'coupling', 'amplitude ratio']);

function quantity(text: string, control: Control) {
  const match = /^([+-]?(?:\d*\.\d+|\d+))\s*([a-z°%/ωµμ]*)$/.exec(text);
  if (!match) return clarify();
  const n = Number(match[1]);
  const from = unitNames[match[2]!] ?? match[2]!;
  const to = control.unit.toLowerCase();
  if (!from || from === to) return n;
  if (from === 'kω' && to === 'ω') return n * 1000;
  if (from === '%' && ratios.has(control.name)) return n / 100;
  if ((from === 'khz' && to === 'hz') || (from === 's' && to === 'ms')) return n * 1000;
  if (from === 'hz' && to === 'khz' || from === 'ms' && to === 's' || from === 'mv' && to === 'v') return n / 1000;
  throw new Error(`Use ${control.unit || 'a unitless value'} for ${control.name}.`);
}

export function adjust(control: Control, verb: string, arg: string) {
  const { value, min, max, step, name, unit, input } = control;
  let result: number;
  if (verb === 'double' || verb === 'halve') {
    if (arg) return clarify();
    result = value * (verb === 'double' ? 2 : .5);
  } else if (/^(increase|raise|boost|turn up|add more|more|add|lower|decrease|reduce|less|turn down)$/.test(verb)) {
    const sign = /^(lower|decrease|reduce|less|turn down)$/.test(verb) ? -1 : 1;
    if (arg.startsWith('to ')) {
      result = quantity(arg.slice(3), control);
      if ((result - value) * sign < 0) return clarify();
    } else {
      const amount = arg ? quantity(arg.replace(/^by /, ''), control) : step;
      if (amount < 0) return clarify();
      result = value + sign * amount;
    }
  } else {
    if (!/^(set|adjust|make|change|put|)$/.test(verb)) return clarify();
    result = quantity(arg.replace(/^(to |at |=\s*)/, ''), control);
  }
  result = Number(result.toPrecision(12));
  if (!Number.isFinite(result) || result < min || result > max) {
    const range = Number.isFinite(max) ? `between ${min} and ${max}` : `at least ${min}`;
    throw new Error(`Choose ${name} ${range} ${unit}.`);
  }
  if (input.type === 'range') {
    const probe = input.cloneNode(false) as HTMLInputElement;
    probe.value = String(result);
    if (probe.valueAsNumber !== result) {
      throw new Error(`Use increments of ${step} ${unit} for ${name}. Nearest setting is ${probe.value} ${unit}.`);
    }
  }
  return result;
}
