import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CommandPanel } from '../../ai/CommandPanel';
import { CommandSession } from './ai/controller';
import {
  Activity,
  BarChart3,
  Camera,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Compass,
  FlaskConical,
  Headphones,
  Home,
  Layers,
  Map as MapIcon,
  Mic,
  Pause,
  Play,
  Radio,
  RotateCcw,
  Route,
  ScanEye,
  SlidersHorizontal,
  Square,
  Trophy,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import KatexMath from '../sigsys/components/common/KatexMath';
import { decodeAndNormalizeAudioFile } from '../modulab/dsp/filters';
import {
  CommAudioSource,
  CommCameraMode,
  CommEquipmentId,
  CommGraphicsQuality,
  CommLayers,
  CommModScheme,
  CommReceiverId,
  CommWorldSnapshot,
  commWorldStore,
  CommXRayStageId,
  EQUIPMENT_CATALOG,
  RECEIVERS,
  SIGNAL_JOURNEY_STAGES,
} from './state';
import { evaluatePropagation } from './terrain';
import { getXRayStageSignals, recordMicrophoneToBuffer } from './signalEngine';
import { computeRadix2FFT } from '../modulab/dsp/fft';
import { LAB_SAMPLE_RATE } from '../modulab/dsp/types';
import { StationPanel, WorldControls, Monitor, ChallengePanel } from './RadioPanels';
import { insertDrawing } from '../../ai/circuit-bridge';
import { reception } from './broadcast';
import { useRadio } from './useRadio';
import { COMM_EXPERIMENTS, CommExperiment, experimentSnapshot } from './experiments';
import { CommWorldController, mountCommWorldScene } from './CommWorldScene';
import { SpectrumCanvas, WaveformCanvas } from './WaveformCanvas';
import { CoursePanel, openStep } from './CoursePanel';
import { WorldMinimap } from './WorldMinimap';

type DockTab = 'stations' | 'world' | 'monitor' | 'challenges' | 'explore' | 'tx' | 'mod' | 'rx' | 'experiments' | 'journey';

const MOD_SCHEMES: readonly { id: CommModScheme; label: string; short: string }[] = [
  { id: 'AM', label: 'Conventional AM (DSB-LC)', short: 'AM' },
  { id: 'DSB-SC', label: 'DSB-SC', short: 'DSB-SC' },
  { id: 'SSB', label: 'SSB-SC', short: 'SSB-SC' },
  { id: 'VSB', label: 'VSB', short: 'VSB' },
  { id: 'FM', label: 'Frequency Modulation', short: 'FM' },
  { id: 'PM', label: 'Phase Modulation', short: 'PM' },
];

const CAMERA_MODES: readonly { id: CommCameraMode; label: string }[] = [
  { id: 'aerial', label: 'Aerial' },
  { id: 'orbit', label: 'Orbit' },
  { id: 'walk', label: 'Walk' },
  { id: 'tour', label: 'Tour' },
  { id: 'focus', label: 'Focus' },
  { id: 'follow-car', label: 'Follow Car' },
];

const FOCUS_TARGETS: readonly { id: CommEquipmentId; label: string }[] = [
  { id: 'presenter-mic', label: 'Studio' },
  { id: 'modulator', label: 'TX Room' },
  { id: 'antenna-tower', label: 'Tower' },
  { id: 'rx-residential', label: 'Home' },
  { id: 'rx-car', label: 'Car' },
  { id: 'rx-portable', label: 'Park' },
  { id: 'rx-remote', label: 'Remote' },
];

const XRAY_STAGES: readonly { id: CommXRayStageId; label: string }[] = [
  { id: 'antenna', label: '1. Antenna' },
  { id: 'tuner', label: '2. RF Tuner' },
  { id: 'demodulator', label: '3. Demod' },
  { id: 'audio-amp', label: '4. Audio Amp' },
  { id: 'speaker', label: '5. Speaker' },
];

const AUDIO_SOURCES: readonly { id: CommAudioSource; label: string }[] = [
  { id: 'vocal', label: 'Vocal Sample' },
  { id: 'tone', label: 'Sine Tone' },
  { id: 'multi-tone', label: 'Multi-Tone' },
  { id: 'chirp', label: 'Chirp' },
];

const QUALITY_LEVELS: readonly { id: CommGraphicsQuality; label: string }[] = [
  { id: 'low', label: 'Low' },
  { id: 'medium', label: 'Medium' },
  { id: 'high', label: 'High' },
];

const LAYER_OPTIONS: readonly { key: keyof CommLayers; label: string }[] = [
  { key: 'wavefronts', label: 'EM Wavefronts (Conceptual)' },
  { key: 'coverageMap', label: 'Signal Coverage Heatmap' },
  { key: 'obstructionRays', label: 'LOS & Obstruction Rays' },
  { key: 'labels', label: 'Active Receiver Label' },
  { key: 'multipath', label: 'Multipath Reflections' },
  { key: 'noiseShimmer', label: 'AWGN Noise Field' },
  { key: 'stationCutaway', label: 'Station Interior Cutaway' },
];

function fmtFreq(hz: number): string {
  return hz >= 1000 ? `${(hz / 1000).toFixed(2)} kHz` : `${Math.round(hz)} Hz`;
}

export const CommWorldView: React.FC = () => {
  const [task, setTask] = useState<[number, number]>([-1, -1]);
  const receiverLabelRef = useRef<HTMLDivElement | null>(null);
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<CommWorldController | null>(null);
  const [commands] = useState(() => new CommandSession(() => controllerRef.current?.getCarPosition() ?? {x:0,z:22}));
  const recorderRef = useRef<{ stop: () => Promise<Float32Array> } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [snap, setSnap] = useState<CommWorldSnapshot>(() => commWorldStore.getState());
  const snapRef = useRef<CommWorldSnapshot>(snap);
  snapRef.current = snap;
  const [dockOpen, setDockOpen] = useState<boolean>(true);
  const [dockTab, setDockTab] = useState<DockTab>('explore');
  const [layersOpen, setLayersOpen] = useState<boolean>(false);
  const [minimapOpen, setMinimapOpen] = useState<boolean>(false);
  const [course, setCourse] = useState(true);
  const [courseStep, setCourseStep] = useState(0);
  const [courseAnswers, setCourseAnswers] = useState<Record<number, number>>({});
  const [webglError, setWebglError] = useState<string | null>(null);

  const [carPos, setCarPos] = useState({x:0, z:22, vx:0, vz:0});
  const [camPos, setCamPos] = useState<{ x: number; z: number }>({ x: 42, z: 62 });
  const [point, setProbe] = useState<{ x: number; z: number } | null>(null);
  const probe = useMemo(() => point && {...point, sample: evaluatePropagation(point.x, point.z, 1.8, snap.params, undefined, snap.world)}, [point, snap.params, snap.world]);

  const [isRecording, setIsRecording] = useState<boolean>(false);
  const [audioMsg, setAudioMsg] = useState<string | null>(null);
  // Subscribe to global CommWorld store (stays synced with AnalogLabView)
  useEffect(() => {
    return commWorldStore.subscribe((next) => {
      setSnap(next);
      controllerRef.current?.applySnapshot(next);
    });
  }, []);

  useEffect(() => {
    return () => {
      if (recorderRef.current) {
        void recorderRef.current.stop().catch(() => undefined);
        recorderRef.current = null;
      }
    };
  }, []);

  // Mount Three.js scene strictly once on client mount
  useEffect(() => {
    const container = canvasMountRef.current;
    if (!container) return;

    let lastCarEmit = 0;
    let lastCamEmit = 0;

    const controller = mountCommWorldScene(container, commWorldStore.getState(), {
      onSelectEquipment: (id) => {
        const rxMatch = RECEIVERS.find((r) => r.equipmentId === id);
        if (rxMatch) {
          commWorldStore.patch({
            selectedEquipmentId: id,
            activeReceiverId: rxMatch.id,
          });
        } else {
          commWorldStore.patch({ selectedEquipmentId: id });
        }
        setProbe(null);
      },
      onProbeLocation: (x, z) => {
        setProbe({ x, z });
        commWorldStore.patch({ selectedEquipmentId: null });
      },
      onCarPoseUpdate: (x, z, vx, vz) => {
        const now = performance.now();
        if (now - lastCarEmit > 220) {
          lastCarEmit = now;
          setCarPos({ x, z, vx, vz });
        }
      },
      onCameraPoseUpdate: (x, z) => {
        const now = performance.now();
        if (now - lastCamEmit > 280) {
          lastCamEmit = now;
          setCamPos({ x, z });
        }
      },
      onReceiverProjection: (x, y, view) => {
        const label = receiverLabelRef.current;
        if (!label) return;
        label.hidden = !view || view.height < 50;
        if (!view || label.hidden) return;
        const left = Math.max(view.left + 48, Math.min(view.right - 48, x));
        const top = Math.max(view.top + 20, Math.min(view.bottom - 20, y - 24));
        label.style.transform = `translate3d(${Math.round(left)}px, ${Math.round(top)}px, 0) translate(-50%, -50%)`;
        label.style.setProperty('--pointer', `${Math.atan2(y - top, x - left)}rad`);
      },
      onWebGLFailed: (reason) => {
        setWebglError(reason);
      },
    });
    controllerRef.current = controller;

    return () => {
      controller.dispose();
      controllerRef.current = null;
    };
  }, []);

  // Course mode opens on its first step.
  useEffect(() => { openStep(0); }, []);

  // Keyboard shortcut: H toggles bottom dock, Escape closes popovers/inspectors
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'h' || e.key === 'H') {
        setDockOpen((o) => !o);
      } else if (e.key === 'Escape') {
        setLayersOpen(false);
        setProbe(null);
        commWorldStore.patch({ selectedEquipmentId: null });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Active receiver propagation evaluation (real geometry + terrain + building AABB)
  const activeReceiver = useMemo(
    () => RECEIVERS.find((r) => r.id === snap.activeReceiverId) ?? RECEIVERS[0]!,
    [snap.activeReceiverId],
  );

  const mobile = activeReceiver.isMobile ? carPos : null;
  const settings = useMemo(() => reception(snap, mobile ?? {x: 0, z: 0}),
    [snap.params, snap.world, snap.activeReceiverId, snap.isSimulating, mobile]);
  const activeProp = settings.link;
  const {scope, kind: playingKind, toggle, loading, streaming} = useRadio(settings, snap.customAudioSamples, setAudioMsg);
  const playback = loading ? 'Starting audio…' : playingKind === 'recovered'
    ? 'Playing ' + activeReceiver.shortName + ' demodulated audio (SNR ' + activeProp.snrDb.toFixed(1) + ' dB)'
    : playingKind === 'original' ? 'Playing baseband source audio' : null;

  // Sync live studio monitor texture inside the 3D Broadcast Station
  useEffect(() => {
    const accent =
      snap.params.scheme === 'FM' || snap.params.scheme === 'PM'
        ? '#0284c7'
        : snap.params.mu > 1.01 && snap.params.scheme === 'AM'
          ? '#ef4444'
          : '#10b981';
    controllerRef.current?.updateLiveWaveform(
      scope.message,
      `${snap.params.scheme} · ${fmtFreq(snap.params.fcHz)}`,
      accent,
    );
  }, [scope.message, snap.params.scheme, snap.params.fcHz, snap.params.mu]);

  // Follow-the-Signal auto-advance timer when active & unpaused
  useEffect(() => {
    if (!snap.journeyActive || snap.journeyPaused) return;
    const timer = window.setInterval(() => {
      const cur = commWorldStore.getState();
      if (!cur.journeyActive || cur.journeyPaused) return;
      const nextIdx = (cur.journeyStageIndex + 1) % SIGNAL_JOURNEY_STAGES.length;
      const stage = SIGNAL_JOURNEY_STAGES[nextIdx]!;
      const target = stage.equipmentId === 'rx-residential'
        ? RECEIVERS.find(r => r.id === cur.activeReceiverId)!.equipmentId : stage.focusTarget;
      commWorldStore.patch({
        journeyStageIndex: nextIdx,
        cameraMode: stage.cameraPreset,
        focusTargetId: target,
        selectedEquipmentId: target,
      });
    }, 5200);
    return () => window.clearInterval(timer);
  }, [snap.journeyActive, snap.journeyPaused]);

  const goToJourneyStage = useCallback((idx: number) => {
    const clamped = ((idx % SIGNAL_JOURNEY_STAGES.length) + SIGNAL_JOURNEY_STAGES.length) % SIGNAL_JOURNEY_STAGES.length;
    const stage = SIGNAL_JOURNEY_STAGES[clamped]!;
    const target = stage.equipmentId === 'rx-residential'
      ? RECEIVERS.find(r => r.id === commWorldStore.getState().activeReceiverId)!.equipmentId : stage.focusTarget;
    const inStation =
      stage.equipmentId === 'presenter-mic' ||
      stage.equipmentId === 'mixing-console' ||
      stage.equipmentId === 'msg-generator' ||
      stage.equipmentId === 'carrier-generator' ||
      stage.equipmentId === 'modulator' ||
      stage.equipmentId === 'amplifier' ||
      stage.equipmentId === 'transmitter';
    if (inStation) {
      commWorldStore.updateLayers({ stationCutaway: true });
    }
    commWorldStore.patch({
      xrayMode: false,
      journeyActive: true,
      journeyStageIndex: clamped,
      cameraMode: stage.cameraPreset,
      focusTargetId: target,
      selectedEquipmentId: target,
    });
    setProbe(null);
  }, []);

  const enterStation = useCallback(() => {
    commWorldStore.updateLayers({ stationCutaway: true });
    commWorldStore.patch({
      xrayMode: false,
      journeyActive: false,
      cameraMode: 'focus',
      focusTargetId: 'modulator',
      selectedEquipmentId: 'modulator',
    });
    setProbe(null);
  }, []);

  const openXRay = useCallback(() => {
    commWorldStore.patch({
      xrayMode: true,
      journeyActive: false,
      selectedEquipmentId: null,
    });
    setProbe(null);
  }, []);

  const selectReceiver = useCallback((id: CommReceiverId) => {
    const meta = RECEIVERS.find((r) => r.id === id);
    commWorldStore.patch({
      activeReceiverId: id,
      ...(meta ? { focusTargetId: meta.equipmentId } : {}),
      ...(id === 'car' ? { cameraMode: 'follow-car' as const } : {}),
    });
  }, []);

  const applyExperiment = useCallback((exp: CommExperiment) => {
    commWorldStore.applySnapshot(experimentSnapshot(commWorldStore.getState(), exp));
    setProbe(null);
  }, []);

  const handlePlayOriginal = () => void toggle('original');
  const handlePlayRecovered = () => void toggle('recovered');

  const handleToggleRecord = useCallback(async () => {
    if (isRecording && recorderRef.current) {
      try {
        const samples = await recorderRef.current.stop();
        recorderRef.current = null;
        setIsRecording(false);
        commWorldStore.setCustomAudio(samples, 'Microphone Take', 'mic');
        setAudioMsg('Recorded voice applied as live message signal.');
      } catch {
        setIsRecording(false);
        setAudioMsg('Microphone recording failed.');
      }
      return;
    }
    try {
      const handle = await recordMicrophoneToBuffer(4500);
      recorderRef.current = handle;
      setIsRecording(true);
      setAudioMsg('Recording microphone (click Stop when finished, max 4.5s)…');
    } catch {
      setAudioMsg('Microphone permission denied or unavailable.');
    }
  }, [isRecording]);

  const handleFileUpload = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const decoded = await decodeAndNormalizeAudioFile(file);
      commWorldStore.setCustomAudio(decoded.samples, file.name, 'custom');
      setAudioMsg(`Loaded "${file.name}" as active message signal.`);
    } catch {
      setAudioMsg('Could not decode audio file. Try WAV, MP3, or OGG.');
    } finally {
      e.target.value = '';
    }
  }, []);

  // Determine which contextual inspector panel (if any) is open
  const journeyStage = snap.journeyActive
    ? SIGNAL_JOURNEY_STAGES[snap.journeyStageIndex] ?? SIGNAL_JOURNEY_STAGES[0]!
    : null;
  const selectedEquipment =
    snap.selectedEquipmentId && !snap.journeyActive && !snap.xrayMode
      ? EQUIPMENT_CATALOG[snap.selectedEquipmentId]
      : null;
  const xrayStageInfo = snap.xrayMode ? getXRayStageSignals(snap.xrayStageId, scope) : null;
  const activeExp = snap.activeExperimentId
    ? COMM_EXPERIMENTS.find((ex) => ex.id === snap.activeExperimentId) ?? null
    : null;

  const getJourneyWaveform = (stageKind: (typeof SIGNAL_JOURNEY_STAGES)[number]['signalKind']) => {
    switch (stageKind) {
      case 'message':
        return { data: scope.message, label: 'm(t)', color: '#10b981', env: null };
      case 'carrier':
        return { data: scope.carrier, label: 'c(t)', color: '#64748b', env: null };
      case 'modulated':
      case 'rf-wave':
        return {
          data: scope.modulated,
          label: 's(t)',
          color: '#0284c7',
          env: snap.params.scheme === 'AM' ? scope.upperEnvelope : null,
        };
      case 'tx':
        return { data: scope.txAmplified, label: 's_TX(t)', color: '#6d28d9', env: null };
      case 'received':
        return { data: scope.received, label: 'r(t)', color: activeProp.colorHex, env: null };
      case 'filtered':
        return {data:scope.filtered, label:'Tuned RF', color:'#0284c7', env:null};
      case 'demodulated':
        return { data: scope.demodulated, label: 'm̂(t)', color: '#f59e0b', env: null };
      case 'recovered':
        return { data: scope.recovered, label: 'y_spk(t)', color: '#10b981', env: null };
    }
  };

  const getEquipmentSignals = (id: CommEquipmentId) => {
    if (id === 'presenter-mic' || id === 'mixing-console' || id === 'msg-generator') {
      return { inp: scope.message, out: scope.message };
    }
    if (id === 'carrier-generator') {
      return { inp: scope.carrier, out: scope.carrier };
    }
    if (id === 'modulator') {
      return { inp: scope.message, out: scope.modulated };
    }
    if (id === 'amplifier' || id === 'transmitter' || id === 'antenna-tower') {
      return { inp: scope.modulated, out: scope.txAmplified };
    }
    return { inp: scope.received, out: scope.recovered };
  };

  const stageDetails = (samples: Float32Array) => (
    <div className="space-y-1">
      <SpectrumCanvas spectrum={computeRadix2FFT(samples, LAB_SAMPLE_RATE, samples.length)}
        label="OUTPUT · dB re 1 V" carrierFreqHz={snap.params.fcHz} height={84} />
      <p className="font-mono">{snap.params.scheme} · {fmtFreq(snap.params.fcHz)} · {snap.params.txPowerW} W · RX {fmtFreq(snap.params.rxTuningFreqHz)}</p>
      <button className={statusBtnCls(false)} onClick={() => {
        try { insertDrawing({kind:snap.params.scheme, values:{}, count:2, current:snap.params}); }
        catch (err) { setAudioMsg(String(err)); }
      }}>Draw {snap.params.scheme} circuit in sandbox</button>
    </div>
  );

  const statusBtnCls = (active: boolean) =>
    `inline-flex items-center gap-1.5 rounded border px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
      active
        ? 'bg-[var(--action)] text-[var(--on-action)] border-[var(--action)]'
        : 'bg-[var(--panel)] text-[var(--ink)] border-[var(--border)] hover:bg-[var(--raised)]'
    }`;

  return (
    <div data-reception={streaming ? "live" : "preview"} className="relative w-full h-[100dvh] overflow-hidden bg-[#c8dff0] font-sans text-[var(--ink)]">
      {/* Isolated 3D WebGL canvas host (zero React children or overlays inside) */}
      <div
        ref={canvasMountRef}
        className={`absolute inset-0 w-full h-full select-none [&>canvas]:absolute [&>canvas]:inset-0 ${course
          ? 'sm:pr-[392px] max-sm:pb-[54dvh] max-sm:pt-[154px]' : ''}`}
        aria-label="CommWorld interactive 3D radio communication town"
      />

      {snap.layers.labels && !snap.xrayMode && !webglError && (
        <div ref={receiverLabelRef} aria-hidden="true" data-receiver={activeReceiver.id}
          className="absolute top-0 left-0 pointer-events-none flex items-center gap-1.5 rounded-full bg-slate-950/90 text-white border border-white/80 shadow-md px-2 py-1 text-[10px] font-semibold whitespace-nowrap">
          <ChevronRight size={14} className="text-cyan-300" style={{ transform: 'rotate(var(--pointer))' }} />
          {activeReceiver.shortName}
        </div>
      )}

      {/* WebGL unavailable graceful fallback */}
      {webglError && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-[var(--page)] p-6">
          <div className="max-w-md rounded-lg border border-[var(--border)] bg-[var(--panel)] p-6 shadow-sm space-y-3">
            <h1 className="text-base font-bold text-[var(--ink)]">3D WebGL View Unavailable</h1>
            <p className="text-xs text-[var(--muted)] leading-relaxed">
              CommWorld requires WebGL2 to render the interactive town ({webglError}). You can still explore all analog modulation math and audio labs in the standard dashboard.
            </p>
            <div className="flex gap-2 pt-1">
              <a
                href="#/labs/fm-pm"
                className="inline-flex items-center rounded border border-[var(--action)] bg-[var(--action)] px-3 py-1.5 text-xs font-semibold text-[var(--on-action)]"
              >
                Open FM &amp; PM Lab
              </a>
              <a
                href="#/"
                className="inline-flex items-center rounded border border-[var(--border)] bg-[var(--raised)] px-3 py-1.5 text-xs font-semibold text-[var(--ink)]"
              >
                ← Back to Labs
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Single Left Vertical Stack: offset below fixed global Discover dock */}
      <div className="absolute top-[54px] sm:top-[58px] left-3 z-30 flex flex-col gap-2 w-[min(360px,calc(100vw-24px))] max-h-[calc(100dvh-296px)] pointer-events-none">
        <div className="flex items-center gap-2 rounded-md border border-[var(--border)] bg-[var(--panel)] px-3 py-2 shadow-sm pointer-events-auto">
          <div className="flex flex-col flex-1 min-w-0 pr-2 border-r border-[var(--border)]">
            <span className="text-[12px] font-bold tracking-tight text-[var(--ink)] leading-tight">
              CommWorld 3D
            </span>
            <span className="text-[10px] font-mono text-[var(--muted)] leading-tight truncate tabular-nums">
              {snap.params.scheme} · {fmtFreq(snap.params.fcHz)} · {activeReceiver.shortName}{' '}
              <strong style={{ color: activeProp.colorHex }}>
                {activeProp.snrDb.toFixed(1)} dB
              </strong>
            </span>
          </div>
          <a
            href="#/"
            className="inline-flex items-center gap-1 rounded border border-[var(--border)] bg-[var(--raised)] px-2 py-1 text-[10px] font-semibold text-[var(--ink)] hover:opacity-85 whitespace-nowrap"
            title="Return to OpenEE Lab catalog"
          >
            <Home className="w-3 h-3" /> Labs
          </a>
          <a
            href="#/labs/fm-pm"
            className="inline-flex items-center gap-1 rounded border border-[var(--border)] bg-[var(--raised)] px-2 py-1 text-[10px] font-semibold text-[var(--ink)] hover:opacity-85 whitespace-nowrap"
            title="Open synced 2D FM & PM dashboard"
          >
            Dashboard
          </a>
          <button
            type="button"
            onClick={() => { setTask([-1, -1]); commWorldStore.reset(); }}
            className="inline-flex items-center justify-center rounded border border-[var(--border)] bg-[var(--raised)] p-1 text-[var(--ink)] hover:opacity-85 cursor-pointer"
            title="Reset CommWorld simulation"
            aria-label="Reset CommWorld simulation"
          >
            <RotateCcw className="w-3 h-3" />
          </button>
        </div>

        {/* Active coverage legend (clearly scoped to Studio link) */}
        {snap.layers.coverageMap && !snap.xrayMode && (
          <div className="rounded border border-[var(--border)] bg-[var(--panel)] px-2.5 py-1.5 shadow-sm text-[10px] font-mono text-[var(--ink-secondary)] pointer-events-auto">
            <div className="flex items-center justify-between gap-2 mb-1">
              <span className="font-semibold text-[var(--ink)]">SNR Coverage Map (Studio)</span>
              <span className="text-[var(--muted)] tabular-nums">RX {activeProp.rxPowerDbm.toFixed(0)} dBm</span>
            </div>
            <div className="flex items-center gap-2 text-[9.5px] whitespace-nowrap">
              <span className="inline-flex items-center gap-1"><i className="w-2 h-2 rounded-xs bg-[#10b981] inline-block" />≥20</span>
              <span className="inline-flex items-center gap-1"><i className="w-2 h-2 rounded-xs bg-[#eab308] inline-block" />11–20</span>
              <span className="inline-flex items-center gap-1"><i className="w-2 h-2 rounded-xs bg-[#f97316] inline-block" />3–11</span>
              <span className="inline-flex items-center gap-1"><i className="w-2 h-2 rounded-xs bg-[#ef4444] inline-block" />&lt;3 dB</span>
            </div>
          </div>
        )}

        <div className="flex items-start justify-between gap-2">
          <CommandPanel
            inline
            target={commands}
            onChange={() => {
              setProbe(null);
              const next = commWorldStore.getState();
              if (next.activeExperimentId === 'am-overmodulation' && next !== snapRef.current) {
                setDockOpen(true);
                setDockTab('mod');
              }
            }}
          />
        </div>

      {/* Contextual Inspector Drawer (Equipment / Follow the Signal / X-Ray / Terrain Probe) */}
      {(journeyStage || xrayStageInfo || selectedEquipment || probe) && (
        <aside className="pointer-events-auto min-h-0 flex-1 overflow-y-auto w-[min(328px,calc(100vw-24px))] rounded-md border border-[var(--border)] bg-[var(--panel)] p-3 shadow-md space-y-2.5 text-[11.5px]">
          {journeyStage && (() => {
            const wf = getJourneyWaveform(journeyStage.signalKind);
            return (
              <>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="text-[9.5px] font-mono uppercase tracking-wider text-[var(--muted)]">
                      Follow the Signal · Stage {snap.journeyStageIndex + 1}/{SIGNAL_JOURNEY_STAGES.length}
                    </span>
                    <h2 className="text-[13px] font-bold text-[var(--ink)]">{journeyStage.title}</h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => commWorldStore.patch({ journeyActive: false, selectedEquipmentId: null })}
                    className="text-[var(--muted)] hover:text-[var(--ink)] cursor-pointer p-0.5"
                    aria-label="Close signal journey"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="h-1.5 w-full rounded bg-[var(--raised)] overflow-hidden">
                  <div
                    className="h-full bg-[var(--action)] transition-all duration-300"
                    style={{ width: `${((snap.journeyStageIndex + 1) / SIGNAL_JOURNEY_STAGES.length) * 100}%` }}
                  />
                </div>

                <p className="text-[11px] leading-relaxed text-[var(--ink-secondary)]">
                  {journeyStage.description}
                </p>

                <div className="rounded border border-[var(--border)] bg-[var(--raised)] px-2 py-1.5 overflow-x-auto text-[11px]">
                  <KatexMath math={journeyStage.equation} block />
                </div>

                <WaveformCanvas
                  primary={wf.data}
                  envelope={wf.env}
                  primaryColor={wf.color}
                  label={wf.label}
                  xLabel="23.2 ms"
                  height={78}
                  compact
                />

                {stageDetails(wf.data)}
                <div className="flex items-center justify-between gap-1 pt-0.5">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => goToJourneyStage(snap.journeyStageIndex - 1)}
                      className={statusBtnCls(false)}
                      aria-label="Previous stage"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" /> Prev
                    </button>
                    <button
                      type="button"
                      onClick={() => commWorldStore.patch({ journeyPaused: !snap.journeyPaused })}
                      className={statusBtnCls(false)}
                    >
                      {snap.journeyPaused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
                      {snap.journeyPaused ? 'Resume' : 'Pause'}
                    </button>
                    <button
                      type="button"
                      onClick={() => goToJourneyStage(snap.journeyStageIndex + 1)}
                      className={statusBtnCls(false)}
                    >
                      Next <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => goToJourneyStage(0)}
                    className="text-[10px] font-mono text-[var(--muted)] hover:text-[var(--ink)] cursor-pointer"
                  >
                    Restart
                  </button>
                </div>
              </>
            );
          })()}

          {xrayStageInfo && (
            <>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-[9.5px] font-mono uppercase tracking-wider text-[var(--muted)]">
                    Receiver X-Ray Mode · {activeReceiver.shortName}
                  </span>
                  <h2 className="text-[13px] font-bold text-[var(--ink)]">{xrayStageInfo.title}</h2>
                </div>
                <button
                  type="button"
                  onClick={() => commWorldStore.patch({ xrayMode: false })}
                  className="text-[var(--muted)] hover:text-[var(--ink)] cursor-pointer p-0.5"
                  aria-label="Exit X-Ray mode"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-5 gap-1">
                {XRAY_STAGES.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => commWorldStore.patch({ xrayStageId: st.id })}
                    className={`rounded border px-1 py-1 text-[9.5px] font-semibold cursor-pointer truncate ${
                      snap.xrayStageId === st.id
                        ? 'bg-[var(--action)] text-[var(--on-action)] border-[var(--action)]'
                        : 'bg-[var(--raised)] text-[var(--ink)] border-[var(--border)]'
                    }`}
                  >
                    {st.label.split('. ')[1]}
                  </button>
                ))}
              </div>

              <p className="text-[11px] leading-relaxed text-[var(--ink-secondary)]">
                {xrayStageInfo.explanation}
              </p>

              <div className="rounded border border-[var(--border)] bg-[var(--raised)] px-2 py-1.5 overflow-x-auto text-[11px]">
                <KatexMath math={xrayStageInfo.equation} block />
              </div>

              <div className="space-y-1.5">
                <WaveformCanvas
                  primary={xrayStageInfo.input}
                  primaryColor="#64748b"
                  label={`IN · ${xrayStageInfo.inputName}`}
                  xLabel="23.2 ms"
                  height={64}
                  compact
                />
                <WaveformCanvas
                  primary={xrayStageInfo.output}
                  primaryColor="#10b981"
                  label={`OUT · ${xrayStageInfo.outputName}`}
                  xLabel="23.2 ms"
                  height={64}
                  compact
                />
              </div>

              {stageDetails(xrayStageInfo.output)}
              <button
                type="button"
                aria-pressed={playingKind === 'recovered'}
                onClick={handlePlayRecovered}
                className={`${statusBtnCls(playingKind === 'recovered')} w-full justify-center`}
              >
                <Volume2 className="w-3.5 h-3.5" />
                {playingKind === 'recovered' ? 'Stop Audio' : `Play ${activeReceiver.shortName} Audio`}
              </button>
            </>
          )}

          {selectedEquipment && (() => {
            const sigs = getEquipmentSignals(selectedEquipment.id);
            const isRx = selectedEquipment.id.startsWith('rx-');
            return (
              <>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="text-[9.5px] font-mono uppercase tracking-wider text-[var(--muted)]">
                      {selectedEquipment.room}
                    </span>
                    <h2 className="text-[13px] font-bold text-[var(--ink)]">{selectedEquipment.title}</h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => commWorldStore.patch({ selectedEquipmentId: null })}
                    className="text-[var(--muted)] hover:text-[var(--ink)] cursor-pointer p-0.5"
                    aria-label="Close equipment inspector"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <p className="text-[11px] leading-relaxed text-[var(--ink-secondary)]">
                  {selectedEquipment.role}
                </p>

                <div className="space-y-1.5">
                  <WaveformCanvas
                    primary={sigs.inp}
                    primaryColor="#64748b"
                    label={`IN · ${selectedEquipment.inputLabel}`}
                    xLabel="23.2 ms"
                    height={64}
                    compact
                  />
                  <WaveformCanvas
                    primary={sigs.out}
                    primaryColor="#0284c7"
                    label={`OUT · ${selectedEquipment.outputLabel}`}
                    xLabel="23.2 ms"
                    height={64}
                    compact
                  />
                </div>

                {stageDetails(sigs.out)}
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  <button type="button" onClick={enterStation} className={statusBtnCls(false)}>
                    Enter Station
                  </button>
                  {isRx && (
                    <button type="button" onClick={openXRay} className={statusBtnCls(false)}>
                      <ScanEye className="w-3.5 h-3.5" /> Open X-Ray
                    </button>
                  )}
                  <button type="button" onClick={() => goToJourneyStage(0)} className={statusBtnCls(false)}>
                    <Route className="w-3.5 h-3.5" /> Journey
                  </button>
                </div>
              </>
            );
          })()}

          {probe && !journeyStage && !xrayStageInfo && !selectedEquipment && (
            <>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-[9.5px] font-mono uppercase tracking-wider text-[var(--muted)]">
                    Terrain Signal Probe
                  </span>
                  <h2 className="text-[13px] font-bold text-[var(--ink)]">
                    ({Math.round(probe.x * 10)}, {Math.round(probe.z * 10)}) m
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setProbe(null)}
                  className="text-[var(--muted)] hover:text-[var(--ink)] cursor-pointer p-0.5"
                  aria-label="Close terrain probe"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1.5 text-[10.5px] font-mono">
                <div className="rounded border border-[var(--border)] bg-[var(--raised)] p-1.5">
                  <div className="text-[var(--muted)]">Distance</div>
                  <div className="font-bold">{Math.round(probe.sample.distanceM)} m</div>
                </div>
                <div className="rounded border border-[var(--border)] bg-[var(--raised)] p-1.5">
                  <div className="text-[var(--muted)]">SNR</div>
                  <div className="font-bold" style={{ color: probe.sample.colorHex }}>
                    {probe.sample.snrDb.toFixed(1)} dB
                  </div>
                </div>
                <div className="rounded border border-[var(--border)] bg-[var(--raised)] p-1.5">
                  <div className="text-[var(--muted)]">RX Power</div>
                  <div className="font-bold">{probe.sample.rxPowerDbm.toFixed(1)} dBm</div>
                </div>
                <div className="rounded border border-[var(--border)] bg-[var(--raised)] p-1.5">
                  <div className="text-[var(--muted)]">Obstruction</div>
                  <div className="font-bold capitalize">{probe.sample.obstructionType}</div>
                </div>
              </div>
              <div className="text-[10px] font-mono text-[var(--muted)]">
                Path {probe.sample.pathLossDb.toFixed(1)} dB · Terrain {probe.sample.terrainLossDb.toFixed(1)} dB · Bldg {probe.sample.buildingLossDb.toFixed(1)} dB
              </div>
            </>
          )}
        </aside>
      )}
      </div>

      {/* Top-Right Minimap & Layers/Quality Control (aligned with Discover on mobile & desktop) */}
      <div className="absolute top-2.5 sm:top-3 right-3 z-40 flex flex-col items-end gap-1.5 pointer-events-auto">
        {!course && (
          <button type="button" onClick={() => { setCourse(true); setMinimapOpen(false); openStep(courseStep); }}
            className="rounded-md border border-[var(--action)] bg-[var(--action)] px-3 py-1.5 text-[11px] font-semibold text-[var(--on-action)] shadow-sm cursor-pointer">
            Course mode
          </button>
        )}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            aria-pressed={layersOpen}
            onClick={() => setLayersOpen((o) => !o)}
            className={statusBtnCls(layersOpen)}
          >
            <Layers className="w-3.5 h-3.5" /> Layers
          </button>
          <span className="hidden sm:inline-flex">
            <button
              type="button"
              aria-pressed={minimapOpen}
              onClick={() => setMinimapOpen((o) => !o)}
              className={statusBtnCls(minimapOpen)}
              title="Toggle world minimap"
            >
              <MapIcon className="w-3.5 h-3.5" /> Map
            </button>
          </span>
        </div>

        {layersOpen && (
          <div className="w-[238px] max-h-[calc(100dvh-260px)] overflow-y-auto rounded-md border border-[var(--border)] bg-[var(--panel)] p-3 shadow-md space-y-2.5 text-[11px]">
            <div className="flex items-center justify-between">
              <span className="font-bold text-[var(--ink)]">Visualization Layers</span>
              <button
                type="button"
                onClick={() => setLayersOpen(false)}
                className="text-[var(--muted)] hover:text-[var(--ink)] cursor-pointer"
                aria-label="Close layers menu"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="space-y-1.5">
              {LAYER_OPTIONS.map(({ key, label }) => (
                <label key={key} className="flex items-center justify-between gap-2 cursor-pointer text-[var(--ink-secondary)]">
                  <span>{label}</span>
                  <input
                    type="checkbox"
                    checked={snap.layers[key]}
                    onChange={(e) => commWorldStore.updateLayers({ [key]: e.target.checked })}
                    className="accent-[var(--action)] cursor-pointer"
                  />
                </label>
              ))}
            </div>
            <div className="border-t border-[var(--border)] pt-2">
              <span className="block text-[10px] font-mono uppercase text-[var(--muted)] mb-1">
                Graphics Quality
              </span>
              <div className="grid grid-cols-3 gap-1">
                {QUALITY_LEVELS.map((q) => (
                  <button
                    key={q.id}
                    type="button"
                    aria-pressed={snap.graphicsQuality === q.id}
                    onClick={() => commWorldStore.patch({ graphicsQuality: q.id })}
                    className={`rounded border py-1 text-[10px] font-semibold cursor-pointer ${
                      snap.graphicsQuality === q.id
                        ? 'bg-[var(--action)] text-[var(--on-action)] border-[var(--action)]'
                        : 'bg-[var(--raised)] text-[var(--ink)] border-[var(--border)]'
                    }`}
                  >
                    {q.label}
                  </button>
                ))}
              </div>
            </div>
            <p className="text-[9.5px] leading-snug text-[var(--muted)] border-t border-[var(--border)] pt-2">
              Note: Expanding rings are conceptual visualizations of electromagnetic wave propagation.
            </p>
          </div>
        )}

        {minimapOpen && !layersOpen && !snap.xrayMode && (
          <div className="rounded-md border border-[var(--border)] bg-[var(--panel)] p-1.5 shadow-sm hidden sm:block">
            <WorldMinimap
              params={snap.params}
              world={snap.world}
              activeReceiverId={snap.activeReceiverId}
              carPos={carPos}
              cameraPos={camPos}
              showCoverage={snap.layers.coverageMap}
              onJumpToXZ={(x, z) => controllerRef.current?.jumpCameraToWorldXZ(x, z)}
              onSelectReceiver={selectReceiver}
            />
          </div>
        )}
      </div>

      {course && !webglError && (
        <CoursePanel
          snap={snap}
          scope={scope}
          settings={settings}
          index={courseStep}
          setIndex={setCourseStep}
          answers={courseAnswers}
          setAnswer={(step, option) => setCourseAnswers((a) => ({ ...a, [step]: option }))}
          playing={playingKind === 'recovered'}
          listen={handlePlayRecovered}
          onAllControls={() => { setCourse(false); setMinimapOpen(true); }}
        />
      )}

      {/* Collapsible Bottom Control Dock (no backdrop-filter, no pulsating dots) */}
      {!course && <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 w-[min(1120px,calc(100vw-24px))] pointer-events-auto">
        <div className="rounded-md border border-[var(--border)] bg-[var(--panel)] shadow-md overflow-hidden">
          {/* Dock Header Bar */}
          <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 border-b border-[var(--border)] bg-[var(--raised)] overflow-x-auto">
            <div className="flex items-center gap-1 overflow-x-auto" role="tablist" aria-label="CommWorld control tabs">
              {(
                [
                  { id: 'explore', label: 'Explore', icon: Compass },
                  { id: 'tx', label: 'TX & Audio', icon: Mic },
                  { id: 'mod', label: 'Modulation', icon: Activity },
                  { id: 'rx', label: 'Receivers', icon: Headphones },
                  { id: 'stations', label: 'Stations', icon: Radio },
                  { id: 'world', label: 'Environment', icon: SlidersHorizontal },
                  { id: 'monitor', label: 'Monitor', icon: BarChart3 },
                  { id: 'challenges', label: 'Challenges', icon: Trophy },
                  { id: 'experiments', label: 'Experiments', icon: FlaskConical },
                  { id: 'journey', label: 'Journey', icon: Route },
                ] as const
              ).map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  role="tab"
                  aria-selected={dockTab === id}
                  type="button"
                  onClick={() => {
                    setDockTab(id);
                    setDockOpen(true);
                  }}
                  className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-semibold cursor-pointer whitespace-nowrap transition-colors ${
                    dockTab === id && dockOpen
                      ? 'bg-[var(--action)] text-[var(--on-action)]'
                      : 'text-[var(--ink-secondary)] hover:bg-[var(--panel)] hover:text-[var(--ink)]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{label}</span>
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 shrink-0 max-sm:[&>button:not(:last-child)]:hidden">
              <button
                type="button"
                onClick={() => goToJourneyStage(0)}
                className={statusBtnCls(snap.journeyActive)}
                title="Guided 9-stage signal journey"
              >
                Follow Signal
              </button>
              <button
                type="button"
                onClick={enterStation}
                className={statusBtnCls(false)}
                title="Open broadcast station cutaway and inspect TX racks"
              >
                Station
              </button>
              <button
                type="button"
                onClick={() => (snap.xrayMode ? commWorldStore.patch({ xrayMode: false }) : openXRay())}
                className={statusBtnCls(snap.xrayMode)}
                title="Toggle exploded 3D Receiver X-Ray mode"
              >
                X-Ray
              </button>
              <button
                type="button"
                onClick={() => setDockOpen((o) => !o)}
                className="inline-flex items-center justify-center rounded border border-[var(--border)] bg-[var(--panel)] p-1 text-[var(--ink)] hover:opacity-80 cursor-pointer"
                title={dockOpen ? 'Collapse dock (H)' : 'Expand dock (H)'}
                aria-label={dockOpen ? 'Collapse control dock' : 'Expand control dock'}
              >
                {dockOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>

          {/* Dock Body */}
          {dockOpen && (
            <div className="p-3 max-h-[210px] overflow-y-auto text-[11px]">
              {dockTab === 'stations' && <StationPanel s={snap} r={settings} play={handlePlayRecovered} playing={playingKind === 'recovered'}/>}
              {dockTab === 'world' && <WorldControls w={snap.world}/>}
              {dockTab === 'monitor' && <Monitor scope={scope} r={settings} rx={activeReceiver.shortName} live={streaming}/>}
              {dockTab === 'challenges' && <ChallengePanel s={snap} task={task} setTask={setTask}/>}
              {dockTab !== 'tx' && (loading || audioMsg) && (
                <div
                  role="status"
                  className="mb-2 rounded border border-[var(--border)] bg-[var(--raised)] px-2.5 py-1 text-[10px] font-mono text-[var(--ink-secondary)]"
                >
                  {loading ? playback : audioMsg}
                </div>
              )}
              {dockTab === 'explore' && (
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 text-[10px] font-mono uppercase text-[var(--muted)] mr-1">
                      <Camera className="w-3 h-3" /> Camera
                    </span>
                    {CAMERA_MODES.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        aria-pressed={snap.cameraMode === m.id && !snap.xrayMode}
                        onClick={() => commWorldStore.patch({ xrayMode: false, cameraMode: m.id })}
                        className={statusBtnCls(snap.cameraMode === m.id && !snap.xrayMode)}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[10px] font-mono uppercase text-[var(--muted)] mr-1">
                      Focus
                    </span>
                    {FOCUS_TARGETS.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        aria-pressed={snap.focusTargetId === t.id && !snap.xrayMode}
                        onClick={() => {
                          if (t.id === 'presenter-mic' || t.id === 'modulator') {
                            commWorldStore.updateLayers({ stationCutaway: true });
                          }
                          const rx = RECEIVERS.find((r) => r.equipmentId === t.id);
                          commWorldStore.patch({
                            xrayMode: false,
                            cameraMode: t.id === 'rx-car' ? 'follow-car' : 'focus',
                            focusTargetId: t.id,
                            selectedEquipmentId: t.id,
                            ...(rx ? { activeReceiverId: rx.id } : {}),
                          });
                        }}
                        className={statusBtnCls(snap.focusTargetId === t.id && !snap.xrayMode)}
                      >
                        {t.label}
                      </button>
                    ))}
                    <span className="ml-auto text-[10px] font-mono text-[var(--muted)]">
                      {snap.cameraMode === 'walk'
                        ? 'WASD / Arrows walk · Q/E height'
                        : 'Drag orbit · Scroll zoom · Click terrain to probe SNR'}
                    </span>
                  </div>
                  {/* Quick actions exposed cleanly on narrow screens where header buttons hide */}
                  <div className="flex sm:hidden flex-wrap items-center gap-1.5 pt-1 border-t border-[var(--border)]">
                    <button type="button" aria-pressed={snap.journeyActive} onClick={() => goToJourneyStage(0)} className={statusBtnCls(snap.journeyActive)}>
                      Follow Signal
                    </button>
                    <button type="button" onClick={enterStation} className={statusBtnCls(false)}>
                      Station
                    </button>
                    <button type="button" aria-pressed={snap.xrayMode} onClick={() => (snap.xrayMode ? commWorldStore.patch({ xrayMode: false }) : openXRay())} className={statusBtnCls(snap.xrayMode)}>
                      X-Ray
                    </button>
                  </div>
                </div>
              )}

              {dockTab === 'tx' && (
                <div className="grid grid-cols-1 md:grid-cols-[1.2fr_1fr] gap-3">
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] font-mono uppercase text-[var(--muted)] mr-1">Source</span>
                      {AUDIO_SOURCES.map((src) => (
                        <button
                          key={src.id}
                          type="button"
                          onClick={() => commWorldStore.updateParams({ audioSource: src.id })}
                          className={statusBtnCls(snap.params.audioSource === src.id)}
                        >
                          {src.label}
                        </button>
                      ))}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleToggleRecord()}
                        className={statusBtnCls(isRecording)}
                      >
                        {isRecording ? <Square className="w-3 h-3" /> : <Mic className="w-3 h-3" />}
                        {isRecording ? 'Stop Rec' : 'Record Voice'}
                      </button>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className={statusBtnCls(snap.params.audioSource === 'custom')}
                      >
                        <Upload className="w-3 h-3" /> Upload Audio
                      </button>
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="audio/*"
                        onChange={(e) => void handleFileUpload(e)}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={handlePlayOriginal}
                        className={statusBtnCls(playingKind === 'original')}
                      >
                        <Play className="w-3 h-3" />
                        {playingKind === 'original' ? 'Stop Original' : 'Play Original'}
                      </button>
                    </div>
                    {(audioMsg || playback || snap.params.customAudioName) && (
                      <div className="text-[10px] font-mono text-[var(--muted)]">
                        {audioMsg ?? playback ?? `Active file: ${snap.params.customAudioName}`}
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <label className="space-y-1">
                      <div className="flex justify-between font-mono text-[10px]">
                        <span className="text-[var(--muted)]">TX Power</span>
                        <strong>{snap.params.txPowerW} W</strong>
                      </div>
                      <input
                        type="range"
                        min={1}
                        max={100}
                        step={1}
                        value={snap.params.txPowerW}
                        onChange={(e) => commWorldStore.updateParams({ txPowerW: Number(e.target.value) })}
                        className="w-full accent-[var(--action)] cursor-pointer"
                      />
                    </label>

                    <label className="space-y-1">
                      <div className="flex justify-between font-mono text-[10px]">
                        <span className="text-[var(--muted)]">Noise σ</span>
                        <strong className="tabular-nums">
                          {snap.params.noiseLevel.toFixed(3)} ({activeProp.noiseFloorDbm.toFixed(0)} dBm)
                        </strong>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={0.25}
                        step={0.005}
                        value={snap.params.noiseLevel}
                        onChange={(e) => commWorldStore.updateParams({ noiseLevel: Number(e.target.value) })}
                        className="w-full accent-[var(--action)] cursor-pointer"
                      />
                    </label>

                    <label className="flex items-center gap-2 col-span-2 cursor-pointer text-[var(--ink-secondary)]">
                      <input
                        type="checkbox"
                        checked={snap.params.awgnEnabled}
                        onChange={(e) => commWorldStore.updateParams({ awgnEnabled: e.target.checked })}
                        className="accent-[var(--action)] cursor-pointer"
                      />
                      Enable additive white Gaussian channel noise (AWGN)
                    </label>
                  </div>
                </div>
              )}

              {dockTab === 'mod' && (
                <div className="grid grid-cols-1 md:grid-cols-[1.45fr_1fr] gap-3">
                  <div className="space-y-2">
                    <div className="flex flex-wrap gap-1">
                      {MOD_SCHEMES.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => commWorldStore.updateParams({ scheme: m.id })}
                          className={statusBtnCls(snap.params.scheme === m.id)}
                          title={m.label}
                        >
                          {m.short}
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-3 gap-y-2">
                      <label className="space-y-0.5">
                        <div className="flex justify-between font-mono text-[10px]">
                          <span className="text-[var(--muted)]">fₘ</span>
                          <strong>{fmtFreq(snap.params.fmHz)}</strong>
                        </div>
                        <input
                          type="range"
                          min={200}
                          max={2400}
                          step={50}
                          value={snap.params.fmHz}
                          onChange={(e) => commWorldStore.updateParams({ fmHz: Number(e.target.value) })}
                          className="w-full accent-[var(--action)] cursor-pointer"
                        />
                      </label>

                      <label className="space-y-0.5">
                        <div className="flex justify-between font-mono text-[10px]">
                          <span className="text-[var(--muted)]">f꜀</span>
                          <strong>{fmtFreq(snap.params.fcHz)}</strong>
                        </div>
                        <input
                          type="range"
                          min={4500}
                          max={15000}
                          step={100}
                          value={snap.params.fcHz}
                          onChange={(e) => commWorldStore.updateParams({ fcHz: Number(e.target.value) })}
                          className="w-full accent-[var(--action)] cursor-pointer"
                        />
                      </label>

                      <label className="space-y-0.5">
                        <div className="flex justify-between font-mono text-[10px]">
                          <span className="text-[var(--muted)]">Aₘ</span>
                          <strong className="tabular-nums">{snap.params.AmV.toFixed(1)} V</strong>
                        </div>
                        <input
                          type="range"
                          min={0.2}
                          max={2.0}
                          step={0.1}
                          value={snap.params.AmV}
                          onChange={(e) => commWorldStore.updateParams({ AmV: Number(e.target.value) })}
                          className="w-full accent-[var(--action)] cursor-pointer"
                        />
                      </label>

                      <label className="space-y-0.5">
                        <div className="flex justify-between font-mono text-[10px]">
                          <span className="text-[var(--muted)]">A꜀</span>
                          <strong className="tabular-nums">{snap.params.AcV.toFixed(1)} V</strong>
                        </div>
                        <input
                          type="range"
                          min={0.5}
                          max={3.0}
                          step={0.1}
                          value={snap.params.AcV}
                          onChange={(e) => commWorldStore.updateParams({ AcV: Number(e.target.value) })}
                          className="w-full accent-[var(--action)] cursor-pointer"
                        />
                      </label>

                      {snap.params.scheme === 'AM' && (
                        <label className="space-y-0.5">
                          <div className="flex justify-between font-mono text-[10px]">
                            <span className="text-[var(--muted)]">Index μ</span>
                            <strong className={snap.params.mu > 1.01 ? 'text-[#ef4444]' : ''}>
                              {snap.params.mu.toFixed(2)}
                            </strong>
                          </div>
                          <input
                            type="range"
                            min={0.1}
                            max={1.6}
                            step={0.05}
                            value={snap.params.mu}
                            onChange={(e) => commWorldStore.updateParams({ mu: Number(e.target.value) })}
                            className="w-full accent-[var(--action)] cursor-pointer"
                          />
                        </label>
                      )}

                      {snap.params.scheme === 'SSB' && (
                        <div className="flex items-end gap-1">
                          {(['USB', 'LSB'] as const).map((sb) => (
                            <button
                              key={sb}
                              type="button"
                              onClick={() => commWorldStore.updateParams({ ssbSideband: sb })}
                              className={`${statusBtnCls(snap.params.ssbSideband === sb)} flex-1 justify-center`}
                            >
                              {sb}
                            </button>
                          ))}
                        </div>
                      )}

                      {snap.params.scheme === 'VSB' && (
                        <label className="space-y-0.5">
                          <div className="flex justify-between font-mono text-[10px]">
                            <span className="text-[var(--muted)]">Vestige</span>
                            <strong>{Math.round(snap.params.vestigeRatio * 100)}%</strong>
                          </div>
                          <input
                            type="range"
                            min={0.1}
                            max={0.5}
                            step={0.05}
                            value={snap.params.vestigeRatio}
                            onChange={(e) => commWorldStore.updateParams({ vestigeRatio: Number(e.target.value) })}
                            className="w-full accent-[var(--action)] cursor-pointer"
                          />
                        </label>
                      )}

                      {snap.params.scheme === 'FM' && (
                        <label className="space-y-0.5">
                          <div className="flex justify-between font-mono text-[10px]">
                            <span className="text-[var(--muted)]">Δf</span>
                            <strong>{fmtFreq(snap.params.deltaFHz)}</strong>
                          </div>
                          <input
                            type="range"
                            min={200}
                            max={5000}
                            step={100}
                            value={snap.params.deltaFHz}
                            onChange={(e) => commWorldStore.updateParams({ deltaFHz: Number(e.target.value) })}
                            className="w-full accent-[var(--action)] cursor-pointer"
                          />
                        </label>
                      )}

                      {snap.params.scheme === 'PM' && (
                        <label className="space-y-0.5">
                          <div className="flex justify-between font-mono text-[10px]">
                            <span className="text-[var(--muted)]">kₚ</span>
                            <strong>{snap.params.kpRadPerV.toFixed(2)} rad/V</strong>
                          </div>
                          <input
                            type="range"
                            min={0.2}
                            max={3.0}
                            step={0.1}
                            value={snap.params.kpRadPerV}
                            onChange={(e) => commWorldStore.updateParams({ kpRadPerV: Number(e.target.value) })}
                            className="w-full accent-[var(--action)] cursor-pointer"
                          />
                        </label>
                      )}

                      <label className="space-y-0.5">
                        <div className="flex justify-between font-mono text-[10px]">
                          <span className="text-[var(--muted)]">LO φ err</span>
                          <strong>{snap.params.localPhaseErrorDeg}°</strong>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={180}
                          step={5}
                          value={snap.params.localPhaseErrorDeg}
                          onChange={(e) => commWorldStore.updateParams({ localPhaseErrorDeg: Number(e.target.value) })}
                          className="w-full accent-[var(--action)] cursor-pointer"
                        />
                      </label>
                    </div>

                    <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] font-mono text-[var(--muted)]">
                      <span>Est. BW: <strong className="text-[var(--ink)]">{fmtFreq(scope.bandwidthHz)}</strong></span>
                      {snap.params.scheme === 'AM' && <span>AM tone eff: <strong className="text-[var(--ink)]">{scope.efficiencyPct.toFixed(1)}%</strong></span>}
                      {snap.params.scheme === 'FM' && (
                        <span>β: <strong className="text-[var(--ink)]">{scope.fmBeta.toFixed(2)}</strong></span>
                      )}
                      {snap.params.scheme === 'PM' && (
                        <span>Δθ: <strong className="text-[var(--ink)]">{scope.pmDeltaTheta.toFixed(2)} rad</strong></span>
                      )}
                      {(snap.params.fcHz + scope.bandwidthHz / 2 >= LAB_SAMPLE_RATE / 2 || snap.params.fcHz <= scope.bandwidthHz / 2) &&
                        <strong role="status">RF display may alias. Reduce bandwidth or recenter the carrier.</strong>}
                      {scope.isOvermodulated && (
                        <strong className="text-[#ef4444]">Overmodulated (μ &gt; 1)</strong>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 items-center">
                    <WaveformCanvas
                      primary={scope.modulated}
                      envelope={snap.params.scheme === 'AM' ? scope.upperEnvelope : null}
                      primaryColor="#0284c7"
                      label={`s(t) ${snap.params.scheme}`}
                      xLabel="23.2 ms"
                      height={92}
                      compact
                    />
                    <SpectrumCanvas
                      spectrum={scope.spectrum}
                      carrierFreqHz={snap.params.fcHz}
                      maxFreqHz={20000}
                      height={92}
                    />
                  </div>
                </div>
              )}

              {dockTab === 'rx' && (
                <div className="grid grid-cols-1 md:grid-cols-[1.35fr_1fr] gap-3">
                  <div className="space-y-2">
                    <div className="flex flex-wrap gap-1.5">
                      {RECEIVERS.map((r) => (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => selectReceiver(r.id)}
                          className={statusBtnCls(snap.activeReceiverId === r.id)}
                        >
                          {r.shortName}
                        </button>
                      ))}
                      <button type="button" onClick={openXRay} className={statusBtnCls(false)}>
                        <ScanEye className="w-3.5 h-3.5" /> Inspect X-Ray
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <label className="space-y-0.5">
                        <div className="flex justify-between font-mono text-[10px]">
                          <span className="text-[var(--muted)]">RX Tuning fᵣₓ</span>
                          <strong>{fmtFreq(snap.params.rxTuningFreqHz)}</strong>
                        </div>
                        <input
                          type="range"
                          min={4500}
                          max={15000}
                          step={100}
                          value={snap.params.rxTuningFreqHz}
                          onChange={(e) => commWorldStore.updateParams({ rxTuningFreqHz: Number(e.target.value) })}
                          className="w-full accent-[var(--action)] cursor-pointer"
                        />
                      </label>

                      <label className="space-y-0.5">
                        <div className="flex justify-between font-mono text-[10px]">
                          <span className="text-[var(--muted)]">Volume</span>
                          <strong>{Math.round(snap.params.rxVolume * 100)}%</strong>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.05}
                          value={snap.params.rxVolume}
                          onChange={(e) => commWorldStore.updateParams({ rxVolume: Number(e.target.value) })}
                          className="w-full accent-[var(--action)] cursor-pointer"
                        />
                      </label>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={handlePlayRecovered}
                        className={statusBtnCls(playingKind === 'recovered')}
                      >
                        <Volume2 className="w-3.5 h-3.5" />
                        {playingKind === 'recovered' ? 'Stop Audio' : `Play ${activeReceiver.shortName} Audio`}
                      </button>
                      <button
                        type="button"
                        disabled={snap.params.fcHz > 15000}
                        onClick={() => commWorldStore.updateParams({ rxTuningFreqHz: snap.params.fcHz })}
                        className={statusBtnCls(false)}
                      >
                        Tune to f꜀
                      </button>
                      <span className="text-[10px] font-mono text-[var(--muted)]">
                        {activeProp.rxPowerDbm.toFixed(1)} dBm ·{' '}
                        <strong style={{ color: activeProp.colorHex }}>{activeProp.snrDb.toFixed(1)} dB SNR</strong> ·{' '}
                        {Math.round(activeProp.distanceM)} m · {activeProp.obstructionType}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <WaveformCanvas
                      primary={scope.recovered}
                      secondary={scope.message}
                      primaryColor="#10b981"
                      secondaryColor="rgba(100,116,139,0.55)"
                      label={`RECOVERED vs m(t) · Corr ${scope.correlationPct.toFixed(0)}%`}
                      xLabel="23.2 ms"
                      height={84}
                      compact
                    />
                  </div>
                </div>
              )}

              {dockTab === 'experiments' && (
                <div className="space-y-2">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                    {COMM_EXPERIMENTS.map((exp) => (
                      <button
                        key={exp.id}
                        type="button"
                        onClick={() => applyExperiment(exp)}
                        className={`text-left rounded border p-2 cursor-pointer transition-colors ${
                          snap.activeExperimentId === exp.id
                            ? 'bg-[var(--action)] text-[var(--on-action)] border-[var(--action)]'
                            : 'bg-[var(--raised)] text-[var(--ink)] border-[var(--border)] hover:border-[var(--action)]'
                        }`}
                      >
                        <div className="text-[10.5px] font-bold truncate">{exp.title}</div>
                      </button>
                    ))}
                  </div>
                  {activeExp && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-[var(--border)] bg-[var(--raised)] px-2.5 py-1.5 text-[10.5px]">
                      <div className="min-w-0 flex-1">
                        <strong className="text-[var(--ink)]">{activeExp.objective}</strong>{' '}
                        <span className="text-[var(--muted)]">{activeExp.observationPrompt}</span>
                      </div>
                      <div className="font-mono text-[10px] shrink-0 space-x-2">
                        <span>SNR <strong>{activeProp.snrDb.toFixed(1)} dB</strong></span>
                        <span>BW <strong>{fmtFreq(scope.bandwidthHz)}</strong></span>
                        <span>Corr <strong>{scope.correlationPct.toFixed(0)}%</strong></span>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {dockTab === 'journey' && (
                <div className="space-y-2">
                  <div className="grid grid-cols-3 sm:grid-cols-9 gap-1">
                    {SIGNAL_JOURNEY_STAGES.map((st, idx) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => goToJourneyStage(idx)}
                        className={`rounded border px-1.5 py-1.5 text-[10px] font-semibold cursor-pointer truncate ${
                          snap.journeyActive && snap.journeyStageIndex === idx
                            ? 'bg-[var(--action)] text-[var(--on-action)] border-[var(--action)]'
                            : 'bg-[var(--raised)] text-[var(--ink)] border-[var(--border)] hover:border-[var(--action)]'
                        }`}
                      >
                        {idx + 1}. {st.shortTitle}
                      </button>
                    ))}
                  </div>
                  <p className="text-[10px] font-mono text-[var(--muted)]">
                    Click any stage to fly the camera through Voice → Message → Modulation → Transmitter → Antenna → Channel → Receiver → Demodulation → Recovered Audio.
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      </div>}
    </div>
  );
};

export default CommWorldView;
