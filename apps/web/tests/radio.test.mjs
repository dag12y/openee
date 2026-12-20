import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'vite';
const server = await createServer({
  configFile: false,
  server: { middlewareMode: true, watch: null },
  optimizeDeps: { noDiscovery: true },
});
after(() => server.close());
const load = (name) => server.ssrLoadModule('/src/modules/commworld/' + name + '.ts');
const { createInitialSnapshot } = await load('state');
const { RadioStream, newFrame } = await load('radio');
const { reception } = await load('broadcast');
const { score, startChallenge } = await load('lessons');
const { buildBasebandAudio, describeFrame } = await load('signalEngine');
const link = (s) => reception(s, { x: 0, z: 22 });
const tone = buildBasebandAudio({ ...createInitialSnapshot().params, audioSource: 'tone' }, null);

test('doubling power adds 3.0103 dB, half-power tuning is applied once', () => {
  const s = createInitialSnapshot();
  const before = link(s).link;
  s.params.txPowerW *= 2;
  const after = link(s).link;
  assert.ok(Math.abs(after.rxPowerDbm - before.rxPowerDbm - 3.01029996) < 1e-6);
  assert.ok(Math.abs(after.alpha / before.alpha - Math.SQRT2) < 1e-10);
  s.params.rxTuningFreqHz += 1100;
  const tuned = link(s).link;
  assert.equal(tuned.alpha, after.alpha);
  assert.ok(Math.abs(tuned.detuneFactor - Math.SQRT1_2) < 1e-8);
  assert.ok(Math.abs(tuned.snrDb - before.snrDb) < 1e-6);
});

test('stream state is continuous across block boundaries, all schemes recover a clean 1 kHz tone', () => {
  const s = createInitialSnapshot();
  s.params.awgnEnabled = false;
  for (const scheme of ['AM', 'DSB-SC', 'SSB', 'VSB', 'FM', 'PM']) {
    s.params.scheme = scheme;
    const radio = new RadioStream(link(s), tone);
    const frame = newFrame();
    const out = new Float32Array(4096);
    radio.render(out.subarray(0, 3072));
    radio.render(out.subarray(3072), frame);
    const batched = new RadioStream(link(s), tone);
    const check = new Float32Array(out.length);
    for (let i = 0; i < check.length; i += 128) batched.render(check.subarray(i, i + 128));
    assert.deepEqual(out, check);
    assert.ok(out.every((v) => Number.isFinite(v) && Math.abs(v) <= 0.75));
    assert.ok(describeFrame(frame, s.params).correlationPct > 75, scheme);
    const crossings = frame.recovered.reduce((n, v, i, a) => n + Number(v > 0 && a[i - 1] <= 0), 0);
    assert.ok(crossings === 23 || crossings === 24, scheme);
  }
});

test('interference adds in linear power and moving an obstacle changes the link', () => {
  const s = createInitialSnapshot();
  const clear = link(s);
  s.world.stations = true;
  const mixed = link(s);
  assert.ok(mixed.sinr < clear.sinr);
  assert.equal(mixed.rivals.length, 4);
  const ratio = mixed.rivals.reduce(
    (a, r) => a + 10 ** ((r.rxPowerDbm - mixed.link.rxPowerDbm) / 10),
    10 ** (-mixed.link.snrDb / 10),
  );
  assert.ok(Math.abs(mixed.sinr + 10 * Math.log10(ratio)) < 1e-8);
  s.world.barrier = true;
  assert.ok(link(s).link.snrDb < clear.link.snrDb);
  s.world.barrierX = 60;
  assert.equal(link(s).link.snrDb, clear.link.snrDb);
});

test('every challenge starts unsolved and has an achievable solution', () => {
  for (let i = 0; i < 5; i++) {
    const s = startChallenge(createInitialSnapshot(), i);
    assert.equal(score(s, i, -1).pass, false);
    if (i === 0) s.params.rxTuningFreqHz = 10000;
    if (i === 1) {
      s.params.txPowerW = 35;
      Object.assign(s.world, { towerX: 0, towerZ: 0, height: 55 });
    }
    if (i === 2) s.params.mu = 0.9;
    if (i === 3) s.world.towerX = 50;
    assert.ok(score(s, i, 1).pass, String(i));
  }
});

test('receiver motion gives a small signed shift and stops with the simulation', () => {
  const s = createInitialSnapshot();
  s.activeReceiverId = 'car';
  const away = reception(s, { x: 20, z: -26, vx: 3, vz: 0 });
  assert.ok(away.dopplerHz < 0 && Math.abs(away.dopplerHz) < 0.0011);
  assert.equal(reception(s, { x: 20, z: -26, vx: -3, vz: 0 }).dopplerHz, -away.dopplerHz);
  s.isSimulating = false;
  assert.equal(reception(s, { x: 20, z: -26, vx: 3, vz: 0 }).dopplerHz, 0);
});

test('invalid cross-window settings are rejected before DSP', async () => {
  const { validRadioPatch } = await load('state');
  assert.ok(validRadioPatch(createInitialSnapshot().params));
  for (const patch of [
    { mu: NaN },
    { txPowerW: Infinity },
    { rxVolume: -0.5 },
    { deltaFHz: 0 },
    { scheme: 'QAM' },
    { audioSource: 'remote' },
  ])
    assert.equal(validRadioPatch(patch), false);
});

test('single-tone AM produces the analytic carrier and sideband amplitudes', () => {
  const s = createInitialSnapshot();
  const p = s.params;
  p.awgnEnabled = false;
  p.mu = 0.8;
  const radio = new RadioStream(link(s), tone);
  const warm = new Float32Array(4096);
  radio.render(warm);
  const out = new Float32Array(4410);
  const frame = newFrame(out.length);
  radio.render(out, frame);
  const amplitude = (hz) => {
    let x = 0,
      y = 0;
    frame.modulated.forEach((sample, i) => {
      const a = (2 * Math.PI * hz * i) / 44100;
      x += sample * Math.cos(a);
      y += sample * Math.sin(a);
    });
    return (2 * Math.hypot(x, y)) / out.length;
  };
  assert.ok(Math.abs(amplitude(10000) - 1.5) < 0.001);
  for (const hz of [9000, 11000]) assert.ok(Math.abs(amplitude(hz) - 0.6) < 0.001);
});
