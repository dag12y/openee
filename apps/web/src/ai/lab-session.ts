import { drawingExamples } from './draw';
import { parseEdit } from './circuit-plan';
import { prepareEdit, undoDrawing } from './circuit-bridge';
import vocabulary from '../../../../tools/openee-ai/vocabulary.json';
import { clarify, modelInput, splitCommand, type CommandTarget, type Prediction } from './commands';
import { controls, sameControls, commit, type Control } from './lab-controls';
import { adjust } from './lab-numbers';

// Shared vocabulary is classified on device. Additional lab-specific names
// have an exact, bounded grammar until they have trained labels of their own.
const labels: Record<string, keyof typeof vocabulary> = {
  'carrier frequency': 'fcHz', 'message frequency': 'fmHz', 'message amplitude': 'AmV',
  'modulation index': 'mu', 'frequency deviation': 'deltaFHz', 'phase sensitivity': 'kpRadPerV',
  'vestige ratio': 'vestigeRatio', 'phase error': 'localPhaseErrorDeg', 'noise level': 'noiseLevel',
};
const aliases: Record<string, string[]> = {
  'dc voltage': ['voltage'], 'carrier amplitude': ['ac', 'carrier amp'], 'message amplitude': ['am'],
  'sampling frequency': ['sample rate', 'sampling rate', 'fs'],
  'harmonics': ['harmonic count', 'number of harmonics'], 'dc offset': ['offset'],
  'phase offset': ['phase'], 'success probability': ['probability'],
  'angular speed': ['angular frequency'], 'frequency deviation': ['fm frequency deviation'],
  'bits per sample': ['bits'], 'bit energy ratio': ['eb/n0'], 'snr': ['signal to noise ratio'],
};

function names(c: Control) {
  const label = labels[c.name];
  const shared = label ? vocabulary[label].split('|') : [];
  const short = c.name.endsWith('amplitude') ? ['amp', 'amplitude'] :
    c.name.endsWith('frequency') ? ['frequency', 'freq'] : [];
  return [c.name, ...shared, ...short, ...(aliases[c.name] ?? [])];
}

type Last = { controls: Control[]; field: string | null };

function resolve(clause: string, before: Control[], previous: string | null) {
  const text = clause.replace(/^(?:please|can you|could you|would you|i want to|pls|now|just|kindly|help me) /, '')
    .replace(/ (?:please|for me|now|pls|thanks)$/, '');
  const verb = /^(set|adjust|make|change|put|double|halve|increase|raise|boost|turn up|add more|more|add|lower|decrease|reduce|less|turn down) /.exec(text)?.[1] ?? '';
  const body = text.slice(verb.length).trim().replace(/^the /, '');
  const matches = (name: string) => body === name || body.startsWith(name + ' ') || body.startsWith(name + '=');
  const context = vocabulary.context.split('|').find(matches);
  const options = before.flatMap(c => {
    const name = context ? (previous === c.name ? context : undefined) :
      names(c).filter(matches).sort((a, b) => b.length - a.length)[0];
    return name ? [{ c, name }] : [];
  }).sort((a, b) => b.name.length - a.name.length);
  const first = options[0];
  if (!first) {
    if (context) throw new Error('Which parameter should I change?');
    throw new Error('Name an editable control in the current tab. Try one of the suggestions below.');
  }
  const { c, name } = first;
  const ties = options.filter(o => o.name === name);
  if (ties.length > 1) throw new Error(`Which ${name}? Choose ${ties.map(o => o.c.name).join(' or ')}.`);
  const arg = body.slice(name.length).trim();
  const value = adjust(c, verb, arg);
  // Qualify an unambiguous short name for the model. The original words
  // determine the only slider the prediction is permitted to address.
  const amplitude = c.name.endsWith('amplitude');
  const label = context ? 'context' : amplitude ? 'AmV' : labels[c.name];
  const target = context ? 'it' : amplitude ? 'amplitude' :
    label && vocabulary[label].split('|').includes(name) ? name : c.name;
  const input = modelInput([verb, target, arg.replace(/volts?$/, 'v')].filter(Boolean).join(' '));
  return { c, input, label, value };
}

export class LabSession implements CommandTarget {
  private current: Last | null = null;
  private history: Last[] = [];

  constructor(private root: HTMLElement, private slug: string) {}

  private read() {
    return controls(this.root, this.slug);
  }

  watchSuggestions(refresh: () => void) {
    // Tabs, disabled controls and component editors can change while the panel is open.
    const observer = new MutationObserver(changes => {
      if (changes.some(change => change.type === 'attributes' ||
          [...change.addedNodes, ...change.removedNodes].some(node => node instanceof Element &&
            (node.matches('input') || node.querySelector('input'))))) refresh();
    });
    observer.observe(this.root, { subtree: true, childList: true, attributeFilter: ['disabled', 'hidden', 'data-ai', 'data-component-id'] });
    return () => observer.disconnect();
  }

  suggestions() {
    const active = this.read();
    if (!active.length && this.slug === 'circuit-sandbox') return [
      ...drawingExamples, 'Replace the voltmeter with an oscilloscope',
      'Add a 100 µF capacitor across R1', 'Put a 330 ohm resistor in series with R1',
    ];
    return active.filter(c => active.filter(x => x.name === c.name).length === 1)
      .sort((a, b) => Number(b.name.endsWith('amplitude')) - Number(a.name.endsWith('amplitude')))
      .slice(0, 3).map(c => {
        const verb = c.value + c.step > c.max ? 'Decrease' : 'Increase';
        return `${verb} ${c.name}`;
      });
  }

  undo() {
    if (this.slug === 'circuit-sandbox' && undoDrawing()) return 'Undid the last drawing.';
    const last = this.history.at(-1);
    if (!last || !this.current || !sameControls(this.read(), this.current.controls)) {
      throw new Error('No change to undo in this tab since the last edit.');
    }
    commit(this.slug, this.current.controls, last.controls);
    this.current = this.history.pop()!;
    return 'Undid the last AI command.';
  }

  prepare(command: string) {
    const edit = this.slug === 'circuit-sandbox' && parseEdit(command);
    if (edit) {
      const commitEdit = prepareEdit(edit);
      // These explicit operations have no classifier labels. The editor resolves and validates both pins.
      if ('target' in edit) return { inputs: [], circuitTopic: 'edit', apply: commitEdit };
      return {
        inputs: [command], circuitTopic: 'edit',
        apply(predictions: Prediction[]) {
          const p = predictions[0];
          if (predictions.length !== 1 || p?.label !== edit.kind || !Number.isFinite(p.confidence)
              || p.confidence < .6 || p.confidence > 1) return clarify();
          return commitEdit();
        },
      };
    }
    const clauses = splitCommand(command);
    if (clauses.length === 1 && vocabulary.undo.split('|').includes(clauses[0]!)) {
      return { inputs: [], apply: () => this.undo() };
    }
    const before = this.read();
    if (this.slug === 'circuit-sandbox' && (!before.length || /^(?:please )?(?:replace|remove|swap|connect|attach|delete)\b/i.test(command.trim())))
      throw new Error('I couldn’t match that circuit edit. Try “Replace VM1 with a scope”, “Add a voltmeter across R1” or “Remove C1”.');
    if (!before.length) throw new Error('Select a tab or a component with editable sliders first.');
    if (!this.current || !sameControls(this.current.controls, before)) {
      this.history = [];
      this.current = { controls: before, field: null };
    }
    const actions = clauses.map(clause => resolve(clause, before, this.current!.field));
    if (new Set(actions.map(a => a.c)).size !== actions.length) return clarify();
    const learned = actions.filter(a => a.label);
    return {
      inputs: learned.map(a => a.input),
      apply: (predictions: Prediction[]) => {
        if (predictions.length !== learned.length || learned.some(({label}, i) => {
          const p = predictions[i];
          return !p || p.label !== label || !Number.isFinite(p.confidence) || p.confidence < .5 || p.confidence > 1;
        })) return clarify();
        if (!sameControls(before, this.read())) throw new Error('Controls changed. Please try again.');
        const next = before.map(c => ({ ...c, value: actions.find(a => a.c === c)?.value ?? c.value }));
        commit(this.slug, before, next);
        if (!sameControls(before, next)) this.history = [...this.history.slice(-9), this.current!];
        this.current = { controls: next, field: actions.length === 1 ? actions[0]!.c.name : null };
        return 'Set ' + actions.map(({c}) => `${c.name} to ${c.input.value} ${c.unit}`.trim()).join(', ') + '.';
      },
    };
  }
}
