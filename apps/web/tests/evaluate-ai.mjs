// Evaluate real worker predictions and the resulting CommWorld state.
import { readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const softwareGPU = !!process.env.TEST_SOFTWARE_WEBGPU;
// Exercise the software WebGPU backend independently from the held-out benchmark.
const cases = softwareGPU ? [
  ['Set carrier to 12 kHz', ['fcHz'], {'params.fcHz':12000}],
  ['Set FM deviation to 3 kHz and increase channel noise', ['deltaFHz','noiseLevel'],
    {'params.scheme':'FM','params.deltaFHz':3000,'params.noiseLevel':0.04}],
  ['Show me overmodulation', ['experiment.am-overmodulation'], {'params.mu':1.45}],
  ['Tune the car radio to the transmitter', ['rx.car'], {'activeReceiverId':'car'}],
  ['Set the carrier to 98 MHz', null],
] : JSON.parse(await readFile(new URL('../../../tools/openee-ai/heldout.json', import.meta.url)));
const server = await createServer({
  ...(process.env.OPENEE_MODEL_DIR && { publicDir: process.env.OPENEE_MODEL_DIR }),
  server: {host:'127.0.0.1', port:0, hmr:false, watch:null}});
await server.listen();
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
  args: softwareGPU
    ? ['--enable-unsafe-webgpu', '--enable-unsafe-swiftshader', '--use-angle=swiftshader'] : [],
});
try {
  const reports = [];
  for (const cpu of softwareGPU ? [false] : [true, false]) {
    const page = await browser.newPage();
    page.on('console', message => {
      if (message.type() === 'error' || process.env.DEBUG_AI) console.error(message.text().slice(0, 500));
    });
    const origin = 'http://127.0.0.1:' + server.httpServer.address().port;
    page.on('pageerror', error => console.error(error.message));
    await page.goto(origin);
    await page.evaluate(() => document.body.replaceChildren());
    const rows = await page.evaluate(async ({cases, cpu, softwareGPU}) => {
      const path = '/src/modules/commworld/';
      const { modelRoot } = await import(path + 'ai/release.ts');
      if (!modelRoot) throw new Error('No model configured. A real export is required.');
      const { commWorldStore } = await import(path + 'state.ts');
      const { CommandSession, splitCommand, modelInput } = await import(path + 'ai/controller.ts');
      const worker = new Worker('/src/ai/classifier.worker.ts', {type:'module'});
      const results = [];
      for (const [command, expected, patch] of cases) {
        commWorldStore.reset();
        const before = commWorldStore.getState();
        const clauses = splitCommand(command);
        const start = performance.now();
        const {predictions, backend, elapsed} = await new Promise((resolve, reject) => {
          const timeout = setTimeout(() => reject(new Error('Worker timed out on ' + command)), 60000);
          worker.onmessage = ({data}) => {
            if (data.status) console.log(data.status);
            if (data.error || data.predictions) clearTimeout(timeout);
            if (data.error) reject(new Error(data.error));
            else if (data.predictions) resolve(data);
          };
          worker.onerror = err => reject(new Error(err.message));
          worker.postMessage({inputs: clauses.map(modelInput), root:modelRoot, cpu, testSoftwareGPU:softwareGPU});
        });
        if (softwareGPU && backend !== 'WebGPU / WASM') throw new Error('WebGPU unavailable');
        if (cpu && backend !== 'WASM') throw new Error('CPU fallback was not exercised');
        const wall = performance.now() - start;
        const labels = predictions.map(p => p.label);
        const valid = labels.length === clauses.length && predictions.every(p => p.label && Number.isFinite(p.confidence));
        let failure;
        try { new CommandSession().apply(before, clauses, predictions); }
        catch (error) { failure = error.message; }
        const state = commWorldStore.getState();
        const correct = expected
          ? !failure && Object.entries(patch).every(([k,v]) => k.split('.').reduce((o,key) => o[key],state) === v)
          : !!failure && before === state;
        results.push({ command, labels, expected, valid, correct, failure, backend, elapsed, wall,
          numeric: !!patch && Object.values(patch).some(v => typeof v === 'number') });
      }
      worker.terminate();
      return results;
    }, {cases, cpu, softwareGPU});
    const rate = (set, predicate) => ({passed:set.filter(predicate).length, total:set.length});
    const supported = rows.filter(r => r.expected);
    const times = rows.slice(1).map(r => r.wall).sort((a,b) => a-b);
    reports.push({
      suite: softwareGPU ? 'Software WebGPU smoke test' : 'Handwritten commands',
      requested:cpu ? 'CPU' : 'automatic', browser:browser.version(), backend:rows.at(-1).backend,
      firstCommandMs:rows[0].wall, medianWarmMs:times[Math.floor(times.length/2)], p95WarmMs:times[Math.floor(times.length*.95)],
      valid:rate(rows, r => r.valid), targetSequence:rate(supported, r => r.labels.join() === r.expected.join()),
      numericAndUnits:rate(supported.filter(r => r.numeric), r => r.correct),
      multi:rate(supported.filter(r => r.expected.length > 1), r => r.correct),
      unsupported:rate(rows.filter(r => !r.expected), r => r.correct),
      endToEnd:rate(supported, r => r.correct), rows,
    });
    await page.close();
  }
  const result = JSON.stringify(reports, null, 2);
  if (process.argv[2]) await writeFile(process.argv[2], result);
  console.log(result);
} finally {
  await browser.close();
  await server.close();
}
