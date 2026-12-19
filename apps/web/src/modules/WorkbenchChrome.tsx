import React, { useState } from "react";
import {
  BookOpen,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Cpu,
  Grid,
  Pause,
  Play,
  RotateCcw,
} from "lucide-react";
import { LAB_CATEGORIES, LAB_NAV_ORDER, getAdjacentLabs } from "../catalog-meta";

export interface PlaybackBarConfig {
  isPlaying: boolean;
  onTogglePlay: () => void;
  playingLabel?: string;
  pausedLabel?: string;
  speeds?: readonly { value: number | string; label: string }[];
  activeSpeed?: number | string;
  onSelectSpeed?: (speed: number | string) => void;
  onReset?: () => void;
}

export interface OpenEELabChromeProps {
  slug: string;
  eyebrow: string;
  title: string;
  lede?: string;
  circuitHref?: string;
  circuitLabel?: string;
  explanationTitle?: string;
  explanationContent?: React.ReactNode;
  playback?: PlaybackBarConfig;
  extraActions?: React.ReactNode;
  toast?: string | null;
  children: React.ReactNode;
}

export const ExplanationToggle: React.FC<{
  title?: string;
  buttonLabel?: string;
  hideLabel?: string;
  defaultOpen?: boolean;
  className?: string;
  children: React.ReactNode;
}> = ({
  title,
  buttonLabel = "Show explanation",
  hideLabel = "Hide explanation",
  defaultOpen = false,
  className = "",
  children,
}) => {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <div className={`openee-explanation-wrap ${className}`}>
      <button
        type="button"
        className="s3-keypad-toggle openee-explanation-btn"
        aria-expanded={open}
        onClick={() => setOpen(v => !v)}
      >
        <span>{open ? hideLabel : buttonLabel}</span>
        {open ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
      </button>

      {open && (
        <div className="openee-explanation-panel">
          {title && <h4 className="openee-explanation-title">{title}</h4>}
          {children}
        </div>
      )}
    </div>
  );
};

export interface UnderlineTabItem<T extends string = string> {
  id: T;
  label: string;
}

export function OpenEEUnderlineTabs<T extends string>({
  tabs,
  activeTab,
  onChange,
  ariaLabel = "Module views",
}: {
  tabs: readonly UnderlineTabItem<T>[];
  activeTab: T;
  onChange: (id: T) => void;
  ariaLabel?: string;
}) {
  return (
    <div className="s3-tabs openee-tabs" role="tablist" aria-label={ariaLabel}>
      {tabs.map(tab => {
        const active = tab.id === activeTab;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={active}
            className="s3-tab"
            onClick={() => onChange(tab.id)}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}

export const ModuleQuickNav: React.FC<{ slug: string }> = ({ slug }) => {
  const { prev, next } = getAdjacentLabs(slug);

  return (
    <nav className="openee-module-nav" aria-label="Module navigation">
      <a href="#/" className="openee-nav-link openee-nav-all">
        <Grid className="w-3.5 h-3.5" />
        <span>All labs</span>
      </a>

      {prev && (
        <a
          href={`#/labs/${prev.slug}`}
          className="openee-nav-link"
          title={`Previous: ${prev.title}`}
        >
          <ChevronLeft className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">{prev.title}</span>
          <span className="sm:hidden">Prev</span>
        </a>
      )}

      <label className="openee-nav-select-wrap">
        <span className="sr-only">Jump to simulation module</span>
        <select
          className="openee-nav-select"
          value={slug}
          aria-label="Jump to simulation module"
          onChange={e => {
            const target = e.target.value;
            if (target) window.location.hash = `#/labs/${target}`;
          }}
        >
          {LAB_CATEGORIES.filter(c => c.id !== "all").map(cat => (
            <optgroup key={cat.id} label={cat.label}>
              {LAB_NAV_ORDER.filter(item => item.category === cat.id).map(item => (
                <option key={item.slug} value={item.slug}>
                  {item.title}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </label>

      {next && (
        <a
          href={`#/labs/${next.slug}`}
          className="openee-nav-link"
          title={`Next: ${next.title}`}
        >
          <span className="hidden sm:inline">{next.title}</span>
          <span className="sm:hidden">Next</span>
          <ChevronRight className="w-3.5 h-3.5" />
        </a>
      )}
    </nav>
  );
};

export const OpenEELabChrome: React.FC<OpenEELabChromeProps> = ({
  slug,
  eyebrow,
  title,
  lede,
  circuitHref,
  circuitLabel = "Show circuit in Sandbox",
  explanationTitle,
  explanationContent,
  playback,
  extraActions,
  toast,
  children,
}) => {
  const [explOpen, setExplOpen] = useState(false);

  return (
    <div className="openee-workbench">
      <header className="lab-heading openee-lab-heading">
        <div className="openee-lab-heading-main">
          <div className="openee-lab-heading-copy">
            <span className="eyebrow">{eyebrow}</span>
            <h1>{title}</h1>
            {lede && <p className="lede">{lede}</p>}
          </div>

          <div className="openee-lab-heading-controls">
            {circuitHref && (
              <a href={circuitHref} className="am-circuit-link">
                <Cpu className="w-3.5 h-3.5" />
                <span>{circuitLabel}</span>
              </a>
            )}

            {playback && (
              <div className="openee-playback-group" role="group" aria-label="Simulation playback">
                <button
                  type="button"
                  onClick={playback.onTogglePlay}
                  className={`openee-ctl-btn ${playback.isPlaying ? "is-active" : ""}`}
                >
                  {playback.isPlaying ? (
                    <Pause className="w-3.5 h-3.5" />
                  ) : (
                    <Play className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {playback.isPlaying
                      ? playback.playingLabel ?? "Running"
                      : playback.pausedLabel ?? "Paused"}
                  </span>
                </button>

                {playback.speeds && playback.onSelectSpeed && (
                  <div className="openee-speed-group">
                    {playback.speeds.map(sp => {
                      const active = String(playback.activeSpeed) === String(sp.value);
                      return (
                        <button
                          key={sp.label}
                          type="button"
                          onClick={() => playback.onSelectSpeed?.(sp.value)}
                          className={`openee-speed-btn ${active ? "is-active" : ""}`}
                        >
                          {sp.label}
                        </button>
                      );
                    })}
                  </div>
                )}

                {playback.onReset && (
                  <button
                    type="button"
                    onClick={playback.onReset}
                    className="openee-ctl-btn"
                    title="Reset simulation parameters"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset</span>
                  </button>
                )}
              </div>
            )}

            {extraActions}
          </div>
        </div>

        <ModuleQuickNav slug={slug} />
      </header>

      {toast && (
        <div role="status" className="openee-toast">
          {toast}
        </div>
      )}

      <div className="openee-lab-body">
        {children}

        {explanationContent && (
          <div className="openee-visual-card bg-[var(--panel)] border border-[var(--border)] rounded-[22px] p-4 sm:p-5 space-y-3 font-sans mt-5">
            <div className={`flex flex-wrap items-center justify-between gap-3 ${explOpen ? "border-b border-[var(--border)] pb-3" : ""}`}>
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-7 h-7 rounded-lg bg-[var(--action)] text-[var(--on-action)] font-semibold flex items-center justify-center text-xs shrink-0">
                  <BookOpen className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="font-medium text-sm text-[var(--ink)]">
                    {explanationTitle || "Rigorous Mathematical Formulations & Theorems"}
                  </h3>
                  <p className="text-[11px] text-[var(--muted)] font-mono tabular-nums">
                    Theoretical foundation, transform pairs, analysis/synthesis equations, and convergence criteria.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setExplOpen(v => !v)}
                className="flex items-center gap-1 text-xs font-medium px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--raised)] hover:border-[var(--border-strong)] transition-colors text-[var(--ink)] cursor-pointer shrink-0"
              >
                <span>{explOpen ? "Collapse Formulations" : "Expand Formulations"}</span>
                {explOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>
            </div>

            {explOpen && (
              <div className="pt-2 animate-fade-in text-[var(--ink)]">
                {explanationContent}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
