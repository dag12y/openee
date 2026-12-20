import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { createServer } from 'vite';

const vite = await createServer({
  configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true },
});
after(() => vite.close());
const load = file => vite.ssrLoadModule('/src/modules/commworld/' + file + '.ts');
const { CommandSession, plan, splitCommand, modelInput } = await load('ai/controller');
const { createInitialSnapshot, commWorldStore: store } = await load('state');
const { computeScopeSnapshot, runReceiverAudioPipeline } = await load('signalEngine');
const { evaluatePropagation } = await load('terrain');
const { COMM_EXPERIMENTS } = await load('experiments');
// Test the validation boundary directly. Browser tests run the real ONNX graph.
const actions = (...labels) => labels.map(label => ({label, confidence: 1}));
const execute = (text, ...labels) => plan(createInitialSnapshot(), splitCommand(text), actions(...labels), null).next;

test('multiple values use original units and leave the tuner alone', () => {
  const s = execute('Set the carrier to 12 kHz, message frequency to 500 Hz and amplitude to 2 volts.', 'fcHz', 'fmHz', 'AmV');
  assert.deepEqual(s.params, { ...createInitialSnapshot().params, fcHz: 12000, fmHz: 500, AmV: 2 });
  assert.equal(modelInput('carrier 5.5khz'), 'carrier value khz');
  assert.equal(execute('Set AM modulation index to 80%', 'mu').params.mu, .8);
  assert.equal(execute('decrease volume by 10%', 'rxVolume').params.rxVolume, .65);
  assert.equal(execute('change PM sensitivity to 2 rad/V', 'kpRadPerV').params.scheme, 'PM');
  assert.equal(execute('increase power by 5 watts', 'txPowerW').params.txPowerW, 45);
  assert.equal(execute('halve message frequency', 'fmHz').params.fmHz, 500);
  assert.equal(execute('switch to FM and increase the frequency deviation', 'scheme.FM', 'deltaFHz').params.deltaFHz, 2600);
  assert.equal(execute('use lower sideband', 'side.LSB').params.ssbSideband, 'LSB');
  assert.equal(execute('show me inside the receiver', 'xray').xrayMode, true);
  assert.equal(execute('show the coverage map', 'layer.coverageMap').layers.coverageMap, true);
  assert.equal(execute('follow the car', 'camera.follow-car').cameraMode, 'follow-car');
  assert.equal(execute('show me overmodulation', 'experiment.am-overmodulation').params.mu, 1.45);
  assert.equal(execute('run the receiver detuning preset', 'experiment.rx-detuning').params.rxTuningFreqHz, 12400);
  assert.throws(() => execute('run the receiver detuning preset silently', 'experiment.rx-detuning'));
  assert.equal(plan(s, ['tune the car radio to the transmitter'], actions('rx.car'), null).next.params.rxTuningFreqHz, 12000);
});

test('reject invalid, ambiguous, contradictory and partially supported batches atomically', () => {
  const session = new CommandSession();
  const initial = store.getState();
  for (const [cmd, ...labels] of [
    ['carrier -5 kHz', 'fcHz'],
    ['carrier 4499 Hz', 'fcHz'],
    ['carrier 15.01 kHz', 'fcHz'],
    ['volume 101%', 'rxVolume'],
    ['increase frequency', 'fcHz'],
    ['switch to QAM', 'scheme.AM'],
    ['drop noise and reset', 'noiseLevel', 'reset'],
    ['turn on an interferer', 'awgn'],
    ['change the frequency to 1 kHz', 'fmHz'],
    ['carrier 12.3.4 kHz', 'fcHz'],
    ['carrier 12 MHz', 'fcHz'],
    ['FM and set AM index to 0.8', 'scheme.FM', 'mu'],
    ['carrier 12 kHz and amplitude 7 V', 'fcHz', 'AmV'],
    ['increase it', 'context'],
    ['undo and reset', 'undo', 'reset'],
    ['do not reset', 'reset'],
    ['do not increase volume', 'rxVolume'],
    ['tune the car radio to 1 mHz', 'rx.car'],
    ['carrier 1e4 Hz', 'fcHz'],
    ['set power to Infinity', 'txPowerW'],
    ['show the coverage map or reset', 'layer.coverageMap'],
    ['switch to FM and', 'scheme.FM'],
    ['double carrier frequency', 'fcHz'],
    ['set noise level to .251', 'noiseLevel'],
    ['set carrier amplitude to 2 V', 'AmV'],
  ]) {
    assert.throws(() => session.apply(initial, splitCommand(cmd), actions(...labels)), undefined, cmd);
    assert.equal(store.getState(), initial);
  }
  for (const invalid of [null, [], [null], ...['__proto__', 'constructor', 'scheme.QAM', 'reject', 'fmHz']
    .map(label => [{label, confidence: 1}]), [{label:'fcHz', confidence: NaN}], [{label:'fcHz',confidence:.1}]]) {
    assert.throws(() => session.apply(initial, ['set carrier to 12 khz'], invalid));
  }
  assert.deepEqual(initial, createInitialSnapshot());
});

test('one notification per command, bounded undo, reset and stale input protection', () => {
  const session = new CommandSession();
  let count = 0;
  const unsubscribe = store.subscribe(() => count++);
  const run = (cmd, ...labels) => session.apply(store.getState(), splitCommand(cmd), actions(...labels));
  const before = store.getState();
  assert.match(run('Set FM deviation to 3 kHz and increase channel noise', 'deltaFHz', 'noiseLevel'), /FM.*3 kHz.*0.04/);
  assert.equal(count, 2);
  assert.equal(store.getState().params.deltaFHz, 3000);
  assert.throws(() => run('double it', 'context'), /Which parameter/);
  run('set noise level to .04', 'noiseLevel');
  run('double it', 'context');
  assert.equal(store.getState().params.noiseLevel, .08);
  run('reset the simulation', 'reset');
  assert.deepEqual(store.getState(), createInitialSnapshot());
  run('undo', 'undo');
  assert.equal(store.getState().params.noiseLevel, .08);
  session.undo();
  session.undo();
  session.undo();
  assert.equal(store.getState(), before);
  run('set power to 60 w', 'txPowerW');
  const pending = store.getState();
  store.updateParams({txPowerW: 30});
  assert.throws(() => session.apply(pending, ['double it'], actions('context')));
  assert.throws(() => session.undo());
  assert.equal(store.getState().params.txPowerW, 30);
  unsubscribe();
  store.reset();
});

test('all presets and schemes feed the existing DSP and receiver paths', () => {
  const names = ['am index experiment', 'overmodulation', 'fm deviation experiment', 'pm phase response',
    'terrain shadowing', 'noise effect on audio', 'receiver detuning', 'compare schemes'];
  assert.deepEqual(names.map((n,i) => execute('run ' + n, 'experiment.' + COMM_EXPERIMENTS[i].id).activeExperimentId), COMM_EXPERIMENTS.map(e => e.id));
  for (const scheme of ['AM', 'DSB-SC', 'SSB', 'VSB', 'FM', 'PM']) {
    const { params } = execute('use ' + scheme + ' and carrier 12 kHz and use tone', 'scheme.' + scheme, 'fcHz', 'source.tone');
    assert.equal(params.scheme, scheme);
    const prop = evaluatePropagation(0, 22, 1.9, params);
    const scope = computeScopeSnapshot(params, prop, null, 0);
    assert.ok(scope.modulated.length > 0 && scope.modulated.every(Number.isFinite));
    assert.ok(Math.abs(scope.carrier[1] - 1.5 * Math.cos(2 * Math.PI * 12000 / 100000)) < 1e-5);
  }
  const { params } = execute('use tone and tune the car radio to the transmitter', 'source.tone', 'rx.car');
  const audio = runReceiverAudioPipeline(params, evaluatePropagation(0, 22, 1.9, params), null);
  assert.ok(audio.recovered.length > 0 && audio.recovered.every(Number.isFinite));
});

test('named stations, speed and propagation controls share history and reject stale or invalid updates', () => {
  store.reset();
  const session = new CommandSession();
  const run = text => {
    const action = session.prepare(text);
    assert.deepEqual(action.inputs, []);
    return action.apply([]);
  };
  const initial = store.getState();
  assert.match(run('Could you tune in to City Radio?'), /9 kHz/);
  assert.equal(store.getState().params.rxTuningFreqHz,9000);
  assert.equal(store.getState().params.scheme,'AM');
  assert.ok(store.getState().world.stations);
  session.undo();
  assert.equal(store.getState(),initial);
  for (const [name,hz] of [['University',6000],['News',12000],['Community',14000]]) {
    run('Switch to '+name+' radio');
    assert.equal(store.getState().params.rxTuningFreqHz,hz);
  }
  run('Stop the car');
  assert.equal(store.getState().world.speed,0);
  const pending = session.prepare('Enable multipath');
  run('Set the car speed to 1.5x');
  assert.equal(store.getState().world.speed,1.5);
  assert.throws(()=>pending.apply([]), /Controls changed/);
  run('Point the antenna at 90 degrees');
  run('Add a barrier');
  run('Turn on delayed echo');
  const state = store.getState();
  assert.equal(state.world.bearing,90);
  assert.ok(state.world.directional && state.world.barrier && state.world.reflections);
  assert.throws(()=>session.prepare('Set car speed to 3.25x'));
  assert.throws(()=>session.prepare('Point the antenna at 91°'));
  assert.throws(()=>session.prepare('Do not stop the car').apply(actions('rx.car')));
  assert.throws(()=>session.prepare('Tune to City radio and reset').apply(actions('rx.car','reset')));
  assert.equal(store.getState(),state);
  store.reset();
});

test('informal radio requests reach the same grounded controller', () => {
  store.reset();
  const session = new CommandSession();
  const request = session.prepare('Please make the radio louder and turn the static down');
  assert.deepEqual(request.inputs,['increase volume','decrease channel noise']);
  request.apply(actions('rxVolume','noiseLevel'));
  assert.equal(store.getState().params.rxVolume,.8);
  assert.equal(store.getState().params.noiseLevel,.03);
  assert.throws(()=>session.prepare('Do not make the audio louder').apply(actions('rxVolume')));
  assert.deepEqual(session.prepare('Tune in to 9 kHz').inputs,['tune radio to value khz']);
  store.reset();
});
