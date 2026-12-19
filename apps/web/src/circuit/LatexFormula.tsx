import { useEffect, useRef } from "react";
import katex from "katex";
import "katex/dist/katex.min.css";

interface LatexFormulaProps {
  tex: string;
  displayMode?: boolean;
  className?: string;
}

export function LatexFormula({ tex, displayMode = false, className = "" }: LatexFormulaProps) {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    katex.render(tex, el, {
      displayMode,
      throwOnError: false,
      strict: false,
    });
  }, [tex, displayMode]);

  return (
    <div
      ref={ref}
      className={`cs-latex-formula ${displayMode ? "is-display" : "is-inline"} ${className}`.trim()}
      aria-label={tex}
    />
  );
}
