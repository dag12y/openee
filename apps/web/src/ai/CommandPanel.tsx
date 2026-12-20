import { useEffect, useRef, useState } from 'react';
import { ArrowUp, Sparkles, Undo2, X } from 'lucide-react';
import type { CommandTarget, Prediction } from './commands';
import { circuitGoal, type Finding, type Goal } from './circuit-goals';
import { analysisSnapshot, insertDrawing } from './circuit-bridge';
import { parseDrawing, drawingExamples } from './draw';
import { modelRoot } from './release';
import { sandboxQwenRoot } from './sandbox-qwen-release';

const initialStatus = 'Local AI · 5 MB circuit or 38 MB simulation + shared runtime';
const button = 'cursor-pointer rounded-md border border-[var(--border)] bg-[var(--raised)] px-2 py-1.5 text-left hover:border-[var(--action)] disabled:opacity-50';

export function CommandPanel({ target, onChange, coverage, lab, sandbox, inline }: {
  target: CommandTarget;
  onChange?: () => void;
  coverage?: boolean;
  lab?: string;
  sandbox?: boolean;
  inline?: boolean;
}) {
  const [examples, setExamples] = useState<string[]>([]);
  const analysis = useRef<Worker | null>(null);
  const [proposal, setProposal] = useState<{change: string; apply: () => string} | null>(null);
  const worker = useRef<Worker | null>(null);
  const drawingWorker = useRef<Worker | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState('');
  const [available, setAvailable] = useState(false);
  const [qwen, setQwen] = useState(false);
  useEffect(() => {
    if (!sandbox || !open || available) return;
    const abort = new AbortController();
    // Check the pinned public manifest. The larger model remains opt-in.
    fetch(sandboxQwenRoot + 'sandbox.json', { signal: abort.signal, credentials: 'omit' })
      .then(response => response.ok ? response.json() : null)
      .then(info => { if (!abort.signal.aborted && info?.base === 'Qwen/Qwen2.5-0.5B-Instruct') setAvailable(true); })
      .catch(() => {});
    return () => abort.abort();
  }, [sandbox, open, available]);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState(initialStatus);
  const [log, setLog] = useState<{ command: string; reply: string; error: boolean }[]>([]);
  useEffect(() => () => { analysis.current?.terminate(); worker.current?.terminate(); drawingWorker.current?.terminate(); }, []);

  useEffect(() => {
    if (!open) return;
    return target.watchSuggestions?.(() => {
      const next = target.suggestions();
      setExamples(prev => prev.join() === next.join() ? prev : next);
    });
  }, [open, target]);

  function close() {
    setOpen(false);
    trigger.current?.focus();
  }

  function cancel() {
    analysis.current?.terminate();
    analysis.current = null;
    worker.current?.terminate();
    worker.current = null;
    drawingWorker.current?.terminate();
    drawingWorker.current = null;
    setBusy(false);
    setStatus(initialStatus);
  }

  function record(command: string, result: unknown, error = false) {
    const reply = result instanceof Error ? result.message : String(result);
    setLog(entries => [{ command, reply, error }, ...entries.slice(0, 19)]);
    setBusy(false);
    if (error && reply.startsWith('Which circuit?')) setExamples(drawingExamples);
    if (!error) {
      setValue('');
      onChange?.();
      setExamples(target.suggestions());
    }
    input.current?.focus();
  }

  function analyze(command: string, goal: Goal) {
    const snapshot = analysisSnapshot();
    const client = new Worker(new URL('./circuit-analysis.worker.ts', import.meta.url), {type:'module'});
    analysis.current = client;
    setBusy(true);
    setStatus('Checking circuit connections…');
    const finish = (finding?: Finding, error?: string) => {
      if (analysis.current !== client) return;
      client.terminate();
      analysis.current = null;
      setStatus('Circuit analysis · ngspice');
      try {
        snapshot.check();
        if (!finding) throw new Error(error || 'Analysis failed. Check the circuit and retry.');
        const { edit, report, change } = finding;
        if (!edit || !change) return record(command, report);
        const apply = () => snapshot.apply(edit);
        if (goal.mode === 'improve') return record(command, report + ' ' + apply());
        setProposal({change, apply});
        record(command, report + ' Suggested change: ' + change + '.');
      } catch (e) { record(command, e, true); }
    };
    client.onerror = client.onmessageerror = () => finish();
    client.onmessage = ({data}) => {
      if (analysis.current !== client) return;
      if (data.status) return setStatus(data.status);
      finish(data.finding, data.error);
    };
    client.postMessage({doc:snapshot.doc, goal});
  }

  function run(command: string, undo = false) {
    if (busy || !command.trim()) return;
    let starting = false;
    try {
      setProposal(null);
      if (sandbox && !undo) {
        if (/^(?:apply(?: it| the change)?|do it|yes)[.!]?$/i.test(command.trim())) {
          if (!proposal) throw new Error('Ask for a suggestion first.');
          return record(command, proposal.apply());
        }
        const goal = circuitGoal(command);
        if (goal) return analyze(command, goal);
      }
      if (undo) return record(command, target.undo());
      const context = target.circuitContext?.();
      const drawing = parseDrawing(command, context);
      const request = drawing ? {
        inputs: [drawing.input],
        circuitTopic: drawing.topic,
        apply(predictions: Prediction[]) {
          if (context !== target.circuitContext?.()) throw new Error('The transmitter changed. Please try again.');
          if (predictions.length !== 1 || !predictions[0]) throw new Error('Invalid circuit prediction.');
          return insertDrawing(drawing.validate(predictions[0]));
        },
      } : target.prepare(command);
      if (!request.inputs.length) {
        if (request.circuitTopic === 'edit') setStatus('Circuit editor · local');
        return record(command, request.apply([]));
      }
      const circuit = request.circuitTopic !== undefined;
      if (!window.Worker || (!circuit && !window.WebAssembly)) throw new Error('Browser inference is unavailable. Use manual controls.');
      starting = true;
      setBusy(true);
      setStatus('Starting local inference…');
      const active = circuit ? drawingWorker : worker;
      const client = active.current ??= circuit && sandbox && qwen
        ? new Worker(new URL('./sandbox-qwen.worker.ts', import.meta.url), { type: 'module' })
        : circuit
        ? new Worker(new URL('./drawing-model.worker.ts', import.meta.url), { type: 'module' })
        : new Worker(new URL('./classifier.worker.ts', import.meta.url), { type: 'module' });
      const fail = (message: string) => {
        if (client !== active.current) return;
        cancel();
        record(command, message, true);
      };
      client.onmessageerror = () => fail('Invalid worker response. Please retry.');
      client.onerror = () => fail('Could not start local inference. Check your connection and retry.');
      client.onmessage = ({ data }) => {
        if (client !== active.current) return;
        if (data.status) return setStatus(data.status);
        if (data.error || !Array.isArray(data.predictions)) {
          return fail(data.error === 'Failed to fetch' ? 'Download failed. Check your connection and retry.' :
            data.error || 'Invalid model response.');
        }
        setStatus(circuit ? data.backend : `Ready · ${data.backend} · ${Math.round(data.elapsed)} ms`);
        try {
          record(command, request.apply(data.predictions));
        } catch (error) {
          record(command, error, true);
        }
      };
      client.postMessage(circuit ? { topic: request.circuitTopic, command: request.inputs[0] }
          : { root: modelRoot, inputs: request.inputs });
    } catch (error) {
      if (starting) cancel();
      record(command, error, true);
    }
  }

  return (
    <div className={
      lab
        ? "fixed bottom-3 left-3 z-[100] flex flex-col-reverse items-start gap-2 text-xs text-[var(--ink)]"
        : inline
          ? "relative z-40 text-xs text-[var(--ink)] pointer-events-auto"
          : `absolute left-3 z-40 text-xs text-[var(--ink)] ${coverage ? "top-[126px]" : "top-[74px]"}`
    }>
      <button type="button" ref={trigger} aria-expanded={open} aria-controls="openee-commands" onClick={() => { setExamples(target.suggestions()); setOpen(!open); }}
        className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--panel)] px-3 py-1.5 font-semibold shadow-sm cursor-pointer hover:bg-[var(--raised)]">
        <Sparkles size={14} className="text-[var(--action)]" /> OpenEE AI
      </button>
      {open && (
        <section id="openee-commands" aria-label="Simulation commands" onKeyDown={e => {
          if (e.key === 'Escape') { e.stopPropagation(); close(); }
        }} className={`mt-1.5 flex ${inline ? 'max-h-[calc(100dvh-300px)]' : 'max-h-[calc(100dvh-230px)]'} w-[min(370px,calc(100vw-24px))] flex-col gap-3 overflow-y-auto rounded-lg border border-[var(--border)] bg-[var(--panel)] p-3 shadow-lg select-text`}>
          {lab && <strong className="text-sm">{lab}</strong>}
          {sandbox && available && <label className="flex items-center gap-2">
            <input type="checkbox" checked={qwen} disabled={busy}
              onChange={event => {
                drawingWorker.current?.terminate();
                drawingWorker.current = null;
                setQwen(event.target.checked);
                setStatus(event.target.checked ? 'Qwen · loads on next circuit request' : initialStatus);
              }} />
            Experimental Qwen · 294 MB on first use
          </label>}
          <div className="flex items-center gap-2">
            <span role="status" className="grow text-[var(--muted)]">{status}</span>
            <button type="button" disabled={busy || (!log.length && lab !== 'Circuit Simulation')} className={button} onClick={() => run('Undo', true)}>
              <Undo2 size={13} className="inline" /> Undo
            </button>
            <button type="button" className={button} aria-label="Close commands" onClick={close}><X size={14} /></button>
          </div>
          <form className="flex gap-2" onSubmit={e => { e.preventDefault(); run(value); }}>
            <input autoFocus ref={input} aria-label="Simulation command" readOnly={busy} maxLength={300} autoComplete="off"
              className="min-w-0 grow rounded-md border border-[var(--border)] bg-[var(--page)] px-2.5 py-2 text-sm"
              value={value} onChange={e => setValue(e.target.value)} placeholder={lab ? examples[0] ?? "Change a simulation parameter" : "Set carrier to 12 kHz"} />
            {busy ? <button className={button} type="button" onClick={cancel}>Cancel</button> :
              <button type="submit" aria-label="Apply command" disabled={!value.trim()}
                className="rounded-md bg-[var(--action)] px-3 text-[var(--on-action)] disabled:opacity-50 cursor-pointer"><ArrowUp size={16} /></button>}
          </form>
          <div aria-live="polite" aria-relevant="additions text" className="space-y-2 min-h-0 overflow-y-auto shrink empty:hidden">
            {log.map(({ command, reply, error }, index) => (
              <div key={log.length-index} className="border-l-2 border-[var(--border)] pl-2 break-words">
                <button type="button" className="max-w-full whitespace-normal break-words text-left text-[var(--muted)] cursor-pointer hover:underline" disabled={busy}
                  onClick={() => { setValue(command); input.current?.focus(); }}>{command}</button>
                <p className="mt-0.5 leading-relaxed">{error && <strong>Unchanged. </strong>}{reply}</p>
              </div>
            ))}
          </div>
          {sandbox && <div className="flex flex-wrap gap-1.5">
            {proposal && <button type="button" className={button} disabled={busy} onClick={() => run('Apply it')}>Apply · {proposal.change}</button>}
            {['Analyze circuit', 'Suggest improvements'].map(text =>
              <button key={text} type="button" className={button} disabled={busy} onClick={() => run(text)}>{text}</button>)}
          </div>}
          <div className="flex flex-wrap gap-1.5">
            {!examples.length && <span>Open a parameter tab or select a circuit component with editable sliders.</span>}
            {examples.map(example => <button key={example} type="button" className={button} disabled={busy}
              onClick={() => { setValue(example); input.current?.focus(); }}>{example}</button>)}
          </div>
        </section>
      )}
    </div>
  );
}
