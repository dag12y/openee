import type { ResultType } from "eecircuit-engine";
import { COMPONENT_DEFS } from "./catalog";
import type {
  AcBodePoint,
  AmmeterReading,
  CircuitComponent,
  CircuitWire,
  FftBinPoint,
  FreqMeterReading,
  HarmonicEntry,
  MultimeterReading,
  ScopeSample,
  SolverSnapshot,
  SpectralAnalysisResult,
  TopologyDiagnostic,
  WattmeterReading,
} from "./types";

export interface CompiledNetlist {
  netlist: string;
  pinNetMap: Record<string, string>;
  hasGround: boolean;
  canSimulate: boolean;
  isAc: boolean;
  minAcFreq: number;
  maxAcFreq: number;
  tStep: number;
  tStop: number;
  diagnostics: TopologyDiagnostic[];
  netCount: number;
  compMap: Map<string, string>; // component.id -> safe index suffix e.g. "0"
  pinWireCounts: Record<string, number>;
  oscilloscope?: {
    id: string;
    ch1Net: string | null;
    ch2Net: string | null;
    gndNet: string;
  } | undefined;
}

export interface SolvedSimulationData {
  compiled: CompiledNetlist;
  times: number[];
  netVoltages: Record<string, number[]>;
  branchCurrents: Record<string, number[]>;
  ngspiceErrors: string[];
  singular: boolean;
}

function pinKey(componentId: string, pinId: string): string {
  return `${componentId}:${pinId}`;
}

function spiceV(net: string): string {
  return net === "0" ? "0" : `v(${net})`;
}

export function compileCircuitToSpice(
  components: readonly CircuitComponent[],
  wires: readonly CircuitWire[],
): CompiledNetlist {
  const diagnostics: TopologyDiagnostic[] = [];
  const parent = new Map<string, string>();
  const pinWireCounts: Record<string, number> = {};

  for (const c of components) {
    const def = COMPONENT_DEFS[c.type];
    for (const p of def.pins) {
      const k = pinKey(c.id, p.id);
      parent.set(k, k);
      pinWireCounts[k] = 0;
    }
  }

  const find = (x: string): string => {
    let cur = x;
    while (parent.get(cur) !== cur) {
      const next = parent.get(cur);
      if (!next) break;
      cur = next;
    }
    let walk = x;
    while (walk !== cur) {
      const next = parent.get(walk)!;
      parent.set(walk, cur);
      walk = next;
    }
    return cur;
  };

  const union = (a: string, b: string) => {
    if (!parent.has(a) || !parent.has(b)) return;
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(rb, ra);
  };

  for (const w of wires) {
    const ka = pinKey(w.from.componentId, w.from.pinId);
    const kb = pinKey(w.to.componentId, w.to.pinId);
    if (parent.has(ka) && parent.has(kb)) {
      union(ka, kb);
      pinWireCounts[ka] = (pinWireCounts[ka] ?? 0) + 1;
      pinWireCounts[kb] = (pinWireCounts[kb] ?? 0) + 1;
    }
  }

  const groundRoots = new Set<string>();
  for (const c of components) {
    if (c.type === "ground") {
      const k = pinKey(c.id, "gnd");
      if ((pinWireCounts[k] ?? 0) > 0) {
        groundRoots.add(find(k));
      }
    }
  }

  const rootToNet = new Map<string, string>();
  let netSeq = 1;
  const pinNetMap: Record<string, string> = {};

  for (const c of components) {
    const def = COMPONENT_DEFS[c.type];
    for (const p of def.pins) {
      const k = pinKey(c.id, p.id);
      const r = find(k);
      let net = rootToNet.get(r);
      if (!net) {
        net = groundRoots.has(r) ? "0" : `n${netSeq++}`;
        rootToNet.set(r, net);
      }
      pinNetMap[k] = net;
    }
  }

  const hasGround = groundRoots.size > 0;
  const nonGroundComps = components.filter(c => c.type !== "ground" && c.type !== "junction");

  if (nonGroundComps.length === 0) {
    diagnostics.push({
      severity: "info",
      code: "circuit.empty",
      message: "Place components from the palette and wire them together to simulate.",
    });
    return {
      netlist: "",
      pinNetMap,
      hasGround,
      canSimulate: false,
      isAc: false,
      minAcFreq: 60,
      maxAcFreq: 60,
      tStep: 0.0002,
      tStop: 0.04,
      diagnostics,
      netCount: 0,
      compMap: new Map(),
      pinWireCounts,
    };
  }

  if (!hasGround) {
    diagnostics.push({
      severity: "error",
      code: "circuit.no-ground",
      message: "No Ground (0 V) reference connected. Place a Ground symbol and wire it to a reference node.",
    });
    return {
      netlist: "",
      pinNetMap,
      hasGround: false,
      canSimulate: false,
      isAc: false,
      minAcFreq: 60,
      maxAcFreq: 60,
      tStep: 0.0002,
      tStop: 0.04,
      diagnostics,
      netCount: rootToNet.size,
      compMap: new Map(),
      pinWireCounts,
    };
  }

  // Build DC-conducting galvanic connectivity graph (exclude AC-coupled capacitors, crystals, varactors)
  const netAdj = new Map<string, Set<string>>();
  const addEdge = (a: string, b: string) => {
    if (!netAdj.has(a)) netAdj.set(a, new Set());
    if (!netAdj.has(b)) netAdj.set(b, new Set());
    netAdj.get(a)!.add(b);
    netAdj.get(b)!.add(a);
  };

  for (const c of components) {
    const def = COMPONENT_DEFS[c.type];
    const nets = def.pins.map(p => pinNetMap[pinKey(c.id, p.id)]!);
    if (c.type === "capacitor" || c.type === "crystal") {
      // Capacitors & crystals block DC unless finite leakage is modeled; treat as open at DC
      if (c.type === "capacitor" && (c.params.modelMode ?? "ideal") === "realistic" && (c.params.leakageR ?? 1e12) < 1e10) {
        addEdge(nets[0]!, nets[1]!);
      }
      continue;
    }
    if (c.type === "transformer") {
      addEdge(nets[0]!, nets[1]!);
      addEdge(nets[2]!, nets[3]!);
    } else if (c.type === "ct_transformer") {
      addEdge(nets[0]!, nets[1]!);
      addEdge(nets[2]!, nets[3]!);
      addEdge(nets[3]!, nets[4]!);
    } else if (c.type === "coax_line") {
      addEdge(nets[0]!, nets[2]!);
      addEdge(nets[1]!, nets[3]!);
    } else if (c.type === "relay") {
      addEdge(nets[0]!, nets[1]!);
      addEdge(nets[3]!, nets[2]!);
      addEdge(nets[3]!, nets[4]!);
    } else if (c.type === "rf_mixer") {
      addEdge(nets[0]!, "0");
      addEdge(nets[1]!, "0");
      addEdge(nets[2]!, "0");
    } else if (c.type === "antenna") {
      addEdge(nets[0]!, nets[1]!);
    } else if (
      c.type === "opamp" ||
      c.type === "comparator" ||
      c.type === "logic_gate" ||
      c.type === "d_flipflop"
    ) {
      for (const net of nets) addEdge(net, "0");
    } else if (c.type === "digital_mod" || c.type === "vco") {
      for (const net of nets) addEdge(net, "0");
    } else {
      for (let i = 1; i < nets.length; i++) {
        addEdge(nets[0]!, nets[i]!);
      }
    }
  }

  const groundedNets = new Set<string>(["0"]);
  const queue = ["0"];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    const neighbors = netAdj.get(cur);
    if (!neighbors) continue;
    for (const nxt of neighbors) {
      if (!groundedNets.has(nxt)) {
        groundedNets.add(nxt);
        queue.push(nxt);
      }
    }
  }

  // Check open/unwired active pins
  const floatingNets = new Set<string>();
  for (const c of components) {
    if (
      c.type === "ground" ||
      c.type === "junction" ||
      c.type === "voltmeter" ||
      c.type === "freq_meter" ||
      c.type === "oscilloscope"
    ) {
      continue;
    }
    const def = COMPONENT_DEFS[c.type];
    const label = c.params.label || c.type;
    for (const p of def.pins) {
      if (c.type === "logic_gate" && (c.params.gateType ?? "xor") === "not" && p.id === "b") {
        continue;
      }
      if (c.type === "d_flipflop" && p.id === "qn" && (pinWireCounts[pinKey(c.id, "q")] ?? 0) > 0) {
        continue;
      }
      const k = pinKey(c.id, p.id);
      if ((pinWireCounts[k] ?? 0) === 0) {
        diagnostics.push({
          severity: "warning",
          code: "circuit.open-pin",
          message: `Open terminal on ${label}:${p.label} — connect a wire to complete the path.`,
        });
        floatingNets.add(pinNetMap[k]!);
      }
    }
  }

  // Pre-solve check for zero-impedance KVL loops (shorted voltage sources / parallel ideal sources)
  const zParent = new Map<string, string>();
  const zFind = (x: string): string => {
    if (!zParent.has(x)) zParent.set(x, x);
    let cur = x;
    while (zParent.get(cur) !== cur) cur = zParent.get(cur)!;
    let walk = x;
    while (walk !== cur) {
      const nxt = zParent.get(walk)!;
      zParent.set(walk, cur);
      walk = nxt;
    }
    return cur;
  };
  let hasVSourceLoop = false;
  for (const c of components) {
    let na: string | undefined;
    let nb: string | undefined;
    if (
      (c.type === "dc_source" ||
        c.type === "ac_source" ||
        c.type === "pulse_source" ||
        c.type === "mod_source" ||
        c.type === "bit_source" ||
        c.type === "mic" ||
        c.type === "noise_source") &&
      (c.params.sourceImpedance ?? 0) <= 1e-6
    ) {
      na = pinNetMap[pinKey(c.id, "pos")];
      nb = pinNetMap[pinKey(c.id, "neg")];
    } else if (c.type === "ammeter") {
      if ((pinWireCounts[pinKey(c.id, "in")] ?? 0) > 0 && (pinWireCounts[pinKey(c.id, "out")] ?? 0) > 0) {
        na = pinNetMap[pinKey(c.id, "in")];
        nb = pinNetMap[pinKey(c.id, "out")];
      }
    } else if (c.type === "wattmeter") {
      if ((pinWireCounts[pinKey(c.id, "i_in")] ?? 0) > 0 && (pinWireCounts[pinKey(c.id, "i_out")] ?? 0) > 0) {
        na = pinNetMap[pinKey(c.id, "i_in")];
        nb = pinNetMap[pinKey(c.id, "i_out")];
      }
    }
    if (na && nb) {
      const ra = zFind(na);
      const rb = zFind(nb);
      if (ra === rb) {
        hasVSourceLoop = true;
        diagnostics.push({
          severity: "error",
          code: "circuit.vsource-loop",
          message: `Zero-impedance KVL loop on ${c.params.label || c.type} — add series resistance or remove parallel ideal source.`,
        });
      } else {
        zParent.set(rb, ra);
      }
    }
  }

  if (hasVSourceLoop) {
    return {
      netlist: "",
      pinNetMap,
      hasGround: true,
      canSimulate: false,
      isAc: false,
      minAcFreq: 60,
      maxAcFreq: 60,
      tStep: 0.0002,
      tStop: 0.04,
      diagnostics,
      netCount: rootToNet.size,
      compMap: new Map(),
      pinWireCounts,
    };
  }

  // Build SPICE netlist lines with strict trapezoidal & convergence controls
  const lines: string[] = [
    "OpenEE Lab Circuit Sandbox",
    ".options METHOD=TRAP RELTOL=5e-4 VNTOL=1e-6 ABSTOL=1e-11 TRTOL=1.0 GMIN=1e-12 ITL4=80",
    ".model D_LED_RED D(IS=1e-18 N=2.0 RS=2.0)",
    ".model D_LED_AMBER D(IS=8e-19 N=2.05 RS=2.0)",
    ".model D_LED_GREEN D(IS=2e-19 N=2.2 RS=2.2)",
    ".model D_LED_BLUE D(IS=1e-22 N=2.8 RS=2.5)",
    ".model D_LED_WHITE D(IS=1e-22 N=2.8 RS=2.5)",
    ".model D_LED_IDEAL D(IS=1e-10 N=1.0 RS=0.01)",
  ];

  const compMap = new Map<string, string>();
  const txAntennas: Array<{ sId: string; radNode: string; gndNet: string; freq: number }> = [];
  for (let i = 0; i < components.length; i++) {
    const c = components[i]!;
    const sId = String(i);
    compMap.set(c.id, sId);
    if (c.type === "antenna" && (c.params.antennaRole ?? "tx") === "tx") {
      txAntennas.push({
        sId,
        radNode: `n_arad_${sId}`,
        gndNet: pinNetMap[pinKey(c.id, "gnd")]!,
        freq: Math.max(100, c.params.frequency ?? 15000),
      });
    }
  }

  let hasAc = false;
  let hasNoise = false;
  let maxNoiseBw = 20000;
  let minAcFreq = Infinity;
  let maxAcFreq = 0;
  const bleedAdded = new Set<string>();
  let oscEntry: CompiledNetlist["oscilloscope"] | undefined;

  const ensureBleed = (net: string, reason?: string) => {
    if (net === "0" || bleedAdded.has(net)) return;
    bleedAdded.add(net);
    lines.push(`R_bleed_${bleedAdded.size} ${net} 0 1e9`);
    if (reason) {
      diagnostics.push({
        severity: "info",
        code: "circuit.isolated-ref",
        message: reason,
      });
    }
  };

  for (const c of components) {
    const sId = compMap.get(c.id)!;
    const label = c.params.label || c.type;
    const isRealistic = (c.params.modelMode ?? "ideal") === "realistic";

    switch (c.type) {
      case "ground":
      case "junction":
        break;

      case "dc_source": {
        const nPos = pinNetMap[pinKey(c.id, "pos")]!;
        const nNeg = pinNetMap[pinKey(c.id, "neg")]!;
        const v = Number.isFinite(c.params.voltage) ? c.params.voltage! : 9;
        const rs = Math.max(0, Number.isFinite(c.params.sourceImpedance) ? c.params.sourceImpedance! : 0);
        if (rs > 1e-6) {
          const nInt = `n_vs_${sId}`;
          lines.push(`V_${sId} ${nInt} ${nNeg} DC ${v}`);
          lines.push(`R_vs_${sId} ${nInt} ${nPos} ${rs}`);
        } else {
          lines.push(`V_${sId} ${nPos} ${nNeg} DC ${v}`);
        }
        break;
      }

      case "ac_source": {
        const nPos = pinNetMap[pinKey(c.id, "pos")]!;
        const nNeg = pinNetMap[pinKey(c.id, "neg")]!;
        const amp = Number.isFinite(c.params.voltage) ? c.params.voltage! : 10;
        const freq = Math.max(0.1, Number.isFinite(c.params.frequency) ? c.params.frequency! : 100);
        const phase = Number.isFinite(c.params.phase) ? c.params.phase! : 0;
        const off = Number.isFinite(c.params.dcOffset) ? c.params.dcOffset! : 0;
        const rs = Math.max(0, Number.isFinite(c.params.sourceImpedance) ? c.params.sourceImpedance! : 0);
        hasAc = true;
        minAcFreq = Math.min(minAcFreq, freq);
        maxAcFreq = Math.max(maxAcFreq, freq);
        if (rs > 1e-6) {
          const nInt = `n_vs_${sId}`;
          lines.push(`V_${sId} ${nInt} ${nNeg} SIN(${off} ${amp} ${freq} 0 0 ${phase})`);
          lines.push(`R_vs_${sId} ${nInt} ${nPos} ${rs}`);
        } else {
          lines.push(`V_${sId} ${nPos} ${nNeg} SIN(${off} ${amp} ${freq} 0 0 ${phase})`);
        }
        break;
      }

      case "pulse_source": {
        const nPos = pinNetMap[pinKey(c.id, "pos")]!;
        const nNeg = pinNetMap[pinKey(c.id, "neg")]!;
        const vHigh = Number.isFinite(c.params.voltage) ? c.params.voltage! : 5;
        const vLow = Number.isFinite(c.params.vLow) ? c.params.vLow! : 0;
        const freq = Math.max(0.5, Number.isFinite(c.params.frequency) ? c.params.frequency! : 500);
        const period = 1 / freq;
        const shape = c.params.waveform ?? "square";
        const duty = Math.min(0.95, Math.max(0.05, c.params.dutyCycle ?? 0.5));
        const rs = Math.max(0, Number.isFinite(c.params.sourceImpedance) ? c.params.sourceImpedance! : 0);

        let tr = period * 0.01;
        let tf = period * 0.01;
        let pw = Math.max(1e-7, period * duty - tr);
        if (shape === "triangle") {
          tr = period * 0.495;
          tf = period * 0.495;
          pw = Math.max(1e-7, period * 0.005);
        } else if (shape === "sawtooth") {
          tr = period * 0.96;
          tf = period * 0.03;
          pw = Math.max(1e-7, period * 0.005);
        }

        hasAc = true;
        minAcFreq = Math.min(minAcFreq, freq);
        maxAcFreq = Math.max(maxAcFreq, freq * 8);
        const pulseSpec = `PULSE(${vLow} ${vHigh} 0 ${tr.toExponential(3)} ${tf.toExponential(3)} ${pw.toExponential(3)} ${period.toExponential(3)})`;
        if (rs > 1e-6) {
          const nInt = `n_vs_${sId}`;
          lines.push(`V_${sId} ${nInt} ${nNeg} ${pulseSpec}`);
          lines.push(`R_vs_${sId} ${nInt} ${nPos} ${rs}`);
        } else {
          lines.push(`V_${sId} ${nPos} ${nNeg} ${pulseSpec}`);
        }
        break;
      }

      case "mod_source": {
        const nPos = pinNetMap[pinKey(c.id, "pos")]!;
        const nNeg = pinNetMap[pinKey(c.id, "neg")]!;
        const mt = c.params.modType ?? "am";
        const ac = Math.max(0.01, Number.isFinite(c.params.voltage) ? c.params.voltage! : 5);
        const fc = Math.max(10, Number.isFinite(c.params.frequency) ? c.params.frequency! : 10000);
        const fm = Math.max(0.5, Number.isFinite(c.params.modFrequency) ? c.params.modFrequency! : 500);
        const m = Math.max(0, Number.isFinite(c.params.modIndex) ? c.params.modIndex! : 0.7);
        const off = Number.isFinite(c.params.dcOffset) ? c.params.dcOffset! : 0;
        const rs = Math.max(0, Number.isFinite(c.params.sourceImpedance) ? c.params.sourceImpedance! : 0);

        hasAc = true;
        minAcFreq = Math.min(minAcFreq, fm);
        const devFreq = mt === "fm" || mt === "pm" ? Math.max(1, m) * fm : fm;
        maxAcFreq = Math.max(maxAcFreq, fc + devFreq);

        const nSrc = `n_msrc_${sId}`;
        const nInt = rs > 1e-6 ? `n_mvs_${sId}` : nPos;
        let expr = "";
        if (mt === "am_sc") {
          expr = `${off} + ${ac} * ${m} * sin(2*pi*${fm}*time) * sin(2*pi*${fc}*time)`;
        } else if (mt === "fm") {
          expr = `${off} + ${ac} * sin(2*pi*${fc}*time - ${m} * cos(2*pi*${fm}*time))`;
        } else if (mt === "pm") {
          expr = `${off} + ${ac} * sin(2*pi*${fc}*time + ${m} * sin(2*pi*${fm}*time))`;
        } else {
          expr = `${off} + ${ac} * (1 + ${m} * sin(2*pi*${fm}*time)) * sin(2*pi*${fc}*time)`;
        }
        lines.push(`B_mod_${sId} ${nSrc} ${nNeg} V = ${expr}`);
        lines.push(`V_ms_${sId} ${nSrc} ${nInt} 0`);
        if (rs > 1e-6) {
          lines.push(`R_vs_${sId} ${nInt} ${nPos} ${rs}`);
        }
        break;
      }

      case "mic": {
        const nPos = pinNetMap[pinKey(c.id, "pos")]!;
        const nNeg = pinNetMap[pinKey(c.id, "neg")]!;
        const amp = Math.max(0.01, Number.isFinite(c.params.voltage) ? c.params.voltage! : 1.5);
        const f0 = Math.max(80, Number.isFinite(c.params.frequency) ? c.params.frequency! : 400);
        const off = Number.isFinite(c.params.dcOffset) ? c.params.dcOffset! : 0;
        const rs = Math.max(0, Number.isFinite(c.params.sourceImpedance) ? c.params.sourceImpedance! : 600);
        const mMode = c.params.micMode ?? "voice";
        const samples = c.params.micSamples;

        const nInt = rs > 1e-6 ? `n_mici_${sId}` : nPos;
        if (mMode !== "voice" && Array.isArray(samples) && samples.length >= 4) {
          const sr = Math.max(400, c.params.micSampleRate ?? 4000);
          const capped = samples.slice(0, 160);
          const pairs: string[] = [];
          for (let k = 0; k < capped.length; k++) {
            const t = k / sr;
            const v = off + amp * (capped[k] ?? 0);
            pairs.push(`${t.toExponential(4)} ${v.toFixed(4)}`);
          }
          lines.push(`V_mic_${sId} ${nInt} ${nNeg} PWL(${pairs.join(" ")} r=0)`);
          hasAc = true;
          minAcFreq = Math.min(minAcFreq, 200);
          maxAcFreq = Math.max(maxAcFreq, Math.min(sr * 0.5, 4000));
        } else {
          const nSrc = `n_micb_${sId}`;
          lines.push(
            `B_mic_${sId} ${nSrc} ${nNeg} V = ${off} + ${amp} * (0.55*sin(2*pi*${f0}*time) + 0.30*sin(2*pi*${(f0 * 2.15).toFixed(1)}*time) + 0.15*sin(2*pi*${(f0 * 3.4).toFixed(1)}*time))`,
          );
          lines.push(`V_mic_${sId} ${nSrc} ${nInt} 0`);
          hasAc = true;
          minAcFreq = Math.min(minAcFreq, f0);
          maxAcFreq = Math.max(maxAcFreq, f0 * 3.4);
        }
        if (rs > 1e-6) {
          lines.push(`R_mic_${sId} ${nInt} ${nPos} ${rs}`);
        }
        break;
      }

      case "antenna": {
        const nSig = pinNetMap[pinKey(c.id, "sig")]!;
        const nGnd = pinNetMap[pinKey(c.id, "gnd")]!;
        const role = c.params.antennaRole ?? "tx";
        const f0 = Math.max(100, c.params.frequency ?? 15000);
        const rrad = Math.max(1, c.params.radiationR ?? 50);
        const rloss = isRealistic ? Math.max(0, c.params.lossR ?? 2) : 0;
        const q = Math.max(0.5, c.params.antennaQ ?? 4);
        const rTotal = rrad + rloss;
        const la = (q * rTotal) / (2 * Math.PI * f0);
        const ca = 1 / ((2 * Math.PI * f0) ** 2 * la);

        hasAc = true;
        minAcFreq = Math.min(minAcFreq, f0);
        maxAcFreq = Math.max(maxAcFreq, f0);

        // High-Z DC stabilization path across series antenna capacitance
        lines.push(`R_antdc_${sId} ${nSig} ${nGnd} 1e8`);
        let curNode = nSig;
        if (rloss > 1e-4) {
          const nLoss = `n_alos_${sId}`;
          lines.push(`R_aloss_${sId} ${curNode} ${nLoss} ${rloss}`);
          curNode = nLoss;
        }
        const nLc = `n_alc_${sId}`;
        lines.push(`L_ant_${sId} ${curNode} ${nLc} ${la.toExponential(4)}`);

        if (role === "tx") {
          const nRad = `n_arad_${sId}`;
          lines.push(`C_ant_${sId} ${nLc} ${nRad} ${ca.toExponential(4)}`);
          lines.push(`R_arad_${sId} ${nRad} ${nGnd} ${rrad}`);
        } else {
          const nCr = `n_acr_${sId}`;
          const nEmf = `n_aemf_${sId}`;
          lines.push(`C_ant_${sId} ${nLc} ${nCr} ${ca.toExponential(4)}`);
          lines.push(`R_arad_${sId} ${nCr} ${nEmf} ${rrad}`);
          const matches = txAntennas.filter(
            tx => Math.abs(tx.freq - f0) / Math.max(1, Math.max(tx.freq, f0)) <= 0.25,
          );
          const gain = Math.max(0.05, c.params.rxGain ?? 1.8);
          if (matches.length > 0) {
            const sumExpr = matches
              .map(tx => `(${spiceV(tx.radNode)} - ${spiceV(tx.gndNet)})`)
              .join(" + ");
            lines.push(`B_rx_${sId} ${nEmf} ${nGnd} V = ${gain} * (${sumExpr})`);
          } else {
            lines.push(`B_rx_${sId} ${nEmf} ${nGnd} V = ${gain} * sin(2*pi*${f0}*time)`);
          }
        }
        break;
      }

      case "speaker": {
        const nPos = pinNetMap[pinKey(c.id, "pos")]!;
        const nNeg = pinNetMap[pinKey(c.id, "neg")]!;
        const re = Math.max(0.5, c.params.resistance ?? 8);
        const le = isRealistic ? Math.max(0, c.params.inductance ?? 0.5e-3) : 0;
        const nSi = `n_spki_${sId}`;
        lines.push(`V_spk_${sId} ${nPos} ${nSi} 0`);
        if (le > 1e-9) {
          const nSl = `n_spkl_${sId}`;
          lines.push(`R_spk_${sId} ${nSi} ${nSl} ${re}`);
          lines.push(`L_spk_${sId} ${nSl} ${nNeg} ${le.toExponential(4)}`);
        } else {
          lines.push(`R_spk_${sId} ${nSi} ${nNeg} ${re}`);
        }
        break;
      }

      case "rf_mixer": {
        const nRf = pinNetMap[pinKey(c.id, "rf")]!;
        const nLo = pinNetMap[pinKey(c.id, "lo")]!;
        const nIf = pinNetMap[pinKey(c.id, "if_out")]!;
        const kMix = c.params.gain ?? 0.5;
        const zOut = Math.max(0.1, c.params.seriesRs ?? (isRealistic ? 50 : 5));
        const nMxi = `n_mxi_${sId}`;
        const nMxv = `n_mxv_${sId}`;
        lines.push(`R_mxrf_${sId} ${nRf} 0 1e6`);
        lines.push(`R_mxlo_${sId} ${nLo} 0 1e6`);
        lines.push(`B_mx_${sId} ${nMxi} 0 V = ${kMix} * ${spiceV(nRf)} * ${spiceV(nLo)}`);
        lines.push(`V_mxo_${sId} ${nMxi} ${nMxv} 0`);
        lines.push(`R_mxo_${sId} ${nMxv} ${nIf} ${zOut}`);
        break;
      }

      case "coax_line": {
        const nInP = pinNetMap[pinKey(c.id, "in_p")]!;
        const nInN = pinNetMap[pinKey(c.id, "in_n")]!;
        const nOutP = pinNetMap[pinKey(c.id, "out_p")]!;
        const nOutN = pinNetMap[pinKey(c.id, "out_n")]!;
        const z0 = Math.max(5, c.params.characteristicZ ?? 50);
        const td = Math.max(1e-9, c.params.lineDelay ?? 12.5e-6);
        const loss = isRealistic ? Math.max(0, c.params.lossR ?? 2.5) : 0;
        const nTli = `n_tli_${sId}`;
        lines.push(`V_tl_${sId} ${nInP} ${nTli} 0`);
        if (loss > 1e-4) {
          const nTlm = `n_tlm_${sId}`;
          lines.push(`R_tl_${sId} ${nTli} ${nTlm} ${loss}`);
          lines.push(`T_${sId} ${nTlm} ${nInN} ${nOutP} ${nOutN} Z0=${z0} TD=${td.toExponential(4)}`);
        } else {
          lines.push(`T_${sId} ${nTli} ${nInN} ${nOutP} ${nOutN} Z0=${z0} TD=${td.toExponential(4)}`);
        }
        if (!groundedNets.has(nOutN) && !groundedNets.has(nOutP)) {
          ensureBleed(nOutN);
          groundedNets.add(nOutN);
          groundedNets.add(nOutP);
        }
        break;
      }

      case "bit_source": {
        const nPos = pinNetMap[pinKey(c.id, "pos")]!;
        const nNeg = pinNetMap[pinKey(c.id, "neg")]!;
        const rawBits = (c.params.bitPattern ?? "10110010").replace(/[^01]/g, "");
        const bits = (rawBits.length > 0 ? rawBits : "10110010").slice(0, 32);
        const bitRate = Math.max(10, Number.isFinite(c.params.bitRate) ? c.params.bitRate! : 500);
        const tb = 1 / bitRate;
        const vHigh = Number.isFinite(c.params.voltage) ? c.params.voltage! : 5;
        const vLow = Number.isFinite(c.params.vLow) ? c.params.vLow! : 0;
        const vMid = 0.5 * (vHigh + vLow);
        const vHalf = 0.5 * (vHigh - vLow);
        const lc = c.params.lineCode ?? "nrz";
        const rs = Math.max(0, Number.isFinite(c.params.sourceImpedance) ? c.params.sourceImpedance! : 0);

        const segs: Array<{ t0: number; t1: number; v: number }> = [];
        let amiSign = 1;
        for (let b = 0; b < bits.length; b++) {
          const isOne = bits[b] === "1";
          const t0 = b * tb;
          const tMid = (b + 0.5) * tb;
          const t1 = (b + 1) * tb;
          if (lc === "rz") {
            segs.push({ t0, t1: tMid, v: isOne ? vHigh : vLow });
            segs.push({ t0: tMid, t1, v: vLow });
          } else if (lc === "manchester") {
            segs.push({ t0, t1: tMid, v: isOne ? vLow : vHigh });
            segs.push({ t0: tMid, t1, v: isOne ? vHigh : vLow });
          } else if (lc === "ami") {
            let vBit = Math.abs(vLow) < 1e-6 ? 0 : vMid;
            if (isOne) {
              vBit = Math.abs(vLow) < 1e-6 ? amiSign * vHigh : vMid + amiSign * vHalf;
              amiSign = -amiSign;
            }
            segs.push({ t0, t1, v: vBit });
          } else {
            segs.push({ t0, t1, v: isOne ? vHigh : vLow });
          }
        }

        const tr = Math.max(1e-8, tb * 0.01);
        const pairs: string[] = [];
        const firstV = segs[0]!.v;
        const lastV = segs[segs.length - 1]!.v;
        pairs.push(`0 ${firstV.toFixed(4)}`);
        for (let i = 0; i < segs.length; i++) {
          const s = segs[i]!;
          if (i > 0 && Math.abs(s.v - segs[i - 1]!.v) > 1e-6) {
            const tEdge = Math.min(s.t1 - tr * 0.5, s.t0 + tr);
            pairs.push(`${tEdge.toExponential(6)} ${s.v.toFixed(4)}`);
          }
          if (i === segs.length - 1 && Math.abs(firstV - lastV) > 1e-6) {
            const tHoldEnd = Math.max(s.t0 + tr, s.t1 - tr);
            pairs.push(`${tHoldEnd.toExponential(6)} ${s.v.toFixed(4)}`);
            pairs.push(`${s.t1.toExponential(6)} ${firstV.toFixed(4)}`);
          } else {
            pairs.push(`${s.t1.toExponential(6)} ${s.v.toFixed(4)}`);
          }
        }

        hasAc = true;
        minAcFreq = Math.min(minAcFreq, bitRate / Math.max(2, Math.min(8, bits.length)));
        maxAcFreq = Math.max(maxAcFreq, bitRate * 4);
        const nInt = rs > 1e-6 ? `n_vs_${sId}` : nPos;
        lines.push(`V_${sId} ${nInt} ${nNeg} PWL(${pairs.join(" ")} r=0)`);
        if (rs > 1e-6) {
          lines.push(`R_vs_${sId} ${nInt} ${nPos} ${rs}`);
        }
        break;
      }

      case "digital_mod": {
        const nData = pinNetMap[pinKey(c.id, "data")]!;
        const nGnd = pinNetMap[pinKey(c.id, "gnd")]!;
        const nOut = pinNetMap[pinKey(c.id, "out")]!;
        const scheme = c.params.digitalScheme ?? "ask";
        const amp = Math.max(0.05, Number.isFinite(c.params.voltage) ? c.params.voltage! : 5);
        const fc = Math.max(50, Number.isFinite(c.params.frequency) ? c.params.frequency! : 10000);
        const fDev = Math.max(10, Number.isFinite(c.params.freqDev) ? c.params.freqDev! : 3000);
        const vt = Number.isFinite(c.params.vThreshold) ? c.params.vThreshold! : 2.5;
        const vLow = Number.isFinite(c.params.vLow) ? c.params.vLow! : 0;
        const rs = Math.max(0, Number.isFinite(c.params.sourceImpedance) ? c.params.sourceImpedance! : 0);

        hasAc = true;
        minAcFreq = Math.min(minAcFreq, fc * 0.2);
        maxAcFreq = Math.max(maxAcFreq, scheme === "bfsk" ? fc + fDev : fc);

        lines.push(`R_dmi_${sId} ${nData} ${nGnd} 1e7`);
        const vDiff = `(${spiceV(nData)} - ${spiceV(nGnd)})`;
        const nSrc = `n_dmsrc_${sId}`;
        const nInt = rs > 1e-6 ? `n_dmint_${sId}` : nOut;

        if (scheme === "bfsk") {
          const nPh = `n_dmph_${sId}`;
          lines.push(`C_dmp_${sId} ${nPh} 0 1e-3`);
          lines.push(`R_dmp_${sId} ${nPh} 0 1e9`);
          lines.push(
            `B_dmp_${sId} 0 ${nPh} I = (time > 1e-9 ? 1e-3 : 0) * 6.283185307 * max(50, ${fc} + ${fDev} * tanh(15 * (${vDiff} - ${vt})))`,
          );
          lines.push(`B_dm_${sId} ${nSrc} ${nGnd} V = ${amp} * sin(v(${nPh}))`);
        } else if (scheme === "bpsk") {
          lines.push(
            `B_dm_${sId} ${nSrc} ${nGnd} V = ${amp} * tanh(15 * (${vDiff} - ${vt})) * sin(2*pi*${fc}*time)`,
          );
        } else if (scheme === "qpsk") {
          const vHigh = 2 * vt - vLow;
          const span = Math.max(0.5, vHigh - vLow);
          const t1 = (vLow + 0.25 * span).toFixed(3);
          const t2 = (vLow + 0.5 * span).toFixed(3);
          const t3 = (vLow + 0.75 * span).toFixed(3);
          const phiExpr = `0.785398 * (1 + tanh(15 * (${vDiff} - ${t1})) + tanh(15 * (${vDiff} - ${t2})) + tanh(15 * (${vDiff} - ${t3})))`;
          lines.push(`B_dm_${sId} ${nSrc} ${nGnd} V = ${amp} * sin(2*pi*${fc}*time + ${phiExpr})`);
        } else {
          lines.push(
            `B_dm_${sId} ${nSrc} ${nGnd} V = ${amp} * (0.5 * (1 + tanh(15 * (${vDiff} - ${vt})))) * sin(2*pi*${fc}*time)`,
          );
        }
        lines.push(`V_dm_${sId} ${nSrc} ${nInt} 0`);
        if (rs > 1e-6) {
          lines.push(`R_dm_${sId} ${nInt} ${nOut} ${rs}`);
        }
        break;
      }

      case "vco": {
        const nCtrl = pinNetMap[pinKey(c.id, "ctrl")]!;
        const nGnd = pinNetMap[pinKey(c.id, "gnd")]!;
        const nOut = pinNetMap[pinKey(c.id, "out")]!;
        const f0 = Math.max(50, Number.isFinite(c.params.frequency) ? c.params.frequency! : 10000);
        const kv = Number.isFinite(c.params.vcoGain) ? c.params.vcoGain! : 1200;
        const amp = Math.max(0.05, Number.isFinite(c.params.voltage) ? c.params.voltage! : 5);
        const off = Number.isFinite(c.params.dcOffset) ? c.params.dcOffset! : 0;
        const wf = c.params.waveform ?? "sine";
        const rs = Math.max(0, Number.isFinite(c.params.sourceImpedance) ? c.params.sourceImpedance! : 0);

        hasAc = true;
        minAcFreq = Math.min(minAcFreq, f0 * 0.2);
        maxAcFreq = Math.max(maxAcFreq, f0 + Math.abs(kv) * 2.5);

        const nPh = `n_vcoph_${sId}`;
        const nSrc = `n_vcosrc_${sId}`;
        const nInt = rs > 1e-6 ? `n_vcoint_${sId}` : nOut;
        lines.push(`R_vcoc_${sId} ${nCtrl} ${nGnd} 1e7`);
        lines.push(`C_vcop_${sId} ${nPh} 0 1e-3`);
        lines.push(`R_vcop_${sId} ${nPh} 0 1e9`);
        lines.push(
          `B_vcop_${sId} 0 ${nPh} I = (time > 1e-9 ? 1e-3 : 0) * 6.283185307 * max(50, ${f0} + ${kv} * (${spiceV(nCtrl)} - ${spiceV(nGnd)}))`,
        );
        const outExpr =
          wf === "square"
            ? `${off} + ${amp} * tanh(6 * sin(v(${nPh})))`
            : `${off} + ${amp} * sin(v(${nPh}))`;
        lines.push(`B_vco_${sId} ${nSrc} ${nGnd} V = ${outExpr}`);
        lines.push(`V_vco_${sId} ${nSrc} ${nInt} 0`);
        if (rs > 1e-6) {
          lines.push(`R_vco_${sId} ${nInt} ${nOut} ${rs}`);
        }
        break;
      }

      case "logic_gate": {
        const na = pinNetMap[pinKey(c.id, "a")]!;
        const nb = pinNetMap[pinKey(c.id, "b")]!;
        const nOut = pinNetMap[pinKey(c.id, "out")]!;
        const gt = c.params.gateType ?? "xor";
        const vHigh = Number.isFinite(c.params.voltage) ? c.params.voltage! : 5;
        const vLow = Number.isFinite(c.params.vLow) ? c.params.vLow! : 0;
        const vt = Number.isFinite(c.params.vThreshold) ? c.params.vThreshold! : 2.5;
        const zOut = Math.max(0.5, c.params.seriesRs ?? (isRealistic ? 65 : 10));

        const sA = `(0.5 * (1 + tanh(15 * (${spiceV(na)} - ${vt}))))`;
        const sB = `(0.5 * (1 + tanh(15 * (${spiceV(nb)} - ${vt}))))`;
        let bExpr = `${sA} + ${sB} - 2 * ${sA} * ${sB}`;
        if (gt === "xnor") bExpr = `1 - (${sA} + ${sB} - 2 * ${sA} * ${sB})`;
        else if (gt === "and") bExpr = `${sA} * ${sB}`;
        else if (gt === "nand") bExpr = `1 - (${sA} * ${sB})`;
        else if (gt === "or") bExpr = `1 - (1 - ${sA}) * (1 - ${sB})`;
        else if (gt === "nor") bExpr = `(1 - ${sA}) * (1 - ${sB})`;
        else if (gt === "not") bExpr = `1 - ${sA}`;

        const nInt = `n_lgi_${sId}`;
        const nVo = `n_lgv_${sId}`;
        lines.push(`R_lga_${sId} ${na} 0 1e7`);
        lines.push(`R_lgb_${sId} ${nb} 0 1e7`);
        lines.push(`B_lg_${sId} ${nInt} 0 V = ${vLow} + (${vHigh - vLow}) * (${bExpr})`);
        lines.push(`V_lgo_${sId} ${nInt} ${nVo} 0`);
        lines.push(`R_lgo_${sId} ${nVo} ${nOut} ${zOut}`);
        if (isRealistic) {
          lines.push(`C_lgp_${sId} ${nOut} 0 2e-10`);
        }
        break;
      }

      case "d_flipflop": {
        const nD = pinNetMap[pinKey(c.id, "d")]!;
        const nClk = pinNetMap[pinKey(c.id, "clk")]!;
        const nQ = pinNetMap[pinKey(c.id, "q")]!;
        const nQn = pinNetMap[pinKey(c.id, "qn")]!;
        const vHigh = Number.isFinite(c.params.voltage) ? c.params.voltage! : 5;
        const vLow = Number.isFinite(c.params.vLow) ? c.params.vLow! : 0;
        const vt = Number.isFinite(c.params.vThreshold) ? c.params.vThreshold! : 2.5;
        const span = vHigh - vLow;
        const mid = 0.5 * (vHigh + vLow);
        const zOut = Math.max(0.5, c.params.seriesRs ?? (isRealistic ? 65 : 10));

        const nDin = `n_dfin_${sId}`;
        const nM = `n_dfm_${sId}`;
        const nMb = `n_dfmb_${sId}`;
        const nS = `n_dfs_${sId}`;
        const nQb = `n_dfqb_${sId}`;
        const nQi = `n_dfqi_${sId}`;
        const nQnb = `n_dfqnb_${sId}`;

        lines.push(`R_dfd_${sId} ${nD} 0 1e7`);
        lines.push(`R_dfc_${sId} ${nClk} 0 1e7`);
        lines.push(`B_dfin_${sId} ${nDin} 0 V = ${vLow} + ${span} * 0.5 * (1 + tanh(15 * (${spiceV(nD)} - ${vt})))`);
        lines.push(`.model SW_DFM_${sId} SW(RON=1e8 ROFF=5 VT=${vt.toFixed(3)} VH=0.05)`);
        lines.push(`S_dfm_${sId} ${nDin} ${nM} ${nClk} 0 SW_DFM_${sId}`);
        lines.push(`C_dfm_${sId} ${nM} 0 1e-8`);
        lines.push(`R_dfm_${sId} ${nM} 0 1e9`);
        lines.push(`B_dfmb_${sId} ${nMb} 0 V = ${vLow} + ${span} * 0.5 * (1 + tanh(15 * (v(${nM}) - ${mid})))`);
        lines.push(`.model SW_DFS_${sId} SW(RON=5 ROFF=1e8 VT=${vt.toFixed(3)} VH=0.05)`);
        lines.push(`S_dfs_${sId} ${nMb} ${nS} ${nClk} 0 SW_DFS_${sId}`);
        lines.push(`C_dfs_${sId} ${nS} 0 1e-8`);
        lines.push(`R_dfs_${sId} ${nS} 0 1e9`);
        lines.push(`B_dfq_${sId} ${nQb} 0 V = ${vLow} + ${span} * 0.5 * (1 + tanh(15 * (v(${nS}) - ${mid})))`);
        lines.push(`V_dfq_${sId} ${nQb} ${nQi} 0`);
        lines.push(`R_dfq_${sId} ${nQi} ${nQ} ${zOut}`);
        lines.push(`B_dfqn_${sId} ${nQnb} 0 V = ${vHigh} - (v(${nQb}) - ${vLow})`);
        lines.push(`R_dfqn_${sId} ${nQnb} ${nQn} ${zOut}`);
        if (isRealistic) {
          lines.push(`C_dfp_${sId} ${nQ} 0 2e-10`);
        }
        break;
      }

      case "dc_current": {
        const nPos = pinNetMap[pinKey(c.id, "pos")]!;
        const nNeg = pinNetMap[pinKey(c.id, "neg")]!;
        const curr = Number.isFinite(c.params.current) ? c.params.current! : 0.01;
        const rp = Math.max(10, c.params.leakageR ?? (isRealistic ? 10000 : 1e10));
        // SPICE current source flows from first node to second node, so nNeg -> nPos drives current out of +
        lines.push(`I_${sId} ${nNeg} ${nPos} DC ${curr}`);
        lines.push(`R_ip_${sId} ${nPos} ${nNeg} ${rp}`);
        break;
      }

      case "noise_source": {
        const nPos = pinNetMap[pinKey(c.id, "pos")]!;
        const nNeg = pinNetMap[pinKey(c.id, "neg")]!;
        const nType = c.params.noiseType ?? "white";
        const rms = Math.max(1e-4, Number.isFinite(c.params.noiseRms) ? c.params.noiseRms! : 0.5);
        const bw = Math.max(20, Number.isFinite(c.params.noiseBandwidth) ? c.params.noiseBandwidth! : 20000);
        const alpha = Math.min(2.0, Math.max(0.1, Number.isFinite(c.params.noiseAlpha) ? c.params.noiseAlpha! : 1.0));
        const off = Number.isFinite(c.params.dcOffset) ? c.params.dcOffset! : 0;
        const rs = Math.max(0, Number.isFinite(c.params.sourceImpedance) ? c.params.sourceImpedance! : 0);

        hasNoise = true;
        maxNoiseBw = Math.max(maxNoiseBw, bw);

        const nt = 1 / (2 * bw);
        let na = 0;
        let nalpha = 0;
        let namp = 0;
        if (nType === "white") {
          na = rms;
        } else if (nType === "pink") {
          nalpha = alpha;
          namp = rms;
        } else {
          na = rms * Math.SQRT1_2;
          nalpha = alpha;
          namp = rms * Math.SQRT1_2;
        }
        const trnoiseSpec = `TRNOISE(${na.toExponential(4)} ${nt.toExponential(4)} ${nalpha.toFixed(3)} ${namp.toExponential(4)})`;
        const dcPrefix = Math.abs(off) > 1e-9 ? `DC ${off} ` : "";
        if (rs > 1e-6) {
          const nInt = `n_vs_${sId}`;
          lines.push(`V_${sId} ${nInt} ${nNeg} ${dcPrefix}${trnoiseSpec}`);
          lines.push(`R_vs_${sId} ${nInt} ${nPos} ${rs}`);
        } else {
          lines.push(`V_${sId} ${nPos} ${nNeg} ${dcPrefix}${trnoiseSpec}`);
        }
        break;
      }

      case "resistor": {
        const na = pinNetMap[pinKey(c.id, "a")]!;
        const nb = pinNetMap[pinKey(c.id, "b")]!;
        const r = Math.max(1e-3, Number.isFinite(c.params.resistance) ? c.params.resistance! : 1000);
        const esl = isRealistic ? Math.max(0, c.params.esl ?? 0) : 0;
        const cp = isRealistic ? Math.max(0, c.params.capacitance ?? 0) : 0;
        if (esl > 1e-12) {
          const nMid = `n_rl_${sId}`;
          lines.push(`R_${sId} ${na} ${nMid} ${r}`);
          lines.push(`L_r_${sId} ${nMid} ${nb} ${esl}`);
        } else {
          lines.push(`R_${sId} ${na} ${nb} ${r}`);
        }
        if (cp > 1e-15) {
          lines.push(`C_r_${sId} ${na} ${nb} ${cp}`);
        }
        break;
      }

      case "capacitor": {
        const na = pinNetMap[pinKey(c.id, "a")]!;
        const nb = pinNetMap[pinKey(c.id, "b")]!;
        const cap = Math.max(1e-12, Number.isFinite(c.params.capacitance) ? c.params.capacitance! : 1e-6);
        const esr = isRealistic ? Math.max(0, c.params.esr ?? 0) : 0;
        const esl = isRealistic ? Math.max(0, c.params.esl ?? 0) : 0;
        const leak = isRealistic ? Math.max(1e3, c.params.leakageR ?? 1e12) : 1e12;
        let curNode = na;
        if (esr > 1e-6) {
          const nEsr = `n_ce_${sId}`;
          lines.push(`R_esr_${sId} ${curNode} ${nEsr} ${esr}`);
          curNode = nEsr;
        }
        if (esl > 1e-12) {
          const nEsl = `n_cl_${sId}`;
          lines.push(`L_esl_${sId} ${curNode} ${nEsl} ${esl}`);
          curNode = nEsl;
        }
        const nCs = `n_cs_${sId}`;
        lines.push(`C_${sId} ${curNode} ${nCs} ${cap}`);
        lines.push(`V_cs_${sId} ${nCs} ${nb} 0`);
        if (isRealistic && leak < 1e11) {
          lines.push(`R_leak_${sId} ${na} ${nb} ${leak}`);
        }
        break;
      }

      case "inductor": {
        const na = pinNetMap[pinKey(c.id, "a")]!;
        const nb = pinNetMap[pinKey(c.id, "b")]!;
        const ind = Math.max(1e-9, Number.isFinite(c.params.inductance) ? c.params.inductance! : 0.1);
        const rw = Math.max(1e-3, Number.isFinite(c.params.windingR) ? c.params.windingR! : (isRealistic ? 2.5 : 0.05));
        const nInt = `n_li_${sId}`;
        lines.push(`R_ls_${sId} ${na} ${nInt} ${rw}`);
        lines.push(`L_${sId} ${nInt} ${nb} ${ind}`);
        break;
      }

      case "crystal": {
        const na = pinNetMap[pinKey(c.id, "a")]!;
        const nb = pinNetMap[pinKey(c.id, "b")]!;
        const lm = Math.max(1e-6, c.params.motionalL ?? 14e-3);
        const cm = Math.max(1e-15, c.params.motionalC ?? 15e-9);
        const rm = Math.max(0.05, c.params.motionalR ?? (isRealistic ? 18 : 0.5));
        const cp = Math.max(0, c.params.shuntCp ?? (isRealistic ? 5e-12 : 0));
        const n1 = `n_x1_${sId}`;
        const n2 = `n_x2_${sId}`;
        lines.push(`L_xt_${sId} ${na} ${n1} ${lm}`);
        lines.push(`R_xt_${sId} ${n1} ${n2} ${rm}`);
        lines.push(`C_xt_${sId} ${n2} ${nb} ${cm}`);
        if (cp > 1e-15) {
          lines.push(`C_xp_${sId} ${na} ${nb} ${cp}`);
        }
        lines.push(`R_xbl_${sId} ${n2} 0 1e9`);
        break;
      }

      case "switch": {
        const na = pinNetMap[pinKey(c.id, "a")]!;
        const nb = pinNetMap[pinKey(c.id, "b")]!;
        const closed = c.params.closed ?? true;
        lines.push(`R_sw_${sId} ${na} ${nb} ${closed ? "1e-3" : "1e11"}`);
        break;
      }

      case "spdt_switch": {
        const nCom = pinNetMap[pinKey(c.id, "com")]!;
        const nA = pinNetMap[pinKey(c.id, "a")]!;
        const nB = pinNetMap[pinKey(c.id, "b")]!;
        const toA = c.params.closed ?? true;
        lines.push(`R_swa_${sId} ${nCom} ${nA} ${toA ? "1e-3" : "1e11"}`);
        lines.push(`R_swb_${sId} ${nCom} ${nB} ${toA ? "1e11" : "1e-3"}`);
        break;
      }

      case "push_button": {
        const na = pinNetMap[pinKey(c.id, "a")]!;
        const nb = pinNetMap[pinKey(c.id, "b")]!;
        const pressed = c.params.closed ?? false;
        lines.push(`R_pb_${sId} ${na} ${nb} ${pressed ? "1e-3" : "1e11"}`);
        break;
      }

      case "relay": {
        const nC1 = pinNetMap[pinKey(c.id, "c1")]!;
        const nC2 = pinNetMap[pinKey(c.id, "c2")]!;
        const nNo = pinNetMap[pinKey(c.id, "no")]!;
        const nCom = pinNetMap[pinKey(c.id, "com")]!;
        const nNc = pinNetMap[pinKey(c.id, "nc")]!;
        const coilR = Math.max(1, c.params.coilR ?? 120);
        const coilL = isRealistic ? Math.max(1e-6, c.params.inductance ?? 0.025) : 1e-4;
        const vPull = Math.max(0.5, c.params.pullInV ?? 6.0);
        const vHyst = Math.max(0.05, Math.min(vPull * 0.8, c.params.hysteresisV ?? 1.5));
        const vt = vPull - 0.5 * vHyst;
        const vh = 0.5 * vHyst;
        const rOn = Math.max(1e-3, c.params.contactR ?? (isRealistic ? 0.08 : 0.005));

        const nRli = `n_rli_${sId}`;
        const nRll = `n_rll_${sId}`;
        const nRla = `n_rla_${sId}`;
        const nRlb = `n_rlb_${sId}`;
        lines.push(`V_rlc_${sId} ${nC1} ${nRli} 0`);
        lines.push(`R_rlc_${sId} ${nRli} ${nRll} ${coilR}`);
        lines.push(`L_rlc_${sId} ${nRll} ${nC2} ${coilL}`);
        lines.push(`B_rla_${sId} ${nRla} 0 V = abs(${spiceV(nC1)} - ${spiceV(nC2)})`);
        lines.push(`R_rla_${sId} ${nRla} 0 1e9`);
        lines.push(`B_rlb_${sId} ${nRlb} 0 V = ${(2 * vt).toFixed(4)} - v(${nRla})`);
        lines.push(`R_rlb_${sId} ${nRlb} 0 1e9`);
        lines.push(`.model SW_RNO_${sId} SW(RON=${rOn} ROFF=1e9 VT=${vt.toFixed(4)} VH=${vh.toFixed(4)})`);
        lines.push(`.model SW_RNC_${sId} SW(RON=${rOn} ROFF=1e9 VT=${vt.toFixed(4)} VH=${vh.toFixed(4)})`);
        lines.push(`S_rno_${sId} ${nCom} ${nNo} ${nRla} 0 SW_RNO_${sId}`);
        lines.push(`S_rnc_${sId} ${nCom} ${nNc} ${nRlb} 0 SW_RNC_${sId}`);
        break;
      }

      case "fuse": {
        const na = pinNetMap[pinKey(c.id, "a")]!;
        const nb = pinNetMap[pinKey(c.id, "b")]!;
        const nFmid = `n_fmid_${sId}`;
        lines.push(`V_fs_${sId} ${na} ${nFmid} 0`);
        if (c.params.fuseBlown) {
          lines.push(`R_f_${sId} ${nFmid} ${nb} 1e9`);
        } else {
          const rCold = Math.max(1e-3, c.params.resistance ?? (isRealistic ? 0.08 : 0.01));
          const iRated = Math.max(0.05, c.params.ratedCurrent ?? 0.5);
          const i2t = Math.max(1e-5, c.params.i2tRating ?? 0.008);
          const nFth = `n_fth_${sId}`;
          const nFtrip = `n_ftrip_${sId}`;
          lines.push(`.model SW_FUSE_${sId} SW(RON=1e8 ROFF=${rCold} VT=0.45 VH=0.05)`);
          lines.push(`S_fuse_${sId} ${nFmid} ${nb} ${nFtrip} 0 SW_FUSE_${sId}`);
          lines.push(`C_fth_${sId} ${nFth} 0 1`);
          lines.push(`R_fth_${sId} ${nFth} 0 1e9`);
          lines.push(
            `B_fth_${sId} 0 ${nFth} I = (time > 1e-5 ? 1 : 0) * (0.5 * ((i(V_fs_${sId})^2 - ${(iRated * iRated).toFixed(6)}) + sqrt((i(V_fs_${sId})^2 - ${(iRated * iRated).toFixed(6)})^2 + 1e-8))) / ${i2t}`,
          );
          lines.push(`C_ftrip_${sId} ${nFtrip} 0 1e-4`);
          lines.push(`R_ftrip_${sId} ${nFtrip} 0 1e9`);
          lines.push(
            `B_ftrip_${sId} 0 ${nFtrip} I = max(0, (0.5 * (1 + tanh(30 * (v(${nFth}) - 0.92))) - v(${nFtrip})) / 1e-4)`,
          );
        }
        break;
      }

      case "potentiometer": {
        const na = pinNetMap[pinKey(c.id, "a")]!;
        const nb = pinNetMap[pinKey(c.id, "b")]!;
        const nw = pinNetMap[pinKey(c.id, "w")]!;
        const rTotal = Math.max(1, Number.isFinite(c.params.resistance) ? c.params.resistance! : 10000);
        const alpha = Math.min(0.98, Math.max(0.02, Number.isFinite(c.params.wiper) ? c.params.wiper! : 0.5));
        lines.push(`R_pa_${sId} ${na} ${nw} ${(rTotal * alpha).toFixed(4)}`);
        lines.push(`R_pb_${sId} ${nw} ${nb} ${(rTotal * (1 - alpha)).toFixed(4)}`);
        break;
      }

      case "lamp": {
        const na = pinNetMap[pinKey(c.id, "a")]!;
        const nb = pinNetMap[pinKey(c.id, "b")]!;
        const vRated = Math.max(0.5, c.params.ratedVoltage ?? 12);
        const pRated = Math.max(0.05, c.params.ratedPower ?? 1.5);
        const rLamp = Math.max(1, (vRated * vRated) / pRated);
        lines.push(`R_lp_${sId} ${na} ${nb} ${rLamp.toFixed(4)}`);
        break;
      }

      case "diode":
      case "schottky": {
        const na = pinNetMap[pinKey(c.id, "a")]!;
        const nk = pinNetMap[pinKey(c.id, "k")]!;
        const nInt = `n_di_${sId}`;
        const isVal = Math.max(1e-18, c.params.satCurrent ?? (c.type === "schottky" ? 2e-6 : 1e-12));
        const nVal = Math.max(0.05, c.params.emissionN ?? (c.type === "schottky" ? 1.05 : 1.5));
        const rsVal = Math.max(1e-4, c.params.seriesRs ?? (c.type === "schottky" ? 2.0 : 0.5));
        const cjoVal = Math.max(0, c.params.cjo ?? (isRealistic ? 1e-12 : 0));
        const mName = `D_MOD_${sId}`;
        lines.push(`.model ${mName} D(IS=${isVal} N=${nVal} RS=${rsVal} CJO=${cjoVal})`);
        lines.push(`V_d_${sId} ${na} ${nInt} 0`);
        lines.push(`D_${sId} ${nInt} ${nk} ${mName}`);
        break;
      }

      case "zener": {
        const na = pinNetMap[pinKey(c.id, "a")]!;
        const nk = pinNetMap[pinKey(c.id, "k")]!;
        const nInt = `n_dz_${sId}`;
        const isVal = Math.max(1e-18, c.params.satCurrent ?? 1e-12);
        const nVal = Math.max(0.1, c.params.emissionN ?? 1.4);
        const rsVal = Math.max(1e-4, c.params.seriesRs ?? 1.5);
        const bvVal = Math.max(1.0, c.params.breakdownV ?? 5.1);
        const mName = `D_ZEN_${sId}`;
        lines.push(`.model ${mName} D(IS=${isVal} N=${nVal} RS=${rsVal} BV=${bvVal} IBV=5m)`);
        lines.push(`V_z_${sId} ${na} ${nInt} 0`);
        lines.push(`D_z_${sId} ${nInt} ${nk} ${mName}`);
        break;
      }

      case "varactor": {
        const na = pinNetMap[pinKey(c.id, "a")]!;
        const nk = pinNetMap[pinKey(c.id, "k")]!;
        const nInt = `n_dv_${sId}`;
        const cjo = Math.max(1e-13, c.params.cjo ?? 100e-9);
        const vj = Math.max(0.2, c.params.vj ?? 0.7);
        const mCoeff = Math.min(0.9, Math.max(0.15, c.params.gradingM ?? 0.5));
        const rsVal = Math.max(1e-4, c.params.seriesRs ?? 1.0);
        const isVal = Math.max(1e-18, c.params.satCurrent ?? 1e-14);
        const mName = `D_VAR_${sId}`;
        lines.push(`.model ${mName} D(IS=${isVal} RS=${rsVal} CJO=${cjo} VJ=${vj} M=${mCoeff})`);
        lines.push(`V_dv_${sId} ${na} ${nInt} 0`);
        lines.push(`D_v_${sId} ${nInt} ${nk} ${mName}`);
        break;
      }

      case "led": {
        const na = pinNetMap[pinKey(c.id, "a")]!;
        const nk = pinNetMap[pinKey(c.id, "k")]!;
        const nInt = `n_li_${sId}`;
        const modelMap: Record<string, string> = {
          red: "D_LED_RED",
          amber: "D_LED_AMBER",
          green: "D_LED_GREEN",
          blue: "D_LED_BLUE",
          white: "D_LED_WHITE",
        };
        const mName = isRealistic ? (modelMap[c.params.ledColor ?? "red"] ?? "D_LED_RED") : "D_LED_IDEAL";
        lines.push(`V_led_${sId} ${na} ${nInt} 0`);
        lines.push(`D_l_${sId} ${nInt} ${nk} ${mName}`);
        break;
      }

      case "npn": {
        const nb = pinNetMap[pinKey(c.id, "b")]!;
        const nc = pinNetMap[pinKey(c.id, "c")]!;
        const ne = pinNetMap[pinKey(c.id, "e")]!;
        const bf = Math.max(10, c.params.beta ?? 160);
        const vaf = Math.max(5, c.params.earlyV ?? 100);
        const isVal = Math.max(1e-18, c.params.satCurrent ?? 1e-14);
        const rs = Math.max(0.01, c.params.seriesRs ?? 1);
        const mName = `Q_NPN_${sId}`;
        lines.push(`.model ${mName} NPN(IS=${isVal} BF=${bf} VAF=${vaf} RB=${rs * 5} RC=${rs} RE=${rs * 0.5})`);
        lines.push(`Q_${sId} ${nc} ${nb} ${ne} ${mName}`);
        break;
      }

      case "pnp": {
        const nb = pinNetMap[pinKey(c.id, "b")]!;
        const ne = pinNetMap[pinKey(c.id, "e")]!;
        const nc = pinNetMap[pinKey(c.id, "c")]!;
        const bf = Math.max(10, c.params.beta ?? 140);
        const vaf = Math.max(5, c.params.earlyV ?? 80);
        const isVal = Math.max(1e-18, c.params.satCurrent ?? 1e-14);
        const rs = Math.max(0.01, c.params.seriesRs ?? 1);
        const mName = `Q_PNP_${sId}`;
        lines.push(`.model ${mName} PNP(IS=${isVal} BF=${bf} VAF=${vaf} RB=${rs * 5} RC=${rs} RE=${rs * 0.5})`);
        lines.push(`Q_${sId} ${nc} ${nb} ${ne} ${mName}`);
        break;
      }

      case "nmos": {
        const ng = pinNetMap[pinKey(c.id, "g")]!;
        const nd = pinNetMap[pinKey(c.id, "d")]!;
        const ns = pinNetMap[pinKey(c.id, "s")]!;
        const vto = Math.max(0.1, c.params.vto ?? 0.8);
        const kp = Math.max(1e-4, c.params.kp ?? 0.2);
        const rs = Math.max(0.01, c.params.seriesRs ?? 0.5);
        const mName = `M_NMOS_${sId}`;
        lines.push(`.model ${mName} NMOS(LEVEL=1 VTO=${vto} KP=${kp} RD=${rs} RS=${rs})`);
        lines.push(`M_${sId} ${nd} ${ng} ${ns} ${ns} ${mName}`);
        break;
      }

      case "pmos": {
        const ng = pinNetMap[pinKey(c.id, "g")]!;
        const ns = pinNetMap[pinKey(c.id, "s")]!;
        const nd = pinNetMap[pinKey(c.id, "d")]!;
        const vto = -Math.max(0.1, Math.abs(c.params.vto ?? 1.0));
        const kp = Math.max(1e-4, c.params.kp ?? 0.15);
        const rs = Math.max(0.01, c.params.seriesRs ?? 0.6);
        const mName = `M_PMOS_${sId}`;
        lines.push(`.model ${mName} PMOS(LEVEL=1 VTO=${vto} KP=${kp} RD=${rs} RS=${rs})`);
        lines.push(`M_${sId} ${nd} ${ng} ${ns} ${ns} ${mName}`);
        break;
      }

      case "opamp": {
        const np = pinNetMap[pinKey(c.id, "in_pos")]!;
        const nm = pinNetMap[pinKey(c.id, "in_neg")]!;
        const nOut = pinNetMap[pinKey(c.id, "out")]!;
        const gain = Math.max(10, Number.isFinite(c.params.gain) ? c.params.gain! : 100000);
        const rail = Math.max(1, Number.isFinite(c.params.railVoltage) ? c.params.railVoltage! : 15);
        const zOut = Math.max(0.1, c.params.seriesRs ?? (isRealistic ? 75 : 10));
        const poleHz = isRealistic ? Math.max(0, c.params.poleHz ?? 100000) : 0;
        const nInt = `n_opi_${sId}`;
        lines.push(`R_opi_${sId} ${np} ${nm} 1e7`);
        lines.push(`B_op_${sId} ${nInt} 0 V = ${rail} * tanh(${gain} * (${spiceV(np)} - ${spiceV(nm)}) / ${rail})`);
        lines.push(`R_opo_${sId} ${nInt} ${nOut} ${zOut}`);
        if (poleHz > 10) {
          const cp = 1 / (2 * Math.PI * zOut * poleHz);
          lines.push(`C_opp_${sId} ${nOut} 0 ${cp.toExponential(3)}`);
        }
        break;
      }

      case "comparator": {
        const np = pinNetMap[pinKey(c.id, "in_pos")]!;
        const nm = pinNetMap[pinKey(c.id, "in_neg")]!;
        const nOut = pinNetMap[pinKey(c.id, "out")]!;
        const vHigh = Number.isFinite(c.params.railVoltage) ? c.params.railVoltage! : 5;
        const vLow = Number.isFinite(c.params.vLow) ? c.params.vLow! : 0;
        const mid = 0.5 * (vHigh + vLow);
        const half = Math.max(0.1, 0.5 * (vHigh - vLow));
        const zOut = Math.max(0.1, c.params.seriesRs ?? (isRealistic ? 80 : 5));
        const nInt = `n_cmp_${sId}`;
        lines.push(`R_cmpi_${sId} ${np} ${nm} 1e7`);
        lines.push(`B_cmp_${sId} ${nInt} 0 V = ${mid} + ${half} * tanh(5000 * (${spiceV(np)} - ${spiceV(nm)}))`);
        lines.push(`R_cmpo_${sId} ${nInt} ${nOut} ${zOut}`);
        break;
      }

      case "transformer": {
        const np1 = pinNetMap[pinKey(c.id, "p1")]!;
        const np2 = pinNetMap[pinKey(c.id, "p2")]!;
        const ns1 = pinNetMap[pinKey(c.id, "s1")]!;
        const ns2 = pinNetMap[pinKey(c.id, "s2")]!;
        const nRatio = Math.max(0.05, Number.isFinite(c.params.turnsRatio) ? c.params.turnsRatio! : 2);
        const k = Math.min(0.9999, Math.max(0.1, Number.isFinite(c.params.coupling) ? c.params.coupling! : 0.999));
        const lp = Math.max(1e-4, Number.isFinite(c.params.inductance) ? c.params.inductance! : 1.0);
        const rw = Math.max(0.01, c.params.windingR ?? 0.2);
        const ls = lp * nRatio * nRatio;
        const npInt = `n_tp_${sId}`;
        const nsInt = `n_ts_${sId}`;
        lines.push(`R_tp_${sId} ${np1} ${npInt} ${rw}`);
        lines.push(`L_tp_${sId} ${npInt} ${np2} ${lp}`);
        lines.push(`L_ts_${sId} ${nsInt} ${ns2} ${ls}`);
        lines.push(`R_ts_${sId} ${nsInt} ${ns1} ${rw}`);
        lines.push(`K_t_${sId} L_tp_${sId} L_ts_${sId} ${k}`);
        if (!groundedNets.has(ns2) && !groundedNets.has(ns1)) {
          ensureBleed(ns2, `Secondary winding of ${label} is isolated; referenced to 0 V via 1 GΩ.`);
          groundedNets.add(ns1);
          groundedNets.add(ns2);
        }
        break;
      }

      case "ct_transformer": {
        const np1 = pinNetMap[pinKey(c.id, "p1")]!;
        const np2 = pinNetMap[pinKey(c.id, "p2")]!;
        const ns1 = pinNetMap[pinKey(c.id, "s1")]!;
        const nct = pinNetMap[pinKey(c.id, "ct")]!;
        const ns2 = pinNetMap[pinKey(c.id, "s2")]!;
        const nRatio = Math.max(0.05, Number.isFinite(c.params.turnsRatio) ? c.params.turnsRatio! : 1);
        const k = Math.min(0.9999, Math.max(0.1, Number.isFinite(c.params.coupling) ? c.params.coupling! : 0.999));
        const lp = Math.max(1e-4, Number.isFinite(c.params.inductance) ? c.params.inductance! : 5e-3);
        const rw = Math.max(0.01, c.params.windingR ?? 0.5);
        const ls = lp * nRatio * nRatio;
        const npInt = `n_ctp_${sId}`;
        const ns1Int = `n_cts1_${sId}`;
        const ns2Int = `n_cts2_${sId}`;
        lines.push(`R_ctp_${sId} ${np1} ${npInt} ${rw}`);
        lines.push(`L_ctp_${sId} ${npInt} ${np2} ${lp}`);
        lines.push(`R_cts1_${sId} ${ns1} ${ns1Int} ${rw}`);
        lines.push(`L_cts1_${sId} ${ns1Int} ${nct} ${ls}`);
        lines.push(`L_cts2_${sId} ${nct} ${ns2Int} ${ls}`);
        lines.push(`R_cts2_${sId} ${ns2Int} ${ns2} ${rw}`);
        lines.push(`K_ct1_${sId} L_ctp_${sId} L_cts1_${sId} ${k}`);
        lines.push(`K_ct2_${sId} L_ctp_${sId} L_cts2_${sId} ${k}`);
        lines.push(`K_ct3_${sId} L_cts1_${sId} L_cts2_${sId} ${k}`);
        if (!groundedNets.has(nct) && !groundedNets.has(ns1) && !groundedNets.has(ns2)) {
          ensureBleed(nct, `Secondary winding of ${label} is isolated; referenced to 0 V via 1 GΩ.`);
          groundedNets.add(ns1);
          groundedNets.add(nct);
          groundedNets.add(ns2);
        }
        break;
      }

      case "voltmeter": {
        const np = pinNetMap[pinKey(c.id, "pos")]!;
        const nm = pinNetMap[pinKey(c.id, "neg")]!;
        if ((pinWireCounts[pinKey(c.id, "pos")] ?? 0) > 0 && (pinWireCounts[pinKey(c.id, "neg")] ?? 0) > 0) {
          lines.push(`R_vm_${sId} ${np} ${nm} 1e7`);
        }
        break;
      }

      case "ammeter": {
        const nIn = pinNetMap[pinKey(c.id, "in")]!;
        const nOut = pinNetMap[pinKey(c.id, "out")]!;
        lines.push(`V_amm_${sId} ${nIn} ${nOut} 0`);
        break;
      }

      case "wattmeter": {
        const nIin = pinNetMap[pinKey(c.id, "i_in")]!;
        const nIout = pinNetMap[pinKey(c.id, "i_out")]!;
        const nVp = pinNetMap[pinKey(c.id, "v_pos")]!;
        const nVm = pinNetMap[pinKey(c.id, "v_neg")]!;
        lines.push(`V_wat_${sId} ${nIin} ${nIout} 0`);
        if ((pinWireCounts[pinKey(c.id, "v_pos")] ?? 0) > 0 && (pinWireCounts[pinKey(c.id, "v_neg")] ?? 0) > 0) {
          lines.push(`R_wv_${sId} ${nVp} ${nVm} 1e7`);
        }
        break;
      }

      case "freq_meter": {
        const np = pinNetMap[pinKey(c.id, "pos")]!;
        const nm = pinNetMap[pinKey(c.id, "neg")]!;
        if ((pinWireCounts[pinKey(c.id, "pos")] ?? 0) > 0 && (pinWireCounts[pinKey(c.id, "neg")] ?? 0) > 0) {
          lines.push(`R_fm_${sId} ${np} ${nm} 1e7`);
        }
        break;
      }

      case "oscilloscope": {
        const ch1Wired = (pinWireCounts[pinKey(c.id, "ch1")] ?? 0) > 0;
        const ch2Wired = (pinWireCounts[pinKey(c.id, "ch2")] ?? 0) > 0;
        const gndWired = (pinWireCounts[pinKey(c.id, "gnd")] ?? 0) > 0;
        const gndNet = gndWired ? pinNetMap[pinKey(c.id, "gnd")]! : "0";
        const ch1Net = ch1Wired ? pinNetMap[pinKey(c.id, "ch1")]! : null;
        const ch2Net = ch2Wired ? pinNetMap[pinKey(c.id, "ch2")]! : null;
        if (ch1Net && ch1Net !== gndNet) lines.push(`R_osc1_${sId} ${ch1Net} ${gndNet} 1e7`);
        if (ch2Net && ch2Net !== gndNet) lines.push(`R_osc2_${sId} ${ch2Net} ${gndNet} 1e7`);
        oscEntry = { id: c.id, ch1Net, ch2Net, gndNet };
        break;
      }
    }
  }

  // Ground-stabilize any remaining DC-isolated or floating nets with 1 GOhm bleed
  for (const net of new Set(Object.values(pinNetMap))) {
    if (!groundedNets.has(net) || floatingNets.has(net)) {
      ensureBleed(net);
    }
  }

  const effMinFreq = hasAc ? minAcFreq : 50;
  const effMaxFreq = hasAc ? maxAcFreq : 50;
  const freqRatio = effMaxFreq / Math.max(0.1, effMinFreq);
  const nCycles = freqRatio > 10 ? 10 : effMinFreq >= 250 ? 16 : 8;
  const tStop = hasAc
    ? Math.min(0.25, Math.max(0.012, nCycles / effMinFreq))
    : hasNoise
      ? 0.03
      : 0.05;
  let tStep = hasAc
    ? Math.max(tStop / 16000, Math.min(tStop / 800, 1 / (40 * effMaxFreq)))
    : hasNoise
      ? Math.max(tStop / 3500, Math.min(tStop / 600, 1 / (2 * maxNoiseBw)))
      : 0.0002;
  if (hasAc && hasNoise) {
    tStep = Math.max(tStop / 16000, Math.min(tStep, 1 / (2 * maxNoiseBw)));
  }

  lines.push(`.tran ${tStep.toExponential(3)} ${tStop.toExponential(3)} 0 ${tStep.toExponential(3)}`);
  lines.push(".end");

  return {
    netlist: lines.join("\n"),
    pinNetMap,
    hasGround: true,
    canSimulate: true,
    isAc: hasAc,
    minAcFreq: effMinFreq,
    maxAcFreq: effMaxFreq,
    tStep,
    tStop,
    diagnostics,
    netCount: rootToNet.size,
    compMap,
    pinWireCounts,
    oscilloscope: oscEntry,
  };
}

export function extractSolvedData(
  compiled: CompiledNetlist,
  res: ResultType,
  ngspiceErrors: string[],
): SolvedSimulationData {
  const realErrors = ngspiceErrors.filter(line =>
    /error|fatal|singular matrix|timestep too small|no such/i.test(line),
  );
  const timeVar = res.data.find(d => d.name.toLowerCase() === "time");
  if (!timeVar || res.numPoints === 0 || res.dataType !== "real") {
    return {
      compiled,
      times: [0],
      netVoltages: {},
      branchCurrents: {},
      ngspiceErrors: realErrors.length > 0 ? realErrors : ["Simulation produced no time-series points."],
      singular: true,
    };
  }

  const times = (timeVar.values as number[]).slice();
  const netVoltages: Record<string, number[]> = {
    "0": new Array(times.length).fill(0),
  };
  const branchCurrents: Record<string, number[]> = {};

  for (const d of res.data) {
    const lname = d.name.toLowerCase();
    if (d.type === "voltage" && lname.startsWith("v(") && lname.endsWith(")")) {
      const netName = lname.slice(2, -1);
      netVoltages[netName] = (d.values as number[]).slice();
    } else if (d.type === "current" && lname.startsWith("i(") && lname.endsWith(")")) {
      const srcName = lname.slice(2, -1);
      branchCurrents[srcName] = (d.values as number[]).slice();
    }
  }

  return {
    compiled,
    times,
    netVoltages,
    branchCurrents,
    ngspiceErrors: realErrors,
    singular: false,
  };
}

export function sampleSeriesAt(times: readonly number[], values: readonly number[] | undefined, t: number): number {
  if (!values || values.length === 0 || times.length === 0) return 0;
  if (times.length === 1 || t <= times[0]!) return values[0] ?? 0;
  const last = times.length - 1;
  if (t >= times[last]!) return values[last] ?? 0;

  let lo = 0;
  let hi = last;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (times[mid]! <= t) lo = mid;
    else hi = mid;
  }
  const t0 = times[lo]!;
  const t1 = times[hi]!;
  const frac = t1 > t0 ? (t - t0) / (t1 - t0) : 0;
  return (values[lo] ?? 0) + frac * ((values[hi] ?? 0) - (values[lo] ?? 0));
}

export function getSteadyWindowBounds(
  compiled: CompiledNetlist,
  times: readonly number[],
): { tStart: number; tEnd: number } {
  if (times.length < 4) return { tStart: 0, tEnd: times[times.length - 1] ?? 0 };
  const tEnd = times[times.length - 1]!;
  if (!compiled.isAc) return { tStart: tEnd * 0.4, tEnd };
  const period = 1 / Math.max(0.1, compiled.minAcFreq);
  const totalPeriods = tEnd / period;
  if (totalPeriods < 1.2) return { tStart: 0, tEnd };
  // Skip turn-on transient (~40% of simulation) and lock onto an exact integer number of fundamental cycles
  const maxWinFrac = totalPeriods >= 8 ? 0.6 : totalPeriods >= 4 ? 0.5 : 0.75;
  const numPeriods = Math.max(1, Math.floor((tEnd * maxWinFrac) / period));
  const tStart = Math.max(0, tEnd - numPeriods * period);
  return { tStart, tEnd };
}

function computeExactWindowStats(
  times: readonly number[],
  values: readonly number[],
  tStart: number,
  tEnd: number,
): { dc: number; acRms: number; totalRms: number; vpp: number } {
  const span = tEnd - tStart;
  if (values.length === 0 || times.length < 2 || span <= 1e-15) {
    const v0 = values[values.length - 1] ?? 0;
    return { dc: v0, acRms: 0, totalRms: Math.abs(v0), vpp: 0 };
  }

  let lo = 0;
  while (lo + 1 < times.length && times[lo + 1]! <= tStart) lo++;

  let tPrev = tStart;
  let vPrev = sampleSeriesAt(times, values, tStart);
  let intVal = 0;
  let intSq = 0;
  let minV = vPrev;
  let maxV = vPrev;

  for (let i = lo + 1; i < times.length; i++) {
    const ti = times[i]!;
    if (ti <= tStart) continue;
    const tCur = ti >= tEnd ? tEnd : ti;
    const vCur = ti >= tEnd ? sampleSeriesAt(times, values, tEnd) : (values[i] ?? 0);
    if (vCur < minV) minV = vCur;
    if (vCur > maxV) maxV = vCur;

    const dt = tCur - tPrev;
    if (dt > 0) {
      intVal += 0.5 * (vPrev + vCur) * dt;
      intSq += 0.5 * (vPrev * vPrev + vCur * vCur) * dt;
      tPrev = tCur;
      vPrev = vCur;
    }
    if (ti >= tEnd) break;
  }

  const dc = intVal / span;
  const meanSq = intSq / span;
  const totalRms = Math.sqrt(Math.max(0, meanSq));
  const acRms = Math.sqrt(Math.max(0, meanSq - dc * dc));
  return { dc, acRms, totalRms, vpp: maxV - minV };
}

function computeFourierPhasor(
  times: readonly number[],
  values: readonly number[],
  tStart: number,
  tEnd: number,
  freqHz: number,
): { re: number; im: number; magRms: number; phaseRad: number } {
  const span = tEnd - tStart;
  if (span <= 1e-15 || freqHz <= 0 || times.length < 4) {
    return { re: 0, im: 0, magRms: 0, phaseRad: 0 };
  }
  const w = 2 * Math.PI * freqHz;
  const N = 256;
  const dt = span / N;
  let sumCos = 0;
  let sumSin = 0;
  for (let k = 0; k < N; k++) {
    const t = tStart + (k + 0.5) * dt;
    const v = sampleSeriesAt(times, values, t);
    sumCos += v * Math.cos(w * t);
    sumSin += v * Math.sin(w * t);
  }
  const re = (2 / N) * sumCos;
  const im = -(2 / N) * sumSin;
  const magPeak = Math.hypot(re, im);
  return { re, im, magRms: magPeak / Math.SQRT2, phaseRad: Math.atan2(im, re) };
}

function computeThdPercent(
  times: readonly number[],
  values: readonly number[],
  tStart: number,
  tEnd: number,
  f0: number,
  acRms: number,
): number | undefined {
  if (acRms < 1e-3 || f0 <= 0) return undefined;
  const h1 = computeFourierPhasor(times, values, tStart, tEnd, f0);
  if (h1.magRms < 1e-4) return undefined;
  let harmSq = 0;
  for (let h = 2; h <= 8; h++) {
    const hk = computeFourierPhasor(times, values, tStart, tEnd, h * f0);
    harmSq += hk.magRms * hk.magRms;
  }
  return Math.min(200, (Math.sqrt(harmSq) / h1.magRms) * 100);
}

export function buildSnapshotAtTime(
  solved: SolvedSimulationData,
  components: readonly CircuitComponent[],
  simTime: number,
  scopeSamples: ScopeSample[],
): SolverSnapshot {
  const { compiled, times, netVoltages, branchCurrents } = solved;
  const tEnd = times[times.length - 1] ?? 0;
  const { tStart, tEnd: wEnd } = getSteadyWindowBounds(compiled, times);
  const hasFuseOrNoise = components.some(c => c.type === "fuse" || c.type === "noise_source");
  let tEval = 0;
  if (tEnd > 0) {
    if (compiled.isAc && !hasFuseOrNoise && wEnd > tStart + 1e-9) {
      const pSpan = wEnd - tStart;
      const offset = (((simTime - tStart) % pSpan) + pSpan) % pSpan;
      tEval = tStart + offset;
    } else if (!compiled.isAc || components.some(c => c.type === "fuse")) {
      tEval = Math.min(tEnd, Math.max(0, simTime));
    } else {
      tEval = simTime % tEnd;
    }
  }

  const curNodeVoltages: Record<string, number> = {};
  for (const [net, arr] of Object.entries(netVoltages)) {
    curNodeVoltages[net] = sampleSeriesAt(times, arr, tEval);
  }

  const componentCurrents: Record<string, number> = {};
  const componentPower: Record<string, number> = {};
  const ledBrightness: Record<string, number> = {};
  const voltmeters: MultimeterReading[] = [];
  const ammeters: AmmeterReading[] = [];
  const wattmeters: WattmeterReading[] = [];
  const freqMeters: FreqMeterReading[] = [];
  const relayStates: Record<string, boolean> = {};
  const blownFuses: Record<string, boolean> = {};

  for (const c of components) {
    const sId = compiled.compMap.get(c.id);
    if (!sId) continue;
    const label = c.params.label || c.type;

    switch (c.type) {
      case "dc_source":
      case "ac_source":
      case "pulse_source":
      case "bit_source":
      case "noise_source": {
        const iArr = branchCurrents[`v_${sId}`];
        const iInst = -sampleSeriesAt(times, iArr, tEval);
        const vp = curNodeVoltages[compiled.pinNetMap[pinKey(c.id, "pos")]!] ?? 0;
        const vn = curNodeVoltages[compiled.pinNetMap[pinKey(c.id, "neg")]!] ?? 0;
        componentCurrents[c.id] = iInst;
        componentPower[c.id] = (vp - vn) * iInst;
        break;
      }

      case "digital_mod": {
        const iArr = branchCurrents[`v_dm_${sId}`];
        const iInst = -sampleSeriesAt(times, iArr, tEval);
        const vo = curNodeVoltages[compiled.pinNetMap[pinKey(c.id, "out")]!] ?? 0;
        const vg = curNodeVoltages[compiled.pinNetMap[pinKey(c.id, "gnd")]!] ?? 0;
        componentCurrents[c.id] = iInst;
        componentPower[c.id] = (vo - vg) * iInst;
        break;
      }

      case "vco": {
        const iArr = branchCurrents[`v_vco_${sId}`];
        const iInst = -sampleSeriesAt(times, iArr, tEval);
        const vo = curNodeVoltages[compiled.pinNetMap[pinKey(c.id, "out")]!] ?? 0;
        const vg = curNodeVoltages[compiled.pinNetMap[pinKey(c.id, "gnd")]!] ?? 0;
        componentCurrents[c.id] = iInst;
        componentPower[c.id] = (vo - vg) * iInst;
        break;
      }

      case "logic_gate": {
        const iArr = branchCurrents[`v_lgo_${sId}`];
        const iInst = -sampleSeriesAt(times, iArr, tEval);
        const vo = curNodeVoltages[compiled.pinNetMap[pinKey(c.id, "out")]!] ?? 0;
        componentCurrents[c.id] = iInst;
        componentPower[c.id] = vo * iInst;
        break;
      }

      case "d_flipflop": {
        const iArr = branchCurrents[`v_dfq_${sId}`];
        const iInst = -sampleSeriesAt(times, iArr, tEval);
        const vo = curNodeVoltages[compiled.pinNetMap[pinKey(c.id, "q")]!] ?? 0;
        componentCurrents[c.id] = iInst;
        componentPower[c.id] = vo * iInst;
        break;
      }

      case "mod_source": {
        const iArr = branchCurrents[`v_ms_${sId}`];
        const iInst = -sampleSeriesAt(times, iArr, tEval);
        const vp = curNodeVoltages[compiled.pinNetMap[pinKey(c.id, "pos")]!] ?? 0;
        const vn = curNodeVoltages[compiled.pinNetMap[pinKey(c.id, "neg")]!] ?? 0;
        componentCurrents[c.id] = iInst;
        componentPower[c.id] = (vp - vn) * iInst;
        break;
      }

      case "mic": {
        const iArr = branchCurrents[`v_mic_${sId}`];
        const iInst = -sampleSeriesAt(times, iArr, tEval);
        const vp = curNodeVoltages[compiled.pinNetMap[pinKey(c.id, "pos")]!] ?? 0;
        const vn = curNodeVoltages[compiled.pinNetMap[pinKey(c.id, "neg")]!] ?? 0;
        componentCurrents[c.id] = iInst;
        componentPower[c.id] = (vp - vn) * iInst;
        break;
      }

      case "antenna": {
        const iArr = branchCurrents[`l_ant_${sId}`];
        const iInst = sampleSeriesAt(times, iArr, tEval);
        const rrad = Math.max(1, c.params.radiationR ?? 50);
        const stI = iArr ? computeExactWindowStats(times, iArr, tStart, wEnd) : { dc: 0, acRms: 0, totalRms: 0, vpp: 0 };
        componentCurrents[c.id] = iInst;
        componentPower[c.id] = stI.totalRms * stI.totalRms * rrad;
        break;
      }

      case "speaker": {
        const iArr = branchCurrents[`v_spk_${sId}`];
        const iInst = sampleSeriesAt(times, iArr, tEval);
        const na = compiled.pinNetMap[pinKey(c.id, "pos")]!;
        const nb = compiled.pinNetMap[pinKey(c.id, "neg")]!;
        const dv = (curNodeVoltages[na] ?? 0) - (curNodeVoltages[nb] ?? 0);
        componentCurrents[c.id] = iInst;
        componentPower[c.id] = Math.abs(dv * iInst);
        break;
      }

      case "rf_mixer": {
        const iArr = branchCurrents[`v_mxo_${sId}`];
        const iInst = -sampleSeriesAt(times, iArr, tEval);
        const nif = compiled.pinNetMap[pinKey(c.id, "if_out")]!;
        componentCurrents[c.id] = iInst;
        componentPower[c.id] = (curNodeVoltages[nif] ?? 0) * iInst;
        break;
      }

      case "coax_line": {
        const iArr = branchCurrents[`v_tl_${sId}`];
        componentCurrents[c.id] = sampleSeriesAt(times, iArr, tEval);
        break;
      }

      case "dc_current": {
        const i = c.params.current ?? 0.01;
        const vp = curNodeVoltages[compiled.pinNetMap[pinKey(c.id, "pos")]!] ?? 0;
        const vn = curNodeVoltages[compiled.pinNetMap[pinKey(c.id, "neg")]!] ?? 0;
        componentCurrents[c.id] = i;
        componentPower[c.id] = (vp - vn) * i;
        break;
      }

      case "resistor": {
        const na = compiled.pinNetMap[pinKey(c.id, "a")]!;
        const nb = compiled.pinNetMap[pinKey(c.id, "b")]!;
        const dv = (curNodeVoltages[na] ?? 0) - (curNodeVoltages[nb] ?? 0);
        const r = Math.max(1e-3, c.params.resistance ?? 1000);
        const isRealistic = (c.params.modelMode ?? "ideal") === "realistic";
        const i = isRealistic && (c.params.esl ?? 0) > 1e-12
          ? sampleSeriesAt(times, branchCurrents[`l_r_${sId}`], tEval)
          : dv / r;
        componentCurrents[c.id] = i;
        componentPower[c.id] = dv * i;
        break;
      }

      case "lamp": {
        const na = compiled.pinNetMap[pinKey(c.id, "a")]!;
        const nb = compiled.pinNetMap[pinKey(c.id, "b")]!;
        const dv = (curNodeVoltages[na] ?? 0) - (curNodeVoltages[nb] ?? 0);
        const vRated = Math.max(0.5, c.params.ratedVoltage ?? 12);
        const pRated = Math.max(0.05, c.params.ratedPower ?? 1.5);
        const rLamp = Math.max(1, (vRated * vRated) / pRated);
        const vaArr = netVoltages[na] ?? [0];
        const vbArr = netVoltages[nb] ?? [0];
        const diffArr = times.map((_, k) => (vaArr[k] ?? 0) - (vbArr[k] ?? 0));
        const st = computeExactWindowStats(times, diffArr, tStart, wEnd);
        const powerRms = (st.totalRms * st.totalRms) / rLamp;
        const i = dv / rLamp;
        componentCurrents[c.id] = i;
        componentPower[c.id] = powerRms;
        ledBrightness[c.id] =
          powerRms > 1e-4 ? Math.min(1, Math.max(0.14, Math.pow(powerRms / pRated, 0.45))) : 0;
        break;
      }

      case "switch":
      case "push_button": {
        const na = compiled.pinNetMap[pinKey(c.id, "a")]!;
        const nb = compiled.pinNetMap[pinKey(c.id, "b")]!;
        const dv = (curNodeVoltages[na] ?? 0) - (curNodeVoltages[nb] ?? 0);
        const closed = c.type === "push_button" ? (c.params.closed ?? false) : (c.params.closed ?? true);
        componentCurrents[c.id] = closed ? dv / 1e-3 : 0;
        break;
      }

      case "spdt_switch": {
        const nCom = compiled.pinNetMap[pinKey(c.id, "com")]!;
        const targetPin = (c.params.closed ?? true) ? "a" : "b";
        const nTarget = compiled.pinNetMap[pinKey(c.id, targetPin)]!;
        const dv = (curNodeVoltages[nCom] ?? 0) - (curNodeVoltages[nTarget] ?? 0);
        componentCurrents[c.id] = dv / 1e-3;
        break;
      }

      case "relay": {
        const vCoil = Math.abs(curNodeVoltages[`n_rla_${sId}`] ?? 0);
        const vPull = Math.max(0.5, c.params.pullInV ?? 6.0);
        const vHyst = Math.max(0.05, Math.min(vPull * 0.8, c.params.hysteresisV ?? 1.5));
        const vDrop = vPull - vHyst;
        const rlaArr = netVoltages[`n_rla_${sId}`];
        let energized = vCoil >= vPull;
        if (rlaArr && times.length > 0) {
          energized = Math.abs(rlaArr[0] ?? 0) >= vPull;
          for (let k = 1; k < times.length; k++) {
            if (times[k]! > tEval) break;
            const vk = Math.abs(rlaArr[k] ?? 0);
            if (!energized && vk >= vPull) energized = true;
            else if (energized && vk <= vDrop) energized = false;
          }
        }
        relayStates[c.id] = energized;
        const iCoil = sampleSeriesAt(times, branchCurrents[`v_rlc_${sId}`], tEval);
        componentCurrents[c.id] = iCoil;
        componentPower[c.id] = vCoil * Math.abs(iCoil);
        break;
      }

      case "fuse": {
        const iArr = branchCurrents[`v_fs_${sId}`];
        const iInst = sampleSeriesAt(times, iArr, tEval);
        componentCurrents[c.id] = iInst;
        if (c.params.fuseBlown) {
          blownFuses[c.id] = true;
        } else {
          const tripArr = netVoltages[`n_ftrip_${sId}`];
          const tripV = tripArr ? sampleSeriesAt(times, tripArr, tEval) : 0;
          blownFuses[c.id] = tripV > 0.45;
        }
        break;
      }

      case "potentiometer": {
        const na = compiled.pinNetMap[pinKey(c.id, "a")]!;
        const nw = compiled.pinNetMap[pinKey(c.id, "w")]!;
        const rTotal = Math.max(1, c.params.resistance ?? 10000);
        const alpha = Math.min(0.98, Math.max(0.02, c.params.wiper ?? 0.5));
        const dv = (curNodeVoltages[na] ?? 0) - (curNodeVoltages[nw] ?? 0);
        componentCurrents[c.id] = dv / (rTotal * alpha);
        break;
      }

      case "inductor": {
        const na = compiled.pinNetMap[pinKey(c.id, "a")]!;
        const nb = compiled.pinNetMap[pinKey(c.id, "b")]!;
        const dv = (curNodeVoltages[na] ?? 0) - (curNodeVoltages[nb] ?? 0);
        const i = sampleSeriesAt(times, branchCurrents[`l_${sId}`], tEval);
        componentCurrents[c.id] = i;
        componentPower[c.id] = dv * i;
        break;
      }

      case "crystal": {
        const iArr = branchCurrents[`l_xt_${sId}`];
        componentCurrents[c.id] = sampleSeriesAt(times, iArr, tEval);
        break;
      }

      case "capacitor": {
        const na = compiled.pinNetMap[pinKey(c.id, "a")]!;
        const nb = compiled.pinNetMap[pinKey(c.id, "b")]!;
        const dv = (curNodeVoltages[na] ?? 0) - (curNodeVoltages[nb] ?? 0);
        const i = sampleSeriesAt(times, branchCurrents[`v_cs_${sId}`], tEval);
        componentCurrents[c.id] = i;
        componentPower[c.id] = dv * i;
        break;
      }

      case "diode":
      case "schottky": {
        const na = compiled.pinNetMap[pinKey(c.id, "a")]!;
        const nk = compiled.pinNetMap[pinKey(c.id, "k")]!;
        const dv = (curNodeVoltages[na] ?? 0) - (curNodeVoltages[nk] ?? 0);
        const i = sampleSeriesAt(times, branchCurrents[`v_d_${sId}`], tEval);
        componentCurrents[c.id] = i;
        componentPower[c.id] = dv * i;
        break;
      }

      case "zener": {
        const na = compiled.pinNetMap[pinKey(c.id, "a")]!;
        const nk = compiled.pinNetMap[pinKey(c.id, "k")]!;
        const dv = (curNodeVoltages[na] ?? 0) - (curNodeVoltages[nk] ?? 0);
        const i = sampleSeriesAt(times, branchCurrents[`v_z_${sId}`], tEval);
        componentCurrents[c.id] = i;
        componentPower[c.id] = dv * i;
        break;
      }

      case "varactor": {
        const iArr = branchCurrents[`v_dv_${sId}`];
        componentCurrents[c.id] = sampleSeriesAt(times, iArr, tEval);
        break;
      }

      case "led": {
        const iArr = branchCurrents[`v_led_${sId}`];
        const iInst = sampleSeriesAt(times, iArr, tEval);
        const na = compiled.pinNetMap[pinKey(c.id, "a")]!;
        const nk = compiled.pinNetMap[pinKey(c.id, "k")]!;
        const dv = (curNodeVoltages[na] ?? 0) - (curNodeVoltages[nk] ?? 0);
        componentCurrents[c.id] = iInst;
        componentPower[c.id] = dv * iInst;
        ledBrightness[c.id] = iInst > 2e-4 ? Math.min(1, Math.pow(iInst / 0.015, 0.65)) : 0;
        break;
      }

      case "transformer": {
        const iArr = branchCurrents[`l_ts_${sId}`];
        componentCurrents[c.id] = sampleSeriesAt(times, iArr, tEval);
        break;
      }

      case "ct_transformer": {
        const iArr = branchCurrents[`l_cts1_${sId}`];
        componentCurrents[c.id] = sampleSeriesAt(times, iArr, tEval);
        break;
      }

      case "voltmeter": {
        const pWired = (compiled.pinWireCounts[pinKey(c.id, "pos")] ?? 0) > 0;
        const nWired = (compiled.pinWireCounts[pinKey(c.id, "neg")] ?? 0) > 0;
        const connected = pWired && nWired;
        if (!connected) {
          voltmeters.push({ componentId: c.id, label, vInst: 0, vDc: 0, vAcRms: 0, vTotalRms: 0, vpp: 0, connected: false });
          break;
        }
        const np = compiled.pinNetMap[pinKey(c.id, "pos")]!;
        const nm = compiled.pinNetMap[pinKey(c.id, "neg")]!;
        const va = netVoltages[np] ?? [0];
        const vb = netVoltages[nm] ?? [0];
        const diffArr = times.map((_, k) => (va[k] ?? 0) - (vb[k] ?? 0));
        const st = computeExactWindowStats(times, diffArr, tStart, wEnd);
        const thd = compiled.isAc
          ? computeThdPercent(times, diffArr, tStart, wEnd, compiled.minAcFreq, st.acRms)
          : undefined;
        voltmeters.push({
          componentId: c.id,
          label,
          vInst: (curNodeVoltages[np] ?? 0) - (curNodeVoltages[nm] ?? 0),
          vDc: st.dc,
          vAcRms: st.acRms,
          vTotalRms: st.totalRms,
          vpp: st.vpp,
          thdPercent: thd,
          connected: true,
        });
        break;
      }

      case "ammeter": {
        const inW = (compiled.pinWireCounts[pinKey(c.id, "in")] ?? 0) > 0;
        const outW = (compiled.pinWireCounts[pinKey(c.id, "out")] ?? 0) > 0;
        const connected = inW && outW;
        const iArr = branchCurrents[`v_amm_${sId}`] ?? [0];
        const iInst = connected ? sampleSeriesAt(times, iArr, tEval) : 0;
        const st = connected
          ? computeExactWindowStats(times, iArr, tStart, wEnd)
          : { dc: 0, acRms: 0, totalRms: 0, vpp: 0 };
        componentCurrents[c.id] = iInst;
        ammeters.push({
          componentId: c.id,
          label,
          iInst,
          iDc: st.dc,
          iRms: st.totalRms,
          polarity: Math.abs(iInst) < 1e-6 ? "zero" : iInst > 0 ? "forward" : "reverse",
          connected,
        });
        break;
      }

      case "wattmeter": {
        const iWired = (compiled.pinWireCounts[pinKey(c.id, "i_in")] ?? 0) > 0 && (compiled.pinWireCounts[pinKey(c.id, "i_out")] ?? 0) > 0;
        const vWired = (compiled.pinWireCounts[pinKey(c.id, "v_pos")] ?? 0) > 0 && (compiled.pinWireCounts[pinKey(c.id, "v_neg")] ?? 0) > 0;
        const connected = iWired && vWired;
        if (!connected) {
          wattmeters.push({
            componentId: c.id,
            label,
            pInst: 0,
            pReal: 0,
            qReactive: 0,
            sApparent: 0,
            powerFactor: 1,
            phaseDeg: 0,
            vRms: 0,
            iRms: 0,
            connected: false,
          });
          break;
        }
        const nVp = compiled.pinNetMap[pinKey(c.id, "v_pos")]!;
        const nVm = compiled.pinNetMap[pinKey(c.id, "v_neg")]!;
        const va = netVoltages[nVp] ?? [0];
        const vb = netVoltages[nVm] ?? [0];
        const iArr = branchCurrents[`v_wat_${sId}`] ?? [0];
        const vArr = times.map((_, k) => (va[k] ?? 0) - (vb[k] ?? 0));
        const pArr = times.map((_, k) => (vArr[k] ?? 0) * (iArr[k] ?? 0));

        const vSt = computeExactWindowStats(times, vArr, tStart, wEnd);
        const iSt = computeExactWindowStats(times, iArr, tStart, wEnd);
        const pSt = computeExactWindowStats(times, pArr, tStart, wEnd);
        const vInst = (curNodeVoltages[nVp] ?? 0) - (curNodeVoltages[nVm] ?? 0);
        const iInst = sampleSeriesAt(times, iArr, tEval);
        componentCurrents[c.id] = iInst;
        const sApp = vSt.totalRms * iSt.totalRms;
        const pf = sApp > 1e-9 ? Math.min(1, Math.abs(pSt.dc) / sApp) : 1;

        let phaseDeg = (Math.acos(Math.max(-1, Math.min(1, pf))) * 180) / Math.PI;
        let qSign = 1;
        if (compiled.isAc && vSt.acRms > 1e-4 && iSt.acRms > 1e-6) {
          const vp1 = computeFourierPhasor(times, vArr, tStart, wEnd, compiled.minAcFreq);
          const ip1 = computeFourierPhasor(times, iArr, tStart, wEnd, compiled.minAcFreq);
          let dPhi = vp1.phaseRad - ip1.phaseRad;
          while (dPhi > Math.PI) dPhi -= 2 * Math.PI;
          while (dPhi < -Math.PI) dPhi += 2 * Math.PI;
          phaseDeg = (dPhi * 180) / Math.PI;
          qSign = dPhi >= 0 ? 1 : -1;
        }
        const qReactive = qSign * Math.sqrt(Math.max(0, sApp * sApp - pSt.dc * pSt.dc));

        wattmeters.push({
          componentId: c.id,
          label,
          pInst: vInst * iInst,
          pReal: pSt.dc,
          qReactive,
          sApparent: sApp,
          powerFactor: pf,
          phaseDeg,
          vRms: vSt.totalRms,
          iRms: iSt.totalRms,
          connected: true,
        });
        break;
      }

      case "freq_meter": {
        const pWired = (compiled.pinWireCounts[pinKey(c.id, "pos")] ?? 0) > 0;
        const nWired = (compiled.pinWireCounts[pinKey(c.id, "neg")] ?? 0) > 0;
        const connected = pWired && nWired;
        if (!connected) {
          freqMeters.push({
            componentId: c.id,
            label,
            freqHz: null,
            zeroCrossHz: null,
            fftPeakHz: null,
            periodSec: null,
            dutyPercent: null,
            vpp: 0,
            connected: false,
          });
          break;
        }
        const np = compiled.pinNetMap[pinKey(c.id, "pos")]!;
        const nm = compiled.pinNetMap[pinKey(c.id, "neg")]!;
        const va = netVoltages[np] ?? [0];
        const vb = netVoltages[nm] ?? [0];
        const diffArr = times.map((_, k) => (va[k] ?? 0) - (vb[k] ?? 0));
        const st = computeExactWindowStats(times, diffArr, tStart, wEnd);

        let minV = Infinity;
        let maxV = -Infinity;
        const winT: number[] = [];
        const winV: number[] = [];
        for (let k = 0; k < times.length; k++) {
          const tk = times[k]!;
          if (tk < tStart || tk > wEnd) continue;
          const vk = diffArr[k] ?? 0;
          if (vk < minV) minV = vk;
          if (vk > maxV) maxV = vk;
          winT.push(tk);
          winV.push(vk);
        }

        const vpp = Number.isFinite(maxV - minV) ? maxV - minV : st.vpp;
        let zeroCrossHz: number | null = null;
        let dutyPercent: number | null = null;

        if (winT.length >= 6 && vpp > 0.02) {
          const mid = 0.5 * (minV + maxV);
          const hyst = 0.08 * vpp;
          const rises: number[] = [];
          const falls: number[] = [];
          let state: "low" | "high" = winV[0]! >= mid ? "high" : "low";
          for (let k = 1; k < winT.length; k++) {
            const v0 = winV[k - 1]!;
            const v1 = winV[k]!;
            const t0 = winT[k - 1]!;
            const t1 = winT[k]!;
            if (state === "low" && v1 > mid + hyst) {
              const frac = v1 !== v0 ? (mid - v0) / (v1 - v0) : 0.5;
              rises.push(t0 + Math.max(0, Math.min(1, frac)) * (t1 - t0));
              state = "high";
            } else if (state === "high" && v1 < mid - hyst) {
              const frac = v1 !== v0 ? (mid - v0) / (v1 - v0) : 0.5;
              falls.push(t0 + Math.max(0, Math.min(1, frac)) * (t1 - t0));
              state = "low";
            }
          }
          if (rises.length >= 2) {
            const totalDt = rises[rises.length - 1]! - rises[0]!;
            if (totalDt > 1e-12) {
              zeroCrossHz = (rises.length - 1) / totalDt;
            }
            const periods: number[] = [];
            const highs: number[] = [];
            for (let r = 0; r + 1 < rises.length; r++) {
              const tStartC = rises[r]!;
              const tEndC = rises[r + 1]!;
              periods.push(tEndC - tStartC);
              const fEdge = falls.find(ft => ft > tStartC && ft < tEndC);
              if (fEdge !== undefined) highs.push(fEdge - tStartC);
            }
            if (periods.length > 0 && highs.length === periods.length) {
              const sumP = periods.reduce((a, b) => a + b, 0);
              const sumH = highs.reduce((a, b) => a + b, 0);
              if (sumP > 0) dutyPercent = Math.max(1, Math.min(99, (sumH / sumP) * 100));
            }
          }
        }

        const spec = vpp > 0.02 ? computeTransientSpectrum(times, { probe: diffArr }, "probe", "hann", { tStart, tEnd: wEnd }) : null;
        const fftPeakHz = spec?.peakFftFreqHz ?? null;
        const freqHz = zeroCrossHz ?? fftPeakHz;
        freqMeters.push({
          componentId: c.id,
          label,
          freqHz,
          zeroCrossHz,
          fftPeakHz,
          periodSec: freqHz && freqHz > 0 ? 1 / freqHz : null,
          dutyPercent,
          vpp,
          connected: true,
        });
        break;
      }
    }
  }

  const diagnostics: TopologyDiagnostic[] = [...compiled.diagnostics];
  for (const err of solved.ngspiceErrors) {
    diagnostics.push({ severity: "error", code: "ngspice.error", message: err });
  }

  return {
    simTime,
    nodeVoltages: curNodeVoltages,
    pinNetMap: compiled.pinNetMap,
    componentCurrents,
    componentPower,
    ledBrightness,
    voltmeters,
    ammeters,
    wattmeters,
    freqMeters,
    relayStates,
    blownFuses,
    hasOscilloscope: Boolean(compiled.oscilloscope),
    scopeSamples,
    diagnostics,
    netCount: compiled.netCount,
    singular: solved.singular,
  };
}

export interface CompiledAcNetlist {
  canAnalyzeAc: boolean;
  netlist: string;
  refSourceId: string | null;
  refNet: string | null;
  pinNetMap: Record<string, string>;
  error?: string;
}

export function compileCircuitToAcSpice(
  components: readonly CircuitComponent[],
  wires: readonly CircuitWire[],
  preferredSourceId?: string | null,
): CompiledAcNetlist {
  const base = compileCircuitToSpice(components, wires);
  if (!base.canSimulate) {
    return {
      canAnalyzeAc: false,
      netlist: "",
      refSourceId: null,
      refNet: null,
      pinNetMap: base.pinNetMap,
      error: base.diagnostics[0]?.message ?? "Circuit cannot be simulated for AC sweep.",
    };
  }

  const vSources = components.filter(
    c =>
      c.type === "ac_source" ||
      c.type === "pulse_source" ||
      c.type === "bit_source" ||
      c.type === "mod_source" ||
      c.type === "digital_mod" ||
      c.type === "vco" ||
      c.type === "mic" ||
      c.type === "noise_source" ||
      c.type === "dc_source",
  );
  const chosenSource =
    (preferredSourceId ? vSources.find(c => c.id === preferredSourceId) : undefined) ??
    vSources.find(c => c.type === "ac_source") ??
    vSources.find(c => c.type === "mod_source") ??
    vSources.find(c => c.type === "digital_mod") ??
    vSources.find(c => c.type === "vco") ??
    vSources.find(c => c.type === "mic") ??
    vSources.find(c => c.type === "noise_source") ??
    vSources.find(c => c.type === "pulse_source") ??
    vSources.find(c => c.type === "bit_source") ??
    vSources[0];

  if (!chosenSource) {
    return {
      canAnalyzeAc: false,
      netlist: "",
      refSourceId: null,
      refNet: null,
      pinNetMap: base.pinNetMap,
      error: "Add a voltage source (AC, AM/FM/PM, Bit Stream, VCO, Mic, Noise, Pulse, or DC) to run AC Bode sweep.",
    };
  }

  const chosenSpiceIdx = base.compMap.get(chosenSource.id);
  const srcIndexByName = new Map<string, CircuitComponent>();
  for (const c of vSources) {
    const idx = base.compMap.get(c.id);
    if (idx !== undefined) {
      srcIndexByName.set(`V_${idx}`, c);
      srcIndexByName.set(`V_ms_${idx}`, c);
      srcIndexByName.set(`V_mic_${idx}`, c);
      srcIndexByName.set(`V_dm_${idx}`, c);
      srcIndexByName.set(`V_vco_${idx}`, c);
    }
  }

  const outLines: string[] = [];
  for (const rawLine of base.netlist.split("\n")) {
    const trimmed = rawLine.trim();
    if (trimmed.startsWith(".tran") || trimmed === ".end") continue;

    if (trimmed.startsWith("B_dmp_") || trimmed.startsWith("B_vcop_")) {
      const sp = trimmed.split(/\s+/);
      const nA = sp[1]!;
      const nB = sp[2]!;
      outLines.push(`I_ac0_${outLines.length} ${nA} ${nB} DC 0`);
      continue;
    }

    if (
      trimmed.startsWith("B_mod_") ||
      trimmed.startsWith("B_mic_") ||
      trimmed.startsWith("B_dm_") ||
      trimmed.startsWith("B_vco_")
    ) {
      const sp = trimmed.split(/\s+/);
      const nA = sp[1]!;
      const nB = sp[2]!;
      const sSuffix = sp[0]!.split("_").slice(2).join("_");
      const dcSrc = vSources.find(c => base.compMap.get(c.id) === sSuffix);
      const dcOff = dcSrc?.params.dcOffset ?? 0;
      outLines.push(`V_b0_${sSuffix} ${nA} ${nB} DC ${dcOff}`);
      continue;
    }

    if (trimmed.startsWith("V_")) {
      const sp = trimmed.split(/\s+/);
      const vName = sp[0]!;
      const comp = srcIndexByName.get(vName);
      if (comp) {
        const nA = sp[1]!;
        const nB = sp[2]!;
        const dcOff =
          comp.type === "dc_source"
            ? (comp.params.voltage ?? 9)
            : comp.type === "pulse_source" || comp.type === "bit_source"
              ? 0.5 * ((comp.params.voltage ?? 5) + (comp.params.vLow ?? 0))
              : vName.startsWith("V_ms_") ||
                  vName.startsWith("V_mic_") ||
                  vName.startsWith("V_dm_") ||
                  vName.startsWith("V_vco_")
                ? 0
                : (comp.params.dcOffset ?? 0);
        const acSpec = base.compMap.get(comp.id) === chosenSpiceIdx ? "AC 1 0" : "AC 0";
        outLines.push(`${vName} ${nA} ${nB} DC ${dcOff} ${acSpec}`);
        continue;
      }
    }
    outLines.push(rawLine);
  }

  const acLowHz = base.isAc && base.minAcFreq > 0
    ? Math.max(0.1, Math.min(1, Math.pow(10, Math.floor(Math.log10(base.minAcFreq)) - 2)))
    : 1;
  const acHighHz = base.isAc && base.maxAcFreq > 0
    ? Math.min(1e9, Math.max(1e6, Math.pow(10, Math.ceil(Math.log10(base.maxAcFreq)) + 2)))
    : 1e6;
  outLines.push(`.ac dec 120 ${acLowHz} ${acHighHz}`);
  outLines.push(".end");

  const refNet = base.pinNetMap[pinKey(chosenSource.id, "pos")] ?? null;
  return {
    canAnalyzeAc: true,
    netlist: outLines.join("\n"),
    refSourceId: chosenSource.id,
    refNet,
    pinNetMap: base.pinNetMap,
  };
}

export function extractAcBodeMetrics(
  res: ResultType,
  probeNet: string,
  refNet: string | null,
): {
  bode: AcBodePoint[];
  dcGainDb: number | null;
  f3dbHz: number | null;
  peakBodeFreqHz: number | null;
  peakBodeDb: number | null;
  error?: string;
} {
  const freqVar = res.data.find(d => d.name.toLowerCase() === "frequency");
  if (!freqVar || res.dataType !== "complex" || res.numPoints === 0) {
    return {
      bode: [],
      dcGainDb: null,
      f3dbHz: null,
      peakBodeFreqHz: null,
      peakBodeDb: null,
      error: "AC frequency sweep produced no complex results.",
    };
  }

  const probeVar =
    probeNet === "0"
      ? null
      : res.data.find(d => d.name.toLowerCase() === `v(${probeNet.toLowerCase()})`);
  const refVar =
    !refNet || refNet === "0"
      ? null
      : res.data.find(d => d.name.toLowerCase() === `v(${refNet.toLowerCase()})`);

  if (!probeVar && probeNet !== "0") {
    return {
      bode: [],
      dcGainDb: null,
      f3dbHz: null,
      peakBodeFreqHz: null,
      peakBodeDb: null,
      error: `Selected node "${probeNet}" not found in AC sweep.`,
    };
  }

  const freqs = freqVar.values as Array<{ real: number; img: number }>;
  const pVals = probeVar ? (probeVar.values as Array<{ real: number; img: number }>) : null;
  const rVals = refVar ? (refVar.values as Array<{ real: number; img: number }>) : null;

  const bode: AcBodePoint[] = [];
  let prevPhase = 0;
  let hasPrev = false;

  for (let i = 0; i < freqs.length; i++) {
    const f = freqs[i]?.real ?? 0;
    if (f <= 0) continue;
    const pRe = pVals ? (pVals[i]?.real ?? 0) : 0;
    const pIm = pVals ? (pVals[i]?.img ?? 0) : 0;

    let hRe = pRe;
    let hIm = pIm;
    if (rVals) {
      const rRe = rVals[i]?.real ?? 1;
      const rIm = rVals[i]?.img ?? 0;
      const denom = rRe * rRe + rIm * rIm;
      if (denom > 1e-18) {
        hRe = (pRe * rRe + pIm * rIm) / denom;
        hIm = (pIm * rRe - pRe * rIm) / denom;
      }
    }

    const mag = Math.hypot(hRe, hIm);
    const magDb = 20 * Math.log10(Math.max(1e-7, mag));
    let phaseDeg = (Math.atan2(hIm, hRe) * 180) / Math.PI;
    if (hasPrev) {
      while (phaseDeg - prevPhase > 180) phaseDeg -= 360;
      while (phaseDeg - prevPhase < -180) phaseDeg += 360;
    }
    prevPhase = phaseDeg;
    hasPrev = true;
    bode.push({ freq: f, magDb, phaseDeg });
  }

  if (bode.length === 0) {
    return {
      bode: [],
      dcGainDb: null,
      f3dbHz: null,
      peakBodeFreqHz: null,
      peakBodeDb: null,
    };
  }

  const dcGainDb = bode[0]!.magDb;
  let peakIdx = 0;
  for (let i = 1; i < bode.length; i++) {
    if (bode[i]!.magDb > bode[peakIdx]!.magDb) peakIdx = i;
  }
  const peakBodeDb = bode[peakIdx]!.magDb;
  const peakBodeFreqHz = bode[peakIdx]!.freq;

  // Estimate -3 dB cutoff relative to peak passband gain
  const targetDb = peakBodeDb - 3.0103;
  let f3dbHz: number | null = null;
  for (let i = 1; i < bode.length; i++) {
    const a = bode[i - 1]!;
    const b = bode[i]!;
    if ((a.magDb >= targetDb && b.magDb <= targetDb) || (a.magDb <= targetDb && b.magDb >= targetDb)) {
      const dDb = b.magDb - a.magDb;
      const t = Math.abs(dDb) > 1e-9 ? (targetDb - a.magDb) / dDb : 0;
      const logF = Math.log10(a.freq) + t * (Math.log10(b.freq) - Math.log10(a.freq));
      f3dbHz = Math.pow(10, logF);
      break;
    }
  }

  return {
    bode,
    dcGainDb,
    f3dbHz,
    peakBodeFreqHz,
    peakBodeDb,
  };
}

function runRadix2Fft(re: Float64Array, im: Float64Array) {
  const N = re.length;
  for (let i = 1, j = 0; i < N; i++) {
    let bit = N >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const tr = re[i]!;
      re[i] = re[j]!;
      re[j] = tr;
    }
  }

  for (let len = 2; len <= N; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wLenRe = Math.cos(ang);
    const wLenIm = Math.sin(ang);
    for (let i = 0; i < N; i += len) {
      let wRe = 1;
      let wIm = 0;
      const half = len >> 1;
      for (let j = 0; j < half; j++) {
        const uRe = re[i + j]!;
        const uIm = im[i + j]!;
        const vRe = re[i + j + half]! * wRe - im[i + j + half]! * wIm;
        const vIm = re[i + j + half]! * wIm + im[i + j + half]! * wRe;
        re[i + j] = uRe + vRe;
        im[i + j] = uIm + vIm;
        re[i + j + half] = uRe - vRe;
        im[i + j + half] = uIm - vIm;
        const nxtRe = wRe * wLenRe - wIm * wLenIm;
        wIm = wRe * wLenIm + wIm * wLenRe;
        wRe = nxtRe;
      }
    }
  }
}

export interface TransientSpectrumOptions {
  isPeriodicSteady?: boolean;
  maxSignalFreqHz?: number;
}

export function computeTransientSpectrum(
  times: readonly number[],
  netVoltages: Readonly<Record<string, number[]>>,
  probeNet: string,
  windowFunc: "hann" | "blackman" | "flattop" | "rect" = "hann",
  steadyBounds?: { tStart: number; tEnd: number },
  options?: TransientSpectrumOptions,
): {
  fftBins: FftBinPoint[];
  nyquistHz: number;
  peakFftFreqHz: number | null;
  peakFftDbv: number | null;
  noiseFloorDbv: number | null;
  snrDb: number | null;
  sinadDb: number | null;
  sfdrDb: number | null;
  enob: number | null;
  thdPercent: number | null;
  harmonics: HarmonicEntry[];
  windowFunction: "hann" | "blackman" | "flattop" | "rect";
} {
  const arr = netVoltages[probeNet];
  if (!arr || arr.length < 16 || times.length < 16) {
    return {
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
      windowFunction: windowFunc,
    };
  }

  const rawStart = times[0]!;
  const rawEnd = times[times.length - 1]!;
  const rawSpan = rawEnd - rawStart;
  const tStart = steadyBounds
    ? Math.max(rawStart, steadyBounds.tStart)
    : rawSpan > 0.002
      ? rawStart + rawSpan * 0.35
      : rawStart;
  const tEnd = steadyBounds ? Math.min(rawEnd, steadyBounds.tEnd) : rawEnd;
  const baseSpan = tEnd - tStart;
  if (baseSpan <= 1e-12) {
    return {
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
      windowFunction: windowFunc,
    };
  }

  const isPeriodic = Boolean(options?.isPeriodicSteady);
  const N = isPeriodic ? 4096 : 2048;
  const zeroPad = 4;
  const Nfft = N * zeroPad;

  let effSpan = baseSpan;
  if (isPeriodic) {
    const fsDesired =
      options?.maxSignalFreqHz && options.maxSignalFreqHz > 0
        ? Math.max(4000, Math.min(300000, options.maxSignalFreqHz * 12))
        : Math.max(4000, Math.min(250000, N / baseSpan));
    const targetDur = N / fsDesired;
    const repeats = Math.max(1, Math.min(24, Math.round(targetDur / baseSpan)));
    effSpan = baseSpan * repeats;
  }

  const dt = effSpan / N;
  const fs = 1 / dt;
  const dfPhys = fs / N;
  const dfPlot = fs / Nfft;

  const rawSamples = new Float64Array(N);
  let mean = 0;
  for (let i = 0; i < N; i++) {
    const tSample = isPeriodic
      ? tStart + (((i * dt) % baseSpan) + baseSpan) % baseSpan
      : tStart + i * dt;
    const v = sampleSeriesAt(times, arr, tSample);
    rawSamples[i] = v;
    mean += v;
  }
  mean /= N;

  // Apply chosen window once to produce clean windowed time record
  const windowed = new Float64Array(N);
  let cohGain = 0.5;
  let enbwFactor = 1.5;
  for (let i = 0; i < N; i++) {
    const frac = i / (N - 1);
    let w = 1;
    if (windowFunc === "hann") {
      w = 0.5 * (1 - Math.cos(2 * Math.PI * frac));
      cohGain = 0.5;
      enbwFactor = 1.5;
    } else if (windowFunc === "blackman") {
      w =
        0.35875 -
        0.48829 * Math.cos(2 * Math.PI * frac) +
        0.14128 * Math.cos(4 * Math.PI * frac) -
        0.01168 * Math.cos(6 * Math.PI * frac);
      cohGain = 0.35875;
      enbwFactor = 2.004;
    } else if (windowFunc === "flattop") {
      w =
        0.21557895 -
        0.41663158 * Math.cos(2 * Math.PI * frac) +
        0.277263158 * Math.cos(4 * Math.PI * frac) -
        0.083578947 * Math.cos(6 * Math.PI * frac) +
        0.006947368 * Math.cos(8 * Math.PI * frac);
      cohGain = 0.21557895;
      enbwFactor = 3.77;
    } else {
      w = 1;
      cohGain = 1.0;
      enbwFactor = 1.0;
    }
    windowed[i] = (rawSamples[i]! - mean) * w;
  }

  // 1) Un-padded N-point FFT for exact SNR / SINAD / THD / Harmonics metrics
  const reMetric = new Float64Array(windowed);
  const imMetric = new Float64Array(N);
  runRadix2Fft(reMetric, imMetric);

  const bins = N / 2;
  const scaleRms = 2 / (N * cohGain * Math.SQRT2);
  const enbw = enbwFactor * dfPhys;
  const magLin = new Float64Array(bins);
  const metricDbv: number[] = [];

  let peakBin = 1;
  let peakLin = 0;
  for (let k = 0; k < bins; k++) {
    const vRms = Math.hypot(reMetric[k]!, imMetric[k]!) * (k === 0 ? 1 / (N * cohGain) : scaleRms);
    magLin[k] = vRms;
    if (k >= 1) {
      metricDbv.push(20 * Math.log10(Math.max(1e-5, vRms)));
      if (vRms > peakLin) {
        peakLin = vRms;
        peakBin = k;
      }
    }
  }

  let peakFftFreqHz: number | null = null;
  let peakFftDbv: number | null = null;
  if (peakLin > 1e-5) {
    const a = peakBin > 1 ? magLin[peakBin - 1]! : magLin[peakBin]!;
    const b = magLin[peakBin]!;
    const c = peakBin + 1 < bins ? magLin[peakBin + 1]! : magLin[peakBin]!;
    const denom = a - 2 * b + c;
    const delta = Math.abs(denom) > 1e-12 ? Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / denom)) : 0;
    peakFftFreqHz = (peakBin + delta) * dfPhys;
    const interpLin = b - 0.25 * (a - c) * delta;
    peakFftDbv = 20 * Math.log10(Math.max(1e-5, interpLin));
  }

  metricDbv.sort((x, y) => x - y);
  const noiseFloorDbv = metricDbv.length > 0 ? metricDbv[Math.floor(metricDbv.length * 0.5)]! : null;

  let snrDb: number | null = null;
  let sinadDb: number | null = null;
  let sfdrDb: number | null = null;
  let enob: number | null = null;
  let thdPercent: number | null = null;
  const harmonics: HarmonicEntry[] = [];

  if (peakFftFreqHz && peakLin > 1e-4) {
    let sigPow = 0;
    let totalPow = 0;
    let maxSpurLin = 0;

    for (let k = 1; k < bins; k++) {
      const p = magLin[k]! * magLin[k]!;
      totalPow += p;
      if (Math.abs(k - peakBin) <= 2) {
        sigPow += p;
      } else if (magLin[k]! > maxSpurLin) {
        maxSpurLin = magLin[k]!;
      }
    }

    const fundDb = 20 * Math.log10(Math.max(1e-7, peakLin));
    let harmSq = 0;
    for (let order = 1; order <= 5; order++) {
      const targetBin = Math.round((peakFftFreqHz * order) / dfPhys);
      if (targetBin >= bins) break;
      let bestBin = targetBin;
      for (let off = -1; off <= 1; off++) {
        const cand = targetBin + off;
        if (cand >= 1 && cand < bins && magLin[cand]! > magLin[bestBin]!) bestBin = cand;
      }
      const vH = magLin[bestBin]!;
      const dbH = 20 * Math.log10(Math.max(1e-7, vH));
      harmonics.push({
        order,
        freqHz: bestBin * dfPhys,
        vRms: vH,
        magDbv: dbH,
        relDb: dbH - fundDb,
      });
      if (order >= 2) harmSq += vH * vH;
    }

    const noisePow = Math.max(1e-16, totalPow - sigPow - harmSq);
    snrDb = 10 * Math.log10(sigPow / noisePow);

    const distPlusNoise = Math.max(1e-16, totalPow - sigPow);
    sinadDb = 10 * Math.log10((sigPow + distPlusNoise) / distPlusNoise);
    enob = Math.max(0, Math.min(24, (sinadDb - 1.76) / 6.02));

    if (maxSpurLin > 1e-7) {
      sfdrDb = fundDb - 20 * Math.log10(maxSpurLin);
    }

    thdPercent = Math.min(200, (Math.sqrt(harmSq) / peakLin) * 100);
  }

  // 2) 4x Zero-padded Nfft pass for ultra-smooth interpolated plotted spectrum bins
  const rePlot = new Float64Array(Nfft);
  const imPlot = new Float64Array(Nfft);
  rePlot.set(windowed);
  runRadix2Fft(rePlot, imPlot);

  const plotBinsCount = Nfft / 2;
  const fftBins: FftBinPoint[] = new Array(plotBinsCount);
  for (let k = 0; k < plotBinsCount; k++) {
    const vRms = Math.hypot(rePlot[k]!, imPlot[k]!) * (k === 0 ? 1 / (N * cohGain) : scaleRms);
    const magDbv = 20 * Math.log10(Math.max(1e-5, vRms));
    const psdDbvHz = 10 * Math.log10(Math.max(1e-12, (vRms * vRms) / Math.max(1e-6, enbw)));
    fftBins[k] = { freq: k * dfPlot, magDbv, psdDbvHz };
  }

  return {
    fftBins,
    nyquistHz: fs * 0.5,
    peakFftFreqHz,
    peakFftDbv,
    noiseFloorDbv,
    snrDb,
    sinadDb,
    sfdrDb,
    enob,
    thdPercent,
    harmonics,
    windowFunction: windowFunc,
  };
}

