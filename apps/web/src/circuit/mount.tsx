import { createRoot } from "react-dom/client";
import { CircuitSandbox, type CircuitLaunchParams } from "./CircuitSandbox";
import "./circuit-sandbox.css";

function parseHashLaunch(): CircuitLaunchParams | undefined {
  const raw = location.hash.slice(1);
  const qIdx = raw.indexOf("?");
  if (qIdx < 0) return undefined;
  const qs = new URLSearchParams(raw.slice(qIdx + 1));
  const preset = qs.get("preset") ?? undefined;
  if (!preset) return undefined;

  const num = (key: string): number | undefined => {
    const v = qs.get(key);
    if (!v) return undefined;
    const parsed = Number(v);
    return Number.isFinite(parsed) ? parsed : undefined;
  };

  const fc = num("fc");
  const fm = num("fm");
  const ac = num("ac");
  const am = num("am");
  const mu = num("mu");
  const df = num("df");
  const kp = num("kp");
  const rv = num("rv");
  const sb = qs.get("sb") ?? undefined;

  return {
    preset,
    ...(fc !== undefined ? { fc } : {}),
    ...(fm !== undefined ? { fm } : {}),
    ...(ac !== undefined ? { ac } : {}),
    ...(am !== undefined ? { am } : {}),
    ...(mu !== undefined ? { mu } : {}),
    ...(df !== undefined ? { df } : {}),
    ...(kp !== undefined ? { kp } : {}),
    ...(rv !== undefined ? { rv } : {}),
    ...(sb ? { sb } : {}),
  };
}

export function mountCircuitSandbox(rootEl: HTMLElement): () => void {
  const reactRoot = createRoot(rootEl);
  const initialLaunch = parseHashLaunch();
  reactRoot.render(<CircuitSandbox {...(initialLaunch ? { initialLaunch } : {})} />);
  return () => {
    reactRoot.unmount();
  };
}
