import React, { Suspense, lazy, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";

import { OpenEELabChrome, OpenEEUnderlineTabs } from "./WorkbenchChrome";
import KatexMath from "./sigsys/components/common/KatexMath";

// Bundle 1 (SigSys Simulator — Chapter 1 & Transforms/Probability/Random/PSD)
const SignalsEulerWorkbench = lazy(() => import("./sigsys/components/SignalsEuler/SignalsEulerWorkbench"));
const LTISystemsWorkbench = lazy(() => import("./sigsys/components/LTISystems/LTISystemsWorkbench"));
const FourierTransformsWorkbench = lazy(() => import("./sigsys/components/FourierTransforms/FourierTransformsWorkbench"));
const FourierFiltersWorkbench = lazy(() => import("./sigsys/components/FourierFilters/FourierFiltersWorkbench"));
const ProbabilityRVWorkbench = lazy(() => import("./sigsys/components/ProbabilityRV/ProbabilityRVWorkbench"));
const RandomProcessesWorkbench = lazy(() => import("./sigsys/components/RandomProcesses/RandomProcessesWorkbench"));
const PSDNoiseWorkbench = lazy(() => import("./sigsys/components/PSDNoise/PSDNoiseWorkbench"));

// Bundle 2 (ModuLab — Chapter 2 Communications, Analog/Digital/Pulse/Tools)
import { SimulationProvider, useSimulation } from "./modulab/context/SimulationContext";
import { AudioLabProvider } from "./modulab/context/AudioLabContext";
const ExperimentBenchView = lazy(() =>
  import("./modulab/views/studio/ExperimentBenchView").then(m => ({ default: m.ExperimentBenchView })),
);
const ComparisonStudioView = lazy(() =>
  import("./modulab/views/studio/ComparisonStudioView").then(m => ({ default: m.ComparisonStudioView })),
);
const TheoryStudioView = lazy(() =>
  import("./modulab/views/studio/TheoryStudioView").then(m => ({ default: m.TheoryStudioView })),
);
const AnalogLabView = lazy(() =>
  import("./modulab/views/AnalogLabView").then(m => ({ default: m.AnalogLabView })),
);
const DigitalLabView = lazy(() =>
  import("./modulab/views/DigitalLabView").then(m => ({ default: m.DigitalLabView })),
);
const PulseLabView = lazy(() =>
  import("./modulab/views/PulseLabView").then(m => ({ default: m.PulseLabView })),
);
const DemodulationLabView = lazy(() =>
  import("./modulab/views/DemodulationLabView").then(m => ({ default: m.DemodulationLabView })),
);
const ChannelNoiseLabView = lazy(() =>
  import("./modulab/views/ChannelNoiseLabView").then(m => ({ default: m.ChannelNoiseLabView })),
);
const SignalGeneratorView = lazy(() =>
  import("./modulab/views/SignalGeneratorView").then(m => ({ default: m.SignalGeneratorView })),
);
const SignalAnalysisView = lazy(() =>
  import("./modulab/views/SignalAnalysisView").then(m => ({ default: m.SignalAnalysisView })),
);
const NoisePerformanceWorkbench = lazy(() =>
  import("./modulab/views/NoisePerformanceWorkbench").then(m => ({ default: m.NoisePerformanceWorkbench })),
);
const DigitalConversionWorkbench = lazy(() =>
  import("./modulab/views/DigitalConversionWorkbench").then(m => ({ default: m.DigitalConversionWorkbench })),
);
const CommWorldView = lazy(() =>
  import("./commworld/CommWorldView").then(m => ({ default: m.CommWorldView })),
);
import { buildCircuitSandboxHref } from "./circuit-redirect";

function mountReact(rootEl: HTMLElement, element: React.ReactNode): () => void {
  const host = document.createElement("div");
  host.className = "openee-react-host";
  rootEl.append(host);
  const reactRoot = createRoot(host);
  reactRoot.render(
    <Suspense fallback={<div className="openee-loading-lab">Loading laboratory…</div>}>
      {element}
    </Suspense>,
  );
  return () => {
    reactRoot.unmount();
    host.remove();
  };
}

const SIGSYS_SPEEDS = [
  { value: "0.5x", label: "0.5x" },
  { value: "1x", label: "1x" },
  { value: "2x", label: "2x" },
] as const;

const SigSysLabShell: React.FC<{
  slug: string;
  eyebrow: string;
  title: string;
  lede: string;
  explanationTitle?: string;
  explanationContent?: React.ReactNode;
  showPlayback?: boolean;
  render: (props: {
    isRunning: boolean;
    simSpeed: string;
    resetCount: number;
    onSaveToast: (msg: string) => void;
  }) => React.ReactNode;
}> = ({
  slug,
  eyebrow,
  title,
  lede,
  explanationTitle,
  explanationContent,
  showPlayback = true,
  render,
}) => {
  const [isRunning, setIsRunning] = useState(true);
  const [simSpeed, setSimSpeed] = useState<string>("1x");
  const [resetCount, setResetCount] = useState(0);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3000);
    return () => window.clearTimeout(t);
  }, [toast]);

  return (
    <OpenEELabChrome
      slug={slug}
      eyebrow={eyebrow}
      title={title}
      lede={lede}
      {...(explanationTitle ? { explanationTitle } : {})}
      {...(explanationContent ? { explanationContent } : {})}
      {...(toast ? { toast } : {})}
      {...(showPlayback
        ? {
            playback: {
              isPlaying: isRunning,
              onTogglePlay: () => setIsRunning(r => !r),
              playingLabel: "Running",
              pausedLabel: "Paused",
              speeds: SIGSYS_SPEEDS,
              activeSpeed: simSpeed,
              onSelectSpeed: sp => setSimSpeed(String(sp)),
              onReset: () => setResetCount(c => c + 1),
            },
          }
        : {})}
    >
      {render({
        isRunning,
        simSpeed,
        resetCount,
        onSaveToast: (msg: string) => setToast(msg),
      })}
    </OpenEELabChrome>
  );
};

const MODULAB_SPEEDS = [
  { value: 0.25, label: "0.25x" },
  { value: 0.5, label: "0.5x" },
  { value: 1, label: "1x" },
  { value: 2, label: "2x" },
] as const;

const ModuLabInner: React.FC<{
  slug: string;
  eyebrow: string;
  title: string;
  lede: string;
  circuitHref?: string;
  explanationTitle?: string;
  explanationContent?: React.ReactNode;
  children: (resetKey: number) => React.ReactNode;
}> = ({
  slug,
  eyebrow,
  title,
  lede,
  circuitHref,
  explanationTitle,
  explanationContent,
  children,
}) => {
  const { isSimulating, toggleSimulation, simulationSpeed, setSimulationSpeed } = useSimulation();
  const [resetKey, setResetKey] = useState(0);

  return (
    <OpenEELabChrome
      slug={slug}
      eyebrow={eyebrow}
      title={title}
      lede={lede}
      {...(circuitHref ? { circuitHref } : {})}
      {...(explanationTitle ? { explanationTitle } : {})}
      {...(explanationContent ? { explanationContent } : {})}
      playback={{
        isPlaying: isSimulating,
        onTogglePlay: toggleSimulation,
        playingLabel: "Live",
        pausedLabel: "Paused",
        speeds: MODULAB_SPEEDS,
        activeSpeed: simulationSpeed,
        onSelectSpeed: sp => setSimulationSpeed(Number(sp)),
        onReset: () => setResetKey(k => k + 1),
      }}
    >
      {children(resetKey)}
    </OpenEELabChrome>
  );
};

const ModuLabShell: React.FC<{
  slug: string;
  eyebrow: string;
  title: string;
  lede: string;
  circuitHref?: string;
  explanationTitle?: string;
  explanationContent?: React.ReactNode;
  children: (resetKey: number) => React.ReactNode;
}> = props => (
  <SimulationProvider>
    <AudioLabProvider>
      <ModuLabInner {...props} />
    </AudioLabProvider>
  </SimulationProvider>
);

/* ---------- Chapter 1 Mounts ---------- */

export function mountSignalsLab(rootEl: HTMLElement): () => void {
  return mountReact(
    rootEl,
    <SigSysLabShell
      slug="signals"
      eyebrow="Chapter 1 · Signals"
      title="Signals & Euler Identity"
      lede="Explore rotating complex exponentials, 3D Euler helices, conjugate pairs, and sinusoidal synthesis."
      explanationTitle="Euler identity & rotating phasors"
      explanationContent={
        <p>
          A real sinusoid decomposes into two counter-rotating unit phasors via{" "}
          <code>cos(wt) = 0.5 * (e^(jwt) + e^(-jwt))</code>, whose imaginary components cancel on
          the real axis while summing coherently along Re(z).
        </p>
      }
      render={props => <SignalsEulerWorkbench {...props} />}
    />,
  );
}

export function mountLtiLab(rootEl: HTMLElement): () => void {
  return mountReact(
    rootEl,
    <SigSysLabShell
      slug="lti"
      eyebrow="Chapter 1 · Systems"
      title="LTI Systems & Convolution"
      lede="Step through folding, time-shifting, product overlap, and output accumulation in continuous, discrete, and 3D views."
      showPlayback={false}
      explanationTitle="Rigorous Mathematical Formulations & Theorems: LTI Systems"
      explanationContent={
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          <div className="p-3.5 rounded-xl bg-[var(--raised)] border border-[var(--border)] space-y-1.5 flex flex-col justify-between">
            <div>
              <span className="text-[10px] font-mono font-bold text-[var(--muted)] uppercase tracking-wider block mb-1">
                1. Continuous Convolution Integral
              </span>
              <div className="bg-[var(--panel)] p-2.5 rounded-lg border border-[var(--border)] overflow-x-auto text-xs">
                <KatexMath math="y(t) = (x * h)(t) = \int_{-\infty}^\infty x(\tau) h(t - \tau) d\tau" block />
              </div>
            </div>
            <p className="text-[11px] text-[var(--muted)] leading-relaxed pt-1">
              Superposition of infinitesimal impulse responses weighted by continuous input strength <KatexMath math="x(\tau)d\tau" />.
            </p>
          </div>

          <div className="p-3.5 rounded-xl bg-[var(--raised)] border border-[var(--border)] space-y-1.5 flex flex-col justify-between">
            <div>
              <span className="text-[10px] font-mono font-bold text-[var(--muted)] uppercase tracking-wider block mb-1">
                2. Discrete Convolution Sum
              </span>
              <div className="bg-[var(--panel)] p-2.5 rounded-lg border border-[var(--border)] overflow-x-auto text-xs">
                <KatexMath math="y[n] = (x * h)[n] = \sum_{k=-\infty}^\infty x[k] h[n - k]" block />
              </div>
            </div>
            <p className="text-[11px] text-[var(--muted)] leading-relaxed pt-1">
              Weighted accumulation of shifted discrete impulse responses <KatexMath math="h[n - k]" />.
            </p>
          </div>

          <div className="p-3.5 rounded-xl bg-[var(--raised)] border border-[var(--border)] space-y-1.5 flex flex-col justify-between">
            <div>
              <span className="text-[10px] font-mono font-bold text-[var(--muted)] uppercase tracking-wider block mb-1">
                3. Dirac Delta Sifting Property
              </span>
              <div className="bg-[var(--panel)] p-2.5 rounded-lg border border-[var(--border)] overflow-x-auto text-xs">
                <KatexMath math="\int_{-\infty}^\infty x(\tau) \delta(t - \tau) d\tau = x(t)" block />
              </div>
            </div>
            <p className="text-[11px] text-[var(--muted)] leading-relaxed pt-1">
              The Dirac impulse acts as the convolution identity element: <KatexMath math="x(t) * \delta(t) = x(t)" />.
            </p>
          </div>

          <div className="p-3.5 rounded-xl bg-[var(--raised)] border border-[var(--border)] space-y-1.5 flex flex-col justify-between">
            <div>
              <span className="text-[10px] font-mono font-bold text-[var(--muted)] uppercase tracking-wider block mb-1">
                4. LTI Algebraic Properties
              </span>
              <div className="bg-[var(--panel)] p-2.5 rounded-lg border border-[var(--border)] overflow-x-auto text-xs space-y-1">
                <KatexMath math="x * h = h * x \quad (\text{Commutative})" block />
                <KatexMath math="(x * h_1) * h_2 = x * (h_1 * h_2) \quad (\text{Associative})" block />
              </div>
            </div>
            <p className="text-[11px] text-[var(--muted)] leading-relaxed pt-1">
              Cascade system order does not alter the overall composite impulse response.
            </p>
          </div>

          <div className="p-3.5 rounded-xl bg-[var(--raised)] border border-[var(--border)] space-y-1.5 flex flex-col justify-between">
            <div>
              <span className="text-[10px] font-mono font-bold text-[var(--muted)] uppercase tracking-wider block mb-1">
                5. BIBO Stability Criterion
              </span>
              <div className="bg-[var(--panel)] p-2.5 rounded-lg border border-[var(--border)] overflow-x-auto text-xs">
                <KatexMath math="\text{BIBO Stable} \iff \int_{-\infty}^\infty |h(t)| dt < \infty" block />
              </div>
            </div>
            <p className="text-[11px] text-[var(--muted)] leading-relaxed pt-1">
              A continuous LTI system is bounded-input bounded-output stable if and only if its impulse response is absolutely integrable.
            </p>
          </div>

          <div className="p-3.5 rounded-xl bg-[var(--raised)] border border-[var(--border)] space-y-1.5 flex flex-col justify-between">
            <div>
              <span className="text-[10px] font-mono font-bold text-[var(--muted)] uppercase tracking-wider block mb-1">
                6. Convolution Theorem (Fourier Mapping)
              </span>
              <div className="bg-[var(--panel)] p-2.5 rounded-lg border border-[var(--border)] overflow-x-auto text-xs">
                <KatexMath math="y(t) = x(t) * h(t) \;\longleftrightarrow\; Y(j\omega) = X(j\omega) \cdot H(j\omega)" block />
              </div>
            </div>
            <p className="text-[11px] text-[var(--muted)] leading-relaxed pt-1">
              Convolution in time maps to pointwise multiplication in frequency, defining the system transfer function <KatexMath math="H(j\omega)" />.
            </p>
          </div>
        </div>
      }
      render={props => <LTISystemsWorkbench {...props} />}
    />,
  );
}

export function mountFourierTransformLab(rootEl: HTMLElement): () => void {
  return mountReact(
    rootEl,
    <SigSysLabShell
      slug="fourier-transform"
      eyebrow="Chapter 1 · Transforms"
      title="Fourier Transform & Spectral Filters"
      lede="Inspect complex CTFT/DTFT spectra, energy spectral density, 3D transform surfaces, and standard transform pairs."
      explanationTitle="Time-frequency duality & Parseval energy"
      explanationContent={
        <p>
          Compressing a pulse in time widens its main spectral lobe inversely (<code>BW ~ 1 / T</code>
          ), while total signal energy in time equals the integrated energy spectral density{" "}
          <code>|X(f)|^2</code> in frequency.
        </p>
      }
      render={props => <FourierFiltersWorkbench {...props} />}
    />,
  );
}

export function mountLaplaceZLab(rootEl: HTMLElement): () => void {
  return mountReact(
    rootEl,
    <SigSysLabShell
      slug="laplace-z"
      eyebrow="Chapter 1 · s/z-Plane"
      title="Laplace & Z-Transforms"
      lede="Analyze pole-zero constellations, regions of convergence, and frequency-response evaluation on the jw-axis and unit circle."
      explanationTitle="BIBO stability & ROC geometry"
      explanationContent={
        <p>
          A causal LTI system is BIBO stable when its Region of Convergence contains the stability
          boundary: all poles strictly in the left half s-plane (<code>Re(s) &lt; 0</code>) or
          strictly inside the unit circle (<code>|z| &lt; 1</code>).
        </p>
      }
      render={props => (
        <FourierTransformsWorkbench
          {...props}
          initialTab="laplace-transform"
          allowedTabs={["laplace-transform", "z-transform"]}
        />
      )}
    />,
  );
}

export function mountProbabilityLab(rootEl: HTMLElement): () => void {
  return mountReact(
    rootEl,
    <SigSysLabShell
      slug="probability"
      eyebrow="Chapter 1 · Probability"
      title="Probability & Random Variables"
      lede="Simulate Bayesian inference, discrete PMFs, continuous PDFs, Jacobian nonlinear maps, Central Limit convergence, and 3D joint Gaussians."
      explanationTitle="Distributions & transformations"
      explanationContent={
        <p>
          When mapping a random variable through <code>y = g(x)</code>, probability mass conservation
          scales the output density by <code>|dx/dy|</code>; summing independent variables convolves
          their densities toward a Gaussian limit.
        </p>
      }
      render={props => <ProbabilityRVWorkbench {...props} />}
    />,
  );
}

export function mountRandomProcessesLab(rootEl: HTMLElement): () => void {
  return mountReact(
    rootEl,
    <SigSysLabShell
      slug="random-processes"
      eyebrow="Chapter 1 · Stochastic"
      title="Random Processes & Autocorrelation"
      lede="Sample ensemble realizations across time, test WSS/SSS stationarity and ergodicity, and track autocorrelation decay."
      explanationTitle="Ensemble vs. time averages"
      explanationContent={
        <p>
          A process is wide-sense stationary when its ensemble mean is constant and autocorrelation{" "}
          <code>R_X(t_1, t_2)</code> depends only on lag <code>tau = t_2 - t_1</code>; ergodicity
          further ensures a single long realization recovers ensemble moments.
        </p>
      }
      render={props => <RandomProcessesWorkbench {...props} />}
    />,
  );
}

export function mountSpectralNoiseLab(rootEl: HTMLElement): () => void {
  return mountReact(
    rootEl,
    <SigSysLabShell
      slug="spectral-noise"
      eyebrow="Chapter 1 · Noise"
      title="Spectral Analysis & AWGN Filtering"
      lede="Connect autocorrelation and power spectral density via Wiener-Khinchin, shape white noise through LTI filters, and measure SNR."
      explanationTitle="Wiener-Khinchin & output PSD"
      explanationContent={
        <p>
          Passing wide-sense stationary noise with PSD <code>S_XX(f)</code> through a filter{" "}
          <code>H(f)</code> produces output PSD <code>S_YY(f) = |H(f)|^2 S_XX(f)</code>, concentrating
          white noise power inside the filter passband.
        </p>
      }
      render={props => <PSDNoiseWorkbench {...props} />}
    />,
  );
}

/* ---------- Chapter 2 & Communications Mounts ---------- */

export function mountDsbScLab(rootEl: HTMLElement): () => void {
  return mountReact(
    rootEl,
    <ModuLabShell
      slug="dsb-sc"
      eyebrow="Chapter 2 · Suppressed Carrier"
      title="DSB-SC Modulation & Costas Recovery"
      lede="Suppress the carrier for 100% sideband power efficiency, then track LO phase error, quadrature null, and Costas I/Q synchronization."
      circuitHref={buildCircuitSandboxHref({ preset: "am-dsb-sc", fc: 10000, fm: 400 })}
      explanationTitle="Coherent detection & Costas loop"
      explanationContent={
        <p>
          Multiplier modulation <code>s(t) = A_c m(t) cos(2*pi*f_c t)</code> omits the carrier tone,
          requiring synchronous coherent multiplication at the receiver where phase offset{" "}
          <code>phi</code> scales output by <code>cos(phi)</code> and creates a null at 90 deg.
        </p>
      }
    >
      {resetKey => (
        <ExperimentBenchView
          activeTopic="dsb-sc"
          lockedTopic
          onSelectTopic={t => {
            window.location.hash = `#/labs/${t}`;
          }}
          resetKey={resetKey}
        />
      )}
    </ModuLabShell>,
  );
}

export function mountSsbLab(rootEl: HTMLElement): () => void {
  return mountReact(
    rootEl,
    <ModuLabShell
      slug="ssb"
      eyebrow="Chapter 2 · Single Sideband"
      title="Single-Sideband (SSB-SC)"
      lede="Halve RF bandwidth to W using Hilbert phase-shift cancellation or steep bandpass filtering while keeping 100% sideband power."
      circuitHref={buildCircuitSandboxHref({ preset: "ssb-filter", fc: 10000, fm: 1000, sideband: "USB" })}
      explanationTitle="Hilbert transform & sideband selection"
      explanationContent={
        <p>
          Combining in-phase modulation with quadrature Hilbert-transformed message{" "}
          <code>m_hat(t)</code> cancels either LSB (USB transmission) or USB (LSB transmission),
          cutting occupied spectrum from <code>2W</code> down to <code>W</code>.
        </p>
      }
    >
      {resetKey => (
        <ExperimentBenchView
          activeTopic="ssb"
          lockedTopic
          onSelectTopic={t => {
            window.location.hash = `#/labs/${t}`;
          }}
          resetKey={resetKey}
        />
      )}
    </ModuLabShell>,
  );
}

export function mountVsbLab(rootEl: HTMLElement): () => void {
  return mountReact(
    rootEl,
    <ModuLabShell
      slug="vsb"
      eyebrow="Chapter 2 · Vestigial Sideband"
      title="Vestigial Sideband (VSB)"
      lede="Shape one full sideband plus a Nyquist-complementary vestige for wideband signals with low-frequency content near DC."
      circuitHref={buildCircuitSandboxHref({ preset: "vsb-filter", fc: 10000, fm: 1000, vestige: 0.25 })}
      explanationTitle="Nyquist complementary symmetry"
      explanationContent={
        <p>
          Coherent VSB recovers <code>m(t)</code> without linear distortion whenever the shaping
          filter satisfies <code>H(f + f_c) + H(f - f_c) = 1</code> across the baseband passband{" "}
          <code>|f| &lt;= W</code>.
        </p>
      }
    >
      {resetKey => (
        <ExperimentBenchView
          activeTopic="vsb"
          lockedTopic
          onSelectTopic={t => {
            window.location.hash = `#/labs/${t}`;
          }}
          resetKey={resetKey}
        />
      )}
    </ModuLabShell>,
  );
}

const AmStudioOverviewWrapper: React.FC<{ resetKey: number }> = ({ resetKey }) => {
  const [sub, setSub] = useState<"comparison" | "motivation" | "theory">("comparison");
  const navigateToTopic = (topic: string) => {
    window.location.hash = `#/labs/${topic}`;
  };

  return (
    <div className="space-y-4">
      <OpenEEUnderlineTabs
        tabs={[
          { id: "comparison", label: "Comparison & Audio" },
          { id: "motivation", label: "Carrier Translation & FDM" },
          { id: "theory", label: "Equations & Power" },
        ]}
        activeTab={sub}
        onChange={setSub}
        ariaLabel="AM family comparison tabs"
      />

      {sub === "comparison" && <ComparisonStudioView onOpenExperiment={navigateToTopic} />}
      {sub === "motivation" && (
        <ExperimentBenchView
          activeTopic="motivation"
          lockedTopic
          onSelectTopic={navigateToTopic}
          resetKey={resetKey}
        />
      )}
      {sub === "theory" && <TheoryStudioView onOpenExperiment={navigateToTopic} />}
    </div>
  );
};

export function mountAmComparisonLab(rootEl: HTMLElement): () => void {
  return mountReact(
    rootEl,
    <ModuLabShell
      slug="am-comparison"
      eyebrow="Chapter 2 · Comparison & FDM"
      title="AM Family Studio & FDM"
      lede="Compare DSB-FC, DSB-SC, SSB-SC, and VSB side-by-side with multi-channel FDM multiplexing and analytical derivations."
      explanationTitle="AM modulation trade-offs"
      explanationContent={
        <p>
          DSB-FC trades power efficiency (max 33.3%) for simple diode-RC envelope detection; DSB-SC
          and SSB achieve 100% power efficiency with coherent receivers; VSB balances filter roll-off
          against bandwidth overhead.
        </p>
      }
    >
      {resetKey => <AmStudioOverviewWrapper resetKey={resetKey} />}
    </ModuLabShell>,
  );
}

const FmPmWrapper: React.FC = () => {
  const [circuitHref, setCircuitHref] = useState(() =>
    buildCircuitSandboxHref({ preset: "fm-varactor", fc: 10000, fm: 1000, df: 2500 }),
  );
  return (
    <ModuLabShell
      slug="fm-pm"
      eyebrow="Chapter 2 · Angle Modulation"
      title="FM & PM Angle Modulation"
      lede="Adjust frequency deviation, phase sensitivity, and Carson bandwidth, and inspect varactor VCO and slope/PLL demodulator schematics."
      circuitHref={circuitHref}
      explanationTitle="Carson's rule & angle modulation index"
      explanationContent={
        <p>
          Wideband FM occupies approximately <code>BW = 2 * (delta_f + f_m) = 2 f_m (1 + beta)</code>{" "}
          via Bessel sidebands while maintaining constant carrier envelope, trading extra RF bandwidth
          for strong noise immunity.
        </p>
      }
    >
      {() => (
        <AnalogLabView
          initialScheme="FM"
          allowedSchemes={["FM", "PM"]}
          onCircuitHrefChange={setCircuitHref}
        />
      )}
    </ModuLabShell>
  );
};

export function mountFmPmLab(rootEl: HTMLElement): () => void {
  return mountReact(rootEl, <FmPmWrapper />);
}

export function mountDigitalModLab(rootEl: HTMLElement): () => void {
  return mountReact(
    rootEl,
    <ModuLabShell
      slug="digital-modulation"
      eyebrow="Chapter 2 · Digital Links"
      title="Digital Modulation (ASK / FSK / PSK / QAM)"
      lede="Inspect carrier-keyed waveforms, I/Q constellation scatter under AWGN, eye openings, and bit-error rate performance."
      explanationTitle="Constellation geometry & Eb/N0"
      explanationContent={
        <p>
          Higher-order constellations (16-QAM, 64-QAM) pack more bits per symbol within fixed
          bandwidth, reducing minimum Euclidean distance between symbols and requiring higher{" "}
          <code>Eb/N0</code> for equivalent BER.
        </p>
      }
    >
      {() => <DigitalLabView initialScheme="QPSK" />}
    </ModuLabShell>,
  );
}

export function mountPulseModLab(rootEl: HTMLElement): () => void {
  return mountReact(
    rootEl,
    <ModuLabShell
      slug="pulse-modulation"
      eyebrow="Chapter 2 · Sampling & Coding"
      title="Pulse Modulation (PAM / PWM / PCM / DM)"
      lede="Observe Nyquist sampling vs. aliasing, pulse-width duty encoding, mu-law PCM quantization SQNR, and delta-modulation slope overload."
      explanationTitle="Sampling theorem & 6 dB/bit quantization rule"
      explanationContent={
        <p>
          Uniform PCM achieves <code>SQNR ~ 6.02 n + 1.76 dB</code> for full-scale sinusoids when
          sampling satisfies <code>f_s &gt; 2 f_m</code>; adding 1 bit per sample improves SQNR by ~6 dB.
        </p>
      }
    >
      {() => <PulseLabView />}
    </ModuLabShell>,
  );
}

const SignalChannelToolsWrapper: React.FC = () => {
  const [tab, setTab] = useState<"demod" | "channel" | "generator" | "analysis">("demod");
  return (
    <div className="space-y-4">
      <OpenEEUnderlineTabs
        tabs={[
          { id: "demod", label: "Receiver & Demodulation" },
          { id: "channel", label: "Channel & AWGN" },
          { id: "generator", label: "Signal Generator" },
          { id: "analysis", label: "FFT & Metrics Analyzer" },
        ]}
        activeTab={tab}
        onChange={setTab}
        ariaLabel="Systems bench instruments"
      />
      {tab === "demod" && <DemodulationLabView />}
      {tab === "channel" && <ChannelNoiseLabView />}
      {tab === "generator" && <SignalGeneratorView />}
      {tab === "analysis" && <SignalAnalysisView />}
    </div>
  );
};

export function mountSignalChannelToolsLab(rootEl: HTMLElement): () => void {
  return mountReact(
    rootEl,
    <ModuLabShell
      slug="signal-channel-tools"
      eyebrow="Chapter 2 · Systems Bench"
      title="Channel, Noise & Demodulation Suite"
      lede="Test coherent and envelope receivers against AWGN, path loss, multipath echoes, and Doppler frequency drift."
      explanationTitle="Link impairments & synchronization"
      explanationContent={
        <p>
          Coherent receivers track both carrier frequency and phase offset, while multipath reflections
          introduce frequency-selective notches across the RF passband when delayed replicas cancel
          the direct path.
        </p>
      }
    >
      {() => <SignalChannelToolsWrapper />}
    </ModuLabShell>,
  );
}

/* ---------- Chapter 4 — Noise Performance of Analog Modulation Systems ---------- */

export function mountAwgnNoiseLab(rootEl: HTMLElement): () => void {
  return mountReact(
    rootEl,
    <SigSysLabShell
      slug="awgn-channel-fidelity"
      eyebrow="Chapter 4 · AWGN & Filtering"
      title="AWGN Channel & Signal Fidelity"
      lede="Analyze channel attenuation r(t) = α s(t) + w(t), Gaussian amplitude statistics, two-sided N₀/2 PSD, bandlimited noise power Pn = N₀ Bₜ, and waveform fidelity across SNR."
      showPlayback={false}
      explanationTitle="AWGN Channel & Bandlimited Noise Equations (Slides 4–9)"
      explanationContent={
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="p-3 rounded-xl bg-[var(--raised)] border border-[var(--border)] space-y-1">
            <span className="text-[10px] font-mono font-bold text-[var(--muted)] uppercase">1. Channel Impairment Model</span>
            <KatexMath math="r(t) = \alpha s(t) + w(t), \quad \mathbb{E}[w(t)] = 0" block />
          </div>
          <div className="p-3 rounded-xl bg-[var(--raised)] border border-[var(--border)] space-y-1">
            <span className="text-[10px] font-mono font-bold text-[var(--muted)] uppercase">2. Bandlimited AWGN Power</span>
            <KatexMath math="P_n = \int_{\text{passband}} \frac{N_0}{2}\,df = N_0 B_T" block />
          </div>
          <div className="p-3 rounded-xl bg-[var(--raised)] border border-[var(--border)] space-y-1">
            <span className="text-[10px] font-mono font-bold text-[var(--muted)] uppercase">3. Signal-to-Noise Ratio</span>
            <KatexMath math="\mathrm{SNR}_{\mathrm{dB}} = 10\log_{10}\!\left(\frac{P_s}{P_n}\right)" block />
          </div>
        </div>
      }
      render={() => <NoisePerformanceWorkbench initialTab="awgn" />}
    />,
  );
}

export function mountSuperhetSnrLab(rootEl: HTMLElement): () => void {
  return mountReact(
    rootEl,
    <SigSysLabShell
      slug="superhet-snr-chain"
      eyebrow="Chapter 4 · Receiver Chain"
      title="Superheterodyne Receiver & SNR"
      lede="Tune the LC local oscillator to convert arbitrary RF carriers to a fixed IF (455 kHz), and trace Pre-Detection SNR, Post-Detection SNR, and Figure of Merit."
      showPlayback={false}
      explanationTitle="Superheterodyne Mixing & Receiver SNR Definitions (Slides 11–19)"
      explanationContent={
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="p-3 rounded-xl bg-[var(--raised)] border border-[var(--border)] space-y-1">
            <span className="text-[10px] font-mono font-bold text-[var(--muted)] uppercase">1. Fixed IF &amp; LC Oscillator</span>
            <KatexMath math="f_{\mathrm{IF}} = |f_c - f_{\mathrm{LO}}|, \quad f_{\mathrm{LO}} \simeq \frac{1}{2\pi\sqrt{LC}}" block />
          </div>
          <div className="p-3 rounded-xl bg-[var(--raised)] border border-[var(--border)] space-y-1">
            <span className="text-[10px] font-mono font-bold text-[var(--muted)] uppercase">2. Pre-Detection &amp; Reference SNR</span>
            <KatexMath math="\mathrm{SNR}_{\mathrm{pre}} = \frac{P_R}{N_0 B_T}, \quad \mathrm{SNR}_{\mathrm{ref}} = \frac{P_R}{N_0 W}" block />
          </div>
          <div className="p-3 rounded-xl bg-[var(--raised)] border border-[var(--border)] space-y-1">
            <span className="text-[10px] font-mono font-bold text-[var(--muted)] uppercase">3. Receiver Figure of Merit</span>
            <KatexMath math="F = \frac{\mathrm{SNR}_{\mathrm{post}}}{\mathrm{SNR}_{\mathrm{ref}}}" block />
          </div>
        </div>
      }
      render={() => <NoisePerformanceWorkbench initialTab="superhet" />}
    />,
  );
}

export function mountAnalogNoiseFomLab(rootEl: HTMLElement): () => void {
  return mountReact(
    rootEl,
    <SigSysLabShell
      slug="analog-noise-fom"
      eyebrow="Chapter 4 · Modulation Noise"
      title="AM, DSB-SC, SSB & FM Noise FOM"
      lede="Compare Figure of Merit, parabolic FM discriminator noise shaping, carrier-power penalty in AM, engineering trade-offs, and the FM click-noise threshold cliff."
      showPlayback={false}
      explanationTitle="Figure of Merit & Parabolic FM Noise Formulations (Slides 20–34)"
      explanationContent={
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="p-3 rounded-xl bg-[var(--raised)] border border-[var(--border)] space-y-1">
            <span className="text-[10px] font-mono font-bold text-[var(--muted)] uppercase">1. Conventional AM</span>
            <KatexMath math="F_{\mathrm{AM}} = \frac{\mu^2}{2 + \mu^2} \;\xrightarrow{\mu=1}\; \frac{1}{3}\;(-4.77\,\mathrm{dB})" block />
          </div>
          <div className="p-3 rounded-xl bg-[var(--raised)] border border-[var(--border)] space-y-1">
            <span className="text-[10px] font-mono font-bold text-[var(--muted)] uppercase">2. Coherent DSB-SC &amp; SSB</span>
            <KatexMath math="F_{\mathrm{DSB}} = F_{\mathrm{SSB}} = 1 \quad (B_T = 2W \text{ vs } W)" block />
          </div>
          <div className="p-3 rounded-xl bg-[var(--raised)] border border-[var(--border)] space-y-1">
            <span className="text-[10px] font-mono font-bold text-[var(--muted)] uppercase">3. FM Above Threshold</span>
            <KatexMath math="S_{n_o}(f)=\frac{N_0 f^2}{2P_R}, \quad F_{\mathrm{FM}} \approx \frac{3}{2}D^2" block />
          </div>
        </div>
      }
      render={() => <NoisePerformanceWorkbench initialTab="modulation-fom" />}
    />,
  );
}

/* ---------- Chapter 5 — Digital Modulation and Signal Conversion ---------- */

export function mountCh5SamplingPulseLab(rootEl: HTMLElement): () => void {
  return mountReact(
    rootEl,
    <SigSysLabShell
      slug="ch5-sampling-pulse"
      eyebrow="Chapter 5 · Sampling & Pulse Mod"
      title="Sampling, Aliasing & PAM / PWM / PPM"
      lede="Explore Nyquist-Shannon sampling, folded alias frequencies, spectral replication Xₛ(f), sample-and-hold shapes, and analog pulse modulation (PAM, PWM, PPM)."
      showPlayback={false}
      explanationTitle="Nyquist Sampling & Analog Pulse Modulation (Slides 10–21)"
      explanationContent={
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="p-3 rounded-xl bg-[var(--raised)] border border-[var(--border)] space-y-1">
            <span className="text-[10px] font-mono font-bold text-[var(--muted)] uppercase">1. Nyquist Sampling Condition</span>
            <KatexMath math="f_s \ge 2W, \quad x[n] = x(nT_s)" block />
          </div>
          <div className="p-3 rounded-xl bg-[var(--raised)] border border-[var(--border)] space-y-1">
            <span className="text-[10px] font-mono font-bold text-[var(--muted)] uppercase">2. Spectral Replication &amp; Alias</span>
            <KatexMath math="X_s(f) = f_s \sum_m X(f - mf_s), \quad f_{\mathrm{alias}} = |f_0 - k f_s|" block />
          </div>
          <div className="p-3 rounded-xl bg-[var(--raised)] border border-[var(--border)] space-y-1">
            <span className="text-[10px] font-mono font-bold text-[var(--muted)] uppercase">3. Analog PAM / PWM / PPM</span>
            <KatexMath math="s_{\mathrm{PAM}}(t) = \sum_n x[n]\,p(t - nT_s)" block />
          </div>
        </div>
      }
      render={() => <DigitalConversionWorkbench initialTab="sampling-pulse" />}
    />,
  );
}

export function mountCh5QuantizationPcmLab(rootEl: HTMLElement): () => void {
  return mountReact(
    rootEl,
    <SigSysLabShell
      slug="ch5-quantization-pcm"
      eyebrow="Chapter 5 · Quantization & PCM"
      title="Quantization, Companding & PCM"
      lede="Inspect uniform and μ-law companded transfer curves, quantization error e_q[n], the 6.02 dB/bit SQNR law, and PCM binary encoding bitstreams."
      showPlayback={false}
      explanationTitle="Uniform / Nonuniform Quantization & PCM Bit Rate (Slides 22–32)"
      explanationContent={
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="p-3 rounded-xl bg-[var(--raised)] border border-[var(--border)] space-y-1">
            <span className="text-[10px] font-mono font-bold text-[var(--muted)] uppercase">1. Levels &amp; Step Size</span>
            <KatexMath math="L = 2^{n_q}, \quad \Delta = \frac{x_{\max}-x_{\min}}{L}" block />
          </div>
          <div className="p-3 rounded-xl bg-[var(--raised)] border border-[var(--border)] space-y-1">
            <span className="text-[10px] font-mono font-bold text-[var(--muted)] uppercase">2. Error Variance &amp; SQNR</span>
            <KatexMath math="\sigma_q^2 = \frac{\Delta^2}{12}, \quad \mathrm{SQNR}_{\mathrm{dB}} \approx 1.76 + 6.02 n_q" block />
          </div>
          <div className="p-3 rounded-xl bg-[var(--raised)] border border-[var(--border)] space-y-1">
            <span className="text-[10px] font-mono font-bold text-[var(--muted)] uppercase">3. PCM Source Bit Rate</span>
            <KatexMath math="R_{\mathrm{PCM}} = n_q f_s" block />
          </div>
        </div>
      }
      render={() => <DigitalConversionWorkbench initialTab="quantization-pcm" />}
    />,
  );
}

export function mountCh5LineCodingLab(rootEl: HTMLElement): () => void {
  return mountReact(
    rootEl,
    <SigSysLabShell
      slug="ch5-line-coding"
      eyebrow="Chapter 5 · Baseband & Pulses"
      title="Line Coding & Pulse Shaping"
      lede="Compare Unipolar NRZ/RZ, Polar NRZ/RZ, Bipolar AMI (with violation detection), and Manchester waveforms alongside Rectangular vs. Raised-Cosine spectra."
      showPlayback={false}
      explanationTitle="Baseband Line Codes & Raised-Cosine Bandwidth (Slides 33–40)"
      explanationContent={
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="p-3 rounded-xl bg-[var(--raised)] border border-[var(--border)] space-y-1">
            <span className="text-[10px] font-mono font-bold text-[var(--muted)] uppercase">1. Pulse-Shaped Baseband</span>
            <KatexMath math="x_{\mathrm{BB}}(t) = \sum_k a_k\,g(t - kT_{\mathrm{sym}})" block />
          </div>
          <div className="p-3 rounded-xl bg-[var(--raised)] border border-[var(--border)] space-y-1">
            <span className="text-[10px] font-mono font-bold text-[var(--muted)] uppercase">2. Rectangular Spectrum</span>
            <KatexMath math="|G_{\mathrm{rect}}(f)| = T\,|\mathrm{sinc}(fT)|" block />
          </div>
          <div className="p-3 rounded-xl bg-[var(--raised)] border border-[var(--border)] space-y-1">
            <span className="text-[10px] font-mono font-bold text-[var(--muted)] uppercase">3. Raised-Cosine Bandwidth</span>
            <KatexMath math="G_{\mathrm{RC}}(f) = 0 \;\text{for}\; |f| > \frac{1+\alpha}{2T}, \quad B = (1+\alpha)R_s" block />
          </div>
        </div>
      }
      render={() => <DigitalConversionWorkbench initialTab="line-coding" />}
    />,
  );
}

export function mountCh5PassbandConstellationLab(rootEl: HTMLElement): () => void {
  return mountReact(
    rootEl,
    <SigSysLabShell
      slug="ch5-passband-constellations"
      eyebrow="Chapter 5 · Passband & I/Q"
      title="Digital Passband & Constellations"
      lede="Simulate OOK/BASK, BPSK, BFSK, 4-ASK, QPSK, M-PSK, M-QAM, and M-FSK constellations under AWGN with BER curves and spectral efficiency η = R_b/B."
      showPlayback={false}
      explanationTitle="Baseband-to-Passband Conversion & AWGN Detection (Slides 41–68)"
      explanationContent={
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="p-3 rounded-xl bg-[var(--raised)] border border-[var(--border)] space-y-1">
            <span className="text-[10px] font-mono font-bold text-[var(--muted)] uppercase">1. Quadrature Upconversion</span>
            <KatexMath math="s(t) = I(t)\cos(2\pi f_c t) - Q(t)\sin(2\pi f_c t)" block />
          </div>
          <div className="p-3 rounded-xl bg-[var(--raised)] border border-[var(--border)] space-y-1">
            <span className="text-[10px] font-mono font-bold text-[var(--muted)] uppercase">2. M-ary Rate &amp; Efficiency</span>
            <KatexMath math="R_b = R_s \log_2 M, \quad \eta = \frac{R_b}{B}" block />
          </div>
          <div className="p-3 rounded-xl bg-[var(--raised)] border border-[var(--border)] space-y-1">
            <span className="text-[10px] font-mono font-bold text-[var(--muted)] uppercase">3. Nearest-Point Detection</span>
            <KatexMath math="\hat{a}_k = \arg\min_{a_i \in \mathcal{S}} |y_k - a_i|^2, \quad P_b^{\mathrm{BPSK}} = Q\!\left(\sqrt{\frac{2E_b}{N_0}}\right)" block />
          </div>
        </div>
      }
      render={() => <DigitalConversionWorkbench initialTab="passband-constellation" />}
    />,
  );
}

/* ---------- CommWorld 3D Interactive Communication Simulation ---------- */

export function mountCommWorldLab(rootEl: HTMLElement): () => void {
  return mountReact(rootEl, <CommWorldView />);
}
