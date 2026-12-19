/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { SignalsTabId } from './types';
import { OpenEEUnderlineTabs } from '../../../WorkbenchChrome';
import EulerCircleTab from './EulerCircleTab';
import SinusoidalDecompositionTab from './SinusoidalDecompositionTab';
import SignalSynthesisTab from './SignalSynthesisTab';
import ComplexExponentialTab from './ComplexExponentialTab';

interface Props {
  isRunning?: boolean;
  simSpeed?: string;
  resetCount?: number;
  onSaveToast?: (msg: string) => void;
}

const TABS: { id: SignalsTabId; label: string }[] = [
  { id: 'euler-circle', label: '3D Euler & Circular Phasor' },
  { id: 'sinusoidal-decomp', label: 'Sinusoidal Decomposition' },
  { id: 'signal-synthesis', label: 'Signal Synthesis & Symmetry' },
  { id: 'complex-exp', label: 'Complex Exponential & Spirals' },
];

export default function SignalsEulerWorkbench({
  isRunning = true,
  simSpeed = '1x',
  resetCount = 0,
}: Props) {
  const [activeTab, setActiveTab] = useState<SignalsTabId>('euler-circle');

  return (
    <div className="space-y-4">
      <OpenEEUnderlineTabs
        tabs={TABS}
        activeTab={activeTab}
        onChange={setActiveTab}
        ariaLabel="Signals & Euler views"
      />

      {/* Active Tab View */}
      {activeTab === 'euler-circle' && (
        <EulerCircleTab isRunning={isRunning} simSpeed={simSpeed} resetCount={resetCount} />
      )}
      {activeTab === 'sinusoidal-decomp' && (
        <SinusoidalDecompositionTab isRunning={isRunning} simSpeed={simSpeed} resetCount={resetCount} />
      )}
      {activeTab === 'signal-synthesis' && (
        <SignalSynthesisTab resetCount={resetCount} />
      )}
      {activeTab === 'complex-exp' && (
        <ComplexExponentialTab isRunning={isRunning} simSpeed={simSpeed} resetCount={resetCount} />
      )}
    </div>
  );
}
