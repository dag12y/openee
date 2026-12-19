export type SandboxPresetTarget =
  | "am-dsb-fc"
  | "am-dsb-sc"
  | "ssb-filter"
  | "vsb-filter"
  | "fm-varactor"
  | "pm-varactor";

export interface CircuitRedirectParams {
  preset: SandboxPresetTarget;
  fc?: number;
  fm?: number;
  ac?: number;
  am?: number;
  mu?: number;
  df?: number;
  kp?: number;
  sideband?: "USB" | "LSB";
  vestige?: number;
}

export function buildCircuitSandboxHref(p: CircuitRedirectParams): string {
  const qs = new URLSearchParams();
  qs.set("preset", p.preset);
  if (p.fc !== undefined && Number.isFinite(p.fc)) qs.set("fc", String(Math.round(p.fc)));
  if (p.fm !== undefined && Number.isFinite(p.fm)) qs.set("fm", String(Math.round(p.fm)));
  if (p.ac !== undefined && Number.isFinite(p.ac)) qs.set("ac", String(Number(p.ac.toFixed(3))));
  if (p.am !== undefined && Number.isFinite(p.am)) qs.set("am", String(Number(p.am.toFixed(3))));
  if (p.mu !== undefined && Number.isFinite(p.mu)) qs.set("mu", String(Number(p.mu.toFixed(3))));
  if (p.df !== undefined && Number.isFinite(p.df)) qs.set("df", String(Math.round(p.df)));
  if (p.kp !== undefined && Number.isFinite(p.kp)) qs.set("kp", String(Number(p.kp.toFixed(3))));
  if (p.sideband) qs.set("sb", p.sideband);
  if (p.vestige !== undefined && Number.isFinite(p.vestige)) qs.set("rv", String(Number(p.vestige.toFixed(3))));
  return `#/labs/circuit-sandbox?${qs.toString()}`;
}

export function redirectToCircuitSandbox(p: CircuitRedirectParams): void {
  window.location.hash = buildCircuitSandboxHref(p);
}

export function topicToCircuitPreset(topic: string): SandboxPresetTarget {
  switch (topic) {
    case "conventional-am":
    case "AM":
      return "am-dsb-fc";
    case "dsb-sc":
    case "DSB-SC":
      return "am-dsb-sc";
    case "ssb":
    case "SSB":
      return "ssb-filter";
    case "vsb":
    case "VSB":
      return "vsb-filter";
    case "FM":
    case "fm":
      return "fm-varactor";
    case "PM":
    case "pm":
      return "pm-varactor";
    default:
      return "am-dsb-fc";
  }
}
