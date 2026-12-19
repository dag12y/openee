import { classifyTopology } from './circuit-model';

self.onmessage = ({ data }: MessageEvent<string>) => {
  self.postMessage({ predictions: [classifyTopology(data)], backend: 'Circuit model' });
};
