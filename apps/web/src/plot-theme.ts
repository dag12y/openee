export interface PlotThemeTokens {
  isDark: boolean;
  page: string;
  panel: string;
  raised: string;
  border: string;
  borderStrong: string;
  ink: string;
  inkSecondary: string;
  muted: string;
  action: string;
  actionText: string;
  plotBg: string;
  plotGrid: string;
  plotAxis: string;
  plotLabel: string;
  plotTrace: string;
  focus: string;
  error: string;
  fontMono: string;
  fontSans: string;
}

export function getPlotThemeTokens(): PlotThemeTokens {
  const docEl = document.documentElement;
  const isDark = docEl.dataset.theme === "dark";
  const css = getComputedStyle(docEl);
  const val = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;

  return {
    isDark,
    page: val("--page", isDark ? "#0d0e11" : "#ffffff"),
    panel: val("--panel", isDark ? "#131418" : "#ffffff"),
    raised: val("--raised", isDark ? "#18191e" : "#f7f7f8"),
    border: val("--border", isDark ? "rgba(255, 255, 255, 0.1)" : "#e4e5e8"),
    borderStrong: val("--border-strong", isDark ? "rgba(255, 255, 255, 0.2)" : "#cfd1d6"),
    ink: val("--ink", isDark ? "#f4f4f6" : "#111113"),
    inkSecondary: val("--ink-secondary", isDark ? "#d4d4d8" : "#44464d"),
    muted: val("--muted", isDark ? "#8b8d94" : "#71737a"),
    action: val("--action", isDark ? "#f4f4f6" : "#111113"),
    actionText: val("--action-text", isDark ? "#f4f4f6" : "#111113"),
    plotBg: val("--plot-bg", isDark ? "#111216" : "#fafafa"),
    plotGrid: val("--plot-grid", isDark ? "rgba(255, 255, 255, 0.06)" : "rgba(17, 17, 19, 0.055)"),
    plotAxis: isDark ? "rgba(255, 255, 255, 0.2)" : "rgba(17, 17, 19, 0.18)",
    plotLabel: val("--plot-label", isDark ? "#8b8d94" : "#71737a"),
    plotTrace: val("--plot-trace", isDark ? "#f4f4f6" : "#111113"),
    focus: val("--focus", isDark ? "#f4f4f6" : "#111113"),
    error: val("--error", isDark ? "#f87171" : "#dc2626"),
    fontMono: val("--font-mono", '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace'),
    fontSans: val("--font-sans", '"Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'),
  };
}

export function normalizeCanvasTraceColor(color: string | undefined, index: number, tokens: PlotThemeTokens): string {
  if (!color) {
    return index === 0 ? tokens.plotTrace : index === 1 ? tokens.inkSecondary : tokens.muted;
  }
  const lower = color.trim().toLowerCase();
  if (
    lower === "#0284c7" ||
    lower === "#0369a1" ||
    lower === "#0ea5e9" ||
    lower === "#38bdf8" ||
    lower === "#22d3ee" ||
    lower === "#7045b8" ||
    lower === "#4b287f" ||
    lower === "#1e4620" ||
    lower === "#2563eb" ||
    lower === "#6f2bd8"
  ) {
    return tokens.plotTrace;
  }
  if (lower === "#d97706" || lower === "#f59e0b" || lower === "#ea580c" || lower === "#b45309") {
    return index === 0 ? tokens.plotTrace : tokens.inkSecondary;
  }
  if (lower === "#10b981" || lower === "#059669" || lower === "#22c55e") {
    return tokens.isDark ? "#d4d4d8" : "#3f3f46";
  }
  if (lower === "#94a3b8" || lower === "#64748b" || lower === "#475569") {
    return tokens.muted;
  }
  if (lower === "#0f172a" || lower === "#1e293b") {
    return tokens.ink;
  }
  return color;
}
