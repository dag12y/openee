import { Simulation } from "eecircuit-engine";
import {
  buildSnapshotAtTime,
  compileCircuitToAcSpice,
  compileCircuitToSpice,
  computeTransientSpectrum,
  extractAcBodeMetrics,
  extractSolvedData,
  getSteadyWindowBounds,
  sampleSeriesAt,
  type CompiledNetlist,
  type SolvedSimulationData,
} from "./netlist";
import type {
  CircuitComponent,
  CircuitWire,
  ScopeSample,
  SolverSnapshot,
  SpectralAnalysisResult,
  WorkerCommand,
} from "./types";

let sim: Simulation | null = null;
let initPromise: Promise<void> | null = null;

let currentComponents: CircuitComponent[] = [];
let currentWires: CircuitWire[] = [];
let running = true;
let simSpeed = 0.025; // 25 ms of circuit time per real second
let simTime = 0;

let latestCompiled: CompiledNetlist | null = null;
let latestSolved: SolvedSimulationData | null = null;
let scopeBuffer: ScopeSample[] = [];
const MAX_SCOPE_SAMPLES = 4000;

let solveInFlight = false;
let pendingSolve = false;
let pendingReset = false;
let pendingSpectral: {
  probeNet: string;
  refSourceId: string | null;
  windowFunction?: "hann" | "blackman" | "flattop" | "rect";
} | null = null;

async function ensureSpice(): Promise<Simulation> {
  if (!sim) {
    sim = new Simulation();
    initPromise = sim.start();
  }
  await initPromise;
  return sim;
}

function isSteadyPeriodicAc(compiled: CompiledNetlist, comps: readonly CircuitComponent[]): boolean {
  if (!compiled.isAc) return false;
  return !comps.some(c => c.type === "noise_source" || c.type === "fuse");
}

function mapPeriodicEvalTime(
  solved: SolvedSimulationData,
  comps: readonly CircuitComponent[],
  t: number,
): number {
  const times = solved.times;
  const tEnd = times[times.length - 1] ?? 0;
  if (tEnd <= 0) return 0;
  if (isSteadyPeriodicAc(solved.compiled, comps)) {
    const { tStart, tEnd: wEnd } = getSteadyWindowBounds(solved.compiled, times);
    const pSpan = wEnd - tStart;
    if (pSpan > 1e-9) {
      const offset = (((t - tStart) % pSpan) + pSpan) % pSpan;
      return tStart + offset;
    }
  }
  const hasFuse = comps.some(c => c.type === "fuse");
  if (!solved.compiled.isAc || hasFuse) {
    return Math.min(tEnd, Math.max(0, t));
  }
  return ((t % tEnd) + tEnd) % tEnd;
}

function buildSteadyPeriodicScopeBuffer(solved: SolvedSimulationData): ScopeSample[] {
  const osc = solved.compiled.oscilloscope;
  if (solved.singular || !osc || solved.times.length < 4) return [];

  const times = solved.times;
  const gndArr = solved.netVoltages[osc.gndNet];
  const ch1Arr = osc.ch1Net ? solved.netVoltages[osc.ch1Net] : undefined;
  const ch2Arr = osc.ch2Net ? solved.netVoltages[osc.ch2Net] : undefined;

  const { tStart, tEnd } = getSteadyWindowBounds(solved.compiled, times);
  const steadySpan = Math.max(1e-8, tEnd - tStart);

  // Sample densely across the exact integer-period steady-state window [tStart, tEnd]
  // with zero startup transient and zero wrap discontinuities.
  const nSamples = MAX_SCOPE_SAMPLES;
  const out: ScopeSample[] = new Array(nSamples);
  for (let i = 0; i < nSamples; i++) {
    const t = tStart + (steadySpan * i) / (nSamples - 1);
    const vGnd = gndArr ? sampleSeriesAt(times, gndArr, t) : 0;
    const v1 = ch1Arr ? sampleSeriesAt(times, ch1Arr, t) - vGnd : 0;
    const v2 = ch2Arr ? sampleSeriesAt(times, ch2Arr, t) - vGnd : 0;
    out[i] = { t, ch1: v1, ch2: v2 };
  }
  return out;
}

function appendScopeSamples(fromTime: number, toTime: number, maxSubSteps = 400) {
  if (!latestSolved || latestSolved.singular || !latestSolved.compiled.oscilloscope) return;
  const osc = latestSolved.compiled.oscilloscope;
  const times = latestSolved.times;
  const gndArr = latestSolved.netVoltages[osc.gndNet];
  const ch1Arr = osc.ch1Net ? latestSolved.netVoltages[osc.ch1Net] : undefined;
  const ch2Arr = osc.ch2Net ? latestSolved.netVoltages[osc.ch2Net] : undefined;

  const span = Math.max(0, toTime - fromTime);
  const minDt = Math.max(1e-7, latestSolved.compiled.tStep);
  const subSteps = span <= 0
    ? 1
    : Math.min(maxSubSteps, Math.max(12, Math.ceil(span / minDt)));
  for (let i = 1; i <= subSteps; i++) {
    const t = fromTime + (span * i) / subSteps;
    const tEval = mapPeriodicEvalTime(latestSolved, currentComponents, t);
    const vGnd = gndArr ? sampleSeriesAt(times, gndArr, tEval) : 0;
    const v1 = ch1Arr ? sampleSeriesAt(times, ch1Arr, tEval) - vGnd : 0;
    const v2 = ch2Arr ? sampleSeriesAt(times, ch2Arr, tEval) - vGnd : 0;
    scopeBuffer.push({ t, ch1: v1, ch2: v2 });
  }
  if (scopeBuffer.length > MAX_SCOPE_SAMPLES) {
    scopeBuffer = scopeBuffer.slice(scopeBuffer.length - MAX_SCOPE_SAMPLES);
  }
}

function postInvalidSnapshot(compiled: CompiledNetlist, clearScope = false) {
  const snapshot: SolverSnapshot = {
    simTime,
    nodeVoltages: {},
    pinNetMap: compiled.pinNetMap,
    componentCurrents: {},
    componentPower: {},
    ledBrightness: {},
    voltmeters: [],
    ammeters: [],
    wattmeters: [],
    freqMeters: [],
    relayStates: {},
    blownFuses: {},
    hasOscilloscope: Boolean(compiled.oscilloscope),
    scopeSamples: clearScope ? [] : scopeBuffer,
    diagnostics: compiled.diagnostics,
    netCount: compiled.netCount,
    singular: true,
  };
  self.postMessage({ type: "snapshot", snapshot, clearScope });
}

function publishFrame(clearScope = false) {
  if (!latestCompiled) return;
  if (!latestCompiled.canSimulate || !latestSolved || latestSolved.singular) {
    if (latestSolved?.singular) {
      const snapshot = buildSnapshotAtTime(latestSolved, currentComponents, simTime, []);
      self.postMessage({ type: "snapshot", snapshot, clearScope: true });
    } else {
      postInvalidSnapshot(latestCompiled, clearScope);
    }
    return;
  }
  const snapshot = buildSnapshotAtTime(latestSolved, currentComponents, simTime, scopeBuffer);
  self.postMessage({ type: "snapshot", snapshot, clearScope });
}

async function executeSpectralPass(req: {
  probeNet: string;
  refSourceId: string | null;
  windowFunction?: "hann" | "blackman" | "flattop" | "rect";
}) {
  const comps = currentComponents;
  const wires = currentWires;

  const fftStats =
    latestSolved && !latestSolved.singular
      ? computeTransientSpectrum(
          latestSolved.times,
          latestSolved.netVoltages,
          req.probeNet,
          req.windowFunction ?? "hann",
          getSteadyWindowBounds(latestSolved.compiled, latestSolved.times),
          {
            isPeriodicSteady: isSteadyPeriodicAc(latestSolved.compiled, comps),
            maxSignalFreqHz: latestSolved.compiled.maxAcFreq,
          },
        )
      : {
          fftBins: [],
          nyquistHz: 0,
          peakFftFreqHz: null,
          peakFftDbv: null,
          noiseFloorDbv: null,
          snrDb: null,
          sinadDb: null,
          sfdrDb: null,
          enob: null,
          thdPercent: null,
          harmonics: [],
          windowFunction: req.windowFunction ?? "hann",
        };

  const compiledAc = compileCircuitToAcSpice(comps, wires, req.refSourceId);
  if (!compiledAc.canAnalyzeAc) {
    const result: SpectralAnalysisResult = {
      probeNet: req.probeNet,
      refSourceId: compiledAc.refSourceId,
      bode: [],
      dcGainDb: null,
      f3dbHz: null,
      peakBodeFreqHz: null,
      peakBodeDb: null,
      ...fftStats,
      error: compiledAc.error,
    };
    self.postMessage({ type: "spectral", result });
    return;
  }

  try {
    const engine = await ensureSpice();
    engine.setNetList(compiledAc.netlist);
    const acRes = await engine.runSim();
    const acMetrics = extractAcBodeMetrics(acRes, req.probeNet, compiledAc.refNet);
    const result: SpectralAnalysisResult = {
      probeNet: req.probeNet,
      refSourceId: compiledAc.refSourceId,
      ...acMetrics,
      ...fftStats,
    };
    self.postMessage({ type: "spectral", result });
  } catch (err) {
    const result: SpectralAnalysisResult = {
      probeNet: req.probeNet,
      refSourceId: compiledAc.refSourceId,
      bode: [],
      dcGainDb: null,
      f3dbHz: null,
      peakBodeFreqHz: null,
      peakBodeDb: null,
      ...fftStats,
      error: err instanceof Error ? err.message : "AC sweep failed.",
    };
    self.postMessage({ type: "spectral", result });
  }
}

async function processWorkerQueue() {
  if (solveInFlight) return;
  solveInFlight = true;
  try {
    while (pendingSolve || pendingSpectral) {
      if (pendingSolve) {
        pendingSolve = false;
        const shouldReset = pendingReset;
        pendingReset = false;

        const comps = currentComponents;
        const wires = currentWires;
        const compiled = compileCircuitToSpice(comps, wires);
        latestCompiled = compiled;

        if (!compiled.canSimulate) {
          latestSolved = null;
          if (shouldReset) {
            simTime = 0;
            scopeBuffer = [];
          }
          postInvalidSnapshot(compiled, shouldReset);
          continue;
        }

        const engine = await ensureSpice();
        engine.setNetList(compiled.netlist);
        const res = await engine.runSim();
        const errs = engine.getError();
        latestSolved = extractSolvedData(compiled, res, errs);

        const steadyPeriodic = isSteadyPeriodicAc(compiled, comps);
        if (steadyPeriodic) {
          if (shouldReset) {
            const { tStart } = getSteadyWindowBounds(compiled, latestSolved.times);
            simTime = tStart;
          }
          scopeBuffer = compiled.oscilloscope && !latestSolved.singular
            ? buildSteadyPeriodicScopeBuffer(latestSolved)
            : [];
        } else if (shouldReset || !compiled.oscilloscope) {
          simTime = 0;
          scopeBuffer = [];
          if (compiled.oscilloscope && !latestSolved.singular) {
            const tEnd = latestSolved.times[latestSolved.times.length - 1] ?? 0.05;
            const preWindow = Math.min(Math.max(0.02, tEnd), 0.15);
            appendScopeSamples(0, preWindow, 2400);
            simTime = preWindow;
          }
        } else if (!latestSolved.singular) {
          appendScopeSamples(Math.max(0, simTime - compiled.tStep), simTime);
        }

        publishFrame(shouldReset || steadyPeriodic);
      } else if (pendingSpectral) {
        const req = pendingSpectral;
        pendingSpectral = null;
        await executeSpectralPass(req);
      }
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : "ngspice WASM execution failed.";
    if (latestCompiled) {
      postInvalidSnapshot({
        ...latestCompiled,
        canSimulate: false,
        diagnostics: [
          ...latestCompiled.diagnostics,
          { severity: "error", code: "ngspice.runtime", message: msg },
        ],
      });
    }
  } finally {
    solveInFlight = false;
  }
}

let lastTickMs = performance.now();
setInterval(() => {
  const now = performance.now();
  const realDt = Math.min(0.08, Math.max(0.005, (now - lastTickMs) / 1000));
  lastTickMs = now;
  if (!running || !latestSolved || latestSolved.singular || !latestCompiled?.canSimulate) return;

  const prevTime = simTime;
  simTime += realDt * simSpeed;
  if (!isSteadyPeriodicAc(latestCompiled, currentComponents)) {
    appendScopeSamples(prevTime, simTime);
  }
  publishFrame(false);
}, 32);

self.onmessage = (event: MessageEvent<WorkerCommand>) => {
  const cmd = event.data;
  switch (cmd.type) {
    case "setCircuit":
      currentComponents = cmd.components;
      currentWires = cmd.wires;
      if (cmd.resetState) pendingReset = true;
      pendingSolve = true;
      void processWorkerQueue();
      break;
    case "setRunning":
      running = cmd.running;
      lastTickMs = performance.now();
      break;
    case "setSpeed":
      simSpeed = Math.max(0.0005, Math.min(1, cmd.simSecondsPerRealSecond));
      break;
    case "stepOnce":
      if (latestSolved && !latestSolved.singular && latestCompiled?.canSimulate) {
        const prev = simTime;
        const stepDelta = Math.max(latestCompiled.tStep * 4, simSpeed * 0.04);
        simTime += stepDelta;
        if (!isSteadyPeriodicAc(latestCompiled, currentComponents)) {
          appendScopeSamples(prev, simTime);
        }
        publishFrame(false);
      }
      break;
    case "reset":
      pendingReset = true;
      pendingSolve = true;
      void processWorkerQueue();
      break;
    case "runSpectralAnalysis":
      pendingSpectral = {
        probeNet: cmd.probeNet,
        refSourceId: cmd.refSourceId ?? null,
        windowFunction: cmd.windowFunction ?? "hann",
      };
      void processWorkerQueue();
      break;
  }
};
