/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { PSDTabId } from './types';
import { OpenEEUnderlineTabs } from '../../../WorkbenchChrome';
import WienerKhinchinTab from './WienerKhinchinTab';
import AWGNTab from './AWGNTab';
import LTIStochasticFilteringTab from './LTIStochasticFilteringTab';
import SNRFilteringTransferTab from './SNRFilteringTransferTab';

interface Props {
  isRunning?: boolean;
  simSpeed?: string;
  resetCount?: number;
  onSaveToast?: (msg: string) => void;
}

const TABS: { id: PSDTabId; label: string }[] = [
  { id: 'wiener-khinchin', label: 'Wiener-Khinchin Theorem' },
  { id: 'awgn', label: 'AWGN Generation & Stats' },
  { id: 'lti-stochastic', label: 'LTI Stochastic Filtering' },
  { id: 'snr-transfer', label: 'SNR Filtering & Recovery' },
];

export default function PSDNoiseWorkbench({
  resetCount = 0,
}: Props) {
  const [activeTab, setActiveTab] = useState<PSDTabId>('wiener-khinchin');

  return (
    <div className="space-y-4">
      <OpenEEUnderlineTabs
        tabs={TABS}
        activeTab={activeTab}
        onChange={setActiveTab}
        ariaLabel="Spectral Analysis & Noise views"
      />

      {/* Active Tab View */}
      {activeTab === 'wiener-khinchin' && (
        <WienerKhinchinTab resetCount={resetCount} />
      )}
      {activeTab === 'awgn' && (
        <AWGNTab resetCount={resetCount} />
      )}
      {activeTab === 'lti-stochastic' && (
        <LTIStochasticFilteringTab resetCount={resetCount} />
      )}
      {activeTab === 'snr-transfer' && (
        <SNRFilteringTransferTab resetCount={resetCount} />
      )}
    </div>
  );
}
