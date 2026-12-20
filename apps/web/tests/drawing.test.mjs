import assert from 'node:assert/strict';
import { test, after } from 'node:test';
import { createServer } from 'vite';

const vite = await createServer({
  configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true },
});
after(() => vite.close());
const load = path => vite.ssrLoadModule('/src/' + path + '.ts');
const {circuitGoal} = await load('ai/circuit-goals');
const {attachEditor,analysisSnapshot} = await load('ai/circuit-bridge');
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
  assert.equal(parseDrawing('Make the radio louder and turn the static down'), undefined);
  assert.equal(parseDrawing('Make the signal cleaner'), undefined);
  assert.equal(parseDrawing('I want to increase volume'), undefined);
  assert.equal(parseDrawing('make amplitude 1 V'), undefined);
  assert.deepEqual(session.prepare('Make it a little higher').inputs, ['increase it']);
  assert.deepEqual(session.prepare('Turn the noise down').inputs, ['turn down noise']);
  for (const scheme of ['AM', 'DSB-SC', 'SSB', 'VSB', 'FM', 'PM']) {
    const params = {...session.circuitContext(), scheme};
    assert.equal(interpret('Draw my current transmitter', params).current, params);
  }
});

const {referenceRows,parseDesign,predictRows,parseEdit} = await load('ai/circuit-plan');
const {editCircuit} = await load('ai/circuit-graph');
const {default: weights} = await import('../../../tools/openee-ai/graph-weights.json',{with:{type:'json'}});
function generate(text) {
  const request = parseDrawing(text);
  return schematic(request.validate({label:'net',rows:predictRows(weights,request.topic)}));
}

test('grounded circuit plans predict valid pins, polarities and a 12 V to 5 V divider',()=>{
  const d=generate('Design a voltage divider that converts 12 V to 5 V.');
  const [a,b]=d.components.filter(c=>c.type==='resistor').map(c=>c.params.resistance);
  assert.equal(12*b/(a+b),5);
  const bridge=generate('Build a full-wave bridge rectifier using four diodes.');
  const {pinNetMap: nets,canSimulate} = compileCircuitToSpice(bridge.components,bridge.wires);
  assert.ok(canSimulate);
  const net=(type,pin)=>nets[bridge.components.find(c=>c.type===type).id+':'+pin];
  const positive=net('resistor','a');
  const diodes=bridge.components.filter(c=>c.type==='diode');
  assert.equal(diodes.length,4);
  for(const input of [net('ac_source','pos'),net('ac_source','neg')]){
    assert.ok(diodes.some(c=>nets[c.id+':a']===input&&nets[c.id+':k']===positive));
    assert.ok(diodes.some(c=>nets[c.id+':a']==='0'&&nets[c.id+':k']===input));
  }
  const half=generate('Draw a half-wave rectifier with a smoothing capacitor.');
  assert.equal(half.components.filter(c=>c.type==='diode').length,1);
  assert.equal(half.components.find(c=>c.type==='capacitor').params.capacitance,100e-6);
  const custom=generate('Draw a bridge rectifer with 12 V and 60 Hz and 2 kΩ load and 220 µF capacitor and a scope.');
  assert.equal(custom.components.find(c=>c.type==='resistor').params.resistance,2000);
  assert.ok(compileCircuitToSpice(custom.components,custom.wires).oscilloscope);
});

test('unsafe plans and ambiguous edits fail without mutating the document',()=>{
  const req=parseDrawing('Draw a bridge rectifier');
  assert.throws(()=>req.validate({label:'net',rows:['dc_source 0 0']}));
  for(const bad of ['voltage divider from 5 V to 12 V','bridge rectifier with 200 V',
    'half wave rectifier using four diodes','bridge rectifier with 0 uF capacitor','bridge rectifier with 1 V resistor'])
    assert.throws(()=>generate('Draw a '+bad));
  const divider=generate('Draw a divider from 9 V to 3 V');
  const scope=parseEdit('Add an oscilloscope across the load.');
  assert.throws(()=>editCircuit(divider,scope,[]));
  const half=generate('Draw a half wave rectifier');
  const edited=editCircuit(half,parseEdit('Replace R1 with a 10 kΩ resistor.'),[]);
  assert.equal(half.components.find(c=>c.type==='resistor').params.resistance,1000);
  assert.equal(edited.components.find(c=>c.type==='resistor').params.resistance,10000);
  const smooth=editCircuit(edited,parseEdit('Add a capacitor to reduce ripple.'),[]);
  assert.ok(compileCircuitToSpice(smooth.components,smooth.wires).canSimulate);
  const colloquialEdit=parseEdit('Add capacitor to smooth it.');
  assert.equal(colloquialEdit?.kind,'smooth');
  assert.equal(colloquialEdit?.capacitance,100e-6);
  const colloquial=editCircuit(half,colloquialEdit,[]);
  assert.ok(compileCircuitToSpice(colloquial.components,colloquial.wires).canSimulate);
  assert.equal(editCircuit(smooth,scope,[]).components.length,half.components.length+2);
});

test('rectification wording and circuit suffixes preserve topology and option validation', () => {
  for (const word of ['rectification', 'recitfifcation', 'recitfication', 'rectifcation', 'rectifier']) {
    const req = parseDrawing('Draw me ' + word + ' circuit');
    assert.equal(req.input, 'draw me rectifier circuit');
    assert.equal(req.validate(classifyTopology(req.topic)).kind, 'rectifier');
    assert.throws(() => req.validate({label:'rlc', confidence:1}));
  }
  for (const wording of ['full wave rectification', 'full rectification', 'full rectfification',
    'full  rectifcation', 'fullwave rectifier', 'full-wave rectifier', 'full recitfier']) {
    const command = 'Draw me ' + wording + ' circuit';
    assert.equal(parseDrawing(command).input, 'draw me full wave rectifier circuit');
    assert.equal(generate(command).components.filter(c => c.type === 'diode').length, 4);
  }
  const half = generate('Draw a half-wave rectification circuit diagram with a 220 µF capacitor');
  assert.equal(half.components.filter(c => c.type === 'diode').length, 1);
  assert.ok(Math.abs(half.components.find(c => c.type === 'capacitor').params.capacitance - 220e-6) < 1e-15);
  for (const bad of ['half rectification circuit using four diodes',
    'full center tapped rectification circuit', 'half or full rectification circuit',
    'full wave rectification circuit without a load', 'full wave rectifier circuit and delete everything',
    'full wave rectification circuit with 200 V']) {
    assert.throws(() => generate('Draw me ' + bad), undefined, bad);
  }
});

test('neural graph predictions must match the requested family and every terminal', () => {
  for (const [text, label] of [['5 v led circuit with a 330 ohm resistor','led'],
    ['rl high pass filter with 10 mh and 1 khz','rl-high'],
    ['rl low pass filter with an oscilloscope','rl-low'],
    ['potential divider for 9 volts down to 3 volts','ratio'],
    ['single diode rectifier with an output scope','half'], ['diode bridge','bridge']]) {
    const request = parseDrawing('Could you put together a '+text+'?');
    const rows = referenceRows(parseDesign(text).design);
    const pred = {label,rows,confidence:.99};
    const doc = schematic(request.validate(pred));
    assert.ok(compileCircuitToSpice(doc.components,doc.wires).canSimulate);
    for (const component of doc.components) {
      for (const pin of COMPONENT_DEFS[component.type].pins) {
        if (component.type === 'oscilloscope' && pin.id === 'ch2') continue;
        assert.ok(doc.wires.some(w=>[w.from,w.to].some(p=>p.componentId===component.id && p.pinId===pin.id)));
      }
    }
    assert.throws(()=>request.validate({...pred,confidence:.1}));
    assert.throws(()=>request.validate({...pred,label:'reject'}));
    assert.throws(()=>request.validate({...pred,rows:rows.slice(1)}));
    assert.throws(()=>request.validate({...pred,rows:[...rows,'resistor in 0']}));
  }
  for (const invalid of ['an LED with a 10 mH inductor','an RL low pass filter with a smoothing capacitor',
    'a 5 V LED with 10 V', 'an RL high pass with 0 mH', 'a bridge rectifier with a 10 V resistor']) {
    assert.throws(()=>parseDrawing('Draw '+invalid));
  }
});

test('RC cutoff and labelled component edits use bounded SI values and preserve the original', () => {
  const req = parseDrawing('I need an RC low-pass filter with a cutoff of 1 kHz and a 2 kΩ resistor.');
  const filter = schematic(req.validate({label:'low',confidence:1}));
  assert.ok(Math.abs(filter.components.find(c=>c.type==='capacitor').params.capacitance-7.957747154594767e-8)<1e-17);
  const circuit = schematic(interpret('Draw a series RLC circuit'));
  for (const [prompt,field,value] of [['Change C1 to 220 nF','capacitance',2.2e-7],
    ['Set L1 to 4.7 mH','inductance',.0047],['Please swap R1 for a 2 kΩ resistor','resistance',2000]]) {
    const edit = parseEdit(prompt);
    const updated = editCircuit(circuit,edit,[]);
    const get = doc=>doc.components.find(c=>c.params.label===edit.label).params[field];
    assert.equal(get(updated),value);
    assert.notEqual(get(circuit),value);
  }
  const divider = generate('Draw a 12 V to 5 V divider');
  const edited = editCircuit(divider,parseEdit('Put a 220 µF capacitor across R2'),[]);
  assert.equal(edited.components.at(-1).params.capacitance,.00022);
  assert.ok(edited.wires.slice(-2).every(w=>w.from.componentId===edited.components.find(c=>c.params.label==='R2').id));
  assert.throws(()=>editCircuit(divider,parseEdit('Put a scope across R5'),[]));
  assert.throws(()=>parseEdit('Replace L1 with a 12 kΩ resistor'));
  assert.throws(()=>parseEdit('Change C1 to 0 nF'));
  assert.equal(parseEdit('Do not change R1 to 330 ohms'),undefined);
});

test('series insertion moves the old junction, parallel edits and removal preserve nets', () => {
  const bridge = generate('Draw a bridge rectifier');
  const load = bridge.components.find(c => c.type === 'resistor');
  const series = editCircuit(bridge,parseEdit('Put a 330 ohm resistor in series with R1'),[]);
  const resistor = series.components.at(-1);
  assert.equal(resistor.params.resistance,330);
  const nets = compileCircuitToSpice(series.components,series.wires).pinNetMap;
  assert.equal(nets[resistor.id+':b'],nets[load.id+':a']);
  assert.notEqual(nets[resistor.id+':a'],nets[load.id+':a']);
  const parallel = editCircuit(series,parseEdit('Add a frequency counter across R1'),[]);
  const meter = parallel.components.at(-1);
  const measured = compileCircuitToSpice(parallel.components,parallel.wires);
  assert.ok(measured.canSimulate);
  assert.equal(measured.pinNetMap[meter.id+':pos'],measured.pinNetMap[load.id+':a']);
  assert.equal(measured.pinNetMap[meter.id+':neg'],measured.pinNetMap[load.id+':b']);
  assert.deepEqual(editCircuit(parallel,parseEdit('Remove the frequency meter'),[]),series);
  assert.throws(()=>editCircuit(series,parseEdit('Remove the resistor'),[]),/Select one/);
});

test('analysis goals distinguish requests for measurements, suggestions and changes', () => {
  assert.equal(circuitGoal('Why is the output noisy?').mode,'inspect');
  assert.equal(circuitGoal('Make it linear, make it better').mode,'suggest');
  assert.equal(circuitGoal('Please make it better').mode,'improve');
  assert.equal(circuitGoal('Make the output closer to 3.3 V').volts,3.3);
  assert.equal(circuitGoal('Do not optimize it'),undefined);
  assert.equal(circuitGoal('Reduce ripple and remove R1'),undefined);
  const detach = attachEditor({document:generate('Draw a bridge rectifier')},()=>{});
  const pending = analysisSnapshot();
  detach();
  assert.throws(()=>pending.apply({kind:'smooth',capacitance:.001}),/changed/);
});
