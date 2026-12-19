/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useEffect, useRef } from 'react';
import { TransformModuleTab } from './types';
import { OpenEEUnderlineTabs } from '../../../WorkbenchChrome';
import FourierSeriesWorkbench from './FourierSeriesWorkbench';
import FourierTransformWorkbench from './FourierTransformWorkbench';
import LaplaceWorkbench from './LaplaceWorkbench';
import ZTransformWorkbench from './ZTransformWorkbench';

interface Props {
  isRunning?: boolean;
  simSpeed?: string;
  resetCount?: number;
  initialTab?: TransformModuleTab;
  allowedTabs?: readonly TransformModuleTab[];
  onSaveToast?: (msg: string) => void;
}

const ALL_TABS: { id: TransformModuleTab; label: string }[] = [
  { id: 'fourier-series', label: 'Fourier Series (Harmonics & Gibbs)' },
  { id: 'fourier-transform', label: 'Fourier Transform (CTFT & DTFT)' },
  { id: 'laplace-transform', label: 'Laplace Transform (s-Plane & ROC)' },
  { id: 'z-transform', label: 'Z-Transform (z-Plane & Unit Circle)' },
];

export default function FourierTransformsWorkbench({
  isRunning = true,
  simSpeed = '1x',
  resetCount = 0,
  initialTab = 'fourier-transform',
  allowedTabs,
}: Props) {
  const visibleTabs = useMemo(
    () => (allowedTabs ? ALL_TABS.filter(t => allowedTabs.includes(t.id)) : ALL_TABS),
    [allowedTabs],
  );
  const [activeTab, setActiveTab] = useState<TransformModuleTab>(() =>
    visibleTabs.some(t => t.id === initialTab) ? initialTab : visibleTabs[0]?.id ?? initialTab,
  );
  const [simTime, setSimTime] = useState<number>(0);

  const speedMultiplier = useMemo(() => {
    return parseFloat(simSpeed.replace('x', '')) || 1.0;
  }, [simSpeed]);

  useEffect(() => {
    setSimTime(0);
  }, [resetCount]);

  const animFrameIdRef = useRef<number | null>(null);
  const lastTimeRef = useRef<number>(performance.now());

  useEffect(() => {
    if (!isRunning) return;
    lastTimeRef.current = performance.now();
    let lastEmit = lastTimeRef.current;

    const loop = (currentTime: number) => {
      if (!document.hidden && currentTime - lastEmit >= 42) {
        const dt = Math.min(0.1, (currentTime - lastTimeRef.current) / 1000);
        lastTimeRef.current = currentTime;
        lastEmit = currentTime;
        setSimTime(prev => prev + dt * speedMultiplier);
      } else if (document.hidden) {
        lastTimeRef.current = currentTime;
      }

      animFrameIdRef.current = requestAnimationFrame(loop);
    };

    animFrameIdRef.current = requestAnimationFrame(loop);
    return () => {
      if (animFrameIdRef.current) cancelAnimationFrame(animFrameIdRef.current);
    };
  }, [isRunning, speedMultiplier]);

  return (
    <div className="space-y-4 max-w-full overflow-x-hidden">
      {visibleTabs.length > 1 && (
        <OpenEEUnderlineTabs
          tabs={visibleTabs}
          activeTab={activeTab}
          onChange={setActiveTab}
          ariaLabel="Transform views"
        />
      )}

      <div className="transition-opacity duration-200 max-w-full overflow-x-hidden">
        {activeTab === 'fourier-series' && (
          <FourierSeriesWorkbench
            isRunning={isRunning}
            speedMultiplier={speedMultiplier}
            simTime={simTime}
          />
        )}

        {activeTab === 'fourier-transform' && (
          <FourierTransformWorkbench
            isRunning={isRunning}
            speedMultiplier={speedMultiplier}
            simTime={simTime}
          />
        )}

        {activeTab === 'laplace-transform' && (
          <LaplaceWorkbench
            isRunning={isRunning}
            speedMultiplier={speedMultiplier}
            simTime={simTime}
          />
        )}

        {activeTab === 'z-transform' && (
          <ZTransformWorkbench
            isRunning={isRunning}
            speedMultiplier={speedMultiplier}
            simTime={simTime}
          />
        )}
      </div>
    </div>
  );
}
