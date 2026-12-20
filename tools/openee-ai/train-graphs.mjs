// Run from the repository root. No Python, network or GPU required.
import { createRequire } from 'node:module';
const { createServer } = await import(
  createRequire(new URL('../../apps/web/package.json', import.meta.url)).resolve('vite')
);
import { createWriteStream, mkdirSync, writeFileSync } from 'node:fs';
import { once } from 'node:events';
import { performance } from 'node:perf_hooks';
import assert from 'node:assert/strict';

const vite = await createServer({
  configFile: false,
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});
const load = (name) => vite.ssrLoadModule('/apps/web/src/' + name + '.ts');
const { parseDesign, referenceRows, validatePlan, features, predictRows } = await load('ai/circuit-plan');
const { layout } = await load('ai/circuit-graph');
const { compileCircuitToSpice } = await load('circuit/netlist');
const { COMPONENT_DEFS } = await load('circuit/catalog');
const root = 'tools/openee-ai/';
mkdirSync(root + 'artifacts', { recursive: true });
const out = createWriteStream(root + 'artifacts/graph-examples.jsonl');
const weights = {};
const held = [];
const examples = new Set();
let seed = 41;
function pick(list) {
  seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
  return list[Math.floor((seed / 4294967296) * list.length)];
}
try {
  while (examples.size < 50000) {
    const family = pick(['half', 'bridge', 'divider']);
    const input = pick([5, 6, 9, 10, 12, 15, 18, 20, 24]);
    const options = [];
    let topic;
    if (family === 'divider') {
      const target = pick([1, 1.2, 1.5, 1.8, 2, 2.5, 3, 3.3, 4]);
      topic =
        pick(['voltage divider from', 'potential divider for', 'divider that converts', 'voltage divder from']) +
        ' ' +
        input +
        ' v to ' +
        target +
        ' v';
    } else {
      topic =
        (family === 'half'
          ? pick(['half wave', 'half-wave'])
          : pick(['full wave', 'bridge', 'full-wave bridge', 'four diode bridge'])) +
        pick([' rectifier', ' rectifer']);
      if (pick([true, false])) options.push(input + ' v');
      if (pick([true, false])) options.push(pick([50, 60, 100, 120, 250, 500, 1000]) + ' hz');
    }
    if (pick([true, false]))
      options.push(pick([100, 220, 470, 680, 1000, 2200, 3300, 4700, 5100, 6800, 10000]) + ' ohms load');
    if (pick([true, false]))
      options.push(
        pick([
          'a smoothing capacitor',
          'a cap',
          'a capaciter',
          'a capacitor to reduce ripple',
          pick([1, 2, 4.7, 10, 22, 47, 68, 100, 220, 330, 470, 680, 1000]) + ' uf capacitor',
        ]),
      );
    if (pick([true, false])) options.push(pick(['a scope', 'an oscilloscope', 'a scope across the load']));
    if (options.length) topic += ' with ' + options.join(' and ');
    const prompt = pick(['draw a ', 'make me a ', 'design a ', 'build a ', 'could you create a ']) + topic;
    if (examples.has(prompt)) continue;
    examples.add(prompt);
    const { design, topic: normalized } = parseDesign(topic);
    assert.equal(design.family, family);
    const rows = referenceRows(design);
    const plan = validatePlan(design, rows);
    const { components, wires } = layout(plan);
    const ids = new Map(components.map((c) => [c.id, c.type]));
    for (const w of wires)
      for (const end of [w.from, w.to])
        assert.ok(COMPONENT_DEFS[ids.get(end.componentId)].pins.some((pin) => pin.id === end.pinId));
    const netlist = compileCircuitToSpice(components, wires);
    assert.ok(netlist.hasGround && netlist.canSimulate && !/NaN|Infinity/.test(netlist.netlist));
    const test = examples.size % 10 === 0;
    if (!out.write(JSON.stringify({ prompt, plan, split: test ? 'test' : 'train' }) + '\n'))
      await once(out, 'drain');
    if (test) {
      held.push({ design, normalized });
      continue;
    }
    // Independent binary perceptrons predict component + net rows. All
    // activations and parameter updates use integers.
    for (const row of rows) weights[row] ??= {};
    const words = features(normalized);
    for (const [row, w] of Object.entries(weights)) {
      const target = rows.includes(row) ? 1 : -1;
      const activation = words.reduce((sum, k) => sum + (w[k] ?? 0), 0);
      if (target * activation <= 1) for (const k of words) w[k] = (w[k] ?? 0) + target;
    }
  }
  out.end();
  await once(out, 'finish');
  const start = performance.now();
  let passed = 0;
  for (const { design, normalized } of held) {
    try {
      validatePlan(design, predictRows(weights, normalized));
      passed++;
    } catch {}
  }
  console.log({ examples: examples.size, held: held.length, passed, decodeMs: performance.now() - start });
  assert.equal(passed, held.length);
  writeFileSync(root + 'graph-weights.json', JSON.stringify(weights) + '\n');
} finally {
  await vite.close();
}
