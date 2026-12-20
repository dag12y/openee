import { load } from './inference';

let classifier: ReturnType<typeof load> | undefined;
self.onmessage = async ({ data }: MessageEvent<{ root: string; inputs: string[]; cpu?: boolean; testSoftwareGPU?: boolean }>) => {
  try {
    const predict = await (classifier ??= load(data.root, data.cpu, data.testSoftwareGPU));
    self.postMessage(await predict(data.inputs));
  } catch (error) {
    classifier = undefined;
    self.postMessage({ error: error instanceof Error ? error.message : 'Local inference failed.' });
  }
};
