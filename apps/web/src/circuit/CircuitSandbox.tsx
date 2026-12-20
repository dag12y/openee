import { editCircuit, resolveTarget } from "../ai/circuit-graph";
import { attachEditor } from "../ai/circuit-bridge";
import { schematic } from "../ai/schematic";
import { analogPresets, type Drawing } from "../ai/draw";
import type React from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CircuitCanvas, type PopupAnchorPos } from "./CircuitCanvas";
import { ComponentParamEditor } from "./ComponentParamEditor";
import { LatexFormula } from "./LatexFormula";
import { OscilloscopePanel, computeChannelStats } from "./OscilloscopePanel";
import { SchematicSymbol } from "./SchematicSymbols";
import {
  SpectrumAnalyzerPanel,
  type NetChoice,
  type SourceChoice,
  type WorkspaceFreqContext,
  type WorkspaceFreqSource,
} from "./SpectrumAnalyzerPanel";
import {
  CIRCUIT_PRESETS,
  COMPONENT_DEFS,
  PALETTE_CATEGORIES,
  applyModelModeDefaults,
  createComponent,
  formatEngineering,
  getComponentPinsWorld,
  getInherentDetails,
  snapToGrid,
} from "./catalog";
import { compileCircuitToSpice } from "./netlist";
import type {
  CircuitComponent,
  CircuitDocument,
  CircuitWire,
  ComponentParams,
  ComponentType,
  ModelMode,
  PinWorldPos,
  SolverSnapshot,
  SpectralAnalysisResult,
  WireEndpoint,
  WireTarget,
  WorkerMessage,
} from "./types";

export interface CircuitLaunchParams {
  preset?: string;
  fc?: number;
  fm?: number;
  ac?: number;
  am?: number;
  mu?: number;
  df?: number;
  kp?: number;
  sb?: string;
  rv?: number;
}

const MAX_HISTORY = 40;
const CIRCUIT_AUTOSAVE_KEY = "openee-circuit-autosave";

interface CircuitHistoryState {
  drawing?: { name: string; presetId: string; zoom: number; pan: { x: number; y: number } };
  components: CircuitComponent[];
  wires: CircuitWire[];
}

interface PersistedCircuitPayload extends CircuitDocument {
  presetId?: string;
  viewport?: {
    zoom: number;
    pan: { x: number; y: number };
  };
}

function cloneState(
  components: readonly CircuitComponent[],
  wires: readonly CircuitWire[],
): CircuitHistoryState {
  return {
    components: components.map(c => ({ ...c, params: { ...c.params } })),
    wires: wires.map(w => ({ ...w, from: { ...w.from }, to: { ...w.to } })),
  };
}

function cloneDoc(doc: CircuitDocument): CircuitHistoryState {
  return cloneState(doc.components, doc.wires);
}

function clampNum(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function buildPresetFromLaunch(launch?: CircuitLaunchParams): {
  presetId: string;
  circuitName: string;
  components: CircuitComponent[];
  wires: CircuitWire[];
} {
  if (!launch?.preset) {
    return {
      presetId: "",
      circuitName: "Untitled Circuit",
      components: [],
      wires: [],
    };
  }

  const found = CIRCUIT_PRESETS.find(p => p.id === launch.preset);
  if (!found) {
    return {
      presetId: "",
      circuitName: "Untitled Circuit",
      components: [],
      wires: [],
    };
  }

  const cloned = cloneDoc(found.document);
  const fcRaw = launch.fc;
  const fmRaw = launch.fm;

  if (found.id === "am-dsb-fc") {
    const fc = clampNum(fcRaw ?? 10000, 200, 40000);
    const fm = clampNum(fmRaw ?? 500, 20, Math.max(30, fc * 0.3));
    const fcScale = 10000 / fc;
    const fmScale = 500 / fm;
    const mu = clampNum(launch.mu ?? 0.5, 0.05, 1.5);
    const acScale = clampNum((launch.ac ?? 2) / 2, 0.35, 2.5);

    for (const c of cloned.components) {
      if (c.id === "v_c") {
        c.params.frequency = fc;
        c.params.voltage = Number(clampNum(0.08 * acScale, 0.03, 0.16).toFixed(3));
      } else if (c.id === "v_m") {
        c.params.frequency = fm;
        c.params.voltage = Number(clampNum(2.5 * (mu / 0.5), 0.3, 5.5).toFixed(2));
      } else if (c.id === "l_t") {
        c.params.inductance = Number((2.5e-3 * fcScale).toExponential(3));
      } else if (c.id === "c_t" || c.id === "c_b" || c.id === "c_out") {
        c.params.capacitance = Number(((c.params.capacitance ?? 100e-9) * fcScale).toExponential(3));
      } else if (c.id === "c_m") {
        c.params.capacitance = Number((10e-6 * fmScale).toExponential(3));
      } else if (c.id === "c_env") {
        c.params.capacitance = Number(clampNum(22e-9 * fmScale, 2e-9, 2e-6).toExponential(3));
      }
    }
  } else if (found.id === "am-dsb-sc") {
    const fc = clampNum(fcRaw ?? 10000, 2000, 40000);
    const fm = clampNum(fmRaw ?? 400, 100, Math.max(150, fc * 0.25));
    const fcScale = 10000 / fc;
    const fmScale = 400 / fm;
    for (const c of cloned.components) {
      if (c.id === "v_c") {
        c.params.frequency = fc;
        if (launch.ac !== undefined) c.params.voltage = Number(clampNum(launch.ac * 1.5, 1.5, 8).toFixed(2));
      } else if (c.id === "v_m") {
        c.params.frequency = fm;
        if (launch.am !== undefined) c.params.voltage = Number(clampNum(launch.am, 0.4, 3.5).toFixed(2));
      } else if (c.id === "tc1") {
        c.params.inductance = Number((5e-3 * fcScale).toExponential(3));
      } else if (c.id === "c_lpf") {
        c.params.capacitance = Number(clampNum(100e-9 * fmScale, 5e-9, 1e-6).toExponential(3));
      }
    }
  } else if (found.id === "ssb-filter") {
    const fc = clampNum(fcRaw ?? 10000, 3000, 30000);
    const fm = clampNum(fmRaw ?? 1000, 200, Math.max(300, fc * 0.25));
    const fcScale = 10000 / fc;
    const isLsb = launch.sb?.toUpperCase() === "LSB";
    const targetBand = isLsb ? Math.max(1500, fc - fm) : fc + fm;
    const tankScale = 11000 / targetBand;
    for (const c of cloned.components) {
      if (c.id === "v_c") {
        c.params.frequency = fc;
      } else if (c.id === "v_m") {
        c.params.frequency = fm;
      } else if (c.id === "tc1") {
        c.params.inductance = Number((5e-3 * fcScale).toExponential(3));
      } else if (c.id === "y1") {
        c.params.motionalL = Number((14e-3 * tankScale).toExponential(3));
        c.params.motionalC = Number((15e-9 * tankScale).toExponential(3));
      } else if (c.id === "l_p") {
        c.params.inductance = Number((2.1e-3 * tankScale).toExponential(3));
      } else if (c.id === "c_p") {
        c.params.capacitance = Number((100e-9 * tankScale).toExponential(3));
      } else if (c.id === "c_lpf") {
        c.params.capacitance = Number(clampNum(47e-9 * (1000 / fm), 5e-9, 500e-9).toExponential(3));
      }
    }
  } else if (found.id === "vsb-filter") {
    const fc = clampNum(fcRaw ?? 10000, 3000, 30000);
    const fm = clampNum(fmRaw ?? 1000, 200, Math.max(300, fc * 0.25));
    const fcScale = 10000 / fc;
    const rv = clampNum(launch.rv ?? 0.25, 0.1, 0.5);
    for (const c of cloned.components) {
      if (c.id === "v_c") {
        c.params.frequency = fc;
      } else if (c.id === "v_m") {
        c.params.frequency = fm;
        if (launch.mu !== undefined) {
          c.params.voltage = Number(clampNum(2.5 * (launch.mu / 0.7), 0.4, 5).toFixed(2));
        }
      } else if (c.id === "l_v1") {
        c.params.inductance = Number((18e-3 * fcScale).toExponential(3));
      } else if (c.id === "c_v1" || c.id === "c_v2") {
        const rvAdj = 0.85 + rv * 0.6;
        c.params.capacitance = Number(((c.params.capacitance ?? 10e-9) * fcScale * rvAdj).toExponential(3));
      } else if (c.id === "c_env") {
        c.params.capacitance = Number(clampNum(22e-9 * (1000 / fm), 3e-9, 500e-9).toExponential(3));
      }
    }
  } else if (found.id === "fm-varactor") {
    const fc = clampNum(fcRaw ?? 12000, 3000, 40000);
    const fm = clampNum(fmRaw ?? 400, 100, Math.max(200, fc * 0.2));
    const df = clampNum(launch.df ?? 2500, 200, 8000);
    const fcScale = 12000 / fc;
    const fmScale = 400 / fm;
    for (const c of cloned.components) {
      if (c.id === "v_c") {
        c.params.frequency = fc;
      } else if (c.id === "v_m") {
        c.params.frequency = fm;
        c.params.voltage = Number(clampNum(0.8 + (df / 2500) * 1.2, 0.5, 3.0).toFixed(2));
      } else if (c.id === "l_mod" || c.id === "l_slp") {
        c.params.inductance = Number(((c.params.inductance ?? 1.2e-3) * fcScale).toExponential(3));
      } else if (c.id === "c_slp" || c.id === "c_coup") {
        c.params.capacitance = Number(((c.params.capacitance ?? 100e-9) * fcScale).toExponential(3));
      } else if (c.id === "c_env") {
        c.params.capacitance = Number(clampNum(33e-9 * fmScale, 4e-9, 470e-9).toExponential(3));
      }
    }
  } else if (found.id === "pm-varactor") {
    const fc = clampNum(fcRaw ?? 10000, 3000, 40000);
    const fm = clampNum(fmRaw ?? 400, 100, Math.max(200, fc * 0.2));
    const kp = clampNum(launch.kp ?? 1.0, 0.2, 3.5);
    const fcScale = 10000 / fc;
    const fmScale = 400 / fm;
    for (const c of cloned.components) {
      if (c.id === "v_c" || c.id === "v_ref") {
        c.params.frequency = fc;
      } else if (c.id === "v_m") {
        c.params.frequency = fm;
        c.params.voltage = Number(clampNum(kp * 2.2, 0.5, 3.2).toFixed(2));
      } else if (c.id === "c_lpf") {
        c.params.capacitance = Number(clampNum(47e-9 * fmScale, 5e-9, 470e-9).toExponential(3));
      } else if (c.id === "c_m") {
        c.params.capacitance = Number((47e-6 * fmScale).toExponential(3));
      } else if (c.id === "dv1") {
        c.params.cjo = Number((100e-9 * fcScale).toExponential(3));
      }
    }
  }

  return {
    presetId: found.id,
    circuitName: found.document.name,
    components: cloned.components,
    wires: cloned.wires,
  };
}

function hasUrlPresetQuery(launch?: CircuitLaunchParams): boolean {
  if (launch?.preset) return true;
  if (typeof window !== "undefined") {
    try {
      if (new URLSearchParams(window.location.search).get("preset")) return true;
    } catch {
      // ignore invalid URL search string
    }
  }
  return false;
}

function validateCircuitPayload(
  raw: unknown,
): { ok: true; data: PersistedCircuitPayload } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: "Invalid circuit file: expected a JSON object." };
  }
  const obj = raw as Record<string, unknown>;
  if (obj.version !== 1) {
    return { ok: false, error: "Unsupported circuit file version (expected version: 1)." };
  }
  if (typeof obj.name !== "string") {
    return { ok: false, error: "Invalid circuit file: missing string \"name\" field." };
  }
  if (!Array.isArray(obj.components) || !Array.isArray(obj.wires)) {
    return { ok: false, error: "Invalid circuit file: \"components\" and \"wires\" must be arrays." };
  }

  const parsedComps: CircuitComponent[] = [];
  const compById = new Map<string, CircuitComponent>();

  for (let i = 0; i < obj.components.length; i++) {
    const item = obj.components[i];
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      return { ok: false, error: `Invalid component entry at index ${i}.` };
    }
    const c = item as Record<string, unknown>;
    if (typeof c.id !== "string" || c.id.trim().length === 0) {
      return { ok: false, error: `Component at index ${i} is missing a valid id.` };
    }
    if (compById.has(c.id)) {
      return { ok: false, error: `Duplicate component id "${c.id}".` };
    }
    if (typeof c.type !== "string" || !Object.prototype.hasOwnProperty.call(COMPONENT_DEFS, c.type)) {
      return { ok: false, error: `Component "${c.id}" has unknown type "${String(c.type)}".` };
    }
    const compType = c.type as ComponentType;
    if (typeof c.x !== "number" || !Number.isFinite(c.x) || typeof c.y !== "number" || !Number.isFinite(c.y)) {
      return { ok: false, error: `Component "${c.id}" has invalid coordinates.` };
    }
    if (c.rotation !== 0 && c.rotation !== 90 && c.rotation !== 180 && c.rotation !== 270) {
      return { ok: false, error: `Component "${c.id}" has invalid rotation (must be 0, 90, 180, or 270).` };
    }
    if (c.params !== undefined && (!c.params || typeof c.params !== "object" || Array.isArray(c.params))) {
      return { ok: false, error: `Component "${c.id}" has invalid params object.` };
    }

    const def = COMPONENT_DEFS[compType];
    const comp: CircuitComponent = {
      id: c.id,
      type: compType,
      x: c.x,
      y: c.y,
      rotation: c.rotation,
      params: {
        ...def.defaultParams,
        ...((c.params as ComponentParams | undefined) ?? {}),
      },
    };
    parsedComps.push(comp);
    compById.set(comp.id, comp);
  }

  const parsedWires: CircuitWire[] = [];
  const wireIds = new Set<string>();

  for (let i = 0; i < obj.wires.length; i++) {
    const item = obj.wires[i];
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      return { ok: false, error: `Invalid wire entry at index ${i}.` };
    }
    const w = item as Record<string, unknown>;
    if (typeof w.id !== "string" || w.id.trim().length === 0) {
      return { ok: false, error: `Wire at index ${i} is missing a valid id.` };
    }
    if (wireIds.has(w.id)) {
      return { ok: false, error: `Duplicate wire id "${w.id}".` };
    }
    wireIds.add(w.id);

    const from = w.from as Record<string, unknown> | undefined;
    const to = w.to as Record<string, unknown> | undefined;
    if (
      !from || typeof from !== "object" || Array.isArray(from) ||
      typeof from.componentId !== "string" || typeof from.pinId !== "string" ||
      !to || typeof to !== "object" || Array.isArray(to) ||
      typeof to.componentId !== "string" || typeof to.pinId !== "string"
    ) {
      return { ok: false, error: `Wire "${w.id}" has invalid endpoints.` };
    }

    const fromComp = compById.get(from.componentId);
    const toComp = compById.get(to.componentId);
    if (!fromComp || !toComp) {
      return { ok: false, error: `Wire "${w.id}" references a missing component.` };
    }
    const fromHasPin = COMPONENT_DEFS[fromComp.type].pins.some(p => p.id === from.pinId);
    const toHasPin = COMPONENT_DEFS[toComp.type].pins.some(p => p.id === to.pinId);
    if (!fromHasPin || !toHasPin) {
      return { ok: false, error: `Wire "${w.id}" references an unknown pin.` };
    }

    parsedWires.push({
      id: w.id,
      from: { componentId: from.componentId, pinId: from.pinId },
      to: { componentId: to.componentId, pinId: to.pinId },
      ...(typeof w.bendOffset === "number" && Number.isFinite(w.bendOffset) ? { bendOffset: w.bendOffset } : {}),
      ...(typeof w.bendY === "number" && Number.isFinite(w.bendY) ? { bendY: w.bendY } : {}),
    });
  }

  let viewport: PersistedCircuitPayload["viewport"];
  if (obj.viewport && typeof obj.viewport === "object" && !Array.isArray(obj.viewport)) {
    const vp = obj.viewport as Record<string, unknown>;
    const vpPan = vp.pan as Record<string, unknown> | undefined;
    if (
      typeof vp.zoom === "number" &&
      Number.isFinite(vp.zoom) &&
      vpPan &&
      typeof vpPan === "object" &&
      !Array.isArray(vpPan) &&
      typeof vpPan.x === "number" &&
      Number.isFinite(vpPan.x) &&
      typeof vpPan.y === "number" &&
      Number.isFinite(vpPan.y)
    ) {
      viewport = {
        zoom: clampNum(vp.zoom, 0.25, 4),
        pan: { x: vpPan.x, y: vpPan.y },
      };
    }
  }

  const presetId = typeof obj.presetId === "string" ? obj.presetId : undefined;
  const cleanName = obj.name.trim() || "Untitled Circuit";

  return {
    ok: true,
    data: {
      version: 1,
      name: cleanName,
      components: parsedComps,
      wires: parsedWires,
      ...(presetId ? { presetId } : {}),
      ...(viewport ? { viewport } : {}),
    },
  };
}

function loadInitialCircuitState(launch?: CircuitLaunchParams): {
  presetId: string;
  circuitName: string;
  components: CircuitComponent[];
  wires: CircuitWire[];
  zoom: number;
  pan: { x: number; y: number };
} {
  if (hasUrlPresetQuery(launch)) {
    const fromPreset = buildPresetFromLaunch(launch);
    return {
      ...fromPreset,
      zoom: 1,
      pan: { x: 20, y: 20 },
    };
  }

  if (typeof window !== "undefined") {
    try {
      const savedRaw = window.localStorage.getItem(CIRCUIT_AUTOSAVE_KEY);
      if (savedRaw) {
        const parsed = JSON.parse(savedRaw) as unknown;
        const validated = validateCircuitPayload(parsed);
        if (validated.ok) {
          return {
            presetId: validated.data.presetId ?? "",
            circuitName: validated.data.name,
            components: validated.data.components,
            wires: validated.data.wires,
            zoom: validated.data.viewport?.zoom ?? 1,
            pan: validated.data.viewport?.pan ?? { x: 20, y: 20 },
          };
        }
      }
    } catch {
      // Ignore corrupted autosave payload and start clean
    }
  }

  return {
    presetId: "",
    circuitName: "Untitled Circuit",
    components: [],
    wires: [],
    zoom: 1,
    pan: { x: 20, y: 20 },
  };
}

function autoConnectCoincidentPins(comps: CircuitComponent[], wires: CircuitWire[]): { comps: CircuitComponent[]; wires: CircuitWire[] } {
  let nextWires = wires.slice();
  const allPins: PinWorldPos[] = [];
  for (const c of comps) {
    allPins.push(...getComponentPinsWorld(c));
  }

  for (let i = 0; i < allPins.length; i++) {
    for (let j = i + 1; j < allPins.length; j++) {
      const p1 = allPins[i]!;
      const p2 = allPins[j]!;
      if (p1.componentId === p2.componentId) continue;
      const dist = Math.hypot(p1.x - p2.x, p1.y - p2.y);
      if (dist <= 16) {
        const alreadyConnected = nextWires.some(w =>
          (w.from.componentId === p1.componentId && w.from.pinId === p1.pinId && w.to.componentId === p2.componentId && w.to.pinId === p2.pinId) ||
          (w.from.componentId === p2.componentId && w.from.pinId === p2.pinId && w.to.componentId === p1.componentId && w.to.pinId === p1.pinId)
        );
        if (!alreadyConnected) {
          nextWires.push({
            id: `w_auto_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            from: { componentId: p1.componentId, pinId: p1.pinId },
            to: { componentId: p2.componentId, pinId: p2.pinId },
          });
        }
      }
    }
  }
  return { comps, wires: nextWires };
}

function resolveWireTarget(
  target: WireTarget,
  comps: CircuitComponent[],
  wires: CircuitWire[],
): { endpoint: WireEndpoint; comps: CircuitComponent[]; wires: CircuitWire[] } {
  if (target.kind === "pin") {
    return {
      endpoint: { componentId: target.pin.componentId, pinId: target.pin.pinId },
      comps,
      wires,
    };
  }

  const jx = snapToGrid(target.x);
  const jy = snapToGrid(target.y);
  let junction = comps.find(c => c.type === "junction" && c.x === jx && c.y === jy);
  let nextComps = comps;
  if (!junction) {
    junction = createComponent("junction", jx, jy, comps);
    nextComps = [...comps, junction];
  }

  const jEndpoint: WireEndpoint = { componentId: junction.id, pinId: "j" };
  const tappedWire = wires.find(w => w.id === target.wireId);
  let nextWires = wires;
  if (tappedWire) {
    const suffix = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const splitA: CircuitWire = {
      id: `w_sa_${suffix}`,
      from: tappedWire.from,
      to: jEndpoint,
    };
    const splitB: CircuitWire = {
      id: `w_sb_${suffix}`,
      from: jEndpoint,
      to: tappedWire.to,
    };
    nextWires = [
      ...wires.filter(w => w.id !== target.wireId),
      splitA,
      splitB,
    ];
  }

  return { endpoint: jEndpoint, comps: nextComps, wires: nextWires };
}

export function CircuitSandbox({ initialLaunch }: { initialLaunch?: CircuitLaunchParams } = {}) {
  const initialBuild = useMemo(() => loadInitialCircuitState(initialLaunch), [initialLaunch]);
  const [presetId, setPresetId] = useState<string>(initialBuild.presetId);
  const [circuitName, setCircuitName] = useState<string>(initialBuild.circuitName);
  const [components, setComponents] = useState<CircuitComponent[]>(initialBuild.components);
  const [wires, setWires] = useState<CircuitWire[]>(initialBuild.wires);
  const [past, setPast] = useState<CircuitHistoryState[]>([]);
  const [future, setFuture] = useState<CircuitHistoryState[]>([]);

  const [selectedCompIds, setSelectedCompIds] = useState<string[]>([]);
  const [editingCompId, setEditingCompId] = useState<string | null>(null);
  const [selectedWireIds, setSelectedWireIds] = useState<string[]>([]);
  const [boxSelectMode, setBoxSelectMode] = useState<boolean>(false);
  const [placingType, setPlacingType] = useState<ComponentType | null>(null);
  const [running, setRunning] = useState<boolean>(true);
  const [speed, setSpeed] = useState<number>(0.025);
  const [zoom, setZoom] = useState<number>(initialBuild.zoom);
  const [pan, setPan] = useState<{ x: number; y: number }>(initialBuild.pan);
  const [snapshot, setSnapshot] = useState<SolverSnapshot | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [ioNotice, setIoNotice] = useState<{ kind: "error" | "info"; text: string } | null>(null);

  const [leftDrawerOpen, setLeftDrawerOpen] = useState<boolean>(false);
  const [rightDrawerOpen, setRightDrawerOpen] = useState<boolean>(false);
  const [outputTab, setOutputTab] = useState<"all" | "meters" | "nodes">("all");
  const [paletteQuery, setPaletteQuery] = useState<string>("");

  // Small anchored popup states near pressed elements (persistent until '×' is pressed)
  const [detailsCompId, setDetailsCompId] = useState<string | null>(null);
  const [metersOpen, setMetersOpen] = useState<boolean>(false);
  const [diagDismissedKey, setDiagDismissedKey] = useState<string | null>(null);
  const [diagManualOpen, setDiagManualOpen] = useState<boolean>(false);
  const [oscPromptCompId, setOscPromptCompId] = useState<string | null>(null);
  const [oscVisualOpen, setOscVisualOpen] = useState<boolean>(false);
  const [oscFullscreen, setOscFullscreen] = useState<boolean>(false);
  const [popupCustomPos, setPopupCustomPos] = useState<{ left: number; top: number } | null>(null);
  const [isPopupDragging, setIsPopupDragging] = useState<boolean>(false);

  // Spectral Characteristics Analyzer modal state
  const [spectrumOpen, setSpectrumOpen] = useState<boolean>(false);
  const [spectrumFullscreen, setSpectrumFullscreen] = useState<boolean>(false);
  const [spectrumLoading, setSpectrumLoading] = useState<boolean>(false);
  const [spectralResult, setSpectralResult] = useState<SpectralAnalysisResult | null>(null);
  const [spectrumProbeNet, setSpectrumProbeNet] = useState<string>("");
  const [spectrumSourceId, setSpectrumSourceId] = useState<string | null>(null);
  const [viewportHeight, setViewportHeight] = useState<number>(() =>
    typeof window !== "undefined" ? window.innerHeight : 800,
  );

  useEffect(() => {
    const onResize = () => setViewportHeight(window.innerHeight);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const workerRef = useRef<Worker | null>(null);
  const debounceRef = useRef<number | null>(null);
  const moveStartRef = useRef<CircuitHistoryState | null>(null);
  const paramBatchTimerRef = useRef<number | null>(null);
  const popupWinRef = useRef<HTMLDivElement | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const leftTagRef = useRef<HTMLDivElement | null>(null);
  const leftDrawerRef = useRef<HTMLElement | null>(null);
  const rightTagRef = useRef<HTMLDivElement | null>(null);
  const rightDrawerRef = useRef<HTMLElement | null>(null);
  const leftHoverTimerRef = useRef<number | null>(null);
  const rightHoverTimerRef = useRef<number | null>(null);
  const draggingPaletteRef = useRef<boolean>(false);
  const componentsRef = useRef(components);
  componentsRef.current = components;
  const wiresRef = useRef(wires);
  wiresRef.current = wires;
  const selectedCompIdsRef = useRef(selectedCompIds);
  selectedCompIdsRef.current = selectedCompIds;

  const openLeftDrawerOnHover = useCallback(() => {
    if (leftHoverTimerRef.current !== null) {
      window.clearTimeout(leftHoverTimerRef.current);
      leftHoverTimerRef.current = null;
    }
    setLeftDrawerOpen(true);
  }, []);

  const scheduleLeftDrawerClose = useCallback((delayMs = 240) => {
    if (leftHoverTimerRef.current !== null) {
      window.clearTimeout(leftHoverTimerRef.current);
    }
    leftHoverTimerRef.current = window.setTimeout(() => {
      leftHoverTimerRef.current = null;
      if (draggingPaletteRef.current) return;
      if (leftTagRef.current?.matches(":hover") || leftDrawerRef.current?.matches(":hover")) return;
      if (leftDrawerRef.current?.contains(document.activeElement)) return;
      setLeftDrawerOpen(false);
    }, delayMs);
  }, []);

  const openRightDrawerOnHover = useCallback(() => {
    if (rightHoverTimerRef.current !== null) {
      window.clearTimeout(rightHoverTimerRef.current);
      rightHoverTimerRef.current = null;
    }
    setRightDrawerOpen(true);
  }, []);

  const scheduleRightDrawerClose = useCallback((delayMs = 240) => {
    if (rightHoverTimerRef.current !== null) {
      window.clearTimeout(rightHoverTimerRef.current);
    }
    rightHoverTimerRef.current = window.setTimeout(() => {
      rightHoverTimerRef.current = null;
      if (rightTagRef.current?.matches(":hover") || rightDrawerRef.current?.matches(":hover")) return;
      if (rightDrawerRef.current?.contains(document.activeElement)) return;
      setRightDrawerOpen(false);
    }, delayMs);
  }, []);

  // Automatically persist current CircuitDocument + viewport to localStorage
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      if (components.length === 0 && wires.length === 0) {
        window.localStorage.removeItem(CIRCUIT_AUTOSAVE_KEY);
        return;
      }
      const payload: PersistedCircuitPayload = {
        version: 1,
        name: circuitName,
        components: components.map(c => ({ ...c, params: { ...c.params } })),
        wires: wires.map(w => ({ ...w, from: { ...w.from }, to: { ...w.to } })),
        ...(presetId ? { presetId } : {}),
        viewport: { zoom, pan: { ...pan } },
      };
      window.localStorage.setItem(CIRCUIT_AUTOSAVE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota or private-browsing failures
    }
  }, [circuitName, presetId, components, wires, zoom, pan]);

  useEffect(() => {
    const worker = new Worker(new URL("./spice.worker.ts", import.meta.url), {
      type: "module",
    });
    workerRef.current = worker;

    worker.onmessage = (event: MessageEvent<WorkerMessage>) => {
      const msg = event.data;
      if (msg.type === "snapshot") {
        setSnapshot(msg.snapshot);
        setStatusError(null);
      } else if (msg.type === "spectral") {
        setSpectralResult(msg.result);
        setSpectrumLoading(false);
      }
    };

    worker.onerror = err => {
      setStatusError(err.message || "ngspice worker error.");
      setSpectrumLoading(false);
    };

    worker.postMessage({ type: "setCircuit", components, wires, resetState: true });
    worker.postMessage({ type: "setSpeed", simSecondsPerRealSecond: speed });
    worker.postMessage({ type: "setRunning", running });

    return () => {
      if (debounceRef.current !== null) window.clearTimeout(debounceRef.current);
      if (paramBatchTimerRef.current !== null) window.clearTimeout(paramBatchTimerRef.current);
      if (leftHoverTimerRef.current !== null) window.clearTimeout(leftHoverTimerRef.current);
      if (rightHoverTimerRef.current !== null) window.clearTimeout(rightHoverTimerRef.current);
      worker.terminate();
      workerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pushCircuitToWorker = useCallback(
    (
      nextComps: readonly CircuitComponent[],
      nextWires: readonly CircuitWire[],
      debounceMs = 0,
      resetState = false,
    ) => {
      if (debounceRef.current !== null) {
        window.clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }
      const send = () => {
        workerRef.current?.postMessage({
          type: "setCircuit",
          components: nextComps,
          wires: nextWires,
          resetState,
        });
      };
      if (debounceMs > 0) {
        debounceRef.current = window.setTimeout(send, debounceMs);
      } else {
        send();
      }
    },
    [],
  );

  const pushHistorySnapshot = useCallback((prev: CircuitHistoryState) => {
    setPast(h => [...h.slice(-(MAX_HISTORY - 1)), prev]);
    setFuture([]);
  }, []);

  const handleViewportChange = useCallback((nextZoom: number, nextPan: { x: number; y: number }) => {
    setZoom(nextZoom);
    setPan(nextPan);
  }, []);

  const handleUndo = useCallback(() => {
    if (past.length === 0) return;
    const target = past[past.length - 1]!;
    const currentSnapshot = cloneState(components, wires);
    if (target.drawing) {
      currentSnapshot.drawing = {name: circuitName, presetId, zoom, pan};
      setCircuitName(target.drawing.name);
      setPresetId(target.drawing.presetId);
      handleViewportChange(target.drawing.zoom, target.drawing.pan);
      setIoNotice(null);
    }
    setPast(h => h.slice(0, -1));
    setFuture(f => [...f, currentSnapshot]);
    setComponents(target.components);
    setWires(target.wires);
    setSelectedCompIds(prev => prev.filter(id => target.components.some(c => c.id === id)));
    setSelectedWireIds(prev => prev.filter(id => target.wires.some(w => w.id === id)));
    setEditingCompId(null);
    pushCircuitToWorker(target.components, target.wires, 0);
  }, [past, components, wires, pushCircuitToWorker, circuitName, presetId, zoom, pan, handleViewportChange]);

  const handleRedo = useCallback(() => {
    if (future.length === 0) return;
    const target = future[future.length - 1]!;
    const currentSnapshot = cloneState(components, wires);
    if (target.drawing) {
      currentSnapshot.drawing = {name: circuitName, presetId, zoom, pan};
      setCircuitName(target.drawing.name);
      setPresetId(target.drawing.presetId);
      handleViewportChange(target.drawing.zoom, target.drawing.pan);
      setIoNotice(null);
    }
    setFuture(f => f.slice(0, -1));
    setPast(h => [...h.slice(-(MAX_HISTORY - 1)), currentSnapshot]);
    setComponents(target.components);
    setWires(target.wires);
    setSelectedCompIds(prev => prev.filter(id => target.components.some(c => c.id === id)));
    setSelectedWireIds(prev => prev.filter(id => target.wires.some(w => w.id === id)));
    setEditingCompId(null);
    pushCircuitToWorker(target.components, target.wires, 0);
  }, [future, components, wires, pushCircuitToWorker, circuitName, presetId, zoom, pan, handleViewportChange]);

  const handleDeleteSelected = useCallback(
    (compIdsToDelete: readonly string[], wireIdsToDelete: readonly string[]) => {
      if (compIdsToDelete.length === 0 && wireIdsToDelete.length === 0) return;
      pushHistorySnapshot(cloneState(components, wires));
      const delCompSet = new Set(compIdsToDelete);
      const delWireSet = new Set(wireIdsToDelete);
      const nextComps = components.filter(c => !delCompSet.has(c.id));
      const nextWires = wires.filter(
        w => !delWireSet.has(w.id) && !delCompSet.has(w.from.componentId) && !delCompSet.has(w.to.componentId),
      );
      setComponents(nextComps);
      setWires(nextWires);
      setSelectedCompIds(prev => prev.filter(id => !delCompSet.has(id)));
      setSelectedWireIds(prev => prev.filter(id => !delWireSet.has(id)));
      if (detailsCompId && delCompSet.has(detailsCompId)) {
        setDetailsCompId(null);
        setPopupCustomPos(null);
      }
      if (editingCompId && delCompSet.has(editingCompId)) {
        setEditingCompId(null);
        setPopupCustomPos(null);
      }
      if (oscPromptCompId && delCompSet.has(oscPromptCompId)) {
        setOscPromptCompId(null);
        setPopupCustomPos(null);
      }
      pushCircuitToWorker(nextComps, nextWires, 0);
    },
    [components, wires, detailsCompId, editingCompId, oscPromptCompId, pushHistorySnapshot, pushCircuitToWorker],
  );

  const handleDeleteComp = useCallback(
    (id: string) => {
      if (selectedCompIds.includes(id) && selectedCompIds.length > 1) {
        handleDeleteSelected(selectedCompIds, selectedWireIds);
      } else {
        handleDeleteSelected([id], []);
      }
    },
    [selectedCompIds, selectedWireIds, handleDeleteSelected],
  );

  const handleDeleteWire = useCallback(
    (id: string) => {
      handleDeleteSelected([], [id]);
    },
    [handleDeleteSelected],
  );

  const handleRotateComp = useCallback(
    (id: string) => {
      pushHistorySnapshot(cloneState(components, wires));
      setComponents(prev => {
        const targetIds = selectedCompIds.includes(id) && selectedCompIds.length > 1
          ? new Set(selectedCompIds)
          : new Set([id]);
        if (targetIds.size === 1) {
          return prev.map(c =>
            targetIds.has(c.id)
              ? { ...c, rotation: ((c.rotation + 90) % 360) as 0 | 90 | 180 | 270 }
              : c,
          );
        }
        const selected = prev.filter(c => targetIds.has(c.id));
        const cx = snapToGrid(selected.reduce((s, c) => s + c.x, 0) / selected.length);
        const cy = snapToGrid(selected.reduce((s, c) => s + c.y, 0) / selected.length);
        return prev.map(c => {
          if (!targetIds.has(c.id)) return c;
          const dx = c.x - cx;
          const dy = c.y - cy;
          return {
            ...c,
            x: snapToGrid(cx - dy),
            y: snapToGrid(cy + dx),
            rotation: ((c.rotation + 90) % 360) as 0 | 90 | 180 | 270,
          };
        });
      });
    },
    [components, wires, selectedCompIds, pushHistorySnapshot],
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;

      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "z") {
        e.preventDefault();
        handleUndo();
      } else if (
        (e.ctrlKey || e.metaKey) &&
        ((e.shiftKey && e.key.toLowerCase() === "z") || e.key.toLowerCase() === "y")
      ) {
        e.preventDefault();
        handleRedo();
      } else if (e.key === "Escape") {
        // Escape exits fullscreen graph modals, closes drawers, cancels placement & box select modes
        setOscFullscreen(false);
        setSpectrumFullscreen(false);
        setLeftDrawerOpen(false);
        setRightDrawerOpen(false);
        setPlacingType(null);
        setBoxSelectMode(false);
      } else if ((e.key === "Delete" || e.key === "Backspace") && (selectedCompIds.length > 0 || selectedWireIds.length > 0)) {
        e.preventDefault();
        handleDeleteSelected(selectedCompIds, selectedWireIds);
      } else if ((e.key === "r" || e.key === "R") && selectedCompIds.length > 0) {
        e.preventDefault();
        handleRotateComp(selectedCompIds[0]!);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedCompIds, selectedWireIds, handleUndo, handleRedo, handleDeleteSelected, handleRotateComp]);

  const handleToggleRunning = () => {
    const next = !running;
    setRunning(next);
    workerRef.current?.postMessage({ type: "setRunning", running: next });
  };

  const handleStepOnce = () => {
    if (running) {
      setRunning(false);
      workerRef.current?.postMessage({ type: "setRunning", running: false });
    }
    workerRef.current?.postMessage({ type: "stepOnce" });
  };

  const handleResetSim = () => {
    workerRef.current?.postMessage({ type: "reset" });
  };

  const handleSpeedChange = (nextSpeed: number) => {
    setSpeed(nextSpeed);
    workerRef.current?.postMessage({ type: "setSpeed", simSecondsPerRealSecond: nextSpeed });
  };

  const handleLoadPreset = (id: string) => {
    const found = CIRCUIT_PRESETS.find(p => p.id === id);
    if (!found) return;
    appendCircuit(found.document, found.id, false);
  };

  function appendCircuit(document: CircuitDocument, id: string, drawing: boolean) {
    const prev = cloneState(components, wires);
    if (drawing) prev.drawing = { name: circuitName, presetId, zoom, pan };
    const cloned = cloneDoc(document);

    let maxX = 40;
    for (const c of components) {
      if (c.x > maxX) maxX = c.x;
    }
    const targetX = components.length > 0 ? maxX + (drawing ? 320 : 180) : 100;
    const targetY = 100;

    let pMinX = Infinity;
    let pMinY = Infinity;
    for (const c of cloned.components) {
      if (c.x < pMinX) pMinX = c.x;
      if (c.y < pMinY) pMinY = c.y;
    }

    const shiftX = targetX - (pMinX === Infinity ? 0 : pMinX);
    const shiftY = targetY - (pMinY === Infinity ? 0 : pMinY);

    const idMap = new Map<string, string>();
    const timestamp = Date.now();
    const newComps = cloned.components.map((c, idx) => {
      const newId = `c_preset_${timestamp}_${idx}_${Math.random().toString(36).slice(2, 6)}`;
      idMap.set(c.id, newId);
      return {
        ...c,
        id: newId,
        x: snapToGrid(c.x + shiftX),
        y: snapToGrid(c.y + shiftY),
        params: { ...c.params },
      };
    });

    const newWires = cloned.wires.map((w, idx) => ({
      ...w,
      id: `w_preset_${timestamp}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
      from: { ...w.from, componentId: idMap.get(w.from.componentId) ?? w.from.componentId },
      to: { ...w.to, componentId: idMap.get(w.to.componentId) ?? w.to.componentId },
    }));

    const combinedComps = [...components, ...newComps];
    const combinedWires = [...wires, ...newWires];
    // Generated diagrams have explicit wires. Never join pins on an existing diagram.
    const connected = drawing ? { comps: combinedComps, wires: combinedWires }
      : autoConnectCoincidentPins(combinedComps, combinedWires);
    pushHistorySnapshot(prev);
    if (drawing) {
      const width = Math.max(...newComps.map(c => c.x)) - targetX;
      const height = Math.max(...newComps.map(c => c.y)) - targetY;
      const scale = Math.min(1.5, 1040 / (width + 280), 620 / (height + 260));
      handleViewportChange(scale, {
        x: targetX + width / 2 - 520 / scale,
        y: targetY + height / 2 - 310 / scale,
      });
    }
    setPresetId(id);
    setCircuitName(circuitName === "Untitled Circuit" ? document.name : `${circuitName} + ${document.name}`);
    setComponents(connected.comps);
    setWires(connected.wires);
    setSelectedCompIds(newComps.map(c => c.id));
    setEditingCompId(null);
    setSelectedWireIds(newWires.map(w => w.id));
    setPlacingType(null);
    pushCircuitToWorker(connected.comps, connected.wires, 0, false);
  };

  function insertDrawing(drawing: Drawing) {
    if (paramBatchTimerRef.current !== null || moveStartRef.current) {
      throw new Error("Finish the current edit and retry.");
    }
    let doc = schematic(drawing);
    const p = drawing.current;
    if (p) {
      const preset = buildPresetFromLaunch({
        preset: analogPresets[p.scheme], fc: p.fcHz, fm: p.fmHz, ac: p.AcV, am: p.AmV,
        mu: p.mu, df: p.deltaFHz, kp: p.kpRadPerV, sb: p.ssbSideband, rv: p.vestigeRatio,
      });
      const frequency = (id: string) => preset.components.find(c => c.id === id)?.params.frequency;
      if (frequency("v_c") !== p.fcHz || frequency("v_m") !== p.fmHz) {
        throw new Error("These frequencies are outside the transmitter schematic's limits. Lower the message frequency in CommWorld.");
      }
      doc = {version: 1, name: preset.circuitName, components: preset.components, wires: preset.wires};
    }
    const validated = validateCircuitPayload(doc);
    if (!validated.ok) throw new Error(validated.error);
    if (components.length + doc.components.length > 250 || wires.length + doc.wires.length > 500) {
      throw new Error("Not enough space for this drawing. Save your circuit before clearing the canvas.");
    }
    if (!compileCircuitToSpice(doc.components, doc.wires).canSimulate) {
      throw new Error("The drawing failed circuit validation.");
    }
    const labels = new Set(components.map(c => c.params.label));
    for (const c of doc.components) {
      const label = c.params.label;
      if (!label) continue;
      let i = 2;
      while (labels.has(c.params.label)) c.params.label = label + "_" + i++;
      labels.add(c.params.label);
    }
    appendCircuit(doc, "", true);
    return `Drew ${doc.name} with ${doc.components.length} components and ${doc.wires.length} wires.` +
      (p ? ` Used the ${p.scheme} preset at ${p.fcHz} Hz carrier and ${p.fmHz} Hz message.` : "");
  }

  useEffect(() => attachEditor({
    document: {version:1, name:circuitName, components, wires},
    insert: insertDrawing,
    edit(edit) {
      if (paramBatchTimerRef.current !== null || moveStartRef.current) throw new Error("Finish the current edit first.");
      const document: CircuitDocument = {version:1, name:circuitName, components, wires};
      const old = 'target' in edit ? resolveTarget(document, edit.target, selectedCompIdsRef.current) : undefined;
      const next = editCircuit(document, edit, selectedCompIdsRef.current);
      const validated = validateCircuitPayload(next);
      if (!validated.ok || next.components.length > 250 || next.wires.length > 500 ||
          !compileCircuitToSpice(next.components, next.wires).canSimulate) {
        throw new Error("The edited circuit failed validation. Check the connections.");
      }
      const prev = cloneState(components, wires);
      prev.drawing = {name:circuitName, presetId, zoom, pan};
      pushHistorySnapshot(prev);
      setComponents(next.components);
      setWires(next.wires);
      setEditingCompId(null);
      pushCircuitToWorker(next.components, next.wires, 0, false);
      if ('target' in edit) {
        const label = old?.params.label ?? 'component';
        if (edit.kind === 'remove') {
          setSelectedCompIds(ids => ids.filter(id => id !== old?.id));
          setSelectedWireIds(ids => ids.filter(id => next.wires.some(w => w.id === id)));
          setDetailsCompId(null);
          return `Removed ${label}.`;
        }
        const name = COMPONENT_DEFS[edit.part.type].shortName;
        return edit.kind === 'swap' ? `Replaced ${label} with ${name}.` : `Added ${name} (${next.components.at(-1)?.params.label}) in ${edit.kind} with ${label}.`;
      }
      if (edit.kind === "replace") {
        const unit = edit.label.startsWith("R") ? "Ω" : edit.label.startsWith("C") ? "F" : "H";
        return `Set ${edit.label} to ${edit.value} ${unit}.`;
      }
      const part = edit.kind === "scope" ? "an oscilloscope" : Number((edit.capacitance * 1e6).toPrecision(10)) + " µF";
      return `Added ${part} across ${edit.label ?? "the load"}.`;
    },
    undoDrawing() {
      if (!past.at(-1)?.drawing || paramBatchTimerRef.current !== null || moveStartRef.current) return false;
      handleUndo();
      return true;
    },
  }, (text, error) => setIoNotice({kind: error ? "error" : "info", text})),
    [components, wires, past, circuitName, presetId, zoom, pan, handleUndo, selectedCompIds]);

  const handleClearCanvas = () => {
    pushHistorySnapshot(cloneState(components, wires));
    setPresetId("");
    setCircuitName("Untitled Circuit");
    setComponents([]);
    setWires([]);
    setZoom(1);
    setPan({ x: 20, y: 20 });
    setSelectedCompIds([]);
    setEditingCompId(null);
    setSelectedWireIds([]);
    setDetailsCompId(null);
    setMetersOpen(false);
    setOscPromptCompId(null);
    setOscVisualOpen(false);
    setPopupCustomPos(null);
    setSpectralResult(null);
    setSpectrumProbeNet("");
    setSpectrumSourceId(null);
    setDiagDismissedKey(null);
    setIoNotice(null);
    if (typeof window !== "undefined") {
      try {
        window.localStorage.removeItem(CIRCUIT_AUTOSAVE_KEY);
      } catch {
        // ignore storage errors
      }
    }
    pushCircuitToWorker([], [], 0, true);
  };

  const handleExportJson = () => {
    const slug =
      circuitName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") || "untitled-circuit";
    const doc: PersistedCircuitPayload = {
      version: 1,
      name: circuitName,
      components: components.map(c => ({ ...c, params: { ...c.params } })),
      wires: wires.map(w => ({ ...w, from: { ...w.from }, to: { ...w.to } })),
      ...(presetId ? { presetId } : {}),
      viewport: { zoom, pan: { ...pan } },
    };
    const blob = new Blob([JSON.stringify(doc, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${slug}.openee-circuit.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    setIoNotice(null);
  };

  const handleImportJsonFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    try {
      const text = await file.text();
      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        setIoNotice({ kind: "error", text: `Could not parse "${file.name}": invalid JSON syntax.` });
        return;
      }

      const validated = validateCircuitPayload(parsed);
      if (!validated.ok) {
        setIoNotice({ kind: "error", text: `Import rejected for "${file.name}": ${validated.error}` });
        return;
      }

      pushHistorySnapshot(cloneState(components, wires));
      const { data } = validated;
      setPresetId(data.presetId ?? "");
      setCircuitName(data.name);
      setComponents(data.components);
      setWires(data.wires);
      if (data.viewport) {
        setZoom(data.viewport.zoom);
        setPan(data.viewport.pan);
      }
      setSelectedCompIds([]);
      setEditingCompId(null);
      setSelectedWireIds([]);
      setDetailsCompId(null);
      setMetersOpen(false);
      setOscPromptCompId(null);
      setOscVisualOpen(false);
      setPopupCustomPos(null);
      setSpectralResult(null);
      setSpectrumProbeNet("");
      setSpectrumSourceId(null);
      setDiagDismissedKey(null);
      setPlacingType(null);
      setStatusError(null);
      setIoNotice(null);
      pushCircuitToWorker(data.components, data.wires, 0, true);
    } catch {
      setIoNotice({ kind: "error", text: `Failed to read "${file.name}".` });
    }
  };

  const handleDropPlace = (type: ComponentType, x: number, y: number) => {
    pushHistorySnapshot(cloneState(components, wires));
    const created = createComponent(type, x, y, components);
    const nextComps = [...components, created];
    const connected = autoConnectCoincidentPins(nextComps, wires);
    setComponents(connected.comps);
    setWires(connected.wires);
    setSelectedCompIds([created.id]);
    setSelectedWireIds([]);
    setPlacingType(null);
    draggingPaletteRef.current = false;
    setLeftDrawerOpen(false);
    pushCircuitToWorker(connected.comps, connected.wires, 0);
  };

  const handleMoveStart = () => {
    moveStartRef.current = cloneState(components, wires);
  };

  const handleMoveComp = (id: string, x: number, y: number) => {
    setComponents(prev => {
      const target = prev.find(c => c.id === id);
      if (!target) return prev;
      const dx = x - target.x;
      const dy = y - target.y;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return prev;
      const selIds = selectedCompIdsRef.current;
      const moveSet = selIds.includes(id) && selIds.length > 1 ? new Set(selIds) : new Set([id]);
      const next = prev.map(c =>
        moveSet.has(c.id) ? { ...c, x: snapToGrid(c.x + dx), y: snapToGrid(c.y + dy) } : c,
      );
      componentsRef.current = next;
      return next;
    });
  };

  const handleMoveEnd = (moved: boolean) => {
    if (moved) {
      if (moveStartRef.current) {
        pushHistorySnapshot(moveStartRef.current);
      }
      const curComps = componentsRef.current;
      const curWires = wiresRef.current;
      const connected = autoConnectCoincidentPins(curComps, curWires);
      wiresRef.current = connected.wires;
      setWires(connected.wires);
      pushCircuitToWorker(connected.comps, connected.wires, 0);
    }
    moveStartRef.current = null;
  };

  const handleMoveWireStart = () => {
    moveStartRef.current = cloneState(components, wires);
  };

  const handleMoveWire = (wireId: string, bendOffset: number, bendY: number) => {
    setWires(prev => prev.map(w => (w.id === wireId ? { ...w, bendOffset, bendY } : w)));
  };

  const handleMoveWireEnd = (moved: boolean) => {
    if (moved && moveStartRef.current) {
      pushHistorySnapshot(moveStartRef.current);
    }
    moveStartRef.current = null;
  };

  const handleDuplicateComp = (id: string) => {
    const src = components.find(c => c.id === id);
    if (!src) return;
    pushHistorySnapshot(cloneState(components, wires));
    const dup = createComponent(src.type, src.x + 40, src.y + 40, components);
    dup.rotation = src.rotation;
    dup.params = {
      ...src.params,
      ...(dup.params.label !== undefined ? { label: dup.params.label } : {}),
    };
    const next = [...components, dup];
    setComponents(next);
    setSelectedCompIds([dup.id]);
    setSelectedWireIds([]);
    pushCircuitToWorker(next, wires, 0);
  };

  const handleConnectWireTarget = (fromTarget: WireTarget, toTarget: WireTarget) => {
    let nextComps = components.slice();
    let nextWires = wires.slice();

    const rFrom = resolveWireTarget(fromTarget, nextComps, nextWires);
    nextComps = rFrom.comps;
    nextWires = rFrom.wires;

    const rTo = resolveWireTarget(toTarget, nextComps, nextWires);
    nextComps = rTo.comps;
    nextWires = rTo.wires;

    const from = rFrom.endpoint;
    const to = rTo.endpoint;
    if (from.componentId === to.componentId && from.pinId === to.pinId) return;

    const duplicate = nextWires.some(
      w =>
        (w.from.componentId === from.componentId &&
          w.from.pinId === from.pinId &&
          w.to.componentId === to.componentId &&
          w.to.pinId === to.pinId) ||
        (w.from.componentId === to.componentId &&
          w.from.pinId === to.pinId &&
          w.to.componentId === from.componentId &&
          w.to.pinId === from.pinId),
    );
    if (duplicate) return;

    pushHistorySnapshot(cloneState(components, wires));
    const wire: CircuitWire = {
      id: `w_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      from,
      to,
    };
    nextWires = [...nextWires, wire];
    setComponents(nextComps);
    setWires(nextWires);
    setSelectedWireIds([wire.id]);
    setSelectedCompIds([]);
    pushCircuitToWorker(nextComps, nextWires, 0);
  };

  const handleTapWire = (wireId: string, x: number, y: number) => {
    pushHistorySnapshot(cloneState(components, wires));
    const res = resolveWireTarget({ kind: "wire", wireId, x, y }, components.slice(), wires.slice());
    setComponents(res.comps);
    setWires(res.wires);
    setSelectedCompIds([res.endpoint.componentId]);
    setSelectedWireIds([]);
    pushCircuitToWorker(res.comps, res.wires, 0);
  };

  const handleToggleSwitch = (id: string) => {
    const curComps = componentsRef.current;
    const curWires = wiresRef.current;
    pushHistorySnapshot(cloneState(curComps, curWires));
    const next = curComps.map(c =>
      c.id === id
        ? {
            ...c,
            params: {
              ...c.params,
              closed: !(c.params.closed ?? (c.type === "push_button" ? false : true)),
            },
          }
        : c,
    );
    componentsRef.current = next;
    setComponents(next);
    pushCircuitToWorker(next, curWires, 0);
  };

  const patchComponentParams = (id: string, patch: Partial<ComponentParams>, debounceMs = 85) => {
    const curComps = componentsRef.current;
    const curWires = wiresRef.current;
    if (debounceMs === 0) {
      pushHistorySnapshot(cloneState(curComps, curWires));
    } else if (paramBatchTimerRef.current === null) {
      const before = cloneState(curComps, curWires);
      paramBatchTimerRef.current = window.setTimeout(() => {
        pushHistorySnapshot(before);
        paramBatchTimerRef.current = null;
      }, 300);
    }
    const next = curComps.map(c =>
      c.id === id ? { ...c, params: { ...c.params, ...patch } } : c,
    );
    componentsRef.current = next;
    setComponents(next);
    pushCircuitToWorker(next, curWires, debounceMs);
  };

  const selectedComp = useMemo(
    () => (selectedCompIds.length === 1 ? components.find(c => c.id === selectedCompIds[0]) ?? null : null),
    [components, selectedCompIds],
  );

  const detailsComp = useMemo(
    () => (detailsCompId ? components.find(c => c.id === detailsCompId) ?? null : null),
    [components, detailsCompId],
  );

  const editingComp = useMemo(
    () => components.find(c => c.id === editingCompId) ?? null,
    [components, editingCompId],
  );

  const oscWiring = useMemo(() => {
    const osc = components.find(c => c.type === "oscilloscope");
    if (!osc) return { hasOsc: false, label: "OSC1", ch1: false, ch2: false };
    const ch1 = wires.some(
      w =>
        (w.from.componentId === osc.id && w.from.pinId === "ch1") ||
        (w.to.componentId === osc.id && w.to.pinId === "ch1"),
    );
    const ch2 = wires.some(
      w =>
        (w.from.componentId === osc.id && w.from.pinId === "ch2") ||
        (w.to.componentId === osc.id && w.to.pinId === "ch2"),
    );
    return { hasOsc: true, label: osc.params.label ?? "OSC1", ch1, ch2 };
  }, [components, wires]);

  const oscPreviewStats = useMemo(() => {
    const samples = snapshot?.scopeSamples ?? [];
    return {
      ch1: computeChannelStats(samples, "ch1"),
      ch2: computeChannelStats(samples, "ch2"),
    };
  }, [snapshot?.scopeSamples]);

  const meterCount = useMemo(
    () =>
      (snapshot?.voltmeters.length ?? 0) +
      (snapshot?.ammeters.length ?? 0) +
      (snapshot?.wattmeters.length ?? 0) +
      (snapshot?.freqMeters.length ?? 0),
    [snapshot],
  );

  const diagKey = useMemo(() => {
    const list = snapshot?.diagnostics.map(d => `${d.severity}:${d.code}`).join("|") ?? "";
    return `${statusError ?? ""}|${list}`;
  }, [statusError, snapshot?.diagnostics]);

  const hasDiagnostics = Boolean(statusError || (snapshot && snapshot.diagnostics.length > 0));
  const hasActionableDiag = Boolean(
    statusError || snapshot?.diagnostics.some(d => d.severity === "error" || d.severity === "warning"),
  );
  const diagOpen =
    hasDiagnostics && (diagManualOpen || (hasActionableDiag && diagDismissedKey !== diagKey));

  // Build readable probe net choices and source choices for Spectral Characteristics Analyzer
  const { netChoices, sourceChoices, recommendedProbeNet } = useMemo(() => {
    const pinNetMap = compileCircuitToSpice(components, wires).pinNetMap;

    const netPins = new Map<string, string[]>();
    for (const c of components) {
      if (c.type === "ground" || c.type === "junction") continue;
      const def = COMPONENT_DEFS[c.type];
      const cLabel = c.params.label ?? def.prefix;
      for (const p of def.pins) {
        const net = pinNetMap[`${c.id}:${p.id}`];
        if (!net || net === "0") continue;
        if (!netPins.has(net)) netPins.set(net, []);
        netPins.get(net)!.push(`${cLabel}:${p.label}`);
      }
    }

    const nChoices: NetChoice[] = [...netPins.entries()]
      .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))
      .map(([net, pins]) => ({
        net,
        label: `${net} (${pins.slice(0, 3).join(", ")}${pins.length > 3 ? "…" : ""})`,
      }));

    const sChoices: SourceChoice[] = components
      .filter(
        c =>
          c.type === "ac_source" ||
          c.type === "mod_source" ||
          c.type === "bit_source" ||
          c.type === "digital_mod" ||
          c.type === "vco" ||
          c.type === "mic" ||
          (c.type === "antenna" && (c.params.antennaRole ?? "tx") === "rx") ||
          c.type === "noise_source" ||
          c.type === "pulse_source" ||
          c.type === "dc_source",
      )
      .map(c => ({
        id: c.id,
        label: `${c.params.label ?? COMPONENT_DEFS[c.type].prefix} (${COMPONENT_DEFS[c.type].shortName})`,
      }));

    // Pick best output probe node: OSC CH2 -> VM1:+ -> OSC CH1 -> last non-source net
    let rec = nChoices[nChoices.length - 1]?.net ?? "";
    const osc = components.find(c => c.type === "oscilloscope");
    const vm = components.find(c => c.type === "voltmeter");
    const ch2Net = osc ? pinNetMap[`${osc.id}:ch2`] : undefined;
    const vmNet = vm ? pinNetMap[`${vm.id}:pos`] : undefined;
    const ch1Net = osc ? pinNetMap[`${osc.id}:ch1`] : undefined;
    if (ch2Net && ch2Net !== "0") rec = ch2Net;
    else if (vmNet && vmNet !== "0") rec = vmNet;
    else if (ch1Net && ch1Net !== "0") rec = ch1Net;

    return { netChoices: nChoices, sourceChoices: sChoices, recommendedProbeNet: rec };
  }, [components, wires]);

  const effectiveProbeNet =
    netChoices.some(nc => nc.net === spectrumProbeNet) ? spectrumProbeNet : recommendedProbeNet;
  const effectiveSourceId =
    sourceChoices.some(sc => sc.id === spectrumSourceId)
      ? spectrumSourceId
      : (sourceChoices[0]?.id ?? null);

  const workspaceFreqContext = useMemo<WorkspaceFreqContext>(() => {
    const sources: WorkspaceFreqSource[] = [];
    let modFreqHz: number | undefined;
    let carrierFreqHz: number | undefined;

    for (const c of components) {
      const label = c.params.label ?? COMPONENT_DEFS[c.type].prefix;
      if (c.type === "ac_source") {
        const f = Math.max(0.1, c.params.frequency ?? 1000);
        sources.push({ id: c.id, label, freqHz: f, kind: "tone" });
      } else if (c.type === "mod_source") {
        const fc = Math.max(1, c.params.frequency ?? 10000);
        const fm = Math.max(0.1, c.params.modFrequency ?? 500);
        carrierFreqHz = Math.max(carrierFreqHz ?? 0, fc);
        modFreqHz = modFreqHz ? Math.min(modFreqHz, fm) : fm;
        sources.push({ id: c.id, label, freqHz: fc, secondaryFreqHz: fm, kind: "carrier" });
      } else if (c.type === "digital_mod") {
        const fc = Math.max(1, c.params.frequency ?? 10000);
        const fb = Math.max(1, (c.params.bitRate ?? 1000) * 0.5);
        carrierFreqHz = Math.max(carrierFreqHz ?? 0, fc);
        modFreqHz = modFreqHz ? Math.min(modFreqHz, fb) : fb;
        sources.push({ id: c.id, label, freqHz: fc, secondaryFreqHz: fb, kind: "carrier" });
      } else if (c.type === "pulse_source") {
        const f = Math.max(0.1, c.params.frequency ?? 1000);
        sources.push({ id: c.id, label, freqHz: f, kind: "pulse" });
      } else if (c.type === "bit_source") {
        const fb = Math.max(1, (c.params.bitRate ?? 1000) * 0.5);
        sources.push({ id: c.id, label, freqHz: fb, kind: "digital" });
      } else if (c.type === "vco") {
        const fc = Math.max(1, c.params.frequency ?? 10000);
        carrierFreqHz = Math.max(carrierFreqHz ?? 0, fc);
        sources.push({ id: c.id, label, freqHz: fc, kind: "carrier" });
      } else if (c.type === "antenna") {
        const fc = Math.max(1, c.params.frequency ?? 10000);
        carrierFreqHz = Math.max(carrierFreqHz ?? 0, fc);
        sources.push({ id: c.id, label, freqHz: fc, kind: "carrier" });
      } else if (c.type === "noise_source") {
        const fBw = Math.max(10, c.params.noiseBandwidth ?? 5000);
        sources.push({ id: c.id, label, freqHz: fBw, kind: "noise" });
      } else if (c.type === "mic") {
        sources.push({ id: c.id, label, freqHz: 600, kind: "message" });
      }
    }

    const allFreqs: number[] = [];
    for (const s of sources) {
      allFreqs.push(s.freqHz);
      if (s.secondaryFreqHz) allFreqs.push(s.secondaryFreqHz);
    }
    const minFreqHz = allFreqs.length > 0 ? Math.min(...allFreqs) : 100;
    const maxFreqHz = allFreqs.length > 0 ? Math.max(...allFreqs) : 10000;

    // Infer carrier + modulating baseband when dual tones exist (e.g. AM/Mixer testbenches with two ac_sources)
    if (!carrierFreqHz && allFreqs.length >= 2 && maxFreqHz / Math.max(0.1, minFreqHz) >= 3) {
      carrierFreqHz = maxFreqHz;
      modFreqHz = minFreqHz;
      for (const s of sources) {
        if (s.kind === "tone" && s.freqHz === carrierFreqHz) s.kind = "carrier";
        else if (s.kind === "tone" && s.freqHz === modFreqHz) s.kind = "message";
      }
    }

    return { sources, minFreqHz, maxFreqHz, carrierFreqHz, modFreqHz };
  }, [components]);

  const triggerSpectralAnalysis = useCallback(
    (
      probeNet: string,
      refSourceId: string | null,
      windowFunc?: "hann" | "blackman" | "flattop" | "rect",
    ) => {
      if (!probeNet) return;
      setSpectrumLoading(true);
      workerRef.current?.postMessage({
        type: "runSpectralAnalysis",
        probeNet,
        refSourceId,
        windowFunction: windowFunc ?? "hann",
      });
    },
    [],
  );

  useEffect(() => {
    if (!spectrumOpen || !effectiveProbeNet) return;
    triggerSpectralAnalysis(effectiveProbeNet, effectiveSourceId);
  }, [spectrumOpen, effectiveProbeNet, effectiveSourceId, components, wires, triggerSpectralAnalysis]);

  // Determine which component anchors the active near-element popup
  const anchorCompId = useMemo(() => {
    if (editingCompId) return editingCompId;
    if (oscPromptCompId && !oscVisualOpen) return oscPromptCompId;
    if (detailsCompId) return detailsCompId;
    if (metersOpen) {
      if (
        selectedComp &&
        (selectedComp.type === "voltmeter" ||
          selectedComp.type === "ammeter" ||
          selectedComp.type === "wattmeter" ||
          selectedComp.type === "freq_meter")
      ) {
        return selectedComp.id;
      }
      const firstMeter = components.find(
        c =>
          c.type === "voltmeter" ||
          c.type === "ammeter" ||
          c.type === "wattmeter" ||
          c.type === "freq_meter",
      );
      if (firstMeter) return firstMeter.id;
    }
    return null;
  }, [editingCompId, oscPromptCompId, oscVisualOpen, detailsCompId, metersOpen, selectedComp, components]);

  const filteredPalette = useMemo(() => {
    const q = paletteQuery.trim().toLowerCase();
    if (!q) return PALETTE_CATEGORIES;
    return PALETTE_CATEGORIES.map(cat => ({
      ...cat,
      types: cat.types.filter(t => {
        const def = COMPONENT_DEFS[t];
        return (
          def.name.toLowerCase().includes(q) ||
          def.shortName.toLowerCase().includes(q) ||
          def.prefix.toLowerCase().includes(q) ||
          t.toLowerCase().includes(q)
        );
      }),
    })).filter(cat => cat.types.length > 0);
  }, [paletteQuery]);

  const totalPaletteCount = useMemo(
    () => PALETTE_CATEGORIES.reduce((sum, cat) => sum + cat.types.length, 0),
    [],
  );

  const corePresets = useMemo(
    () => CIRCUIT_PRESETS.filter(p => p.group === "Core Electronics"),
    [],
  );
  const modPresets = useMemo(
    () => CIRCUIT_PRESETS.filter(p => p.group === "Modulation & Demodulation"),
    [],
  );
  const digitalPresets = useMemo(
    () => CIRCUIT_PRESETS.filter(p => p.group === "Digital Communications"),
    [],
  );

  const activePresetDescription = useMemo(
    () => CIRCUIT_PRESETS.find(p => p.id === presetId)?.summary ?? null,
    [presetId],
  );

  const nodeReadouts = useMemo(() => {
    if (!snapshot || snapshot.singular) return [];
    const labelMap = new Map(netChoices.map(n => [n.net, n.label]));
    return Object.entries(snapshot.nodeVoltages)
      .filter(([net, val]) => net !== "0" && Number.isFinite(val))
      .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))
      .map(([net, voltage]) => ({
        net,
        label: labelMap.get(net) ?? net,
        voltage,
      }));
  }, [snapshot, netChoices]);

  const workspaceClass = "cs-dashboard";

  const buildAnchoredStyle = (anchor: PopupAnchorPos | null): React.CSSProperties | undefined => {
    if (popupCustomPos) {
      return { left: `${popupCustomPos.left}px`, top: `${popupCustomPos.top}px` };
    }
    if (!anchor || anchor.wrapWidth < 540) return undefined;
    return { left: `${anchor.left}px`, top: `${anchor.top}px` };
  };

  const handleFloatHeadPointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    anchor: PopupAnchorPos | null,
  ) => {
    if ((e.target as HTMLElement).closest("button")) return;
    const win = popupWinRef.current;
    const parent = win?.parentElement;
    if (!win || !parent) return;

    e.preventDefault();
    e.stopPropagation();

    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const startLeft = popupCustomPos?.left ?? anchor?.left ?? win.offsetLeft;
    const startTop = popupCustomPos?.top ?? anchor?.top ?? win.offsetTop;
    const maxLeft = Math.max(8, parent.clientWidth - win.offsetWidth - 8);
    const maxTop = Math.max(8, parent.clientHeight - win.offsetHeight - 8);

    setIsPopupDragging(true);

    const onMove = (ev: PointerEvent) => {
      const nextLeft = Math.round(Math.max(8, Math.min(maxLeft, startLeft + (ev.clientX - startClientX))));
      const nextTop = Math.round(Math.max(8, Math.min(maxTop, startTop + (ev.clientY - startClientY))));
      setPopupCustomPos({ left: nextLeft, top: nextTop });
    };
    const onUp = () => {
      setIsPopupDragging(false);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  };

  return (
    <section className="cs-shell" aria-label="Electrical Circuit Simulation Sandbox">
      {/* Top Schematic Header */}
      <header className="cs-topbar">
        <div className="cs-topbar-group">
          <h1 className="cs-heading">Circuit Simulation</h1>
          <span className="cs-circuit-name" title={circuitName}>{circuitName}</span>
        </div>

        <div className="cs-topbar-group" role="group" aria-label="Schematic actions">
          <button
            type="button"
            className={`cs-btn ${boxSelectMode ? "primary" : ""}`}
            onClick={() => setBoxSelectMode(m => !m)}
            title="Select multiple elements by dragging a box (or double-press & drag / Shift+drag on empty space)"
          >
            Box Select
          </button>
          <button
            type="button"
            className="cs-btn"
            onClick={handleUndo}
            disabled={past.length === 0}
            title="Undo (Ctrl+Z)"
          >
            Undo
          </button>
          <button
            type="button"
            className="cs-btn"
            onClick={handleRedo}
            disabled={future.length === 0}
            title="Redo (Ctrl+Shift+Z)"
          >
            Redo
          </button>
          <button
            type="button"
            className="cs-btn"
            onClick={() => selectedCompIds.length > 0 && handleRotateComp(selectedCompIds[0]!)}
            disabled={selectedCompIds.length === 0}
            title="Rotate 90° (R)"
          >
            Rotate
          </button>
          <button
            type="button"
            className="cs-btn danger"
            onClick={() => handleDeleteSelected(selectedCompIds, selectedWireIds)}
            disabled={selectedCompIds.length === 0 && selectedWireIds.length === 0}
            title="Delete (Del)"
          >
            Delete
          </button>
          <button
            type="button"
            className="cs-btn"
            onClick={handleExportJson}
            title="Export circuit schematic to .openee-circuit.json"
          >
            Export JSON
          </button>
          <button
            type="button"
            className="cs-btn"
            onClick={() => importInputRef.current?.click()}
            title="Import circuit schematic from JSON file"
          >
            Import JSON
          </button>
          <input
            ref={importInputRef}
            type="file"
            accept=".json,.openee-circuit.json,application/json"
            onChange={handleImportJsonFile}
            className="cs-hidden-input"
            aria-label="Import circuit JSON file"
          />
          <button
            type="button"
            className="cs-btn"
            onClick={handleClearCanvas}
            title="Clear canvas and reset autosave"
          >
            Clear Canvas
          </button>
        </div>
      </header>

      {ioNotice && (
        <div
          className={`cs-io-notice ${ioNotice.kind}`}
          role={ioNotice.kind === "error" ? "alert" : "status"}
        >
          <span>{ioNotice.text}</span>
          <button
            type="button"
            className="cs-btn-sm"
            onClick={() => setIoNotice(null)}
            aria-label="Dismiss circuit file notice"
          >
            ×
          </button>
        </div>
      )}

      {/* Full-Width Tactile Circuit Shell: Left Tag + Circuit Card + Right Tag inside One Unified Container */}
      <div className={workspaceClass}>
        <div className="cs-circuit-shell">
          <div
            ref={leftTagRef}
            role="button"
            tabIndex={0}
            className={`cs-edge-tag is-left${leftDrawerOpen ? " is-active" : ""}`}
            aria-expanded={leftDrawerOpen}
            aria-label={leftDrawerOpen ? "Close circuit elements drawer" : "Open circuit elements drawer"}
            onMouseEnter={openLeftDrawerOnHover}
            onMouseLeave={() => scheduleLeftDrawerClose(240)}
            onClick={() => setLeftDrawerOpen(open => !open)}
            onKeyDown={e => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                setLeftDrawerOpen(open => !open);
              }
            }}
          >
            <div className="cs-edge-tag-inner">
              <span className="cs-edge-grip" aria-hidden="true" />
              <span>Elements</span>
              <span className="cs-edge-count">{totalPaletteCount}</span>
              <svg
                className="cs-edge-chevron"
                width="12"
                height="12"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="m9 18 6-6-6-6" />
              </svg>
            </div>
          </div>

          <div className="cs-circuit-card">

          {/* Maximized Interactive Schematic Canvas */}
          <div className="cs-center-col">
          <CircuitCanvas
            components={components}
            wires={wires}
            selectedCompIds={selectedCompIds}
            selectedWireIds={selectedWireIds}
            anchorCompId={anchorCompId}
            placingType={placingType}
            boxSelectMode={boxSelectMode}
            zoom={zoom}
            pan={pan}
            snapshot={snapshot}
            onViewportChange={handleViewportChange}
            onPanChange={setPan}
            onSelectComps={ids => {
              setSelectedCompIds(ids);
              // Never close small floating popups when clicking empty canvas or other targets; only '×' closes them
            }}
            onOpenDetailsWindow={id => {
              setSelectedCompIds([id]);
              setSelectedWireIds([]);
              setMetersOpen(false);
              setOscPromptCompId(null);
              setEditingCompId(null);
              setDetailsCompId(id);
              setPopupCustomPos(null);
            }}
            onOpenEditModal={id => {
              setSelectedCompIds([id]);
              setSelectedWireIds([]);
              setDetailsCompId(null);
              setMetersOpen(false);
              setOscPromptCompId(null);
              setEditingCompId(id);
              setPopupCustomPos(null);
            }}
            onTouchOscilloscope={id => {
              setSelectedCompIds([id]);
              setSelectedWireIds([]);
              setDetailsCompId(null);
              setMetersOpen(false);
              setEditingCompId(null);
              setOscPromptCompId(id);
              setPopupCustomPos(null);
            }}
            onTouchMeterProbe={id => {
              setSelectedCompIds([id]);
              setSelectedWireIds([]);
              setDetailsCompId(null);
              setOscPromptCompId(null);
              setEditingCompId(null);
              setMetersOpen(true);
              setPopupCustomPos(null);
            }}
            onSelectWires={ids => {
              setSelectedWireIds(ids);
              // Selecting or dragging a wire never closes active small windows
            }}
            onMoveStart={handleMoveStart}
            onMoveComp={handleMoveComp}
            onMoveEnd={handleMoveEnd}
            onMoveWireStart={handleMoveWireStart}
            onMoveWire={handleMoveWire}
            onMoveWireEnd={handleMoveWireEnd}
            onDropPlace={handleDropPlace}
            onConnectWireTarget={handleConnectWireTarget}
            onTapWire={handleTapWire}
            onRotateComp={handleRotateComp}
            onDuplicateComp={handleDuplicateComp}
            onDeleteComp={handleDeleteComp}
            onDeleteWire={handleDeleteWire}
            onToggleSwitch={handleToggleSwitch}
            onCancelPlace={() => setPlacingType(null)}
            renderAnchoredPopup={anchor => {
              const posStyle = buildAnchoredStyle(anchor);
              const anchoredClass = [
                "cs-anchored-win",
                posStyle || popupCustomPos ? "is-positioned" : "",
                isPopupDragging ? "is-dragging" : "",
              ]
                .filter(Boolean)
                .join(" ");

              /* 1. Double-Click: Movable & Persistent Component Inherent Parameters Editor */
              if (editingComp) {
                const def = COMPONENT_DEFS[editingComp.type];
                const tex = def.formulaLatex ?? def.formula;
                return (
                  <div
                    ref={popupWinRef}
                    className={`${anchoredClass} cs-anchored-editor`}
                    style={posStyle}
                    role="dialog"
                    aria-label={`${def.name} Inherent Parameters`}
                    onPointerDown={e => e.stopPropagation()}
                    onClick={e => e.stopPropagation()}
                  >
                    <div
                      className="cs-float-head"
                      onPointerDown={e => handleFloatHeadPointerDown(e, anchor)}
                      title="Drag header to move window"
                    >
                      <h3>
                        {editingComp.params.label ?? def.prefix} · {def.shortName}
                      </h3>
                      <button
                        type="button"
                        className="cs-btn-sm"
                        onClick={() => {
                          setEditingCompId(null);
                          setPopupCustomPos(null);
                        }}
                        aria-label="Close component parameters popup"
                      >
                        ×
                      </button>
                    </div>
                    {tex && <LatexFormula tex={tex} className="cs-comp-formula" />}
                    <ComponentParamEditor
                      component={editingComp}
                      branchCurrent={snapshot?.componentCurrents[editingComp.id]}
                      relayEnergized={snapshot?.relayStates[editingComp.id]}
                      fuseBlownLive={Boolean(
                        snapshot?.blownFuses[editingComp.id] || editingComp.params.fuseBlown,
                      )}
                      onPatchParams={(patch, ms) => patchComponentParams(editingComp.id, patch, ms)}
                      onToggleSwitch={handleToggleSwitch}
                    />
                    <div className="cs-float-actions cs-editor-foot">
                      <button
                        type="button"
                        className="cs-btn-sm"
                        onClick={() => handleRotateComp(editingComp.id)}
                      >
                        Rotate
                      </button>
                      <button
                        type="button"
                        className="cs-btn-sm danger"
                        onClick={() => handleDeleteComp(editingComp.id)}
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                );
              }

              /* 2. Touch OSC: Movable & Persistent Prompt near OSC1 */
              if (oscPromptCompId && !oscVisualOpen) {
                return (
                  <div
                    ref={popupWinRef}
                    className={anchoredClass}
                    style={posStyle}
                    role="dialog"
                    aria-label="Oscilloscope Visual Prompt"
                    onPointerDown={e => e.stopPropagation()}
                    onClick={e => e.stopPropagation()}
                  >
                    <div
                      className="cs-float-head"
                      onPointerDown={e => handleFloatHeadPointerDown(e, anchor)}
                      title="Drag header to move window"
                    >
                      <h3>{oscWiring.label} · Probe</h3>
                      <button
                        type="button"
                        className="cs-btn-sm"
                        onClick={() => {
                          setOscPromptCompId(null);
                          setPopupCustomPos(null);
                        }}
                        aria-label="Close oscilloscope prompt"
                      >
                        ×
                      </button>
                    </div>
                    <div className="cs-scope-readouts">
                      <div className="cs-scope-ch cs-ch1">
                        <span className="cs-ch-title">CH1</span>
                        <span>{oscWiring.ch1 ? `${oscPreviewStats.ch1.vpp.toFixed(2)} Vpp` : "Unwired"}</span>
                        <span>{oscWiring.ch1 ? `${oscPreviewStats.ch1.vRms.toFixed(2)} Vrms` : "—"}</span>
                        <span>{oscWiring.ch1 && oscPreviewStats.ch1.freqHz ? `${oscPreviewStats.ch1.freqHz.toFixed(1)} Hz` : "—"}</span>
                      </div>
                      <div className="cs-scope-ch cs-ch2">
                        <span className="cs-ch-title">CH2</span>
                        <span>{oscWiring.ch2 ? `${oscPreviewStats.ch2.vpp.toFixed(2)} Vpp` : "Unwired"}</span>
                        <span>{oscWiring.ch2 ? `${oscPreviewStats.ch2.vRms.toFixed(2)} Vrms` : "—"}</span>
                        <span>{oscWiring.ch2 && oscPreviewStats.ch2.freqHz ? `${oscPreviewStats.ch2.freqHz.toFixed(1)} Hz` : "—"}</span>
                      </div>
                    </div>
                    <div className="cs-float-actions">
                      <button
                        type="button"
                        className="cs-btn-sm primary"
                        onClick={() => {
                          setOscPromptCompId(null);
                          setPopupCustomPos(null);
                          setOscVisualOpen(true);
                        }}
                      >
                        View Oscilloscope Visual
                      </button>
                    </div>
                  </div>
                );
              }

              /* 3. Single-Click: Movable & Persistent Component Inherent Details Popup */
              if (detailsComp) {
                const def = COMPONENT_DEFS[detailsComp.type];
                const tex = def.formulaLatex ?? def.formula;
                return (
                  <section
                    ref={popupWinRef}
                    className={anchoredClass}
                    style={posStyle}
                    role="region"
                    aria-label="Component Inherent Details Popup"
                    onPointerDown={e => e.stopPropagation()}
                    onClick={e => e.stopPropagation()}
                  >
                    <div
                      className="cs-float-head"
                      onPointerDown={e => handleFloatHeadPointerDown(e, anchor)}
                      title="Drag header to move window"
                    >
                      <h3>
                        {detailsComp.params.label ?? def.prefix} · {def.shortName}
                      </h3>
                      <button
                        type="button"
                        className="cs-btn-sm"
                        onClick={() => {
                          setDetailsCompId(null);
                          setPopupCustomPos(null);
                        }}
                        aria-label="Close details popup"
                      >
                        ×
                      </button>
                    </div>

                    <div className="cs-details-body">
                      {tex && <LatexFormula tex={tex} className="cs-comp-formula" />}

                      {def.supportsModelMode && (
                        <div className="cs-model-toggle-row">
                          <span>Model</span>
                          <div className="cs-quick-picks">
                            {(["ideal", "realistic"] as const satisfies readonly ModelMode[]).map(mode => (
                              <button
                                key={mode}
                                type="button"
                                className={`cs-btn-sm ${(detailsComp.params.modelMode ?? "ideal") === mode ? "active" : ""}`}
                                onClick={() =>
                                  patchComponentParams(
                                    detailsComp.id,
                                    applyModelModeDefaults(detailsComp.type, mode, detailsComp.params),
                                    0,
                                  )
                                }
                              >
                                {mode === "ideal" ? "Ideal" : "Realistic"}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      <dl className="cs-inherent-grid">
                        {getInherentDetails(detailsComp).map(row => (
                          <div key={row.label} className="cs-inherent-row">
                            <dt>{row.label}</dt>
                            <dd>{row.value}</dd>
                          </div>
                        ))}
                        {detailsComp.type === "relay" && (
                          <div className="cs-inherent-row">
                            <dt>Armature</dt>
                            <dd>
                              {snapshot?.relayStates[detailsComp.id]
                                ? "COM → NO (Energized)"
                                : "COM → NC (Idle)"}
                            </dd>
                          </div>
                        )}
                        {detailsComp.type === "fuse" && (
                          <div className="cs-inherent-row">
                            <dt>Thermal State</dt>
                            <dd>
                              {snapshot?.blownFuses[detailsComp.id] || detailsComp.params.fuseBlown
                                ? "BLOWN (Open)"
                                : "Intact (Closed)"}
                            </dd>
                          </div>
                        )}
                        {snapshot && snapshot.componentCurrents[detailsComp.id] !== undefined && (
                          <div className="cs-inherent-row">
                            <dt>Current</dt>
                            <dd>{formatEngineering(snapshot.componentCurrents[detailsComp.id]!, "A", 2)}</dd>
                          </div>
                        )}
                        {snapshot && snapshot.componentPower[detailsComp.id] !== undefined && (
                          <div className="cs-inherent-row">
                            <dt>Power</dt>
                            <dd>{formatEngineering(snapshot.componentPower[detailsComp.id]!, "W", 2)}</dd>
                          </div>
                        )}
                      </dl>

                      <div className="cs-float-actions">
                        {detailsComp.type !== "ground" && detailsComp.type !== "junction" && (
                          <button
                            type="button"
                            className="cs-btn-sm primary"
                            onClick={() => {
                              if (detailsComp.type === "oscilloscope") {
                                setDetailsCompId(null);
                                setPopupCustomPos(null);
                                setOscVisualOpen(true);
                              } else {
                                setDetailsCompId(null);
                                setPopupCustomPos(null);
                                setEditingCompId(detailsComp.id);
                              }
                            }}
                          >
                            {detailsComp.type === "oscilloscope" ? "Visual" : "Edit"}
                          </button>
                        )}
                        <button
                          type="button"
                          className="cs-btn-sm"
                          onClick={() => handleRotateComp(detailsComp.id)}
                        >
                          Rotate
                        </button>
                        <button
                          type="button"
                          className="cs-btn-sm"
                          onClick={() => handleDuplicateComp(detailsComp.id)}
                        >
                          Dup
                        </button>
                        <button
                          type="button"
                          className="cs-btn-sm danger"
                          onClick={() => handleDeleteComp(detailsComp.id)}
                        >
                          Del
                        </button>
                      </div>
                    </div>
                  </section>
                );
              }

              /* 4. Single-Click Meter / Meters Button: Movable & Persistent Measurement Probes Popup */
              if (metersOpen) {
                return (
                  <section
                    ref={popupWinRef}
                    className={`${anchoredClass} cs-instruments`}
                    style={posStyle}
                    role="region"
                    aria-label="Measurement Probes Popup"
                    onPointerDown={e => e.stopPropagation()}
                    onClick={e => e.stopPropagation()}
                  >
                    <div
                      className="cs-float-head"
                      onPointerDown={e => handleFloatHeadPointerDown(e, anchor)}
                      title="Drag header to move window"
                    >
                      <h3>Measurement Probes</h3>
                      <button
                        type="button"
                        className="cs-btn-sm"
                        onClick={() => {
                          setMetersOpen(false);
                          setPopupCustomPos(null);
                        }}
                        aria-label="Close meters popup"
                      >
                        ×
                      </button>
                    </div>

                    {snapshot && snapshot.voltmeters.map(vm => (
                      <div key={vm.componentId} className="cs-meter-card">
                        <div className="cs-meter-head">
                          <strong>{vm.label} · Voltmeter</strong>
                          <span className="cs-meter-status">
                            {vm.connected
                              ? vm.thdPercent !== undefined
                                ? `THD ${vm.thdPercent.toFixed(1)}%`
                                : "Connected"
                              : "Open"}
                          </span>
                        </div>
                        <div className="cs-meter-grid">
                          <div>
                            <small>DC Mean</small>
                            <strong>{vm.connected ? `${vm.vDc.toFixed(3)} V` : "—"}</strong>
                          </div>
                          <div>
                            <small>AC RMS</small>
                            <strong>{vm.connected ? `${vm.vAcRms.toFixed(3)} V` : "—"}</strong>
                          </div>
                          <div>
                            <small>Total RMS</small>
                            <strong>{vm.connected ? `${vm.vTotalRms.toFixed(3)} V` : "—"}</strong>
                          </div>
                          <div>
                            <small>Inst / Vpp</small>
                            <strong>{vm.connected ? `${vm.vInst.toFixed(2)} / ${vm.vpp.toFixed(2)} V` : "—"}</strong>
                          </div>
                        </div>
                      </div>
                    ))}

                    {snapshot && snapshot.ammeters.map(am => (
                      <div key={am.componentId} className="cs-meter-card">
                        <div className="cs-meter-head">
                          <strong>{am.label} · Ammeter</strong>
                          <span className="cs-meter-status">
                            {!am.connected
                              ? "Open"
                              : am.polarity === "forward"
                                ? "Fwd (+)"
                                : am.polarity === "reverse"
                                  ? "Rev (−)"
                                  : "Zero"}
                          </span>
                        </div>
                        <div className="cs-meter-grid">
                          <div>
                            <small>Instant</small>
                            <strong>{am.connected ? `${(am.iInst * 1000).toFixed(2)} mA` : "—"}</strong>
                          </div>
                          <div>
                            <small>DC / RMS</small>
                            <strong>
                              {am.connected
                                ? `${(am.iDc * 1000).toFixed(2)} / ${(am.iRms * 1000).toFixed(2)} mA`
                                : "—"}
                            </strong>
                          </div>
                        </div>
                      </div>
                    ))}

                    {snapshot && snapshot.wattmeters.map(wm => (
                      <div key={wm.componentId} className="cs-meter-card">
                        <div className="cs-meter-head">
                          <strong>{wm.label} · Wattmeter</strong>
                          <span className="cs-meter-status">
                            {wm.connected
                              ? `PF ${wm.powerFactor.toFixed(2)} (${Math.abs(wm.phaseDeg).toFixed(1)}° ${wm.phaseDeg >= 0 ? "Lag" : "Lead"})`
                              : "Unwired"}
                          </span>
                        </div>
                        <div className="cs-meter-grid">
                          <div>
                            <small>Real (P)</small>
                            <strong>{wm.connected ? `${wm.pReal.toFixed(3)} W` : "—"}</strong>
                          </div>
                          <div>
                            <small>Reactive (Q)</small>
                            <strong>{wm.connected ? `${wm.qReactive.toFixed(3)} VAR` : "—"}</strong>
                          </div>
                          <div>
                            <small>Apparent (S)</small>
                            <strong>{wm.connected ? `${wm.sApparent.toFixed(3)} VA` : "—"}</strong>
                          </div>
                          <div>
                            <small>Vrms / Irms</small>
                            <strong>{wm.connected ? `${wm.vRms.toFixed(2)} V / ${(wm.iRms * 1000).toFixed(1)} mA` : "—"}</strong>
                          </div>
                        </div>
                      </div>
                    ))}

                    {snapshot && snapshot.freqMeters.map(fm => (
                      <div key={fm.componentId} className="cs-meter-card">
                        <div className="cs-meter-head">
                          <strong>{fm.label} · Frequency Meter</strong>
                          <span className="cs-meter-status">
                            {fm.connected
                              ? fm.freqHz
                                ? formatEngineering(fm.freqHz, "Hz", 2)
                                : "No Signal"
                              : "Open"}
                          </span>
                        </div>
                        <div className="cs-meter-grid">
                          <div>
                            <small>Zero-Cross Freq</small>
                            <strong>
                              {fm.connected && fm.zeroCrossHz
                                ? formatEngineering(fm.zeroCrossHz, "Hz", 2)
                                : "—"}
                            </strong>
                          </div>
                          <div>
                            <small>Carrier Peak (FFT)</small>
                            <strong>
                              {fm.connected && fm.fftPeakHz
                                ? formatEngineering(fm.fftPeakHz, "Hz", 2)
                                : "—"}
                            </strong>
                          </div>
                          <div>
                            <small>Period / Duty</small>
                            <strong>
                              {fm.connected && fm.periodSec
                                ? `${formatEngineering(fm.periodSec, "s", 2)} / ${fm.dutyPercent !== null ? `${fm.dutyPercent.toFixed(1)}%` : "—"}`
                                : "—"}
                            </strong>
                          </div>
                          <div>
                            <small>Amplitude Vpp</small>
                            <strong>{fm.connected ? `${fm.vpp.toFixed(2)} V` : "—"}</strong>
                          </div>
                        </div>
                      </div>
                    ))}

                    {(!snapshot || meterCount === 0) && (
                      <p className="cs-inspector-empty">No Voltmeter, Ammeter, Wattmeter, or Frequency Meter in circuit.</p>
                    )}
                  </section>
                );
              }

              return null;
            }}
          >
            {/* Compact Diagnostics Banner/Popup inside Canvas */}
            {diagOpen && (
              <section
                className="cs-float-diag-box"
                role="region"
                aria-label="Circuit Diagnostics Popup"
              >
                <div className="cs-float-head">
                  <h3>Diagnostics</h3>
                  <button
                    type="button"
                    className="cs-btn-sm"
                    onClick={() => {
                      setDiagManualOpen(false);
                      setDiagDismissedKey(diagKey);
                    }}
                    aria-label="Close diagnostics popup"
                  >
                    ×
                  </button>
                </div>
                <ul className="cs-diag-list">
                  {statusError && (
                    <li className="cs-diag error">
                      <span className="cs-diag-mark" aria-hidden="true">!</span>
                      <span>{statusError}</span>
                    </li>
                  )}
                  {snapshot?.diagnostics.map((d, i) => (
                    <li key={`${d.code}-${i}`} className={`cs-diag ${d.severity}`}>
                      <span className="cs-diag-mark" aria-hidden="true">
                        {d.severity === "error" ? "!" : d.severity === "warning" ? "▲" : "i"}
                      </span>
                      <span>{d.message}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </CircuitCanvas>

          {/* Bottom canvas telemetry & zoom readout */}
          <div className="cs-canvas-bar">
            <div className="cs-canvas-meta">
              <span>t = {snapshot ? `${(snapshot.simTime * 1000).toFixed(2)} ms` : "0.00 ms"}</span>
              <span>Nets: {snapshot?.netCount ?? 0}</span>
              <span>Parts: {components.length}</span>
              <span>ngspice WASM</span>
            </div>
            <div className="cs-zoom-controls">
              <button
                type="button"
                className="cs-btn-sm"
                onClick={() => setZoom(z => Math.max(0.45, Number((z - 0.15).toFixed(2))))}
                aria-label="Zoom out"
              >
                −
              </button>
              <button
                type="button"
                className="cs-btn-sm"
                onClick={() => {
                  setZoom(1);
                  setPan({ x: 20, y: 20 });
                }}
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                className="cs-btn-sm"
                onClick={() => setZoom(z => Math.min(2.4, Number((z + 0.15).toFixed(2))))}
                aria-label="Zoom in"
              >
                +
              </button>
            </div>
          </div>
          </div>
          </div>

          <div
            ref={rightTagRef}
            role="button"
            tabIndex={0}
            className={`cs-edge-tag is-right${rightDrawerOpen ? " is-active" : ""}`}
            aria-expanded={rightDrawerOpen}
            aria-label={
              rightDrawerOpen
                ? "Close simulation controls & measurement outputs drawer"
                : "Open simulation controls & measurement outputs drawer"
            }
            onMouseEnter={openRightDrawerOnHover}
            onMouseLeave={() => scheduleRightDrawerClose(240)}
            onClick={() => setRightDrawerOpen(open => !open)}
            onKeyDown={e => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                setRightDrawerOpen(open => !open);
              }
            }}
          >
            <div className="cs-edge-tag-inner">
              <span className="cs-edge-grip" aria-hidden="true" />
              <span>Controls &amp; Outputs</span>
              <span className="cs-edge-count">{meterCount > 0 ? meterCount : running ? "On" : "||"}</span>
              <svg
                className="cs-edge-chevron"
                width="12"
                height="12"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="m15 18-6-6 6-6" />
              </svg>
            </div>
          </div>
        </div>

        {/* Left Slide-Over Drawer: Circuit Elements */}
        {leftDrawerOpen && (
          <aside
            ref={leftDrawerRef}
            className="cs-side-drawer is-left"
            aria-label="Circuit Elements Drawer"
            onMouseEnter={openLeftDrawerOnHover}
            onMouseLeave={() => scheduleLeftDrawerClose(260)}
          >
            <div className="cs-drawer-head">
              <div>
                <h2>Circuit Elements</h2>
                <p>Click to place or drag onto dotted grid</p>
              </div>
              <button
                type="button"
                className="cs-drawer-close"
                onClick={() => setLeftDrawerOpen(false)}
                aria-label="Close circuit elements drawer"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M18 6 6 18" />
                  <path d="m6 6 12 12" />
                </svg>
              </button>
            </div>
            <div className="cs-drawer-search">
              <input
                type="search"
                className="cs-palette-search"
                value={paletteQuery}
                onChange={e => setPaletteQuery(e.target.value)}
                placeholder="Filter elements…"
                aria-label="Filter circuit elements"
              />
            </div>
            <div className="cs-drawer-body cs-palette-scroll">
              {filteredPalette.map(cat => (
                <div key={cat.id} className="cs-palette-cat">
                  <h3>{cat.title}</h3>
                  <div className="cs-palette-grid">
                    {cat.types.map(t => {
                      const def = COMPONENT_DEFS[t];
                      const isPlacing = placingType === t;
                      return (
                        <button
                          key={t}
                          type="button"
                          draggable
                          className={`cs-palette-item ${isPlacing ? "active" : ""}`}
                          onDragStart={e => {
                            draggingPaletteRef.current = true;
                            e.dataTransfer.setData("application/x-openee-component", t);
                            e.dataTransfer.effectAllowed = "copy";
                          }}
                          onDragEnd={() => {
                            draggingPaletteRef.current = false;
                            scheduleLeftDrawerClose(120);
                          }}
                          onClick={() => {
                            const next = placingType === t ? null : t;
                            setPlacingType(next);
                            if (next) setLeftDrawerOpen(false);
                          }}
                          title={`Place ${def.name}`}
                        >
                          <svg viewBox="-46 -38 92 76" className="cs-palette-icon" aria-hidden="true">
                            <SchematicSymbol type={t} params={def.defaultParams} />
                          </svg>
                          <span>{def.shortName}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </aside>
        )}

        {/* Right Slide-Over Drawer: Simulation Controls & Measurement Outputs */}
        {rightDrawerOpen && (
          <aside
            ref={rightDrawerRef}
            className="cs-side-drawer is-right"
            aria-label="Simulation Controls & Measurement Outputs Drawer"
            onMouseEnter={openRightDrawerOnHover}
            onMouseLeave={() => scheduleRightDrawerClose(260)}
          >
            <div className="cs-drawer-head">
              <div>
                <h2>Controls &amp; Outputs</h2>
                <p>{circuitName}</p>
              </div>
              <button
                type="button"
                className="cs-drawer-close"
                onClick={() => setRightDrawerOpen(false)}
                aria-label="Close controls & outputs drawer"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M18 6 6 18" />
                  <path d="m6 6 12 12" />
                </svg>
              </button>
            </div>
            <div className="cs-drawer-body cs-right-rail">
            {/* Panel 1: Simulation Controls */}
            <section className="cs-dash-card cs-controls-card" aria-label="Simulation Controls">
              <div className="cs-dash-head">
                <h2>Simulation Controls</h2>
                <span className={`cs-sim-state ${running ? "is-running" : "is-paused"}`}>
                  {running ? "● Running" : "❚❚ Paused"}
                </span>
              </div>

              <div className="cs-ctrl-transport">
                <button
                  type="button"
                  className={`cs-btn ${running ? "primary" : ""}`}
                  onClick={handleToggleRunning}
                >
                  {running ? "Pause" : "Play"}
                </button>
                <button type="button" className="cs-btn" onClick={handleStepOnce}>
                  Step
                </button>
                <button type="button" className="cs-btn" onClick={handleResetSim}>
                  Reset
                </button>
              </div>

              <div className="cs-ctrl-fields">
                <label className="cs-dash-field">
                  <span>Speed</span>
                  <select
                    aria-label="Simulation speed"
                    value={speed}
                    onChange={e => handleSpeedChange(Number(e.target.value))}
                  >
                    <option value={0.001}>1 ms/s</option>
                    <option value={0.002}>2 ms/s</option>
                    <option value={0.005}>5 ms/s</option>
                    <option value={0.01}>10 ms/s</option>
                    <option value={0.025}>25 ms/s</option>
                    <option value={0.1}>100 ms/s</option>
                  </select>
                </label>

                <label className="cs-dash-field">
                  <span>Preset</span>
                  <select
                    aria-label="Preset circuit"
                    value={presetId}
                    onChange={e => {
                      if (e.target.value) handleLoadPreset(e.target.value);
                    }}
                  >
                    <option value="" disabled>Custom circuit</option>
                    <optgroup label="Core Electronics">
                      {corePresets.map(p => (
                        <option key={p.id} value={p.id}>{p.name}</option>
                      ))}
                    </optgroup>
                    <optgroup label="Modulation & Demodulation">
                      {modPresets.map(p => (
                        <option key={p.id} value={p.id}>{p.name}</option>
                      ))}
                    </optgroup>
                    <optgroup label="Digital Communications">
                      {digitalPresets.map(p => (
                        <option key={p.id} value={p.id}>{p.name}</option>
                      ))}
                    </optgroup>
                  </select>
                </label>
              </div>

              {activePresetDescription && (
                <p className="cs-preset-summary">{activePresetDescription}</p>
              )}

              <div className="cs-ctrl-instruments">
                <button
                  type="button"
                  className={`cs-btn ${spectrumOpen ? "primary" : ""}`}
                  onClick={() => setSpectrumOpen(true)}
                  title="Study AC Bode & FFT/PSD spectral characteristics"
                >
                  Spectrum
                </button>
                {oscWiring.hasOsc && (
                  <button
                    type="button"
                    className={`cs-btn ${oscVisualOpen ? "primary" : ""}`}
                    onClick={() => setOscVisualOpen(true)}
                  >
                    OSC Visual
                  </button>
                )}
                {hasDiagnostics && (
                  <button
                    type="button"
                    className={`cs-btn danger ${diagOpen ? "primary" : ""}`}
                    onClick={() => {
                      if (diagOpen) {
                        setDiagManualOpen(false);
                        setDiagDismissedKey(diagKey);
                      } else {
                        setDiagManualOpen(true);
                      }
                    }}
                  >
                    Diagnostics ({(snapshot?.diagnostics.length ?? 0) + (statusError ? 1 : 0)})
                  </button>
                )}
              </div>
            </section>

            {/* Panel 2: Measurement Outputs */}
            <section className="cs-dash-card cs-outputs-panel" aria-label="Measurement Outputs">
              <div className="cs-dash-head">
                <h2>Measurement Outputs</h2>
                <div className="cs-seg-group" role="tablist" aria-label="Output filter">
                  {(["all", "meters", "nodes"] as const).map(tab => (
                    <button
                      key={tab}
                      type="button"
                      role="tab"
                      aria-selected={outputTab === tab}
                      className={`cs-btn-sm ${outputTab === tab ? "active" : ""}`}
                      onClick={() => setOutputTab(tab)}
                    >
                      {tab === "all" ? "All" : tab === "meters" ? "Meters" : "Nodes"}
                    </button>
                  ))}
                </div>
              </div>

              <div className="cs-outputs-scroll">
                {outputTab !== "nodes" && snapshot && (
                  <>
                    {snapshot.voltmeters.map(vm => (
                      <div key={vm.componentId} className="cs-output-card">
                        <div className="cs-output-head">
                          <strong>{vm.label} · Voltmeter</strong>
                          <span className="cs-meter-status">
                            {vm.connected
                              ? vm.thdPercent !== undefined
                                ? `THD ${vm.thdPercent.toFixed(1)}%`
                                : "Connected"
                              : "Open"}
                          </span>
                        </div>
                        <div className="cs-output-grid">
                          <div>
                            <small>DC Mean</small>
                            <strong>{vm.connected ? `${vm.vDc.toFixed(3)} V` : "—"}</strong>
                          </div>
                          <div>
                            <small>AC RMS</small>
                            <strong>{vm.connected ? `${vm.vAcRms.toFixed(3)} V` : "—"}</strong>
                          </div>
                          <div>
                            <small>Total RMS</small>
                            <strong>{vm.connected ? `${vm.vTotalRms.toFixed(3)} V` : "—"}</strong>
                          </div>
                          <div>
                            <small>Inst / Vpp</small>
                            <strong>{vm.connected ? `${vm.vInst.toFixed(2)} / ${vm.vpp.toFixed(2)} V` : "—"}</strong>
                          </div>
                        </div>
                      </div>
                    ))}

                    {snapshot.ammeters.map(am => (
                      <div key={am.componentId} className="cs-output-card">
                        <div className="cs-output-head">
                          <strong>{am.label} · Ammeter</strong>
                          <span className="cs-meter-status">
                            {!am.connected
                              ? "Open"
                              : am.polarity === "forward"
                                ? "Fwd (+)"
                                : am.polarity === "reverse"
                                  ? "Rev (−)"
                                  : "Zero"}
                          </span>
                        </div>
                        <div className="cs-output-grid">
                          <div>
                            <small>Instant</small>
                            <strong>{am.connected ? `${(am.iInst * 1000).toFixed(2)} mA` : "—"}</strong>
                          </div>
                          <div>
                            <small>DC / RMS</small>
                            <strong>
                              {am.connected
                                ? `${(am.iDc * 1000).toFixed(2)} / ${(am.iRms * 1000).toFixed(2)} mA`
                                : "—"}
                            </strong>
                          </div>
                        </div>
                      </div>
                    ))}

                    {snapshot.wattmeters.map(wm => (
                      <div key={wm.componentId} className="cs-output-card">
                        <div className="cs-output-head">
                          <strong>{wm.label} · Wattmeter</strong>
                          <span className="cs-meter-status">
                            {wm.connected
                              ? `PF ${wm.powerFactor.toFixed(2)} (${Math.abs(wm.phaseDeg).toFixed(1)}° ${wm.phaseDeg >= 0 ? "Lag" : "Lead"})`
                              : "Unwired"}
                          </span>
                        </div>
                        <div className="cs-output-grid">
                          <div>
                            <small>Real (P)</small>
                            <strong>{wm.connected ? `${wm.pReal.toFixed(3)} W` : "—"}</strong>
                          </div>
                          <div>
                            <small>Reactive (Q)</small>
                            <strong>{wm.connected ? `${wm.qReactive.toFixed(3)} VAR` : "—"}</strong>
                          </div>
                          <div>
                            <small>Apparent (S)</small>
                            <strong>{wm.connected ? `${wm.sApparent.toFixed(3)} VA` : "—"}</strong>
                          </div>
                          <div>
                            <small>Vrms / Irms</small>
                            <strong>{wm.connected ? `${wm.vRms.toFixed(2)} V / ${(wm.iRms * 1000).toFixed(1)} mA` : "—"}</strong>
                          </div>
                        </div>
                      </div>
                    ))}

                    {snapshot.freqMeters.map(fm => (
                      <div key={fm.componentId} className="cs-output-card">
                        <div className="cs-output-head">
                          <strong>{fm.label} · Frequency</strong>
                          <span className="cs-meter-status">
                            {fm.connected
                              ? fm.freqHz
                                ? formatEngineering(fm.freqHz, "Hz", 2)
                                : "No Signal"
                              : "Open"}
                          </span>
                        </div>
                        <div className="cs-output-grid">
                          <div>
                            <small>Zero-Cross</small>
                            <strong>
                              {fm.connected && fm.zeroCrossHz
                                ? formatEngineering(fm.zeroCrossHz, "Hz", 2)
                                : "—"}
                            </strong>
                          </div>
                          <div>
                            <small>FFT Peak</small>
                            <strong>
                              {fm.connected && fm.fftPeakHz
                                ? formatEngineering(fm.fftPeakHz, "Hz", 2)
                                : "—"}
                            </strong>
                          </div>
                        </div>
                      </div>
                    ))}

                    {oscWiring.hasOsc && (
                      <div className="cs-output-card">
                        <div className="cs-output-head">
                          <strong>{oscWiring.label} · Oscilloscope</strong>
                          <button
                            type="button"
                            className="cs-btn-sm"
                            onClick={() => setOscVisualOpen(true)}
                          >
                            Open Scope
                          </button>
                        </div>
                        <div className="cs-scope-readouts">
                          <div className="cs-scope-ch cs-ch1">
                            <span className="cs-ch-title">CH1</span>
                            <span>{oscWiring.ch1 ? `${oscPreviewStats.ch1.vpp.toFixed(2)} Vpp` : "Unwired"}</span>
                            <span>{oscWiring.ch1 ? `${oscPreviewStats.ch1.vRms.toFixed(2)} Vrms` : "—"}</span>
                            <span>{oscWiring.ch1 && oscPreviewStats.ch1.freqHz ? `${oscPreviewStats.ch1.freqHz.toFixed(1)} Hz` : "—"}</span>
                          </div>
                          <div className="cs-scope-ch cs-ch2">
                            <span className="cs-ch-title">CH2</span>
                            <span>{oscWiring.ch2 ? `${oscPreviewStats.ch2.vpp.toFixed(2)} Vpp` : "Unwired"}</span>
                            <span>{oscWiring.ch2 ? `${oscPreviewStats.ch2.vRms.toFixed(2)} Vrms` : "—"}</span>
                            <span>{oscWiring.ch2 && oscPreviewStats.ch2.freqHz ? `${oscPreviewStats.ch2.freqHz.toFixed(1)} Hz` : "—"}</span>
                          </div>
                        </div>
                      </div>
                    )}
                  </>
                )}

                {outputTab !== "meters" && selectedComp && snapshot && (
                  <div className="cs-output-card">
                    <div className="cs-output-head">
                      <strong>Selected · {selectedComp.params.label ?? COMPONENT_DEFS[selectedComp.type].prefix}</strong>
                      <span className="cs-meter-status">{COMPONENT_DEFS[selectedComp.type].shortName}</span>
                    </div>
                    <div className="cs-output-grid">
                      <div>
                        <small>Current</small>
                        <strong>
                          {snapshot.componentCurrents[selectedComp.id] !== undefined
                            ? formatEngineering(snapshot.componentCurrents[selectedComp.id]!, "A", 2)
                            : "—"}
                        </strong>
                      </div>
                      <div>
                        <small>Power</small>
                        <strong>
                          {snapshot.componentPower[selectedComp.id] !== undefined
                            ? formatEngineering(snapshot.componentPower[selectedComp.id]!, "W", 2)
                            : "—"}
                        </strong>
                      </div>
                    </div>
                  </div>
                )}

                {outputTab !== "meters" && nodeReadouts.length > 0 && (
                  <div className="cs-node-table-wrap">
                    <table className="cs-node-table">
                      <thead>
                        <tr>
                          <th>Node</th>
                          <th>Voltage</th>
                        </tr>
                      </thead>
                      <tbody>
                        {nodeReadouts.map(n => (
                          <tr key={n.net}>
                            <td title={n.label}>{n.label}</td>
                            <td>{formatEngineering(n.voltage, "V", 3)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {((outputTab === "meters" && meterCount === 0 && !oscWiring.hasOsc) ||
                  (outputTab === "nodes" && nodeReadouts.length === 0 && !selectedComp) ||
                  (outputTab === "all" && meterCount === 0 && !oscWiring.hasOsc && nodeReadouts.length === 0)) && (
                  <p className="cs-outputs-empty">
                    Place circuit elements and probes (Voltmeter, Ammeter, Wattmeter, Frequency Meter, or Oscilloscope) or load a preset to view live measurements.
                  </p>
                )}
              </div>
            </section>
            </div>
          </aside>
        )}
      </div>

      {/* Full 2-Channel Oscilloscope & FFT Spectrum Modal */}
      {oscVisualOpen && (
        <div className={`cs-modal-backdrop${oscFullscreen ? " is-fullscreen" : ""}`} role="presentation">
          <div
            className={`cs-modal cs-modal-lg${oscFullscreen ? " is-fullscreen" : ""}`}
            role="dialog"
            aria-modal="true"
            aria-label="2-Channel Oscilloscope Visual"
            onClick={e => e.stopPropagation()}
          >
            <div className="cs-modal-head">
              <h3>{oscWiring.label} · Time &amp; FFT Spectrum</h3>
              <div className="cs-modal-head-actions">
                <button
                  type="button"
                  className={`cs-btn-sm${oscFullscreen ? " active" : ""}`}
                  onClick={() => setOscFullscreen(f => !f)}
                  aria-label={oscFullscreen ? "Exit fullscreen oscilloscope" : "Fullscreen oscilloscope"}
                >
                  {oscFullscreen ? "Exit Fullscreen" : "Fullscreen"}
                </button>
                <button
                  type="button"
                  className="cs-btn-sm"
                  onClick={() => {
                    setOscFullscreen(false);
                    setOscVisualOpen(false);
                  }}
                  aria-label="Close oscilloscope visual"
                >
                  ×
                </button>
              </div>
            </div>
            <OscilloscopePanel
              samples={snapshot?.scopeSamples ?? []}
              hasOscilloscope={oscWiring.hasOsc}
              ch1Connected={oscWiring.ch1}
              ch2Connected={oscWiring.ch2}
              canvasHeight={oscFullscreen ? Math.max(380, viewportHeight - 240) : 340}
              workspaceMaxFreqHz={workspaceFreqContext.maxFreqHz}
            />
          </div>
        </div>
      )}

      {/* Spectral Characteristics Analyzer Modal (AC Bode Sweep + Zero-Padded FFT/PSD + Harmonics) */}
      {spectrumOpen && (
        <div className={`cs-modal-backdrop${spectrumFullscreen ? " is-fullscreen" : ""}`} role="presentation">
          <div
            className={`cs-modal cs-modal-lg${spectrumFullscreen ? " is-fullscreen" : ""}`}
            role="dialog"
            aria-modal="true"
            aria-label="Spectral Characteristics Analyzer"
            onClick={e => e.stopPropagation()}
          >
            <div className="cs-modal-head">
              <h3>Spectral Characteristics · Bode &amp; FFT / PSD</h3>
              <div className="cs-modal-head-actions">
                <button
                  type="button"
                  className={`cs-btn-sm${spectrumFullscreen ? " active" : ""}`}
                  onClick={() => setSpectrumFullscreen(f => !f)}
                  aria-label={spectrumFullscreen ? "Exit fullscreen spectral analyzer" : "Fullscreen spectral analyzer"}
                >
                  {spectrumFullscreen ? "Exit Fullscreen" : "Fullscreen"}
                </button>
                <button
                  type="button"
                  className="cs-btn-sm"
                  onClick={() => {
                    setSpectrumFullscreen(false);
                    setSpectrumOpen(false);
                  }}
                  aria-label="Close spectral analyzer"
                >
                  ×
                </button>
              </div>
            </div>
            <SpectrumAnalyzerPanel
              result={spectralResult}
              loading={spectrumLoading}
              netChoices={netChoices}
              sourceChoices={sourceChoices}
              probeNet={effectiveProbeNet}
              refSourceId={effectiveSourceId}
              onChangeProbeNet={setSpectrumProbeNet}
              onChangeRefSource={setSpectrumSourceId}
              onRefresh={windowFunc => triggerSpectralAnalysis(effectiveProbeNet, effectiveSourceId, windowFunc)}
              canvasHeight={spectrumFullscreen ? Math.max(420, viewportHeight - 310) : undefined}
              workspaceContext={workspaceFreqContext}
            />
          </div>
        </div>
      )}
    </section>
  );
}
