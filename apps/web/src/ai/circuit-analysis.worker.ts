import { Simulation } from 'eecircuit-engine';
import { compileCircuitToSpice, extractSolvedData, sampleSeriesAt } from '../circuit/netlist';
import type { CircuitComponent, CircuitDocument } from '../circuit/types';
import { editCircuit } from './circuit-graph';
import type { Edit } from './circuit-plan';
import type { Finding, Goal } from './circuit-goals';

const fmt = (n: number) => Number(n.toPrecision(4));
const status = (status: string) => self.postMessage({ status });

function compile(doc: CircuitDocument) {
  const compiled = compileCircuitToSpice(doc.components, doc.wires);
  if (!compiled.canSimulate) throw new Error(compiled.diagnostics.find(d => d.severity === 'error')?.message ?? 'Check the wiring and ground.');
  return compiled;
}

async function analyze(doc: CircuitDocument, goal: Goal): Promise<Finding> {
  const all = doc.components;
  if (!all.length) throw new Error('Draw a circuit first, then ask me to analyze it.');
  const circuit = compile(doc);
  const net = (c: CircuitComponent, pin: string) => circuit.pinNetMap[c.id + ':' + pin]!;
  const between = (c: CircuitComponent, a: string, b: string) =>
    (net(c,'a') === a && net(c,'b') === b) || (net(c,'a') === b && net(c,'b') === a);
  const parts = (type: CircuitComponent['type']) => all.filter(c => c.type === type);
  const warning = circuit.diagnostics.find(d => d.severity === 'warning');
  if (warning) return { report: warning.message };
  const engine = new Simulation();
  let started = false;
  async function solve(candidate: CircuitDocument) {
    if (!started) {
      status('Starting ngspice…');
      await engine.start();
      started = true;
    }
    const compiled = compile(candidate);
    engine.setNetList(compiled.netlist);
    const result = await engine.runSim();
    const solved = extractSolvedData(compiled, result, engine.getError());
    const { times, singular, ngspiceErrors } = solved;
    if (singular || ngspiceErrors.length || !(times.at(-1)! >= compiled.tStop * .999))
      throw new Error('ngspice could not verify a complete waveform. Check the connections.');
    return solved;
  }
  const sources = [...parts('ac_source'), ...parts('dc_source')];
  const resistors = parts('resistor'), caps = parts('capacitor'), diodes = parts('diode');
  const source = sources[0];
  const ambiguous = 'I can optimize one half-wave or bridge rectifier, or a two-resistor DC divider. Isolate one of those circuits first.';
  async function otherCircuit(): Promise<Finding> {
    const scope = circuit.oscilloscope;
    const meter = parts('voltmeter').find(m => ['pos','neg'].every(pin => circuit.pinWireCounts[m.id+':'+pin]));
    const pos = scope?.ch1Net ?? (meter && net(meter,'pos'));
    const neg = scope?.ch1Net ? scope.gndNet : meter && net(meter,'neg');
    if (!pos || !neg) return { report: 'Connect a voltmeter or scope channel 1 to measure the output. ' + ambiguous };
    const {times, netVoltages} = await solve(doc);
    const a = netVoltages[pos], b = netVoltages[neg];
    if (!a || !b || a.length !== times.length || b.length !== times.length)
      throw new Error('No voltage data at that probe.');
    const start = Math.floor(times.length / 2);
    let min = Infinity, max = -Infinity;
    for (let i = start; i < times.length; i++) {
      const v = a[i]! - b[i]!;
      if (!Number.isFinite(v)) throw new Error('Invalid voltage data.');
      min = Math.min(min, v);
      max = Math.max(max, v);
    }
    const name = scope?.ch1Net ? 'Scope CH1' : meter?.params.label;
    return {report: name + ' measured ' + fmt(min) + ' to ' + fmt(max) + ' V over the last half of the samples. ' + ambiguous};
  }
  if (!source || sources.length !== 1 || all.some(c => !['ac_source','dc_source','ground','junction','resistor','capacitor','diode','voltmeter','oscilloscope','freq_meter'].includes(c.type)))
    return otherCircuit();
  const input = net(source,'pos'), ret = net(source,'neg');
  const divider = source.type === 'dc_source';
  let out: string;
  let upper: CircuitComponent | undefined;
  let kind: string;
  if (divider) {
    if (diodes.length || caps.length || resistors.length !== 2 || ret !== '0') return otherCircuit();
    upper = resistors.find(r => [net(r,'a'), net(r,'b')].includes(input));
    if (!upper) return otherCircuit();
    out = net(upper,'a') === input ? net(upper,'b') : net(upper,'a');
    if (out === '0' || out === input || !resistors.some(r => between(r,out,'0'))) return otherCircuit();
    kind = 'DC voltage divider';
  } else {
    if (resistors.length !== 1 || caps.length > 1) return otherCircuit();
    const load = resistors[0]!;
    out = net(load,'a') === '0' ? net(load,'b') : net(load,'a');
    const diode = (a:string, k:string) => diodes.some(d => net(d,'a') === a && net(d,'k') === k);
    if (!between(load,out,'0') || caps.some(c => !between(c,out,'0')) || [input,ret,'0'].includes(out))
      return otherCircuit();
    if (diodes.length === 1 && ret === '0' && diode(input,out)) kind = 'Half-wave rectifier';
    else if (diodes.length === 4 && input !== ret && input !== '0' && ret !== '0' &&
      [input,ret].every(n => diode(n,out) && diode('0',n))) kind = 'Full-wave bridge rectifier';
    else return otherCircuit();
    if (goal.volts !== undefined) throw new Error('A smoothing capacitor cannot regulate a target voltage. Try “Reduce ripple”.');
  }
  const probe = resistors.find(c => between(c,out,'0'))!;
  const pin = net(probe,'a') === out ? 'a' : 'b';
  async function measure(candidate: CircuitDocument) {
    const {compiled, times, netVoltages} = await solve(candidate);
    const values = netVoltages[compiled.pinNetMap[probe.id + ':' + pin]!];
    if (!values || values.length !== times.length || !values.every(Number.isFinite))
      throw new Error('No reliable load voltage was available.');
    if (divider) return { mean: values.at(-1)!, ripple: 0 };
    // Sample evenly to avoid bias from adaptive steps around diode conduction.
    const end = times.at(-1)!;
    const period = 1 / compiled.minAcFreq;
    if (end < 3.99 * period || compiled.tStep > period / 39)
      throw new Error('The simulation window is too short for a reliable ripple comparison.');
    const cycle = (offset: number) => Array.from({length: 256}, (_, i) =>
      sampleSeriesAt(times, values, end - (offset + i / 256) * period));
    const last = cycle(0), previous = cycle(1);
    const ripple = Math.max(...last) - Math.min(...last);
    const mean = last.reduce((a,b) => a+b,0) / last.length;
    if (last.some((v,i) => Math.abs(v - previous[i]!) > Math.max(.002, ripple * .05)))
      throw new Error('The last two cycles have not settled enough to compare ripple.');
    return { mean, ripple };
  }
  status('Measuring the current output…');
  const base = await measure(doc);
  const report = kind + ' · ' + fmt(base.mean) + ' V DC' + (divider ? '.' : ' · ' + fmt(base.ripple) + ' V peak-to-peak ripple. ' +
    (caps.length ? 'The capacitor discharges through the load between peaks.' : 'The load has no smoothing capacitor.'));
  if (goal.mode === 'inspect') return { report };
  if (divider && goal.ripple) return { report: report + ' This DC divider has no AC ripple source.' };
  if (divider && goal.volts === undefined) return { report: report + ' What voltage should I aim for? Try “Set the output to 5 V”.' };
  const candidates: { edit: Edit; change: string }[] = [];
  if (upper) {
    const target = goal.volts!, supply = source.params.voltage!;
    if (!(target > 0 && target < supply)) throw new Error('Choose a positive output below the supply voltage.');
    // Include the measured load of parallel probes when solving the divider ratio.
    const value = upper.params.resistance! * (supply / target - 1) / (supply / base.mean - 1);
    if (!(value >= .1 && value <= 1e7)) throw new Error('Target requires a resistor outside the supported range.');
    candidates.push({ edit: {kind:'replace',label:upper.params.label!,value}, change: 'Set ' + upper.params.label + ' to ' + fmt(value) + ' Ω' });
  } else {
    const cap = caps[0];
    for (const uf of [100,220,470,1000,2200].filter(v => v > (cap?.params.capacitance ?? 0)*1e6 + .001).slice(0,3)) {
      const value = uf / 1e6;
      candidates.push(cap ? { edit:{kind:'replace', label:cap.params.label!, value}, change:'Increase '+cap.params.label+' to '+uf+' µF' }
        : { edit:{kind:'smooth',label:probe.params.label!,capacitance:value}, change:'Add '+uf+' µF across '+probe.params.label });
    }
  }
  let best: Finding | undefined;
  let score = divider ? Math.abs(base.mean - goal.volts!) : base.ripple;
  for (const [i, candidate] of candidates.entries()) {
    status('ngspice · comparing option ' + (i+1) + ' of ' + candidates.length);
    const next = await measure(editCircuit(doc, candidate.edit, []));
    const error = divider ? Math.abs(next.mean - goal.volts!) : next.ripple;
    if (divider ? error >= score - .0001 : error >= score * .98 || next.mean < base.mean * .98 || next.mean <= .01) continue;
    score = error;
    best = { ...candidate, report: report + ' Predicted output ' + fmt(next.mean) + ' V DC' +
      (divider ? '.' : ' with ' + fmt(next.ripple) + ' V peak-to-peak ripple. Larger capacitors can increase startup current.') };
    if (!divider && error <= base.ripple * .5) break;
  }
  const note = goal.linear ? 'A rectifier is nonlinear. If you mean smoother DC, I can reduce ripple. ' : '';
  return best ? { ...best, report: note + best.report } : { report: note + report + ' No verified improvement within the available values.' };
}

self.onmessage = async ({data}: MessageEvent<{doc: CircuitDocument; goal: Goal}>) => {
  try { self.postMessage({ finding: await analyze(data.doc, data.goal) }); }
  catch (e) { self.postMessage({ error: e instanceof Error ? e.message : 'Analysis failed.' }); }
};
