import { useEffect, useRef } from 'react';
import { commWorldStore as store, DEFAULT_WORLD, type CommWorldSnapshot, type RadioWorld } from './state';
import { stations, tuneStation, type Reception } from './broadcast';
import { challenges, score, startChallenge } from './lessons';
import type { ScopeSnapshot } from './signalEngine';
import { computeRadix2FFT } from '../modulab/dsp/fft';
import { LAB_SAMPLE_RATE } from '../modulab/dsp/types';

const button =
  'inline-flex items-center justify-center gap-1.5 rounded border border-[var(--border)] bg-[var(--panel)] px-2.5 py-1 text-[11px] font-semibold text-[var(--ink)] cursor-pointer transition-colors hover:bg-[var(--raised)] hover:border-[var(--action)] aria-pressed:bg-[var(--action)] aria-pressed:text-[var(--on-action)] aria-pressed:border-[var(--action)] disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap';
const grid = 'grid grid-cols-2 sm:grid-cols-4 gap-x-3.5 gap-y-2';

function fmtFreq(hz: number): string {
  return hz >= 1000 ? `${(hz / 1000).toFixed(2)} kHz` : `${Math.round(hz)} Hz`;
}

type Numeric = { [K in keyof RadioWorld]: RadioWorld[K] extends number ? K : never }[keyof RadioWorld];
function change(patch: Partial<RadioWorld>) {
  store.patch({ world: { ...store.getState().world, ...patch } });
}

function slider(
  w: RadioWorld,
  field: Numeric,
  label: string,
  min: number,
  max: number,
  step = 1,
  format: (v: number) => string = (v) => String(v),
) {
  const value = w[field];
  return (
    <label className="block space-y-0.5">
      <div className="flex items-center justify-between gap-2 font-mono text-[10px]">
        <span className="text-[var(--muted)]">{label}</span>
        <strong className="tabular-nums text-[var(--ink)]">{format(value)}</strong>
      </div>
      <input
        aria-label={label}
        className="block w-full accent-[var(--action)] cursor-pointer"
        type="range"
        {...{ min, max, step, value }}
        onChange={(e) => {
          if (e.target.validity.valid) change({ [field]: e.target.valueAsNumber });
        }}
      />
    </label>
  );
}

export function WorldControls({ w }: { w: RadioWorld }) {
  const fmtMetersFromUnit = (u: number) => `${Math.round(u * 10)} m`;
  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          className={button}
          aria-pressed={w.directional}
          onClick={() => change({ directional: !w.directional })}
        >
          Directional antenna
        </button>
        <button
          type="button"
          className={button}
          aria-pressed={w.barrier}
          onClick={() => change({ barrier: !w.barrier })}
        >
          Add barrier
        </button>
        <button
          type="button"
          className={button}
          aria-pressed={w.reflections}
          onClick={() => change({ reflections: !w.reflections })}
        >
          Delayed echo
        </button>
        <button type="button" className={button} onClick={() => change(DEFAULT_WORLD)}>
          Reset environment
        </button>
        <span className="ml-auto text-[10px] font-mono text-[var(--muted)]">
          Scale: 10 m / unit · 0° east
        </span>
      </div>
      <div className={grid}>
        {slider(w, 'towerX', 'Tower X', -65, 65, 1, fmtMetersFromUnit)}
        {slider(w, 'towerZ', 'Tower Z', -65, 65, 1, fmtMetersFromUnit)}
        {slider(w, 'height', 'Mast height', 10, 60, 0.5, (v) => `${v.toFixed(1)} m`)}
        {slider(w, 'speed', 'Car speed', 0, 3, 0.25, (v) => `${v}×`)}
        {slider(w, 'portableX', 'Park radio X', -80, 80, 1, fmtMetersFromUnit)}
        {slider(w, 'portableZ', 'Park radio Z', -80, 80, 1, fmtMetersFromUnit)}
        {w.directional && slider(w, 'bearing', 'Bearing', 0, 360, 5, (v) => `${v}°`)}
        {w.barrier && slider(w, 'barrierX', 'Barrier X', -60, 60, 1, fmtMetersFromUnit)}
        {w.barrier && slider(w, 'barrierZ', 'Barrier Z', -60, 60, 1, fmtMetersFromUnit)}
      </div>
    </div>
  );
}

export function StationPanel({
  s,
  r,
  play,
  playing,
}: {
  s: CommWorldSnapshot;
  r: Reception;
  play: () => void;
  playing: boolean;
}) {
  const w = s.world;
  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap gap-1.5 items-center">
        <button
          type="button"
          className={button}
          aria-pressed={w.stations}
          onClick={() => change({ stations: !w.stations })}
        >
          City stations
        </button>
        <button type="button" className={button} aria-pressed={playing} onClick={play}>
          {playing ? 'Stop radio' : 'Listen live'}
        </button>
        <button
          type="button"
          className={button}
          disabled={s.params.fcHz > 15000}
          onClick={() => store.updateParams({ rxTuningFreqHz: s.params.fcHz })}
        >
          Studio · {fmtFreq(s.params.fcHz)}
        </button>
        <span className="ml-auto font-mono text-[10px] text-[var(--muted)] tabular-nums">
          Studio SNR <strong style={{ color: r.link.colorHex }}>{r.link.snrDb.toFixed(1)} dB</strong> · SINR{' '}
          <strong className="text-[var(--ink)]">{r.sinr.toFixed(1)} dB</strong>
        </span>
      </div>
      <div className={grid}>
        {stations.map((st, i) => (
          <button
            type="button"
            key={st.name}
            className={`${button} flex-col items-start text-left py-1.5`}
            aria-pressed={w.stations && s.params.rxTuningFreqHz === st.hz}
            onClick={() => store.applySnapshot(tuneStation(s, st))}
          >
            <span className="font-bold leading-tight">
              {st.name} · {st.hz / 1000} kHz
            </span>
            <span className="text-[10px] font-mono opacity-80 leading-tight tabular-nums">
              {st.program} · {r.rivals[i] ? `${r.rivals[i]!.rxPowerDbm.toFixed(1)} dBm` : 'off'}
            </span>
          </button>
        ))}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-3.5 gap-y-2 items-end">
        {slider(w, 'stationPower', 'Other stations', 1, 100, 1, (v) => `${v} W`)}
        {slider(w, 'selectivity', 'Selectivity', 0.5, 5, 0.25, (v) => `${v}×`)}
        <label className="block space-y-0.5">
          <div className="flex items-center justify-between gap-2 font-mono text-[10px]">
            <span className="text-[var(--muted)]">RX Tuning fᵣₓ</span>
            <strong className="tabular-nums text-[var(--ink)]">{fmtFreq(s.params.rxTuningFreqHz)}</strong>
          </div>
          <input
            aria-label="Station dial"
            type="range"
            min={4500}
            max={15000}
            step={100}
            className="block w-full accent-[var(--action)] cursor-pointer"
            value={s.params.rxTuningFreqHz}
            onChange={(e) => store.updateParams({ rxTuningFreqHz: e.target.valueAsNumber })}
          />
        </label>
      </div>
      {s.params.fcHz > 15000 && (
        <p className="text-[10px] font-mono text-[#ef4444]">
          Studio carrier exceeds the 15.00 kHz dial limit. Lower f꜀ to tune back in.
        </p>
      )}
    </div>
  );
}

export function ChallengePanel({
  s,
  task,
  setTask,
}: {
  s: CommWorldSnapshot;
  task: [number, number];
  setTask: (t: [number, number]) => void;
}) {
  const [index, answer] = task;
  const lesson = challenges[index];
  const result = lesson && score(s, index, answer);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {challenges.map((c, i) => (
          <button
            type="button"
            key={c.title}
            className={button}
            aria-pressed={i === index}
            onClick={() => {
              setTask([i, -1]);
              store.applySnapshot(startChallenge(s, i));
            }}
          >
            {c.title}
          </button>
        ))}
      </div>
      {lesson && result ? (
        <div className="rounded border border-[var(--border)] bg-[var(--raised)] px-2.5 py-2 space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-[11px]">
              <strong className="text-[var(--ink)]">{lesson.goal}</strong>
              {[1, 3].includes(index) && (
                <span className="text-[var(--muted)]"> Keep f꜀ at 10.00 kHz and default noise or higher.</span>
              )}
            </div>
            <span
              role="status"
              className={`font-mono text-[10px] font-bold px-2 py-0.5 rounded border whitespace-nowrap ${
                result.pass
                  ? 'border-[#10b981]/50 bg-[#10b981]/15 text-[#10b981]'
                  : 'border-[var(--border)] bg-[var(--panel)] text-[var(--muted)]'
              }`}
            >
              {result.pass ? 'Solved' : 'In progress'} · {result.detail}
            </span>
          </div>
          {index === 4 && (
            <div className="flex gap-1.5 flex-wrap">
              {stations.map((st, i) => (
                <button
                  type="button"
                  className={button}
                  key={st.name}
                  aria-pressed={answer === i}
                  onClick={() => setTask([index, i])}
                >
                  {st.name}
                </button>
              ))}
            </div>
          )}
          <details key={index} className="text-[10.5px] text-[var(--muted)]">
            <summary className="cursor-pointer font-semibold text-[var(--ink-secondary)]">Hint</summary>
            <p className="pt-0.5">{lesson.hint}</p>
          </details>
        </div>
      ) : (
        <p className="text-[10.5px] font-mono text-[var(--muted)]">
          Choose a challenge to load its starting conditions. Adjust controls across the dock tabs and return here to check your result.
        </p>
      )}
    </div>
  );
}

export function Monitor({
  scope,
  r,
  rx,
  live,
}: {
  scope: ScopeSnapshot;
  r: Reception;
  rx: string;
  live: boolean;
}) {
  const water = useRef<HTMLCanvasElement>(null);
  const history = useRef<HTMLCanvasElement>(null);

  const getThemePalette = () => {
    const styles = getComputedStyle(document.documentElement);
    const isDark = document.documentElement.dataset.theme === 'dark';
    return {
      bg: styles.getPropertyValue('--raised').trim() || (isDark ? '#111827' : '#f8fafc'),
      grid: isDark ? 'rgba(148,163,184,0.16)' : 'rgba(15,23,42,0.09)',
      isDark,
    };
  };

  useEffect(() => {
    const { bg } = getThemePalette();
    for (const canvas of [water.current, history.current]) {
      const ctx = canvas?.getContext('2d');
      if (ctx) {
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, 512, 80);
      }
    }
  }, [rx]);

  useEffect(() => {
    const canvas = water.current;
    if (!canvas) return;
    const c = canvas.getContext('2d');
    if (!c) return;
    const { isDark } = getThemePalette();
    const spectrum = computeRadix2FFT(scope.received, LAB_SAMPLE_RATE, scope.received.length);
    c.drawImage(canvas, 0, 2);
    for (let x = 0; x < 512; x++) {
      const level = Math.max(0, Math.min(1, (spectrum.magnitudesDb[x]! + 75) / 75));
      const lightness = isDark ? 12 + level * 58 : 94 - level * 52;
      c.fillStyle = `hsl(${220 - level * 180} 82% ${lightness}%)`;
      c.fillRect(x, 0, 1, 2);
    }
  }, [scope]);

  const link = r.link;
  useEffect(() => {
    const canvas = history.current;
    if (!canvas) return;
    const c = canvas.getContext('2d');
    if (!c) return;
    const { bg, grid: gridCol } = getThemePalette();
    c.drawImage(canvas, -4, 0);
    c.fillStyle = bg;
    c.fillRect(508, 0, 4, 80);
    // Subtle reference lines at 0 dB (y=48) and 20 dB (y=16)
    c.fillStyle = gridCol;
    c.fillRect(508, 48, 4, 1);
    c.fillRect(508, 16, 4, 1);
    c.fillStyle = link.colorHex;
    const height = Math.min(80, Math.max(1, (link.snrDb + 20) * 1.6));
    c.fillRect(508, 80 - height, 4, height);
  }, [link]);

  return (
    <div className="space-y-2 font-mono text-[10px]">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[var(--muted)] tabular-nums">
        <span>
          <strong className="text-[var(--ink)]">{rx}</strong> · {live ? 'Live' : 'Preview'} · Studio link:{' '}
          {link.txPowerDbm.toFixed(1)} TX − {link.pathLossDb.toFixed(1)} path −{' '}
          {(link.buildingLossDb + link.terrainLossDb).toFixed(1)} obs − {link.patternLossDb.toFixed(1)} ant −{' '}
          {link.tuningLossDb.toFixed(1)} tune ={' '}
          <strong className="text-[var(--ink)]">{link.rxPowerDbm.toFixed(1)} dBm RX</strong>
        </span>
        <span>
          Doppler <strong className="text-[var(--ink)]">{(r.dopplerHz * 1000).toFixed(2)} mHz</strong>
        </span>
      </div>
      <div className="grid sm:grid-cols-2 gap-3">
        <div className="space-y-1">
          <div className="flex justify-between text-[9.5px] text-[var(--muted)]">
            <span>RX Waterfall · dB re 1 V</span>
            <span>0–22.05 kHz</span>
          </div>
          <canvas
            ref={water}
            width={512}
            height={80}
            className="block w-full h-20 rounded border border-[var(--border)] bg-[var(--raised)]"
            aria-label="Received spectrum history"
          />
        </div>
        <div className="space-y-1">
          <div className="flex justify-between text-[9.5px] text-[var(--muted)]">
            <span>
              Studio SNR · <strong style={{ color: link.colorHex }}>{link.snrDb.toFixed(1)} dB</strong>
            </span>
            <span>−20 to 30 dB</span>
          </div>
          <canvas
            ref={history}
            width={512}
            height={80}
            className="block w-full h-20 rounded border border-[var(--border)] bg-[var(--raised)]"
            aria-label="Signal to noise history"
          />
        </div>
      </div>
    </div>
  );
}
