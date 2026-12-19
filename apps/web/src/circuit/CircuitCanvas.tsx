import type React from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  COMPONENT_DEFS,
  GRID_SIZE,
  formatEngineering,
  getComponentPinsWorld,
  snapToGrid,
} from "./catalog";
import { SchematicSymbol } from "./SchematicSymbols";
import type {
  CircuitComponent,
  CircuitWire,
  ComponentType,
  PinWorldPos,
  SolverSnapshot,
  WireTarget,
} from "./types";

type ContextMenuState =
  | { kind: "comp"; compId: string; x: number; y: number }
  | { kind: "wire"; wireId: string; tapX: number; tapY: number; x: number; y: number }
  | null;

export interface PopupAnchorPos {
  left: number;
  top: number;
  wrapWidth: number;
  wrapHeight: number;
}

interface CircuitCanvasProps {
  components: readonly CircuitComponent[];
  wires: readonly CircuitWire[];
  selectedCompIds: readonly string[];
  selectedWireIds: readonly string[];
  anchorCompId: string | null;
  placingType: ComponentType | null;
  boxSelectMode?: boolean;
  zoom: number;
  pan: { x: number; y: number };
  snapshot: SolverSnapshot | null;
  onViewportChange: (nextZoom: number, nextPan: { x: number; y: number }) => void;
  onPanChange: (next: { x: number; y: number }) => void;
  onSelectComps: (ids: string[]) => void;
  onOpenDetailsWindow: (id: string) => void;
  onOpenEditModal: (id: string) => void;
  onTouchOscilloscope: (id: string) => void;
  onTouchMeterProbe: (id: string) => void;
  onSelectWires: (ids: string[]) => void;
  onMoveStart: () => void;
  onMoveComp: (id: string, x: number, y: number) => void;
  onMoveEnd: (moved: boolean) => void;
  onMoveWireStart: () => void;
  onMoveWire: (wireId: string, bendOffset: number, bendY: number) => void;
  onMoveWireEnd: (moved: boolean) => void;
  onDropPlace: (type: ComponentType, x: number, y: number) => void;
  onConnectWireTarget: (from: WireTarget, to: WireTarget) => void;
  onTapWire: (wireId: string, x: number, y: number) => void;
  onRotateComp: (id: string) => void;
  onDuplicateComp: (id: string) => void;
  onDeleteComp: (id: string) => void;
  onDeleteWire: (id: string) => void;
  onToggleSwitch: (id: string) => void;
  onCancelPlace: () => void;
  renderAnchoredPopup?: (anchor: PopupAnchorPos | null) => React.ReactNode;
  children?: React.ReactNode;
}

function getWirePoints(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  bendOffset = 0,
  bendY = 0,
): Array<{ x: number; y: number }> {
  const ox = snapToGrid(bendOffset);
  const oy = snapToGrid(bendY);
  if (Math.abs(ox) < 1 && Math.abs(oy) < 1) {
    if (Math.abs(x1 - x2) < 1 || Math.abs(y1 - y2) < 1) {
      return [{ x: x1, y: y1 }, { x: x2, y: y2 }];
    }
    const midX = snapToGrid((x1 + x2) / 2);
    return [
      { x: x1, y: y1 },
      { x: midX, y: y1 },
      { x: midX, y: y2 },
      { x: x2, y: y2 },
    ];
  }

  if (Math.abs(y1 - y2) < 1) {
    const cy = snapToGrid(y1 + (Math.abs(oy) >= 1 ? oy : 20));
    if (Math.abs(ox) < 1) {
      return [
        { x: x1, y: y1 },
        { x: x1, y: cy },
        { x: x2, y: cy },
        { x: x2, y: y2 },
      ];
    }
    const mx = snapToGrid((x1 + x2) / 2 + ox);
    return [
      { x: x1, y: y1 },
      { x: x1, y: cy },
      { x: mx, y: cy },
      { x: mx, y: y2 },
      { x: x2, y: y2 },
    ];
  }

  if (Math.abs(x1 - x2) < 1) {
    const cx = snapToGrid(x1 + (Math.abs(ox) >= 1 ? ox : 20));
    if (Math.abs(oy) < 1) {
      return [
        { x: x1, y: y1 },
        { x: cx, y: y1 },
        { x: cx, y: y2 },
        { x: x2, y: y2 },
      ];
    }
    const my = snapToGrid((y1 + y2) / 2 + oy);
    return [
      { x: x1, y: y1 },
      { x: cx, y: y1 },
      { x: cx, y: my },
      { x: x2, y: my },
      { x: x2, y: y2 },
    ];
  }

  const midX = snapToGrid((x1 + x2) / 2 + ox);
  if (Math.abs(oy) < 1) {
    return [
      { x: x1, y: y1 },
      { x: midX, y: y1 },
      { x: midX, y: y2 },
      { x: x2, y: y2 },
    ];
  }
  const midY = snapToGrid((y1 + y2) / 2 + oy);
  return [
    { x: x1, y: y1 },
    { x: x1, y: midY },
    { x: midX, y: midY },
    { x: midX, y: y2 },
    { x: x2, y: y2 },
  ];
}

function pointsToPath(pts: readonly { x: number; y: number }[]): string {
  if (pts.length === 0) return "";
  return pts.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${p.y}`).join(" ");
}

function closestPointOnSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): { x: number; y: number; distSq: number } {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) {
    return { x: ax, y: ay, distSq: (px - ax) ** 2 + (py - ay) ** 2 };
  }
  const t = Math.max(0.05, Math.min(0.95, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  const qx = ax + t * dx;
  const qy = ay + t * dy;
  const sx = Math.abs(dx) >= Math.abs(dy) ? snapToGrid(qx) : ax;
  const sy = Math.abs(dy) > Math.abs(dx) ? snapToGrid(qy) : ay;
  return { x: sx, y: sy, distSq: (px - sx) ** 2 + (py - sy) ** 2 };
}

function formatCompSummary(c: CircuitComponent, snapshot: SolverSnapshot | null): string {
  const p = c.params;
  switch (c.type) {
    case "dc_source":
      return `${(p.voltage ?? 9).toFixed(1)} V`;
    case "ac_source":
      return `${(p.voltage ?? 10).toFixed(1)} V · ${formatEngineering(p.frequency ?? 100, "Hz", 0)}`;
    case "pulse_source":
      return `${(p.waveform ?? "square").toUpperCase()} ${formatEngineering(p.frequency ?? 500, "Hz", 0)}`;
    case "dc_current":
      return formatEngineering(p.current ?? 0.01, "A", 1);
    case "noise_source":
      return `${(p.noiseRms ?? 0.5).toFixed(2)} Vrms`;
    case "mod_source":
      return `${(p.modType ?? "am").toUpperCase().replace("_", "-")} ${formatEngineering(p.frequency ?? 10000, "Hz", 0)}`;
    case "bit_source":
      return `${(p.lineCode ?? "nrz").toUpperCase()} ${formatEngineering(p.bitRate ?? 1000, "bps", 0)}`;
    case "digital_mod":
      return `${(p.digitalScheme ?? "ask").toUpperCase()} ${formatEngineering(p.frequency ?? 10000, "Hz", 0)}`;
    case "vco":
      return `${formatEngineering(p.frequency ?? 10000, "Hz", 0)} · ${formatEngineering(p.vcoGain ?? 2000, "Hz/V", 0)}`;
    case "logic_gate":
      return (p.gateType ?? "xor").toUpperCase();
    case "d_flipflop":
      return "D-FF";
    case "mic":
      return `${(p.micMode ?? "voice").toUpperCase()}${p.micClipName ? " ●" : ""}`;
    case "antenna":
      return `${(p.antennaRole ?? "tx").toUpperCase()} ${formatEngineering(p.frequency ?? 15000, "Hz", 0)}`;
    case "speaker":
      return formatEngineering(p.resistance ?? 8, "Ω", 0);
    case "rf_mixer":
      return `K=${(p.gain ?? 0.5).toFixed(1)}`;
    case "coax_line":
      return `${(p.characteristicZ ?? 50).toFixed(0)} Ω`;
    case "resistor":
      return formatEngineering(p.resistance ?? 1000, "Ω", 1);
    case "capacitor":
      return formatEngineering(p.capacitance ?? 1e-6, "F", 1);
    case "inductor":
      return formatEngineering(p.inductance ?? 0.1, "H", 1);
    case "crystal":
      return formatEngineering(
        1 / (2 * Math.PI * Math.sqrt((p.motionalL ?? 14e-3) * (p.motionalC ?? 15e-9))),
        "Hz",
        1,
      );
    case "varactor":
      return formatEngineering(p.cjo ?? 100e-9, "F", 0);
    case "zener":
      return `${(p.breakdownV ?? 5.1).toFixed(1)} V`;
    case "switch":
      return p.closed ?? true ? "Closed" : "Open";
    case "spdt_switch":
      return p.closed ?? true ? "COM→A" : "COM→B";
    case "push_button":
      return p.closed ?? false ? "Pressed" : "Open";
    case "relay":
      return snapshot?.relayStates[c.id] ? "COM→NO" : "COM→NC";
    case "fuse":
      return (snapshot?.blownFuses[c.id] || p.fuseBlown)
        ? "BLOWN"
        : `${(p.ratedCurrent ?? 0.5).toFixed(2)} A`;
    case "potentiometer":
      return `${formatEngineering(p.resistance ?? 10000, "Ω", 0)} (${Math.round((p.wiper ?? 0.5) * 100)}%)`;
    case "lamp": {
      const pw = snapshot?.componentPower[c.id];
      if (pw !== undefined && Number.isFinite(pw) && pw > 1e-4) {
        return `${pw.toFixed(2)} W`;
      }
      return `${(p.ratedVoltage ?? 12).toFixed(0)}V/${(p.ratedPower ?? 1.5).toFixed(1)}W`;
    }
    case "transformer":
    case "ct_transformer":
      return `1:${(p.turnsRatio ?? 1).toFixed(1)}`;
    case "opamp":
      return `±${(p.railVoltage ?? 15).toFixed(0)} V`;
    case "comparator":
      return `${(p.vLow ?? 0).toFixed(0)}..${(p.railVoltage ?? 5).toFixed(0)} V`;
    case "voltmeter": {
      const vm = snapshot?.voltmeters.find(m => m.componentId === c.id);
      if (!vm || !vm.connected) return "Open";
      return vm.vAcRms > 0.02
        ? `${vm.vTotalRms.toFixed(2)} Vrms`
        : `${vm.vDc.toFixed(2)} V`;
    }
    case "ammeter": {
      const am = snapshot?.ammeters.find(m => m.componentId === c.id);
      if (!am || !am.connected) return "Open";
      const val = am.iRms > Math.abs(am.iDc) * 1.1 && am.iRms > 1e-5 ? am.iRms : am.iInst;
      return formatEngineering(val, "A", 1);
    }
    case "wattmeter": {
      const wm = snapshot?.wattmeters.find(m => m.componentId === c.id);
      if (!wm || !wm.connected) return "Unwired";
      return `${wm.pReal.toFixed(2)} W`;
    }
    case "freq_meter": {
      const fm = snapshot?.freqMeters.find(m => m.componentId === c.id);
      if (!fm || !fm.connected) return "Open";
      return fm.freqHz ? formatEngineering(fm.freqHz, "Hz", 1) : "— Hz";
    }
    case "oscilloscope":
      return "OSC";
    default:
      return "";
  }
}

export function CircuitCanvas({
  components,
  wires,
  selectedCompIds,
  selectedWireIds,
  anchorCompId,
  placingType,
  boxSelectMode = false,
  zoom,
  pan,
  snapshot,
  onViewportChange,
  onPanChange,
  onSelectComps,
  onOpenDetailsWindow,
  onOpenEditModal,
  onTouchOscilloscope,
  onTouchMeterProbe,
  onSelectWires,
  onMoveStart,
  onMoveComp,
  onMoveEnd,
  onMoveWireStart,
  onMoveWire,
  onMoveWireEnd,
  onDropPlace,
  onConnectWireTarget,
  onTapWire,
  onRotateComp,
  onDuplicateComp,
  onDeleteComp,
  onDeleteWire,
  onToggleSwitch,
  onCancelPlace,
  renderAnchoredPopup,
  children,
}: CircuitCanvasProps) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [cursorWorld, setCursorWorld] = useState<{ x: number; y: number } | null>(null);
  const [wireStart, setWireStart] = useState<WireTarget | null>(null);
  const [hoveredPin, setHoveredPin] = useState<PinWorldPos | null>(null);
  const [hoveredWireTap, setHoveredWireTap] = useState<{ wireId: string; x: number; y: number } | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState>(null);
  const [svgSize, setSvgSize] = useState<{ w: number; h: number }>({ w: 1040, h: 620 });
  const [marqueeBox, setMarqueeBox] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null);

  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const panRef = useRef(pan);
  panRef.current = pan;

  const activePointersRef = useRef<Map<number, { clientX: number; clientY: number }>>(new Map());
  const lastEmptyDownRef = useRef<{ time: number; clientX: number; clientY: number } | null>(null);

  const dragStateRef = useRef<
    | { kind: "comp"; compId: string; offsetX: number; offsetY: number; startX: number; startY: number; pointerId: number; moved: boolean; wasAlreadySelected: boolean; shiftKey: boolean }
    | { kind: "wire-move"; wireId: string; startWorldX: number; startWorldY: number; startBendX: number; startBendY: number; pointerId: number; moved: boolean }
    | { kind: "pan"; startClientX: number; startClientY: number; startPanX: number; startPanY: number }
    | { kind: "marquee"; startWorldX: number; startWorldY: number; pointerId: number; additive: boolean; baseCompIds: string[]; baseWireIds: string[] }
    | { kind: "pinch"; startDist: number; startZoom: number; midWorldX: number; midWorldY: number }
    | { kind: "wire-drag"; startX: number; startY: number }
    | null
  >(null);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const update = () => {
      const r = svg.getBoundingClientRect();
      if (r.width > 10 && r.height > 10) {
        setSvgSize({ w: r.width, h: r.height });
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(svg);
    return () => ro.disconnect();
  }, []);

  const clientToWorld = useCallback(
    (clientX: number, clientY: number): { x: number; y: number } => {
      const svg = svgRef.current;
      if (!svg) return { x: 0, y: 0 };
      const ctm = svg.getScreenCTM();
      if (ctm) {
        const pt = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse());
        return { x: pt.x, y: pt.y };
      }
      const rect = svg.getBoundingClientRect();
      return {
        x: panRef.current.x + (clientX - rect.left) / zoomRef.current,
        y: panRef.current.y + (clientY - rect.top) / zoomRef.current,
      };
    },
    [],
  );

  // Zoom ONLY on two-finger pinch/radiate-out gesture (ctrlKey trackpad pinch OR multi-touch pointer spread), NEVER plain scroll!
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return; // Plain two-finger / mouse-wheel scroll never zooms
      e.preventDefault();
      const curZoom = zoomRef.current;
      const curPan = panRef.current;
      const scaleFactor = Math.exp(-e.deltaY * 0.008);
      const nextZoom = Number(Math.min(2.4, Math.max(0.45, curZoom * scaleFactor)).toFixed(3));
      if (nextZoom === curZoom) return;

      const worldAtCursor = clientToWorld(e.clientX, e.clientY);
      const ratio = curZoom / nextZoom;
      const nextPan = {
        x: worldAtCursor.x - (worldAtCursor.x - curPan.x) * ratio,
        y: worldAtCursor.y - (worldAtCursor.y - curPan.y) * ratio,
      };
      onViewportChange(nextZoom, nextPan);
    };
    svg.addEventListener("wheel", onWheel, { passive: false });
    return () => svg.removeEventListener("wheel", onWheel);
  }, [clientToWorld, onViewportChange]);

  const pinLookup = useMemo(() => {
    const map = new Map<string, PinWorldPos>();
    for (const c of components) {
      for (const pin of getComponentPinsWorld(c)) {
        map.set(`${pin.componentId}:${pin.pinId}`, pin);
      }
    }
    return map;
  }, [components]);

  const wirePolylines = useMemo(() => {
    return wires
      .map(w => {
        const p1 = pinLookup.get(`${w.from.componentId}:${w.from.pinId}`);
        const p2 = pinLookup.get(`${w.to.componentId}:${w.to.pinId}`);
        if (!p1 || !p2) return null;
        return { wire: w, pts: getWirePoints(p1.x, p1.y, p2.x, p2.y, w.bendOffset ?? 0, w.bendY ?? 0), p1, p2 };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [wires, pinLookup]);

  const findNearestWireTap = useCallback(
    (wx: number, wy: number): { wireId: string; x: number; y: number } | null => {
      let best: { wireId: string; x: number; y: number; distSq: number } | null = null;
      const thresholdSq = 12 * 12;
      for (const item of wirePolylines) {
        if (wireStart?.kind === "wire" && wireStart.wireId === item.wire.id) continue;
        for (let i = 0; i + 1 < item.pts.length; i++) {
          const a = item.pts[i]!;
          const b = item.pts[i + 1]!;
          const hit = closestPointOnSegment(wx, wy, a.x, a.y, b.x, b.y);
          if (hit.distSq <= thresholdSq && (!best || hit.distSq < best.distSq)) {
            best = { wireId: item.wire.id, x: hit.x, y: hit.y, distSq: hit.distSq };
          }
        }
      }
      return best ? { wireId: best.wireId, x: best.x, y: best.y } : null;
    },
    [wirePolylines, wireStart],
  );

  const getWireTargetPos = (t: WireTarget): { x: number; y: number } =>
    t.kind === "pin" ? { x: t.pin.x, y: t.pin.y } : { x: t.x, y: t.y };

  const openContextAt = (clientX: number, clientY: number, menu: Exclude<ContextMenuState, null>) => {
    const rect = wrapRef.current?.getBoundingClientRect();
    const relX = rect ? Math.min(Math.max(8, clientX - rect.left), Math.max(8, rect.width - 188)) : 24;
    const relY = rect ? Math.min(Math.max(8, clientY - rect.top), Math.max(8, rect.height - 190)) : 24;
    setContextMenu({ ...menu, x: relX, y: relY });
  };

  const beginPinchIfTwoPointers = () => {
    if (activePointersRef.current.size !== 2) return false;
    const pts = [...activePointersRef.current.values()];
    const p1 = pts[0]!;
    const p2 = pts[1]!;
    const startDist = Math.max(12, Math.hypot(p2.clientX - p1.clientX, p2.clientY - p1.clientY));
    const midClientX = 0.5 * (p1.clientX + p2.clientX);
    const midClientY = 0.5 * (p1.clientY + p2.clientY);
    const midWorld = clientToWorld(midClientX, midClientY);
    dragStateRef.current = {
      kind: "pinch",
      startDist,
      startZoom: zoomRef.current,
      midWorldX: midWorld.x,
      midWorldY: midWorld.y,
    };
    return true;
  };

  const handlePointerDownCanvas = (e: React.PointerEvent<SVGSVGElement>) => {
    setContextMenu(null);
    activePointersRef.current.set(e.pointerId, { clientX: e.clientX, clientY: e.clientY });
    if (beginPinchIfTwoPointers()) return;

    if (e.button === 2) return;
    const world = clientToWorld(e.clientX, e.clientY);

    if (placingType) {
      onDropPlace(placingType, snapToGrid(world.x), snapToGrid(world.y));
      return;
    }

    if (wireStart && hoveredWireTap) {
      const target: WireTarget = {
        kind: "wire",
        wireId: hoveredWireTap.wireId,
        x: hoveredWireTap.x,
        y: hoveredWireTap.y,
      };
      onConnectWireTarget(wireStart, target);
      setWireStart(null);
      setHoveredWireTap(null);
      dragStateRef.current = null;
      return;
    }

    if (wireStart) {
      setWireStart(null);
      setHoveredWireTap(null);
      return;
    }

    const now = performance.now();
    const prevEmpty = lastEmptyDownRef.current;
    const isDoublePress =
      e.detail >= 2 ||
      (prevEmpty !== null &&
        now - prevEmpty.time < 500 &&
        Math.hypot(e.clientX - prevEmpty.clientX, e.clientY - prevEmpty.clientY) < 28);

    if (isDoublePress || e.shiftKey || boxSelectMode) {
      lastEmptyDownRef.current = null;
      if (!e.shiftKey) {
        onSelectComps([]);
        onSelectWires([]);
      }
      dragStateRef.current = {
        kind: "marquee",
        startWorldX: world.x,
        startWorldY: world.y,
        pointerId: e.pointerId,
        additive: e.shiftKey,
        baseCompIds: e.shiftKey ? [...selectedCompIds] : [],
        baseWireIds: e.shiftKey ? [...selectedWireIds] : [],
      };
      setMarqueeBox({ x1: world.x, y1: world.y, x2: world.x, y2: world.y });
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }

    lastEmptyDownRef.current = { time: now, clientX: e.clientX, clientY: e.clientY };
    onSelectComps([]);
    onSelectWires([]);
    dragStateRef.current = {
      kind: "pan",
      startClientX: e.clientX,
      startClientY: e.clientY,
      startPanX: pan.x,
      startPanY: pan.y,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMoveCanvas = (e: React.PointerEvent<SVGSVGElement>) => {
    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, { clientX: e.clientX, clientY: e.clientY });
    }

    const drag = dragStateRef.current;
    if (drag?.kind === "pinch" && activePointersRef.current.size === 2) {
      const pts = [...activePointersRef.current.values()];
      const p1 = pts[0]!;
      const p2 = pts[1]!;
      const curDist = Math.max(12, Math.hypot(p2.clientX - p1.clientX, p2.clientY - p1.clientY));
      const nextZoom = Number(
        Math.min(2.4, Math.max(0.45, drag.startZoom * (curDist / drag.startDist))).toFixed(3),
      );
      const midClientX = 0.5 * (p1.clientX + p2.clientX);
      const midClientY = 0.5 * (p1.clientY + p2.clientY);
      const curSvg = svgRef.current;
      if (curSvg) {
        const rect = curSvg.getBoundingClientRect();
        const viewW = 1040 / nextZoom;
        const viewH = 620 / nextZoom;
        const scale = Math.max(rect.width / viewW, rect.height / viewH);
        const offsetX = (rect.width - viewW * scale) / 2;
        const offsetY = (rect.height - viewH * scale) / 2;
        const relX = midClientX - rect.left;
        const relY = midClientY - rect.top;
        const nextPan = {
          x: drag.midWorldX - (relX - offsetX) / scale,
          y: drag.midWorldY - (relY - offsetY) / scale,
        };
        onViewportChange(nextZoom, nextPan);
      }
      return;
    }

    const world = clientToWorld(e.clientX, e.clientY);
    setCursorWorld({ x: snapToGrid(world.x), y: snapToGrid(world.y) });

    // Only highlight wire-tap targets while actively routing a wire from a pin; plain wire clicks/hovers move the wire only
    if (wireStart && !hoveredPin && !placingType) {
      setHoveredWireTap(findNearestWireTap(world.x, world.y));
    } else {
      setHoveredWireTap(null);
    }

    if (!drag) return;
    if (drag.kind === "comp") {
      if (!drag.moved && Math.hypot(world.x - drag.startX, world.y - drag.startY) > 4) {
        drag.moved = true;
        onMoveStart();
        try {
          svgRef.current?.setPointerCapture(drag.pointerId);
        } catch {
          // Ignore
        }
      }
      if (drag.moved) {
        const nx = snapToGrid(world.x - drag.offsetX);
        const ny = snapToGrid(world.y - drag.offsetY);
        onMoveComp(drag.compId, nx, ny);
      }
    } else if (drag.kind === "wire-move") {
      if (!drag.moved && Math.hypot(world.x - drag.startWorldX, world.y - drag.startWorldY) > 4) {
        drag.moved = true;
        onMoveWireStart();
        try {
          svgRef.current?.setPointerCapture(drag.pointerId);
        } catch {
          // Ignore
        }
      }
      if (drag.moved) {
        const nextBendX = snapToGrid(drag.startBendX + (world.x - drag.startWorldX));
        const nextBendY = snapToGrid(drag.startBendY + (world.y - drag.startWorldY));
        onMoveWire(drag.wireId, nextBendX, nextBendY);
      }
    } else if (drag.kind === "marquee") {
      const x1 = Math.min(drag.startWorldX, world.x);
      const y1 = Math.min(drag.startWorldY, world.y);
      const x2 = Math.max(drag.startWorldX, world.x);
      const y2 = Math.max(drag.startWorldY, world.y);
      setMarqueeBox({ x1, y1, x2, y2 });

      const compSet = new Set<string>(drag.baseCompIds);
      for (const comp of components) {
        const def = COMPONENT_DEFS[comp.type];
        const isVert = comp.rotation === 90 || comp.rotation === 270;
        const hw = (isVert ? def.height : def.width) / 2;
        const hh = (isVert ? def.width : def.height) / 2;
        if (comp.x + hw >= x1 && comp.x - hw <= x2 && comp.y + hh >= y1 && comp.y - hh <= y2) {
          compSet.add(comp.id);
        }
      }

      const wireSet = new Set<string>(drag.baseWireIds);
      for (const item of wirePolylines) {
        const { wire, pts } = item;
        if (compSet.has(wire.from.componentId) && compSet.has(wire.to.componentId)) {
          wireSet.add(wire.id);
          continue;
        }
        for (let i = 0; i + 1 < pts.length; i++) {
          const a = pts[i]!;
          const b = pts[i + 1]!;
          const segMinX = Math.min(a.x, b.x);
          const segMaxX = Math.max(a.x, b.x);
          const segMinY = Math.min(a.y, b.y);
          const segMaxY = Math.max(a.y, b.y);
          if (segMaxX >= x1 && segMinX <= x2 && segMaxY >= y1 && segMinY <= y2) {
            wireSet.add(wire.id);
            break;
          }
        }
      }

      onSelectComps([...compSet]);
      onSelectWires([...wireSet]);
    } else if (drag.kind === "pan") {
      const dist = Math.hypot(e.clientX - drag.startClientX, e.clientY - drag.startClientY);
      if (dist > 6) {
        lastEmptyDownRef.current = null;
      }
      const dx = (e.clientX - drag.startClientX) / zoom;
      const dy = (e.clientY - drag.startClientY) / zoom;
      onPanChange({
        x: drag.startPanX - dx,
        y: drag.startPanY - dy,
      });
    }
  };

  const handlePointerUpCanvas = (e: React.PointerEvent<SVGSVGElement>) => {
    activePointersRef.current.delete(e.pointerId);
    const drag = dragStateRef.current;
    if (drag?.kind === "pinch") {
      if (activePointersRef.current.size < 2) {
        dragStateRef.current = null;
      }
      return;
    }
    if (drag?.kind === "marquee") {
      setMarqueeBox(null);
    } else if (drag?.kind === "comp") {
      if (drag.moved) {
        onMoveEnd(true);
      } else {
        const isSwitchToggleHit = Boolean((e.target as Element | null)?.closest?.(".cs-switch-hit"));
        if (!isSwitchToggleHit && !drag.shiftKey && drag.wasAlreadySelected && selectedCompIds.length > 1) {
          onSelectComps([drag.compId]);
          onSelectWires([]);
        }
        // Popups and details are restricted strictly to double-click
      }
    } else if (drag?.kind === "wire-move") {
      onMoveWireEnd(drag.moved);
    } else if (drag?.kind === "wire-drag" && wireStart) {
      const world = clientToWorld(e.clientX, e.clientY);
      const dist = Math.hypot(world.x - drag.startX, world.y - drag.startY);
      if (dist > 14) {
        if (hoveredPin) {
          if (
            wireStart.kind !== "pin" ||
            wireStart.pin.componentId !== hoveredPin.componentId ||
            wireStart.pin.pinId !== hoveredPin.pinId
          ) {
            onConnectWireTarget(wireStart, { kind: "pin", pin: hoveredPin });
            setWireStart(null);
          }
        } else {
          const tap = findNearestWireTap(world.x, world.y);
          if (tap) {
            onConnectWireTarget(wireStart, { kind: "wire", wireId: tap.wireId, x: tap.x, y: tap.y });
            setWireStart(null);
            setHoveredWireTap(null);
          }
        }
      }
    }
    dragStateRef.current = null;
  };

  const handleDragOver = (e: React.DragEvent<SVGSVGElement>) => {
    if (e.dataTransfer.types.includes("application/x-openee-component")) {
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
      const world = clientToWorld(e.clientX, e.clientY);
      setCursorWorld({ x: snapToGrid(world.x), y: snapToGrid(world.y) });
    }
  };

  const handleDrop = (e: React.DragEvent<SVGSVGElement>) => {
    const raw = e.dataTransfer.getData("application/x-openee-component") as ComponentType;
    if (!raw || !COMPONENT_DEFS[raw]) return;
    e.preventDefault();
    const world = clientToWorld(e.clientX, e.clientY);
    onDropPlace(raw, snapToGrid(world.x), snapToGrid(world.y));
  };

  const handlePinPointerDown = (e: React.PointerEvent<SVGCircleElement>, pin: PinWorldPos) => {
    if (e.button === 2) return;
    e.stopPropagation();
    setContextMenu(null);
    if (placingType) {
      onCancelPlace();
      return;
    }

    const target: WireTarget = { kind: "pin", pin };
    if (!wireStart) {
      setWireStart(target);
      dragStateRef.current = { kind: "wire-drag", startX: pin.x, startY: pin.y };
      return;
    }

    if (
      wireStart.kind === "pin" &&
      wireStart.pin.componentId === pin.componentId &&
      wireStart.pin.pinId === pin.pinId
    ) {
      setWireStart(null);
      dragStateRef.current = null;
      return;
    }

    onConnectWireTarget(wireStart, target);
    setWireStart(null);
    dragStateRef.current = null;
  };

  const handleCompPointerDown = (e: React.PointerEvent<SVGGElement>, comp: CircuitComponent) => {
    activePointersRef.current.set(e.pointerId, { clientX: e.clientX, clientY: e.clientY });
    if (beginPinchIfTwoPointers()) {
      e.stopPropagation();
      return;
    }
    if (e.button === 2) return;
    e.stopPropagation();
    setContextMenu(null);
    if (placingType) {
      const world = clientToWorld(e.clientX, e.clientY);
      onDropPlace(placingType, snapToGrid(world.x), snapToGrid(world.y));
      return;
    }
    if (wireStart) return;

    const wasAlreadySelected = selectedCompIds.includes(comp.id);
    if (e.shiftKey) {
      const nextIds = wasAlreadySelected
        ? selectedCompIds.filter(id => id !== comp.id)
        : [...selectedCompIds, comp.id];
      onSelectComps(nextIds);
      if (wasAlreadySelected) return;
    } else if (!wasAlreadySelected) {
      onSelectComps([comp.id]);
      onSelectWires([]);
    }

    const world = clientToWorld(e.clientX, e.clientY);
    dragStateRef.current = {
      kind: "comp",
      compId: comp.id,
      offsetX: world.x - comp.x,
      offsetY: world.y - comp.y,
      startX: world.x,
      startY: world.y,
      pointerId: e.pointerId,
      moved: false,
      wasAlreadySelected,
      shiftKey: e.shiftKey,
    };
  };

  const hoveredPinVoltage = useMemo(() => {
    if (!hoveredPin || !snapshot) return null;
    const key = `${hoveredPin.componentId}:${hoveredPin.pinId}`;
    const net = snapshot.pinNetMap[key];
    if (!net) return null;
    const v = snapshot.nodeVoltages[net];
    if (v === undefined || !Number.isFinite(v)) return null;
    return { net, voltage: v, pin: hoveredPin };
  }, [hoveredPin, snapshot]);

  const viewWidth = 1040 / zoom;
  const viewHeight = 620 / zoom;

  const anchorPos = useMemo((): PopupAnchorPos | null => {
    if (!anchorCompId) return null;
    const comp = components.find(c => c.id === anchorCompId);
    if (!comp) return null;

    const scale = Math.max(svgSize.w / viewWidth, svgSize.h / viewHeight);
    const offsetX = (svgSize.w - viewWidth * scale) / 2;
    const offsetY = (svgSize.h - viewHeight * scale) / 2;
    const px = offsetX + (comp.x - pan.x) * scale;
    const py = offsetY + (comp.y - pan.y) * scale;

    const popW = Math.min(306, Math.max(220, svgSize.w - 20));
    const popH = 300;
    const padX = 48;

    let left = px + padX;
    if (left + popW > svgSize.w - 10) {
      left = px - padX - popW;
    }
    left = Math.max(10, Math.min(svgSize.w - popW - 10, left));
    const top = Math.max(10, Math.min(Math.max(10, svgSize.h - popH - 12), py - 44));

    return {
      left: Math.round(left),
      top: Math.round(top),
      wrapWidth: svgSize.w,
      wrapHeight: svgSize.h,
    };
  }, [anchorCompId, components, pan.x, pan.y, viewWidth, viewHeight, svgSize.w, svgSize.h]);

  const previewEnd = hoveredPin
    ? { x: hoveredPin.x, y: hoveredPin.y }
    : hoveredWireTap
      ? { x: hoveredWireTap.x, y: hoveredWireTap.y }
      : cursorWorld;

  const contextComp =
    contextMenu?.kind === "comp"
      ? components.find(c => c.id === contextMenu.compId) ?? null
      : null;

  return (
    <div ref={wrapRef} className="cs-canvas-wrap">
      <svg
        ref={svgRef}
        className={`cs-canvas ${placingType ? "is-placing" : ""} ${wireStart ? "is-wiring" : ""} ${boxSelectMode ? "is-box-select" : ""}`}
        viewBox={`${pan.x} ${pan.y} ${viewWidth} ${viewHeight}`}
        preserveAspectRatio="xMidYMid slice"
        role="application"
        aria-label="Interactive circuit schematic canvas"
        onPointerDown={handlePointerDownCanvas}
        onPointerMove={handlePointerMoveCanvas}
        onPointerUp={handlePointerUpCanvas}
        onPointerCancel={e => {
          activePointersRef.current.delete(e.pointerId);
          setMarqueeBox(null);
          dragStateRef.current = null;
        }}
        onPointerLeave={() => {
          setCursorWorld(null);
          setHoveredPin(null);
          setHoveredWireTap(null);
          if (dragStateRef.current?.kind !== "marquee") {
            dragStateRef.current = null;
          }
        }}
        onContextMenu={e => e.preventDefault()}
        onDragOver={handleDragOver}
        onDrop={handleDrop}
      >
        <defs>
          <pattern
            id="cs-grid-dots"
            x={-2}
            y={-2}
            width={GRID_SIZE}
            height={GRID_SIZE}
            patternUnits="userSpaceOnUse"
          >
            <circle cx={2} cy={2} r={1.35} className="cs-grid-dot" />
          </pattern>
        </defs>

        <rect
          x={pan.x - 500}
          y={pan.y - 500}
          width={viewWidth + 1000}
          height={viewHeight + 1000}
          fill="url(#cs-grid-dots)"
        />

        {/* Wires layer */}
        <g className="cs-wires-layer">
          {wirePolylines.map(({ wire: w, pts, p1, p2 }) => {
            const path = pointsToPath(pts);
            const isSelected = selectedWireIds.includes(w.id);
            const fromCurrent = Math.abs(snapshot?.componentCurrents[w.from.componentId] ?? 0);
            const toCurrent = Math.abs(snapshot?.componentCurrents[w.to.componentId] ?? 0);
            const isEnergized = Math.max(fromCurrent, toCurrent) > 1e-5;

            return (
              <g
                key={w.id}
                className={`cs-wire-group ${isSelected ? "selected" : ""} ${isEnergized ? "energized" : ""}`}
                onPointerDown={e => {
                  if (e.button === 2 || placingType) return;
                  if (wireStart) return; // let canvas complete pin -> wire connection if routing a wire
                  e.stopPropagation();
                  setContextMenu(null);
                  onSelectComps([]);
                  onSelectWires([w.id]);
                  const world = clientToWorld(e.clientX, e.clientY);
                  dragStateRef.current = {
                    kind: "wire-move",
                    wireId: w.id,
                    startWorldX: world.x,
                    startWorldY: world.y,
                    startBendX: w.bendOffset ?? 0,
                    startBendY: w.bendY ?? 0,
                    pointerId: e.pointerId,
                    moved: false,
                  };
                }}
                onDoubleClick={e => {
                  e.preventDefault();
                  e.stopPropagation();
                  setContextMenu(null);
                  const world = clientToWorld(e.clientX, e.clientY);
                  const tap = findNearestWireTap(world.x, world.y);
                  onTapWire(w.id, tap ? tap.x : snapToGrid(world.x), tap ? tap.y : snapToGrid(world.y));
                }}
                onContextMenu={e => {
                  e.preventDefault();
                  e.stopPropagation();
                  onSelectComps([]);
                  onSelectWires([w.id]);
                  const world = clientToWorld(e.clientX, e.clientY);
                  openContextAt(e.clientX, e.clientY, {
                    kind: "wire",
                    wireId: w.id,
                    tapX: snapToGrid(world.x),
                    tapY: snapToGrid(world.y),
                    x: 0,
                    y: 0,
                  });
                }}
              >
                <path d={path} className="cs-wire-hit" />
                {isSelected && <path d={path} className="cs-wire-halo" />}
                <path d={path} className="cs-wire-line" />
                {isEnergized && <path d={path} className="cs-wire-flow" />}
                <circle cx={p1.x} cy={p1.y} r={2.8} className="cs-wire-junction" />
                <circle cx={p2.x} cy={p2.y} r={2.8} className="cs-wire-junction" />
              </g>
            );
          })}
        </g>

        {/* Wire-to-wire tap indicator shown only while routing a new wire */}
        {wireStart && hoveredWireTap && !placingType && (
          <g transform={`translate(${hoveredWireTap.x}, ${hoveredWireTap.y})`} pointerEvents="none">
            <circle r={7} className="cs-wire-tap-ring" />
            <circle r={3.5} className="cs-pin-dot start" />
          </g>
        )}

        {/* Live wiring preview */}
        {wireStart && previewEnd && (
          <path
            d={pointsToPath(
              getWirePoints(
                getWireTargetPos(wireStart).x,
                getWireTargetPos(wireStart).y,
                previewEnd.x,
                previewEnd.y,
              ),
            )}
            className="cs-wire-preview"
          />
        )}

        {/* Components layer */}
        <g className="cs-comps-layer">
          {components.map(comp => {
            const def = COMPONENT_DEFS[comp.type];
            const isSelected = selectedCompIds.includes(comp.id);
            const pins = getComponentPinsWorld(comp);
            const summary = formatCompSummary(comp, snapshot);
            const ledGlow = snapshot?.ledBrightness[comp.id] ?? 0;
            const isVertical = comp.rotation === 90 || comp.rotation === 270;
            const labelOffsetY = comp.type === "junction" ? -12 : isVertical ? -36 : -(def.height / 2 + 8);
            const valueOffsetY = isVertical ? 46 : def.height / 2 + 14;
            const isMeter =
              comp.type === "voltmeter" ||
              comp.type === "ammeter" ||
              comp.type === "wattmeter" ||
              comp.type === "freq_meter";
            const simState = {
              relayEnergized: comp.type === "relay" ? Boolean(snapshot?.relayStates[comp.id]) : undefined,
              fuseBlown:
                comp.type === "fuse"
                  ? Boolean(snapshot?.blownFuses[comp.id] || comp.params.fuseBlown)
                  : undefined,
              radiating:
                comp.type === "antenna" || comp.type === "speaker"
                  ? Math.abs(snapshot?.componentCurrents[comp.id] ?? 0) > 1e-4
                  : undefined,
              micActive:
                comp.type === "mic"
                  ? Math.abs(snapshot?.componentCurrents[comp.id] ?? 0) > 1e-5
                  : undefined,
            };

            return (
              <g
                key={comp.id}
                transform={`translate(${comp.x}, ${comp.y})`}
                className={`cs-comp ${isSelected ? "selected" : ""}`}
                onPointerDown={e => handleCompPointerDown(e, comp)}
                onContextMenu={e => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (!selectedCompIds.includes(comp.id)) {
                    onSelectComps([comp.id]);
                    onSelectWires([]);
                  }
                  openContextAt(e.clientX, e.clientY, {
                    kind: "comp",
                    compId: comp.id,
                    x: 0,
                    y: 0,
                  });
                }}
                onDoubleClick={e => {
                  e.stopPropagation();
                  setContextMenu(null);
                  if (comp.type === "oscilloscope") {
                    onTouchOscilloscope(comp.id);
                  } else if (comp.type !== "junction" && comp.type !== "ground") {
                    onOpenEditModal(comp.id);
                  }
                }}
              >
                <rect
                  x={-(isVertical ? def.height : def.width) / 2 - 4}
                  y={-(isVertical ? def.width : def.height) / 2 - 4}
                  width={(isVertical ? def.height : def.width) + 8}
                  height={(isVertical ? def.width : def.height) + 8}
                  rx={6}
                  className={isSelected ? "cs-comp-box selected" : "cs-comp-box"}
                />

                <g transform={`rotate(${comp.rotation})`}>
                  {comp.type === "switch" || comp.type === "spdt_switch" || comp.type === "push_button" ? (
                    <SchematicSymbol
                      type={comp.type}
                      params={comp.params}
                      ledGlow={ledGlow}
                      simState={simState}
                      interactive={!placingType && !wireStart}
                      onToggleSwitch={() => onToggleSwitch(comp.id)}
                    />
                  ) : (
                    <SchematicSymbol
                      type={comp.type}
                      params={comp.params}
                      ledGlow={ledGlow}
                      simState={simState}
                    />
                  )}

                  {comp.type !== "junction" && (
                    <text x={0} y={labelOffsetY} textAnchor="middle" className="cs-comp-label">
                      {comp.params.label ?? def.prefix}
                      {comp.params.modelMode === "realistic" ? " · R" : ""}
                    </text>
                  )}
                  {summary && (
                    <text
                      x={0}
                      y={valueOffsetY}
                      textAnchor="middle"
                      className={isMeter ? "cs-comp-value cs-comp-meter-readout" : "cs-comp-value"}
                    >
                      {summary}
                    </text>
                  )}
                </g>

                {pins.map(pin => {
                  const lx = pin.x - comp.x;
                  const ly = pin.y - comp.y;
                  const isStart =
                    wireStart?.kind === "pin" &&
                    wireStart.pin.componentId === pin.componentId &&
                    wireStart.pin.pinId === pin.pinId;
                  const isHovered =
                    hoveredPin?.componentId === pin.componentId && hoveredPin?.pinId === pin.pinId;
                  return (
                    <g key={pin.pinId}>
                      <circle
                        cx={lx}
                        cy={ly}
                        r={10}
                        fill="transparent"
                        className="cs-pin-hit"
                        onPointerDown={e => handlePinPointerDown(e, pin)}
                        onPointerEnter={() => setHoveredPin(pin)}
                        onPointerLeave={() =>
                          setHoveredPin(prev =>
                            prev?.componentId === pin.componentId && prev?.pinId === pin.pinId ? null : prev,
                          )
                        }
                      />
                      <circle
                        cx={lx}
                        cy={ly}
                        r={comp.type === "junction" ? 4.5 : isStart || isHovered ? 5 : 3.2}
                        className={`cs-pin-dot ${isStart ? "start" : ""} ${isHovered ? "hovered" : ""}`}
                        pointerEvents="none"
                      />
                    </g>
                  );
                })}
              </g>
            );
          })}
        </g>

        {/* Ghost placement preview */}
        {placingType && cursorWorld && (
          <g transform={`translate(${cursorWorld.x}, ${cursorWorld.y})`} className="cs-ghost" pointerEvents="none">
            <SchematicSymbol type={placingType} params={COMPONENT_DEFS[placingType].defaultParams} />
          </g>
        )}

        {/* Marquee / cursor drag selection rectangle */}
        {marqueeBox && (
          <rect
            x={marqueeBox.x1}
            y={marqueeBox.y1}
            width={Math.max(1, marqueeBox.x2 - marqueeBox.x1)}
            height={Math.max(1, marqueeBox.y2 - marqueeBox.y1)}
            className="cs-marquee-rect"
            pointerEvents="none"
          />
        )}
      </svg>

      {renderAnchoredPopup ? renderAnchoredPopup(anchorPos) : null}
      {children}

      {/* Right-Click Contextual Popup Menu Inside App */}
      {contextMenu && (
        <div
          className="cs-context-menu"
          style={{ left: `${contextMenu.x}px`, top: `${contextMenu.y}px` }}
          role="menu"
          aria-label="Schematic context actions"
          onClick={e => e.stopPropagation()}
        >
          {contextMenu.kind === "comp" && contextComp && (
            <>
              <div className="cs-context-title">
                {contextComp.params.label ?? COMPONENT_DEFS[contextComp.type].prefix} ·{" "}
                {COMPONENT_DEFS[contextComp.type].shortName}
              </div>
              <button
                type="button"
                role="menuitem"
                className="cs-context-item"
                onClick={() => {
                  onOpenDetailsWindow(contextComp.id);
                  setContextMenu(null);
                }}
              >
                Inherent Details
              </button>
              {contextComp.type !== "ground" && contextComp.type !== "junction" && (
                <button
                  type="button"
                  role="menuitem"
                  className="cs-context-item"
                  onClick={() => {
                    if (contextComp.type === "oscilloscope") {
                      onTouchOscilloscope(contextComp.id);
                    } else {
                      onOpenEditModal(contextComp.id);
                    }
                    setContextMenu(null);
                  }}
                >
                  {contextComp.type === "oscilloscope" ? "Open OSC Visual" : "Edit Parameters…"}
                </button>
              )}
              {(contextComp.type === "switch" ||
                contextComp.type === "spdt_switch" ||
                contextComp.type === "push_button") && (
                <button
                  type="button"
                  role="menuitem"
                  className="cs-context-item"
                  onClick={() => {
                    onToggleSwitch(contextComp.id);
                    setContextMenu(null);
                  }}
                >
                  {contextComp.type === "push_button" ? "Toggle Button" : "Toggle Switch"}
                </button>
              )}
              <button
                type="button"
                role="menuitem"
                className="cs-context-item"
                onClick={() => {
                  onRotateComp(contextComp.id);
                  setContextMenu(null);
                }}
              >
                Rotate 90° (R)
              </button>
              <button
                type="button"
                role="menuitem"
                className="cs-context-item"
                onClick={() => {
                  onDuplicateComp(contextComp.id);
                  setContextMenu(null);
                }}
              >
                Duplicate
              </button>
              <button
                type="button"
                role="menuitem"
                className="cs-context-item danger"
                onClick={() => {
                  onDeleteComp(contextComp.id);
                  setContextMenu(null);
                }}
              >
                Delete Component
              </button>
            </>
          )}
          {contextMenu.kind === "wire" && (
            <>
              <div className="cs-context-title">Wire</div>
              <button
                type="button"
                role="menuitem"
                className="cs-context-item"
                onClick={() => {
                  onTapWire(contextMenu.wireId, contextMenu.tapX, contextMenu.tapY);
                  setContextMenu(null);
                }}
              >
                Insert Junction Tap
              </button>
              <button
                type="button"
                role="menuitem"
                className="cs-context-item danger"
                onClick={() => {
                  onDeleteWire(contextMenu.wireId);
                  setContextMenu(null);
                }}
              >
                Delete Wire
              </button>
            </>
          )}
        </div>
      )}

      {/* Contextual Canvas HUD (only shown while placing, wiring, box selecting, multi-selecting, or hovering a pin) */}
      {(placingType || wireStart || hoveredPinVoltage || boxSelectMode || selectedCompIds.length > 1) && (
        <div className="cs-canvas-hud" aria-live="polite">
          {placingType ? (
            <span>
              Place <strong>{COMPONENT_DEFS[placingType].shortName}</strong> · Esc
            </span>
          ) : wireStart ? (
            <span>Wiring · click/drop pin or wire · Esc</span>
          ) : hoveredPinVoltage ? (
            <span>
              {hoveredPinVoltage.pin.label} ({hoveredPinVoltage.net === "0" ? "GND" : hoveredPinVoltage.net}):{" "}
              <strong>{hoveredPinVoltage.voltage.toFixed(3)} V</strong>
            </span>
          ) : selectedCompIds.length > 1 ? (
            <span>
              <strong>{selectedCompIds.length} elements</strong> selected · drag any selected element to move group
            </span>
          ) : boxSelectMode ? (
            <span>Box Select active · drag cursor to select elements · Esc</span>
          ) : null}
        </div>
      )}
    </div>
  );
}
