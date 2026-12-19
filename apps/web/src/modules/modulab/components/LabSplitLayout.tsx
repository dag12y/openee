import React from 'react';

interface LabSplitLayoutProps {
  title: string;
  formula?: string;
  headerRight?: React.ReactNode;
  children: React.ReactNode;
  rightSidebar: React.ReactNode;
}

export const LabSplitLayout: React.FC<LabSplitLayoutProps> = ({
  title,
  formula,
  headerRight,
  children,
  rightSidebar,
}) => {
  return (
    <div className="flex-1 flex flex-col lg:flex-row min-h-0 h-full gap-4">
      {/* Center Simulation Stage */}
      <section className="flex-1 min-w-0 space-y-3">
        {/* Compact 1-line Header & Formula Strip */}
        <div className="bg-[var(--panel)] border border-[var(--border)] rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 min-w-0">
            <h2 className="text-sm md:text-base font-bold text-[var(--ink)] whitespace-nowrap">
              {title}
            </h2>
            {formula && (
              <span className="text-xs font-mono text-[var(--action)] truncate">
                {formula}
              </span>
            )}
          </div>
          {headerRight && (
            <div className="flex items-center gap-2 shrink-0">{headerRight}</div>
          )}
        </div>

        {/* Simulation Canvases */}
        <div className="space-y-3">{children}</div>
      </section>

      {/* Right Parameter Controls Sidebar */}
      <aside className="w-full lg:w-72 xl:w-80 shrink-0 bg-[var(--panel)] border border-[var(--border)] rounded-xl p-4 space-y-4 self-start">
        {rightSidebar}
      </aside>
    </div>
  );
};
