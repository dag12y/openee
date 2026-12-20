export interface Prediction { label: string; confidence: number }

export interface PreparedCommand {
  inputs: string[];
  circuitTopic?: string;
  apply(predictions: Prediction[]): string;
}

export interface CommandTarget {
  circuitContext?(): import('../modules/commworld/state').CommSimParams;
  prepare(text: string): PreparedCommand;
  undo(): string;
  suggestions(): string[];
  watchSuggestions?(refresh: () => void): () => void;
}

export function clarify(): never {
  throw new Error('Please name one control per instruction, with a value or direction.');
}

export function splitCommand(text: string) {
  if (text.length > 300) return clarify();
  const clauses = text.toLowerCase().replace(/\s+/g, ' ').trim()
    .replace(/distance and terrain shadowing/g, 'terrain shadowing')
    .replace(/([a-z])\.(?=\s)/g, '$1,')
    .split(/\s*(?:[,;]\s*(?:and\s+)?(?:then\s+)?|\b(?:and then|and|then)\b)\s*/)
    .map(c => c.trim().replace(/[.!?]$/, '').trim());
  if (clauses.length > 6 || clauses.some(c => !c || c.length > 120)) return clarify();
  return clauses;
}

export function modelInput(clause: string) {
  return clause.replace(/[-+]?(?:\d*\.\d+|\d+)/g, ' value ').trim().replaceAll('  ', ' ');
}
