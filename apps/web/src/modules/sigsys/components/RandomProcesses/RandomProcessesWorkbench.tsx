/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useCallback, useEffect } from 'react';
import {
  ProcessType,
  ProcessParams,
} from './types';
import { generateProcessEnsemble } from './mathUtils';
import ProcessGeneratorTab from './ProcessGeneratorTab';
import EnsembleStatisticsTab from './EnsembleStatisticsTab';
import CorrelationTab from './CorrelationTab';
import StationarityTab from './StationarityTab';
import ErgodicityTab from './ErgodicityTab';
import AutocorrelationPropertiesTab from './AutocorrelationPropertiesTab';
import GaussianProcessTab from './GaussianProcessTab';
import { RefreshCw } from 'lucide-react';
import { OpenEEUnderlineTabs } from '../../../WorkbenchChrome';

interface Props {
  isRunning?: boolean;
  simSpeed?: string;
  resetCount?: number;
  onSaveToast?: (msg: string) => void;
}

export type LabTabId =
  | 'generator'
  | 'statistics'
  | 'correlation'
  | 'stationarity'
  | 'ergodicity'
  | 'properties'
  | 'gaussian';

const TABS: { id: LabTabId; label: string }[] = [
  { id: 'generator', label: 'Process Generator' },
  { id: 'statistics', label: 'Ensemble & PDFs' },
  { id: 'correlation', label: 'Correlation & Covariance' },
  { id: 'stationarity', label: 'Stationarity (SSS/WSS)' },
  { id: 'ergodicity', label: 'Ergodicity & Slutsky' },
  { id: 'properties', label: 'Properties & PSD Checker' },
  { id: 'gaussian', label: 'Gaussian Processes' },
];

export default function RandomProcessesWorkbench({
  isRunning = true,
  simSpeed = '1x',
  resetCount = 0,
  onSaveToast,
}: Props) {
  const [activeTab, setActiveTab] = useState<LabTabId>('generator');
  const [processType, setProcessType] = useState<ProcessType>('sinusoid');
  const [seedTrigger, setSeedTrigger] = useState<number>(0);
  const [selectedRealizationIdx, setSelectedRealizationIdx] = useState<number>(0);

  // Parse speed factor e.g. '0.5x' -> 0.5, '2x' -> 2
  const speedMultiplier = useMemo(() => {
    return parseFloat(simSpeed.replace('x', '')) || 1.0;
  }, [simSpeed]);

  // Model parameters
  const [params, setParams] = useState<ProcessParams>({
    duration: 8,
    numSteps: 150,
    numRealizations: 25,
    sinusoidAmp: 2.0,
    sinusoidFreq: 0.8,
    sinusoidRandomAmp: false,
    bitPeriod: 0.8,
    bitAmp: 1.5,
    gpVariance: 1.5,
    gpLengthScale: 0.9,
    whiteNoiseVariance: 1.0,
    wienerDrift: 0.0,
    wienerDiffusion: 0.8,
    poissonRate: 4,
    shotDecay: 0.6,
    markovP01: 0.25,
    markovP10: 0.35,
    markovStates: 2,
    arPhi1: 0.75,
    arPhi2: -0.2,
    maTheta1: 0.6,
    armaType: 'ar1',
  });

  const handleReseed = useCallback(() => {
    setSeedTrigger((prev) => prev + 1);
    if (onSaveToast) onSaveToast('New ensemble generated');
  }, [onSaveToast]);

  // When reset button is pressed in the header
  useEffect(() => {
    if (resetCount > 0) {
      setSeedTrigger((p) => p + 1);
      setSelectedRealizationIdx(0);
    }
  }, [resetCount]);

  // Generate ensemble
  const ensembleData = useMemo(() => {
    return generateProcessEnsemble(processType, params, seedTrigger);
  }, [processType, params, seedTrigger]);

  return (
    <div className="space-y-4 max-w-full overflow-x-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 flex-1">
          <OpenEEUnderlineTabs
            tabs={TABS}
            activeTab={activeTab}
            onChange={setActiveTab}
            ariaLabel="Random Processes views"
          />
        </div>
        <button
          type="button"
          onClick={handleReseed}
          className="openee-ctl-btn shrink-0"
          title="Generate a fresh stochastic realization ensemble"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>New Ensemble</span>
        </button>
      </div>

      {/* Active Tab Content Area */}
      <div className="transition-opacity duration-200 max-w-full overflow-x-hidden">
        {activeTab === 'generator' && (
          <ProcessGeneratorTab
            processType={processType}
            setProcessType={setProcessType}
            params={params}
            setParams={setParams}
            data={ensembleData}
            onReseed={handleReseed}
            selectedRealizationIdx={selectedRealizationIdx}
            setSelectedRealizationIdx={setSelectedRealizationIdx}
            isRunning={isRunning}
            speedMultiplier={speedMultiplier}
          />
        )}

        {activeTab === 'statistics' && (
          <EnsembleStatisticsTab
            data={ensembleData}
            processType={processType}
            params={params}
            isRunning={isRunning}
            speedMultiplier={speedMultiplier}
          />
        )}

        {activeTab === 'correlation' && (
          <CorrelationTab
            data={ensembleData}
            processType={processType}
            params={params}
            isRunning={isRunning}
            speedMultiplier={speedMultiplier}
          />
        )}

        {activeTab === 'stationarity' && (
          <StationarityTab
            data={ensembleData}
            processType={processType}
            params={params}
            setProcessType={setProcessType}
          />
        )}

        {activeTab === 'ergodicity' && (
          <ErgodicityTab
            data={ensembleData}
            processType={processType}
            params={params}
            setProcessType={setProcessType}
            selectedRealizationIdx={selectedRealizationIdx}
            isRunning={isRunning}
            speedMultiplier={speedMultiplier}
          />
        )}

        {activeTab === 'properties' && (
          <AutocorrelationPropertiesTab
            data={ensembleData}
            processType={processType}
            params={params}
          />
        )}

        {activeTab === 'gaussian' && (
          <GaussianProcessTab
            data={ensembleData}
            processType={processType}
            params={params}
            setProcessType={setProcessType}
          />
        )}
      </div>
    </div>
  );
}
