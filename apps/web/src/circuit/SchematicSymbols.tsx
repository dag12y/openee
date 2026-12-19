import type { ComponentParams, ComponentType, LedColor } from "./types";

const LED_HEX: Record<LedColor, string> = {
  red: "#ef4444",
  amber: "#f59e0b",
  green: "#10b981",
  blue: "#3b82f6",
  white: "#f8fafc",
};

export interface SymbolSimState {
  relayEnergized?: boolean | undefined;
  fuseBlown?: boolean | undefined;
  radiating?: boolean | undefined;
  micActive?: boolean | undefined;
}

interface SchematicSymbolProps {
  type: ComponentType;
  params?: ComponentParams;
  ledGlow?: number;
  simState?: SymbolSimState;
  onToggleSwitch?: () => void;
  interactive?: boolean;
}

export function SchematicSymbol({
  type,
  params = {},
  ledGlow = 0,
  simState,
  onToggleSwitch,
  interactive = false,
}: SchematicSymbolProps) {
  switch (type) {
    case "dc_source":
      return (
        <g className="cs-sym">
          <line x1={0} y1={-40} x2={0} y2={-8} className="cs-stroke" />
          <line x1={-16} y1={-8} x2={16} y2={-8} className="cs-stroke-thick" />
          <line x1={-8} y1={2} x2={8} y2={2} className="cs-stroke-thick" />
          <line x1={0} y1={2} x2={0} y2={40} className="cs-stroke" />
          <text x={11} y={-15} className="cs-pin-sign">+</text>
          <text x={11} y={16} className="cs-pin-sign">−</text>
        </g>
      );

    case "ac_source":
      return (
        <g className="cs-sym">
          <line x1={0} y1={-40} x2={0} y2={-20} className="cs-stroke" />
          <circle cx={0} cy={0} r={20} className="cs-fill-panel cs-stroke" />
          <path d="M -11 0 Q -5.5 -10 0 0 T 11 0" fill="none" className="cs-stroke-accent" />
          <line x1={0} y1={20} x2={0} y2={40} className="cs-stroke" />
          <text x={13} y={-24} className="cs-pin-sign">+</text>
        </g>
      );

    case "pulse_source": {
      const wf = params.waveform ?? "square";
      const duty = Math.min(0.9, Math.max(0.1, params.dutyCycle ?? 0.5));
      const splitX = Math.round((-11 + duty * 22) * 10) / 10;
      const pulseStart = -8;
      const pulseEnd = Math.round((-8 + duty * 16) * 10) / 10;
      const pathD =
        wf === "triangle"
          ? "M -12 5 L -6 -7 L 0 5 L 6 -7 L 12 5"
          : wf === "sawtooth"
            ? "M -12 6 L -1 -6 L -1 6 L 10 -6 L 10 6"
            : wf === "pulse"
              ? `M -13 5 L ${pulseStart} 5 L ${pulseStart} -6 L ${pulseEnd} -6 L ${pulseEnd} 5 L 13 5`
              : `M -11 5 L -11 -6 L ${splitX} -6 L ${splitX} 5 L 11 5 L 11 -6`;
      return (
        <g className="cs-sym" data-waveform={wf}>
          <line x1={0} y1={-40} x2={0} y2={-20} className="cs-stroke" />
          <circle cx={0} cy={0} r={20} className="cs-fill-panel cs-stroke" />
          <path d={pathD} fill="none" className="cs-stroke-accent" data-waveform={wf} />
          <line x1={0} y1={20} x2={0} y2={40} className="cs-stroke" />
          <text x={13} y={-24} className="cs-pin-sign">+</text>
        </g>
      );
    }

    case "mod_source": {
      const mt = params.modType ?? "am";
      const isAm = mt === "am" || mt === "am_sc";
      const badge = mt === "am_sc" ? "DSB" : mt.toUpperCase();
      const waveD = isAm
        ? mt === "am_sc"
          ? "M -13 0 Q -10 -7 -7 0 Q -4 3 -2 0 Q 0 -1 2 0 Q 4 3 7 0 Q 10 -7 13 0"
          : "M -13 0 Q -10.5 -3 -8 0 Q -5 9 -2.5 0 Q 0 -11 2.5 0 Q 5 9 8 0 Q 10.5 -3 13 0"
        : "M -13 0 Q -10.5 -7 -8 0 Q -5.5 7 -3 0 Q -1.2 -7 0.5 0 Q 2.2 7 4 0 Q 6.5 -7 9 0 Q 11 5 13 0";
      return (
        <g className="cs-sym" data-modtype={mt}>
          <line x1={0} y1={-40} x2={0} y2={-20} className="cs-stroke" />
          <circle cx={0} cy={0} r={20} className="cs-fill-panel cs-stroke" />
          <path d={waveD} fill="none" className="cs-stroke-accent" />
          <text x={0} y={14} textAnchor="middle" className="cs-sym-mini">{badge}</text>
          <line x1={0} y1={20} x2={0} y2={40} className="cs-stroke" />
          <text x={13} y={-24} className="cs-pin-sign">+</text>
        </g>
      );
    }

    case "noise_source": {
      const nt = params.noiseType ?? "white";
      const pts =
        nt === "pink"
          ? "-13,3 -9,-5 -5,-2 -1,-8 3,5 7,2 11,-4 14,1"
          : nt === "mixed"
            ? "-13,2 -10,-6 -6,4 -2,-9 2,7 6,-5 10,4 14,-2"
            : "-13,1 -9,-7 -5,6 -1,-10 3,8 7,-6 11,3 14,-2";
      return (
        <g className="cs-sym" data-noisetype={nt}>
          <line x1={0} y1={-40} x2={0} y2={-20} className="cs-stroke" />
          <circle cx={0} cy={0} r={20} className="cs-fill-panel cs-stroke" />
          <polyline points={pts} fill="none" className="cs-stroke-accent" />
          <line x1={0} y1={20} x2={0} y2={40} className="cs-stroke" />
          <text x={13} y={-24} className="cs-pin-sign">+</text>
        </g>
      );
    }

    case "mic": {
      const mMode = params.micMode ?? "voice";
      const active = Boolean(simState?.micActive || mMode !== "voice");
      return (
        <g className="cs-sym" data-micmode={mMode}>
          <line x1={0} y1={-40} x2={0} y2={-18} className="cs-stroke" />
          <rect x={-11} y={-18} width={22} height={30} rx={11} className="cs-fill-panel cs-stroke" />
          <line x1={-8} y1={-8} x2={8} y2={-8} className="cs-stroke-accent" />
          <line x1={-9} y1={-2} x2={9} y2={-2} className="cs-stroke-accent" />
          <line x1={-8} y1={4} x2={8} y2={4} className="cs-stroke-accent" />
          <path d="M -15 -3 A 15 15 0 0 0 15 -3" fill="none" className="cs-stroke" />
          <line x1={0} y1={12} x2={0} y2={40} className="cs-stroke" />
          {active && (
            <path d="M -19 -10 Q -23 -3 -19 4" fill="none" className="cs-stroke-accent" />
          )}
          {mMode === "live" && <circle cx={14} cy={-16} r={3.2} fill="#ef4444" />}
          {mMode === "upload" && <circle cx={14} cy={-16} r={3.2} fill="#3b82f6" />}
          <text x={13} y={-24} className="cs-pin-sign">+</text>
        </g>
      );
    }

    case "antenna": {
      const role = params.antennaRole ?? "tx";
      const rad = Boolean(simState?.radiating);
      return (
        <g className="cs-sym" data-role={role}>
          <line x1={-40} y1={0} x2={0} y2={0} className="cs-stroke" />
          <line x1={0} y1={-26} x2={0} y2={40} className="cs-stroke" />
          <polyline points="-18,-30 0,-12 18,-30" fill="none" className="cs-stroke-thick" />
          <line x1={-12} y1={-22} x2={12} y2={-22} className="cs-stroke-accent" />
          {role === "tx" ? (
            <>
              <path
                d="M 16 -10 Q 22 -20 16 -30"
                fill="none"
                className={rad ? "cs-stroke-accent" : "cs-stroke"}
                opacity={rad ? 1 : 0.45}
              />
              <path
                d="M 23 -6 Q 31 -20 23 -34"
                fill="none"
                className={rad ? "cs-stroke-accent" : "cs-stroke"}
                opacity={rad ? 0.9 : 0.3}
              />
            </>
          ) : (
            <path
              d="M -22 -6 Q -30 -20 -22 -34"
              fill="none"
              className={rad ? "cs-stroke-accent" : "cs-stroke"}
              opacity={rad ? 0.95 : 0.45}
            />
          )}
          <text x={14} y={14} className="cs-sym-mini">{role.toUpperCase()}</text>
        </g>
      );
    }

    case "speaker": {
      const active = Boolean(simState?.radiating);
      return (
        <g className="cs-sym">
          <line x1={0} y1={-40} x2={0} y2={-12} className="cs-stroke" />
          <line x1={0} y1={12} x2={0} y2={40} className="cs-stroke" />
          <rect x={-16} y={-12} width={12} height={24} rx={2} className="cs-fill-panel cs-stroke" />
          <polygon points="-4,-12 14,-24 14,24 -4,12" className="cs-fill-panel cs-stroke" />
          <path
            d="M 20 -9 Q 26 0 20 9"
            fill="none"
            className={active ? "cs-stroke-accent" : "cs-stroke"}
            opacity={active ? 1 : 0.45}
          />
          <path
            d="M 26 -14 Q 34 0 26 14"
            fill="none"
            className={active ? "cs-stroke-accent" : "cs-stroke"}
            opacity={active ? 0.85 : 0.25}
          />
        </g>
      );
    }

    case "rf_mixer":
      return (
        <g className="cs-sym">
          <line x1={-40} y1={0} x2={-18} y2={0} className="cs-stroke" />
          <line x1={18} y1={0} x2={40} y2={0} className="cs-stroke" />
          <line x1={0} y1={18} x2={0} y2={40} className="cs-stroke" />
          <circle cx={0} cy={0} r={18} className="cs-fill-panel cs-stroke-accent" />
          <line x1={-11} y1={-11} x2={11} y2={11} className="cs-stroke" />
          <line x1={-11} y1={11} x2={11} y2={-11} className="cs-stroke" />
          <text x={-28} y={-5} className="cs-sym-mini">RF</text>
          <text x={22} y={-5} className="cs-sym-mini">IF</text>
          <text x={6} y={32} className="cs-sym-mini">LO</text>
        </g>
      );

    case "coax_line":
      return (
        <g className="cs-sym">
          <line x1={-40} y1={-20} x2={40} y2={-20} className="cs-stroke-accent" />
          <line x1={-40} y1={20} x2={-22} y2={20} className="cs-stroke" />
          <line x1={22} y1={20} x2={40} y2={20} className="cs-stroke" />
          <rect x={-22} y={-10} width={44} height={20} rx={8} className="cs-fill-panel cs-stroke" />
          <line x1={-22} y1={0} x2={22} y2={0} className="cs-stroke-accent" />
          <ellipse cx={-20} cy={0} rx={4} ry={10} className="cs-fill-panel cs-stroke" />
          <ellipse cx={20} cy={0} rx={4} ry={10} className="cs-fill-panel cs-stroke" />
          <polyline points="-22,20 -12,10 12,10 22,20" fill="none" className="cs-stroke" />
        </g>
      );

    case "bit_source": {
      const lc = params.lineCode ?? "nrz";
      const badge = lc === "manchester" ? "MAN" : lc.toUpperCase();
      const waveD =
        lc === "ami"
          ? "M -13 0 L -9 0 L -9 -7 L -4 -7 L -4 0 L 1 0 L 1 7 L 6 7 L 6 0 L 13 0"
          : lc === "rz"
            ? "M -13 5 L -9 5 L -9 -6 L -4 -6 L -4 5 L 2 5 L 2 -6 L 7 -6 L 7 5 L 13 5"
            : lc === "manchester"
              ? "M -13 5 L -8 5 L -8 -6 L -2 -6 L -2 5 L 4 5 L 4 -6 L 10 -6 L 10 5"
              : "M -13 5 L -8 5 L -8 -6 L 1 -6 L 1 5 L 7 5 L 7 -6 L 13 -6";
      return (
        <g className="cs-sym" data-linecode={lc}>
          <line x1={0} y1={-40} x2={0} y2={-20} className="cs-stroke" />
          <rect x={-20} y={-20} width={40} height={40} rx={6} className="cs-fill-panel cs-stroke-accent" />
          <path d={waveD} fill="none" className="cs-stroke-accent" />
          <text x={0} y={15} textAnchor="middle" className="cs-sym-mini">{badge}</text>
          <line x1={0} y1={20} x2={0} y2={40} className="cs-stroke" />
          <text x={13} y={-24} className="cs-pin-sign">+</text>
        </g>
      );
    }

    case "digital_mod": {
      const ds = params.digitalScheme ?? "ask";
      const waveD =
        ds === "ask"
          ? "M -16 0 Q -13 -9 -10 0 Q -7 9 -4 0 L 4 0 Q 7 -9 10 0 Q 13 9 16 0"
          : ds === "bfsk"
            ? "M -16 0 Q -14 -8 -12 0 Q -10 8 -8 0 Q -4 -8 0 0 Q 4 8 8 0 Q 10 -8 12 0 Q 14 8 16 0"
            : "M -16 0 Q -12 -9 -8 0 Q -4 9 0 0 L 0 -8 Q 4 8 8 0 Q 12 -9 16 0";
      return (
        <g className="cs-sym" data-scheme={ds}>
          <line x1={-40} y1={0} x2={-22} y2={0} className="cs-stroke" />
          <line x1={22} y1={0} x2={40} y2={0} className="cs-stroke" />
          <line x1={0} y1={20} x2={0} y2={40} className="cs-stroke" />
          <rect x={-22} y={-20} width={44} height={40} rx={6} className="cs-fill-panel cs-stroke-accent" />
          <path d={waveD} fill="none" className="cs-stroke-accent" />
          <text x={0} y={14} textAnchor="middle" className="cs-sym-mini">{ds.toUpperCase()}</text>
        </g>
      );
    }

    case "vco": {
      const wf = params.waveform ?? "sine";
      const waveD =
        wf === "square"
          ? "M -12 4 L -12 -6 L -4 -6 L -4 4 L 2 4 L 2 -6 L 8 -6 L 8 4 L 12 4"
          : "M -12 0 Q -9 -8 -6 0 Q -3 8 0 0 Q 2 -8 4 0 Q 6 8 8 0 Q 10 -8 12 0";
      return (
        <g className="cs-sym" data-waveform={wf}>
          <line x1={-40} y1={0} x2={-20} y2={0} className="cs-stroke" />
          <line x1={20} y1={0} x2={40} y2={0} className="cs-stroke" />
          <line x1={0} y1={20} x2={0} y2={40} className="cs-stroke" />
          <circle cx={0} cy={0} r={20} className="cs-fill-panel cs-stroke-accent" />
          <path d={waveD} fill="none" className="cs-stroke-accent" />
          <text x={0} y={14} textAnchor="middle" className="cs-sym-mini">VCO</text>
        </g>
      );
    }

    case "logic_gate": {
      const gt = params.gateType ?? "xor";
      const hasBubble = gt === "nand" || gt === "nor" || gt === "xnor" || gt === "not";
      const isXor = gt === "xor" || gt === "xnor";
      const isOr = gt === "or" || gt === "nor" || isXor;
      const isNot = gt === "not";
      return (
        <g className="cs-sym" data-gatetype={gt}>
          <line x1={-40} y1={-20} x2={isNot ? -18 : isOr ? -14 : -18} y2={isNot ? 0 : -20} className="cs-stroke" />
          {!isNot && (
            <line x1={-40} y1={20} x2={isOr ? -14 : -18} y2={20} className="cs-stroke" />
          )}
          {isNot ? (
            <polygon points="-18,-20 -18,20 14,0" className="cs-fill-panel cs-stroke-accent" />
          ) : isOr ? (
            <>
              {isXor && (
                <path d="M -22 -22 Q -13 0 -22 22" fill="none" className="cs-stroke-accent" />
              )}
              <path
                d="M -16 -22 Q -7 0 -16 22 Q 4 22 18 0 Q 4 -22 -16 -22 Z"
                className="cs-fill-panel cs-stroke-accent"
              />
            </>
          ) : (
            <path
              d="M -18 -22 L 0 -22 A 20 22 0 0 1 0 22 L -18 22 Z"
              className="cs-fill-panel cs-stroke-accent"
            />
          )}
          {hasBubble && <circle cx={isNot ? 18 : 22} cy={0} r={4} className="cs-fill-panel cs-stroke-accent" />}
          <line x1={hasBubble ? (isNot ? 22 : 26) : isNot ? 14 : 18} y1={0} x2={40} y2={0} className="cs-stroke" />
          <text x={isNot ? -6 : -1} y={4} textAnchor="middle" className="cs-sym-mini">
            {gt.toUpperCase()}
          </text>
        </g>
      );
    }

    case "d_flipflop":
      return (
        <g className="cs-sym">
          <line x1={-40} y1={-20} x2={-22} y2={-20} className="cs-stroke" />
          <line x1={-40} y1={20} x2={-22} y2={20} className="cs-stroke" />
          <line x1={22} y1={-20} x2={40} y2={-20} className="cs-stroke" />
          <line x1={22} y1={20} x2={40} y2={20} className="cs-stroke" />
          <rect x={-22} y={-28} width={44} height={56} rx={4} className="cs-fill-panel cs-stroke-accent" />
          <polyline points="-22,14 -14,20 -22,26" fill="none" className="cs-stroke-accent" />
          <text x={-16} y={-16} className="cs-sym-mini">D</text>
          <text x={11} y={-16} className="cs-sym-mini">Q</text>
          <text x={10} y={23} className="cs-sym-mini">Q̄</text>
          <text x={0} y={4} textAnchor="middle" className="cs-sym-mini">DFF</text>
        </g>
      );

    case "dc_current":
      return (
        <g className="cs-sym">
          <line x1={0} y1={-40} x2={0} y2={-20} className="cs-stroke" />
          <circle cx={0} cy={0} r={20} className="cs-fill-panel cs-stroke" />
          <line x1={0} y1={12} x2={0} y2={-9} className="cs-stroke-accent" />
          <polygon points="0,-13 -5,-5 5,-5" className="cs-fill-accent" />
          <line x1={0} y1={20} x2={0} y2={40} className="cs-stroke" />
        </g>
      );

    case "ground":
      return (
        <g className="cs-sym">
          <line x1={0} y1={-20} x2={0} y2={0} className="cs-stroke" />
          <line x1={-16} y1={0} x2={16} y2={0} className="cs-stroke-thick" />
          <line x1={-10} y1={6} x2={10} y2={6} className="cs-stroke" />
          <line x1={-4} y1={12} x2={4} y2={12} className="cs-stroke" />
        </g>
      );

    case "junction":
      return (
        <g className="cs-sym">
          <circle cx={0} cy={0} r={5.5} className="cs-fill-accent" />
        </g>
      );

    case "resistor":
      return (
        <g className="cs-sym">
          <line x1={-40} y1={0} x2={-22} y2={0} className="cs-stroke" />
          <polyline
            points="-22,0 -18,-9 -11,9 -4,-9 3,9 10,-9 17,9 22,0"
            fill="none"
            className="cs-stroke"
          />
          <line x1={22} y1={0} x2={40} y2={0} className="cs-stroke" />
        </g>
      );

    case "capacitor":
      return (
        <g className="cs-sym">
          <line x1={-40} y1={0} x2={-5} y2={0} className="cs-stroke" />
          <line x1={-5} y1={-15} x2={-5} y2={15} className="cs-stroke-thick" />
          <line x1={5} y1={-15} x2={5} y2={15} className="cs-stroke-thick" />
          <line x1={5} y1={0} x2={40} y2={0} className="cs-stroke" />
        </g>
      );

    case "inductor":
      return (
        <g className="cs-sym">
          <line x1={-40} y1={0} x2={-24} y2={0} className="cs-stroke" />
          <path
            d="M -24 0 A 6 7 0 0 1 -12 0 A 6 7 0 0 1 0 0 A 6 7 0 0 1 12 0 A 6 7 0 0 1 24 0"
            fill="none"
            className="cs-stroke"
          />
          <line x1={24} y1={0} x2={40} y2={0} className="cs-stroke" />
        </g>
      );

    case "crystal":
      return (
        <g className="cs-sym">
          <line x1={-40} y1={0} x2={-12} y2={0} className="cs-stroke" />
          <line x1={-12} y1={-14} x2={-12} y2={14} className="cs-stroke-thick" />
          <rect x={-6} y={-11} width={12} height={22} className="cs-fill-panel cs-stroke-accent" />
          <line x1={12} y1={-14} x2={12} y2={14} className="cs-stroke-thick" />
          <line x1={12} y1={0} x2={40} y2={0} className="cs-stroke" />
        </g>
      );

    case "switch": {
      const closed = params.closed ?? true;
      return (
        <g
          className={interactive ? "cs-sym cs-switch-hit" : "cs-sym"}
          onClick={
            interactive && onToggleSwitch
              ? e => {
                  e.stopPropagation();
                  onToggleSwitch();
                }
              : undefined
          }
        >
          <rect x={-26} y={-20} width={52} height={32} rx={4} fill="transparent" />
          <line x1={-40} y1={0} x2={-16} y2={0} className="cs-stroke" />
          <circle cx={-16} cy={0} r={3} className="cs-fill-panel cs-stroke" />
          <line
            x1={-15}
            y1={0}
            x2={15}
            y2={closed ? -1 : -14}
            className={closed ? "cs-stroke-accent" : "cs-stroke-thick"}
          />
          <circle cx={16} cy={0} r={3} className="cs-fill-panel cs-stroke" />
          <line x1={16} y1={0} x2={40} y2={0} className="cs-stroke" />
        </g>
      );
    }

    case "spdt_switch": {
      const toA = params.closed ?? true;
      return (
        <g
          className={interactive ? "cs-sym cs-switch-hit" : "cs-sym"}
          onClick={
            interactive && onToggleSwitch
              ? e => {
                  e.stopPropagation();
                  onToggleSwitch();
                }
              : undefined
          }
        >
          <rect x={-26} y={-26} width={56} height={52} rx={4} fill="transparent" />
          <line x1={-40} y1={0} x2={-14} y2={0} className="cs-stroke" />
          <circle cx={-14} cy={0} r={3} className="cs-fill-panel cs-stroke" />
          <line
            x1={-12}
            y1={0}
            x2={14}
            y2={toA ? -19 : 19}
            className="cs-stroke-accent"
          />
          <circle cx={16} cy={-20} r={3} className="cs-fill-panel cs-stroke" />
          <circle cx={16} cy={20} r={3} className="cs-fill-panel cs-stroke" />
          <line x1={16} y1={-20} x2={40} y2={-20} className="cs-stroke" />
          <line x1={16} y1={20} x2={40} y2={20} className="cs-stroke" />
        </g>
      );
    }

    case "push_button": {
      const pressed = params.closed ?? false;
      const barY = pressed ? -2 : -11;
      return (
        <g
          className={interactive ? "cs-sym cs-switch-hit" : "cs-sym"}
          data-pressed={pressed ? "true" : "false"}
          onClick={
            interactive && onToggleSwitch
              ? e => {
                  e.stopPropagation();
                  onToggleSwitch();
                }
              : undefined
          }
        >
          <rect x={-26} y={-24} width={52} height={36} rx={4} fill="transparent" />
          <line x1={-40} y1={0} x2={-16} y2={0} className="cs-stroke" />
          <circle cx={-16} cy={0} r={3} className="cs-fill-panel cs-stroke" />
          <circle cx={16} cy={0} r={3} className="cs-fill-panel cs-stroke" />
          <line x1={16} y1={0} x2={40} y2={0} className="cs-stroke" />
          <line
            x1={-18}
            y1={barY}
            x2={18}
            y2={barY}
            className={pressed ? "cs-stroke-accent" : "cs-stroke-thick"}
          />
          <line x1={0} y1={barY} x2={0} y2={barY - 8} className="cs-stroke" />
          <line x1={-8} y1={barY - 8} x2={8} y2={barY - 8} className="cs-stroke-thick" />
        </g>
      );
    }

    case "relay": {
      const energized = Boolean(simState?.relayEnergized);
      return (
        <g className="cs-sym" data-energized={energized ? "true" : "false"}>
          <rect x={-32} y={-34} width={64} height={68} rx={4} fill="none" stroke="var(--border)" strokeDasharray="3 3" />
          {/* Coil side (c1 = -40,-20, c2 = -40,20) */}
          <polyline points="-40,-20 -20,-20 -20,-12" fill="none" className="cs-stroke" />
          <path
            d="M -20 -12 A 5 5 0 0 1 -20 -4 A 5 5 0 0 1 -20 4 A 5 5 0 0 1 -20 12"
            fill="none"
            className={energized ? "cs-stroke-accent" : "cs-stroke"}
          />
          <polyline points="-20,12 -20,20 -40,20" fill="none" className="cs-stroke" />
          {/* Magnetic coupling bar */}
          <line x1={-6} y1={0} x2={8} y2={0} className="cs-stroke" strokeDasharray="2 2" />
          {/* Contacts side (no = 40,-40, com = 40,0, nc = 40,40) */}
          <line x1={26} y1={-32} x2={40} y2={-40} className="cs-stroke" />
          <circle cx={26} cy={-32} r={2.8} className="cs-fill-panel cs-stroke" />
          <line x1={26} y1={32} x2={40} y2={40} className="cs-stroke" />
          <circle cx={26} cy={32} r={2.8} className="cs-fill-panel cs-stroke" />
          <line x1={8} y1={0} x2={40} y2={0} className="cs-stroke" />
          <circle cx={8} cy={0} r={2.8} className="cs-fill-panel cs-stroke" />
          <line
            x1={8}
            y1={0}
            x2={25}
            y2={energized ? -30 : 30}
            className="cs-stroke-accent"
          />
        </g>
      );
    }

    case "fuse": {
      const blown = Boolean(simState?.fuseBlown || params.fuseBlown);
      return (
        <g className="cs-sym" data-blown={blown ? "true" : "false"}>
          <line x1={-40} y1={0} x2={-20} y2={0} className="cs-stroke" />
          <rect
            x={-20}
            y={-10}
            width={40}
            height={20}
            rx={4}
            className="cs-fill-panel cs-stroke"
            stroke={blown ? "#ef4444" : undefined}
          />
          {blown ? (
            <>
              <line x1={-20} y1={0} x2={-6} y2={-3} stroke="#ef4444" strokeWidth={2} />
              <line x1={6} y1={3} x2={20} y2={0} stroke="#ef4444" strokeWidth={2} />
              <circle cx={0} cy={0} r={3.5} fill="none" stroke="#ef4444" strokeWidth={1.4} />
            </>
          ) : (
            <path
              d="M -20 0 C -11 -9, -4 -9, 0 0 C 4 9, 11 9, 20 0"
              fill="none"
              className="cs-stroke-accent"
            />
          )}
          <line x1={20} y1={0} x2={40} y2={0} className="cs-stroke" />
        </g>
      );
    }

    case "potentiometer": {
      const alpha = Math.min(0.98, Math.max(0.02, params.wiper ?? 0.5));
      const wiperX = -18 + alpha * 36;
      return (
        <g className="cs-sym">
          <line x1={-40} y1={0} x2={-22} y2={0} className="cs-stroke" />
          <polyline
            points="-22,0 -18,-8 -11,8 -4,-8 3,8 10,-8 17,8 22,0"
            fill="none"
            className="cs-stroke"
          />
          <line x1={22} y1={0} x2={40} y2={0} className="cs-stroke" />
          <line x1={0} y1={-40} x2={0} y2={-24} className="cs-stroke" />
          <line x1={0} y1={-24} x2={wiperX} y2={-24} className="cs-stroke" />
          <line x1={wiperX} y1={-24} x2={wiperX} y2={-10} className="cs-stroke-accent" />
          <polygon points={`${wiperX},-7 ${wiperX - 4},-14 ${wiperX + 4},-14`} className="cs-fill-accent" />
        </g>
      );
    }

    case "lamp": {
      const glowOpacity = Math.max(0, Math.min(1, ledGlow));
      const lit = glowOpacity > 0.03;
      return (
        <g className="cs-sym">
          {lit && (
            <>
              <circle cx={0} cy={0} r={19 + glowOpacity * 15} fill="#f59e0b" opacity={0.14 + glowOpacity * 0.34} />
              <circle cx={0} cy={0} r={16 + glowOpacity * 7} fill="#fde047" opacity={0.22 + glowOpacity * 0.45} />
            </>
          )}
          <line x1={-40} y1={0} x2={-15} y2={0} className="cs-stroke" />
          <circle
            cx={0}
            cy={0}
            r={15}
            fill={lit ? "#fef08a" : "var(--panel)"}
            fillOpacity={lit ? 0.35 + 0.6 * glowOpacity : 1}
            className="cs-stroke"
            style={lit ? { stroke: "#f59e0b" } : undefined}
          />
          <line
            x1={-10}
            y1={-10}
            x2={10}
            y2={10}
            className="cs-stroke"
            style={lit ? { stroke: glowOpacity > 0.45 ? "#b45309" : "#d97706", strokeWidth: 2.2 } : undefined}
          />
          <line
            x1={-10}
            y1={10}
            x2={10}
            y2={-10}
            className="cs-stroke"
            style={lit ? { stroke: glowOpacity > 0.45 ? "#b45309" : "#d97706", strokeWidth: 2.2 } : undefined}
          />
          <line x1={15} y1={0} x2={40} y2={0} className="cs-stroke" />
        </g>
      );
    }

    case "diode":
      return (
        <g className="cs-sym">
          <line x1={-40} y1={0} x2={-10} y2={0} className="cs-stroke" />
          <polygon points="-10,-12 -10,12 10,0" className="cs-fill-panel cs-stroke" />
          <line x1={10} y1={-12} x2={10} y2={12} className="cs-stroke-thick" />
          <line x1={10} y1={0} x2={40} y2={0} className="cs-stroke" />
        </g>
      );

    case "schottky":
      return (
        <g className="cs-sym">
          <line x1={-40} y1={0} x2={-10} y2={0} className="cs-stroke" />
          <polygon points="-10,-12 -10,12 10,0" className="cs-fill-panel cs-stroke-accent" />
          <polyline points="15,-12 10,-12 10,12 5,12" fill="none" className="cs-stroke-thick" />
          <line x1={10} y1={0} x2={40} y2={0} className="cs-stroke" />
        </g>
      );

    case "zener":
      return (
        <g className="cs-sym">
          <line x1={-40} y1={0} x2={-10} y2={0} className="cs-stroke" />
          <polygon points="-10,-12 -10,12 10,0" className="cs-fill-panel cs-stroke" />
          <polyline points="15,-13 10,-10 10,10 5,13" fill="none" className="cs-stroke-thick" />
          <line x1={10} y1={0} x2={40} y2={0} className="cs-stroke" />
        </g>
      );

    case "varactor":
      return (
        <g className="cs-sym">
          <line x1={-40} y1={0} x2={-12} y2={0} className="cs-stroke" />
          <polygon points="-12,-11 -12,11 6,0" className="cs-fill-panel cs-stroke-accent" />
          <line x1={6} y1={-12} x2={6} y2={12} className="cs-stroke-thick" />
          <line x1={12} y1={-12} x2={12} y2={12} className="cs-stroke-thick" />
          <line x1={12} y1={0} x2={40} y2={0} className="cs-stroke" />
        </g>
      );

    case "led": {
      const col = LED_HEX[params.ledColor ?? "red"] ?? LED_HEX.red;
      const glowOpacity = Math.max(0, Math.min(1, ledGlow));
      return (
        <g className="cs-sym">
          {glowOpacity > 0.02 && (
            <circle
              cx={0}
              cy={0}
              r={14 + glowOpacity * 12}
              fill={col}
              opacity={0.18 + glowOpacity * 0.48}
            />
          )}
          <line x1={-40} y1={0} x2={-10} y2={0} className="cs-stroke" />
          <polygon
            points="-10,-12 -10,12 10,0"
            fill={glowOpacity > 0.05 ? col : "var(--panel)"}
            fillOpacity={glowOpacity > 0.05 ? 0.35 + 0.65 * glowOpacity : 1}
            className="cs-stroke"
          />
          <line x1={10} y1={-12} x2={10} y2={12} className="cs-stroke-thick" />
          <line x1={10} y1={0} x2={40} y2={0} className="cs-stroke" />
          <line x1={2} y1={-16} x2={9} y2={-24} stroke={col} strokeWidth={1.6} />
          <line x1={9} y1={-12} x2={16} y2={-20} stroke={col} strokeWidth={1.6} />
        </g>
      );
    }

    case "npn":
      return (
        <g className="cs-sym">
          <circle cx={4} cy={0} r={22} className="cs-fill-panel cs-stroke" />
          <line x1={-40} y1={0} x2={-4} y2={0} className="cs-stroke" />
          <line x1={-4} y1={-14} x2={-4} y2={14} className="cs-stroke-thick" />
          <line x1={-4} y1={-7} x2={20} y2={-24} className="cs-stroke" />
          <line x1={20} y1={-24} x2={20} y2={-40} className="cs-stroke" />
          <line x1={-4} y1={7} x2={20} y2={24} className="cs-stroke" />
          <line x1={20} y1={24} x2={20} y2={40} className="cs-stroke" />
          <polygon points="15,21 6,19 11,12" className="cs-fill-accent" />
        </g>
      );

    case "pnp":
      return (
        <g className="cs-sym">
          <circle cx={4} cy={0} r={22} className="cs-fill-panel cs-stroke" />
          <line x1={-40} y1={0} x2={-4} y2={0} className="cs-stroke" />
          <line x1={-4} y1={-14} x2={-4} y2={14} className="cs-stroke-thick" />
          <line x1={-4} y1={-7} x2={20} y2={-24} className="cs-stroke" />
          <line x1={20} y1={-24} x2={20} y2={-40} className="cs-stroke" />
          <line x1={-4} y1={7} x2={20} y2={24} className="cs-stroke" />
          <line x1={20} y1={24} x2={20} y2={40} className="cs-stroke" />
          <polygon points="0,-10 9,-12 5,-19" className="cs-fill-accent" />
        </g>
      );

    case "nmos":
      return (
        <g className="cs-sym">
          <circle cx={4} cy={0} r={22} className="cs-fill-panel cs-stroke" />
          <line x1={-40} y1={0} x2={-8} y2={0} className="cs-stroke" />
          <line x1={-8} y1={-13} x2={-8} y2={13} className="cs-stroke-thick" />
          <line x1={-2} y1={-14} x2={-2} y2={-6} className="cs-stroke-thick" />
          <line x1={-2} y1={-4} x2={-2} y2={4} className="cs-stroke-thick" />
          <line x1={-2} y1={6} x2={-2} y2={14} className="cs-stroke-thick" />
          <polyline points="-2,-10 20,-10 20,-40" fill="none" className="cs-stroke" />
          <polyline points="-2,10 20,10 20,40" fill="none" className="cs-stroke" />
          <polyline points="-2,0 14,0 14,10" fill="none" className="cs-stroke-accent" />
          <polygon points="-1,0 5,-3 5,3" className="cs-fill-accent" />
        </g>
      );

    case "pmos":
      return (
        <g className="cs-sym">
          <circle cx={4} cy={0} r={22} className="cs-fill-panel cs-stroke" />
          <line x1={-40} y1={0} x2={-8} y2={0} className="cs-stroke" />
          <line x1={-8} y1={-13} x2={-8} y2={13} className="cs-stroke-thick" />
          <line x1={-2} y1={-14} x2={-2} y2={-6} className="cs-stroke-thick" />
          <line x1={-2} y1={-4} x2={-2} y2={4} className="cs-stroke-thick" />
          <line x1={-2} y1={6} x2={-2} y2={14} className="cs-stroke-thick" />
          <polyline points="-2,-10 20,-10 20,-40" fill="none" className="cs-stroke" />
          <polyline points="-2,10 20,10 20,40" fill="none" className="cs-stroke" />
          <polyline points="-2,0 14,0 14,-10" fill="none" className="cs-stroke-accent" />
          <polygon points="10,0 4,-3 4,3" className="cs-fill-accent" />
        </g>
      );

    case "opamp":
      return (
        <g className="cs-sym">
          <line x1={-40} y1={-20} x2={-24} y2={-20} className="cs-stroke" />
          <line x1={-40} y1={20} x2={-24} y2={20} className="cs-stroke" />
          <polygon points="-24,-30 -24,30 24,0" className="cs-fill-panel cs-stroke" />
          <line x1={24} y1={0} x2={40} y2={0} className="cs-stroke" />
          <text x={-19} y={-11} className="cs-pin-sign">+</text>
          <text x={-19} y={19} className="cs-pin-sign">−</text>
        </g>
      );

    case "comparator":
      return (
        <g className="cs-sym">
          <line x1={-40} y1={-20} x2={-24} y2={-20} className="cs-stroke" />
          <line x1={-40} y1={20} x2={-24} y2={20} className="cs-stroke" />
          <polygon points="-24,-30 -24,30 24,0" className="cs-fill-panel cs-stroke-accent" />
          <polyline points="-8,5 -2,5 2,-5 8,-5" fill="none" className="cs-stroke-accent" />
          <line x1={24} y1={0} x2={40} y2={0} className="cs-stroke" />
          <text x={-19} y={-11} className="cs-pin-sign">+</text>
          <text x={-19} y={19} className="cs-pin-sign">−</text>
        </g>
      );

    case "transformer":
      return (
        <g className="cs-sym">
          <line x1={-40} y1={-20} x2={-20} y2={-20} className="cs-stroke" />
          <line x1={-40} y1={20} x2={-20} y2={20} className="cs-stroke" />
          <path
            d="M -20 -20 A 6 5 0 0 1 -20 -10 A 6 5 0 0 1 -20 0 A 6 5 0 0 1 -20 10 A 6 5 0 0 1 -20 20"
            fill="none"
            className="cs-stroke"
          />
          <line x1={-4} y1={-24} x2={-4} y2={24} className="cs-stroke-thick" />
          <line x1={4} y1={-24} x2={4} y2={24} className="cs-stroke-thick" />
          <path
            d="M 20 -20 A 6 5 0 0 0 20 -10 A 6 5 0 0 0 20 0 A 6 5 0 0 0 20 10 A 6 5 0 0 0 20 20"
            fill="none"
            className="cs-stroke"
          />
          <line x1={20} y1={-20} x2={40} y2={-20} className="cs-stroke" />
          <line x1={20} y1={20} x2={40} y2={20} className="cs-stroke" />
        </g>
      );

    case "ct_transformer":
      return (
        <g className="cs-sym">
          <line x1={-40} y1={-20} x2={-20} y2={-20} className="cs-stroke" />
          <line x1={-40} y1={20} x2={-20} y2={20} className="cs-stroke" />
          <path
            d="M -20 -20 A 6 5 0 0 1 -20 -10 A 6 5 0 0 1 -20 0 A 6 5 0 0 1 -20 10 A 6 5 0 0 1 -20 20"
            fill="none"
            className="cs-stroke"
          />
          <line x1={-4} y1={-36} x2={-4} y2={36} className="cs-stroke-thick" />
          <line x1={4} y1={-36} x2={4} y2={36} className="cs-stroke-thick" />
          <path
            d="M 20 -40 A 6 5 0 0 0 20 -30 A 6 5 0 0 0 20 -20 A 6 5 0 0 0 20 -10 A 6 5 0 0 0 20 0 A 6 5 0 0 0 20 10 A 6 5 0 0 0 20 20 A 6 5 0 0 0 20 30 A 6 5 0 0 0 20 40"
            fill="none"
            className="cs-stroke"
          />
          <line x1={20} y1={-40} x2={40} y2={-40} className="cs-stroke" />
          <line x1={20} y1={0} x2={40} y2={0} className="cs-stroke-accent" />
          <line x1={20} y1={40} x2={40} y2={40} className="cs-stroke" />
        </g>
      );

    case "voltmeter":
      return (
        <g className="cs-sym">
          <circle cx={0} cy={-4} r={20} className="cs-fill-panel cs-stroke-accent" />
          <text x={0} y={2} textAnchor="middle" className="cs-meter-letter">V</text>
          <polyline points="-20,40 -20,16 -12,13" fill="none" className="cs-stroke" />
          <polyline points="20,40 20,16 12,13" fill="none" className="cs-stroke" />
          <text x={-26} y={32} className="cs-pin-sign">+</text>
          <text x={24} y={32} className="cs-pin-sign">−</text>
        </g>
      );

    case "ammeter":
      return (
        <g className="cs-sym">
          <line x1={-40} y1={0} x2={-20} y2={0} className="cs-stroke" />
          <circle cx={0} cy={0} r={20} className="cs-fill-panel cs-stroke-accent" />
          <text x={0} y={6} textAnchor="middle" className="cs-meter-letter">A</text>
          <line x1={20} y1={0} x2={40} y2={0} className="cs-stroke" />
        </g>
      );

    case "wattmeter":
      return (
        <g className="cs-sym">
          <rect x={-24} y={-28} width={48} height={56} rx={6} className="cs-fill-panel cs-stroke-accent" />
          <text x={0} y={5} textAnchor="middle" className="cs-meter-letter">W</text>
          <line x1={-40} y1={-20} x2={-24} y2={-20} className="cs-stroke" />
          <line x1={24} y1={-20} x2={40} y2={-20} className="cs-stroke" />
          <line x1={-40} y1={20} x2={-24} y2={20} className="cs-stroke" />
          <line x1={24} y1={20} x2={40} y2={20} className="cs-stroke" />
        </g>
      );

    case "freq_meter":
      return (
        <g className="cs-sym">
          <circle cx={0} cy={-4} r={20} className="cs-fill-panel cs-stroke-accent" />
          <text x={0} y={1} textAnchor="middle" className="cs-meter-letter">Hz</text>
          <polyline points="-20,40 -20,16 -12,13" fill="none" className="cs-stroke" />
          <polyline points="20,40 20,16 12,13" fill="none" className="cs-stroke" />
          <text x={-26} y={32} className="cs-pin-sign">+</text>
          <text x={24} y={32} className="cs-pin-sign">−</text>
        </g>
      );

    case "oscilloscope":
      return (
        <g className="cs-sym">
          <rect x={-24} y={-28} width={48} height={56} rx={6} className="cs-fill-scope cs-stroke-accent" />
          <path d="M -16 -6 Q -8 -18 0 -6 T 16 -6" fill="none" stroke="var(--trace)" strokeWidth={1.8} />
          <path d="M -16 8 Q -8 -2 0 8 T 16 8" fill="none" stroke="var(--ink-secondary)" strokeWidth={1.6} />
          <line x1={-40} y1={-20} x2={-24} y2={-20} className="cs-stroke" />
          <line x1={-40} y1={20} x2={-24} y2={20} className="cs-stroke" />
          <line x1={24} y1={20} x2={40} y2={20} className="cs-stroke" />
        </g>
      );
  }
}
