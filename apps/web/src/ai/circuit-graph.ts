import { createComponent } from '../circuit/catalog';
import type { CircuitDocument, ComponentType, WireEndpoint } from '../circuit/types';
import { type CircuitPlan, type Edit, editPart, validatePlan } from './circuit-plan';

const pins: Partial<Record<ComponentType, string[]>> = {
  ground: ['gnd'],
  diode: ['a', 'k'],
  led: ['a', 'k'],
  inductor: ['a', 'b'],
  resistor: ['a', 'b'],
  capacitor: ['a', 'b'],
  ac_source: ['pos', 'neg'],
  dc_source: ['pos', 'neg'],
  oscilloscope: ['ch1', 'gnd'],
  voltmeter: ['pos', 'neg'],
};

export function layout(plan: CircuitPlan): CircuitDocument {
  const d = validatePlan(plan, plan.rows);
  const name = {
    divider: 'Voltage divider (unloaded)',
    half: 'Half-wave rectifier',
    bridge: 'Full-wave bridge rectifier',
    led: 'LED indicator',
    'rl-low': 'RL low-pass filter',
    'rl-high': 'RL high-pass filter',
  }[d.family];
  const doc: CircuitDocument = { name, version: 1, components: [], wires: [] };
  const nets = new Map<string, WireEndpoint>();
  let branch = d.family === 'bridge' ? 580 : 400;
  for (const row of d.rows) {
    const [kind, ...labels] = row.split(' ');
    const type = kind as ComponentType;
    const c = createComponent(type, 100, 240, doc.components);
    if (type === 'inductor') c.params.inductance = d.inductance;
    if (type === 'resistor')
      c.params.resistance = d.family === 'divider' && row === 'resistor in out' ? d.upper : d.load;
    if (type === 'ground') {
      c.x = d.family === 'bridge' ? 580 : 100;
      c.y = 400;
    } else if (type === 'dc_source' || type === 'ac_source') {
      c.params.voltage = d.voltage;
      if (type === 'ac_source') c.params.frequency = d.frequency;
    } else if (type === 'diode' || labels.join(' ') === 'in out') {
      c.x = d.family === 'bridge' && labels[0] !== '0' ? 440 : 260;
      c.y = labels.includes('ret') ? 340 : 140;
    } else {
      c.x = branch;
      branch += 160;
      if (['resistor', 'capacitor', 'led', 'inductor'].includes(type)) c.rotation = 90;
      if (type === 'capacitor') c.params.capacitance = d.capacitance;
    }
    doc.components.push(c);
    labels.forEach((label, index) => {
      const to = { componentId: c.id, pinId: pins[type]![index]! };
      const from = nets.get(label);
      if (from) doc.wires.push({ id: 'net' + doc.wires.length, from, to, bendOffset: label === '0' ? 60 : -60 });
      nets.set(label, to);
    });
  }
  return doc;
}

export function editCircuit(input: CircuitDocument, edit: Edit, selected: string[]) {
  const doc = structuredClone(input);
  const { components, wires } = doc;
  const resistors = components.filter((c) => c.type === 'resistor');
  if (edit.kind === 'replace') {
    const part = editPart(edit.label, edit.value);
    const matches = components.filter((c) => c.params.label === edit.label);
    if (matches.length !== 1 || matches[0]!.type !== part.type)
      throw new Error('Check the component label and type.');
    matches[0]!.params[part.key] = edit.value;
    return doc;
  }
  const loads = edit.label
    ? resistors.filter((r) => r.params.label === edit.label)
    : selected.length
      ? resistors.filter((r) => selected.includes(r.id))
      : resistors;
  if (loads.length !== 1) throw new Error('Select exactly one load resistor first.');
  const load = loads[0]!;
  const scope = edit.kind === 'scope';
  if (scope && components.some((c) => c.type === 'oscilloscope'))
    throw new Error('This canvas already has a scope.');
  const x = Math.max(...components.map((c) => c.x)) + 160;
  const part = createComponent(scope ? 'oscilloscope' : 'capacitor', x, load.y, components);
  if (!scope) {
    part.rotation = 90;
    editPart('C1', edit.capacitance);
    part.params.capacitance = edit.capacitance;
  }
  components.push(part);
  for (const [i, pinId] of ['a', 'b'].entries()) {
    const from = { componentId: load.id, pinId };
    const to = { componentId: part.id, pinId: pins[part.type]![i]! };
    wires.push({ id: part.id + pinId, from, to, bendOffset: i ? 80 : -80 });
  }
  return doc;
}
