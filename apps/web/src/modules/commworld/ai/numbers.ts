import type { CommModScheme, CommSimParams } from '../state';

type Limit = [label: string, min: number, max: number, step: number, unit: string, mode?: CommModScheme];

// Bounds match CommWorldView. Relative commands without a magnitude move one slider step.
export const limits = {
  fcHz: ['carrier frequency', 4500, 15000, 100, 'Hz'],
  fmHz: ['message frequency', 200, 2400, 50, 'Hz'],
  AmV: ['message amplitude', 0.2, 2, 0.1, 'V'],
  mu: ['modulation index', 0.1, 1.6, 0.05, '', 'AM'],
  vestigeRatio: ['vestige ratio', 0.1, 0.5, 0.05, '', 'VSB'],
  deltaFHz: ['frequency deviation', 200, 5000, 100, 'Hz', 'FM'],
  kpRadPerV: ['phase sensitivity', 0.2, 3, 0.1, 'rad/V', 'PM'],
  txPowerW: ['transmit power', 1, 100, 1, 'W'],
  noiseLevel: ['channel noise', 0, 0.25, 0.005, ''],
  rxTuningFreqHz: ['receiver tuning', 4500, 15000, 100, 'Hz'],
  rxVolume: ['volume', 0, 1, 0.05, ''],
  localPhaseErrorDeg: ['phase error', 0, 180, 5, '°'],
} satisfies Partial<Record<keyof CommSimParams, Limit>>;

export type Field = keyof typeof limits;

export function clarify(): never {
  throw new Error('Please name one control per instruction, with a value or direction.');
}

function convert(raw: string, unit: string, field: Field) {
  const match = /^([+]?(?:\d*\.\d+|\d+))\s*([a-z°%/]*)$/.exec(raw);
  if (!match) return clarify();
  const value = Number(match[1]);
  const suffix = match[2]!;
  if (unit === 'Hz' && /^(khz|kilohertz)$/.test(suffix)) return value * 1000;
  if (suffix === '%' && (field === 'rxVolume' || field === 'mu')) return value / 100;
  const units: Record<string, string[]> = {
    Hz: ['hz', 'hertz'], V: ['v', 'volt', 'volts'], W: ['w', 'watt', 'watts'],
    '°': ['°', 'deg', 'degree', 'degrees'], 'rad/V': ['rad/v'], '': [],
  };
  if (suffix && !units[unit]!.includes(suffix)) {
    throw new Error(`Use ${unit || 'a unitless value'} for ${limits[field][0]}.`);
  }
  return value;
}

export function setNumber(
  params: CommSimParams, field: Field, verb: string, argument: string,
) {
  const [name, min, max, step, unit, scheme]: Limit = limits[field];
  const previous = params[field];
  let value: number;
  if (verb === 'double' || verb === 'halve') {
    if (argument) return clarify();
    value = previous * (verb === 'double' ? 2 : 0.5);
  } else if (/^(increase|raise|boost|turn up|add more|more|add|lower|decrease|reduce|less|turn down)$/.test(verb)) {
    const sign = /^(lower|decrease|reduce|less|turn down)$/.test(verb) ? -1 : 1;
    if (argument.startsWith('to ')) {
      value = convert(argument.slice(3), unit, field);
      if ((value - previous) * sign < 0) return clarify();
    } else {
      const amount = argument ? convert(argument.replace(/^by /, ''), unit, field) : step;
      value = previous + sign * amount;
    }
  } else {
    if (!/^(set|adjust|make|change|put|tune|)$/.test(verb)) return clarify();
    value = convert(argument.replace(/^(to |at |=\s*)/, ''), unit, field);
  }
  // Suppress floating-point noise from relative steps before checking bounds.
  value = Number(value.toPrecision(12));
  if (!Number.isFinite(value) || value < min || value > max) {
    throw new Error(`Choose ${name} between ${min} and ${max} ${unit}.`);
  }
  params[field] = value;
  if (field === 'noiseLevel') params.awgnEnabled = true;
  const display = unit === 'Hz' && params[field] >= 1000
    ? `${params[field] / 1000} kHz` : `${params[field]} ${unit}`.trim();
  return { scheme, description: `set ${name} to ${display}` };
}
