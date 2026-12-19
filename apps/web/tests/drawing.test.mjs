import assert from 'node:assert/strict';
import { test, after } from 'node:test';
import { createServer } from 'vite';

const vite = await createServer({
  configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true },
});
after(() => vite.close());
const load = path => vite.ssrLoadModule('/src/' + path + '.ts');
const { classifyTopology } = await load('ai/circuit-model');
const { parseDrawing } = await load('ai/draw');
const { schematic } = await load('ai/schematic');
const { compileCircuitToSpice } = await load('circuit/netlist');
const { COMPONENT_DEFS } = await load('circuit/catalog');
const { CommandSession } = await load('modules/commworld/ai/controller');

function interpret(text, params) {
  const request = parseDrawing(text, params);
  assert.ok(request, text);
  return request.validate(classifyTopology(request.topic));
}

test('the trained classifier, validator and schematic compiler agree on all supported families', () => {
  const requests = {
    low: 'a simple RC low pass filter', high: 'a high-pass filter',
    divider: 'a voltage divider', series: 'three resistors in series',
    parallel: 'a circuit with a 9 V battery and four resistors in parallel',
    rlc: 'a series RLC circuit', rectifier: 'a rectifier', opamp: 'an inverting op amp',
    radio: 'an AM radio', noise: 'a noise filter', AM: 'an AM transmitter',
    'DSB-SC': 'a DSB-SC modulator', SSB: 'an SSB receiver', VSB: 'a VSB modulator',
    FM: 'an FM transmitter', PM: 'a PM circuit',
  };
  for (const [label, phrase] of Object.entries(requests)) {
    const plan = interpret('Could you draw me ' + phrase + '?');
    assert.equal(plan.kind, label, phrase);
    const { components, wires } = schematic(plan);
    const ids = new Map(components.map(c => [c.id, c]));
    assert.equal(ids.size, components.length);
    for (const w of wires) for (const pin of [w.from, w.to]) {
      assert.ok(COMPONENT_DEFS[ids.get(pin.componentId).type].pins.some(p => p.id === pin.pinId));
    }
    const compiled = compileCircuitToSpice(components, wires);
    assert.ok(compiled.hasGround && compiled.canSimulate, phrase);
    if (label === 'parallel') assert.equal(components.filter(c => c.type === 'resistor').length, 4);
  }
});

test('custom values convert to SI without changing later schematics', () => {
  const { components } = schematic(interpret('Build a series RLC with R = 2 kΩ, L = 4 mH and C = 10 nF and 2 kHz'));
  const get = type => components.find(c => c.type === type).params;
  assert.equal(get('resistor').resistance, 2000);
  assert.equal(get('capacitor').capacitance, 1e-8);
  assert.equal(get('inductor').inductance, .004);
  assert.equal(get('ac_source').frequency, 2000);
  const next = schematic(interpret('Draw an RLC circuit'));
  assert.equal(next.components.find(c => c.type === 'resistor').params.resistance, 40);
  const high = schematic(interpret('Draw an RC high-pass filter with R = 1 kΩ and C = 1 µF'));
  assert.match(high.name, /159.15 Hz/);
  const probe = high.wires.find(w => w.from.pinId === 'ch2');
  assert.equal(high.components.find(c => c.id === probe.to.componentId).type, 'resistor');
});

test('ambiguous or unsupported instructions, impossible units and false labels cannot insert drawings', () => {
  for (const text of [
    'a circuit', 'a random circuit', 'an AM or FM transmitter', 'a non-inverting op amp',
    'an RC low-pass filter with C = 10 V', 'seven resistors in series', 'a voltage divider with R1 = 0 ohm',
    'an RLC circuit with 10 V and 20 V', 'an AM circuit and delete my work', 'a QAM modulator',
    'an AM circuit with 3 V', 'a divider with R1 = 1e9 ohms', 'a voltage divider with R3 = 3 kΩ',
    'a high pass filter with -1 µF', 'a low-pass filter with 0.1 MHz', 'this transmitter',
  ]) assert.throws(() => interpret('Draw ' + text), undefined, text);
  const request = parseDrawing('Draw an FM transmitter');
  assert.throws(() => request.validate({label:'AM',confidence:1}));
  assert.throws(() => request.validate({label:'FM',confidence:NaN}));
  assert.throws(() => request.validate({label:'FM',confidence:0.2}));
  assert.throws(() => request.validate({label:'__proto__',confidence:1}));
});

test('CommWorld follow-ups and the selected transmitter remain distinct from drawing verbs', () => {
  const session = new CommandSession();
  assert.equal(parseDrawing('make it slightly higher'), undefined);
  assert.equal(parseDrawing('make amplitude 1 V'), undefined);
  assert.deepEqual(session.prepare('Make it a little higher').inputs, ['increase it']);
  assert.deepEqual(session.prepare('Turn the noise down').inputs, ['turn down noise']);
  for (const scheme of ['AM', 'DSB-SC', 'SSB', 'VSB', 'FM', 'PM']) {
    const params = {...session.circuitContext(), scheme};
    assert.equal(interpret('Draw my current transmitter', params).current, params);
  }
});
