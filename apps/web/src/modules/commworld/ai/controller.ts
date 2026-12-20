import vocabulary from '../../../../../../tools/openee-ai/vocabulary.json';
import { environmentCommand, radioPhrase } from './environment';
import { reception } from '../broadcast';
import { tutor } from '../lessons';
import { COMM_EXPERIMENTS, experimentSnapshot } from '../experiments';
import {
  commWorldStore, createInitialSnapshot, RECEIVERS,
  type CommWorldSnapshot, type CommModScheme, type CommLayers,
} from '../state';
import { clarify, limits, setNumber, type Field } from './numbers';

import { modelInput, splitCommand, type Prediction, type CommandTarget } from '../../../ai/commands';
export { modelInput, splitCommand, type Prediction } from '../../../ai/commands';

type Context = { field: Field | null; snapshot: CommWorldSnapshot };

// Ground the proposed target in the original clause. Unconsumed words, qualifiers,
// negations and extra quantities must never be silently lost by classification.
function ground(clause: string, prediction: Prediction) {
  const { label, confidence } = prediction;
  if (typeof label !== 'string' || !Object.hasOwn(vocabulary, label) ||
      !Number.isFinite(confidence) || confidence < 0.5 || confidence > 1) return clarify();
  const core = clause
    .replace(/^(?:please|can you|let's|hey|pls|could you|i want to|ok|help me|now|just|would you mind helping me|for the demo|i need you to|kindly|for my lab|could we|i'd like you to|for this test|would you) /, '')
    .replace(/ (?:please|now|for me|in commworld|pls|for this lab|right now|thanks|in the simulation|for practice|today|this time|for class)$/, '');
  const names = vocabulary[label as keyof typeof vocabulary].split('|').sort((a, b) => b.length - a.length);
  for (const name of names) {
    const match = new RegExp('(?:^| )' + name + '(?= |$|=)').exec(core);
    if (!match) continue;
    const verb = core.slice(0, match.index).replace(/(?:^| )the$/, '').trim();
    const arg = core.slice(match.index + match[0].length).trim();
    // Discard partial preset matches before accepting overlapping aliases.
    if (label.startsWith('experiment.') && (!/^(run|show me|show|load|demonstrate|start)$/.test(verb)
      || !/^(experiment|lab|preset|)$/.test(arg))) continue;
    return { label, name, verb, arg };
  }
  return clarify();
}

export function plan(before: CommWorldSnapshot, clauses: string[], predictions: Prediction[], last: Field | null) {
  if (!clauses.length || clauses.length > 6 || !Array.isArray(predictions) || clauses.length !== predictions.length) return clarify();
  let next = { ...before, params: { ...before.params }, layers: { ...before.layers } };
  let field: Field | null = null;
  const changes: string[] = [];
  const numericTargets = new Set<Field>();
  const used = new Set<string>();
  function reserve(key: string) {
    if (used.has(key)) return clarify();
    used.add(key);
  }
  let requested: CommModScheme | undefined;
  function mode(scheme: CommModScheme) {
    if (requested && requested !== scheme) return clarify();
    if (next.params.scheme !== scheme) changes.push(`switched to ${scheme}`);
    requested = next.params.scheme = scheme;
  }

  for (const [i, clause] of clauses.entries()) {
    const prediction = predictions[i];
    if (!prediction) return clarify();
    const { label, verb, arg, name } = ground(clause, prediction);
    const [kind, id] = label.split('.');
    const target = label === 'context' ? last : label;
    if (!target) throw new Error('Which parameter should I change?');
    if (Object.hasOwn(limits, target)) {
      field = target as Field;
      reserve(field);
      numericTargets.add(field);
      if (field === 'noiseLevel') reserve('awgn');
      if (verb === 'tune' && field !== 'rxTuningFreqHz') return clarify();
      const action = setNumber(next.params, field, verb, arg);
      if (action.scheme) mode(action.scheme);
      changes.push(action.description);
      continue;
    }
    if (kind === 'rx' || label === 'tune') {
      reserve('receiver');
      const tune = /^(tune|match|sync)$/.test(verb);
      const followCarrier = /^to (the )?(transmitter|carrier|station)$/.test(arg);
      if (tune && !followCarrier && (verb !== 'tune' || !arg.startsWith('to '))) return clarify();
      if (!tune && (label === 'tune' || arg || !/^(select|use|switch to|listen to)$/.test(verb))) return clarify();
      const rx = RECEIVERS.find(r => r.id === (id ?? next.activeReceiverId));
      if (!rx) return clarify();
      next.activeReceiverId = rx.id;
      if (id) {
        next.focusTargetId = rx.equipmentId;
        if (id === 'car') next.cameraMode = 'follow-car';
      }
      if (tune) {
        reserve('rxTuningFreqHz');
        field = 'rxTuningFreqHz';
        numericTargets.add(field);
        setNumber(next.params, field, 'set', followCarrier ? String(next.params.fcHz) : arg);
      }
      changes.push(tune ? `tuned ${rx.shortName} radio to ${next.params.rxTuningFreqHz} Hz` : `selected ${rx.shortName} radio`);
      continue;
    }
    if (arg && kind !== 'experiment') return clarify();
    if (kind === 'layer' || label === 'awgn') {
      reserve(label);
      if (!/^(enable|disable|turn on|turn off|show|hide|show me)$/.test(verb)) return clarify();
      const on = !/^(disable|turn off|hide)$/.test(verb);
      if (label === 'awgn') next.params.awgnEnabled = on;
      else next.layers[id as keyof CommLayers] = on;
      changes.push(`${on ? 'enabled' : 'disabled'} ${name}`);
    } else if (kind === 'scheme' || kind === 'side' || kind === 'source') {
      if (!/^(switch to|use|select|set|try|go to|)$/.test(verb)) return clarify();
      reserve(kind);
      if (kind === 'scheme') mode(id as CommModScheme);
      if (kind === 'side' && (id === 'USB' || id === 'LSB')) {
        mode('SSB');
        next.params.ssbSideband = id;
        changes.push(`selected ${id}`);
      }
      if (kind === 'source' && (id === 'multi-tone' || id === 'tone' || id === 'vocal' || id === 'chirp')) {
        next.params.audioSource = id;
        changes.push(`selected ${id} audio`);
      }
    } else if (kind === 'experiment') {
      const exp = COMM_EXPERIMENTS.find(e => e.id === id);
      if (!exp || clauses.length !== 1) return clarify();
      next = experimentSnapshot(before, exp);
      changes.push(`loaded ${exp.title.slice(4)}`);
    } else if (label === 'reset' || label === 'undo') {
      if (verb || clauses.length !== 1) return clarify();
      if (label === 'undo') return { undo: true } as const;
      next = { ...createInitialSnapshot(), graphicsQuality: before.graphicsQuality };
      changes.push('reset CommWorld');
    } else {
      reserve('camera');
      if (!/^(show|show me|open|go to|use|switch to|)$/.test(verb)) return clarify();
      next.journeyActive = false;
      next.xrayMode = label === 'xray';
      next.selectedEquipmentId = null;
      if (label === 'station') {
        next.layers.stationCutaway = true;
        next.cameraMode = 'focus';
        next.selectedEquipmentId = next.focusTargetId = 'modulator';
      } else if (kind === 'camera' && (id === 'aerial' || id === 'orbit' || id === 'walk' || id === 'tour' || id === 'follow-car')) {
        next.cameraMode = id;
      } else if (label !== 'xray' && label !== 'exit') return clarify();
      changes.push(label === 'exit' ? 'closed receiver view' : label === 'xray' ? 'opened receiver X-ray' :
        label === 'station' ? 'opened station interior' : `selected ${next.cameraMode} camera`);
    }
  }
  const summary = changes.join(', ') || `already using ${next.params.scheme}`;
  return { undo: false, next, field: numericTargets.size === 1 ? field : null, message: summary[0]!.toUpperCase() + summary.slice(1) + '.' } as const;
}

export class CommandSession implements CommandTarget {
  constructor(private carPosition = () => ({x: 0, z: 22})) {}

  circuitContext() {
    return commWorldStore.getState().params;
  }

  suggestions() {
    return ['Why is the radio noisy?', 'Tune in to City Radio', 'Set car speed to 2x', 'Which station is interfering?', 'Draw my current transmitter', 'Show me overmodulation', 'Follow the car', 'Set FM deviation to 3 kHz and increase channel noise'];
  }

  prepare(text: string) {
    const before = commWorldStore.getState();
    const question = text.toLowerCase().trim();
    if (/^show me (?:why|how) (?:am )?overmodulation (?:happens|works)[.?!]?$/.test(question)) {
      return {inputs: [], apply: () => {
        const experiment = COMM_EXPERIMENTS.find(e => e.id === 'am-overmodulation')!;
        const next = experimentSnapshot(before, experiment);
        this.commit(before, next, null);
        return 'Loaded AM Overmodulation. ' + tutor('Explain overmodulation', reception(next, this.carPosition()), 'Home');
      }};
    }
    if (/^(why|what|how|which|explain)\b/.test(question)) {
      const rx = RECEIVERS.find(r => question.split(/\W+/).includes(r.shortName.toLowerCase()))
        ?? RECEIVERS.find(r => r.id === before.activeReceiverId)!;
      const reply = tutor(text, reception({...before, activeReceiverId: rx.id}, this.carPosition()), rx.shortName);
      if (reply) return {inputs: [], apply: () => reply};
    }
    const clauses = splitCommand(text);
    const action = clauses.length === 1 && environmentCommand(before, clauses[0]!);
    if (action) return {inputs: [], apply: () => {
      this.commit(before, action.next, null);
      return action.message;
    }};
    const normalized = clauses.map(radioPhrase);
    return { inputs: normalized.map(modelInput), apply: (predictions: Prediction[]) => this.apply(before, normalized, predictions) };
  }

  private current: Context | null = null;
  private history: Context[] = [];

  undo() {
    const previous = this.history.at(-1);
    if (!previous || this.current?.snapshot !== commWorldStore.getState()) {
      throw new Error('No AI change to undo since the last manual or external update.');
    }
    this.history.pop();
    this.current = previous;
    commWorldStore.applySnapshot(previous.snapshot);
    return 'Undid the last AI command.';
  }

  private commit(before: CommWorldSnapshot, next: CommWorldSnapshot, field: Field | null) {
    if (before !== commWorldStore.getState()) throw new Error('Controls changed. Please try again.');
    if (this.current?.snapshot !== before) {
      this.history = [];
      this.current = { field: null, snapshot: before };
    }
    this.history = [...this.history.slice(-9), this.current];
    this.current = {field, snapshot: next};
    commWorldStore.applySnapshot(next);
  }

  apply(before: CommWorldSnapshot, clauses: string[], predictions: Prediction[]) {
    if (before !== commWorldStore.getState()) throw new Error('Controls changed. Please try again.');
    const result = plan(before, clauses, predictions, this.current?.snapshot === before ? this.current.field : null);
    if (result.undo) return this.undo();
    this.commit(before, result.next, result.field);
    return result.message;
  }
}
