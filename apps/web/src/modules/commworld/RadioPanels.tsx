import { useEffect, useRef } from 'react';
import { commWorldStore as store, DEFAULT_WORLD, type CommWorldSnapshot, type RadioWorld } from './state';
import { stations, tuneStation, type Reception } from './broadcast';
import { challenges, score, startChallenge } from './lessons';
import type { ScopeSnapshot } from './signalEngine';
import { computeRadix2FFT } from '../modulab/dsp/fft';
import { LAB_SAMPLE_RATE } from '../modulab/dsp/types';

const button =
  'rounded border border-[var(--border)] bg-[var(--raised)] px-2 py-1.5 cursor-pointer hover:border-[var(--action)] aria-pressed:bg-[var(--action)] aria-pressed:text-[var(--on-action)]';
const grid = 'grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-2';

type Numeric = { [K in keyof RadioWorld]: RadioWorld[K] extends number ? K : never }[keyof RadioWorld];
function change(patch: Partial<RadioWorld>) {
  store.patch({ world: { ...store.getState().world, ...patch } });
}
function slider(w: RadioWorld, field: Numeric, label: string, min: number, max: number, step = 1, unit = '') {
  const value = w[field];
  return (
    <label className="block">
      {label}{' '}
      <strong className="float-right font-mono">
        {value}
        {unit}
      </strong>
      <input
        aria-label={label}
        className="block w-full accent-[var(--action)]"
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
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <button
          className={button}
          aria-pressed={w.directional}
          onClick={() => change({ directional: !w.directional })}
        >
          Directional antenna
        </button>
        <button className={button} aria-pressed={w.barrier} onClick={() => change({ barrier: !w.barrier })}>
          Add barrier
        </button>
        <button
          className={button}
          aria-pressed={w.reflections}
          onClick={() => change({ reflections: !w.reflections })}
        >
          Delayed echo
        </button>
        <button className={button} onClick={() => change(DEFAULT_WORLD)}>
          Reset environment
        </button>
        <span>Map units · 10 m each · bearing 0° east</span>
      </div>
      <div className={grid}>
        {slider(w, 'towerX', 'Tower X', -65, 65)}
        {slider(w, 'towerZ', 'Tower Z', -65, 65)}
        {slider(w, 'height', 'Mast height', 10, 60, 0.5)}
        {slider(w, 'speed', 'Car speed', 0, 3, 0.25, '×')}
        {slider(w, 'portableX', 'Park radio X', -80, 80)}
        {slider(w, 'portableZ', 'Park radio Z', -80, 80)}
        {w.directional && slider(w, 'bearing', 'Bearing', 0, 360, 5, '°')}
        {w.barrier && slider(w, 'barrierX', 'Barrier X', -60, 60)}
        {w.barrier && slider(w, 'barrierZ', 'Barrier Z', -60, 60)}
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
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2 items-center">
        <button className={button} aria-pressed={w.stations} onClick={() => change({ stations: !w.stations })}>
          City stations
        </button>
        <button className={button} aria-pressed={playing} onClick={play}>
          {playing ? 'Stop radio' : 'Listen live'}
        </button>
        <button
          className={button}
          disabled={s.params.fcHz > 15000}
          onClick={() => store.updateParams({ rxTuningFreqHz: s.params.fcHz })}
        >
          Studio · {s.params.fcHz / 1000} kHz
        </button>
        <span>
          Studio SNR {r.link.snrDb.toFixed(1)} dB · SINR {r.sinr.toFixed(1)} dB
        </span>
      </div>
      <div className={grid}>
        {stations.map((st, i) => (
          <button
            key={st.name}
            className={button + ' text-left'}
            aria-pressed={w.stations && s.params.rxTuningFreqHz === st.hz}
            onClick={() => store.applySnapshot(tuneStation(s, st))}
          >
            <strong>
              {st.name} · {st.hz / 1000} kHz
            </strong>
            <br />
            {st.program} · {r.rivals[i] ? r.rivals[i]!.rxPowerDbm.toFixed(1) + ' dBm' : 'off'}
          </button>
        ))}
      </div>
      <div className={grid}>
        {slider(w, 'stationPower', 'Other stations', 1, 100, 1, ' W')}
        {slider(w, 'selectivity', 'Selectivity', 0.5, 5, 0.25, '×')}
        <label>
          Dial · {s.params.rxTuningFreqHz} Hz
          <input
            aria-label="Station dial"
            type="range"
            min={4500}
            max={15000}
            step={100}
            className="block w-full accent-[var(--action)]"
            value={s.params.rxTuningFreqHz}
            onChange={(e) => store.updateParams({ rxTuningFreqHz: e.target.valueAsNumber })}
          />
        </label>
        <span>
          {s.params.fcHz > 15000
            ? 'Studio beyond dial. Lower the carrier to 15 kHz or below.'
            : 'Presets enable AM. The map tracks the studio.'}
        </span>
      </div>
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
      <div className="flex flex-wrap gap-2">
        {challenges.map((c, i) => (
          <button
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
        <>
          <strong>{lesson.goal}</strong>{' '}
          {[1, 3].includes(index) && 'Keep the 10 kHz carrier and default noise or higher.'}
          {index === 4 && (
            <div className="flex gap-1 flex-wrap">
              {stations.map((st, i) => (
                <button className={button} key={i} aria-pressed={answer === i} onClick={() => setTask([index, i])}>
                  {st.name}
                </button>
              ))}
            </div>
          )}
          <p role="status" className="font-mono">
            {result.pass ? 'Solved' : 'In progress'} · {result.detail}
          </p>
          <details key={index}>
            <summary className="cursor-pointer">Hint</summary>
            {lesson.hint}
          </details>
        </>
      ) : (
        <p>
          Choose a challenge to load its starting conditions. Adjust the lab controls and return here to check your
          result.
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
  useEffect(() => {
    for (const canvas of [water.current, history.current]) canvas?.getContext('2d')?.clearRect(0, 0, 512, 80);
  }, [rx]);
  useEffect(() => {
    const c = water.current!.getContext('2d')!;
    const spectrum = computeRadix2FFT(scope.received, LAB_SAMPLE_RATE, scope.received.length);
    c.drawImage(c.canvas, 0, 2);
    for (let x = 0; x < 512; x++) {
      const level = Math.max(0, Math.min(1, (spectrum.magnitudesDb[x]! + 75) / 75));
      c.fillStyle = 'hsl(' + (220 - level * 180) + ' 86% ' + (9 + level * 58) + '%)';
      c.fillRect(x, 0, 1, 2);
    }
  }, [scope]);
  const link = r.link;
  useEffect(() => {
    const c = history.current!.getContext('2d')!;
    c.drawImage(c.canvas, -4, 0);
    c.clearRect(508, 0, 4, 80);
    c.fillStyle = link.colorHex;
    const height = Math.min(80, Math.max(1, (link.snrDb + 20) * 1.6));
    c.fillRect(508, 80 - height, 4, height);
  }, [link]);
  return (
    <div className="space-y-2 font-mono">
      <p>
        {rx} · {live ? 'Live' : 'Preview'} · Studio link · {link.txPowerDbm.toFixed(1)} dBm TX −{' '}
        {link.pathLossDb.toFixed(1)} dB path − {(link.buildingLossDb + link.terrainLossDb).toFixed(1)} dB obstacles
        − {link.patternLossDb.toFixed(1)} dB pattern − {link.tuningLossDb.toFixed(1)} dB tuning ={' '}
        {link.rxPowerDbm.toFixed(1)} dBm RX · Doppler {(r.dopplerHz * 1000).toFixed(2)} mHz
      </p>
      <div className="grid sm:grid-cols-2 gap-3">
        <div>
          RX waterfall · 0–22.05 kHz · −75 to 0 dB re 1 V
          <canvas
            ref={water}
            width={512}
            height={80}
            className="block w-full h-20 bg-slate-950"
            aria-label="Received spectrum history"
          />
        </div>
        <div>
          Studio SNR · {link.snrDb.toFixed(1)} dB · −20 to 30 dB
          <canvas
            ref={history}
            width={512}
            height={80}
            className="block w-full h-20 bg-slate-950"
            aria-label="Signal to noise history"
          />
        </div>
      </div>
    </div>
  );
}
