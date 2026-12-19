/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useEffect } from 'react';
import { SignalParameters, S4TabId } from './types';
import { computeFourierAnalysis } from './mathFourier';
import { OpenEEUnderlineTabs } from '../../../WorkbenchChrome';
import InteractiveExplorerTab from './InteractiveExplorerTab';
import TransformSuiteTab from './TransformSuiteTab';
import TransformPairsTab from './TransformPairsTab';
import FourierTransformWorkbench from '../FourierTransforms/FourierTransformWorkbench';

interface Props {
  isRunning: boolean;
  simSpeed: string;
  resetCount: number;
  onSaveToast?: (msg: string) => void;
}

type ExtendedFourierTabId = S4TabId | 'ctft-surface';

const DEFAULT_PARAMS: SignalParameters = {
  amplitude: 1.0,
  frequency: 10.0,
  samplingRate: 100.0,
  sampleCount: 100,
};

const FOURIER_TABS: { id: ExtendedFourierTabId; label: string }[] = [
  { id: 'explorer', label: 'Complex Spectrum & ESD' },
  { id: 'ctft-surface', label: 'CTFT / DTFT & 3D Surface' },
  { id: 'suite', label: 'Transform Benchmark' },
  { id: 'pairs', label: 'Transform Pairs' },
];

export default function FourierFiltersWorkbench({
  isRunning,
  simSpeed,
  resetCount,
  onSaveToast,
}: Props) {
  const [activeTab, setActiveTab] = useState<ExtendedFourierTabId>('explorer');
  const [params, setParams] = useState<SignalParameters>(DEFAULT_PARAMS);
  const [simTime, setSimTime] = useState(0);

  const speedMultiplier = useMemo(() => parseFloat(simSpeed.replace('x', '')) || 1.0, [simSpeed]);

  useEffect(() => {
    if (resetCount > 0) {
      setParams(DEFAULT_PARAMS);
      setSimTime(0);
    }
  }, [resetCount]);

  useEffect(() => {
    if (!isRunning || activeTab !== 'ctft-surface') return;
    let rafId = 0;
    let lastTs = performance.now();
    let lastEmit = lastTs;
    const tick = (now: number) => {
      if (!document.hidden && now - lastEmit >= 42) {
        const dt = Math.min(0.1, (now - lastTs) / 1000);
        lastTs = now;
        lastEmit = now;
        setSimTime(prev => prev + dt * speedMultiplier);
      } else if (document.hidden) {
        lastTs = now;
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isRunning, activeTab, speedMultiplier]);

  const updateParam = (key: keyof SignalParameters, value: number) => {
    setParams(prev => {
      const next = { ...prev };
      if (key === 'amplitude') {
        next.amplitude = Math.max(0.01, Math.min(20, value));
      } else if (key === 'frequency') {
        next.frequency = Math.max(0.1, Math.min(500, value));
      } else if (key === 'samplingRate') {
        next.samplingRate = Math.max(1, Math.min(2000, value));
      } else if (key === 'sampleCount') {
        next.sampleCount = Math.max(8, Math.min(2048, Math.round(value)));
      }
      return next;
    });
  };

  const analysis = useMemo(() => computeFourierAnalysis(params), [params]);

  const applyPreset = (name: string, preset: SignalParameters) => {
    setParams(preset);
    onSaveToast?.(`Applied ${name}`);
  };

  const resetParams = () => {
    setParams(DEFAULT_PARAMS);
    onSaveToast?.('Reset to default parameters');
  };

  return (
    <div className="space-y-4">
      <OpenEEUnderlineTabs
        tabs={FOURIER_TABS}
        activeTab={activeTab}
        onChange={setActiveTab}
        ariaLabel="Fourier Transform views"
      />

      <div className="min-w-0">
        {activeTab === 'explorer' && (
          <InteractiveExplorerTab
            params={params}
            analysis={analysis}
            onUpdateParam={updateParam}
            onResetParams={resetParams}
            onApplyPreset={applyPreset}
          />
        )}

        {activeTab === 'ctft-surface' && (
          <FourierTransformWorkbench
            isRunning={isRunning}
            speedMultiplier={speedMultiplier}
            simTime={simTime}
          />
        )}

        {activeTab === 'suite' && <TransformSuiteTab />}

        {activeTab === 'pairs' && <TransformPairsTab />}
      </div>
    </div>
  );
}

