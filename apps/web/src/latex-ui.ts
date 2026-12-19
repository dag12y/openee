import katex from "katex";
import "katex/dist/katex.min.css";

export function renderLatex(container: HTMLElement, tex: string, displayMode = true): void {
  katex.render(tex, container, {
    displayMode,
    throwOnError: false,
    strict: false,
  });
}

export function renderMathInline(tex: string): string {
  try {
    return katex.renderToString(tex, {
      displayMode: false,
      throwOnError: false,
      strict: false,
    });
  } catch {
    return `<span class="font-mono text-xs">${tex}</span>`;
  }
}

