import { COMPONENT_DEFS, createComponent } from '../circuit/catalog';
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
  freq_meter: ['pos', 'neg'],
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

export function resolveTarget({ components }: CircuitDocument, target: Extract<Edit, { target: unknown }>['target'], selected: string[]) {
  let matches = components.filter(c => 'label' in target
    ? c.params.label?.toUpperCase() === target.label : c.type === target.type);
  if (!matches.length) throw new Error('No matching component. Check its label on the canvas.');
  if (matches.length > 1 && 'type' in target) matches = matches.filter(c => selected.includes(c.id));
  if (matches.length !== 1) throw new Error('Select one matching component or give its label.');
  return matches[0]!;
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
  if ('target' in edit) {
    const original = resolveTarget(doc, edit.target, selected);
    const terminals = pins[original.type];
    if (terminals?.length !== 2) throw new Error('Choose a component with two supported measurement terminals.');
    const endpoints = [...new Set(wires.flatMap(w => [w.from, w.to]).filter(e => e.componentId === original.id))];
    if (endpoints.some(e => !terminals.includes(e.pinId)))
      throw new Error('Disconnect the second scope channel before changing instruments.');
    if (edit.kind === 'remove') {
      // A pin can be the junction for other wires. Keep each net intact separately.
      doc.wires = wires.filter(w => w.from.componentId !== original.id && w.to.componentId !== original.id);
      for (const pin of terminals) {
        const neighbors = new Map<string, { endpoint: WireEndpoint; wireId: string }>();
        for (const w of wires) {
          const [here, other] = w.from.componentId === original.id ? [w.from, w.to] : [w.to, w.from];
          if (here.componentId === original.id && here.pinId === pin && other.componentId !== original.id)
            neighbors.set(other.componentId + ':' + other.pinId, { endpoint: other, wireId: w.id });
        }
        const [from, ...rest] = neighbors.values();
        if (from) for (const to of rest) doc.wires.push({ id: to.wireId, from: { ...from.endpoint }, to: to.endpoint });
      }
      doc.components = components.filter(c => c !== original);
      return doc;
    }
    const { part } = edit;
    if (edit.kind === 'swap' && original.type === part.type && !('value' in part))
      throw new Error('That instrument is already connected.');
    if (part.type === 'oscilloscope' && components.some(c => c.type === 'oscilloscope'))
      throw new Error('This canvas already has a scope.');
    if (terminals.some(pin => !endpoints.some(e => e.pinId === pin)))
      throw new Error('Connect both terminals first.');
    const next = createComponent(part.type, original.x, original.y, components);
    if ('value' in part) {
      const field = editPart(next.params.label!, part.value);
      next.params[field.key] = part.value;
      next.rotation = 90;
    }
    const newPins = pins[next.type]!;
    if (edit.kind === 'swap') {
      if (!['voltmeter','oscilloscope','freq_meter','resistor','inductor','capacitor'].includes(original.type))
        throw new Error('Choose a voltage instrument or a passive component to replace.');
      for (const endpoint of endpoints) endpoint.pinId = newPins[terminals.indexOf(endpoint.pinId)]!;
      if (original.type === part.type && 'value' in part && original.params.label)
        next.params.label = original.params.label;
      original.type = next.type;
      original.params = next.params;
    } else if (edit.kind === 'series') {
      if (!('value' in part) || COMPONENT_DEFS[original.type].category === 'instruments')
        throw new Error('Insert a resistor, capacitor or inductor in series with a circuit element.');
      // Move the entire junction to the new terminal so no old wire bypasses the part.
      for (const endpoint of endpoints) {
        if (endpoint.pinId !== terminals[0]) continue;
        endpoint.componentId = next.id;
        endpoint.pinId = newPins[0]!;
      }
      next.y = Math.min(...components.map(c => c.y)) - 140;
      next.rotation = 0;
      components.push(next);
      wires.push({ id: next.id + 'series', from: { componentId: next.id, pinId: newPins[1]! },
        to: { componentId: original.id, pinId: terminals[0]! } });
    } else {
      next.x = Math.max(...components.map(c => c.x)) + 160;
      components.push(next);
      terminals.forEach((pinId, i) => wires.push({
        id: next.id + pinId, from: { componentId: original.id, pinId },
        to: { componentId: next.id, pinId: newPins[i]! }, bendOffset: i ? 80 : -80,
      }));
    }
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
