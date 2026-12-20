import { layout } from './circuit-graph';
import { CIRCUIT_PRESETS, createComponent, formatEngineering } from '../circuit/catalog';
import type { CircuitDocument, CircuitComponent, ComponentType, CircuitWire } from '../circuit/types';
import { analogPresets, type Drawing } from './draw';

function resistorNetwork({ kind, values, count }: Drawing): CircuitDocument {
  const components: CircuitComponent[] = [];
  const wires: CircuitWire[] = [];
  const add = (type: ComponentType, x: number, y: number) => {
    const c = createComponent(type, x, y, components);
    components.push(c);
    return c;
  };
  function wire(a: CircuitComponent, from: string, b: CircuitComponent, to: string, bendOffset = 0) {
    wires.push({ id: 'w' + wires.length, bendOffset, from: {componentId:a.id, pinId:from}, to: {componentId:b.id, pinId:to} });
  }
  const divider = kind === 'divider';
  const parallel = kind === 'parallel';
  const source = add('dc_source', 100, 240);
  source.params.voltage = values.v ?? 9;
  const ground = add('ground', 100, 360);
  wire(source, 'neg', ground, 'gnd');
  const resistors: CircuitComponent[] = [];
  for (let i = 0; i < count; i++) {
    const vertical = parallel || i === count - 1;
    const r = add('resistor', 260 + 140 * i, vertical ? 240 : 140);
    if (vertical) r.rotation = 90;
    r.params.resistance = values[(`r${i + 1}`) as keyof typeof values] ?? 1000;
    const previous = resistors.at(-1);
    if (previous) wire(previous, parallel ? 'a' : 'b', r, 'a');
    else wire(source, 'pos', r, 'a');
    if (parallel) wire(previous ?? source, previous ? 'b' : 'neg', r, 'b');
    else if (vertical) wire(r, 'b', source, 'neg');
    resistors.push(r);
  }
  const last = resistors.at(-1)!;
  // Route the meter leads down the right edge, across the final resistor.
  const meter = add('voltmeter', last.x + 160, 100);
  wire(meter, 'pos', last, 'a', 60);
  wire(meter, 'neg', last, 'b', 80);
  const name = divider ? 'Voltage divider' : `${count} resistors in ${kind}`;
  return {version:1, name, components, wires};
}

const presets: Record<string, string> = {
  low:'rc-lowpass', high:'rc-lowpass', rlc:'rlc-series', opamp:'opamp-inverting',
  rectifier:'transformer-rectifier', radio:'wireless-am-link', noise:'noise-filter', ...analogPresets,
};

export function schematic(drawing: Drawing): CircuitDocument {
  if (drawing.plan) return layout(drawing.plan);
  const { kind, values } = drawing;
  if (['series', 'parallel', 'divider'].includes(kind)) return resistorNetwork(drawing);
  const preset = CIRCUIT_PRESETS.find(p => p.id === presets[kind]);
  if (!preset) throw new Error('Unknown circuit topology.');
  const doc = structuredClone(preset.document);
  if (!['low','high','rlc'].includes(kind)) return doc;

  const r = doc.components.find(c => c.type === 'resistor')!;
  const c = doc.components.find(c => c.type === 'capacitor')!;
  const ac = doc.components.find(c => c.type === 'ac_source')!;
  if (values.v !== undefined) ac.params.voltage = values.v;
  if (values.f !== undefined) ac.params.frequency = values.f;
  if (values.r1 !== undefined) r.params.resistance = values.r1;
  if (values.c !== undefined) c.params.capacitance = values.c;
  if (kind === 'rlc') {
    const l = doc.components.find(c => c.type === 'inductor')!;
    if (values.l !== undefined) l.params.inductance = values.l;
    return doc;
  }
  if (kind === 'high') {
    // Swap the series and shunt parts. Both use pins a and b. Keep the
    // scope and meter connected across the shunt element.
    const ri = doc.components.indexOf(r);
    const ci = doc.components.indexOf(c);
    doc.components[ri] = { ...r, type: c.type, params: c.params };
    doc.components[ci] = { ...c, type: r.type, params: r.params };
    doc.name = 'RC High-Pass Filter';
  }
  const cutoff = 1 / (2 * Math.PI * r.params.resistance! * c.params.capacitance!);
  doc.name += ' · ideal cutoff ' + formatEngineering(cutoff, 'Hz');
  return doc;
}
