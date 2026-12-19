/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Play, Pause, RotateCcw } from 'lucide-react';
import { OpenEEUnderlineTabs } from '../../../WorkbenchChrome';
import ContinuousConvolutionView from './ContinuousConvolutionView';
import DiscreteConvolutionView from './DiscreteConvolutionView';
import ThreeConvolutionSimulator from './ThreeConvolutionSimulator';
import {
  ContinuousSignalParams,
  DiscreteSignalParams,
  SimulatorViewMode,
} from './types';
import {
  CONT_MAX,
  CONT_MIN,
  DEFAULT_H_CONT,
  DEFAULT_H_DISC,
  DEFAULT_X_CONT,
  DEFAULT_X_DISC,
  DISC_MAX,
  DISC_MIN,
} from './mathLTI';

interface Props {
  isRunning?: boolean;
  simSpeed?: string;
  resetCount?: number;
  onSaveToast?: (msg: string) => void;
}

const VIEW_MODES: { id: SimulatorViewMode; label: string }[] = [
  { id: 'continuous', label: 'Continuous' },
  { id: 'discrete', label: 'Discrete' },
  { id: '3d', label: '3D Space' },
];

const QUICK_SPEEDS = [0.5, 1, 2, 3.5] as const;

export default function LTISystemsWorkbench({
  isRunning = true,
  simSpeed = '1x',
  resetCount = 0,
}: Props) {
  const [viewMode, setViewMode] = useState<SimulatorViewMode>('continuous');

  // Continuous-Time State (shared seamlessly between Continuous and 3D Space)
  const [xCont, setXCont] = useState<ContinuousSignalParams>(DEFAULT_X_CONT);
  const [hCont, setHCont] = useState<ContinuousSignalParams>(DEFAULT_H_CONT);
  const [tCurr, setTCurr] = useState<number>(0.5);
  const [contPlaying, setContPlaying] = useState<boolean>(isRunning);
  const [contSpeed, setContSpeed] = useState<number>(() => {
    const parsed = parseFloat(simSpeed.replace('x', ''));
    return Number.isFinite(parsed) ? Math.min(4.0, Math.max(0.1, parsed)) : 1.0;
  });

  // Discrete-Time State
  const [xDisc, setXDisc] = useState<DiscreteSignalParams>(DEFAULT_X_DISC);
  const [hDisc, setHDisc] = useState<DiscreteSignalParams>(DEFAULT_H_DISC);
  const [nCurr, setNCurr] = useState<number>(-6);
  const [discPlaying, setDiscPlaying] = useState<boolean>(isRunning);
  const [discSpeed, setDiscSpeed] = useState<number>(() => {
    const parsed = parseFloat(simSpeed.replace('x', ''));
    return Number.isFinite(parsed) ? Math.min(4.0, Math.max(0.1, parsed)) : 1.0;
  });

  // Sync when global App header controls are clicked
  useEffect(() => {
    setContPlaying(isRunning);
    setDiscPlaying(isRunning);
  }, [isRunning]);

  useEffect(() => {
    const parsed = parseFloat(simSpeed.replace('x', ''));
    if (Number.isFinite(parsed)) {
      const clamped = Math.min(4.0, Math.max(0.1, parsed));
      setContSpeed(clamped);
      setDiscSpeed(clamped);
    }
  }, [simSpeed]);

  useEffect(() => {
    if (resetCount > 0) {
      setXCont(DEFAULT_X_CONT);
      setHCont(DEFAULT_H_CONT);
      setTCurr(CONT_MIN);
      setContPlaying(true);
      setContSpeed(1.0);

      setXDisc(DEFAULT_X_DISC);
      setHDisc(DEFAULT_H_DISC);
      setNCurr(DISC_MIN);
      setDiscPlaying(true);
      setDiscSpeed(1.0);
    }
  }, [resetCount]);

  // Continuous-Time Sweep Loop (active in 'continuous' or '3d')
  const contSpeedRef = useRef(contSpeed);
  contSpeedRef.current = contSpeed;
  const contActiveView = viewMode === 'continuous' || viewMode === '3d';

  useEffect(() => {
    if (!contPlaying || !contActiveView) return;

    let rafId = 0;
    let lastTs = performance.now();
    let lastEmit = lastTs;

    const step = (now: number) => {
      if (!document.hidden && now - lastEmit >= 42) {
        const dt = Math.min(0.1, Math.max(0, (now - lastTs) / 1000));
        lastTs = now;
        lastEmit = now;
        const deltaT = dt * 1.6 * contSpeedRef.current;

        setTCurr((prev) => {
          let next = prev + deltaT;
          if (next > CONT_MAX) {
            next = CONT_MIN + (next - CONT_MAX);
          }
          return Math.round(next * 1000) / 1000;
        });
      } else if (document.hidden) {
        lastTs = now;
      }

      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [contPlaying, contActiveView]);

  // Discrete-Time Integer Sample Sweep Loop
  const discSpeedRef = useRef(discSpeed);
  discSpeedRef.current = discSpeed;
  const discActiveView = viewMode === 'discrete';

  useEffect(() => {
    if (!discPlaying || !discActiveView) return;

    let rafId = 0;
    let lastTs = performance.now();
    let accSamples = 0;

    const step = (now: number) => {
      if (!document.hidden) {
        const dt = Math.min(0.05, Math.max(0, (now - lastTs) / 1000));
        lastTs = now;
        accSamples += dt * 3.0 * discSpeedRef.current;

        if (accSamples >= 1) {
          const wholeSteps = Math.floor(accSamples);
          accSamples -= wholeSteps;
          setNCurr((prev) => {
            let next = prev + wholeSteps;
            if (next > DISC_MAX) {
              next = DISC_MIN + ((next - DISC_MAX - 1) % (DISC_MAX - DISC_MIN + 1));
            }
            return next;
          });
        }
      } else {
        lastTs = now;
      }

      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [discPlaying, discActiveView]);

  const handleScrubT = useCallback((nextT: number) => {
    setContPlaying(false);
    setTCurr(Math.max(CONT_MIN, Math.min(CONT_MAX, nextT)));
  }, []);

  const handleScrubN = useCallback((nextN: number) => {
    setDiscPlaying(false);
    setNCurr(Math.max(DISC_MIN, Math.min(DISC_MAX, Math.round(nextN))));
  }, []);

  const isDiscrete = viewMode === 'discrete';
  const activePlaying = isDiscrete ? discPlaying : contPlaying;
  const activeSpeed = isDiscrete ? discSpeed : contSpeed;

  const togglePlay = () => {
    if (isDiscrete) setDiscPlaying((p) => !p);
    else setContPlaying((p) => !p);
  };

  const resetSweep = () => {
    if (isDiscrete) setNCurr(DISC_MIN);
    else setTCurr(CONT_MIN);
  };

  const setActiveSpeed = (spd: number) => {
    if (isDiscrete) setDiscSpeed(spd);
    else setContSpeed(spd);
  };

  return (
    <div className="space-y-4 max-w-full">
      <OpenEEUnderlineTabs
        tabs={VIEW_MODES}
        activeTab={viewMode}
        onChange={setViewMode}
        ariaLabel="Convolution Simulator Views"
      />

      {/* Single Shared Playback, Scrubber & Speed Controls */}
      <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 justify-between">
          <button
            type="button"
            onClick={togglePlay}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activePlaying
                ? 'bg-[var(--action)] text-[var(--on-action)]'
                : 'bg-[var(--raised)] text-[var(--ink)] border border-[var(--border)] hover:opacity-90'
            }`}
          >
            {activePlaying ? (
              <>
                <Pause className="w-3.5 h-3.5 fill-current" />
                <span>Pause</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Play</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={resetSweep}
            title={isDiscrete ? 'Reset sample n' : 'Reset time t'}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--raised)] hover:opacity-90 text-xs font-medium text-[var(--ink)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5 text-[var(--muted)]" />
            <span>{isDiscrete ? 'Reset n' : 'Reset t'}</span>
          </button>

          {/* Time / Sample Scrubber */}
          <div className="flex items-center gap-2 flex-1 min-w-[180px] max-w-xs px-1">
            <span className="text-xs font-mono text-[var(--muted)] shrink-0">
              {isDiscrete ? 'n' : 't'}
            </span>
            <input
              type="range"
              min={isDiscrete ? DISC_MIN : CONT_MIN}
              max={isDiscrete ? DISC_MAX : CONT_MAX}
              step={isDiscrete ? 1 : 0.025}
              value={isDiscrete ? nCurr : tCurr}
              onChange={(e) =>
                isDiscrete
                  ? handleScrubN(parseInt(e.target.value, 10))
                  : handleScrubT(parseFloat(e.target.value))
              }
              className="studio-slider"
            />
            <span className="text-xs font-mono tabular-nums font-semibold text-[var(--ink)] w-14 text-right shrink-0">
              {isDiscrete ? `${nCurr}` : `${tCurr.toFixed(2)}s`}
            </span>
          </div>

          {/* Compact Speed Controls */}
          <div className="flex items-center gap-1 p-0.5 bg-[var(--raised)] border border-[var(--border)] rounded-lg shrink-0">
            {QUICK_SPEEDS.map((sp) => {
              const selected = Math.abs(activeSpeed - sp) < 0.05;
              return (
                <button
                  key={sp}
                  type="button"
                  onClick={() => setActiveSpeed(sp)}
                  className={`px-2 py-1 rounded-md text-xs font-mono tabular-nums transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    selected
                      ? 'bg-[var(--action)] text-[var(--on-action)] font-semibold'
                      : 'text-[var(--muted)] hover:text-[var(--ink)]'
                  }`}
                >
                  {sp}×
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Active Simulation Stage */}
      {viewMode === 'continuous' && (
        <ContinuousConvolutionView
          xParams={xCont}
          hParams={hCont}
          onChangeX={setXCont}
          onChangeH={setHCont}
          tCurr={tCurr}
          onScrubT={handleScrubT}
        />
      )}

      {viewMode === 'discrete' && (
        <DiscreteConvolutionView
          xParams={xDisc}
          hParams={hDisc}
          onChangeX={setXDisc}
          onChangeH={setHDisc}
          nCurr={nCurr}
          onScrubN={handleScrubN}
        />
      )}

      {viewMode === '3d' && (
        <ThreeConvolutionSimulator
          xParams={xCont}
          hParams={hCont}
          onChangeX={setXCont}
          onChangeH={setHCont}
          tCurr={tCurr}
        />
      )}
    </div>
  );
}
