// Compact net description. Pin order follows the OpenEE component catalogue.
// Each row names a component followed by its nets. Only bounded SI values
// parsed from the request are allowed to fill the component parameters.
export interface Design {
  family: 'half' | 'bridge' | 'divider' | 'rl-low' | 'rl-high' | 'led';
  inductance: number;
  voltage: number;
  frequency: number;
  load: number;
  upper: number;
  capacitance: number;
  scope: boolean;
}
export interface CircuitPlan extends Design {
  rows: string[];
}

export function referenceRows(d: Design) {
  const rows = ['ground 0'];
  const branches = {
    divider: ['dc_source in 0', 'resistor in out', 'resistor out 0'],
    half: ['ac_source in 0', 'diode in out', 'resistor out 0'],
    bridge: ['ac_source in ret', 'diode in out', 'diode ret out', 'diode 0 in', 'diode 0 ret', 'resistor out 0'],
    'rl-low': ['ac_source in 0', 'inductor in out', 'resistor out 0'],
    'rl-high': ['ac_source in 0', 'resistor in out', 'inductor out 0'],
    led: ['dc_source in 0', 'resistor in out', 'led out 0'],
  };
  if (!Object.hasOwn(branches, d.family)) throw new Error('Unsupported circuit family.');
  rows.push(...branches[d.family]);
  if (d.capacitance) rows.push('capacitor out 0');
  if (d.scope) rows.push('oscilloscope out 0');
  rows.push('voltmeter out 0');
  return rows;
}

export function validatePlan(d: Design, rows: unknown): CircuitPlan {
  const expected = referenceRows(d);
  if (
    !Array.isArray(rows) ||
    rows.length !== expected.length ||
    expected.some((row) => !rows.includes(row)) ||
    typeof d.scope !== 'boolean' ||
    !Number.isFinite(d.inductance) ||
    d.inductance < 1e-5 ||
    d.inductance > 50 ||
    (d.capacitance !== 0 && !['divider', 'half', 'bridge'].includes(d.family)) ||
    ![d.voltage, d.frequency, d.load, d.upper, d.capacitance].every(Number.isFinite) ||
    d.voltage < 0.05 ||
    d.voltage > 24 ||
    d.load < 1 ||
    d.load > 1e7 ||
    d.upper < 1 ||
    d.upper > 1e7 ||
    d.frequency < 1 ||
    d.frequency > 10000 ||
    (d.capacitance !== 0 && (d.capacitance < 1e-10 || d.capacitance > 0.1))
  ) {
    throw new Error('Circuit connections or values failed validation.');
  }
  return { ...d, rows: expected };
}

// "Full rectification" and "fullwave rectifier" both mean full-wave.
// Tolerate typos in the middle of "rectification" without discarding
// qualifiers (e.g. centre-tapped), units or additional instructions.
export function normalizeRectifier(input: string) {
  return input.replace(
    /\b(?:(half|full)(?:[ ‑–-]?wave)? ?)?(?:rectifi?er|rec(?:ti?|it)f[if]{0,3}cation)\b/g,
    (_, cycle?: string) => cycle ? `${cycle} wave rectifier` : 'rectifier',
  );
}

export function parseDesign(input: string) {
  const body = normalizeRectifier(input)
    .replace(/[-‑–](?=[a-z])/g, ' ')
    .replace(/\bcap(?:aciter|acitor)\b/g, 'capacitor')
    .replace(/\bdivder\b/g, 'divider')
    .replace(/^(\d*\.?\d+ ?v) to (\d*\.?\d+ ?v) (?:voltage )?divider\b/, 'divider from $1 to $2')
    .replace(/^(?:single|one) diode rectifier|^half wave diode rectifier|^hwr\b/, 'half wave rectifier')
    .replace(/^(?:half|full) wave ac to dc converter/, (term) => term.split(' ')[0] + ' wave rectifier')
    .replace(/^(?:(?:4|four) )?diode bridge(?: rectifier)?|^full bridge rectifier/, 'bridge rectifier')
    .replace(/^(?:resistor inductor|rl) (low|high) ?pass(?: filter)?/, 'rl $1 pass')
    .replace(/^(low|high) ?pass rl(?: filter)?/, 'rl $1 pass')
    .replace(/^rl (l|h)pf\b/, (_, letter) => (letter === 'l' ? 'rl low pass' : 'rl high pass'));
  const divider =
    /^(?:voltage |potential |resistive )?divider (?:that converts |to drop |to reduce |from |for )?(\d*\.?\d+) ?(?:volts?|v) (?:down )?to (\d*\.?\d+) ?(?:volts?|v)(.*)$/.exec(
      body,
    );
  const rect = /^(half wave|full wave(?: bridge)?|bridge) rectifier(?: circuit(?: diagram)?| diagram| schematic)?(?: using (?:four|4) diodes)?(.*)$/.exec(body);
  const rl = /^rl (low|high) pass(.*)$/.exec(body);
  const led =
    body === 'led rectifier'
      ? null
      : /^(?:(\d*\.?\d+) ?v )?(?:red led|light emitting diode|led)(?: indicator)?(?: circuit)?(?: with a (?:series )?resistor| and current limiting resistor)?(.*)$/.exec(
          body,
        );
  if (!rect && !divider && !rl && !led) return;
  const family = divider
    ? 'divider'
    : led
      ? 'led'
      : rl
        ? rl[1] === 'low'
          ? 'rl-low'
          : 'rl-high'
        : rect![1] === 'half wave'
          ? 'half'
          : 'bridge';
  if (family === 'half' && /using (?:four|4) diodes/.test(body))
    throw new Error('A half-wave rectifier uses one diode.');
  const voltage = divider ? Number(divider[1]) : led ? Number(led[1] ?? 5) : 10;
  const target = divider ? Number(divider[2]) : 0;
  if (divider && !(target > 0 && target < voltage))
    throw new Error('Specify an unloaded output between zero and the supply voltage.');
  const d: Design = {
    family,
    voltage,
    frequency: rl ? 1000 : 50,
    inductance: 0.01,
    load: led ? 330 : 1000,
    upper: 1000,
    capacitance: 0,
    scope: false,
  };
  const suffix = divider ? divider[3]! : (led ?? rl ?? rect)![2]!;
  if (suffix && !/^ (?:with|using) /.test(suffix)) throw new Error('Check the circuit options.');
  const seen = new Set<string>(led?.[1] ? ['voltage'] : []);
  for (const raw of suffix
    ? suffix
        .slice(1)
        .replace(/^(with|using) /, '')
        .split(/,\s*(?:and )?| and /)
    : []) {
    const part = raw
      .replace(/^an? /, '')
      .replace(/\bvolts?\b/, 'v')
      .replace(/k ohm/, 'kohm');
    const cap =
      /^(?:(\d*\.?\d+) ?(uf|nf|mf) )?(?:smoothing |filter )?(?:capacitor|cap)(?: to reduce ripple)?$/.exec(part);
    const value =
      /^(\d*\.?\d+) ?(v|volts?|k?hz|kω|ω|ohms?|kohms?|[um]?h)(?: (load|resistor|source|input|supply|inductor))?$/.exec(
        part,
      );
    let key: keyof Design;
    if (cap && !rl && !led) {
      key = 'capacitance';
      d.capacitance = cap[1] ? Number(cap[1]) * (cap[2] === 'nf' ? 1e-9 : cap[2] === 'mf' ? 1e-3 : 1e-6) : 100e-6;
      if (!d.capacitance) throw new Error('Use a positive capacitance.');
    } else if (/^(?:output )?(?:oscilloscope|scope)(?: across the load)?$/.test(part)) {
      key = 'scope';
      d.scope = true;
    } else if (value) {
      const unit = value[2]!;
      key = unit.startsWith('v')
        ? 'voltage'
        : unit.endsWith('hz')
          ? 'frequency'
          : unit.endsWith('h')
            ? 'inductance'
            : 'load';
      const label = value[3];
      const expected =
        label === 'inductor' ? 'inductance' : label === 'load' || label === 'resistor' ? 'load' : 'voltage';
      if (
        (divider && key !== 'load') ||
        (led && key === 'frequency') ||
        (!rl && key === 'inductance') ||
        (label && key !== expected)
      )
        throw new Error('Check source and component units.');
      const scale = unit.startsWith('k') ? 1000 : unit === 'mh' ? 1e-3 : unit === 'uh' ? 1e-6 : 1;
      d[key] = Number(value[1]) * scale;
    } else throw new Error('Use a load, source, smoothing capacitor or oscilloscope with explicit units.');
    if (seen.has(key)) throw new Error('Give each circuit option once.');
    seen.add(key);
  }
  if (divider) d.upper = d.load * (voltage / target - 1);
  validatePlan(d, referenceRows(d));
  return { design: d, topic: 'net ' + body };
}

// Presence features keep unseen numerical values out of the learned topology.
export function features(topic: string) {
  return ['_', ...new Set(topic.match(/[a-z]+/g) ?? [])];
}

export type Weights = Record<string, Record<string, number>>;
export function predictRows(weights: Weights, topic: string) {
  const words = features(topic);
  return Object.keys(weights).filter((row) => words.reduce((sum, w) => sum + (weights[row]![w] ?? 0), 0) > 0);
}

const parts = {
  r: {
    type: 'resistor',
    key: 'resistance',
    min: 0.1,
    max: 1e7,
    units: { ω: 1, ohm: 1, ohms: 1, kω: 1e3, kohm: 1e3, kohms: 1e3 },
  },
  c: {
    type: 'capacitor',
    key: 'capacitance',
    min: 1e-10,
    max: 0.1,
    units: { pf: 1e-12, nf: 1e-9, uf: 1e-6, mf: 1e-3 },
  },
  l: { type: 'inductor', key: 'inductance', min: 1e-5, max: 50, units: { uh: 1e-6, mh: 0.001, h: 1 } },
} as const;
const instruments = {
  voltmeter: 'voltmeter', 'voltage meter': 'voltmeter', scope: 'oscilloscope',
  oscilloscope: 'oscilloscope', 'frequency meter': 'freq_meter', 'frequency counter': 'freq_meter',
} as const;
type Instrument = typeof instruments[keyof typeof instruments];
type Target = { label: string } | { type: Instrument | 'resistor' | 'capacitor' | 'inductor' };
type Part = { type: Instrument } | { type: 'resistor' | 'capacitor' | 'inductor'; value: number };

function targetOf(text: string): Target | undefined {
  if (Object.hasOwn(instruments, text)) return { type: instruments[text as keyof typeof instruments] };
  if (text === 'load' || text === 'load resistor') return { type: 'resistor' };
  if (text === 'resistor' || text === 'capacitor' || text === 'inductor') return { type: text };
  if (/^[a-z]+\d+(?:_\d+)?$/.test(text)) return { label: text.toUpperCase() };
}

function partOf(text: string): Part | undefined {
  if (Object.hasOwn(instruments, text)) return { type: instruments[text as keyof typeof instruments] };
  const match = /^(\d*\.?\d+) ?([a-zω]+) (resistor|capacitor|inductor)$/.exec(text);
  if (!match) return;
  const type = match[3] as 'resistor' | 'capacitor' | 'inductor';
  const label = type === 'resistor' ? 'r1' : type === 'capacitor' ? 'c1' : 'l1';
  return { type, value: editValue(label, match[1]!, match[2]!, type) };
}

export type Edit =
  | { kind: 'remove'; target: Target }
  | { kind: 'swap' | 'parallel' | 'series'; target: Target; part: Part }
  | { kind: 'replace'; label: string; value: number }
  | { kind: 'smooth'; label?: string; capacitance: number }
  | { kind: 'scope'; label?: string };

export function editPart(label: string, value: number) {
  const prefix = label[0]?.toLowerCase() as keyof typeof parts;
  const part = parts[prefix];
  if (!/^[RCL]\d+(?:_\d+)?$/.test(label) || !Number.isFinite(value) || value < part.min || value > part.max)
    throw new Error('Check the component label and value range.');
  return part;
}

function editValue(label: string, digits: string, unit: string, type?: string) {
  const part = parts[label[0] as keyof typeof parts];
  const units: Record<string, number> = part.units;
  if (!Object.hasOwn(units, unit) || (type && type !== part.type))
    throw new Error('Check the component type and units.');
  const value = Number((Number(digits) * units[unit]!).toPrecision(12));
  editPart(label.toUpperCase(), value);
  return value;
}

export function parseEdit(input: string): Edit | undefined {
  if (input.length > 300) return;
  const text = input
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/[.!?]$/, '')
    .replace(/^(?:please|can you|could you|would you|kindly|pls|will you|help me) /, '')
    .replace(/ (?:please|thanks|for me)$/, '')
    .replace(/[µμ]/g, 'u')
    .replace(/k ohm/, 'kohm')
    .replace(/^(?:now |then )/, '')
    .replace(/^(?:please |can you |could you )/, '');
  const scope =
    /^(?:add|connect|put|attach) (?:an? )?(?:oscilloscope|scope) across (?:the )?(load|r\d+(?:_\d+)?)$/.exec(text);
  if (scope) return { kind: 'scope', ...(scope[1] === 'load' ? {} : { label: scope[1]!.toUpperCase() }) };
  if (/^(?:reduce the ripple|smooth the output) with a capacitor$/.test(text))
    return { kind: 'smooth', capacitance: 100e-6 };
  const cap =
    /^(?:add|put|connect) (?:a )?(?:(\d*\.?\d+) ?([pnmu]f) )?(smoothing )?(?:capacitor|cap)(?:( to reduce ripple| to smooth (?:it|the output|the ripple))| across (?:the )?(load|r\d+(?:_\d+)?))?$/.exec(
      text,
    );
  if (cap && (cap[3] || cap[4] || cap[5]))
    return {
      kind: 'smooth',
      capacitance: cap[1] ? editValue('c1', cap[1], cap[2]!) : 100e-6,
      ...(!cap[5] || cap[5] === 'load' ? {} : { label: cap[5].toUpperCase() }),
    };
  const replace =
    /^(?:replace|change|swap|set|update) ([rcl]\d+(?:_\d+)?) (?:with|to|for) (?:a |an )?(\d*\.?\d+) ?([a-zω]+)(?: (resistor|capacitor|inductor))?$/.exec(
      text,
    );
  if (replace)
    return {
      kind: 'replace',
      label: replace[1]!.toUpperCase(),
      value: editValue(replace[1]!, replace[2]!, replace[3]!, replace[4]),
    };

  // Resolve physical targets against the active document, never a model-generated id.
  const remove = /^(?:remove|delete|take out) (?:the |my )?(.+)$/.exec(text);
  if (remove) {
    const target = targetOf(remove[1]!);
    if (target) return { kind: 'remove', target };
  }
  const swap = /^(?:replace|swap|change|switch|convert) (?:the |my )?(.+?) (?:by|with|for|to|into) (?:an? |the )?(.+)$/.exec(text);
  const instead = /^(?:use|put) (?:an? |the )?(.+?) (?:instead of|in place of) (?:the |my )?(.+)$/.exec(text);
  const parallel = /^(?:add|put|connect|attach|place) (?:an? )?(.+?) (?:across|in parallel with) (?:the |my )?(.+)$/.exec(text);
  const series = /^(?:add|put|connect|insert|place) (?:an? )?(.+?) in series with (?:the |my )?(.+)$/.exec(text);
  const reverse = instead ?? parallel ?? series;
  if (swap || reverse) {
    const target = targetOf((swap ? swap[1] : reverse![2])!);
    const part = partOf((swap ? swap[2] : reverse![1])!);
    if (target && part) return { kind: series ? 'series' : parallel ? 'parallel' : 'swap', target, part };
  }
}
