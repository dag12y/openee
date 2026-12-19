/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { LabTabId } from './types';
import { OpenEEUnderlineTabs } from '../../../WorkbenchChrome';
import FundamentalsTab from './FundamentalsTab';
import DiscreteRVTab from './DiscreteRVTab';
import ContinuousRVTab from './ContinuousRVTab';
import TransformationsTab from './TransformationsTab';
import CLTTab from './CLTTab';
import JointDistTab from './JointDistTab';

interface Props {
  isRunning?: boolean;
  simSpeed?: string;
  resetCount?: number;
  onSaveToast?: (msg: string) => void;
}

const TABS: { id: LabTabId; label: string }[] = [
  { id: 'discrete', label: 'Discrete RVs (PMF/CDF)' },
  { id: 'continuous', label: 'Continuous RVs (PDF/CDF)' },
  { id: 'transformations', label: 'RV Transformations' },
  { id: 'clt', label: 'Central Limit Theorem' },
  { id: 'joint', label: 'Joint & 3D Gaussian' },
  { id: 'fundamentals', label: 'Axioms & Bayes' },
];

export default function ProbabilityRVWorkbench({
  isRunning = true,
  simSpeed = '1x',
  resetCount = 0,
}: Props) {
  const [activeTab, setActiveTab] = useState<LabTabId>('discrete');

  return (
    <div className="space-y-4">
      <OpenEEUnderlineTabs
        tabs={TABS}
        activeTab={activeTab}
        onChange={setActiveTab}
        ariaLabel="Probability & Random Variables views"
      />

      <div className="animate-fade-in">
        {activeTab === 'fundamentals' && <FundamentalsTab />}
        {activeTab === 'discrete' && <DiscreteRVTab />}
        {activeTab === 'continuous' && <ContinuousRVTab />}
        {activeTab === 'transformations' && (
          <TransformationsTab isRunning={isRunning} simSpeed={simSpeed} resetCount={resetCount} />
        )}
        {activeTab === 'clt' && (
          <CLTTab isRunning={isRunning} simSpeed={simSpeed} resetCount={resetCount} />
        )}
        {activeTab === 'joint' && (
          <JointDistTab isRunning={isRunning} simSpeed={simSpeed} resetCount={resetCount} />
        )}
      </div>
    </div>
  );
}
