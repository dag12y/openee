import { amEngine, amModelRef, maxSamples, type AmModel } from '../../../../packages/engine-communications/src/index.js';
import { setNativeValue } from '../params-drawer';

export interface Control {
  input: HTMLInputElement;
  name: string;
  unit: string;
  value: number;
  min: number;
  max: number;
  step: number;
  component: string | undefined;
}

type Field = [name: string, unit: string, min: number, max: number, increment: number];
// The two vanilla labs use exact-value fields. Their bounds come from the
// numerical contracts, not the narrower quick-adjust slider intervals.
const am: Record<string, Field> = {
  carrierAmplitude: ['carrier amplitude', 'V', 0, Infinity, .1],
  modulationIndex: ['modulation index', '', 0, Infinity, .05],
  messageFrequencyHz: ['message frequency', 'Hz', 0, Infinity, 10],
  carrierFrequencyHz: ['carrier frequency', 'Hz', 0, Infinity, 100],
  sampleRateHz: ['sampling frequency', 'Hz', 0, Infinity, 100],
  sampleCount: ['sample count', 'samples', 1, maxSamples, 1],
};
const fourier: Record<string, Field> = {
  'fs-amp': ['amplitude', 'V', -1e6, 1e6, .1],
  'gr-amp': ['amplitude', 'V', -1e6, 1e6, .1],
  'fs-dc': ['dc offset', 'V', -1e6, 1e6, .1],
  's3-harmonics': ['harmonics', '', 1, 400, 1],
  's3-epi-k': ['harmonics', '', 1, 200, 1],
  'tf-amp': ['amplitude', 'V', -1e6, 1e6, .1],
  'tf-shift': ['time shift', 's', -1e4, 1e4, .1],
  'tf-width': ['width', 's', Number.MIN_VALUE, 1e4, .1],
  'tf-mod': ['carrier frequency', 'Hz', -1e5, 1e5, 1],
  'tf-decay': ['decay rate', '1/s', Number.MIN_VALUE, 1e4, .1],
  'tf-bw': ['bandwidth', 'Hz', .2, 10, .1],
};

export function controls(root: HTMLElement, slug: string): Control[] {
  const fields = slug === 'conventional-am' ? am : slug === 'fourier-series' ? fourier : null;
  const inputs = root.querySelectorAll<HTMLInputElement>(fields ? 'input[id]' : 'input[type=range][data-ai], input[type=number][data-ai]');
  const result: Control[] = [];
  for (const input of inputs) {
    // Parameter drawers conceal the original controls. Inactive tabs are excluded.
    if (input.matches(':disabled') || input.readOnly || input.closest('[hidden], [inert], [aria-hidden=true]')) continue;
    if (fields && !Object.hasOwn(fields, input.id)) continue;
    if (!fields && (!input.min || !input.max)) continue;
    const [name, unit, min, max, step] = fields?.[input.id] ??
      [input.dataset.ai!, input.dataset.unit ?? '', Number(input.min), Number(input.max), Number(input.step || 1)];
    if (!name || !(step > 0) || !(max > min)) continue;
    const component = input.closest<HTMLElement>('[data-component-id]')?.dataset.componentId;
    result.push({ input, name, unit, min, max, step, component, value: input.valueAsNumber });
  }
  return result;
}

export function sameControls(a: Control[], b: Control[]) {
  return a.length === b.length && a.every((x, i) => {
    const y = b[i]!;
    return x.input === y.input && x.name === y.name && x.component === y.component && x.unit === y.unit &&
      x.min === y.min && x.max === y.max && x.step === y.step && Object.is(x.value, y.value);
  });
}

export function commit(slug: string, before: Control[], next: Control[]) {
  const changed = next.filter((c, i) => c.value !== before[i]!.value);
  if (slug === 'conventional-am') {
    const model = Object.fromEntries(next.map(c => [c.input.id, c.value])) as AmModel;
    const validation = amEngine.validate(model, amModelRef);
    if (!validation.ok) throw new Error(validation.diagnostics[0]?.message ?? 'Invalid AM settings.');
    // Notify once after the entire model validates, preserving Live and Manual modes.
    for (const c of changed) c.input.value = String(c.value);
    changed[0]?.input.dispatchEvent(new Event('input', { bubbles: true }));
    return;
  }
  // Use the same event path as the Parameters drawer. Preflight the entire
  // batch and restore the original values if an interdependent slider rejects it.
  try {
    for (const c of changed) {
      if (!c.input.isConnected || c.input.disabled) throw new Error('This control is no longer available.');
      setNativeValue(c.input, String(c.value));
    }
    if (next.some(c => !Object.is(c.input.valueAsNumber, c.value))) {
      throw new Error('These controls are linked. Try one change at a time.');
    }
  } catch (error) {
    for (const c of before) {
      if (c.input.isConnected && c.input.valueAsNumber !== c.value) setNativeValue(c.input, String(c.value));
    }
    throw error;
  }
}
