import { normalizeRectifier, parseDesign, validatePlan, type CircuitPlan } from './circuit-plan';
import type { CommSimParams } from '../modules/commworld/state';
import type { Prediction } from './commands';

export const analogPresets = {
  AM: 'am-dsb-fc', 'DSB-SC': 'am-dsb-sc', SSB: 'ssb-filter', VSB: 'vsb-filter',
  FM: 'fm-varactor', PM: 'pm-varactor',
} as const;

type ValueKey = 'r1' | 'r2' | 'r3' | 'r4' | 'r5' | 'r6' | 'c' | 'l' | 'v' | 'f';
type Values = Partial<Record<ValueKey, number>>;
export interface Drawing {
  kind: string;
  values: Values;
  count: number;
  current?: CommSimParams;
  plan?: CircuitPlan;
}

const examples = 'Which circuit? Try “Draw an RC low-pass filter”, “Draw a voltage divider” or “Draw an FM transmitter”.';
export const drawingExamples = ['Draw an RC low-pass filter', 'Draw a voltage divider', 'Draw an AM transmitter', 'Build a 5 V LED circuit with a 330 ohm resistor', 'Build a full-wave bridge rectifier using four diodes', 'Design a voltage divider that converts 12 V to 5 V'];
const unrecognized = () => { throw new Error(examples); };

// Only passive networks and bounded source parameters accept user quantities.
// The model never supplies numbers, component IDs, code or wire endpoints.
const scales: Record<string, [string, number]> = {
  ohm: ['r', 1], ohms: ['r', 1], 'ω': ['r', 1], k: ['r', 1e3], 'kω': ['r', 1e3],
  kohm: ['r', 1e3], kohms: ['r', 1e3], 'k ohm': ['r', 1e3], 'k ohms': ['r', 1e3],
  pf: ['c', 1e-12], nf: ['c', 1e-9], uf: ['c', 1e-6], mf: ['c', 1e-3],
  h: ['l', 1], mh: ['l', 1e-3], uh: ['l', 1e-6],
  v: ['v', 1], volt: ['v', 1], volts: ['v', 1], hz: ['f', 1], khz: ['f', 1e3],
};
const bounds: Record<string, [number, number]> = {
  r: [0.1, 1e7], c: [1e-10, .1], l: [1e-5, 50], v: [.05, 24], f: [1, 1e6],
};

function quantities(raw: string): Values {
  const values: Values = {};
  for (const part of raw.split(/\s*(?:,\s*(?:and )?|\band\b)\s*/)) {
    const m = /^(?:a |an )?(?:(r[1-6]?|c1?|l1?|v1?|f|resistance|capacitance|inductance|voltage|frequency)(?:\s*=\s*| of | ))?(\d*\.?\d+)\s*(k ohms?|[a-zω]+)(?: (resistor|capacitor|inductor|source|supply|battery|input))?$/.exec(part);
    if (!m || !Object.hasOwn(scales, m[3]!)) throw new Error('Use values with units, like R1 = 2 kΩ and C = 100 nF.');
    const [type, scale] = scales[m[3]!]!;
    const key = (type === 'r' ? m[1]?.match(/^r[1-6]$/)?.[0] ?? 'r1' : type) as ValueKey;
    const n = Number((Number(m[2]) * scale).toPrecision(12));
    const [min, max] = bounds[type]!;
    const suffix = m[4];
    const expected = suffix && (['source', 'supply', 'battery', 'input'].includes(suffix) ? 'v' : suffix[0]);
    if ((m[1] && m[1][0] !== type) || (expected && type !== expected) || values[key] !== undefined ||
        !Number.isFinite(n) || n < min || n > max) {
      throw new Error('Check the component, units and range. Give each value once.');
    }
    values[key] = n;
  }
  return values;
}

const grounds: Record<string, RegExp> = {
  low: /^(?:rc |passive |resistor capacitor )?low ?pass(?: rc)?(?: filter| network)?$|^rc lpf$/,
  high: /^(?:rc |passive |resistor capacitor )?high ?pass(?: rc)?(?: filter| network)?$|^rc hpf$/,
  divider: /^(?:dc |resistive |resistor |two resistor )?(?:voltage |potential |resistor )?divider$/,
  series: /^(?:series (?:resistors?|resistor network|resistor chain|resistance|network of resistors)|resistors (?:(?:connected|wired) )?in series|resistor string)$/,
  parallel: /^(?:parallel (?:resistors?|resistor network|branches|resistance|network of resistors)|resistors (?:(?:connected|wired) )?in parallel)$/,
  rlc: /^(?:series |resonant )?rlc(?: series)?(?: resonance| resonator| network| filter)?$/,
  opamp: /^(?:inverting (?:op ?amp |operational )?(?:amplifier|op ?amp)|opamp inverting amplifier|op amp inverter)$/,
  rectifier: /^(?:transformer (?:and )?|led )?rectifier(?: with led load| led)?$/,
  noise: /^(?:rc )?noise (?:rc )?filter(?:ing)?$|^rc filter for noise$/,
  radio: /^(?:wireless )?am (?:radio(?: link| transmitter and receiver)?|link)$|^wireless (?:microphone|am transmitter)$/,
  AM: /^(?:am|amplitude modulation|dsb fc)(?: envelope detector)?$/,
  'DSB-SC': /^(?:dsb sc|dsbsc|double sideband suppressed carrier|balanced ring)$/,
  SSB: /^(?:ssb|single sideband)(?: filter)?$/,
  VSB: /^(?:vsb|vestigial sideband)(?: filter)?$/,
  FM: /^(?:fm|frequency modulation)(?: varactor)?$/,
  PM: /^(?:pm|phase modulation)(?: varactor)?$/,
};

export function parseDrawing(text: string, params?: CommSimParams) {
  // Use the same corrected wording for the worker and its grounding checks.
  const input = normalizeRectifier(text.trim().toLowerCase().replace(/\s+/g, ' '));
  const match = /^(?:please |pls |kindly )?(?:(?:can|could|would|will) you )?(?:please )?(?:draw|put together|i need(?! you to )|i want(?! to )|i'd like(?! you to )|show me(?= (?:an? |the )(?:[^.]*\b(?:circuit|filter|divider|rectifier|resistors|transmitter|led|bridge)\b))|build|create|sketch|design|generate|make(?= (?:me |a |an |the (?!(?:radio|sound|audio|signal|volume|noise|carrier|message|frequency)\b)|this circuit|my current transmitter))|wire up)(?: me)? (.+)$/
    .exec(input.replace(/[.!?]$/, ''));
  if (!match) return;
  if (text.length > 300) return unrecognized();
  let body = match[1]!.replace(/^(?:a |an |the )?(?:(?:circuit|schematic|diagram)(?: diagram)? (?:of|for) (?:a |an |the )?)?/, '')
    .replace(/^(?:simple|basic) /, '').replace(/ (?:for me|please|for my lab|thanks|now)$/, '')
    .replace(/\bfliter\b/g, 'filter').replace(/\bdivder\b/g, 'divider')
    .replace(/^filter out high frequencies$|^remove high frequencies$/, 'rc low pass filter')
    .replace(/^filter out low frequencies$|^block dc with an rc filter$/, 'rc high pass filter').replace(/[µμ]/g, 'u');
  body = body.replace(/^circuit with (?:a |an )?(\d*\.?\d+ ?v) (?:source|battery|supply) and ((?:two|three|four|five|six|[2-6]) resistors in (?:series|parallel))$/, '$2 with $1');
  if (body === 'rectifier with led load') body = 'rectifier led';
  const design = parseDesign(body);
  if (design) return {
    topic: design.topic, input,
    validate(prediction: Prediction & {rows?: unknown}): Drawing {
      const label = design.design.family === 'divider' ? 'ratio' : design.design.family;
      if (prediction.label !== 'net' && (prediction.label !== label || !Number.isFinite(prediction.confidence)
          || prediction.confidence < .6 || prediction.confidence > 1)) return unrecognized();
      return {kind:'net', values:{}, count:1, plan:validatePlan(design.design,prediction.rows)};
    },
  };
  const current = /^(?:my |this |current |my current |this current |our )(?:(?:commworld|modulation) )?(?:circuit|transmitter|modulator|setup)$/.test(body);
  if (current && !params) throw new Error('Open CommWorld to draw its current transmitter, or name a modulation scheme.');
  if (current) body = params!.scheme.toLowerCase();
  if (/^(circuit|diagram|schematic|circuit diagram|filter|rc filter)$/.test(body)) return unrecognized();
  const cutoff = / (?:with (?:an? )?(?:cutoff|cut-off)(?: frequency)?(?: of| at)?|at (?:an? )?cutoff of) (\d*\.?\d+) ?(k?hz)(?= and |$)/.exec(body);
  if (cutoff) body = body.replace(cutoff[0] + ' and ', ' with ').replace(cutoff[0], '');
  const parts = body.split(/ (?:with|using) /);
  if (parts.length > 2) return unrecognized();
  const values = parts.length === 2 ? quantities(parts[1]!) : {};
  let topic = parts[0]!.replace(/([a-z])[-‑–](?=[a-z])/g, '$1 ')
    .replace(/ (?:circuit(?: diagram)?|schematic|diagram)$/, '');
  const amount = /^(two|three|four|five|six|[2-6]) (?:resistors|parallel resistors|series resistors)\b/.exec(topic);
  const count = amount ? Number(amount[1]) || ['two','three','four','five','six'].indexOf(amount[1]!) + 2 : 2;
  if (amount) topic = topic.slice(amount[1]!.length + 1);
  if (!/^[a-z]+(?: [a-z]+){0,11}$/.test(topic)) return unrecognized();
  return {
    topic, input: current ? `Draw a ${topic} transmitter` : input,
    validate(prediction: Prediction): Drawing {
      const {label: kind, confidence} = prediction;
      const base = Object.hasOwn(analogPresets, kind)
        ? topic.replace(/ (?:modulator and demodulator|modulation and demodulation|modulator|demodulator|transmitter|receiver|modulation)$/, s =>
            ['frequency modulation', 'amplitude modulation', 'phase modulation'].includes(topic) ? s : '')
        : topic;
      if (typeof kind !== 'string' || !Object.hasOwn(grounds, kind) || !grounds[kind]!.test(base) || !Number.isFinite(confidence) ||
          confidence < .6 || confidence > 1 || (current && kind !== params!.scheme)) return unrecognized();
      const allowed = kind === 'low' || kind === 'high' ? ['r1','c','v','f'] :
        kind === 'rlc' ? ['r1','c','l','v','f'] : ['divider','series','parallel'].includes(kind)
          ? ['v', ...Array.from({length:count}, (_, i) => 'r' + (i + 1))] : [];
      if (Object.keys(values).some(key => !allowed.includes(key))) throw new Error('Those values do not apply to this circuit.');
      if (cutoff) {
        if (!['low','high'].includes(kind) || values.c !== undefined || values.f !== undefined)
          throw new Error('For an RC cutoff, give the frequency and optionally the resistance.');
        const hz = Number(cutoff[1]) * (cutoff[2] === 'khz' ? 1000 : 1);
        const r1 = values.r1 ?? 1000;
        const c = 1 / (2 * Math.PI * hz * r1);
        if (!(hz >= 1 && hz <= 1e6 && c >= 1e-10 && c <= .1)) throw new Error('Cutoff requires out-of-range values.');
        return {kind, values:{...values, r1, c}, count};
      }
      return { kind, values, count, ...(current ? { current: params! } : {}) };
    },
  };
}
