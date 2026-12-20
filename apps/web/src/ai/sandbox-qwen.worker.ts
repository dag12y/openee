/// <reference types="vite/client" />
import { Tokenizer } from '@huggingface/tokenizers';
import * as ort from 'onnxruntime-web/webgpu';
import wasmURL from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url';
import { parseDesign, referenceRows } from './circuit-plan';
import { download } from './inference';
import { sandboxQwenRoot } from './sandbox-qwen-release';

const root = sandboxQwenRoot;
const status = (status: string) => self.postMessage({ status });
const layers = 24;
const keys = Array.from({ length: layers }, (_, i) => ['k' + i, 'v' + i]).flat();

// A complete plan already has exactly one valid set of rows for the parsed
// options. Propose those rows in training order. A triangular attention mask
// prevents each position from seeing the token it must predict.
function propose(topic: string) {
  if (!topic.startsWith('net ')) return '';
  const plan = parseDesign(topic.slice(4));
  if (!plan) throw new Error('Missing circuit design.');
  const { family } = plan.design;
  const [ground, ...rows] = referenceRows(plan.design);
  const meter = rows.pop();
  return [family === 'divider' ? 'ratio' : family, ground, meter, ...rows].join('\n');
}

async function start() {
  const read = async (file: string) => JSON.parse(new TextDecoder().decode(await download(root + file, file)));
  const config = await read('sandbox.json');
  if (
    config.context !== 256 ||
    config.eos !== 151645 ||
    typeof config.prefix !== 'string' ||
    typeof config.suffix !== 'string'
  )
    throw new Error('Incompatible sandbox model.');
  const tokenizer = new Tokenizer(await read('tokenizer.json'), await read('tokenizer_config.json'));
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmBinary = await download(wasmURL, 'Inference runtime');
  const bytes = await download(root + 'sandbox.onnx', 'Sandbox Qwen', 300_000_000);
  if (bytes.byteLength !== config.bytes) throw new Error('Incomplete Qwen download.');
  status('Initializing sandbox Qwen on CPU…');
  const session = await ort.InferenceSession.create(new Uint8Array(bytes), { executionProviders: ['wasm'] });

  return async (command: string, topic: string) => {
    if (command.length > 300 || command.includes('<|')) throw new Error('Use a plain circuit request.');
    const started = performance.now();
    let ids = tokenizer.encode(config.prefix + command + config.suffix).ids;
    if (ids.length > config.context - 80) throw new Error('Try a shorter circuit request.');
    const proposal = propose(topic);
    const draft = proposal ? tokenizer.encode(proposal).ids : [];
    if (draft.length >= 80) throw new Error('Circuit description too long.');
    ids = ids.concat(draft);
    let past = 0;
    const cache: Record<string, ort.Tensor> = {};
    for (const key of keys) cache['past_' + key] = new ort.Tensor('float32', new Float32Array(0), [2, 1, 0, 64]);
    const generated: number[] = [];
    let confidence = 0;
    for (let step = 0; step < 80; step++) {
      if (step % 8 === 0) status(step ? `Qwen · generating circuit · ${step} tokens…` : 'Qwen · reading request…');
      const n = ids.length;
      const mask = new Float32Array(n * (past + n));
      for (let i = 0; i < n; i++) mask.fill(-1e4, i * (n + past) + past + i + 1, (i + 1) * (n + past));
      const readout = BigInt64Array.from({ length: draft.length + 1 }, (_, i) => BigInt(n - draft.length - 1 + i));
      const result = await session.run({
        readout: new ort.Tensor('int64', readout, [readout.length]),
        ...cache,
        input_ids: new ort.Tensor('int64', BigInt64Array.from(ids, BigInt), [n]),
        positions: new ort.Tensor(
          'int64',
          BigInt64Array.from(ids, (_, i) => BigInt(i + past)),
          [n],
        ),
        mask: new ort.Tensor('float32', mask, [n, n + past]),
      });
      const logits = result.logits?.data;
      if (!(logits instanceof Float32Array) || logits.length !== 151936) throw new Error('Invalid Qwen output.');
      let best = 0;
      for (let i = 0; i < logits.length; i++) {
        if (!Number.isFinite(logits[i])) throw new Error('Non-finite model output.');
        if (logits[i]! > logits[best]!) best = i;
      }
      // This is first-token probability only. The original command must still
      // ground the label, every graph row and all quantities in the main thread.
      if (!step) confidence = 1 / logits.reduce((s, x) => s + Math.exp(x - logits[best]!), 0);
      if (draft.length) {
        const choices = result.choices?.data;
        if (
          !(choices instanceof BigInt64Array) ||
          choices.length !== readout.length ||
          choices[draft.length] !== BigInt(config.eos) ||
          draft.some((id, i) => choices[i] !== BigInt(id))
        ) {
          throw new Error('Qwen could not confirm the connections. Try rephrasing or using the compact model.');
        }
        generated.push(...draft);
      }
      if (draft.length || best === config.eos) {
        const [label, ...rows] = tokenizer.decode(generated).trim().split('\n');
        const graph = ['half', 'bridge', 'ratio', 'rl-low', 'rl-high', 'led'].includes(label ?? '');
        if (!label || label === 'net' || graph !== Boolean(rows.length))
          throw new Error('Invalid generated circuit.');
        return {
          predictions: [{ label, rows, confidence }],
          backend: `Sandbox Qwen · WASM · ${((performance.now() - started) / 1000).toFixed(1)} s`,
        };
      }
      if (best >= 151643) throw new Error('Unexpected Qwen control token.');
      generated.push(best);
      past += n;
      ids = [best];
      for (const key of keys) cache['past_' + key] = result['present_' + key]!;
    }
    throw new Error('Circuit response too long. Try a shorter request.');
  };
}

let model: ReturnType<typeof start> | undefined;
self.onmessage = async ({ data }: MessageEvent<{ command: string; topic: string }>) => {
  try {
    const predict = await (model ??= start());
    self.postMessage(await predict(data.command, data.topic));
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : 'Qwen failed. Try the compact model.' });
  }
};
