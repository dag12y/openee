/// <reference types="vite/client" />
import { Tokenizer } from '@huggingface/tokenizers';
import * as ort from 'onnxruntime-web/webgpu';
import wasmURL from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url';

function status(message: string) {
  self.postMessage({ status: message });
}

export async function download(url: string, title: string, limit = 100_000_000) {
  // Only immutable Hub revisions and versioned application assets are persisted.
  const persistent = url.startsWith('https://huggingface.co/') || import.meta.env.PROD;
  const cache = persistent && 'caches' in self
    ? await caches.open('openee-ai-v1').catch(() => null) : null;
  const hit = await cache?.match(url).catch(() => undefined);
  if (hit) return hit.arrayBuffer();
  status(`Loading ${title}…`);
  const response = await fetch(url, { credentials: 'omit' });
  if (!response.ok || !response.body) throw new Error(`Could not download ${title} (HTTP ${response.status}).`);
  const size = Number(response.headers.get('content-length'));
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  const reader = response.body.getReader();
  let bytes = 0;
  let last = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    bytes += value.length;
    if (bytes > limit) throw new Error('Model asset exceeds the download limit.');
    if (bytes - last >= 500_000) {
      last = bytes;
      const progress = size ? `${Math.min(100, Math.floor(bytes / size * 100))}%` : `${(bytes / 1e6).toFixed(1)} MB`;
      status(`${title} · ${progress}`);
    }
  }
  const data = await new Blob(chunks).arrayBuffer();
  await cache?.put(url, new Response(data)).catch(() => undefined);
  return data;
}

export async function load(root: string, cpu = false, testSoftwareGPU = false, circuit = false) {
  const json = async (file: string) => JSON.parse(new TextDecoder().decode(await download(root + file, file)));
  const { labels, rows }: { labels: string[]; rows: string[] } = circuit
    ? await json('schema.json') : { labels: await json('labels.json'), rows: [] };
  const stride = labels.length + rows.length;
  const tokenizer = new Tokenizer(await json('tokenizer.json'), await json('tokenizer_config.json'));
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmBinary = await download(wasmURL, 'Inference runtime');
  const bytes = new Uint8Array(await download(root + 'controller.onnx', circuit ? 'Circuit AI' : 'OpenEE AI'));
  type Adapter = { info?: { isFallbackAdapter?: boolean } };
  const webgpu = (navigator as Navigator & { gpu?: { requestAdapter(): Promise<Adapter | null> } }).gpu;
  const adapter = cpu ? null : await webgpu?.requestAdapter().catch(() => null);
  // Software WebGPU can be much slower than WASM on the same CPU.
  let gpu = !!adapter && (!adapter.info?.isFallbackAdapter || (import.meta.env.DEV && testSoftwareGPU));
  const create = () => {
    status(`Initializing ${gpu ? 'WebGPU' : 'CPU'}…`);
    return ort.InferenceSession.create(bytes, { executionProviders: gpu ? ['webgpu', 'wasm'] : ['wasm'] });
  };
  let session = await create().catch(() => {
    if (!gpu) throw new Error('This browser could not initialize WebAssembly inference.');
    gpu = false;
    return create();
  });
  return async (inputs: string[]) => {
    const sentences = inputs.map(input => tokenizer.encode(input).ids);
    const width = Math.max(...sentences.map(row => row.length));
    if (width > (circuit ? 48 : 40)) throw new Error('Try a shorter instruction.');
    const ids = new BigInt64Array(width * inputs.length);
    const mask = new BigInt64Array(ids.length);
    sentences.forEach((tokens, i) => {
      ids.set(tokens.map(BigInt), i * width);
      mask.fill(1n, i * width, i * width + tokens.length);
    });
    const tensor = (data: BigInt64Array) => new ort.Tensor('int64', data, [inputs.length, width]);
    const feeds = { input_ids: tensor(ids), attention_mask: tensor(mask) };
    status('Interpreting locally…');
    const start = performance.now();
    const result = await session.run(feeds).catch(async (error: unknown) => {
      if (!gpu) throw error;
      gpu = false;
      await session.release().catch(() => undefined);
      session = await create();
      return session.run(feeds);
    });
    const logits = result.logits?.data;
    if (!(logits instanceof Float32Array) || logits.length !== stride * inputs.length || !logits.every(Number.isFinite)) {
      throw new Error('Unexpected controller output.');
    }
    const predictions = inputs.map((_, i) => {
      const row = logits.subarray(i * stride, i * stride + labels.length);
      const peak = Math.max(...row);
      const confidence = 1 / row.reduce((sum, v) => sum + Math.exp(v - peak), 0);
      const prediction = { label: labels[row.indexOf(peak)], confidence };
      if (!circuit) return prediction;
      const offset = i * stride + labels.length;
      return { ...prediction, rows: rows.filter((_, j) => logits[offset + j]! > 0) };
    });
    return { predictions, backend: gpu ? 'WebGPU / WASM' : 'WASM', elapsed: performance.now() - start };
  };
}
