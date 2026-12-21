import React from 'react';
import { ChevronLeft, ChevronRight, Headphones, RotateCcw, SlidersHorizontal, Square } from 'lucide-react';
import { applyChoice, COURSE_STEPS, courseSnapshot } from './course';
import { commWorldStore, type CommWorldSnapshot } from './state';
import type { Reception } from './broadcast';
import type { ScopeSnapshot } from './signalEngine';
import { SpectrumCanvas, WaveformCanvas } from './WaveformCanvas';

const button = 'rounded-md border border-[var(--border)] bg-[var(--raised)] px-2.5 py-1.5 text-xs font-semibold cursor-pointer hover:border-[var(--action)] disabled:opacity-40 disabled:cursor-default';
const chosen = 'rounded-md border border-[var(--action)] bg-[var(--action)] text-[var(--on-action)] px-2.5 py-1.5 text-xs font-semibold cursor-pointer';

export function openStep(index: number) {
  commWorldStore.applySnapshot(courseSnapshot(commWorldStore.getState(), COURSE_STEPS[index]!.setup));
}

export function CoursePanel({ snap, scope, settings, index, setIndex, answers, setAnswer, playing, listen, onAllControls }: {
  snap: CommWorldSnapshot;
  scope: ScopeSnapshot;
  settings: Reception;
  index: number;
  setIndex: (i: number) => void;
  answers: Record<number, number>;
  setAnswer: (step: number, option: number) => void;
  playing: boolean;
  listen: () => void;
  onAllControls: () => void;
}) {
  const step = COURSE_STEPS[index]!;
  const { control, question } = step;
  const answer = answers[index];
  const solved = COURSE_STEPS.filter((s, i) => answers[i] === s.question.answer).length;

  function go(next: number) {
    setIndex(next);
    openStep(next);
  }

  return (
    <section aria-label="Course mode"
      className="absolute z-20 right-3 bottom-3 top-[52px] max-sm:left-3 max-sm:top-[46dvh] w-[min(380px,calc(100vw-24px))] flex flex-col rounded-lg border border-[var(--border)] bg-[var(--panel)] shadow-lg text-[var(--ink)]">
      <header className="flex items-center gap-2 border-b border-[var(--border)] px-3 py-2">
        <select aria-label="Course step" value={index} onChange={(e) => go(Number(e.target.value))}
          className="min-w-0 grow rounded-md border border-[var(--border)] bg-[var(--page)] px-2 py-1 text-xs font-semibold">
          {COURSE_STEPS.map((s, i) => (
            <option key={s.title} value={i}>
              {(answers[i] === s.question.answer ? '✓ ' : '') + (i + 1) + '. ' + s.title}
            </option>
          ))}
        </select>
        <button type="button" className={button} onClick={onAllControls}>
          <SlidersHorizontal size={13} className="inline mr-1" />All controls
        </button>
      </header>

      <div className="min-h-0 grow overflow-y-auto px-3 py-3 space-y-3 text-xs">
        <div>
          <p className="text-[11px] font-semibold text-[var(--action)]">{step.chapter}</p>
          <h2 className="text-base font-bold leading-tight">{step.title}</h2>
          <p className="mt-1 leading-relaxed">{step.idea}</p>
          <p className="mt-1.5 rounded bg-[var(--raised)] px-2 py-1 font-mono text-[11px]">{step.formula}</p>
        </div>

        <div className="rounded-md border border-[var(--action)] p-2 space-y-2">
          <p className="leading-relaxed"><strong>Try it: </strong>{step.tryIt}</p>
          {control.kind === 'slider' ? (
            <label className="block">
              <span className="flex justify-between font-semibold">
                <span>{control.label}</span>
                <output className="font-mono">{snap.params[control.param]} {control.unit}</output>
              </span>
              <input type="range" className="w-full" min={control.min} max={control.max} step={control.step}
                value={snap.params[control.param]}
                onChange={(e) => commWorldStore.updateParams({ [control.param]: Number(e.target.value) })} />
            </label>
          ) : (
            <div role="group" aria-label={control.label} className="flex flex-wrap items-center gap-1.5">
              <span className="font-semibold">{control.label}</span>
              {control.options.map((option) => {
                const active = option.setup.receiver
                  ? snap.activeReceiverId === option.setup.receiver
                  : Object.entries(option.setup.params ?? {}).every(([k, v]) => snap.params[k as keyof typeof snap.params] === v);
                return (
                  <button key={option.label} type="button" aria-pressed={active} className={active ? chosen : button}
                    onClick={() => commWorldStore.applySnapshot(applyChoice(commWorldStore.getState(), option.setup))}>
                    {option.label}
                  </button>
                );
              })}
            </div>
          )}
          <div className="flex gap-1.5">
            <button type="button" className={playing ? chosen : button} onClick={listen}>
              {playing ? <Square size={12} className="inline mr-1" /> : <Headphones size={13} className="inline mr-1" />}
              {playing ? 'Stop' : 'Listen'}
            </button>
            <button type="button" className={button} onClick={() => openStep(index)}>
              <RotateCcw size={12} className="inline mr-1" />Start over
            </button>
          </div>
        </div>

        <dl className="grid grid-cols-2 gap-1.5">
          {step.readouts(scope, settings).map(([name, value]) => (
            <div key={name} className="rounded bg-[var(--raised)] px-2 py-1">
              <dt className="text-[10px] text-[var(--muted)]">{name}</dt>
              <dd className="font-mono font-semibold">{value}</dd>
            </div>
          ))}
        </dl>

        {step.view === 'spectrum' ? (
          <SpectrumCanvas spectrum={scope.spectrum} carrierFreqHz={snap.params.fcHz} maxFreqHz={20000} height={120} />
        ) : step.view === 'signal' ? (
          <WaveformCanvas primary={scope.modulated} envelope={scope.upperEnvelope} label="Sent signal s(t)" height={110} />
        ) : (
          <>
            <WaveformCanvas primary={scope.message} label="Sent message" height={72} compact />
            <WaveformCanvas primary={scope.recovered} label="Recovered at the radio" height={72} compact />
          </>
        )}

        <fieldset className="space-y-1.5">
          <legend className="mb-1 font-bold">Check: {question.ask}</legend>
          {question.options.map((option, i) => (
            <button key={option} type="button" aria-pressed={answer === i}
              className={'block w-full text-left ' + (answer === i ? chosen : button)}
              onClick={() => setAnswer(index, i)}>
              {option}
            </button>
          ))}
          <p role="status" className="leading-relaxed">
            {answer === undefined ? '' : answer === question.answer ? '✓ Correct. ' + question.why : 'Not quite. Try the control again.'}
          </p>
        </fieldset>

        {index === COURSE_STEPS.length - 1 && (
          <p className="leading-relaxed">
            Chapters 5 and 6 (digital) are not part of this town. Continue in the{' '}
            <a className="underline" href="#/labs/ch5-quantization-pcm">PCM lab</a> or the{' '}
            <a className="underline" href="#/labs/digital-modulation">digital modulation lab</a>.
          </p>
        )}
      </div>

      <footer className="flex items-center justify-between border-t border-[var(--border)] px-3 py-2 text-xs">
        <button type="button" className={button} disabled={index === 0} onClick={() => go(index - 1)}>
          <ChevronLeft size={13} className="inline" /> Back
        </button>
        <span className="text-[var(--muted)]">{index + 1} of {COURSE_STEPS.length} · {solved} solved</span>
        <button type="button" className={button} disabled={index === COURSE_STEPS.length - 1} onClick={() => go(index + 1)}>
          Next <ChevronRight size={13} className="inline" />
        </button>
      </footer>
    </section>
  );
}
