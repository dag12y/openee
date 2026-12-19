import model from '../../../../tools/openee-ai/circuit-weights.json';
import type { Prediction } from './commands';

// Corresponds to train_circuits.py. Unknown words cannot gain authority by
// appearing alongside a high-confidence topology name.
export function classifyTopology(text: string): Prediction {
  const scores = [...model.weights._];
  for (const word of new Set(text.split(' '))) {
    if (word === 'of' || word === 'for') continue;
    if (!Object.hasOwn(model.weights, word)) return { label: 'reject', confidence: 1 };
    const weights = model.weights[word as keyof typeof model.weights];
    weights.forEach((weight, i) => { scores[i] = scores[i]! + weight; });
  }
  const max = Math.max(...scores);
  return { label: model.labels[scores.indexOf(max)]!, confidence: 1 / scores.reduce((sum, x) => sum + Math.exp(x - max), 0) };
}
