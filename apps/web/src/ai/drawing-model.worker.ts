import { parseEdit, predictRows } from './circuit-plan';
import weights from '../../../../tools/openee-ai/graph-weights.json';
import { classifyTopology } from './circuit-model';
import { load } from './inference';

let encoder: ReturnType<typeof load> | undefined;

// Match circuit_data.normalize. All SI quantities are resolved from the original request.
function normalize(command: string) {
  return command
    .toLowerCase()
    .replace(/[µμ]/g, 'u')
    .replace(/ω/g, 'ohm')
    .replace(/\d*\.?\d+/g, ' value ')
    .trim()
    .replace(/\s+/g, ' ');
}

self.onmessage = async ({ data }: MessageEvent<{ command: string; topic: string }>) => {
  const { command, topic } = data;
  const root = self.location.origin + '/assets/circuit-ai-v1/';
  const predict = await (encoder ??= load(root, true, false, true)).catch(() => {
    encoder = undefined;
    return null;
  });
  // Keep the old offline subset available only on initialization failure.
  if (!predict) {
    const result =
      topic === 'edit'
        ? { label: parseEdit(command)?.kind, confidence: 1 }
        : topic.startsWith('net ')
          ? { label: 'net', rows: predictRows(weights, topic) }
          : classifyTopology(topic);
    self.postMessage({ predictions: [result], backend: 'Circuit AI unavailable · basic offline mode' });
    return;
  }
  try {
    const result = await predict([normalize(command)]);
    self.postMessage({ ...result, backend: `Circuit AI · WASM · ${Math.round(result.elapsed)} ms` });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : 'Circuit inference failed.' });
  }
};
